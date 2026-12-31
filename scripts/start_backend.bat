@echo off
title Smart Traffic Simulator - Backend (FastAPI)
cd /d "%~dp0..\backend"

if not exist ".venv\Scripts\python.exe" (
    echo Creating Python virtual environment...
    python -m venv .venv
    echo Installing backend dependencies...
    .venv\Scripts\python.exe -m pip install -r requirements.txt
)

echo Starting FastAPI backend on http://127.0.0.1:8000 ...
.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
pause
