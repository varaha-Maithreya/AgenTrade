"""
Tests for the entity extraction service (services.ner).
"""

import pytest


class TestCompanyNameExtraction:

    def test_single_company_in_title(self, ner_mod):
        results = ner_mod.extract_entities("Nvidia reports strong earnings")
        assert len(results) >= 1
        tickers = [r["ticker"] for r in results]
        assert "NVDA" in tickers

    def test_single_company_in_summary(self, ner_mod):
        results = ner_mod.extract_entities("Market update", "Nvidia announced new products today")
        assert len(results) >= 1
        tickers = [r["ticker"] for r in results]
        assert "NVDA" in tickers

    def test_multiple_companies(self, ner_mod):
        results = ner_mod.extract_entities("Nvidia and Apple compete in AI market")
        tickers = [r["ticker"] for r in results]
        assert "NVDA" in tickers
        assert "AAPL" in tickers

    def test_company_with_full_name(self, ner_mod):
        results = ner_mod.extract_entities("Microsoft Corporation announces new cloud services")
        tickers = [r["ticker"] for r in results]
        assert "MSFT" in tickers

    def test_company_alias_matching(self, ner_mod):
        results = ner_mod.extract_entities("Tesla Inc reports quarterly results")
        tickers = [r["ticker"] for r in results]
        assert "TSLA" in tickers


class TestTickerExtraction:

    def test_tech_companies(self, ner_mod):
        title = "Apple and Microsoft partner on new initiative"
        results = ner_mod.extract_entities(title)
        tickers = {r["ticker"] for r in results}
        assert "AAPL" in tickers
        assert "MSFT" in tickers

    def test_ticker_is_valid(self, ner_mod):
        results = ner_mod.extract_entities("Nvidia and Tesla are growing")
        for r in results:
            assert r["ticker"] in ner_mod.VALID_TICKERS

    def test_all_aliases_map_to_valid_tickers(self, ner_mod):
        for alias, ticker in ner_mod.COMPANY_ALIASES.items():
            assert ticker in ner_mod.VALID_TICKERS
            assert isinstance(ticker, str)
            assert len(ticker) > 0


class TestPersonNameExtraction:

    def test_no_false_positives_for_organizations(self, ner_mod):
        results = ner_mod.extract_entities("The weather forecast for today")
        assert results == []

    def test_mixed_content(self, ner_mod):
        results = ner_mod.extract_entities("General news with no company mentions")
        assert results == []


class TestEventTypeDetection:

    def test_earnings_context(self, ner_mod):
        results = ner_mod.extract_entities(
            "Nvidia earnings beat",
            "Nvidia reported record profit exceeding all estimates"
        )
        assert len(results) >= 1
        assert results[0]["ticker"] == "NVDA"

    def test_merger_context(self, ner_mod):
        results = ner_mod.extract_entities("Apple acquires startup")
        assert len(results) >= 1


class TestEmptyTextHandling:

    def test_empty_title(self, ner_mod):
        results = ner_mod.extract_entities("")
        assert results == []

    def test_empty_title_and_summary(self, ner_mod):
        results = ner_mod.extract_entities("", "")
        assert results == []

    def test_whitespace_only(self, ner_mod):
        results = ner_mod.extract_entities("   ", "   ")
        assert results == []


class TestRelevanceScore:

    def test_title_mention_boosts_relevance(self, ner_mod):
        results_title = ner_mod.extract_entities("Nvidia announces new products", "Some summary text about the market")
        results_summary = ner_mod.extract_entities("Market update", "Nvidia announced new products")
        title_score = results_title[0]["relevance_score"] if results_title else 0
        summary_score = results_summary[0]["relevance_score"] if results_summary else 0
        assert title_score >= summary_score

    def test_relevance_score_range(self, ner_mod):
        results = ner_mod.extract_entities("Nvidia and Apple are companies", "Nvidia Apple Nvidia Apple Nvidia")
        for r in results:
            assert 0.0 <= r["relevance_score"] <= 1.0

    def test_results_sorted_by_relevance(self, ner_mod):
        results = ner_mod.extract_entities("Nvidia and Apple compete", "Apple and Nvidia in the market")
        if len(results) > 1:
            for i in range(len(results) - 1):
                assert results[i]["relevance_score"] >= results[i + 1]["relevance_score"]


class TestEntityResultFormat:

    def test_entity_keys(self, ner_mod):
        results = ner_mod.extract_entities("Nvidia reports earnings")
        assert len(results) >= 1
        entity = results[0]
        assert "ticker" in entity
        assert "name" in entity
        assert "relevance_score" in entity
        assert "mention_count" in entity
        assert "in_title" in entity

    def test_mention_count(self, ner_mod):
        results = ner_mod.extract_entities("Nvidia Nvidia Nvidia", "Nvidia mentioned again")
        nvda = [r for r in results if r["ticker"] == "NVDA"]
        assert len(nvda) >= 1
        assert nvda[0]["mention_count"] >= 1

    def test_in_title_flag(self, ner_mod):
        results = ner_mod.extract_entities("Nvidia reports", "Summary about Nvidia")
        nvda = [r for r in results if r["ticker"] == "NVDA"]
        assert len(nvda) >= 1
        assert nvda[0]["in_title"] is True

    def test_in_title_false(self, ner_mod):
        results = ner_mod.extract_entities("Market update", "Nvidia announced something")
        nvda = [r for r in results if r["ticker"] == "NVDA"]
        assert len(nvda) >= 1
        assert nvda[0]["in_title"] is False

    def test_name_is_string(self, ner_mod):
        results = ner_mod.extract_entities("Nvidia reports")
        for r in results:
            assert isinstance(r["name"], str)
            assert len(r["name"]) > 0

    def test_relevance_score_is_float(self, ner_mod):
        results = ner_mod.extract_entities("Nvidia reports")
        for r in results:
            assert isinstance(r["relevance_score"], float)

    def test_mention_count_is_int(self, ner_mod):
        results = ner_mod.extract_entities("Nvidia reports")
        for r in results:
            assert isinstance(r["mention_count"], int)

    def test_in_title_is_bool(self, ner_mod):
        results = ner_mod.extract_entities("Nvidia reports")
        for r in results:
            assert isinstance(r["in_title"], bool)


class TestAliasWordBoundaries:

    def test_alias_inside_longer_word_is_ignored(self, ner_mod):
        results = ner_mod.extract_entities("Metal prices rise as startups in major cities expand")
        tickers = {r["ticker"] for r in results}
        assert "META" not in tickers
        assert "UPS" not in tickers
        assert "C" not in tickers

    def test_common_word_alias_is_ignored_by_string_matching(self, ner_mod):
        results = ner_mod.extract_entities("Yields climb 25 bp as markets see ups and downs")
        tickers = {r["ticker"] for r in results}
        assert "BP" not in tickers
        assert "UPS" not in tickers

    def test_standalone_alias_still_matches(self, ner_mod):
        results = ner_mod.extract_entities("Meta unveils new AI model")
        assert "META" in {r["ticker"] for r in results}
