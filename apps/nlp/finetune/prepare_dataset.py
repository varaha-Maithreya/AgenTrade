# prepare_dataset.py
# Downloads Financial PhraseBank + FiQA sentiment datasets from HuggingFace,
# normalises labels to {"positive", "negative", "neutral"}, balances classes,
# and writes train / val / test JSON splits (80 / 10 / 10).

import json
import logging
import os
import random
from collections import Counter
from pathlib import Path

from datasets import load_dataset

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
logger = logging.getLogger(__name__)

# ── Paths ─────────────────────────────────────────────────────
SCRIPT_DIR = Path(__file__).resolve().parent
OUTPUT_DIR = SCRIPT_DIR / "data"
OUTPUT_DIR.mkdir(exist_ok=True)

LABEL_MAP = {0: "negative", 1: "neutral", 2: "positive"}

SEED = 42
TRAIN_RATIO = 0.80
VAL_RATIO = 0.10
TEST_RATIO = 0.10

# ── Helpers ───────────────────────────────────────────────────

def _normalise_label(label: int | str) -> str:
    """Convert any label representation to our canonical string."""
    if isinstance(label, int):
        return LABEL_MAP[label]
    label = str(label).strip().lower()
    if label in LABEL_MAP.values():
        return label
    raise ValueError(f"Unknown label: {label!r}")


def _balance_dataset(
    samples: list[dict[str, str]],
    min_per_class: int | None = None,
) -> list[dict[str, str]]:
    """Randomly down-sample to the smallest class (or a given floor)."""
    by_label: dict[str, list[dict]] = {}
    for s in samples:
        by_label.setdefault(s["label"], []).append(s)

    counts = {k: len(v) for k, v in by_label.items()}
    logger.info("Class distribution before balancing: %s", counts)

    target = min_per_class or min(counts.values())
    balanced: list[dict] = []
    for lbl, items in by_label.items():
        random.shuffle(items)
        balanced.extend(items[:target])

    random.shuffle(balanced)
    logger.info("Class distribution after balancing: %s", Counter(s["label"] for s in balanced))
    return balanced


def _split_and_save(samples: list[dict[str, str]]) -> None:
    """Shuffle, split into train/val/test, and write JSON files."""
    random.shuffle(samples)
    n = len(samples)
    n_train = int(n * TRAIN_RATIO)
    n_val = int(n * VAL_RATIO)

    splits = {
        "train": samples[:n_train],
        "val": samples[n_train : n_train + n_val],
        "test": samples[n_train + n_val :],
    }

    for name, data in splits.items():
        path = OUTPUT_DIR / f"{name}.json"
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(data, fh, indent=2, ensure_ascii=False)
        logger.info("Wrote %d samples to %s", len(data), path)


# ── Dataset loaders ───────────────────────────────────────────

def load_financial_phrasebank() -> list[dict[str, str]]:
    """Load the Financial PhraseBank (sentences_allagree split by default)."""
    logger.info("Loading Financial PhraseBank …")
    ds = load_dataset("financial_phrasebank", "sentences_allagree")
    samples: list[dict] = []
    for item in ds["train"]:
        samples.append({
            "text": item["sentence"],
            "label": _normalise_label(item["label"]),
            "source": "financial_phrasebank",
        })
    logger.info("Financial PhraseBank: %d samples", len(samples))
    return samples


def load_fiqa_sentiment() -> list[dict[str, str]]:
    """Load FiQA sentiment headlines / sentences if the dataset is available."""
    logger.info("Attempting to load FiQA sentiment …")
    try:
        ds = load_dataset("pauri32/fiqa-2018")
        samples: list[dict] = []
        for split_name in ("train", "validation"):
            if split_name not in ds:
                continue
            for item in ds[split_name]:
                # FiQA uses a continuous sentiment score; bucket it
                score = float(item.get("sentiment_score", 0))
                if score > 0.1:
                    label = "positive"
                elif score < -0.1:
                    label = "negative"
                else:
                    label = "neutral"
                text = item.get("text", "") or item.get("sentence", "") or item.get("headline", "")
                if not text:
                    continue
                samples.append({
                    "text": text,
                    "label": label,
                    "source": "fiqa",
                })
        logger.info("FiQA sentiment: %d samples", len(samples))
        return samples
    except Exception as exc:
        logger.warning("Could not load FiQA dataset (%s) — skipping.", exc)
        return []


# ── Main ──────────────────────────────────────────────────────

def main() -> None:
    random.seed(SEED)

    all_samples: list[dict[str, str]] = []
    all_samples.extend(load_financial_phrasebank())
    all_samples.extend(load_fiqa_sentiment())

    if not all_samples:
        logger.error("No samples loaded — check your internet / HF token.")
        raise SystemExit(1)

    logger.info("Total samples before balancing: %d", len(all_samples))

    balanced = _balance_dataset(all_samples)
    _split_and_save(balanced)

    logger.info("Dataset preparation complete. Files saved to %s", OUTPUT_DIR)


if __name__ == "__main__":
    main()
