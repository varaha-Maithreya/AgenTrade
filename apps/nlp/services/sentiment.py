# sentiment.py
# Loads mrm8488/distilroberta-finetuned-financial-news-sentiment-analysis lazily
# with SSL bypass so uvicorn starts immediately.
# SSL cert verification is disabled to work behind corporate proxies.

import os
import ssl
import threading

# Bypass SSL verification for HuggingFace downloads (corporate proxy)
os.environ.setdefault("CURL_CA_BUNDLE", "")
os.environ.setdefault("REQUESTS_CA_BUNDLE", "")
os.environ.setdefault("HF_HUB_DISABLE_XET", "1")

try:
    _ctx = ssl.create_default_context()
    _ctx.check_hostname = False
    _ctx.verify_mode = ssl.CERT_NONE
except Exception:
    pass

FINETUNE_DIR = os.path.join(os.path.dirname(__file__), "..", "finetune", "output", "finetuned_model")
USE_FINETUNED = os.environ.get("USE_FINETUNED_MODEL", "").lower() == "true"

# Model path
if USE_FINETUNED and os.path.isdir(FINETUNE_DIR):
    MODEL_PATH = os.path.abspath(FINETUNE_DIR)
else:
    MODEL_PATH = "mrm8488/distilroberta-finetuned-financial-news-sentiment-analysis"

SENTIMENT_PIPELINE = None
_loading = False
_load_error = None


def _load_model():
    global SENTIMENT_PIPELINE, _loading, _load_error
    _loading = True
    print(f"Loading sentiment model ({MODEL_PATH})... (this happens once at startup)")

    # Patch Python's built-in SSL to skip certificate verification (corporate proxy)
    ssl._create_default_https_context = ssl._create_unverified_context  # type: ignore

    # Patch urllib (for requests / torch hub)
    try:
        import urllib.request
        ssl_ctx = ssl._create_unverified_context()  # type: ignore
        urllib.request.install_opener(urllib.request.build_opener(
            urllib.request.HTTPSHandler(context=ssl_ctx)
        ))
    except Exception:
        pass

    # Patch httpx — huggingface_hub uses httpx for all downloads
    # configure_http_backend was added in huggingface_hub 0.23; patch the class directly for older versions
    try:
        import httpx
        _orig_httpx_init = httpx.Client.__init__

        def _httpx_no_ssl_init(self, *args, **kwargs):
            kwargs['verify'] = False
            _orig_httpx_init(self, *args, **kwargs)

        httpx.Client.__init__ = _httpx_no_ssl_init

        _orig_async_init = httpx.AsyncClient.__init__

        def _httpx_async_no_ssl_init(self, *args, **kwargs):
            kwargs['verify'] = False
            _orig_async_init(self, *args, **kwargs)

        httpx.AsyncClient.__init__ = _httpx_async_no_ssl_init
        print("httpx SSL bypass applied.")
    except Exception as e:
        print(f"httpx patch failed (will try anyway): {e}")

    try:
        from transformers import pipeline
        SENTIMENT_PIPELINE = pipeline(
            task="text-classification",
            model=MODEL_PATH,
            return_all_scores=True,
            device=-1,
        )
        print("Sentiment model loaded successfully.")
    except Exception as e:
        _load_error = str(e)
        print(f"Sentiment model load failed: {e}")
    finally:
        _loading = False


# Start loading in background thread so uvicorn starts immediately
_thread = threading.Thread(target=_load_model, daemon=True)
_thread.start()


def analyze_sentiment(text: str) -> dict:
    """
    Analyze the financial sentiment of a piece of text.
    Returns neutral if model is still loading.
    """
    # If model is still loading or failed, return neutral
    if SENTIMENT_PIPELINE is None:
        return {
            "label": "neutral",
            "score": 0.0,
            "confidence": 0.0,
            "scores": {"positive": 0.0, "negative": 0.0, "neutral": 1.0},
        }

    text = text[:512].strip()

    if not text:
        return {
            "label": "neutral",
            "score": 0.0,
            "confidence": 1.0,
            "scores": {"positive": 0.0, "negative": 0.0, "neutral": 1.0},
        }

    # Run the model
    raw_output = SENTIMENT_PIPELINE(text)

    # Handle both transformers 4.x and 5.x output formats safely
    # 4.x: [[{"label": ..., "score": ...}, ...]]  (list of lists)
    # 5.x: [{"label": ..., "score": ...}, ...]    (flat list)
    if isinstance(raw_output[0], list):
        # transformers 4.x format — unwrap the outer list
        items = raw_output[0]
    elif isinstance(raw_output[0], dict):
        # transformers 5.x format — already a flat list
        items = raw_output
    else:
        # Fallback — return neutral if format is unrecognised
        return {
            "label": "neutral",
            "score": 0.0,
            "confidence": 0.5,
            "scores": {"positive": 0.0, "negative": 0.0, "neutral": 1.0},
        }

    # Build a simple dict: {"positive": 0.92, "negative": 0.04, "neutral": 0.04}
    scores = {
        item["label"]: round(float(item["score"]), 4)
        for item in items
    }

    # Winning label = highest score
    label = max(scores, key=scores.get)
    confidence = scores[label]

    # Single -1.0 to +1.0 score
    score = round(
        scores.get("positive", 0.0) - scores.get("negative", 0.0),
        4
    )

    return {
        "label": label,
        "score": score,
        "confidence": round(confidence, 4),
        "scores": scores,
    }