# Setup

You need Python 3.11 or newer and Node 20 or newer. The commands are for Windows
PowerShell. On Linux or macOS use `.venv/bin/python` in place of
`.\.venv\Scripts\python.exe`.

## Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m app.seed --reset
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

It runs on http://127.0.0.1:8000, and http://127.0.0.1:8000/docs lists the API.

## Apps

Run `npm install` once in `frontend`, then start each app in its own terminal:

| Command | Opens |
|---|---|
| `npm run dev:patient` | http://localhost:5173 |
| `npm run dev:reception` | http://localhost:5174 |
| `npm run dev:host` | http://localhost:5175 |

`npm run build` builds all three into `frontend/dist`.

The defaults are enough to run everything. To change something, copy
`.env.example` to `.env` in the main folder.

## Android app

GitHub builds the APK for us, so you only need this if you want to build it
yourself. You need Android Studio (or the Android SDK) and JDK 21.

```powershell
cd frontend
$env:VITE_API_BASE = "https://mediqueue-ai-api.onrender.com"
npm run build:patient
npx cap sync android
cd android
.\gradlew.bat assembleDebug
```

The APK will be in `frontend/android/app/build/outputs/apk/debug/`. The server
address can also be changed inside the app, on the Account tab.

## Crowd counter (optional)

Needs a webcam.

```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements-crowd.txt
.\.venv\Scripts\python.exe -m app.core.crowd --hospital-id 1 --pin 1234 --show
```

## Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -q
```

782 tests, under a minute. `test_token_engine.py` and `test_fairuse.py` cover the
queue rules, `test_triage_languages.py` goes through every phrase in all six
languages, and `test_api_e2e.py` runs the whole booking from start to finish.
