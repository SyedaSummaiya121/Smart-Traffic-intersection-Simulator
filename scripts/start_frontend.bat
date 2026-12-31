@echo off
title Smart Traffic Simulator - Frontend (React + Vite)
cd /d "%~dp0..\frontend"

if not exist "node_modules" (
    echo Installing frontend npm dependencies...
    call npm install
)

echo Starting Vite frontend dev server on http://localhost:5173 ...
call npm run dev
pause
