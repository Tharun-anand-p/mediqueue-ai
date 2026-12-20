# MediQueue AI

A shared queue for government hospitals. You can take a token from home on the
app or from the counter like always, and both go into the same line.

Team X-MEN, SNAPDRAGON 2026.

[![Our 2-minute video](docs/images/video.jpg)](https://youtu.be/ETFJ34B4Fcg)

Video (2 min): https://youtu.be/ETFJ34B4Fcg

Pitch deck: [PDF](pitch/MediQueue-AI-pitch-deck.pdf) or [PowerPoint](pitch/MediQueue-AI-pitch-deck.pptx), 10 slides

## Open the apps

| | Link | Sign in with |
|---|---|---|
| Patient app, Android | [Download APK](https://github.com/Tharun-anand-p/mediqueue-ai/releases/download/apk-latest/MediQueue-patient.apk) | 9876500001, OTP 123456 |
| Patient app, in the browser | https://mediqueue-ai-patient.onrender.com | 9876500001, OTP 123456 |
| Reception desk | https://mediqueue-ai-reception.onrender.com | any hospital, PIN 1234 |
| Host control | https://mediqueue-ai-host.onrender.com | token is already filled in |

The APK isn't on the Play Store, so Android will ask you to allow installing
from an unknown source. We are on free hosting. If a page says the server is
waking up, give it a minute.

## The problem we picked

A study at a Kolkata government hospital found that patients waited 99 minutes
on average to spend 6.5 minutes with the doctor
([source](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12592012)).

So the doctor isn't the slow part, the queue is. People leave home without
knowing if the doctor has come or how many are already waiting. Everyone turns
up at opening time, and if you step out of the hall you can lose your turn.

Online booking alone doesn't solve it. If the app has its own list, the person
standing at the counter feels cheated, and whoever has no smartphone is left out.

## What we did about it

We kept the counter and connected the app to it.

Each doctor has one running number for the day. If the counter has given out 41
tokens and you book from home, you are 42. The next person at the counter is 43.

![Counter and app patients getting numbers in one line](docs/images/hybrid-queue.gif)

Once people can wait at home, some will turn up late or not at all, so we needed
rules for that:

- When 5 patients are left before you, the app tells you to start.
- If you are called and not there, we hold your token for 3 more patients. After
  that you go to the end of the line, with the same number and the same QR.
- Miss 3 visits in 3 months and app booking is closed to you for a month. You can
  still walk in to the counter.
- If the reception computer goes offline, app booking for that hospital pauses on
  its own. The counter carries on.

## Try it in 3 minutes

Keep the patient app and the reception page open side by side.

1. In the patient app, sign in with 9876500001 and say or type "I have had fever
   for three days". It picks General Medicine and lists hospitals. Book one.
2. In reception, choose that same hospital, PIN 1234. Your token is already in
   the doctor's line. Add a walk-in and see which number it gets.
3. Check the patient in with Scan QR, or just type the token number. The phone
   changes to "Checked in" in a few seconds.
4. Mark someone absent, then call three more patients. They come back at the end
   with their old number.
5. Cancel your token and search "I have chest pain". It won't let you book. It
   shows the 108 call button instead.

You can't break anything. The demo data resets every morning. Other test
numbers: 9876500003 is already checked in, 9876500008 is blocked for missing
three visits.

## The three apps

### Patient

![Patient app screens](pitch/slides/04-patient-app.jpg)

Works in English, Tamil, Malayalam, Kannada, Telugu and Hindi, mainly by voice.
It tells you which department to go to and never which disease you have.

The hospital list is sorted by travel time plus waiting time. A hospital 5
minutes away with a full hall can take longer than one 15 minutes away that is
nearly empty.

![The nearest hospital compared with one further away](pitch/slides/05-nearest-vs-further.jpg)

### Reception

![Reception desk and check-in](pitch/slides/06-reception.jpg)

One page for the desk computer: call next, mark absent, add a walk-in, check
people in. A webcam or a USB barcode scanner works for the QR, and typing the
token number works when the phone screen is cracked.

### Host

![Host page](pitch/slides/07-host.jpg)

For whoever runs the platform. A new hospital shows up to patients only after the
host approves it.

## Things that gave us trouble

**The mic was dead in the APK.** Voice worked in Chrome, then did nothing once we
packed the same site as an Android app. Android's WebView has no speech
recognition at all. We now call the phone's own recogniser through a plugin
([useNativeSpeech.js](frontend/src/useNativeSpeech.js)).

**Voice hears medical words wrong.** "Fever" comes back as "favour", "chest pain"
as "just pain". So we ask for five guesses, not one, and check all of them. If any
guess contains a danger sign, booking stops.

**Moving an absent patient to the end without breaking their QR.** Every token has
two numbers: the one the patient sees, which never changes, and a hidden one that
we sort by. Only the hidden one moves
([tokens.py](backend/app/core/tokens.py)).

**The free server kept falling asleep.** It took 68 seconds to wake up, and
GitHub's 10-minute timer was really running every few hours. The ping job now
starts its own next run ([keep-awake.yml](.github/workflows/keep-awake.yml)).

## Where Snapdragon fits

Right now speech is recognised in the cloud, by Chrome or by Android. On a
Snapdragon device the model could run on the Hexagon NPU, so a patient's voice
would never leave the phone and it would work on a weak network.

We have not built that part yet. What we did was keep all the speech code behind
one interface in [speech.py](backend/app/core/speech.py), so adding it means
writing one class and not touching the rest.

## What is not real yet

- Hospital names and locations are real places around Chennai. The queues,
  doctors and patients are made up, and the app says so. None of these hospitals
  is involved with this project.
- The OTP is always 123456. No SMS is sent.
- Travel time is worked out from distance, not from live traffic.
- Symptoms are matched with word lists we can read and check, not a trained model.
  The Indian language lists still need to be reviewed by doctors who speak them.
- We haven't tested this in a hospital. The time savings in the deck are an
  example. The plan is to try one department for a month and compare it with the
  month before.

## Code

`frontend` has all three apps. It is one React project that builds three ways, and
the Android project is inside it. `backend` is FastAPI with SQLite. `pitch` has
the deck, the slides as images and a copy of the video.

The parts worth reading first are in `backend/app/core`: `tokens.py` (the queue),
`fairuse.py` (missed visits), `triage.py` (symptoms and danger signs) and
`ranking.py` (hospital order). There are 782 tests, and most of them check that
each symptom and danger sign is understood in all six languages.

To run it you need Python 3.11+ and Node 20+:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m app.seed --reset
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

and in a second terminal:

```powershell
cd frontend
npm install
npm run dev:patient
```

`dev:reception` and `dev:host` start the other two.

More detail: [how it works](docs/how-it-works.md), [setup and building the
APK](docs/setup.md), [hosting](docs/hosting.md), [what we read before designing
the screens](docs/ux-research.md). You can also try the
[API](https://mediqueue-ai-api.onrender.com/docs) directly.
