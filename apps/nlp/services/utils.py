# utils.py
# Utility functions used across the NLP service.

import hashlib


def preprocess_text(text: str) -> str:
    """
    Clean and normalize text for analysis.
    - Strips leading/trailing whitespace
    - Collapses multiple spaces into one
    - Removes control characters
    """
    if not text:
        return ""
    text = text.strip()
    text = " ".join(text.split())
    text = "".join(c for c in text if c.isprintable() or c in (" ", "\n", "\t"))
    return text


def truncate_text(text: str, max_length: int = 512) -> str:
    """
    Truncate text to a maximum length, preserving word boundaries.
    Adds ellipsis if text was actually truncated.
    """
    if not text or len(text) <= max_length:
        return text
    truncated = text[:max_length].rsplit(" ", 1)[0]
    if truncated:
        return truncated + "..."
    return text[:max_length] + "..."


def deduplicate_hash(text: str) -> str:
    """
    Generate a short hash for text deduplication.
    Returns first 12 characters of SHA-256 hex digest.
    """
    if not text:
        return hashlib.sha256(b"").hexdigest()[:12]
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:12]


def deduplicate_texts(texts: list[str]) -> list[str]:
    """
    Remove duplicate texts while preserving order.
    Uses hashing for comparison.
    """
    seen = set()
    unique = []
    for text in texts:
        h = deduplicate_hash(text)
        if h not in seen:
            seen.add(h)
            unique.append(text)
    return unique
