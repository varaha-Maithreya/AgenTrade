import pytest
from services.classifier import classify_event

class TestClassifyEvent:

    def test_high_confidence_match(self):
        # 3 keywords should give 0.9 confidence
        title = "Company reports record profit and earnings beat"
        summary = "They beat estimates significantly this quarter."
        result = classify_event(title, summary)
        assert result["event_type"] == "earnings_beat"
        assert result["confidence"] == 0.90
        assert set(result["matched_keywords"]) == {"record profit", "earnings beat", "beat estimates"}

    def test_medium_confidence_match(self):
        # 2 keywords should give 0.7 confidence
        title = "Fed raises rates again"
        summary = "Another rate hike announced today."
        result = classify_event(title, summary)
        assert result["event_type"] == "interest_rate_hike"
        assert result["confidence"] == 0.70
        assert set(result["matched_keywords"]) == {"raises rates", "rate hike"}

    def test_low_confidence_match(self):
        # 1 keyword should give 0.5 confidence
        title = "New oil price spike expected"
        summary = "Analysts are worried."
        result = classify_event(title, summary)
        assert result["event_type"] == "oil_price_spike"
        assert result["confidence"] == 0.50
        assert result["matched_keywords"] == ["oil price"]

    def test_no_match(self):
        title = "Company holds annual picnic"
        summary = "Everyone had a great time."
        result = classify_event(title, summary)
        assert result["event_type"] == "unknown"
        assert result["confidence"] == 0.0
        assert result["matched_keywords"] == []

    def test_multiple_event_types(self):
        # 2 keywords for shipping_disruption, 1 for oil_price_spike
        # "suez" and "suez canal" and "shipping disruption" all match "suez canal blocked causing shipping disruption"
        # Let's use a cleaner test case: 2 keywords for earnings_beat, 1 for layoffs
        title = "Earnings beat estimates despite layoffs"
        summary = "The company exceeded expectations."
        result = classify_event(title, summary)
        assert result["event_type"] == "earnings_beat"
        assert result["confidence"] == 0.70
        assert set(result["matched_keywords"]) == {"earnings beat", "beat estimates"}

    def test_empty_input(self):
        result = classify_event("", "")
        assert result["event_type"] == "unknown"
        assert result["confidence"] == 0.0
        assert result["matched_keywords"] == []

    def test_whitespace_only(self):
        result = classify_event("   ", "\n \t")
        assert result["event_type"] == "unknown"
        assert result["confidence"] == 0.0
        assert result["matched_keywords"] == []

    def test_case_insensitivity(self):
        title = "EARNINGS BEAT ANNOUNCED"
        summary = "RECORD PROFIT FOR THE YEAR"
        result = classify_event(title, summary)
        assert result["event_type"] == "earnings_beat"
        assert result["confidence"] == 0.70
        assert set(result["matched_keywords"]) == {"earnings beat", "record profit"}
