# -*- coding: utf-8 -*-
"""
app.py — демо-интерфейс премодерации (Streamlit). Автор интерфейса — Рената (S6-R1).

С S7-R1 логика вынесена в пакет `moderation/` (правила, нейросеть, решение), а в Mendflow
работает HTTP-сервис `service.py`. Этот файл остался для демонстрации и ручной проверки:

    streamlit run app.py      — веб-интерфейс
    python app.py             — печать JSON для примеров
    from app import moderate_post

В демо ошибка нейросети запрещает публикацию (fail-closed), как в исходной версии.
В Mendflow при недоступности сервиса публикация разрешается (fail-open, план S6-R3).
"""

from __future__ import annotations

import json

from moderation.classifier import AVAILABLE_MODELS, DEFAULT_MODEL_NAME, ToxicityClassifier
from moderation.pipeline import DEFAULT_THRESHOLD, REVIEW_MARGIN, moderate_text

MAX_POST_LENGTH = 5000


def moderate_post(text, threshold=DEFAULT_THRESHOLD, use_regex=True, classifier=None,
                  model_name=DEFAULT_MODEL_NAME) -> dict:
    """Совместимость с исходным API app.py: поля в процентах, publish_allowed только при approved."""
    r = moderate_text(text, threshold=threshold, use_regex=use_regex,
                      classifier=classifier, model_name=model_name)
    out = dict(r)
    out["publish_allowed"] = r["status"] == "approved"
    out["block_reason"] = r["reason"]
    out["block_reason_text"] = r["reason_text"]
    out["toxicity_percent"] = round(r["toxicity"] * 100, 1)
    out["threshold_percent"] = round(r["threshold"] * 100, 1)
    out["matched_categories"] = r["categories"]
    out["matched_fragments"] = r["fragments"]
    return out


EXAMPLES = {
    "✅ Нормальный пост (RU)": "Отличная лекция сегодня! Спасибо профессору, наконец-то стало понятно, как работают нейросети.",
    "✅ Нормальный пост (EN)": "Does anyone want to form a study group for the machine learning exam on Friday?",
    "🤬 Мат (RU)": "Ну ты и мудак, лекция была полная хрень.",
    "🤬 Мат (EN)": "This assignment is fucking garbage.",
    "😡 Оскорбление без мата (RU)": "Ты тупой неудачник, никому ты не нужен, уходи из университета.",
    "😡 Оскорбление (EN)": "You are a worthless idiot and nobody wants you here.",
}

STATUS_VIEW = {
    "approved":     ("ok",   "✅ Пост можно публиковать"),
    "needs_review": ("warn", "⚠️ Нужна ручная проверка модератором"),
    "rejected":     ("bad",  "⛔ Публикация заблокирована"),
    "error":        ("err",  "🛠️ Ошибка проверки — публикация запрещена"),
}
DETECTOR_LABELS = {
    "regex": "Правила (regex)", "neural": "Нейросеть", "validation": "Проверка ввода",
    "system": "Система", "none": "—",
}

CSS = """
<style>
.verdict {padding: 1.1rem 1.4rem; border-radius: 14px; border: 1px solid; margin: .4rem 0 1rem 0;}
.verdict h3 {margin: 0 0 .25rem 0; font-size: 1.35rem;}
.verdict p {margin: 0; font-size: .95rem;}
.verdict.ok   {background:#e8f7ee; border-color:#2e9f5b; color:#14532d;}
.verdict.bad  {background:#fdecec; border-color:#d64545; color:#7f1d1d;}
.verdict.warn {background:#fff6e0; border-color:#e0a100; color:#78350f;}
.verdict.err  {background:#eef0f3; border-color:#8a94a6; color:#374151;}
</style>
"""


def run_streamlit_app() -> None:
    """Рисует интерфейс. Streamlit подключается здесь, чтобы `import app` его не требовал."""
    import streamlit as st

    st.set_page_config(page_title="Премодерация постов", page_icon="🛡️", layout="wide")
    st.markdown(CSS, unsafe_allow_html=True)

    # Модель загружается один раз и хранится в кэше Streamlit между перезапусками скрипта.
    @st.cache_resource(show_spinner="Загружаю нейросеть (при первом запуске скачивается с Hugging Face)…")
    def load_model(name: str) -> ToxicityClassifier:
        return ToxicityClassifier(name)

    class _BrokenModel:  # noqa: N801
        """Заглушка: если модель не загрузилась, regex-уровень всё равно работает."""
        model_name = "unavailable"

        def __init__(self, error: Exception):
            self.error = error

        def predict(self, text: str) -> float:
            raise RuntimeError(f"Модель не загружена: {self.error}")

    # ---------------- Боковая панель ----------------
    st.sidebar.title("⚙️ Настройки")
    model_label = st.sidebar.selectbox("Нейросетевая модель", list(AVAILABLE_MODELS.keys()))
    model_name = AVAILABLE_MODELS[model_label]

    threshold_pct = st.sidebar.slider(
        "Порог чувствительности (threshold), %", min_value=5, max_value=95,
        value=int(DEFAULT_THRESHOLD * 100), step=5,
        help="Пост блокируется, если вероятность токсичности ≥ порога. "
             "Ниже порог — строже модерация (больше блокировок).",
    )
    threshold = threshold_pct / 100
    st.sidebar.caption(
        f"Блокировка: ≥ {threshold_pct}%  ·  ручная проверка: "
        f"{max(0, threshold_pct - int(REVIEW_MARGIN * 100))}–{threshold_pct}%"
    )
    use_regex = st.sidebar.checkbox("Быстрый regex-фильтр (уровень 1)", value=True,
                                    help="Выключите, чтобы показать работу только нейросети.")

    st.sidebar.divider()
    st.sidebar.subheader("Примеры для демонстрации")

    def set_example(example_text: str) -> None:
        st.session_state["post_text"] = example_text
        st.session_state.pop("last_result", None)

    for label, example_text in EXAMPLES.items():
        st.sidebar.button(label, on_click=set_example, args=(example_text,), use_container_width=True)

    # Загрузка модели; при ошибке интерфейс продолжает работать (regex + понятное сообщение).
    try:
        classifier = load_model(model_name)
        st.sidebar.success("Модель загружена")
    except Exception as exc:
        classifier = _BrokenModel(exc)
        st.sidebar.error("Модель не загружена. Проверьте интернет при первом запуске.")

    # ---------------- Основная область ----------------
    st.title("🛡️ Премодерация постов")
    st.caption("Гибридная проверка текста до публикации: правила (regex) + нейросеть. Русский и английский языки.")

    st.text_area("Текст поста", key="post_text", height=180, max_chars=MAX_POST_LENGTH,
                 placeholder="Введите текст поста или выберите пример слева…")

    if st.button("🔍 Проверить пост", type="primary", use_container_width=True):
        if not st.session_state.get("post_text", "").strip():
            st.warning("Введите текст поста.")
        else:
            with st.spinner("Проверяю…"):
                res = moderate_post(st.session_state["post_text"], threshold=threshold,
                                    use_regex=use_regex, classifier=classifier, model_name=model_name)
            st.session_state["last_result"] = res
            history = st.session_state.setdefault("history", [])
            history.insert(0, {
                "Время (UTC)": res["checked_at"][11:19],
                "Фрагмент": st.session_state["post_text"][:50].replace("\n", " "),
                "Статус": res["status"],
                "Токсичность, %": res["toxicity_percent"],
                "Порог, %": res["threshold_percent"],
                "Кто решил": DETECTOR_LABELS.get(res["detected_by"], res["detected_by"]),
            })
            del history[10:]  # храним последние 10 проверок

    res = st.session_state.get("last_result")
    if res:
        css_class, title = STATUS_VIEW[res["status"]]
        subtitle = res["block_reason_text"] or "Нарушений не обнаружено."
        st.markdown(f'<div class="verdict {css_class}"><h3>{title}</h3><p>{subtitle}</p></div>',
                    unsafe_allow_html=True)

        c1, c2, c3, c4 = st.columns(4)
        c1.metric("Токсичность", f"{res['toxicity_percent']:.1f}%")
        c2.metric("Порог", f"{res['threshold_percent']:.0f}%")
        c3.metric("Кто принял решение", DETECTOR_LABELS.get(res["detected_by"], res["detected_by"]))
        c4.metric("Время проверки", f"{res['latency_ms']:.0f} мс")
        st.progress(min(res["toxicity_percent"] / 100, 1.0), text="Шкала токсичности")

        if res["matched_fragments"]:
            st.markdown("**Найденные фрагменты (замаскированы):** "
                        + ", ".join(f"`{f}`" for f in res["matched_fragments"]))
        if res.get("error_detail"):
            st.error(f"Техническая причина: {res['error_detail']}")

        with st.expander("🔧 Технический JSON-ответ (для бэкенда)"):
            payload = json.dumps(res, ensure_ascii=False, indent=2)
            st.code(payload, language="json")
            st.download_button("Скачать JSON", payload, file_name="moderation_result.json",
                               mime="application/json")

    history = st.session_state.get("history")
    if history:
        with st.expander("🕘 История проверок в этой сессии"):
            st.dataframe(history, use_container_width=True, hide_index=True)

    st.divider()
    st.caption("Учебный проект. Автоматическая модерация может ошибаться: "
               "спорные случаи (статус «ручная проверка») должен решать человек.")


# =============================================================================
# 6. ТОЧКА ВХОДА
# =============================================================================

def _running_in_streamlit() -> bool:
    """True, если файл запущен командой `streamlit run app.py`."""
    try:
        from streamlit.runtime.scriptrunner import get_script_run_ctx
        return get_script_run_ctx() is not None
    except Exception:
        return False


def _cli_demo() -> None:
    """Запуск `python app.py`: печатает JSON для нескольких примеров (удобно для проверки)."""
    print("Демо без интерфейса. Для веб-интерфейса: streamlit run app.py\n")
    for label, sample in EXAMPLES.items():
        print(f"=== {label}\n{sample}")
        print(json.dumps(moderate_post(sample), ensure_ascii=False, indent=2), "\n")


if __name__ == "__main__":
    if _running_in_streamlit():
        run_streamlit_app()
    else:
        _cli_demo()
