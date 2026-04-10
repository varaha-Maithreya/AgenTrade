# main.py
# The FastAPI web server — entry point for the entire NLP service.
# NestJS sends articles here, gets back sentiment + entities + event type.
#
# Startup sequence:
# 1. Imports trigger model loading (FinBERT + spaCy load into memory)
# 2. FastAPI server starts on port 8000
# 3. NestJS can now POST articles to /analyze

import os
from fastapi import FastAPI
from pydantic import BaseModel
import traceback

import yfinance as yf
from fastapi import FastAPI
from datetime import datetime, timedelta

from services.sentiment import analyze_sentiment, SENTIMENT_PIPELINE, _loading, _load_error
from services.ner import extract_entities
from services.classifier import classify_event

# ── Fine-tuned model status ──────────────────────────────────
FINETUNE_DIR = os.path.join(os.path.dirname(__file__), "finetune", "output", "finetuned_model")
USE_FINETUNED = os.environ.get("USE_FINETUNED_MODEL", "").lower() == "true" and os.path.isdir(FINETUNE_DIR)

app = FastAPI(
    title="GeoThread NLP Service",
    description="Financial sentiment, entity extraction, and event classification",
    version="1.0.0",
)

@app.on_event("startup")
def log_model_source():
    if USE_FINETUNED:
        print(f"[NLP] Using fine-tuned FinBERT from {FINETUNE_DIR}")
    else:
        print("[NLP] Using base ProsusAI/finbert (set USE_FINETUNED_MODEL=true to use fine-tuned)")


# ── Request / Response shapes ────────────────────────────────
# Pydantic checks incoming requests have all required fields.
# If NestJS sends wrong data types, FastAPI auto-rejects with a
# helpful error message before our code even runs.

class AnalyzeRequest(BaseModel):
    article_id: str
    title: str
    summary: str = ""       # optional — empty string is fine


class EntityResult(BaseModel):
    ticker: str
    name: str
    relevance_score: float
    mention_count: int
    in_title: bool


class AnalyzeResponse(BaseModel):
    article_id: str
    sentiment_label: str        # "positive" | "negative" | "neutral"
    sentiment_score: float      # -1.0 to +1.0
    sentiment_confidence: float # 0.0 to 1.0
    entities: list[EntityResult]
    event_type: str             # e.g. "earnings_beat"
    event_confidence: float
    matched_keywords: list[str]
    success: bool
    error: str | None = None


class BatchRequest(BaseModel):
    articles: list[AnalyzeRequest]


# ── Endpoints ────────────────────────────────────────────────

@app.get("/health")
def health_check():
    """
    NestJS calls this before sending articles to confirm service is alive.
    Returns loading/degraded while FinBERT is downloading.
    """
    import services.sentiment as _sent
    if _sent._loading:
        return {
            "status": "loading",
            "service": "geothread-nlp",
            "models_loaded": False,
            "message": "FinBERT model is loading...",
        }
    if _sent._load_error:
        return {
            "status": "degraded",
            "service": "geothread-nlp",
            "models_loaded": False,
            "error": _sent._load_error,
        }
    return {
        "status": "healthy",
        "service": "geothread-nlp",
        "models_loaded": _sent.SENTIMENT_PIPELINE is not None,
        "model_variant": "finetuned" if USE_FINETUNED else "base",
    }


@app.post("/analyze", response_model=AnalyzeResponse)
def analyze_article(request: AnalyzeRequest):
    """
    Analyze one news article.
    Runs sentiment + entity extraction + event classification in sequence.
    Returns all results combined in one JSON response.
    """
    try:
        # Combine title and summary for sentiment — more context = better result
        text_for_sentiment = f"{request.title}. {request.summary}".strip()
        sentiment = analyze_sentiment(text_for_sentiment)

        # Pass title and summary separately so title mentions get a relevance bonus
        entities_raw = extract_entities(request.title, request.summary)
        entities = [EntityResult(**e) for e in entities_raw]

        classification = classify_event(request.title, request.summary)

        return AnalyzeResponse(
            article_id=request.article_id,
            sentiment_label=sentiment["label"],
            sentiment_score=sentiment["score"],
            sentiment_confidence=sentiment["confidence"],
            entities=entities,
            event_type=classification["event_type"],
            event_confidence=classification["confidence"],
            matched_keywords=classification["matched_keywords"],
            success=True,
        )

    except Exception as e:
        # Log the error but return a valid response — never crash the server
        print(f"Error processing article {request.article_id}:")
        print(traceback.format_exc())

        return AnalyzeResponse(
            article_id=request.article_id,
            sentiment_label="neutral",
            sentiment_score=0.0,
            sentiment_confidence=0.0,
            entities=[],
            event_type="unknown",
            event_confidence=0.0,
            matched_keywords=[],
            success=False,
            error=str(e),
        )


@app.post("/batch")
def analyze_batch(request: BatchRequest):
    """
    Analyze multiple articles at once.
    More efficient than calling /analyze separately for each one.
    """
    results = []
    for article in request.articles:
        result = analyze_article(article)
        results.append(result)

    return {
        "results": results,
        "total": len(results),
        "successful": sum(1 for r in results if r.success),
        "failed": sum(1 for r in results if not r.success),
    }

# Add this new endpoint to your existing main.py
@app.get("/history/{ticker}")
async def get_price_history(ticker: str, days: int = 400):
    print(f"[NLP] Fetching history for {ticker} (days={days})")
    try:
        # Try yfinance first
        stock = yf.Ticker(ticker)
        
        # Fetch daily OHLCV data
        end   = datetime.now()
        start = end - timedelta(days=days)
        
        df = stock.history(start=start, end=end, interval="1d")
        
        if df is not None and not df.empty:
            print(f"[NLP] Success via yfinance: {len(df)} days for {ticker}")
            # Convert to the same format our NestJS service expects
            history = []
            prev_close = None
            
            for date, row in df.iterrows():
                close     = float(row['Close'])
                change    = round(close - prev_close, 2) if prev_close else 0.0
                change_pct = round((change / prev_close * 100), 2) if prev_close else 0.0
                
                history.append({
                    "date":      date.strftime("%Y-%m-%d"),
                    "open":      round(float(row['Open']),   2),
                    "high":      round(float(row['High']),   2),
                    "low":       round(float(row['Low']),    2),
                    "close":     close,
                    "volume":    int(row['Volume']),
                    "changeAmt": change,
                    "changePct": change_pct,
                })
                prev_close = close
            
            return {"ticker": ticker, "history": history, "source": "yfinance"}
        
        # Fallback to a secondary source (placeholder for Google Finance or similar)
        # Note: Real scraping would require BeautifulSoup/requests
        # For now, we'll try a different ticker suffix or just return empty if yf fails
        print(f"[NLP] yfinance empty for {ticker}, trying fallback...")
        
        # If it's a major index like SPY/QQQ, yf is usually reliable. 
        # For international tickers, yf sometimes needs a suffix.

        return {"ticker": ticker, "history": [], "error": "No data found"}
    
    except Exception as e:
        print(f"[NLP] Error fetching history for {ticker}: {str(e)}")
        return {"ticker": ticker, "history": [], "error": str(e)}