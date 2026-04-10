"""
Tests for keyword extraction and event classification (services.classifier).
"""

import pytest
from services.classifier import classify_event, EVENT_KEYWORDS


class TestKeywordExtraction:

    def test_earnings_beat_keywords(self):
        result = classify_event("Company beats estimates with record profit")
        assert result["event_type"] == "earnings_beat"
        assert len(result["matched_keywords"]) >= 1

    def test_earnings_miss_keywords(self):
        result = classify_event("Company missed estimates and disappointed analysts")
        assert result["event_type"] == "earnings_miss"
        assert len(result["matched_keywords"]) >= 1

    def test_shipping_disruption_keywords(self):
        result = classify_event("Red sea shipping disruption affects container ship routes")
        assert result["event_type"] == "shipping_disruption"
        assert len(result["matched_keywords"]) >= 1

    def test_oil_price_keywords(self):
        result = classify_event("Oil price spike as crude oil reaches new highs")
        assert result["event_type"] == "oil_price_spike"
        assert len(result["matched_keywords"]) >= 1

    def test_merger_acquisition_keywords(self):
        result = classify_event("Company A agrees to buy Company B in major acquisition")
        assert result["event_type"] == "merger_acquisition"
        assert len(result["matched_keywords"]) >= 1

    def test_geopolitical_conflict_keywords(self):
        result = classify_event("Military escalation as troops deployed to border")
        assert result["event_type"] == "geopolitical_conflict"
        assert len(result["matched_keywords"]) >= 1

    def test_layoffs_keywords(self):
        result = classify_event("Company announces layoffs and workforce reduction")
        assert result["event_type"] == "layoffs"
        assert len(result["matched_keywords"]) >= 1

    def test_product_launch_keywords(self):
        result = classify_event("Company unveils new product at annual launch event")
        assert result["event_type"] == "product_launch"
        assert len(result["matched_keywords"]) >= 1


class TestKeywordCountLimiting:

    def test_single_keyword_match(self):
        result = classify_event("Company reports layoffs today")
        assert result["event_type"] == "layoffs"
        assert len(result["matched_keywords"]) >= 1

    def test_multiple_keyword_match(self):
        result = classify_event(
            "Company announces layoffs with job cuts and workforce reduction"
        )
        assert result["event_type"] == "layoffs"
        assert len(result["matched_keywords"]) >= 2

    def test_matched_keywords_are_from_keyword_list(self):
        result = classify_event("Company beats estimates with record profit and strong earnings")
        for kw in result["matched_keywords"]:
            assert kw in EVENT_KEYWORDS.get("earnings_beat", [])

    def test_best_match_wins(self):
        text = "Company beats estimates with record profit"
        result = classify_event(text)
        assert result["event_type"] == "earnings_beat"
        assert result["event_type"] != "unknown"


class TestEmptyTextHandling:

    def test_empty_title(self):
        result = classify_event("")
        assert result["event_type"] == "unknown"
        assert result["confidence"] == 0.0
        assert result["matched_keywords"] == []

    def test_empty_title_and_summary(self):
        result = classify_event("", "")
        assert result["event_type"] == "unknown"
        assert result["confidence"] == 0.0

    def test_whitespace_only(self):
        result = classify_event("   ", "   ")
        assert result["event_type"] == "unknown"

    def test_no_matching_keywords(self):
        result = classify_event("The weather was nice today")
        assert result["event_type"] == "unknown"
        assert result["confidence"] == 0.0
        assert result["matched_keywords"] == []


class TestSingleWordText:

    def test_single_word(self):
        result = classify_event("layoffs")
        assert result["event_type"] == "layoffs"
        assert result["confidence"] == 0.50

    def test_single_word_no_match(self):
        result = classify_event("hello")
        assert result["event_type"] == "unknown"
        assert result["confidence"] == 0.0


class TestConfidenceScoring:

    def test_one_keyword_confidence(self):
        result = classify_event("Company announces layoffs")
        assert result["confidence"] == 0.50

    def test_two_keywords_confidence(self):
        result = classify_event("Company announces layoffs and job cuts")
        assert result["confidence"] == 0.70

    def test_three_plus_keywords_confidence(self):
        result = classify_event(
            "Company announces layoffs with job cuts and workforce reduction"
        )
        assert result["confidence"] == 0.90


class TestEventClassificationFormat:

    def test_return_keys(self):
        result = classify_event("Company beats estimates")
        assert "event_type" in result
        assert "confidence" in result
        assert "matched_keywords" in result

    def test_event_type_is_string(self):
        result = classify_event("Test")
        assert isinstance(result["event_type"], str)

    def test_confidence_is_float(self):
        result = classify_event("Test")
        assert isinstance(result["confidence"], float)
        assert 0.0 <= result["confidence"] <= 1.0

    def test_matched_keywords_is_list(self):
        result = classify_event("Test")
        assert isinstance(result["matched_keywords"], list)

    def test_all_keywords_are_strings(self):
        result = classify_event("Company beats estimates with record profit")
        for kw in result["matched_keywords"]:
            assert isinstance(kw, str)


class TestAllEventTypes:

    @pytest.mark.parametrize(
        "text,expected_event",
        [
            ("red sea shipping disruption", "shipping_disruption"),
            ("oil price spike and crude oil", "oil_price_spike"),
            ("fed hikes interest rates", "interest_rate_hike"),
            ("fed cuts rates and easing monetary", "interest_rate_cut"),
            ("military invasion and troops deployed", "geopolitical_conflict"),
            ("chip shortage and semiconductor shortage", "semiconductor_shortage"),
            ("new tariff and trade war", "trade_war"),
            ("pandemic outbreak and lockdown", "pandemic_outbreak"),
            ("earthquake and flood damage", "natural_disaster"),
            ("crop failure and food shortage", "food_shortage"),
            ("defense budget increase and military spending", "defense_budget_increase"),
            ("currency collapse and hyperinflation", "currency_crisis"),
            ("earnings beat and record profit", "earnings_beat"),
            ("earnings miss and missed estimates", "earnings_miss"),
            ("merger and acquisition deal", "merger_acquisition"),
            ("fda approval and regulatory action", "regulatory_action"),
            ("company launches new product", "product_launch"),
            ("layoffs and job cuts", "layoffs"),
        ],
    )
    def test_event_type_detection(self, text, expected_event):
        result = classify_event(text)
        assert result["event_type"] == expected_event
        assert result["confidence"] > 0.0
        assert len(result["matched_keywords"]) >= 1
