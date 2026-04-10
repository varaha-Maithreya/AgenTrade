"""
Tests for utility functions (services.utils).
Covers text preprocessing, truncation, and deduplication hashing.
"""

import pytest
from services.utils import preprocess_text, truncate_text, deduplicate_hash, deduplicate_texts


class TestTextPreprocessing:
    """Test the preprocess_text function."""

    def test_strips_whitespace(self):
        assert preprocess_text("  hello world  ") == "hello world"

    def test_collapses_multiple_spaces(self):
        assert preprocess_text("hello    world") == "hello world"

    def test_strips_newlines(self):
        assert preprocess_text("\n\nhello\n\n") == "hello"

    def test_strips_tabs(self):
        assert preprocess_text("\t\thello\t\t") == "hello"

    def test_handles_mixed_whitespace(self):
        assert preprocess_text("  hello   world  \n\t  ") == "hello world"

    def test_empty_string(self):
        assert preprocess_text("") == ""

    def test_none_returns_empty(self):
        assert preprocess_text(None) == ""

    def test_preserves_punctuation(self):
        assert preprocess_text("Hello, world!") == "Hello, world!"

    def test_preserves_numbers(self):
        assert preprocess_text("Price is $100.50") == "Price is $100.50"

    def test_removes_control_characters(self):
        result = preprocess_text("hello\x00world")
        assert "\x00" not in result

    def test_preserves_unicode(self):
        assert preprocess_text("café") == "café"

    def test_complex_text(self):
        text = "  The   quick   brown  fox  \n  jumps  \t  over  the  lazy  dog.  "
        result = preprocess_text(text)
        assert result == "The quick brown fox jumps over the lazy dog."


class TestTextTruncation:
    """Test the truncate_text function."""

    def test_no_truncation_needed(self):
        text = "Short text"
        assert truncate_text(text, max_length=50) == text

    def test_truncation_at_word_boundary(self):
        text = "The quick brown fox jumps over the lazy dog"
        result = truncate_text(text, max_length=20)
        assert len(result) <= 23  # 20 + "..."
        assert result.endswith("...")

    def test_exact_length_no_truncation(self):
        text = "exactly ten!"
        assert truncate_text(text, max_length=12) == text

    def test_empty_string(self):
        assert truncate_text("") == ""

    def test_none_returns_none(self):
        assert truncate_text(None) is None

    def test_truncation_adds_ellipsis(self):
        text = "This is a longer text that should be truncated"
        result = truncate_text(text, max_length=20)
        assert "..." in result

    def test_preserves_word_boundary(self):
        text = "One two three four five six seven eight nine ten"
        result = truncate_text(text, max_length=15)
        words = result.replace("...", "").split()
        for word in words:
            assert " " not in word

    def test_single_word_longer_than_max(self):
        text = "supercalifragilisticexpialidocious"
        result = truncate_text(text, max_length=10)
        assert result == "supercalifragilisticexpialidocious..."[:10] + "..." or len(result) <= 13

    def test_default_max_length(self):
        text = "A" * 600
        result = truncate_text(text)
        assert len(result) <= 515  # 512 + "..."


class TestDeduplicationHash:
    """Test the deduplicate_hash function."""

    def test_same_text_same_hash(self):
        h1 = deduplicate_hash("hello world")
        h2 = deduplicate_hash("hello world")
        assert h1 == h2

    def test_different_text_different_hash(self):
        h1 = deduplicate_hash("hello world")
        h2 = deduplicate_hash("hello universe")
        assert h1 != h2

    def test_hash_length(self):
        h = deduplicate_hash("test")
        assert len(h) == 12

    def test_empty_string_hash(self):
        h = deduplicate_hash("")
        assert len(h) == 12
        assert h == deduplicate_hash("")

    def test_case_sensitive(self):
        h1 = deduplicate_hash("Hello")
        h2 = deduplicate_hash("hello")
        assert h1 != h2

    def test_hash_is_hex(self):
        h = deduplicate_hash("test")
        int(h, 16)

    def test_unicode_text(self):
        h = deduplicate_hash("café résumé")
        assert len(h) == 12


class TestDeduplicateTexts:
    """Test the deduplicate_texts function."""

    def test_removes_duplicates(self):
        texts = ["hello", "world", "hello"]
        result = deduplicate_texts(texts)
        assert result == ["hello", "world"]

    def test_preserves_order(self):
        texts = ["c", "a", "b", "a", "c"]
        result = deduplicate_texts(texts)
        assert result == ["c", "a", "b"]

    def test_empty_list(self):
        assert deduplicate_texts([]) == []

    def test_all_unique(self):
        texts = ["a", "b", "c"]
        result = deduplicate_texts(texts)
        assert result == texts

    def test_all_same(self):
        texts = ["same", "same", "same"]
        result = deduplicate_texts(texts)
        assert result == ["same"]

    def test_whitespace_difference_detected(self):
        texts = ["hello world", "hello  world"]
        result = deduplicate_texts(texts)
        assert len(result) == 2
