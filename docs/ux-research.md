# UX research behind the patient app

What we read before redesigning the patient app, what it says, and what we
changed because of it. Figures are the sources' own; most of the Indian studies
are single-hospital, so they show the shape of the problem rather than national
numbers.

## 1. The wait is the problem, and it is mostly not the consultation

| Setting | Finding |
| --- | --- |
| Tertiary medical college, Kolkata (2023) | mean wait ≈ **99 min**; consultation ≈ **6.5 min**; General Medicine longest at ≈ 122 min [1] |
| Nanded, Maharashtra | mean wait ≈ **75 min**; longer waits were linked to lower satisfaction [2] |
| Northern India (2024) | ≈ 38 min at registration, ≈ 41 min for the doctor, ≈ 50 min for samples, ≈ 61 min at the pharmacy [3] |
| Delhi AYUSH hospital (2019) | consultation ≈ **3 min**; patients least satisfied with waiting time [4] |
| Faridabad | waiting at registration scored lowest of all satisfaction measures [5] |

**What we did.** The ranking is **travel time + waiting time**, not distance,
and both numbers are shown on every result, because waiting dominates the
visit. The "five tokens ahead" alert lets a patient wait at home rather than
in the corridor.

## 2. India's own queue tokens show patients will use a phone at the counter

The ABHA *Scan and Share* service issues OPD tokens from a QR code at
registration. The Health Ministry reports more than 4 crore tokens issued, and
registration queues falling from 30–40 minutes to 5–10 [6][7]. These are
government figures, not independent measurements.

**What we did.** The token is a QR code the reception scans, and its number
never changes, even when the patient is moved to the end after being absent. We
go one step further than Scan and Share: the token is booked **before leaving
home**, for the hospital where the patient will be seen soonest.

## 3. Low-literacy, first-time users need icons, voice and their own language

Medhi et al. compared text, voice and graphical interfaces with more than 70
low-literacy users in India. They found that **text-only interfaces were
unusable** for first-time users and error-prone even for literate novices. They
recommend graphical cues, voice, local language and **avoiding complex
navigation** [8]. A 2025 study of a voice-first assistant with low-income users
in South India found that voice fits how these users already use their phones
[9]. Guidance from health deployments in India adds that apps must be **light,
fast and tolerant of patchy networks** [10].

**What we did.**
- **Voice first**, in English, Tamil, Malayalam, Kannada, Telugu and Hindi.
- **Every tab has an icon and a word**, and the word is in the patient's language.
- **Four tabs, no menus.** Find care, Hospitals, My token, Account; nothing deeper than one level.
- **The language is remembered.** On first launch it follows the phone's language.
- **The app is light:** about 100 kB of JavaScript over the network. The web
  version caches its shell, so it opens on a bad connection. It never caches
  queue data, because a stale queue position is worse than an honest error.

## 4. Virtual-queue practice: say what happens next, and let people leave the line

Nielsen Norman Group's guidance on virtual queues: make joining obvious, set
expectations, and tell people why they are waiting [11]. Queue-system
practitioners add: show position and estimated time from the start, alert
people when their turn is near, and support several languages and voice
access [12][13]. These are vendor sources with a commercial interest, so we
used them as practice notes, not evidence.

**What we did.**
- **A three-step bar:** tell us → choose hospital → get token.
- **Sign-in is asked for only at the moment of booking**, in a sheet that rises
  from the bottom. Searching never needs a phone number. After sign-in, the
  booking the patient tapped completes on its own.
- **The token screen leads with position:** your number, the number now being
  served, how many are ahead, and the minutes left.
- **108 is one tap away on every screen**, in the patient's language. Triage
  still blocks booking on a danger sign, but a patient who already knows it is
  an emergency should not have to describe it first.

## 5. How this shaped the look (December redesign)

We looked at the apps our users already have on their phones and borrowed what
they already know, rather than inventing new patterns:

- **Google Pay / PhonePe:** language chosen on the very first screen, in its own
  script, with large tiles; sign-in by mobile number and OTP with a `+91`
  prefix; few words, big touch targets.
- **Apollo 24|7 / Practo:** a coloured header with a greeting and the first card
  overlapping it; white cards on a pale page; blue as the trust colour of
  health and payments.
- **Uber / Swiggy:** the token as a **live tracker** — Booked → Checked in →
  Your turn → Seen — with a progress bar and "N ahead · about M min".
- **Airline boarding passes:** the token as a ticket with a perforation, the
  number large on the stub and the QR code on the white half, so it is the
  thing reception expects to scan.
- **Reception desks:** handheld scanners act as keyboards, so the console
  accepts a scan at any moment without a click, and confirms with a sound.

Colour: royal blue for actions, mint for good news, rose red only for
emergencies and refusals, navy text. Contrast was kept at WCAG AA for body text.

## 6. What we did not find

We found no study testing a **voice-first health app with elderly, low-literacy
patients in India**. The closest are Medhi et al. (low literacy, India) and
small studies of older adults elsewhere. A pilot should test the app with those
patients at a real OPD before claiming it works for them.

## Sources

1. Waiting time in a tertiary-care OPD, Kolkata — <https://pmc.ncbi.nlm.nih.gov/articles/PMC12592012/>
2. OPD waiting time and satisfaction, Nanded — <https://indianjournals.com/article/ijcm1-2-2-017>
3. OPD waiting time by stage, northern India — <https://www.ijcmph.com/index.php/ijcmph/article/download/16684/9863/86605>
4. Time–motion study, AYUSH hospital, Delhi — <https://pmc.ncbi.nlm.nih.gov/articles/PMC9380211>
5. Patient satisfaction, Faridabad — <https://doaj.org/article/eddf9f61ef654d8ea8c61cea48214dd9>
6. NHA: 4 crore OPD registrations via ABHA Scan and Share — <https://mohfw.gov.in/press-info/7476>
7. PIB: Scan and Share queue times — <https://pib.gov.in/PressReleasePage.aspx?PRID=1966187>
8. Medhi et al., *Designing Mobile Interfaces for Novice and Low-Literacy Users*, ACM ToCHI — <https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/ToCHI2711_Medhi.pdf>
9. Voice-first assistant with low-income users in South India (2025) — <https://arxiv.org/pdf/2512.14641>
10. *Expanding access to health care in India through strong mobile design*, SSIR — <https://ssir.org/articles/entry/expanding_access_to_health_care_in_india_through_strong_mobile_design>
11. Nielsen Norman Group, *Virtual queue best practices* — <https://www.nngroup.com/articles/virtual-queue-best-practices/>
12. *Designing virtual queues that don't feel like waiting* — <https://thequeuereport.substack.com/p/designing-virtual-queues-that-dont>
13. Qtrac, *How to improve your patient queue experience* — <https://qtrac.com/?p=3569>
