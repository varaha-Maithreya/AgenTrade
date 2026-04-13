# FinBERT Fine-Tuning — AgenTrade

Fine-tune **ProsusAI/finbert** on a combined Financial PhraseBank + FiQA sentiment dataset for improved finance-domain sentiment classification.

---

## Quick Start

```bash
cd apps/nlp/finetune

# 1. Install dependencies
pip install -r requirements.txt

# 2. Prepare the dataset (downloads from HuggingFace)
python prepare_dataset.py

# 3. Fine-tune the model (~5-15 min on GPU)
python train.py

# 4. Evaluate against base FinBERT
python evaluate.py
```

---

## What Each Script Does

### `prepare_dataset.py`

| Step | Detail |
|------|--------|
| Downloads | Financial PhraseBank (`sentences_allagree` split) |
| Downloads | FiQA 2018 sentiment (if available) |
| Normalises | Labels → `positive`, `negative`, `neutral` |
| Balances | Down-samples to the smallest class |
| Splits | 80 % train / 10 % val / 10 % test |
| Saves | `data/train.json`, `data/val.json`, `data/test.json` |

### `train.py`

| Parameter | Value |
|-----------|-------|
| Base model | `ProsusAI/finbert` |
| Epochs | 3 |
| Batch size | 16 |
| Learning rate | 2e-5 |
| Weight decay | 0.01 |
| Warmup ratio | 0.1 |
| Max length | 128 |

Saves the best checkpoint (by macro F1) to `output/finetuned_model/`.

### `evaluate.py`

- Loads the fine-tuned model and the base FinBERT.
- Evaluates both on the held-out test set.
- Produces per-class **precision, recall, F1**, overall accuracy, and confusion-matrix PNGs.
- Writes `output/evaluation_report.json`.

---

## Output Directory

```
output/
├── finetuned_model/          # Saved fine-tuned model (loadable by transformers)
│   ├── config.json
│   ├── model.safetensors
│   └── tokenizer_config.json
├── training_metrics.json      # Trainer-reported metrics
├── val_metrics.json           # Validation-set evaluation
├── evaluation_report.json     # Full comparison: fine-tuned vs base
├── confusion_matrix_finetuned.png
└── confusion_matrix_base.png
```

---

## Deploying the Fine-Tuned Model in the NLP Service

The NLP service (`apps/nlp/main.py`) automatically detects and uses the fine-tuned model when:

1. `output/finetuned_model/` exists, **and**
2. The environment variable `USE_FINETUNED_MODEL=true` is set.

Set the variable before starting the FastAPI server:

```bash
export USE_FINETUNED_MODEL=true
uvicorn apps.nlp.main:app --reload
```

If either condition is not met, the service falls back to the base `ProsusAI/finbert` model — no errors, no downtime.

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| `FileNotFoundError: data/train.json` | Run `prepare_dataset.py` first |
| OOM on GPU | Lower `BATCH_SIZE` in `train.py` or set `fp16=False` |
| FiQA dataset fails to load | Script continues with PhraseBank only — logs a warning |
| HuggingFace rate-limit | Set `HF_TOKEN` env var with your API key |
