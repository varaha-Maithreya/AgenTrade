# evaluate.py
# Evaluates the fine-tuned model on the test set, compares against the
# base (unfine-tuned) mrm8488/distilroberta-finetuned-financial-news-sentiment-analysis,
# and writes a JSON report + confusion
# matrix PNG.

import json
import logging
from pathlib import Path

import matplotlib
matplotlib.use("Agg")  # headless rendering
import matplotlib.pyplot as plt
import numpy as np
import torch
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)
from transformers import (
    AutoModelForSequenceClassification,
    AutoTokenizer,
    pipeline,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
logger = logging.getLogger(__name__)

# ── Paths ─────────────────────────────────────────────────────
SCRIPT_DIR = Path(__file__).resolve().parent
DATA_DIR = SCRIPT_DIR / "data"
OUTPUT_DIR = SCRIPT_DIR / "output"
FINETUNED_DIR = OUTPUT_DIR / "finetuned_model"
BASE_MODEL = "mrm8488/distilroberta-finetuned-financial-news-sentiment-analysis"

LABELS = ["negative", "neutral", "positive"]
LABEL2ID = {l: i for i, l in enumerate(LABELS)}
MAX_LENGTH = 128

# ── Helpers ───────────────────────────────────────────────────

def load_test_set() -> list[dict]:
    path = DATA_DIR / "test.json"
    if not path.exists():
        raise FileNotFoundError(
            f"{path} not found. Run prepare_dataset.py first."
        )
    with open(path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def _predict_with_pipeline(pipeline_obj, texts: list[str]) -> list[int]:
    """Run inference via a transformers pipeline."""
    raw = pipeline_obj(texts, truncation=True, max_length=MAX_LENGTH)
    preds: list[int] = []
    for item in raw:
        # pipeline returns [{"label": "...", "score": ...}, ...] per text
        # when return_all_scores=True it returns a list of lists
        if isinstance(item, list):
            best = max(item, key=lambda x: x["score"])
            preds.append(LABEL2ID[best["label"]])
        else:
            preds.append(LABEL2ID[item["label"]])
    return preds


def _predict_with_model(model, tokenizer, texts: list[str]) -> list[int]:
    """Run inference directly on a model (for the fine-tuned checkpoint)."""
    enc = tokenizer(
        texts,
        truncation=True,
        padding=True,
        max_length=MAX_LENGTH,
        return_tensors="pt",
    )
    with torch.no_grad():
        outputs = model(**enc)
    return outputs.logits.argmax(dim=-1).tolist()


def _metrics(y_true: list[int], y_pred: list[int]) -> dict:
    """Return per-class and overall metrics."""
    report = classification_report(
        y_true, y_pred, target_names=LABELS, output_dict=True, zero_division=0
    )
    return {
        "accuracy": accuracy_score(y_true, y_pred),
        "f1_macro": f1_score(y_true, y_pred, average="macro", zero_division=0),
        "precision_macro": precision_score(y_true, y_pred, average="macro", zero_division=0),
        "recall_macro": recall_score(y_true, y_pred, average="macro", zero_division=0),
        "per_class": {
            lbl: {
                "precision": report[lbl]["precision"],
                "recall": report[lbl]["recall"],
                "f1-score": report[lbl]["f1-score"],
                "support": int(report[lbl]["support"]),
            }
            for lbl in LABELS
        },
    }


def _plot_confusion_matrix(
    y_true: list[int],
    y_pred: list[int],
    title: str,
    save_path: Path,
) -> None:
    cm = confusion_matrix(y_true, y_pred)
    fig, ax = plt.subplots(figsize=(6, 5))
    im = ax.imshow(cm, interpolation="nearest", cmap="Blues")
    ax.set_title(title)
    tick_marks = np.arange(len(LABELS))
    ax.set_xticks(tick_marks)
    ax.set_xticklabels(LABELS, rotation=45)
    ax.set_yticks(tick_marks)
    ax.set_yticklabels(LABELS)

    thresh = cm.max() / 2.0
    for i in range(cm.shape[0]):
        for j in range(cm.shape[1]):
            ax.text(
                j, i, format(cm[i, j], "d"),
                ha="center", va="center",
                color="white" if cm[i, j] > thresh else "black",
            )

    ax.set_ylabel("True")
    ax.set_xlabel("Predicted")
    fig.tight_layout()
    fig.savefig(save_path, dpi=150)
    plt.close(fig)
    logger.info("Confusion matrix saved to %s", save_path)


# ── Main ──────────────────────────────────────────────────────

def main() -> None:
    test_samples = load_test_set()
    texts = [s["text"] for s in test_samples]
    y_true = [LABEL2ID[s["label"]] for s in test_samples]

    report: dict = {"test_size": len(test_samples)}

    # ── 1. Evaluate fine-tuned model ──────────────────────────
    if FINETUNED_DIR.exists():
        logger.info("Loading fine-tuned model from %s …", FINETUNED_DIR)
        ft_tokenizer = AutoTokenizer.from_pretrained(str(FINETUNED_DIR))
        ft_model = AutoModelForSequenceClassification.from_pretrained(
            str(FINETUNED_DIR)
        )
        ft_preds = _predict_with_model(ft_model, ft_tokenizer, texts)
        report["finetuned"] = _metrics(y_true, ft_preds)
        _plot_confusion_matrix(
            y_true, ft_preds,
            "Fine-tuned FinBERT — Confusion Matrix",
            OUTPUT_DIR / "confusion_matrix_finetuned.png",
        )
    else:
        logger.warning(
            "Fine-tuned model not found at %s — skipping.", FINETUNED_DIR
        )
        report["finetuned"] = None

    # ── 2. Evaluate base FinBERT ──────────────────────────────
    logger.info("Loading base FinBERT for comparison …")
    base_pipe = pipeline(
        "text-classification",
        model=BASE_MODEL,
        return_all_scores=True,
        device=-1,
        truncation=True,
    )
    base_preds = _predict_with_pipeline(base_pipe, texts)
    report["base"] = _metrics(y_true, base_preds)
    _plot_confusion_matrix(
        y_true, base_preds,
        "Base FinBERT — Confusion Matrix",
        OUTPUT_DIR / "confusion_matrix_base.png",
    )

    # ── 3. Write report ───────────────────────────────────────
    report_path = OUTPUT_DIR / "evaluation_report.json"
    with open(report_path, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=2)
    logger.info("Evaluation report saved to %s", report_path)

    # ── 4. Print summary ──────────────────────────────────────
    for key in ("finetuned", "base"):
        entry = report.get(key)
        if entry is None:
            logger.info("[%s] — not available", key)
            continue
        logger.info(
            "[%s] accuracy=%.4f  f1_macro=%.4f  precision_macro=%.4f  recall_macro=%.4f",
            key,
            entry["accuracy"],
            entry["f1_macro"],
            entry["precision_macro"],
            entry["recall_macro"],
        )


if __name__ == "__main__":
    main()
