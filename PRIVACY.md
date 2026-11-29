# Nabu privacy model

Nabu is a prototype and all health data in it is simulated. Even so, it handles data the way a real crew tool should.

**Core rule:** the psychologist's console never gets journal text, questionnaire answers or camera images. It gets numbers and flags. There is one exception, the emergency still, described below.

## What stays on the astronaut's device

- Journal pages, both personal and community. Guardian reads them on the device and returns only a category and a level (`guardian.js`).
- Answers to individual questionnaire items (PHQ-9, GAD-7, C-SSRS, the selection test). Only scores and indexes are sent.
- Camera video and frames. The fatigue monitor turns them into numbers (PERCLOS, blinks, slow closures) on the device.
- Any text the astronaut types.

## What the live link sends

Each key goes through `sync-filter.js`, which copies only the fields listed here and drops everything else. Strings are labels made by the app, cut to a short length.

| Key | Sent by | Contains |
|---|---|---|
| `nabu.en.v2` | astronaut | Mission day. Reaction-time results (day, ms, lapses). Assessment summaries: fatigue numbers, single-item scale scores (KSS, Samn-Perelli, NASA-TLX mean), ASTRO-PSY index and verdict, cognitive task scores, data quality. Activity log (app-made lines such as "Mood check-in · sleep 7 h"). Mood sliders (sleep, energy, stress, mood, connection, as numbers). Background fatigue readings. Guardian flags (category, level, day, segment counts; the text field is always "not included"). Guardian scan counts. |
| `nabu.live` | astronaut | Heartbeat: time, whether the camera is on, the room or panel name, day, coins, and the live eye numbers (face found, closure, PERCLOS this minute, blinks, slow closures). |
| `nabu.inbox.replies` | astronaut | Which button the astronaut pressed on a note from the psychologist: `accepted`, `later` or `read`, with the note id and time. No typed text. |
| `nabu.crew.msg` | astronaut | Emergency messages. `incap`: the app's reason (for example "No answer during PVT: eyes closed"), the room, the time and **the emergency still**. `cancel`: the astronaut answered after the alert. |
| `nabu.inbox` | psychologist | The psychologist's own notes and call requests to the astronaut. |

### The one exception: the emergency still

When the fatigue monitor sees a risk pattern (eyes closed for 6 s, sleep after microsleeps, a head drop or a faint pattern) it asks "Are you OK?". Only if there is **no answer in time** is a single 480 px JPEG frame added to the `incap` message, so the crew and the psychologist can see whether the astronaut is safe. This was agreed before flight.

- It is sent only with `kind: "incap"`. A `cancel` message never carries an image, and only `data:image/jpeg` is accepted.
- It is end-to-end encrypted like everything else.
- The console keeps it for 24 hours.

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

Run the browser tests with `sh tools/run-tests.sh`, which uses headless Chrome, or open `tools/test.html?t=guardian-test.js,privacy-test.js`.

## Limits of this prototype

- Anyone with the link can read the data, so treat it like a password. There is no per-person login yet.
- The server sees metadata: the room id, when each side writes, the payload size and client IPs.
- In memory mode (no Redis), rate limits and rooms reset when the serverless instance restarts.
- Single-item scale scores (KSS, Samn-Perelli, TLX) and mood sliders are sent as numbers, because the console's trend views need them. Individual items of multi-item questionnaires are not sent.
