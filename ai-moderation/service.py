# -*- coding: utf-8 -*-
"""
HTTP-сервис модерации для Mendflow (FastAPI).

    GET  /health          → {"ok": true, "mode": "rules+model" | "rules", "model": "...", "model_loaded": bool}
    POST /v1/moderate     {"text": "...", "kind": "post" | "comment"} → решение (см. moderation.pipeline)

Доступ: заголовок X-Api-Key = MODERATION_API_KEY. Без ключа в окружении сервис не стартует,
если только не задан MODERATION_ALLOW_NO_KEY=1 (локальная разработка).
Сервис слушает только 127.0.0.1 (см. docker-compose.yml): PHP обращается к нему с того же сервера.
Текст запросов сервис не сохраняет и не пишет в лог.
"""

from __future__ import annotations

import hmac
import logging
import os
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from moderation.classifier import DEFAULT_MODEL_NAME, get_classifier
from moderation.pipeline import MAX_TEXT_LENGTH, moderate_text

log = logging.getLogger("moderation")
API_KEY = os.getenv("MODERATION_API_KEY", "")
ALLOW_NO_KEY = os.getenv("MODERATION_ALLOW_NO_KEY") == "1"
PRELOAD = os.getenv("MODERATION_PRELOAD", "1") == "1"
# MODERATION_USE_MODEL=0: только правила, нейросеть и torch не загружаются (~40–55 МБ памяти вместо 260–470)
USE_MODEL = os.getenv("MODERATION_USE_MODEL", "1") != "0"

state = {"model_loaded": False, "load_error": None}


def _load_model() -> None:
    try:
        clf = get_classifier(DEFAULT_MODEL_NAME)
        clf.predict("прогрев модели")  # первый вызов медленный, делаем его до запросов
        state["model_loaded"] = True
        state["load_error"] = None
    except Exception as exc:  # сервис работает и без модели: правила + status=error
        state["load_error"] = f"{type(exc).__name__}: {str(exc)[:200]}"
        log.error("Модель не загружена: %s", state["load_error"])


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if not API_KEY and not ALLOW_NO_KEY:
        raise RuntimeError("Задайте MODERATION_API_KEY (или MODERATION_ALLOW_NO_KEY=1 для локальной разработки)")
    if PRELOAD and USE_MODEL:
        await run_in_threadpool(_load_model)
    yield


app = FastAPI(title="Mendflow AI moderation", version="1.0.0", lifespan=lifespan,
              docs_url=None, redoc_url=None, openapi_url=None)


def require_key(x_api_key: str = Header(default="")) -> None:
    if API_KEY and not hmac.compare_digest(x_api_key.encode(), API_KEY.encode()):
        raise HTTPException(status_code=401, detail="bad api key")


class ModerateRequest(BaseModel):
    text: str = Field(max_length=MAX_TEXT_LENGTH)
    kind: Literal["post", "comment"] = "post"


@app.get("/health")
def health() -> dict:
    return {"ok": True, "mode": "rules+model" if USE_MODEL else "rules",
            "model": DEFAULT_MODEL_NAME if USE_MODEL else None, "model_loaded": state["model_loaded"],
            "load_error": state["load_error"]}


@app.post("/v1/moderate", dependencies=[Depends(require_key)])
async def moderate(req: ModerateRequest) -> dict:
    result = await run_in_threadpool(moderate_text, req.text, use_model=USE_MODEL)
    if result["model"]:
        state["model_loaded"] = True
    detail = result.pop("error_detail", None)  # техническая причина только в логе сервиса
    if detail:
        log.error("Проверка нейросетью не удалась: %s", detail)
    result["kind"] = req.kind
    return result
