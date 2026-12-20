# How it works

The [README](../README.md) has the short version. These are the details.

## Tokens

App and counter bookings use the same counter per doctor per day
(`backend/app/core/tokens.py`). After ten walk-ins, an app booking gets 11 and the
next walk-in gets 12.

A token stores two numbers. `number` is the one the patient is told and it never
changes. `serve_order` is what the queue is sorted by. When an absent patient is
sent to the end we change `serve_order` only, so the printed number and the QR
stay valid.

One patient can hold one active token at a time.

## Absent and missed visits

- Absent when called: the token is held while 3 more patients are called, then it
  goes to the end.
- A missed visit counts only if the patient never checked in that day. Cancelling
  early, the doctor being absent, or a fault on our side doesn't count.
- 3 missed days within 3 months stops app booking for 1 month. The counter stays
  open.

This is in `backend/app/core/fairuse.py`.

## From speech to a department

1. The browser or phone turns speech into text and gives up to five guesses.
2. The server checks every guess for danger signs first. If one is found, booking
   stops and the patient is told to call 108, in their language and in English so
   that someone nearby can help.
3. If there is no danger sign, it looks for symptom words and picks the department
   with the best match.

We listen until there are 1.6 seconds of silence, because people who are unwell
pause a lot.

Tamil, Malayalam, Kannada and Telugu join endings onto words, so an exact match
misses most real sentences. We match from the start of the word and allow anything
after it.

The lists are in `backend/app/core/triage.py`, about 1,200 phrases for departments
and 480 for danger signs.

## Hospital order

Travel time plus waiting time, lowest first. Travel is straight-line distance
times 1.35, at 22 km/h. Waiting comes from the live queue of that doctor. Only
hospitals that have a suitable doctor available today are listed. The code is in
`backend/app/core/ranking.py`.

There is also a plain search by hospital name, area or need. Typing "eye" finds
Ophthalmology.

## Check-in

Reception can scan the QR with a webcam, use a USB scanner, or type the token
number. USB scanners behave like a keyboard, so the page listens for them all the
time and nobody has to click a box first. The webcam picture is read inside the
browser and isn't uploaded.

A token for another hospital or another day is refused. The page plays a different
sound for accepted, already checked in, and refused.

## Doctors and crowd

Hospitals confirm which doctors are in at 6 a.m. The reception page reminds them,
it isn't automatic.

`backend/app/core/crowd.py` can count people in the waiting area from a webcam
using OpenCV. It keeps the count and throws the picture away. It's optional and
nothing else depends on it.

## Changing the speech engine

Everything goes through `SpeechRecognizer` in `backend/app/core/speech.py`:

```python
class SpeechRecognizer(Protocol):
    name: str
    on_device: bool
    def transcribe(self, audio: bytes, language: str) -> Transcript: ...
    def accept_text(self, text: str, language: str) -> Transcript: ...
```

`MEDIQUEUE_STT_BACKEND` picks which one runs:

| Value | What it does | Status |
|---|---|---|
| `browser` | Chrome or Android recognises the speech and sends us text. Chrome uses Google's cloud for this. | in use |
| `cloud` | audio goes to a cloud provider | place for it is ready, no provider connected |
| `ondevice` | a model on the Hexagon NPU | not built |

## Before a real pilot

- Real SMS OTP, a login for each staff member, and rate limits
- A maps service for travel time
- Postgres instead of SQLite, with a lock on the token counter
- Doctors who speak each language checking the symptom lists
