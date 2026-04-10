# Step 1 — navigate to nlp folder
cd ~/Documents/geothread/apps/nlp

# Step 2 — create venv with Python 3.11
python3.11 -m venv venv

# Step 3 — activate
source venv/bin/activate

# Step 4 — upgrade pip
pip install --upgrade pip

# Step 5 — install everything
pip install -r requirements.txt

# Step 6 — start the service
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

That is it — no separate spaCy download needed because your `requirements.txt` already includes:
```
en_core_web_sm @ https://github.com/explosion/...
spacy==3.8.14