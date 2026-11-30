# Aawaz Khata — full test report (2026-11-30)

Commands to re-run everything:

```powershell
npm test            # Vitest: parser + Wispr + extract route
npm run test:e2e    # Playwright (mobile + desktop projects, fake SpeechRecognition)
```

## Root cause (voice "कुछ गड़बड़ हुई")

Two layers, both fixed:

1. **What you saw:** the browser could not reach the API at all
   (`net::ERR_CONNECTION_REFUSED` on `:3000/api/extract` in your console log).
   When `fetch("/api/extract")` rejects, the old `catch` showed the single
   generic string. The route itself was healthy (direct `curl` returned 200).
   Likely contributors: dev server runs on `:8080` (`npm run dev`) while the
   page called `:3000`, or no server was running.
2. **Real code bug found while testing:** the browser voice path called
   `handleTranscript(txt)` with the default confidence `0.9`, ignoring the
   recognizer's per-result `confidence`. Low-confidence speech (e.g. real
   `confidence: 0.3`) never triggered the noise/retry flow and wandered into
   "Naya khata" instead. Fixed: `onresult` now keeps the minimum final-result
   confidence and `onend` passes it through.

Fix: `app/HomeClient.tsx` threads SR confidence into `handleTranscript`;
`app/api/extract/route.ts` wraps extraction in try/catch (500 +
`code: "extract_failed"`, dev-only `console.error`); the UI maps every
failure to a specific Hindi message (server unreachable / 400 / 500+ /
unknown intent / each SpeechRecognition error kind) and always opens the
manual box. Noise flow ("आवाज़ साफ़ नहीं आई") is unchanged.

## Results

### Vitest — 96 passed, 0 failed (5 files)

```text
Test Files  5 passed (5)
     Tests  96 passed (96)
```

- `packages/core/tests/parser.test.ts` — 40 pre-existing tests, all pass.
- `packages/core/tests/utterances.test.ts` — 32 new (Roman/Devanagari/mixed,
  number words, dedh/dhai/hazaar/lakh, pachaas/pachpan ambiguity, stock-in,
  undo/Somvar/agle-hafte/kal/month-end, jama/mila/de-diya, balance/summary
  variants). 3 initially failed and exposed real parser gaps, fixed in
  `packages/core/src/parser.ts`:
  - "pichli entry wapas lo" → now undo (added `wapas lo|वापस लो`);
  - "Mukesh se 200 mila" → now jama (standalone `mila|मिला|de diya|paid|payment`);
  - "aaj ka hisaab batao" → now daily_summary (added `hisaab`).
  All 40 old tests still pass after the fix.
- `app/api/extract/extract.test.ts` — 8 new: normal/Devanagari/conf 0/1/missing
  → 200; empty/>2000 chars/non-JSON/wrong shapes → 400 (never 500);
  throwing extractor → 500 with `code: "extract_failed"`.
- `lib/wispr.test.ts` + `lib/wav.test.ts` — 16 pre-existing, still pass.

### Playwright e2e — 27 passed, 1 skipped, 0 failed (mobile + desktop)

```text
1 skipped
27 passed (13.8s)
```

Real mic is NOT covered: a fake `SpeechRecognition` (page.addInitScript) emits
scripted interim/final transcripts with confidence and scripted errors. Voice
*accuracy* is therefore not tested — only the app's handling of speech events.

Covered: every screen loads with zero console errors/failed requests; bottom
nav, Owner/Helper, language toggle; no horizontal scroll + 48px mic (mobile);
PWA manifest/icon/service-worker; udhaar sau/saath → ₹100 save + balance check
via API; jama mismatch flag; balance query → ledger; summary totals vs API;
undo reversal + exact −₹100 balance restoration; two-Suresh disambiguation;
noise×2 → keypad message; 6 SR error kinds → own messages; no-SR browser →
manual + Demo; API contracts (extract 200/400, transcribe 501 + providers,
health 200).

The desktop-only skip is the 390px no-horizontal-scroll check (desktop project
is 1280px wide). The mobile project runs the same spec at 390×844.

### Startup checks

- `docker compose up --build` (no `.env`, no keys): **Pass** —
  `web-web-1 Up (healthy)`, `/api/health` → `{"ok":true}`, home → 200,
  `/api/transcribe` → `{"providers":{"wispr":false,"stt":false}}`.
- DB persists across `down`/`up`: **Pass** (17 entries + totals survived).
- `npm run build`: **Pass**. `npx tsc --noEmit`: **Pass**. No secrets in tree
  (grep for `sk-ant-`, `ghp_`, `AKIA…`: no matches).

## Not verified here

- Real microphone in Chrome/Edge (laptop + Android), noisy room, Hinglish
  accents, speaker output quality, real Wispr key/network call.
- Phase 5 video: skipped (not required for correctness; say the word and it
  can be recorded with `recordVideo` + ffmpeg).

## Manual microphone checklist (do this yourself)

1. `docker compose up --build`, open `http://localhost:3000` in Chrome.
2. Allow the mic; tap the mic; say "Suresh ko sau rupaye udhaar" — sau/saath
   buttons must appear; pick ₹100; confirm; Undo bar appears.
3. Mumble once ("umm hmm") — retry message; mumble again — keypad + picker.
4. Deny mic permission — permission message + manual box.
5. Chrome on Android phone over HTTPS/LAN — same entry flow.
6. Noisy shop test — retry path still triggers, entry never lost.
7. Try Devanagari: "रमेश को डेढ़ सौ उधार".
8. Confirm spoken read-back plays through the speaker.
9. Stop the server mid-flow — expect "Server se connect nahi ho paya".
10. Demo button ×8 — reaches daily summary with no mic.

## Known limitations (matches README §12)

No auth/CORS; SQLite file (no Vercel persistence); cash/UPI split never set on
new entries; promise dates are labels; stock never decreases; language toggle is
labels-only; real-mic accuracy unverified; PWA caching is GET-only; no mobile
app in repo; Wispr path unverified with a real key.
