# Wispr Flow voice (optional, **Unverified**)

> Status: **Unverified** — the code below follows the official Wispr Flow API docs
> (`api-docs.wisprflow.ai`: REST with API key auth, Request Schema, Quickstart,
> Warm-up REST API, fetched 2026-11-30), but it was **not** tested with a real key
> or a real microphone in this checkout. Do not claim it works until you verify it
> with a real `WISPR_API_KEY`.

## How it works

1. The browser records with `getUserMedia` + `MediaRecorder`, watches RMS volume
   with an `AnalyserNode`, and stops after 1.5 s of silence following speech (or
   after 15 s max, or on a second mic tap).
2. The recorded `.webm` blob is converted in the browser to 16 kHz mono 16-bit PCM
   WAV (`lib/audio/wav.ts`, following the official REST Quickstart sample), then
   base64-encoded and POSTed as JSON to `POST /api/transcribe`.
3. The server (`lib/wispr.ts` + `app/api/transcribe/route.ts`) calls Wispr Flow
   (`POST https://platform-api.wisprflow.ai/api/v1/dash/api`, Bearer auth,
   `{"audio","language"}` body, 10 s timeout) only when `WISPR_API_KEY` is set.
   Anything else falls through to the legacy STT proxy or the existing 501.
4. The returned transcript flows through the **existing** extract → resolve →
   confirm → save pipeline. Wispr transcripts use the server-returned confidence
   (`WISPR_ASSUMED_CONFIDENCE`, default `0.75`), which stays below the 0.8
   auto-save threshold, so **Wispr transcripts always need confirmation**
   (Wispr edits text: removes fillers, fixes grammar).
5. `GET /api/transcribe` reports `{"providers":{"wispr":bool,"stt":bool}}` and
   `GET /api/transcribe?warmup=1` fires a fire-and-forget warm-up GET to
   `.../dash/warmup_dash` when configured. The Settings screen reads this to show
   `Wispr Flow: connected / key not set`, and offers
   `Speech engine: Auto | Browser | Wispr` (saved in `localStorage`).
6. On Wispr failure/timeout the UI shows
   `Wispr abhi nahi chala, browser speech use ho rahi hai`, switches to the
   browser flow for the rest of the session, and asks for another mic tap. With
   no browser speech support it opens the manual text box + keypad.

## How to get a key

1. Sign up on the Wispr Flow Developer Platform.
2. Open **API Keys** and create a key (API access may require approval from Wispr).
3. Set `WISPR_API_KEY=<key>` in your environment (never `NEXT_PUBLIC_*`, never in git).

## How to turn it on and off

- **Off (default):** leave `WISPR_API_KEY` empty. The app behaves exactly as
  before (browser Web Speech → legacy STT proxy → 501 manual box).
- **On:** set `WISPR_API_KEY` (optionally `WISPR_API_URL`, `WISPR_LANGUAGES`,
  `WISPR_ASSUMED_CONFIDENCE`, `WISPR_TIMEOUT_MS`; see `.env.example`).
  Restart (`docker compose up --build`) and check
  `GET /api/transcribe` → `{"providers":{"wispr":true,...}}`.
- **Mobile (React Native):** record audio, convert to 16 kHz mono 16-bit PCM WAV
  with a correct 44-byte header, base64 it, and POST it as
  `{"audio":"<base64 wav>","language":["hi","en"]}` with
  `Content-Type: application/json` to `/api/transcribe`. Success returns
  `{"transcript","provider":"wispr","detected_language","confidence"}`; failure
  falls back to `{"transcript","provider":"stt","confidence"}` or the legacy
  `501 {"error":"STT not configured — use text box","fallback":"manual"}` with an
  optional safe `wispr_error` code (`timeout`, `http_401`, `http_429`,
  `network`, …). Guards: bodies over 3 MB → `413`, audio over 20 s → `400`,
  over 20 requests/minute/IP → `429 {"error":"rate_limited"}`.

No test in this repo calls the real Wispr API; all tests mock `fetch`.
