# -*- coding: utf-8 -*-
"""
S7-R2: оценка качества на независимых размеченных данных.

Почему не textdetox/multilingual_toxicity_dataset: модели textdetox дообучены на нём целиком,
включая тестовую часть (так написано в карточке модели). Проверка на нём завысила бы результат.

Наборы (скачиваются в eval/data, в git не попадают):
  ru — s-nlp/ru_paradetox_toxicity (openrail++), 6354 предложения, разметка Toloka (уверенность ≥ 90%).
       Происхождение предложений в карточке не указано: пересечение с обучающими данными моделей
       исключить нельзя. Это ограничение, оно пишется в отчёт.
  en — google/civil_comments, часть test (CC0). Метка: toxicity ≥ 0.5 (доля разметчиков, как в Jigsaw).
       Источник — комментарии новостных сайтов, не Википедия (на ней обучен английский textdetox).

Запуск (из ai-moderation/):
  python eval/evaluate.py --download
  python eval/evaluate.py --model textdetox/bert-multilingual-toxicity-classifier --limit-en 3000
Результат: eval/results/<модель>.json и строка-сводка в консоли.
"""

from __future__ import annotations

import argparse
import json
import os
import random
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent))

from moderation.rules import regex_check  # noqa: E402

DATA = ROOT / "data"
RESULTS = ROOT / "results"
SOURCES = {
    "ru_paradetox_toxicity.tsv":
        "https://huggingface.co/datasets/s-nlp/ru_paradetox_toxicity/resolve/main/train.tsv",
    "civil_comments_test.parquet":
        "https://huggingface.co/datasets/google/civil_comments/resolve/refs%2Fconvert%2Fparquet/default/test/0000.parquet",
}


def download() -> None:
    DATA.mkdir(exist_ok=True)
    for name, url in SOURCES.items():
        dest = DATA / name
        if dest.exists():
            print(f"есть: {dest.name}")
            continue
        print(f"скачиваю {url}")
        urllib.request.urlretrieve(url, dest)
        print(f"  {dest.stat().st_size / 1e6:.1f} МБ")


def load_ru() -> list:
    import pandas as pd
    df = pd.read_csv(DATA / "ru_paradetox_toxicity.tsv", sep="\t")
    text_col = "neutral" if "neutral" in df.columns else df.columns[0]
    label = df["toxic"].astype(str).str.lower().isin(["true", "1"])
    return [(str(t), bool(y)) for t, y in zip(df[text_col], label) if isinstance(t, str) and t.strip()]


def load_en(limit: int, seed: int) -> list:
    import pandas as pd
    df = pd.read_parquet(DATA / "civil_comments_test.parquet", columns=["text", "toxicity"])
    df = df[df["text"].str.strip().astype(bool)]
    if limit and len(df) > limit:
        df = df.sample(n=limit, random_state=seed)  # случайная выборка, доля токсичных как в данных
    return [(str(t), float(s) >= 0.5) for t, s in zip(df["text"], df["toxicity"])]


def metrics(y_true: list, y_pred: list) -> dict:
    tp = sum(1 for t, p in zip(y_true, y_pred) if t and p)
    fp = sum(1 for t, p in zip(y_true, y_pred) if not t and p)
    fn = sum(1 for t, p in zip(y_true, y_pred) if t and not p)
    tn = len(y_true) - tp - fp - fn
    precision = tp / (tp + fp) if tp + fp else None
    recall = tp / (tp + fn) if tp + fn else None
    f1 = 2 * precision * recall / (precision + recall) if precision and recall else None
    r = lambda x: None if x is None else round(x, 4)  # noqa: E731
    return {"n": len(y_true), "positives": tp + fn, "tp": tp, "fp": fp, "fn": fn, "tn": tn,
            "precision": r(precision), "recall": r(recall), "f1": r(f1),
            "false_positive_rate": r(fp / (fp + tn) if fp + tn else None)}


def score_model(model_name: str, texts: list, batch: int = 32) -> tuple:
    from moderation.classifier import ToxicityClassifier
    clf = ToxicityClassifier(model_name)
    scores, started = [], time.perf_counter()
    for i in range(0, len(texts), batch):
        scores.extend(clf.predict_batch(texts[i:i + batch]))
        print(f"\r  {model_name}: {min(i + batch, len(texts))}/{len(texts)}", end="", flush=True)
    print()
    per_text_ms = (time.perf_counter() - started) * 1000 / max(1, len(texts))
    # Время одного запроса как в сервисе: текст по одному, без батча
    single = []
    for t in texts[:50]:
        t0 = time.perf_counter()
        clf.predict(t)
        single.append((time.perf_counter() - t0) * 1000)
    single.sort()
    return scores, {"batched_ms_per_text": round(per_text_ms, 1),
                    "single_p50_ms": round(single[len(single) // 2], 1),
                    "single_p95_ms": round(single[int(0.95 * (len(single) - 1))], 1)}


def evaluate_set(name: str, rows: list, model: str | None, thresholds: list) -> dict:
    texts = [t for t, _ in rows]
    y = [lbl for _, lbl in rows]
    rx = [regex_check(t)["hit"] for t in texts]
    out = {"dataset": name, "regex_only": metrics(y, rx)}
    if not model:
        return out
    scores, timing = score_model(model, texts)
    out["timing"] = timing
    out["model_only"] = {f"{th:.2f}": metrics(y, [s >= th for s in scores]) for th in thresholds}
    # Полный конвейер: правила ИЛИ нейросеть ≥ порога
    out["pipeline"] = {f"{th:.2f}": metrics(y, [r or s >= th for r, s in zip(rx, scores)]) for th in thresholds}
    # Порог, при котором точность блокировки ≥ 0.90 и полнота максимальна
    best = None
    for th in [x / 100 for x in range(50, 100)]:
        m = metrics(y, [r or s >= th for r, s in zip(rx, scores)])
        if m["precision"] is not None and m["precision"] >= 0.90 and (best is None or (m["recall"] or 0) > best[1]["recall"]):
            best = (th, m)
    out["threshold_for_precision_0_90"] = {"threshold": best[0], **best[1]} if best else None
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--download", action="store_true")
    ap.add_argument("--model", default=None, help="без модели считается только слой правил")
    ap.add_argument("--limit-en", type=int, default=3000)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--skip-en", action="store_true", help="для моделей только на русском")
    args = ap.parse_args()

    if args.download:
        download()
        return
    random.seed(args.seed)
    thresholds = [0.5, 0.6, 0.7, 0.8, 0.9]
    report = {"model": args.model, "seed": args.seed, "sets": []}
    report["sets"].append(evaluate_set("ru: s-nlp/ru_paradetox_toxicity", load_ru(), args.model, thresholds))
    if not args.skip_en:
        report["sets"].append(evaluate_set(f"en: google/civil_comments test, случайные {args.limit_en}",
                                           load_en(args.limit_en, args.seed), args.model, thresholds))
    RESULTS.mkdir(exist_ok=True)
    fname = (args.model or "regex_only").replace("/", "__") + ".json"
    (RESULTS / fname).write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    for s in report["sets"]:
        line = f"{s['dataset']}: правила P={s['regex_only']['precision']} R={s['regex_only']['recall']}"
        if args.model:
            m = s["pipeline"]["0.80"]
            line += f" | конвейер@0.80 P={m['precision']} R={m['recall']} F1={m['f1']} | {s['timing']}"
        print(line)
    print(f"→ {RESULTS / fname}")


if __name__ == "__main__":
    main()
