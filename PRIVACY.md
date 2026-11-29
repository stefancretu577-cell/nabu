# Nabu privacy model

Nabu is a prototype and all health data in it is simulated. Even so, it handles data the way a real crew tool should.

**Core rule:** the psychologist's console never gets journal text, questionnaire answers or camera images. It gets numbers and flags. There is one exception, the emergency still, described below.

## What stays on the astronaut's device

- Journal pages, both personal and community. Guardian reads them on the device and returns only a category and a level (`guardian.js`).
- Answers to individual questionnaire items (PHQ-9, GAD-7, C-SSRS, the selection test). Only scores and indexes are sent.
- Camera video and frames. The fatigue monitor turns them into numbers (PERCLOS, blinks, slow closures) on the device.
- Any text the astronaut types.

Also on the device only: the astronaut's own crew check-in answers (`S.crewCheck`), raw wearable samples and ECG traces, the raw 3D scan point cloud (`nabu.scans.raw`), anything typed into problem-solving or the thought record (not stored at all unless "keep on this device" is ticked, then only in `nabu.cm.private`), and the update queue that waits for the Earth delay (`nabu.sync.queue.*`, already filtered).

## What the live link sends

Each key goes through `sync-filter.js`, which copies only the fields listed here and drops everything else. Strings are labels made by the app, cut to a short length.

| Key | Sent by | Contains |
|---|---|---|
| `nabu.en.v2` | astronaut | Mission day. Reaction-time results (day, ms, lapses). Assessment summaries: fatigue numbers, single-item scale scores (KSS, Samn-Perelli, NASA-TLX mean), ASTRO-PSY index and verdict, cognitive task scores, data quality. Activity log (app-made lines such as "Mood check-in · sleep 7 h"). Mood sliders (sleep, energy, stress, mood, connection, as numbers). Background fatigue readings. Guardian flags (category, level, day, segment counts; the text field is always "not included"). Guardian scan counts. |
| `nabu.en.v2` (features) | astronaut | Cognition results (task id and numeric score per session) and drift levels. Sleep log as numbers (bed and wake minutes, hours, quality 1–5, nap minutes). Workload: hours and the NASA-TLX **mean** only (the six item ratings are never stored). Crew: **only the crew aggregate** (mean, spread and % tension, for days with at least 3 answers; days with fewer are sent as "hidden"). Body twin: daily sensor summaries and 14-day scan summaries, with flag levels. Self-care: which option was used, why it was offered, and 0–100 before/after ratings. |
| `nabu.live` | astronaut | Heartbeat: time, whether the camera is on, the room or panel name, day, coins, and the live eye numbers (face found, closure, PERCLOS this minute, blinks, slow closures). |
| `nabu.inbox.replies` | astronaut | Which button the astronaut pressed on a note from the psychologist: `accepted`, `later` or `read`, with the note id and time. No typed text. |
| `nabu.crew.msg` | astronaut | Emergency messages. `incap`: no answer to "Are you OK?", with the reason, the event, **the real room**, the signals, **the still of the last position** and a clip id. `hazard`: fire, crash or shaking, with the same fields. `cancel`: the astronaut answered after the alert. The video itself travels separately, encrypted. |
| `nabu.inbox` | psychologist | The psychologist's own notes and call requests to the astronaut. |

### The one exception: emergencies

There are two kinds of emergency. Only in these cases does anything from the camera or microphone leave the device.

- **No answer to "Are you OK?".** The fatigue monitor (eyes closed for 6 s, sleep after microsleeps, a head drop) or the **Safety watch** (a suspected faint or fall: a fast drop, then lying or slumped, then still for 5 s) asks the astronaut, and nobody answers within 15 seconds.
- **A hazard on the base.** The Safety watch detects fire (flickering flame colours on camera, or a smoke or fire alarm heard), a crash (breaking glass, an explosion) or strong shaking.

The alarm then sends:

| What | Details |
|---|---|
| A photo of the last position | One 480 px JPEG (`snapshot`). For a faint or fall, it's the last frame in which the person was visible. |
| The real room | The room recognised from the camera picture, compared with reference photos the crew took in each room. The references stay on the device as image embeddings (numbers), never as pictures. It is never the room the game is showing. |
| What was detected | The event (`faint`, `fall`, `fire`, `crash`, `shaking`) and the signals in words, e.g. "fast drop, lying (torso 75°), still 6 s, thud heard". |
| A 16-second video with sound | 8 s before and 8 s after the alarm, about 400 KB. It is sent on its own (`NABU_SYNC.sendClip`), end-to-end encrypted with the link key, and stored by the server for 24 hours. |

Who receives it: the crew on the base and the psychologist's console. The console keeps photos and videos for 24 hours, then deletes them.

At all other times, the camera, microphone and motion sensor are analysed on the device and dropped. The Safety watch keeps a rolling recording of the last few seconds in memory only, so the video can include the moments before the alarm. Nothing is kept or sent unless there is an alarm.

## How the link is protected

The astronaut's Nabu creates a link the first time it runs, `doctor.html#link=<room>.<token>.<key>`:

| Part | Size | Purpose |
|---|---|---|
| room | 128 random bits | The id the server stores the data under. It can't be guessed or typed by hand. |
| token | 128 random bits | Sent as `Authorization: Bearer …` on every request. The first write registers the room and the server stores only a SHA-256 hash of the token. A wrong token gets 403. |
| key | 256 random bits | AES-GCM key. It lives in the `#fragment`, which browsers never send to a server. |

- **End-to-end encryption.** Each side encrypts its payload in the browser with AES-GCM, using a fresh 12-byte IV. The room id and side are bound in as associated data, so a payload can't be replayed as the other side's. The server (`api/sync.js`) stores and returns only `{iv, ct}`, and it refuses unencrypted payloads.
- **Rate limits.** 300 requests per minute per client IP and 400 per minute per room. Two open tabs polling every 1.5 s use about 80.
- **Expiry.** A room is deleted 7 days after its last write and refused 30 days after it was created.
- **Sharing.** The Link button copies the link. Anyone who has the link can read the data, so it should go only to the psychologist. The console shows just the first 5 characters as a label.

## Tests

- `tools/privacy-test.js` fills every synced key with fake journal text, item answers, notes and images, in extra fields and with wrong types. It fails if any of it gets through the filters. In a browser it also runs the real `sync.js` against a fake server, checks the request body is only ciphertext, decrypts it with the link key and checks the plain payload again.
- `tools/sync-api-test.js` (needs Node) checks the server: old short codes, missing or wrong tokens, unencrypted payloads, size limit, rate limit and expiry.
- `tools/guardian-test.js` contains 77 labelled sentences for the on-device journal screen.
- `tools/features-test.js` plays the new modules in a browser and checks that typed self-care text never reaches the state or the console.

Run the browser tests with `sh tools/run-tests.sh`, which uses headless Chrome, or open `tools/test.html?t=guardian-test.js,privacy-test.js`.

## Limits of this prototype

- Anyone with the link can read the data, so treat it like a password. There is no per-person login yet.
- The server sees metadata: the room id, when each side writes, the payload size and client IPs.
- The crew aggregate in this prototype mixes the astronaut's answers with three simulated crewmates. With a real crew of four, a k ≥ 3 rule still lets someone who knows three of the answers work out the fourth. A real deployment would need a larger crew or added noise (differential privacy).
- Self-care text is screened by Guardian on the device, like the journal. Only a category and level can come out of it.
- In memory mode (no Redis), rate limits and rooms reset when the serverless instance restarts.
- Single-item scale scores (KSS, Samn-Perelli, TLX) and mood sliders are sent as numbers, because the console's trend views need them. Individual items of multi-item questionnaires are not sent.
