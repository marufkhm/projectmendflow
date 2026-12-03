# -*- coding: utf-8 -*-
"""
Главная функция модерации: правила → нейросеть → решение по порогу.

    approved      — публиковать;
    needs_review  — публиковать, но поставить в очередь модератору;
    rejected      — не публиковать, автор получает причину и может переформулировать;
    error         — проверка не удалась. Что делать с публикацией, решает вызывающая сторона:
                    Mendflow публикует (fail-open, план S6-R3), демо Streamlit — запрещает.

Пороги задаются переменными окружения, чтобы менять их без правки кода после оценки качества.
"""

from __future__ import annotations

import os
import time
from datetime import datetime, timezone
from typing import Optional

from .classifier import DEFAULT_MODEL_NAME, get_classifier
from .rules import detect_language, regex_check

DEFAULT_THRESHOLD = float(os.getenv("MODERATION_THRESHOLD", "0.80"))
REVIEW_MARGIN = float(os.getenv("MODERATION_REVIEW_MARGIN", "0.10"))
MAX_TEXT_LENGTH = int(os.getenv("MODERATION_MAX_TEXT_LENGTH", "20000"))

REASONS = {
    "PROFANITY_RULE": "Обнаружена ненормативная лексика.",
    "HATE_SLUR_RULE": "Обнаружены оскорбительные слова или язык вражды.",
    "TOXICITY_MODEL": "Текст похож на оскорбление или агрессию.",
    "BORDERLINE_TOXICITY": "Текст на границе допустимого, его посмотрит модератор.",
    "EMPTY_TEXT": "Пустой текст.",
    "TOO_LONG": f"Текст длиннее {MAX_TEXT_LENGTH} символов.",
    "MODEL_UNAVAILABLE": "Нейросетевая проверка недоступна.",
}


def moderate_text(
    text: str,
    threshold: float = DEFAULT_THRESHOLD,
    review_margin: float = REVIEW_MARGIN,
    use_regex: bool = True,
    use_model: bool = True,
    classifier=None,
    model_name: str = DEFAULT_MODEL_NAME,
) -> dict:
    """Возвращает JSON-совместимый словарь (поля описаны в README сервиса)."""
    started = time.perf_counter()
    text = text if isinstance(text, str) else ""
    threshold = min(max(float(threshold), 0.0), 1.0)
    review_from = max(0.0, threshold - max(0.0, float(review_margin)))

    result = {
        "status": "approved",
        "publish_allowed": True,
        "reason": None,
        "reason_text": None,
        "toxicity": 0.0,
        "threshold": round(threshold, 3),
        "review_from": round(review_from, 3),
        "detected_by": "none",
        "language": detect_language(text),
        "categories": [],
        "fragments": [],
        "model": None,
        "latency_ms": 0.0,
        "text_length": len(text),
        "checked_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }

    def finish(status: str, reason: Optional[str], detected_by: str) -> dict:
        result["status"] = status
        result["publish_allowed"] = status in ("approved", "needs_review")
        result["reason"] = reason
        result["reason_text"] = REASONS.get(reason) if reason else None
        result["detected_by"] = detected_by
        result["latency_ms"] = round((time.perf_counter() - started) * 1000, 1)
        return result

    if not text.strip():
        return finish("rejected", "EMPTY_TEXT", "validation")
    if len(text) > MAX_TEXT_LENGTH:
        return finish("rejected", "TOO_LONG", "validation")

    if use_regex:
        rx = regex_check(text)
        if rx["hit"]:
            result["toxicity"] = 1.0
            result["categories"] = rx["categories"]
            result["fragments"] = rx["fragments"]
            reason = "HATE_SLUR_RULE" if "slur" in rx["kinds"] else "PROFANITY_RULE"
            return finish("rejected", reason, "regex")

    if not use_model:
        return finish("approved", None, "regex" if use_regex else "none")

    try:
        clf = classifier or get_classifier(model_name)
        score = clf.predict(text)
        result["model"] = getattr(clf, "model_name", model_name)
    except Exception as exc:  # нет модели, нет памяти и т.п.
        result["error_detail"] = f"{type(exc).__name__}: {str(exc)[:200]}"
        return finish("error", "MODEL_UNAVAILABLE", "system")

    result["toxicity"] = round(score, 4)
    if score >= threshold:
        return finish("rejected", "TOXICITY_MODEL", "neural")
    if score >= review_from:
        return finish("needs_review", "BORDERLINE_TOXICITY", "neural")
    return finish("approved", None, "neural")
