# Aawaz Khata — बोलकर उधार लिखें

## Pain point
Kirana owners serve customers all day at a crowded counter. Typing in digital khata apps is slow and uncomfortable, so udhaar goes back into the paper diary — or is never written at all. Money is lost, reminders depend on memory, and disputes have no proof.

## Impact in India
India has ~12 million kirana stores, most run by owners aged 30–60 with entry-level Android phones and patchy networks. A voice-first, Hindi-first ledger that works offline and needs no typing can recover leaked credit, create a proof trail for every entry, and bring first-time digital users onto a khata they actually keep.

## Features
- Voice udhaar & jama (Web Speech hi-IN → Whisper-compatible fallback → text/keypad)
- Deterministic rule-based Hinglish parser (works with **zero API keys**); optional Anthropic LLM extraction with the same Zod schema
- Hindi number words: `dedh sau`=150, `paanch sau`=500, `do hazaar`=2000, Devanagari included
- Customer resolution: aliases, exact, Levenshtein ≤2, phonetic; two-Suresh disambiguation; "Naya khata kholun?"
- Read-back confirmation by voice (`Haan`/`Galat`) or tap; auto-save <₹500 & confidence ≥0.8 with 5s Undo
- Append-only undo ("Pichli entry hatao" creates a reversal, never deletes)
- Balance query, daily summary (cash/UPI/udhaar), credit-limit warning, stated-balance mismatch flag
- Helper/Owner roles: helper entries >₹2,000 need owner approval
- WhatsApp reminder via wa.me with balance + `upi://pay` line; promise-to-pay dates & due list
- Voice stock-in + low-stock alerts; offline IndexedDB queue with sync-on-reconnect; PWA
- Demo button: scripted utterances work in any browser, no mic needed

## How to run
```bash
npm install && npm run dev   # http://localhost:3000
npm test                     # Vitest suite (25+ utterances)
npm run build                # production / Vercel-ready
```
Copy `.env.example` to `.env.local` only if you have keys — none are required.

## Architecture
Next.js 14 App Router + TypeScript + Tailwind + SQLite (better-sqlite3) + Zod.
`lib/numbers.ts` (Hindi numerals), `lib/parser.ts` (rule parser — transcript treated as data, never instructions), `lib/llm.ts` (optional LLM, schema-rejected on invalid output, falls back to rules), `lib/customers.ts` (resolution), `lib/stateMachine.ts` (idle→listening→transcribing→extracting→resolving→confirming→saving→speaking/error), `lib/offline.ts` (IndexedDB queue), `app/api/*` (extract, customers, entries, summary, stock, transcribe).

## Failure handling
Noise/low-confidence (<0.6, <2 words) → "आवाज़ साफ़ नहीं आई, फिर से बोलिए", after 2 failures keypad+picker. Ambiguous sau/saath & pachaas/pachpan → two large buttons ("Sau ya saath?"), amounts always read back in words+digits. Missing name/amount → one follow-up, then keypad. Multiple names → voice/tap disambiguation. Credit-limit, balance-mismatch, mic-denied (Hindi explanation + manual path), and offline queue are all implemented in the UI/API. See [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md).

## Demo script
Timed 3-minute script: [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md). Use the **▶ Demo** button — no mic required.

## Roadmap
Diary-photo OCR for legacy paper khatas (explicitly out of scope for this prototype), multi-shop support, SMS fallback reminders, regional dialect tuning (Bhojpuri/Rajasthani), UPI collect requests.

## How I used Wispr Flow
See [docs/WISPR_FLOW_NOTE.md](docs/WISPR_FLOW_NOTE.md) — a template the author fills in from their own actual usage. No claims are made there yet.
