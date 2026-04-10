"""
Tests for the sentiment analysis service (services.sentiment).
"""

import pytest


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


class TestPositiveSentiment:

    def test_positive_text(self, mock_finbert, sentiment_mod):
        mock_finbert.side_effect = _fake_pipeline
        result = sentiment_mod.analyze_sentiment("The company posted great growth and record profits")
        assert result["label"] == "positive"
        assert result["score"] > 0
        assert result["confidence"] > 0.5

    def test_positive_with_beat_estimates(self, mock_finbert, sentiment_mod):
        mock_finbert.side_effect = _fake_pipeline
        result = sentiment_mod.analyze_sentiment("Earnings beat estimates with strong revenue growth")
        assert result["label"] == "positive"
        assert result["score"] > 0

    def test_positive_score_range(self, mock_finbert, sentiment_mod):
        mock_finbert.side_effect = _fake_pipeline
        result = sentiment_mod.analyze_sentiment("The stock surged with massive gains")
        assert -1.0 <= result["score"] <= 1.0
        assert 0.0 <= result["confidence"] <= 1.0

    def test_positive_has_all_scores(self, mock_finbert, sentiment_mod):
        mock_finbert.side_effect = _fake_pipeline
        result = sentiment_mod.analyze_sentiment("Positive outlook with great performance")
        assert "positive" in result["scores"]
        assert "negative" in result["scores"]
        assert "neutral" in result["scores"]


class TestNegativeSentiment:

    def test_negative_text(self, mock_finbert, sentiment_mod):
        mock_finbert.side_effect = _fake_pipeline
        result = sentiment_mod.analyze_sentiment("The company reported bad results and a huge loss")
        assert result["label"] == "negative"
        assert result["score"] < 0
        assert result["confidence"] > 0.5

    def test_negative_with_miss(self, mock_finbert, sentiment_mod):
        mock_finbert.side_effect = _fake_pipeline
        result = sentiment_mod.analyze_sentiment("Earnings miss expectations as revenue fell sharply")
        assert result["label"] == "negative"
        assert result["score"] < 0

    def test_negative_score_range(self, mock_finbert, sentiment_mod):
        mock_finbert.side_effect = _fake_pipeline
        result = sentiment_mod.analyze_sentiment("Stock crash and disappointing decline")
        assert -1.0 <= result["score"] <= 1.0
        assert 0.0 <= result["confidence"] <= 1.0


class TestNeutralSentiment:

    def test_neutral_text(self, mock_finbert, sentiment_mod):
        mock_finbert.side_effect = _fake_pipeline
        result = sentiment_mod.analyze_sentiment("The company held its annual shareholder meeting today")
        assert result["label"] == "neutral"

    def test_neutral_score_near_zero(self, mock_finbert, sentiment_mod):
        mock_finbert.side_effect = _fake_pipeline
        result = sentiment_mod.analyze_sentiment("The board discussed routine matters at the meeting")
        assert abs(result["score"]) < 0.5


class TestEmptyTextHandling:

    def test_empty_string(self, sentiment_mod):
        result = sentiment_mod.analyze_sentiment("")
        assert result["label"] == "neutral"
        assert result["score"] == 0.0
        assert result["confidence"] == 1.0
        assert result["scores"]["neutral"] == 1.0

    def test_whitespace_only(self, sentiment_mod):
        result = sentiment_mod.analyze_sentiment("   ")
        assert result["label"] == "neutral"
        assert result["score"] == 0.0

    def test_empty_string_after_truncation(self, sentiment_mod):
        result = sentiment_mod.analyze_sentiment("     \n\t  ")
        assert result["label"] == "neutral"


class TestLongTextHandling:

    def test_long_text_is_truncated(self, mock_finbert, sentiment_mod):
        mock_finbert.side_effect = _fake_pipeline
        long_text = "positive " * 200
        result = sentiment_mod.analyze_sentiment(long_text)
        assert result["label"] == "positive"

    def test_text_over_512_chars(self, mock_finbert, sentiment_mod):
        mock_finbert.side_effect = _fake_pipeline
        text = "The company reported great results. " * 50
        assert len(text) > 512
        result = sentiment_mod.analyze_sentiment(text)
        assert "label" in result
        assert "score" in result
        assert "confidence" in result


class TestBatchSentiment:

    def test_multiple_texts(self, mock_finbert, sentiment_mod):
        mock_finbert.side_effect = _fake_pipeline
        texts = [
            "Great growth and record profits",
            "Bad results and huge loss",
            "The meeting was held today",
        ]
        results = [sentiment_mod.analyze_sentiment(t) for t in texts]
        assert len(results) == 3
        assert results[0]["label"] == "positive"
        assert results[1]["label"] == "negative"
        assert results[2]["label"] == "neutral"

    def test_batch_with_empty(self, mock_finbert, sentiment_mod):
        mock_finbert.side_effect = _fake_pipeline
        texts = ["positive news", "", "negative decline"]
        results = [sentiment_mod.analyze_sentiment(t) for t in texts]
        assert len(results) == 3
        assert results[0]["label"] == "positive"
        assert results[1]["label"] == "neutral"
        assert results[2]["label"] == "negative"


class TestSentimentReturnFormat:

    def test_return_keys(self, mock_finbert, sentiment_mod):
        mock_finbert.side_effect = _fake_pipeline
        result = sentiment_mod.analyze_sentiment("Test text")
        assert "label" in result
        assert "score" in result
        assert "confidence" in result
        assert "scores" in result

    def test_label_values(self, mock_finbert, sentiment_mod):
        mock_finbert.side_effect = _fake_pipeline
        result = sentiment_mod.analyze_sentiment("Test")
        assert result["label"] in ("positive", "negative", "neutral")

    def test_score_is_float(self, mock_finbert, sentiment_mod):
        mock_finbert.side_effect = _fake_pipeline
        result = sentiment_mod.analyze_sentiment("Test")
        assert isinstance(result["score"], float)
        assert isinstance(result["confidence"], float)

    def test_scores_dict_has_all_labels(self, mock_finbert, sentiment_mod):
        mock_finbert.side_effect = _fake_pipeline
        result = sentiment_mod.analyze_sentiment("Test")
        assert isinstance(result["scores"], dict)
        for label in ("positive", "negative", "neutral"):
            assert label in result["scores"]
            assert isinstance(result["scores"][label], float)
