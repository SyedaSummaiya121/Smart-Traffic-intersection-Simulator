# Smart Traffic Intersection Synchronization Simulator

An educational Operating Systems **Process Synchronization** simulator built with a **Python FastAPI** concurrency backend and a **React + TypeScript** real-time visualization dashboard.

> **Disclaimer:** This simulator is an academic Operating Systems learning tool demonstrating process synchronization, mutual exclusion, deadlock prevention, and starvation prevention. It is not real-world road traffic control software.

---

## Project Overview

Each arriving vehicle is modeled as an independent Python OS thread (`CarWorker`) competing for a single shared resource: the four-way intersection (**Critical Section**). A real `threading.Lock` (**Mutex**) guarantees that only one conflicting vehicle occupies the intersection at a time, while a dedicated `TrafficController` thread schedules access fairly across four independent FIFO `queue.Queue` lanes (North, South, East, West) using **Round-Robin** scheduling.

---

## Implemented Features & OS Concepts

- **Thread Management**: Dedicated `threading.Thread` per car with unique IDs (`CAR-0001`, `CAR-0002`, ...) and full lifecycle tracking (`ARRIVED -> WAITING -> AUTHORIZED -> CROSSING -> COMPLETED`).
- **Mutual Exclusion & Critical Section**: Actual `threading.Lock` protecting the central intersection zone with entry/exit timestamps and live holder display.
- **Four Independent FIFO Queues**: Thread-safe `queue.Queue` per direction (`NORTH`, `SOUTH`, `EAST`, `WEST`) with live FIFO queue order display.
- **Round-Robin Scheduling & Starvation Prevention**: Fair cyclic directional pointer skipping empty queues, ensuring continuous traffic on one road cannot starve others.
- **Deadlock Prevention & Fault Recovery**: Single intersection mutex, no lock held while waiting for permission (`threading.Event`), and guaranteed `try/finally` release even on simulated worker exceptions.
- **Controlled Race Condition Lab**: Side-by-side comparison of unsynchronized vs. mutex-synchronized Python threads incrementing shared state.
- **Producer-Consumer WebSocket Streaming**: Thread-safe `queue.Queue` event pipeline streaming 18 typed real-time event categories to the React frontend.
- **Live Analytics & Controls**: Start, Pause, Resume, Reset, Add Car per direction, Auto Traffic ON/OFF, adjustable arrival interval & speed (`0.5x–3.0x`), and Recharts visualizations.

---

## Technology Stack

- **Backend**: Python 3.12+ (verified on 3.15.2), FastAPI, Uvicorn, Pydantic, WebSockets, Pytest, `threading`, `queue.Queue`
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Framer Motion, Lucide React, Recharts

---

## Installation & Setup (Beginner-Friendly)

### Option A: One-Click Windows Startup Scripts (Easiest)
1. Double-click `scripts/start_backend.bat` (creates `.venv`, installs Python dependencies automatically on first run, and starts the backend on `http://127.0.0.1:8000`).
2. Double-click `scripts/start_frontend.bat` (installs npm dependencies automatically on first run and starts the frontend on `http://localhost:5173`).
3. Open your browser to **`http://localhost:5173`**.

### Option B: Manual Terminal Setup

#### 1. Start the Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

#### 2. Start the Frontend (in a second terminal)
```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## Usage Instructions

1. Verify the top header shows **Backend WS** in cyan (connected).
2. Click **NORTH / SOUTH / EAST / WEST** under *Spawn Vehicle Thread* to queue cars, or toggle **Auto Traffic ON**.
3. Click **Start** to activate the `TrafficController` thread.
4. Watch cars enter FIFO queues, receive Round-Robin green lights, acquire the mutex lock, cross the glowing **Critical Section**, and release the lock.
5. Test **Pause**, **Resume**, **Reset**, and **Test Fault & Safe Lock Release** to observe deadlock-free `try/finally` recovery.
6. Switch to **Analytics** for Recharts throughput/wait-time charts, and **OS Concepts & Race Demo** to run live synchronized vs. unsynchronized thread experiments.

---

## Running Automated Tests

### Backend Tests (`pytest`)
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v tests
```

### Frontend Production Build (`tsc` + `vite build`)
```powershell
cd frontend
npm run build
```

---

## Troubleshooting

- **Header shows "Offline"**: Ensure the backend is running on port `8000` (`scripts/start_backend.bat`) before refreshing the page.
- **Port already in use**: Close any earlier terminal running Uvicorn (`8000`) or Vite (`5173`) and restart.
- **Python `venv` missing**: Run `python -m venv backend\.venv` or simply run `scripts/start_backend.bat`.
