# Ryne — Personal-Voice Paraphraser & Humanizer

**Ryne** is a personal-voice paraphrasing and text humanizer web app that learns how *you* write from your own original papers, essays, and drafts—with **zero third-party AI APIs or LLMs**.

Instead of generic thesaurus swaps, Ryne uses a classical-ML & statistical NLP engine (NLTK WordNet, `lemminflect`, `wordfreq`, `scikit-learn`, and curated phrase/humanizer lexicons) to align rewritten text to your personal vocabulary, sentence rhythm, formality, and transitions.

---

## Architecture

- **Frontend (`frontend/`)**: Vite + React + TypeScript + Tailwind CSS (Vercel-ready)
- **Backend (`backend/`)**: Python 3.13 + FastAPI classical NLP/ML engine (Railway / Render / Fly.io-ready)
- **Database & Auth (`supabase/`)**: Supabase PostgreSQL + Auth + Row-Level Security

---

## Git Flow Conventions

This repository uses Git Flow:
- `main`: Production-ready releases
- `develop`: Integration branch
- `feature/<nameOfFeature>`: New features branched from `develop`
- `fix/<nameOfFix>`: Bug fixes branched from `develop`

---

## Local Development Setup

### 1. Start the Python NLP/ML Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
copy .env.example .env
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

### 2. Start the Vite + React Frontend
```powershell
cd frontend
npm install
copy .env.example .env.local
npm run dev
```

Open **http://localhost:5173**!

> **Note:** Leaving `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` empty in `frontend/.env.local` runs Ryne in **Local Dev Mode** (using browser storage for auth, voice profiles, papers, and history) so you can test the entire onboarding and rewriting loop immediately. When you're ready to connect Supabase, run `supabase/migrations/0001_initial_schema.sql` in your Supabase SQL Editor and fill in your `.env.local` / `backend/.env` keys.
