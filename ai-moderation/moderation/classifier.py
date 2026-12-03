# -*- coding: utf-8 -*-
"""
Уровень 2: нейросетевой классификатор токсичности (Hugging Face).

Поддерживаются два вида моделей:
- бинарные (softmax): textdetox/*, индекс класса «toxic» ищется в конфиге, иначе 1;
- многометочные (sigmoid) с меткой «non-toxic»: cointegrated/rubert-tiny-toxicity.
  Токсичность = 1 − p(non-toxic). Метка «dangerous» (репутационно опасные темы) не учитывается:
  в студенческой сети это обсуждение, а не оскорбление.

torch и transformers импортируются только при создании модели, чтобы `import moderation` был быстрым.
"""

from __future__ import annotations

import os
import threading

DEFAULT_MODEL_NAME = os.getenv("MODERATION_MODEL", "textdetox/bert-multilingual-toxicity-classifier")

AVAILABLE_MODELS = {
    "mBERT (textdetox) — ru+en, ~0.7 ГБ": "textdetox/bert-multilingual-toxicity-classifier",
    "XLM-RoBERTa Large (textdetox) — ru+en, точнее, тяжелее": "textdetox/xlmr-large-toxicity-classifier",
    "rubert-tiny-toxicity — только ru, ~50 МБ": "cointegrated/rubert-tiny-toxicity",
}

CHUNK_CHARS = 700   # длинный текст режется на куски по границам слов
MAX_CHUNKS = 16     # больше 16 кусков (~11 тыс. символов) не читаем: защита от очень длинных текстов
MAX_TOKENS = 256


def split_chunks(text: str, size: int = CHUNK_CHARS) -> list:
    chunks, current = [], ""
    for word in text.split():
        while len(word) > size:              # «слово» без пробелов длиннее куска
            if current:
                chunks.append(current)
                current = ""
            chunks.append(word[:size])
            word = word[size:]
        if current and len(current) + 1 + len(word) > size:
            chunks.append(current)
            current = word
        else:
            current = f"{current} {word}".strip()
    if current:
        chunks.append(current)
    return (chunks or [text])[:MAX_CHUNKS]


class ToxicityClassifier:
    def __init__(self, model_name: str = DEFAULT_MODEL_NAME):
        import torch
        from transformers import AutoModelForSequenceClassification, AutoTokenizer

        self.torch = torch
        self.model_name = model_name
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        torch.set_num_threads(max(1, int(os.getenv("MODERATION_TORCH_THREADS", "2"))))
        self.tokenizer = AutoTokenizer.from_pretrained(model_name)
        self.model = AutoModelForSequenceClassification.from_pretrained(model_name)
        self.model.to(self.device).eval()
        self.multilabel = self.model.config.problem_type == "multi_label_classification"
        self.labels = {int(i): str(l).lower() for i, l in self.model.config.id2label.items()}
        self.toxic_index, self.non_toxic_index = self._find_indexes()
        self._lock = threading.Lock()   # одна модель на процесс, запросы по очереди

    def _find_indexes(self):
        toxic = non_toxic = None
        for idx, label in self.labels.items():
            if label.startswith(("non", "not", "un")) and "toxic" in label:
                non_toxic = idx
            elif label in ("toxic", "toxicity") or ("toxic" in label and toxic is None):
                toxic = idx
            elif label == "neutral":
                non_toxic = idx
        if toxic is None and not self.multilabel:
            toxic = 1 if len(self.labels) > 1 else 0
        if self.multilabel and non_toxic is None:
            raise ValueError(f"У многометочной модели {self.model_name} нет метки non-toxic")
        return toxic, non_toxic

    def predict(self, text: str) -> float:
        """Вероятность токсичности 0..1; для длинного текста — максимум по кускам."""
        chunks = split_chunks(text)
        with self._lock:
            inputs = self.tokenizer(
                chunks, padding=True, truncation=True, max_length=MAX_TOKENS, return_tensors="pt"
            ).to(self.device)
            with self.torch.no_grad():
                logits = self.model(**inputs).logits
        if self.multilabel:
            probs = 1.0 - self.torch.sigmoid(logits)[:, self.non_toxic_index]
        else:
            probs = self.torch.softmax(logits, dim=-1)[:, self.toxic_index]
        return float(probs.max().item())

    def predict_batch(self, texts: list) -> list:
        """Для оценки качества: по одному тексту на кусок, без деления."""
        with self._lock:
            inputs = self.tokenizer(
                texts, padding=True, truncation=True, max_length=MAX_TOKENS, return_tensors="pt"
            ).to(self.device)
            with self.torch.no_grad():
                logits = self.model(**inputs).logits
        if self.multilabel:
            probs = 1.0 - self.torch.sigmoid(logits)[:, self.non_toxic_index]
        else:
            probs = self.torch.softmax(logits, dim=-1)[:, self.toxic_index]
        return [float(p) for p in probs.tolist()]


_CACHE: dict = {}
_CACHE_LOCK = threading.Lock()


def get_classifier(model_name: str = DEFAULT_MODEL_NAME) -> ToxicityClassifier:
    with _CACHE_LOCK:
        if model_name not in _CACHE:
            _CACHE[model_name] = ToxicityClassifier(model_name)
        return _CACHE[model_name]
