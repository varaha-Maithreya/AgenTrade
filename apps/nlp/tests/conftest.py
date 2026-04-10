"""
Shared fixtures for all NLP service tests.
ALL heavy ML models are mocked at import time via sys.modules patching.
"""

import sys
import os
from unittest.mock import MagicMock

# ── STEP 1: Mock heavy packages BEFORE anything imports them ──

def _fake_pipeline(text, **kwargs):
    text_lower = text.lower()
    if any(w in text_lower for w in ["positive", "good", "great", "beat", "record", "profit", "growth", "surge", "rise", "gain"]):
        return [
            {"label": "positive", "score": 0.85},
            {"label": "negative", "score": 0.05},
            {"label": "neutral", "score": 0.10},
        ]
    elif any(w in text_lower for w in ["negative", "bad", "loss", "miss", "decline", "fall", "drop", "crash", "fail", "disappointing"]):
        return [
            {"label": "positive", "score": 0.05},
            {"label": "negative", "score": 0.88},
            {"label": "neutral", "score": 0.07},
        ]
    else:
        return [
            {"label": "positive", "score": 0.20},
            {"label": "negative", "score": 0.15},
            {"label": "neutral", "score": 0.65},
        ]

# Mock yfinance
_mock_yf = MagicMock()
_mock_yf.Ticker = MagicMock()
sys.modules["yfinance"] = _mock_yf

# Mock transformers
_mock_pipeline = MagicMock(side_effect=_fake_pipeline)
_mock_transformers = MagicMock()
_mock_transformers.pipeline = MagicMock(return_value=_mock_pipeline)
sys.modules["transformers"] = _mock_transformers

# Mock spacy
_mock_nlp = MagicMock()
_mock_spacy = MagicMock()
_mock_spacy.load = MagicMock(return_value=_mock_nlp)
sys.modules["spacy"] = _mock_spacy

# ── STEP 2: Import the real modules (they'll get our mocks) ──

import importlib.util
import pytest
from fastapi.testclient import TestClient

_services_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "services"))
_root_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if _root_dir not in sys.path:
    sys.path.insert(0, _root_dir)

# Load services.sentiment
_sent_spec = importlib.util.spec_from_file_location(
    "services.sentiment", os.path.join(_services_dir, "sentiment.py")
)
_sent_mod = importlib.util.module_from_spec(_sent_spec)
sys.modules["services.sentiment"] = _sent_mod
_sent_spec.loader.exec_module(_sent_mod)
_sent_mod.SENTIMENT_PIPELINE = _mock_pipeline

# Load services.ner
_ner_spec = importlib.util.spec_from_file_location(
    "services.ner", os.path.join(_services_dir, "ner.py")
)
_ner_mod = importlib.util.module_from_spec(_ner_spec)
sys.modules["services.ner"] = _ner_mod
_ner_spec.loader.exec_module(_ner_mod)
_ner_mod.NLP = _mock_nlp

COMPANY_ALIASES = {
    "apple": "AAPL", "apple inc": "AAPL",
    "microsoft": "MSFT", "microsoft corporation": "MSFT",
    "nvidia": "NVDA", "nvidia corporation": "NVDA",
    "alphabet": "GOOGL", "google": "GOOGL", "alphabet inc": "GOOGL",
    "meta": "META", "meta platforms": "META", "facebook": "META",
    "amazon": "AMZN", "amazon.com": "AMZN",
    "tesla": "TSLA", "tesla inc": "TSLA",
    "amd": "AMD", "advanced micro devices": "AMD",
    "intel": "INTC", "intel corporation": "INTC",
    "oracle": "ORCL", "oracle corporation": "ORCL",
    "exxon": "XOM", "exxonmobil": "XOM", "exxon mobil": "XOM",
    "chevron": "CVX",
    "bp": "BP", "bp plc": "BP",
    "shell": "SHEL",
    "jpmorgan": "JPM", "jp morgan": "JPM", "jpmorgan chase": "JPM",
    "bank of america": "BAC",
    "goldman sachs": "GS", "goldman": "GS",
    "morgan stanley": "MS",
    "visa": "V",
    "mastercard": "MA",
    "citigroup": "C", "citi": "C",
    "wells fargo": "WFC",
    "berkshire hathaway": "BRK-B", "berkshire": "BRK-B",
    "lockheed martin": "LMT", "lockheed": "LMT",
    "raytheon": "RTX",
    "boeing": "BA",
    "johnson & johnson": "JNJ", "johnson and johnson": "JNJ",
    "pfizer": "PFE",
    "walmart": "WMT",
    "costco": "COST",
    "nike": "NKE",
    "starbucks": "SBUX",
    "coca-cola": "KO", "coca cola": "KO",
    "pepsico": "PEP", "pepsi": "PEP",
}
_ner_mod.COMPANY_ALIASES = COMPANY_ALIASES
_ner_mod.VALID_TICKERS = set(COMPANY_ALIASES.values())

# Load services.classifier
_cls_spec = importlib.util.spec_from_file_location(
    "services.classifier", os.path.join(_services_dir, "classifier.py")
)
_cls_mod = importlib.util.module_from_spec(_cls_spec)
sys.modules["services.classifier"] = _cls_mod
_cls_spec.loader.exec_module(_cls_mod)

# Load services.utils
_utils_spec = importlib.util.spec_from_file_location(
    "services.utils", os.path.join(_services_dir, "utils.py")
)
_utils_mod = importlib.util.module_from_spec(_utils_spec)
sys.modules["services.utils"] = _utils_mod
_utils_spec.loader.exec_module(_utils_mod)

# Load main.py (will use our mocked modules)
_main_spec = importlib.util.spec_from_file_location(
    "main", os.path.join(_root_dir, "main.py")
)
_main_mod = importlib.util.module_from_spec(_main_spec)
sys.modules["main"] = _main_mod
_main_spec.loader.exec_module(_main_mod)
app = _main_mod.app

# ── Fixtures ──────────────────────────────────────────────────

@pytest.fixture
def sentiment_mod():
    return _sent_mod

@pytest.fixture
def ner_mod():
    return _ner_mod

@pytest.fixture
def classifier_mod():
    return _cls_mod

@pytest.fixture
def utils_mod():
    return _utils_mod

@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c

@pytest.fixture
def mock_finbert():
    yield _mock_pipeline

@pytest.fixture
def mock_nlp():
    yield _mock_nlp

@pytest.fixture
def sample_article():
    return {
        "article_id": "test-001",
        "title": "Nvidia beats estimates with record earnings",
        "summary": "Nvidia reported record profit this quarter, beating all analyst expectations with strong earnings growth.",
    }

@pytest.fixture
def sample_articles():
    return [
        {
            "article_id": "test-001",
            "title": "Nvidia beats estimates with record earnings",
            "summary": "Nvidia reported record profit this quarter, beating all analyst expectations.",
        },
        {
            "article_id": "test-002",
            "title": "Tesla faces disappointing earnings miss",
            "summary": "Tesla missed estimates as revenue fell below forecast amid production issues.",
        },
        {
            "article_id": "test-003",
            "title": "Apple announces new product launch",
            "summary": "Apple unveils its latest device at the annual developer conference.",
        },
    ]
