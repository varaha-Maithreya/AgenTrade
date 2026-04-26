FROM python:3.11-slim
WORKDIR /app

# Install curl and git
RUN apt-get update && apt-get install -y --no-install-recommends curl git && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Pre-bake the lightweight sentiment model into the image at build time
# so the container starts immediately without downloading anything at runtime.
ENV HF_HOME=/app/.hf_cache
ENV TRANSFORMERS_CACHE=/app/.hf_cache
ENV HF_HUB_DISABLE_XET=1
RUN python -c "\
from transformers import AutoTokenizer, AutoModelForSequenceClassification; \
m = 'mrm8488/distilroberta-finetuned-financial-news-sentiment-analysis'; \
AutoTokenizer.from_pretrained(m, cache_dir='/app/.hf_cache'); \
AutoModelForSequenceClassification.from_pretrained(m, cache_dir='/app/.hf_cache'); \
print('Model pre-cached.')"

COPY . .

# SSL bypass for corporate proxies
ENV CURL_CA_BUNDLE=""
ENV REQUESTS_CA_BUNDLE=""

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
