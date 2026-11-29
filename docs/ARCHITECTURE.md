# Architecture — Aawaz Khata Android

```
┌──────────────┐   HTTPS/HTTP JSON    ┌──────────────┐   SQL   ┌────────────┐
│  Expo app    │ ──▶ /src/api ──▶     │  Next.js web │ ──────▶ │ central DB │
│  (this repo) │ ◀── Zod-validated ── │  API (other) │ ◀────── │ (theirs)   │
└──────────────┘   typed client       └──────────────┘        └────────────┘
       │ voice state machine (src/voice) │ offline outbox (AsyncStorage)
       │ TanStack Query cache (stale reads) │ NetInfo flush with backoff
```

- **Source of truth:** the web API. The app never computes balances, never
  decides auto-save thresholds or approval limits — it renders `balance`,
  `spokenReply`, `requiresApproval`, etc. exactly as returned.
- **Network boundary:** all `fetch` calls live in `src/api/client.ts` only.
  Responses are validated with Zod (`src/api/schemas.ts`); a shape mismatch
  becomes a logged `VALIDATION` error, never a crash. 10s timeout, one retry
  on network/5xx, 409 → success, 401 → logout.
- **Voice:** `src/voice/machine.ts` reducer —
  `idle → listening → transcribing → parsing → disambiguating/confirming →
  saving → speaking`, with `error` from any state and a visible Cancel.
  STT via `expo-speech-recognition` (hi-IN), fallback to `expo-audio`
  recording + `POST /api/transcribe`, fallback to keypad form.
- **Offline:** confirmed entries queue in `src/offline/outbox.ts` with their
  `idempotencyKey`; `useOutboxFlush` replays FIFO on reconnect. Reads serve
  the TanStack Query cache marked "पुराना डेटा".
- **UI:** expo-router screens in `app/`; Hindi (Devanagari) default, English
  toggle; ≥18sp text, ≥48dp targets, haptics on mic + save.
- **Test doubles:** `mock-server/` (Express, in-memory) implements the same
  contract for development; `scripts/check-api.ts` validates any base URL.
