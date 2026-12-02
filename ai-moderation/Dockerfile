# Сервис ИИ-модерации Mendflow. Сборка: docker compose up -d --build (из папки ai-moderation)
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    HF_HOME=/models PIP_NO_CACHE_DIR=1

WORKDIR /app
# torch только для CPU: образ в разы меньше, GPU на сервере нет
RUN pip install --index-url https://download.pytorch.org/whl/cpu torch==2.5.1
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY moderation ./moderation
COPY service.py .

RUN useradd --create-home --uid 10001 moderation && mkdir -p /models && chown moderation /models
USER moderation

EXPOSE 8077
HEALTHCHECK --interval=30s --timeout=5s --start-period=180s \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8077/health').status==200 else 1)"
CMD ["uvicorn", "service:app", "--host", "0.0.0.0", "--port", "8077", "--workers", "1"]
