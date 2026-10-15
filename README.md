# PDFBot

Ask questions about uploaded PDFs. The Vite frontend deploys to Vercel. The FastAPI backend, embedding model, and PostgreSQL database need a long-running host such as Render, Railway, or Cloud Run.

## Local setup

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
fastapi dev main.py
```

```bash
cd frontend
npm install
npm run dev
```

Copy `frontend/.env.example` to `frontend/.env` only when the API is not running at `http://127.0.0.1:8000`.

## Deploy

1. Create a PostgreSQL database with pgvector and run `CREATE EXTENSION IF NOT EXISTS vector;`.
2. Deploy `backend/` with `pip install -r requirements.txt` and `uvicorn main:app --host 0.0.0.0 --port $PORT`.
3. Set `GEMINI_API_KEY`, `DATABASE_URL`, and `FRONTEND_ORIGINS` on that host. Do not commit `backend/.env`.
4. Import this repository in Vercel. The root `vercel.json` builds `frontend/`.
5. Set `VITE_API_URL` to the backend URL, then redeploy Vercel.
6. Add the exact Vercel URL to `FRONTEND_ORIGINS` and redeploy the backend.
