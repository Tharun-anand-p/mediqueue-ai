# MediQueue AI

**Smart queue and hospital finder for government hospitals.**

MediQueue AI helps patients check government hospital queues, find an available
doctor and book a token before leaving home. It addresses long waits, crowded
outpatient departments and wasted journeys.

Built for **SNAPDRAGON 2026**.

> **All hospital data in this prototype is simulated.** Hospital names and
> coordinates are real public facilities, because hospital ranking has to be
> judged against a real map. Every queue number, doctor, patient and crowd
> count is invented for the demo. The app shows this on every screen and the
> API returns `simulated_data: true`.

---

## The demo in one line

Speak a symptom → get a department → see five nearby hospitals ranked by travel
plus waiting time → book a token → check in with a QR code.

---

## Three apps, one backend

MediQueue AI is used by three different people, so it ships as three separate
apps. They share one backend and one database, so they stay linked: a token a
patient books on their phone appears on the reception desk the moment it is
booked, and a hospital the host approves appears in patient search.

| App | Who uses it | Where | Runs as |
| --- | --- | --- | --- |
| **Patient** | anyone looking for care | their phone | **Android app (APK)** and an installable web app |
| **Reception** | hospital desk staff | the desk computer | website |
| **Host admin** | the platform operator | a laptop | website |

All three come from one React codebase in `frontend/`. The build mode picks the
app, and the bundler drops the other two, so the patient APK carries no
reception or admin code.

The patient app is designed as a phone app first. [docs/UX-RESEARCH.md](docs/UX-RESEARCH.md)
has the studies and guidance behind each choice:

- **Three bottom tabs** (Find care · My token · Account), each with an icon as
  well as a word, in the patient's own language.
- **Voice first, six languages**, and the choice is remembered. On first launch
  it follows the phone's language.
- **108 is one tap away on every screen**, not only when triage blocks a booking.
- **Search needs no sign-in.** The phone number is asked for only when the
  patient taps *Book*, in a sheet that rises from the bottom. After sign-in the
  booking completes on its own.
- **A three-step progress bar**: tell us → choose hospital → get token.
- **The live token takes over** after booking: a large number, the number now
  being served, how many are ahead, and the QR code on white so scanners read it.

---

## What it does

### AI voice search
A patient speaks in **English, Tamil, Malayalam, Kannada, Telugu or Hindi** —
"I have had fever for three days". Speech becomes text, and MediQueue AI finds
the relevant **department**, named back to them in their own language. It never
names a disease. If the patient reports a **danger sign** such as chest pain,
fixed rules stop the booking and tell them — in their language, with English
underneath for a bystander — to call **108**.

Voice accuracy comes from three things rather than one:

- **Every reading the recogniser considered is used, not only its first.**
  Medical words are often mis-heard ("fever" → "favour", "chest pain" → "just
  pain"). The browser asks for five ranked readings; the backend triages each and
  keeps the one that matches the symptom tables. **A danger sign in any reading
  blocks the booking**, even one the recogniser ranked last.
- **The patient is not cut off.** Listening ends on 1.6 s of silence rather than
  at the first pause, so someone who is unwell or thinking is heard out.
- **The tables follow how the languages are written.** Tamil, Malayalam, Kannada
  and Telugu glue words together and hang case endings off the end, so matching
  is anchored at a word boundary on one side only, and a noun's suffix-ready stem
  is indexed alongside its dictionary form (വയറിളക്കം → വയറിളക്ക**വും**,
  జ్వరం → జ్వరా**నికి**).

### Smart hospital search
Five nearby hospitals that have a suitable doctor available, ranked by
**travel time + waiting time**. Filters for distance, department, and
government or private.

### Hospital search
A **Hospitals** tab finds any hospital by name ("Stanley"), area ("Anna Nagar")
or need ("eye", "bone", "pregnancy" are matched to their departments), nearest
first. A hospital's page shows every department and every doctor's live queue
(now serving, waiting, estimated wait, tokens left), refreshed every 15 seconds,
with directions, a call button and booking. Backed by `GET /api/hospitals/directory`.

### Shared queue
App bookings and counter bookings draw from **one token sequence per doctor per
day**. After ten walk-ins, an app user gets token 11 and the counter issues 12.
App booking pauses when reception goes offline; the counter keeps working. Each
verified patient holds **one active token** and checks in by **QR code**.

### Hospital side
Registered hospitals list departments and doctors and confirm availability at
**6 a.m. daily**. Reception staff update the current token and doctor status
from their computer. The **platform host approves** hospital registrations.
A **camera model on the reception computer counts the waiting crowd and stores
no video**. Government hospitals are the focus; private hospitals may request
access and are verified first.

### Checking patients in at the desk
Each token carries a QR code. Reception checks the patient in three ways, all
on the reception site and all ending at `POST /api/reception/check-in`:

1. **Webcam / tablet camera.** "Scan QR" (or the `/` key) opens a scanner;
   the code is decoded in the browser by `qr-scanner`, so no image leaves the
   PC. Needs HTTPS or localhost, which both the deployed site and `npm run
   dev:reception` provide.
2. **Handheld USB scanner.** These type the code and press Enter. The console
   listens for that anywhere on the page, so the desk just scans — no click
   first. (A ₹1,500 scanner is cheaper and faster than a webcam at a busy desk.)
3. **Token number.** When a cracked or dim phone screen will not scan, pick the
   doctor and type the number.

The desk endpoint refuses a token from **another hospital** or **another day**,
says who arrived and where to send them, and plays a tone (two rising notes for
OK, one for "already checked in", a low buzz for a refusal), so the desk does
not have to look up. The patient's phone shows "Checked in" within 10 seconds.

### Fair-use rules
- Patients are alerted when **five tokens** remain ahead.
- A patient absent when called is **held for three more patients**, then moved
  to the end — keeping the same token number and QR code.
- **Three missed days** without check-in inside a rolling **three months**
  suspend app booking for **one month**. Counter booking stays open.
- Advance cancellations, doctor absence and system faults carry **no penalty**.

---

## Running it on Windows

You need **Python 3.11+** and **Node.js 20+**. Both servers must run at once,
so use two terminals.

### 1. Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m app.seed --reset
uvicorn app.main:app --reload
```

The API is on <http://127.0.0.1:8000>, with interactive docs at
<http://127.0.0.1:8000/docs>.

> If PowerShell refuses to run the activate script, either use
> `.\.venv\Scripts\python.exe -m pip ...` and
> `.\.venv\Scripts\python.exe -m uvicorn ...` directly, or allow scripts for
> your user once with
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

### 2. The three apps — each in its own terminal

```powershell
cd frontend
npm install
npm run dev:patient
```

```powershell
cd frontend
npm run dev:reception
```

```powershell
cd frontend
npm run dev:host
```

| App | Address |
| --- | --- |
| Patient | <http://localhost:5173> |
| Reception | <http://localhost:5174> |
| Host admin | <http://localhost:5175> |

Each dev server proxies `/api` to the backend, so there is nothing else to
configure. `npm run build` builds all three into `frontend/dist/<app>`.

### 3. Environment file (optional)

Everything above runs on defaults. To change anything, copy `.env.example` to
`.env` in the repository root. `.env` is gitignored; `.env.example` is
committed and holds no secrets.

```powershell
Copy-Item .env.example .env
```

---

## Walking the demo

For the full story, open the **patient app** (ideally in a phone-sized window)
and the **reception site** side by side.

**Demo sign-ins**

| Console   | How to sign in                                               |
| --------- | ------------------------------------------------------------ |
| Patient   | any phone number, OTP `123456` (no SMS is sent; the code is shown on screen) |
| Reception | pick a hospital, PIN `1234`                                   |
| Host      | token `demo-host-admin-token`                                 |

**Seeded patients worth knowing**

| Phone        | Who                   | State                                  |
| ------------ | --------------------- | -------------------------------------- |
| `9876500001` | Meena Rajendran       | verified, no active token — start here |
| `9876500003` | Sunita Devi           | holds a token, already checked in      |
| `9876500004` | Karthik Subramanian   | holds a token, has not arrived         |
| `9876500008` | Gopal Krishnan        | app booking suspended by the fair-use rule |

**A demo that shows every rule, in about four minutes**

1. **Patient** — sign in as `9876500001`. Type or speak *"I have had fever for
   three days"*. You get **General Medicine**, then five hospitals ranked by
   travel + wait. Book the top one. The QR code appears, and the "five tokens
   ahead" alert fires on its own if you are close enough to the front.
2. **Danger signs** — cancel the token, then search *"I have chest pain"*.
   Booking is blocked and a call-108 button replaces it. There is no route past
   that screen to a token.
3. **Reception** — sign in to the same hospital. Issue a counter token and watch
   the number continue the *same* sequence the app booked from.
4. **Absent patient** — call a patient, press **Absent — hold and call next**.
   The token goes to `HELD`. Press **Seen — call next** three times; the held
   token reappears at the **end of the queue**, tagged *Moved to end*, with its
   original number.
5. **Reception offline** — press **Go offline**. On the patient tab, that
   hospital now says *booking paused*; the counter still issues tokens.
6. **Suspended patient** — sign in as `9876500008`. The fair-use card shows the
   suspension and the date app booking reopens, and says the counter is still
   open.
7. **Host** — sign in and approve a pending **private** hospital. Its reception
   can sign in only after that.

---

## The Android app

The patient app is wrapped as an Android app with
[Capacitor](https://capacitorjs.com): the same React code, running in a WebView,
with native plugins where the WebView falls short.

- **Voice uses Android's own speech recogniser.** Android's WebView has no Web
  Speech API, so `src/useNativeSpeech.js` calls Android's `SpeechRecognizer`
  through a plugin. It keeps the same contract: up to five ranked readings go
  to the backend, which keeps the one that matches the symptom tables and
  blocks on a danger sign in any of them.
- **Location uses the native permission prompt**, via the geolocation plugin.
- **The server address** is built in from `VITE_API_BASE` and can be changed
  on the Account tab.

**Getting the APK.** GitHub Actions builds it on every push to `main`
([.github/workflows/android-apk.yml](.github/workflows/android-apk.yml)), so no
one needs Android Studio. Download it from the run's *Artifacts*, or from the
**apk-latest** pre-release. It is a debug build: install it by allowing installs
from unknown sources.

**Building it locally** needs Android Studio (or the Android SDK) and JDK 21:

```powershell
cd frontend
$env:VITE_API_BASE = "https://mediqueue-ai-api.onrender.com"
npm run build:patient
npx cap sync android
cd android
.\gradlew.bat assembleDebug
```

The APK lands in `frontend/android/app/build/outputs/apk/debug/`.

---

## Deploying

[render.yaml](render.yaml) is a Render Blueprint for all four pieces: the
backend and the three websites. In the Render dashboard choose **New →
Blueprint**, pick this repository, and apply.

| Service | Address |
| --- | --- |
| API | `https://mediqueue-ai-api.onrender.com` |
| Patient | `https://mediqueue-ai-patient.onrender.com` |
| Reception | `https://mediqueue-ai-reception.onrender.com` |
| Host admin | `https://mediqueue-ai-host.onrender.com` |

If Render adds a suffix because a name is taken, set the real addresses in
`VITE_API_BASE` and the `VITE_*_URL` variables, and redeploy the sites. CORS
already accepts any `mediqueue-ai-*.onrender.com` origin, and the Android app's
`https://localhost`. For the APK, set the repository variable `API_BASE`.

### Keeping the free demo always on

Render's free plan sleeps the API after 15 idle minutes (the next request then
takes about a minute) and does not keep its disk. Three things make the demo
behave like an always-on service anyway, at no cost:

1. **Keep-awake ping.** [`.github/workflows/keep-awake.yml`](.github/workflows/keep-awake.yml)
   calls `/api/health` every 8 minutes. GitHub starts scheduled jobs hours
   late, so each run keeps pinging for about 5 h 40 min and the next one waits
   in the queue to take over. GitHub can still leave a gap,
   so a free uptime monitor (UptimeRobot, cron-job.org) pinging
   `https://mediqueue-ai-api.onrender.com/api/health` every 5 minutes is the
   reliable second line. One service awake all month uses ~744 of the 750 free
   instance hours; the three static sites use none.
2. **Fresh data every day.** `MEDIQUEUE_DEMO_DAILY_RESEED=1` rebuilds the
   simulated queues on the first request of each new day, so an API that never
   restarts still shows today's queues. `TZ=Asia/Kolkata` keeps "today" Indian.
3. **A clear message if it is asleep anyway.** Every app pings the API on
   opening; if it is slow, a notice says the server is waking and disappears
   when it answers.

---

## Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -q
```

782 tests, covering:

| File                     | What it proves                                                |
| ------------------------ | ------------------------------------------------------------- |
| `test_token_engine.py`   | the shared app/counter sequence, the absent-hold-requeue cycle, one active token per patient, the five-ahead alert |
| `test_fairuse.py`        | the three-missed-days suspension, the rolling three-month window, the calendar maths, every no-penalty case |
| `test_triage.py`         | symptom routing, danger-sign blocking, and that no disease name reaches the patient |
| `test_triage_languages.py` | **every department and every danger sign in all six languages**, as real sentences; that **every one of the ~1,150 department phrases routes to its own department** and **every one of the ~450 danger phrases blocks**; that no language is missing from any department, danger sign or patient-facing string; inflected forms |
| `test_voice_accuracy.py` | picking the best of the recogniser's readings; a danger sign in any reading blocks; the API advertises all six languages |
| `test_api_e2e.py`        | the whole demo path over real HTTP, plus reception and host flows |
| `test_seed.py`           | the demo data is generous, consistent and deterministic        |

---

## How it is put together

```
backend/
  app/
    main.py            FastAPI app, CORS, error handling
    models.py          SQLAlchemy models
    seed.py            simulated hospital data
    serializers.py     shared response shapes
    core/
      tokens.py        ** the shared token engine **
      fairuse.py       ** the fair-use rules **
      triage.py        symptom → department, danger signs
      ranking.py       travel + wait ranking
      speech.py        ** the swappable speech interface **
      crowd.py         optional camera head count, stores no video
      auth.py          demo-grade auth for the three roles
    routers/           auth, triage, hospitals, tokens, reception, admin
  tests/
frontend/
  src/
    api.js             the only file that talks to the backend
    useSpeech.js       ** the browser half of the speech interface **
    pages/             PatientApp, ReceptionConsole, HostAdmin
    components/
```

**Stack:** Vite + React + Tailwind CSS (one responsive app for phones and
computers), Python FastAPI, SQLite.

### The two numbers on a token

A token carries a `number` and a `serve_order`. `number` is what the patient is
told and **never changes**. `serve_order` is what the queue is sorted by.
Sending an absent patient to the back bumps `serve_order` and leaves `number`
alone — so their token and their QR code stay valid. Getting this wrong is the
easiest way to break the product, which is why the token engine carries the
heaviest tests in the repository.

---

## Speech recognition: the cloud / on-device seam

The prototype specifies **cloud speech recognition**. Snapdragon machines can
run speech models **on the Hexagon NPU** instead, and MediQueue AI is built so
that is a one-file change rather than a refactor.

All speech goes through a single interface in **`backend/app/core/speech.py`**:

```python
class SpeechRecognizer(Protocol):
    name: str
    on_device: bool
    def transcribe(self, audio: bytes, language: str) -> Transcript: ...
    def accept_text(self, text: str, language: str) -> Transcript: ...
```

Three implementations sit behind it, chosen by one environment variable:

| `MEDIQUEUE_STT_BACKEND` | What runs                                              | State                 |
| ----------------------- | ------------------------------------------------------ | --------------------- |
| `browser` *(default)*   | Web Speech API in the patient's browser; no audio reaches the server | **working** |
| `cloud`                 | audio posted to a cloud provider                        | integration point, marked in code |
| `ondevice`              | quantised model on the Hexagon NPU via QNN              | **documented seam, not implemented** |

In the **Android app** the same `browser` role is played by Android's own
`SpeechRecognizer` (`frontend/src/useNativeSpeech.js`), because Android's
WebView has no Web Speech API. Whether Android recognises speech on the phone
or in Google's cloud depends on the phone and on which voice-typing languages
are downloaded, so we do not claim it is on-device. Either way the backend
still receives only text.

No router, component or database column names a provider. Swapping cloud for
on-device means writing one class in that file and setting one variable.
`OnDeviceSpeechRecognizer` spells out exactly what a drop-in must provide.

**Being straight about it:** the on-device path is *not* built. The abstract
specifies cloud recognition and that decision was kept deliberately. What is
built is the boundary that makes the swap cheap, and a default that already
keeps audio on the patient's device.

---

## Crowd counting

`backend/app/core/crowd.py` runs on the reception computer, beside the console:

```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements-crowd.txt
.\.venv\Scripts\python.exe -m app.core.crowd --hospital-id 1 --pin 1234 --show
```

It grabs a frame, counts people with OpenCV's built-in HOG pedestrian detector,
**throws the frame away**, and POSTs a single integer. No frame is written to
disk, sent anywhere, or held past the next loop. The API endpoint it calls has
no field for image data at all.

The module is **optional and isolated**: nothing else imports it, OpenCV is in a
separate requirements file, and the rest of the demo runs with no webcam.

---

## What is deliberately not production-ready

Stated plainly, because a prototype that pretends otherwise is worse than one
that does not:

- **Authentication is demo-grade.** A fixed OTP `123456`, a shared reception PIN,
  and HMAC bearer tokens with no refresh. A pilot needs real OTP delivery,
  per-user reception accounts, token expiry and rate limiting.
- **Travel time is estimated**, not routed: straight-line distance × 1.35 detour
  factor at 22 km/h. The constants are in `ranking.py` and a pilot replaces them
  with a routing service.
- **Triage is a keyword table**, not a model. That is a deliberate choice —
  the danger-sign rules must be auditable by a hospital and impossible to tune
  away by accident. The tables cover all six languages for every department and
  every danger sign, and a test proves each phrase routes where it should; but
  they are written by hand, not learned, and a pilot should expect to add
  phrasing it hears that is not there yet. **The Indic-language tables were
  written without a native-speaker clinical review**, and should have one before
  a pilot.
- **The 6 a.m. update is an endpoint, not a scheduler.** The reception console
  prompts for it and shows whether it has been done; no cron job runs it.
- **SQLite, single process.** Fine for a demo and a pilot ward; a district-scale
  deployment needs Postgres and row-level locking on the token counter.
- **Crowd counting uses a classical detector.** Adequate for counting heads in a
  waiting area, and the obvious first candidate for the NPU.

---

## Impact

MediQueue AI aims to reduce waiting, overcrowding and unnecessary travel. The
numbers that matter — minutes waited, journeys avoided, no-show rate — are to be
measured in a hospital pilot, not claimed here.
