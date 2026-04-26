# train.py
# Fine-tunes mrm8488/distilroberta-finetuned-financial-news-sentiment-analysis
# on the prepared financial sentiment dataset
# using the HuggingFace Trainer API.  Saves the best checkpoint to output/.

import json
import logging
import os
from pathlib import Path

import numpy as np
import torch
from datasets import Dataset
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score
from transformers import (
    AutoModelForSequenceClassification,
    AutoTokenizer,
    Trainer,
    TrainingArguments,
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
OUTPUT_DIR.mkdir(exist_ok=True)

BASE_MODEL = "mrm8488/distilroberta-finetuned-financial-news-sentiment-analysis"
LABEL2ID = {"negative": 0, "neutral": 1, "positive": 2}
ID2LABEL = {v: k for k, v in LABEL2ID.items()}
NUM_LABELS = len(LABEL2ID)

# ── Hyper-parameters ─────────────────────────────────────────
EPOCHS = 3
BATCH_SIZE = 16
LEARNING_RATE = 2e-5
WEIGHT_DECAY = 0.01
WARMUP_RATIO = 0.1
MAX_LENGTH = 128
SEED = 42

# ── Data loading ──────────────────────────────────────────────

def load_json_split(name: str) -> list[dict]:
    path = DATA_DIR / f"{name}.json"
    if not path.exists():
        raise FileNotFoundError(
            f"{path} not found. Run prepare_dataset.py first."
        )
    with open(path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def build_hf_dataset(samples: list[dict], tokenizer) -> Dataset:
    """Tokenise texts and attach integer labels."""
    texts = [s["text"] for s in samples]
    labels = [LABEL2ID[s["label"]] for s in samples]

    encodings = tokenizer(
        texts,
        truncation=True,
        padding="max_length",
        max_length=MAX_LENGTH,
        return_tensors="pt",
    )

    return Dataset.from_dict({
        "input_ids": encodings["input_ids"],
        "attention_mask": encodings["attention_mask"],
        "labels": labels,
    })


# ── Metrics ───────────────────────────────────────────────────

def compute_metrics(eval_pred):
    logits, labels = eval_pred
    preds = np.argmax(logits, axis=-1)
    return {
        "accuracy": accuracy_score(labels, preds),
        "f1_macro": f1_score(labels, preds, average="macro"),
        "precision_macro": precision_score(labels, preds, average="macro"),
        "recall_macro": recall_score(labels, preds, average="macro"),
    }


# ── Training ──────────────────────────────────────────────────

def main() -> None:
    logger.info("Loading tokenizer from %s …", BASE_MODEL)
    tokenizer = AutoTokenizer.from_pretrained(BASE_MODEL)

    logger.info("Loading model from %s …", BASE_MODEL)
    model = AutoModelForSequenceClassification.from_pretrained(
        BASE_MODEL,
        num_labels=NUM_LABELS,
        id2label=ID2LABEL,
        label2id=LABEL2ID,
    )

    # Load splits
    train_samples = load_json_split("train")
    val_samples = load_json_split("val")

    logger.info("Building HuggingFace datasets …")
    train_ds = build_hf_dataset(train_samples, tokenizer)
    val_ds = build_hf_dataset(val_samples, tokenizer)

    training_args = TrainingArguments(
        output_dir=str(OUTPUT_DIR),
        num_train_epochs=EPOCHS,
        per_device_train_batch_size=BATCH_SIZE,
        per_device_eval_batch_size=BATCH_SIZE,
        learning_rate=LEARNING_RATE,
        weight_decay=WEIGHT_DECAY,
        warmup_ratio=WARMUP_RATIO,
        evaluation_strategy="epoch",
        save_strategy="epoch",
        load_best_model_at_end=True,
        metric_for_best_model="f1_macro",
        logging_dir=str(OUTPUT_DIR / "logs"),
        logging_steps=10,
        seed=SEED,
        fp16=torch.cuda.is_available(),
        report_to="none",
    )

    trainer = Trainer(
        model=model,
        args=training_args,
        train_dataset=train_ds,
        eval_dataset=val_ds,
        tokenizer=tokenizer,
        compute_metrics=compute_metrics,
    )

    logger.info("Starting training …")
    train_result = trainer.train()

    # Save final model + tokenizer
    final_dir = OUTPUT_DIR / "finetuned_model"
    trainer.save_model(str(final_dir))
    tokenizer.save_pretrained(str(final_dir))
    logger.info("Model saved to %s", final_dir)

    # Log training metrics
    metrics = train_result.metrics
    logger.info("Training metrics: %s", metrics)
    with open(OUTPUT_DIR / "training_metrics.json", "w") as fh:
        json.dump(metrics, fh, indent=2)

    # Evaluate on validation set
    logger.info("Evaluating on validation set …")
    val_metrics = trainer.evaluate()
    logger.info("Validation metrics: %s", val_metrics)
    with open(OUTPUT_DIR / "val_metrics.json", "w") as fh:
        json.dump(val_metrics, fh, indent=2)

    logger.info("Training complete.")


if __name__ == "__main__":
    main()
