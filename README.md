# Client Outreach & Deal Tracker

Lightweight, local-first outreach and deal tracker built with **React + Vite + TypeScript + Tailwind CSS** and **Python FastAPI + SQLite**.

## Quick Start (Windows)

Double-click **`start.bat`** (or run `.\start.bat` from Command Prompt / PowerShell).

It will automatically:
1. Set up the local Python venv (first run only)
2. Build the React frontend if needed (first run only)
3. Start the FastAPI server at `http://127.0.0.1:8000` and open it in your browser

## Where Your Data Lives

- **SQLite Database:** `./outreach_tracker.db`
- **Uploaded PDFs:** `./uploads/pdfs/`

Everything stays 100% local on your machine.

## Development Mode (Optional)

If you want hot-reload while editing the UI:

```powershell
# Terminal 1 — Backend
.\backend\.venv\Scripts\python.exe -m uvicorn main:app --app-dir backend --reload --port 8000

# Terminal 2 — Frontend
cd frontend
npm.cmd run dev
```
