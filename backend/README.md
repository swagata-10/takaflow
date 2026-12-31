# TakaFlow backend

## Requirements

- Python 3.12 recommended

## Run locally

From the repository root:

1. Create and activate a virtual environment.
2. Install dependencies: python -m pip install -r backend/requirements.txt
3. Start the API: uvicorn app.main:app --app-dir backend --reload
4. Open the API docs at http://127.0.0.1:8000/docs
5. Run tests: python -m pytest backend/tests

The first API milestone includes health reporting and a deterministic allocation preview endpoint. It does not connect to a database or store personal financial records.
