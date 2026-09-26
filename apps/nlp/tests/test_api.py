"""
Tests for the FastAPI endpoints (main.py).
"""

import shutil

import pytest


class TestHealthEndpoint:

    def test_health_returns_200(self, client):
        response = client.get("/health")
        assert response.status_code == 200

    def test_health_status(self, client):
        response = client.get("/health")
        data = response.json()
        assert data["status"] == "healthy"

    def test_health_service_name(self, client):
        response = client.get("/health")
        data = response.json()
        assert data["service"] == "agentrade-nlp"

    def test_health_models_loaded(self, client):
        response = client.get("/health")
        data = response.json()
        assert data["models"]["sentiment"] is True


class TestAnalyzeEndpoint:

    def test_analyze_returns_200(self, client, mock_finbert, mock_nlp):
        payload = {
            "article_id": "test-1",
            "title": "Nvidia beats estimates with record profit",
            "summary": "Strong earnings growth reported this quarter.",
        }
        response = client.post("/analyze", json=payload)
        assert response.status_code == 200

    def test_analyze_response_has_article_id(self, client, mock_finbert, mock_nlp):
        payload = {
            "article_id": "test-123",
            "title": "Test article",
            "summary": "Test summary",
        }
        response = client.post("/analyze", json=payload)
        data = response.json()
        assert data["article_id"] == "test-123"

    def test_analyze_response_has_sentiment(self, client, mock_finbert, mock_nlp):
        payload = {
            "article_id": "test-1",
            "title": "Nvidia beats estimates with record profit",
            "summary": "Strong earnings growth.",
        }
        response = client.post("/analyze", json=payload)
        data = response.json()
        assert "sentiment_label" in data
        assert "sentiment_score" in data
        assert "sentiment_confidence" in data

    def test_analyze_response_has_entities(self, client, mock_finbert, mock_nlp):
        payload = {
            "article_id": "test-1",
            "title": "Nvidia reports earnings",
            "summary": "Nvidia announced results.",
        }
        response = client.post("/analyze", json=payload)
        data = response.json()
        assert "entities" in data
        assert isinstance(data["entities"], list)

    def test_analyze_response_has_event_type(self, client, mock_finbert, mock_nlp):
        payload = {
            "article_id": "test-1",
            "title": "Nvidia beats estimates with record profit",
            "summary": "Strong earnings growth.",
        }
        response = client.post("/analyze", json=payload)
        data = response.json()
        assert "event_type" in data
        assert "event_confidence" in data
        assert "matched_keywords" in data

    def test_analyze_success_flag(self, client, mock_finbert, mock_nlp):
        payload = {
            "article_id": "test-1",
            "title": "Test article",
            "summary": "Test summary",
        }
        response = client.post("/analyze", json=payload)
        data = response.json()
        assert data["success"] is True

    def test_analyze_with_empty_summary(self, client, mock_finbert, mock_nlp):
        payload = {
            "article_id": "test-1",
            "title": "Test article",
            "summary": "",
        }
        response = client.post("/analyze", json=payload)
        assert response.status_code == 200

    def test_analyze_positive_sentiment(self, client, mock_finbert, mock_nlp):
        payload = {
            "article_id": "test-1",
            "title": "Great growth and positive outlook",
            "summary": "Record profits and strong performance.",
        }
        response = client.post("/analyze", json=payload)
        data = response.json()
        assert data["sentiment_label"] == "positive"
        assert data["sentiment_score"] > 0

    def test_analyze_negative_sentiment(self, client, mock_finbert, mock_nlp):
        payload = {
            "article_id": "test-1",
            "title": "Bad results and negative outlook",
            "summary": "Losses and disappointing decline.",
        }
        response = client.post("/analyze", json=payload)
        data = response.json()
        assert data["sentiment_label"] == "negative"
        assert data["sentiment_score"] < 0


class TestErrorResponses:

    def test_missing_article_id(self, client):
        payload = {
            "title": "Test article",
            "summary": "Test summary",
        }
        response = client.post("/analyze", json=payload)
        assert response.status_code == 422

    def test_missing_title(self, client):
        payload = {
            "article_id": "test-1",
            "summary": "Test summary",
        }
        response = client.post("/analyze", json=payload)
        assert response.status_code == 422

    def test_invalid_data_type(self, client):
        payload = {
            "article_id": 123,
            "title": 456,
            "summary": "Test",
        }
        response = client.post("/analyze", json=payload)
        assert response.status_code == 422

    def test_empty_request_body(self, client):
        response = client.post("/analyze", json={})
        assert response.status_code == 422


class TestResponseFormat:

    def test_analyze_response_format(self, client, mock_finbert, mock_nlp):
        payload = {
            "article_id": "test-1",
            "title": "Test article",
            "summary": "Test summary",
        }
        response = client.post("/analyze", json=payload)
        data = response.json()
        required_keys = [
            "article_id",
            "sentiment_label",
            "sentiment_score",
            "sentiment_confidence",
            "entities",
            "event_type",
            "event_confidence",
            "matched_keywords",
            "success",
            "error",
        ]
        for key in required_keys:
            assert key in data

    def test_entity_result_format(self, client, mock_finbert, mock_nlp):
        payload = {
            "article_id": "test-1",
            "title": "Nvidia reports earnings",
            "summary": "Nvidia announced results today.",
        }
        response = client.post("/analyze", json=payload)
        data = response.json()
        if data["entities"]:
            entity = data["entities"][0]
            entity_keys = ["ticker", "name", "relevance_score", "mention_count", "in_title"]
            for key in entity_keys:
                assert key in entity

    def test_sentiment_label_values(self, client, mock_finbert, mock_nlp):
        payload = {
            "article_id": "test-1",
            "title": "Test article",
            "summary": "Test summary",
        }
        response = client.post("/analyze", json=payload)
        data = response.json()
        assert data["sentiment_label"] in ("positive", "negative", "neutral")

    def test_sentiment_score_range(self, client, mock_finbert, mock_nlp):
        payload = {
            "article_id": "test-1",
            "title": "Test article",
            "summary": "Test summary",
        }
        response = client.post("/analyze", json=payload)
        data = response.json()
        assert -1.0 <= data["sentiment_score"] <= 1.0

    def test_sentiment_confidence_range(self, client, mock_finbert, mock_nlp):
        payload = {
            "article_id": "test-1",
            "title": "Test article",
            "summary": "Test summary",
        }
        response = client.post("/analyze", json=payload)
        data = response.json()
        assert 0.0 <= data["sentiment_confidence"] <= 1.0

    def test_event_confidence_range(self, client, mock_finbert, mock_nlp):
        payload = {
            "article_id": "test-1",
            "title": "Test article",
            "summary": "Test summary",
        }
        response = client.post("/analyze", json=payload)
        data = response.json()
        assert 0.0 <= data["event_confidence"] <= 1.0

    def test_matched_keywords_is_list(self, client, mock_finbert, mock_nlp):
        payload = {
            "article_id": "test-1",
            "title": "Test article",
            "summary": "Test summary",
        }
        response = client.post("/analyze", json=payload)
        data = response.json()
        assert isinstance(data["matched_keywords"], list)

    def test_error_field_is_none_on_success(self, client, mock_finbert, mock_nlp):
        payload = {
            "article_id": "test-1",
            "title": "Test article",
            "summary": "Test summary",
        }
        response = client.post("/analyze", json=payload)
        data = response.json()
        assert data["error"] is None

requires_bwrap = pytest.mark.skipif(
    shutil.which("bwrap") is None,
    reason="Sandbox tests need Bubblewrap (Linux / Docker image)",
)


class TestExecuteSandboxUnavailable:

    def test_execute_fails_closed_without_bwrap(self, client, monkeypatch):
        monkeypatch.setattr(shutil, "which", lambda name: None)
        response = client.post("/execute", json={"code": "result = 1", "context": {}})
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is False
        assert "Bubblewrap" in data["error"]


@requires_bwrap
class TestExecuteEndpoint:

    def test_execute_returns_200_for_math(self, client):
        payload = {
            "code": "import math\nresult = math.sqrt(16)",
            "context": {}
        }
        response = client.post("/execute", json=payload)
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert data["result"] == 4.0

    def test_execute_blocks_os_system(self, client):
        # We verify that attempting to write a file via os.system fails because the filesystem is read-only.
        payload = {
            "code": "import os\nresult = os.system('touch /etc/hacked')",
            "context": {}
        }
        response = client.post("/execute", json=payload)
        data = response.json()
        assert data["result"] != 0

    def test_execute_blocks_open(self, client):
        # We verify that writing a host file fails
        payload = {
            "code": "open('/etc/passwd', 'w')",
            "context": {}
        }
        response = client.post("/execute", json=payload)
        data = response.json()
        assert data["success"] is False
        assert "Read-only" in data["error"] or "Permission" in data["error"]

    def test_execute_blocks_popen_via_introspection(self, client):
        payload = {
            "code": "f = [c for c in ().__class__.__bases__[0].__subclasses__() if c.__name__ == 'Popen'][0]\ntry:\n  f('touch /etc/hacked', shell=True)\n  result = 'ok'\nexcept Exception as e:\n  result = str(e)",
            "context": {}
        }
        response = client.post("/execute", json=payload)
        data = response.json()
        # Should not throw exception, but command will fail.
        assert data["success"] is True

class TestBatchEndpoint:

    def test_batch_analyze_returns_200(self, client, mock_finbert, mock_nlp):
        payload = [
            {
                "article_id": "test-1",
                "title": "Nvidia beats estimates",
                "summary": "Record profit.",
            },
            {
                "article_id": "test-2",
                "title": "Apple sales decline",
                "summary": "Revenue falls.",
            }
        ]
        response = client.post("/analyze-batch", json=payload)
        assert response.status_code == 200

    def test_batch_analyze_response_is_list(self, client, mock_finbert, mock_nlp):
        payload = [
            {
                "article_id": "test-1",
                "title": "Nvidia beats estimates",
                "summary": "Record profit.",
            }
        ]
        response = client.post("/analyze-batch", json=payload)
        data = response.json()
        assert isinstance(data, list)

    def test_batch_analyze_response_length(self, client, mock_finbert, mock_nlp):
        payload = [
            {
                "article_id": "test-1",
                "title": "Article 1",
                "summary": "Summary 1",
            },
            {
                "article_id": "test-2",
                "title": "Article 2",
                "summary": "Summary 2",
            }
        ]
        response = client.post("/analyze-batch", json=payload)
        data = response.json()
        assert len(data) == 2

    def test_batch_analyze_empty_list(self, client):
        response = client.post("/analyze-batch", json=[])
        assert response.status_code == 200
        assert response.json() == []
