<h1 align="center">🪐 Nabu</h1>
<p align="center"><b>A cozy space-habitat game about astronaut behavioral health</b><br>NASA Space Apps Challenge 2026</p>
<p align="center"><a href="https://nabu-lyra.vercel.app"><b>▶ Play Nabu in your browser</b></a> &nbsp;·&nbsp; <a href="https://nabu-lyra.vercel.app/?test"><b>⚡ Quick test (everything unlocked)</b></a> &nbsp;·&nbsp; <a href="https://nabu-lyra.vercel.app/?test&pitch"><b>🎤 3-minute pitch mode</b></a> &nbsp;·&nbsp; <a href="docs/Nabu-NASA-Space-Apps-2026.pdf"><b>📄 Presentation (PDF)</b></a></p>

<p align="center"><img src="docs/health-console.png" width="820" alt="The Health console: the Nabu Health app on a laptop"></p>

> **Prototype, not a medical device.** All health data in Nabu is simulated. Nothing here diagnoses or treats anything, and nothing has been clinically validated yet (see [VALIDATION.md](VALIDATION.md)).

## The problem

On a Mars mission the crew is up to 20 minutes from Earth each way, so a reply takes up to 40 minutes. Isolation, confinement, short sleep and workload wear down mood, thinking and teamwork slowly. Analog missions (HI-SEAS, Mars-500, Concordia) show cohesion falling and conflict rising after months together. On a long mission, nobody on Earth sees it in time, and the crew has to notice and act on it alone.

## Who it is for

| User | What they get |
|---|---|
| **Astronaut** | A base to live in, a journal, 1-minute daily brain tasks, a sleep, light and workload helper, an anonymous crew check-in, a body map, and self-care options that work without Earth. |
| **Psychologist on Earth** (the console, `doctor.html`) | Trends against each astronaut's own baseline, drift alerts, a crew early warning and Guardian flags. Numbers, never words. |
| **Crew medical officer** | Medical red flags from the journal, and body-twin flags ("trend and flag, not diagnosis"). |

## What is in it

| Area | Highlights |
|---|---|
| Base & rooms | Hub, living quarters, bedroom, mess hall, Health console, and modules to unlock and furnish. |
| Journals + **Guardian** | An on-device safety screen that understands English and Romanian journal text. Only a category and a level ever leave the device. |
| **Cognition** (Lab) | PVT, memory, 2-back, flanker attention, spatial rotation, BART-style risk, emotion recognition, pattern reasoning, fine-motor tracking and tapping. Drift is an EWMA z-score against the astronaut's own first sessions. |
| **Sleep, light & workload** | Sleep log, sleep debt and regularity, NASA-TLX, advice that combines them, and a circadian light plan after the ISS LED modes that can tint the base. |
| **Crew** | Anonymous cohesion check-in, crew-level trends (only days with ≥3 answers), and an early warning for falling cohesion, rising tension or subgroups. |
| **Body map & digital twin** | Simulated Astroskin-style garment through a sensor adapter, a 3D body scan every 14 days, and trends against the pre-flight baseline. |
| **Safety watch** | Camera, microphone and motion sensor, analysed on the device. A faint or fall (fast drop, then lying, then still) asks "Are you OK?" for 15 s. With no answer, and straight away for fire, a crash or strong shaking, the crew and the psychologist get the photo of the last position, the **real room** (recognised from references the crew takes), what was detected, and a 16 s video with sound, end-to-end encrypted, kept 24 h. |
| **Self-care** | Breathing, light exposure, structured problem-solving, a CBT thought record and an exercise plan, offered when something drifts. |
| Future sensors *(concept)* | A clearly labelled, simulated OPM-MEG brain map and MCG plug-in. |
| Research *(exploratory)* | [`research/scheduler.html`](research/scheduler.html): crew workload and rest scheduling with simulated annealing. |
| Offline & delay | Service worker (works with no connection), and a configurable 5–20 min Earth-link delay with a persistent send queue. |
| Pitch mode | `?pitch`: a guided 3-minute tour of the astronaut side, the psychologist side and the privacy guarantee. |

Coins reward **taking part, never scores**, so nobody has a reason to fake a result.

## Architecture

```mermaid
flowchart LR
  subgraph Tablet["Astronaut's tablet (browser, offline-first)"]
    G[Game · app.js] -- NABU_APP bridge --> F[features/*<br>cognition · sleep · crew · body · self-care]
    J[Journal] --> GU[Guardian<br>guardian.js]
    CAM[Camera] --> MON[Fatigue monitor<br>monitor.js]
    SEN[Sensor adapters<br>garment · scanner · concept] --> F
    G & F & GU & MON --> ST[(localStorage<br>full state)]
    ST --> FIL[sync-filter.js<br>whitelist: numbers & flags]
    FIL --> Q[Delay queue] --> ENC[AES-GCM<br>key in #fragment]
  end
  ENC -- ciphertext + token --> API[/api/sync<br>Vercel + Upstash/]
  API -- ciphertext --> DEC
  subgraph Earth["Psychologist's console (doctor.html)"]
    DEC[Decrypt] --> CON[Dashboard + features/console.js<br>trends · drift · crew warning]
  end
```

- **No framework, no build step.** Static files on Vercel, plus one serverless function (`api/sync.js`).
- **Features are modules** in `features/`. They talk to the game only through `window.NABU_APP`, and are loaded with a dynamic `import()`, so a failing module cannot break the game.
- **Sensors** implement one adapter interface (`features/sensors.js`), so a real device (Web Bluetooth, a vendor SDK) can replace the simulator.

## Privacy model

The console never gets journal text, questionnaire answers, typed text or camera images. Every synced key goes through a whitelist (`sync-filter.js`) and is end-to-end encrypted. The one exception is a single emergency still, sent only when the astronaut does not answer "Are you OK?". All of this is set out field by field in **[PRIVACY.md](PRIVACY.md)**.

## Threat model (prototype)

| Threat | Mitigation | Remaining risk |
|---|---|---|
| Someone guesses a room and reads the data | 128-bit room id + 128-bit token (hash stored server-side) | The link is a bearer secret: anyone who has it can read |
| Server or host reads health data | AES-GCM in the browser; the key stays in the URL `#fragment` | Metadata visible: timing, size, IP |
| Private text leaks through sync | Whitelist filter per key, privacy tests in CI | A new field needs a filter entry (the tests fail if it's missing) |
| Brute force / abuse of the API | Rate limits per IP and per room, size limit, room expiry (7 days idle, 30 days max) | In-memory mode resets on a cold start |
| Faking good results to look fit | Coins for participation only | Social pressure still exists |
| Re-identifying a crewmate from crew data | Crew-level means only, k ≥ 3 | With a crew of 4 this is weak; needs noise or a larger crew |
| Over-trust in an automated flag | "Trend and flag, not diagnosis", the psychologist decides | Human factors need study |

## Validation plan

How each task will be compared with the NASA Cognition battery, and a pilot design for an analog habitat or a university study, are in **[VALIDATION.md](VALIDATION.md)**.

## Limitations

- All health, sensor and crew data is simulated, and the other crew members are scripted.
- The tasks are inspired by the Cognition battery but are not validated equivalents. Thresholds are demo values.
- Guardian is phrase-based. It will miss risk worded in ways it doesn't know, and its test set was written by the same team.
- The app is in English. Guardian also recognises risk written in Romanian, so an astronaut who journals in Romanian is still protected.
- No login or role management yet: the share link is the credential.

## Roadmap

1. Validation pilot (VALIDATION.md): concurrent validity against Cognition, test-retest, and an analog mission.
2. Real sensors through the adapter interface (Astroskin or similar, via Bluetooth).
3. Accounts and per-role access for the console, and an audit log.
4. Guardian v2: a small on-device language model with the phrase rules as a safety net, evaluated on real (consented, de-identified) analog journals.
5. Crew privacy with differential privacy, and crew-level countermeasures (debrief prompts, task-pairing suggestions).
6. Optimiser research: formulate the scheduler as a QUBO and benchmark classical against quantum annealing.

## Try it

- **Play:** https://nabu-lyra.vercel.app. Quick test: `?test` (every module built, day 30, 2,500 coins, a shortcuts bar).
- **Pitch:** `?test&pitch`. The script is in [DEMO.md](DEMO.md).
- **Two devices:** on the astronaut side, press **Link** in the top bar to copy a secure link, and open it on the psychologist's device.

## Run it locally

```
python -m http.server 8765
```
Then open http://localhost:8765 (or double-click `start.bat` on Windows). The cross-device link needs the Vercel function. Locally, the two sides link in the same browser.

## Tests

| Test | What it checks | Run |
|---|---|---|
| `tools/guardian-test.js` | 77 labelled sentences: precision, recall, misses | Node or browser |
| `tools/privacy-test.js` | No journal text, answers or images in the payload; the real `sync.js` sends only ciphertext | Node (filters) + browser (wire) |
| `tools/baseline-test.js` | Baseline and drift rules | Node or browser |
| `tools/sync-api-test.js` | Tokens, encryption required, rate limit, expiry | Node |
| `tools/safety-test.js` | Faint and fall, device motion, camera shake, fire and sound detectors, on simulated sequences (incl. sitting down, bending, lying down slowly) | Node or browser |
| `tools/safety-live-test.js` | The Safety watch end to end with a fake camera and microphone: alarms, photo, real room, video, console | `python3 tools/run-live.py safety-live-test.js` |
| `tools/features-test.js` | Every module opens and works, coins are for taking part, and typed text never reaches the console | Browser |

`sh tools/run-tests.sh` runs the browser tests in headless Chrome. CI runs everything on each push (`.github/workflows/ci.yml`).
