# ðŸ—£ï¸ Aawaz Khata

**Bolkar udhaar likho â€” a voice-first credit (udhaar) ledger for Indian kirana shopkeepers. Speak one Hinglish sentence; the app writes it, reads it back, confirms, and saves it.**

![Next.js](https://img.shields.io/badge/Next.js-16.4.6-black)
![React](https://img.shields.io/badge/React-18.3.1-61dafb)
![TypeScript](https://img.shields.io/badge/TypeScript-5.5.4-3178c6)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4.10-38bdf8)
![SQLite](https://img.shields.io/badge/SQLite-better--sqlite3_11.3.0-003b57)
![Zod](https://img.shields.io/badge/Zod-4.6.7-3e67b1)
![Vitest](https://img.shields.io/badge/Vitest-5.1.2-6e9f18)

> **Honest status up front:** This is a working hackathon build, not a production product.
> There is **no login and no authentication**. Data is stored in a **local SQLite file**, so it does **not** persist on Vercel (see the [Deployment](#15-deployment-on-vercel) section at the end).
> The mobile (Expo) app described in some docs is **not in this repository** â€” only its shared core package and API server are here.
> Everything below is based on the code in this repo. Where something is partial or untested, it says so.


## Run with Docker

One command from the repository root (`KhataBook App/`, the folder containing `docker-compose.yml`):

```bash
docker compose up --build
```

Then open **http://localhost:3000** — the real Aawaz Khata home screen (mic button, today's totals, demo shop) loads immediately as the seeded demo owner; the login screen stays reachable at `/login`. Health check: `curl http://localhost:3000/api/health` → `{"ok":true}`.

No `.env` file and no secret keys are required. The SQLite database is created, migrated and seeded at runtime on first start at `DATABASE_PATH` (default `/app/data/aawaz.db`, persisted in `./data` on the host) with 10 customers (two named Suresh) and 30 days of entries; it survives `docker compose down` / `up`.

Optional environment variables (all defaulted in `docker-compose.yml`, see `.env.example`): `ANTHROPIC_API_KEY` (empty = built-in rule parser + "AI key not set" notice), `STT_API_URL` / `STT_API_KEY` (empty = browser speech recognition or typed-text/keypad + "Speech API key not set" notice), `DATABASE_PATH`, `DATABASE_URL` (Postgres if set, otherwise SQLite), `AUTH_SECRET`, `NEXT_PUBLIC_SHOP_UPI`, `NEXT_PUBLIC_SHOP_NAME`.
## Table of Contents

- [1. The Problem](#1-the-problem)
- [2. The Solution](#2-the-solution)
- [3. Features](#3-features)
- [4. How to Use Each Feature](#4-how-to-use-each-feature)
  - [4.1 Voice udhaar entry](#41-voice-udhaar-entry)
  - [4.2 Jama (payment received)](#42-jama-payment-received)
  - [4.3 Balance query](#43-balance-query)
  - [4.4 Daily summary](#44-daily-summary)
  - [4.5 Undo â€” "Pichli entry hatao"](#45-undo--pichli-entry-hatao)
  - [4.6 Duplicate-name disambiguation](#46-duplicate-name-disambiguation)
  - [4.7 Sau / saath ambiguity](#47-sau--saath-ambiguity)
  - [4.8 Noise retry, then keypad fallback](#48-noise-retry-then-keypad-fallback)
  - [4.9 Credit-limit warning](#49-credit-limit-warning)
  - [4.10 Promise-to-pay date](#410-promise-to-pay-date)
  - [4.11 WhatsApp reminder link](#411-whatsapp-reminder-link)
  - [4.12 Owner / helper roles and approval](#412-owner--helper-roles-and-approval)
  - [4.13 Stock in and low-stock alert](#413-stock-in-and-low-stock-alert)
  - [4.14 Offline queue](#414-offline-queue)
  - [4.15 Language toggle](#415-language-toggle)
  - [4.16 Demo mode](#416-demo-mode)
  - [4.17 Customers, ledger, and adding a new customer](#417-customers-ledger-and-adding-a-new-customer)
- [5. How It Handles Problems](#5-how-it-handles-problems)
- [6. Tech Stack and Architecture](#6-tech-stack-and-architecture)
- [7. Requirements](#7-requirements)
- [8. Installation](#8-installation)
- [9. Testing](#9-testing)
- [10. Using the API](#10-using-the-api)
- [11. Troubleshooting](#11-troubleshooting)
- [12. Known Limitations and Roadmap](#12-known-limitations-and-roadmap)
- [13. Privacy and Security](#13-privacy-and-security)
- [14. License and Credits](#14-license-and-credits)
- [15. Deployment on Vercel](#15-deployment-on-vercel)

---

## 1. The Problem

At a kirana counter, the owner is packing, weighing, and taking cash at the same time.
When a regular asks for udhaar, stopping to type a name and amount into an app is the first thing skipped.
The entry goes into a paper diary later â€” from memory â€” or not at all.
Small udhaars of â‚¹50â€“â‚¹500 vanish, and across a month that is real money for a thin-margin shop.
A smudged diary page also proves nothing in a dispute: "Maine toh de diya tha" has no answer.
And nobody remembers who promised to pay by Shanivar, so balances age silently and money is lost.

See also [docs/PAIN_POINT.md](./docs/PAIN_POINT.md) and [docs/IMPACT.md](./docs/IMPACT.md).

## 2. The Solution

Speaking replaces typing.
The shopkeeper taps one big mic button and says one Hinglish sentence.
The app turns speech into text, extracts customer, items, and amount, resolves the customer, reads the entry back aloud, takes a "haan / galat" confirmation, saves it, and speaks the new balance.
No keyboard is needed for the main flow.
If speech fails twice, a keypad and customer picker appear instead â€” the entry is never lost just because the shop is noisy.

```mermaid
flowchart TD
    A["ðŸŽ¤ Tap mic on Home<br/>(Web Speech API, hi-IN)"] --> B["Live interim transcript shown"]
    B --> C["POST /api/extract<br/>transcript + confidence"]
    C --> D{"ANTHROPIC_API_KEY set?"}
    D -- "No (default)" --> E["Deterministic rule parser<br/>packages/core/src/parser.ts"]
    D -- "Yes" --> F["Claude extraction, Zod-validated<br/>falls back to rule parser on any error"]
    E --> G["Extracted JSON:<br/>intent, customer, items, amount,<br/>promise_date, ambiguous_amounts, missing"]
    F --> G
    G --> H{"Intent?"}
    H -- "daily_summary / undo / stock_in" --> I["Run directly, speak result"]
    H -- "balance_query" --> J["Resolve customer, speak balance"]
    H -- "udhaar / jama" --> K{"Resolve customer"}
    K -- "many matches" --> L["Ask: Kaun sa Suresh?<br/>tap a candidate"]
    K -- "no match" --> M["Offer new khata (manual form)"]
    K -- "one match" --> N{"Ambiguous amount?<br/>e.g. sau vs saath"}
    N -- "Yes" --> O["Show amount buttons<br/>â‚¹100 / â‚¹60 â€” tap one"]
    N -- "No" --> P["Confirm card + spoken read-back<br/>'Haan ya galat bolein'"]
    O --> P
    L --> P
    P -- "Haan (voice or âœ… button)" --> Q["POST /api/entries<br/>(or IndexedDB queue if offline)"]
    P -- "Galat (voice or âŒ button)" --> R["Discard, back to idle"]
    Q --> S["Saved reply spoken:<br/>new total baki + 5-second Undo bar"]
```

Notes on what the diagram reflects in the code:

- Small, clear udhaar entries auto-save: if amount < â‚¹500, confidence â‰¥ 0.8, and the intent is not `jama`, the web UI saves about 1.2 seconds after showing the confirmation card ([`shouldAutoSave`](./packages/core/src/stateMachine.ts) rule, applied in [app/page.tsx](./app/page.tsx)). `jama` entries always wait for confirmation.
- Undo never deletes. The original entry is marked `reversed` and a reversal entry is appended ([app/api/entries/route.ts](./app/api/entries/route.ts)).

## 3. Features

Status key: **Working** = implemented and covered by the shared test suite or verified against the running server. **Partial** = code exists but is incomplete, not wired up, or not verified. **Not included** = not in this repo.

| Feature | What it does | Status |
|---|---|---|
| Voice udhaar entry | Mic â†’ transcript â†’ extract â†’ resolve â†’ confirm â†’ save, with spoken read-back | Working (Chrome/Edge; see browser notes) |
| Item extraction | Finds up to 12 known items (namak, doodh, aata, cheeni, chawal, daal, tel, bread, anda, sabun, biscuit, chai) with quantity and unit | Working |
| Hindi number words | Roman + Devanagari words to amounts: `dedh sau` = 150, `dhai sau` = 250, `do hazaar` = 2000, digits also work | Working |
| Jama (payment received) | Records a payment against a customer; supports a spoken "baki" (stated balance) | Working |
| Stated-balance mismatch flag | If the spoken remaining balance â‰  the ledger balance, a yellow warning is shown before saving | Working |
| Balance query | "Mukesh ka total kitna baki hai?" â†’ spoken and shown balance, opens the ledger | Working |
| Daily summary | Today's udhaar, cash jama, UPI jama, total jama, entry count, pending approvals | Working (see cash/UPI note below) |
| Undo | Voice "Pichli entry hata do" or the 5-second Undo bar; append-only reversal | Working |
| Duplicate-name disambiguation | Two customers named Suresh â†’ "Kaun sa Suresh?" candidate list | Working |
| Sau/saath and pachaas/pachpan ambiguity | Offers both readings (e.g. â‚¹100 vs â‚¹60) as large tap buttons | Working |
| Noise / low-confidence retry | Asks to repeat; after 2 failures shows keypad + customer picker | Working |
| Manual text + amount keypad | Type the sentence you would have said; quick â‚¹ amount buttons; customer picker | Working |
| New customer ("Naya khata") | Manual form with name and phone; also offered when a spoken name matches nobody | Working |
| Credit-limit warning | Intended to warn before saving if balance + amount would cross the customer's credit limit | Partial â€” the branch runs, but the warning text is immediately overwritten by the read-back status and the spoken warning is cancelled by the next `speak()` call, so in practice it flashes past (bug; see [Known Limitations](#12-known-limitations-and-roadmap)). It also never blocks saving |
| Promise-to-pay date | Parses Shanivar/Shukravar/Somvar/kal/agle hafte/month-end, stores it on the customer, lists it on the Due screen | Partial â€” stored as a label (e.g. "Saturday (Shanivar)"), not a real date; the Due screen lists everyone who has a promise label, with no date sorting logic beyond the stored string |
| WhatsApp reminder | Opens a `wa.me` link with balance and a `upi://pay` line pre-filled. **Never auto-sent** â€” the owner taps send in WhatsApp | Working |
| Owner / helper roles | Header toggle. Helper entries above â‚¹2,000 become `pending_approval`; owner approves them on the Summary screen | Working (UI toggle only â€” there is no login, so this is not access control) |
| Stock in by voice | "10 packet namak stock aaya" adds stock | Working |
| Low-stock alert | Red banner on Home and red rows on the Stock screen when `qty <= reorder_level` | Working |
| Stock decrement on udhaar sale | â€” | Not included â€” items are saved on the entry, but stock quantity is **not** reduced when udhaar is given (only `/api/stock` changes stock) |
| Offline queue | Entries saved while offline go to an IndexedDB queue and sync on the browser `online` event; a "Sync pending" banner shows the count | Working (browser queue only; voice itself needs a connection in most browsers) |
| Language toggle (à¤¹à¤¿à¤‚à¤¦à¥€ / English) | Switches many UI labels | Partial â€” read-backs, replies, chips, and many strings stay Hindi/Hinglish in both modes (by design in [`strings.ts`](./packages/core/src/strings.ts)); it is not a full translation |
| Demo mode | The **â–¶ Demo** button replays 8 scripted steps through the real parser â€” no mic needed | Working |
| PWA basics | `manifest.json`, an install icon, and a service worker that caches `/` and the manifest | Partial â€” network-first with cache fallback for GET requests; not a full offline app |
| Optional LLM extraction | If `ANTHROPIC_API_KEY` is set, Claude extracts the JSON; any error or invalid output falls back to the rule parser | Partial â€” code exists, but it was **not tested with a real key** during this README's verification |
| Speech-to-text API route (`/api/transcribe`) | Proxies audio; optional Wispr Flow provider then legacy `STT_API_URL`; 501 when neither configured | Partial — **Unverified** with a real provider (501 path + GET status shape verified). Web UI calls it only when the Wispr engine is selected; see `docs/WISPR_API.md` |
| Wispr Flow speech-to-text (optional) | Optional WISPR_API_KEY provider: browser records, converts to 16 kHz WAV, server calls Wispr, else falls back | Partial — **Unverified** (no real key/microphone test); see docs/WISPR_API.md |
| Conversation mode (hands-free multi-turn) | Mic tap once; app asks and auto-listens for haan/galat, customer choice, sau/saath, new-khata, limit/mismatch answers; chat transcript + tap buttons + Cancel | Working — verified with fake SpeechRecognition/TTS in Playwright (real mic unverified); see docs/DIALOG.md |
| Chalte rahein (hands-free) setting | After a finished entry, reopen mic for next command (default OFF, localStorage) | Working — toggle persists; verified in Settings UI tests |
| Speech engine setting | Settings screen: Speech engine Auto / Browser / Wispr (localStorage) + Wispr Flow connected / key not set badge | Partial — **Unverified** with a real key; selection and badge state only || Login / authentication | â€” | Not included â€” there is no login screen, no users table, no session, no auth secret |
| Health endpoint (`/api/health`) | â€” | Not included â€” use `GET /api/summary` as a liveness check (verified: it returns JSON) |
| CORS for other origins | â€” | Not included â€” no CORS headers are set anywhere in this repo |
| Mobile (Expo) app | â€” | Not included in this repo â€” `package.json` declares an `apps/*` workspace, but there is no `apps/` folder here. [docs/PARITY.md](./docs/PARITY.md) describes the intended mobile app; treat it as a plan, not shipped code |
| Diary photo OCR | â€” | Not included â€” listed as roadmap in the app's About screen |

Cash/UPI note: the Summary screen splits jama into cash and UPI. Seeded history contains both, but the web UI and `POST /api/entries` never set `payment_mode`, so **new entries always count as neither cash nor UPI** â€” only the jama total moves. This is a bug found while writing this README (see [Known Limitations](#12-known-limitations-and-roadmap)).

## Conversation mode (hands-free multi-turn)

Tap the mic once, then keep talking — the app asks each follow-up and listens for your answer on its own. Follow-up answers are understood by the dialog engine (`packages/core/src/dialog.ts`), never re-sent as new commands. Every question also shows big tap buttons, and **Cancel / रद्द करें** (or saying "cancel / band karo / ruko") stops safely without saving.

Exact phrases that work:

| App asks | You can say |
|---|---|
| Read-back "…udhaar likhun? Haan ya galat bolein." | "haan", "ji haan", "theek hai", "likh do", "हाँ" / "nahi", "galat", "नहीं" |
| "Kaun sa Suresh: gali 3 ya doodhwala?" | "doodhwala", "doodh wala", "दूध वाला", "gali teen", "pehla", "dusra", "Suresh Kumar" |
| "Sau ya saath?" | "sau", "saath", "सौ", "साठ", "100", "60" |
| "{name} naya hai. Naya khata kholun?" | "haan" (creates, entry continues) / "nahi" (asks correct name) |
| "Kitne rupaye?" / "Kiska khata?" | "do sau", "dedh sau", "500" / any customer name |
| Limit warning "Phir bhi likhun?" | "haan" / "nahi" |
| Baki mismatch "Phir bhi likhun?" | "haan" / "nahi" |

If you stay silent, the question repeats once in short form ("Haan ya na bolein?"); a second silence (or two unclear answers) shows tap buttons and stops listening. A session auto-cancels after 2 minutes. Settings has **Chalte rahein (hands-free)** (default OFF): after a finished entry the mic reopens for the next command.

```mermaid
stateDiagram-v2
    idle --> awaiting_command: mic tap
    awaiting_command --> awaiting_customer_choice: many matches
    awaiting_command --> awaiting_new_customer_confirm: no match
    awaiting_command --> awaiting_missing_name: no name
    awaiting_command --> awaiting_missing_amount: no amount
    awaiting_customer_choice --> awaiting_amount_choice: sau/saath
    awaiting_amount_choice --> awaiting_limit_confirm: over limit
    awaiting_limit_confirm --> awaiting_mismatch_confirm: baki mismatch
    awaiting_mismatch_confirm --> awaiting_entry_confirm
    awaiting_entry_confirm --> saving: haan
    saving --> done: saved reply
    awaiting_entry_confirm --> cancelled: nahi / cancel
```

Troubleshooting (conversation): use headphones to avoid the mic hearing the app's own voice; keep the Chrome tab focused (auto-listen needs the page active); if automatic listening is blocked, tap the big **🎤 बोलिए** button shown for that turn; if the recognizer errors mid-conversation you get a specific message plus tap buttons. Full design: [docs/DIALOG.md](./docs/DIALOG.md).

## 4. How to Use Each Feature

All examples use real utterances from [packages/core/demoScript.json](./packages/core/demoScript.json) and [packages/core/tests/parser.test.ts](./packages/core/tests/parser.test.ts).
The app opens on the **Home** screen. The bottom nav is: ðŸ  Home Â· Customers (à¤—à¥à¤°à¤¾à¤¹à¤•) Â· Due (à¤µà¤¾à¤¦à¤¾) Â· Summary (à¤†à¤œ à¤•à¤¾ à¤¹à¤¿à¤¸à¤¾à¤¬) Â· Stock (à¤¸à¥à¤Ÿà¥‰à¤•) Â· âš™ï¸ Settings Â· â„¹ï¸ About.

> ðŸ“· **Screenshot placeholder â€” Home screen:** No screenshot files exist in this repo, so none are shown. Imagine: today's udhaar / jama / total-due cards, one large red mic button, and three quick-say chips.

### 4.1 Voice udhaar entry

- **What it is for:** Recording credit given to a customer, hands-free, at the counter.
- **What to do:** On **Home**, tap the big red mic button, allow microphone access, and speak. Watch the live transcript. Then confirm on the card (tap **âœ… Haan, likho**, or tap **ðŸŽ¤ Bolkar Haan/Galat** and say "haan", or tap **âŒ Galat** to cancel).
- **Say:** `Suresh Kumar ko ek packet namak aur do packet doodh udhaar diya, sau rupaye`
- **App shows and says:** A confirmation card â€” "Suresh Kumar (gali 3) â€” Udhaar: sau (â‚¹100)", items "1 packet namak, 2 packet doodh" â€” and speaks: "Suresh Kumar (gali 3) ke khate mein sau (â‚¹100) udhaar likhun? Haan ya galat bolein." Because this also matches the sau/saath ambiguity (see [4.7](#47-sau--saath-ambiguity)), amount buttons may appear first.
- **After saving:** It speaks "Suresh Kumar (gali 3) ke khate mein â‚¹100 jud gaye. Total baki â‚¹â€¦ hai." and shows a black **Undo (5s)** bar for five seconds.

Small entries (under â‚¹500, confidence â‰¥ 0.8) auto-save about a second after the read-back, except in Demo mode and except for `jama`.

### 4.2 Jama (payment received)

- **What it is for:** Recording money a customer paid back.
- **What to do:** On **Home**, tap the mic (or the **"Mukesh 500 jama"** chip, which fills the same pipeline) and speak.
- **Say:** `Mukesh bhai 500 jama, baki 120`
- **App shows and says:** The parser records amount â‚¹500 as `jama` and your spoken remaining balance as `stated_balance` â‚¹120. If â‚¹120 does not match the ledger balance, a yellow flag appears: "âš ï¸ Baki mismatch: aapne kaha â‚¹120, khata me â‚¹â€¦ hai". Jama never auto-saves. Tap **âœ… Haan, likho** to save. The app then speaks the saved reply with the new total.
- **Also try:** `Priya ne 300 jama kiya`

### 4.3 Balance query

- **What it is for:** Answering "how much does this customer still owe?" without opening registers.
- **What to do:** On **Home**, tap the mic and ask. Nothing is written.
- **Say:** `Mukesh ka total kitna baki hai?`
- **App shows and says:** "Mukesh Verma ka total â‚¹â€¦ baki hai." It also opens Mukesh's ledger screen with the balance, credit-limit bar, and entries.

### 4.4 Daily summary

- **What it is for:** Closing the day: how much udhaar went out and how much jama came in.
- **What to do:** Either tap the mic on **Home** and ask, tap the **"Aaj ka kul udhaar kitna?"** chip, or open **à¤†à¤œ à¤•à¤¾ à¤¹à¤¿à¤¸à¤¾à¤¬ (Summary)** in the bottom nav.
- **Say:** `Aaj ka kul udhaar kitna hua?`
- **App shows and says:** "Aaj ka kul udhaar â‚¹â€¦ hua. Jama â‚¹â€¦." The Summary screen also shows cash jama, UPI jama, total jama, entry count, and any pending owner approvals. Note the cash/UPI split limitation in the [Features](#3-features) section.

### 4.5 Undo â€” "Pichli entry hatao"

- **What it is for:** Fixing the last entry when you made a mistake.
- **What to do:** Either say the undo phrase to the mic on **Home**, tap the **Undo** button on the black bar within 5 seconds of a save, or tap **Undo** next to any saved entry in a customer's ledger.
- **Say:** `Pichli entry hata do`
- **App shows and says:** "Pichli entry hata di" and the status line shows the reversal id and the restored balance, e.g. "Pichli entry hata di (reversal #â€¦). Balance â‚¹â€¦".
- **How it works:** The original entry is marked `reversed` and a reversal entry is appended. Nothing is deleted, so the history stays auditable. Undoing twice is rejected by the API ("already reversed").

### 4.6 Duplicate-name disambiguation

- **What it is for:** Shops often have two customers with the same first name. The app must not guess.
- **What to do:** Say an entry with only the shared first name. When the candidate card appears, tap the right person.
- **Say:** `Suresh ko paanch sau udhaar`
- **App shows and says:** "Kaun sa Suresh: gali 3 ya doodhwala?" with two buttons: "Suresh Kumar (gali 3) â€” à¤¬à¤¾à¤•à¥€ â‚¹â€¦" and "Suresh Doodhwala â€” à¤¬à¤¾à¤•à¥€ â‚¹â€¦". After you tap one, it continues to the confirmation card.
- Matching uses exact names and aliases first, then Levenshtein distance â‰¤ 2 and a small soundex-like check, so a slightly misheard name ("Muksh") still finds Mukesh. A name that matches nobody offers a new khata instead (see [4.17](#417-customers-ledger-and-adding-a-new-customer)).

### 4.7 Sau / saath ambiguity

- **What it is for:** "Sau" (â‚¹100) and "saath" (â‚¹60) sound alike. So do "pachaas" (â‚¹50) and "pachpan" (â‚¹55). A wrong guess here means wrong money.
- **What to do:** When the confirmation card shows two amount buttons, tap the correct amount. Then confirm as usual.
- **Say:** `Suresh Kumar ko ek packet namak aur do packet doodh udhaar diya, sau rupaye`
- **App shows and says:** "Sau ya saath?" and buttons **â‚¹100** and **â‚¹60**. Your tap replaces the amount and clears the ambiguity, then the normal read-back plays.
- The parser applies the same swap check to `pachaas/pachpan` (â‚¹50/â‚¹55).

### 4.8 Noise retry, then keypad fallback

- **What it is for:** Busy shops are loud. The app should ask again â€” and then give up on voice gracefully, not lose the entry.
- **What to do:** If asked to repeat, speak again more clearly. After the **second** failure, the manual panel opens by itself: type the sentence, use the â‚¹ amount buttons (â‚¹10â€“â‚¹5000), or pick the customer from the dropdown, then tap **bhejo â†’**.
- **Say (example of noise):** `umm hmm` (confidence 0.3 in the demo script â€” the parser also treats any transcript under 2 words, or confidence below 0.6, as noise)
- **App shows and says:** "à¤†à¤µà¤¾à¤œà¤¼ à¤¸à¤¾à¤«à¤¼ à¤¨à¤¹à¥€à¤‚ à¤†à¤ˆ, à¤«à¤¿à¤° à¤¸à¥‡ à¤¬à¥‹à¤²à¤¿à¤" ("The voice was not clear, please say it again"). After two failures the status adds: "â€” à¤…à¤¬ keypad / à¤—à¥à¤°à¤¾à¤¹à¤• à¤šà¥à¤¨à¥‡à¤‚ (After 2 tries, use keypad)".
- The retry threshold (default 0.6) can be changed in **âš™ï¸ Settings** between 0.3 and 0.9.

### 4.9 Credit-limit warning

- **What it is for:** Stopping quiet over-lending to one customer.
- **What to do:** Nothing special. Give udhaar as usual. Each customer's limit is shown on the Customers and Ledger screens (seeded limits range from â‚¹1,000 to â‚¹5,000).
- **Say:** Any udhaar that pushes the customer over their limit, e.g. a large udhaar for a customer already near their limit.
- **App shows and says (intended):** "Limit paar ho jayega. Phir bhi likhun?" ("The limit will be crossed. Write it anyway?"), with status text from the shared template, e.g. "Suresh Kumar (gali 3) ka limit â‚¹2000 hai, ab â‚¹â€¦ ho jayega. Phir bhi likhun?"
- **Partial, honestly â€” known bug:** In the current web code the warning branch runs, but the confirmation read-back is set and spoken immediately afterwards. That overwrites the warning in the status line and cancels the warning speech (`speak()` calls `speechSynthesis.cancel()` first). So the warning flashes past and is easy to miss. It is a warning only â€” it never blocks saving, and the API response also returns `limit_exceeded: true`.

### 4.10 Promise-to-pay date

- **What it is for:** Remembering when a customer promised to pay, so the owner can follow up.
- **What to do:** Add the promise phrase to any udhaar sentence. Later, open **à¤µà¤¾à¤¦à¤¾ (Due)** in the bottom nav to see everyone with a promise on record, and the Customers screen shows the promise next to the balance.
- **Say:** `Suresh ko 500 udhaar, Shanivar tak dega`
- **App shows and says:** The confirmation card shows "Vaada: Saturday (Shanivar)". On save, the promise label is stored on the customer record.
- **Partial, honestly:** Recognised phrases are Shanivar (Saturday), Shukravar (Friday), Somvar (Monday), kal (tomorrow), agle hafte (next week), and month-end. The label is stored as text â€” it is not converted to a calendar date, and there are no reminders or notifications.

### 4.11 WhatsApp reminder link

- **What it is for:** Politely reminding a customer, with a ready-to-pay UPI line.
- **What to do:** Open **Customers**, tap a customer to open their ledger, then tap **ðŸ“² WhatsApp Reminder (UPI à¤¸à¤¹à¤¿à¤¤)**.
- **Say:** Nothing â€” this one is a tap, not a voice feature.
- **App shows and says:** Nothing in the app. It opens WhatsApp (via a `wa.me` link) with a pre-filled message: "Namaste â€¦ ji, aapka â‚¹â€¦ baki hai. Kripya jama karein. UPI: upi://pay?pa=â€¦&pn=Kirana&am=â€¦&cu=INR â€” Aawaz Khata".
- **Never auto-sent:** The app only opens the link. The owner reviews the message and taps send inside WhatsApp. The UPI id comes from `NEXT_PUBLIC_SHOP_UPI` (default `kirana@paytm`). The link uses the last 10 digits of the customer's phone with a hard-coded `91` country prefix.

### 4.12 Owner / helper roles and approval

- **What it is for:** A helper (staff member) should not quietly write very large udhaar. Big helper entries wait for the owner.
- **What to do:** Tap the **ðŸ‘‘ Owner / ðŸ§‘ Helper** button in the header to switch role. As Helper, save an entry above â‚¹2,000. Then switch back to Owner, open **à¤†à¤œ à¤•à¤¾ à¤¹à¤¿à¤¸à¤¾à¤¬ (Summary)**, find it under **Pending Owner Approval**, and tap **Approve**.
- **Say:** Any udhaar or jama above â‚¹2,000 while in Helper mode.
- **App shows and says:** "â‚¹â€¦ owner approval ke liye bheja (Helper limit â‚¹2,000)" ("sent for owner approval"). The entry is saved with status `pending_approval`, so it does **not** count in balances until approved. Owner entries of any size save immediately.
- **Honest limit:** The role is a UI toggle in one browser. There is no login, so anyone holding the phone can switch to Owner. This is a workflow guard, not security.

### 4.13 Stock in and low-stock alert

- **What it is for:** Keeping a rough stock count alongside the khata, and knowing when to reorder.
- **What to do:** Say the stock sentence to the mic on **Home**. Open **à¤¸à¥à¤Ÿà¥‰à¤• (Stock)** in the bottom nav to see all items. Watch the red banner on Home.
- **Say:** `10 packet namak stock aaya`
- **App shows and says:** "Stock jod diya" ("Stock added") and opens the Stock screen. Items at or below their reorder level are highlighted red with "âš ï¸ Low stock!", and Home shows "âš ï¸ Low stock: â€¦" naming those items. (In the seed data, `chai` starts at 3 packets against a reorder level of 5, so the alert is visible on first run.)
- **Honest limit:** Giving udhaar does **not** reduce stock. Stock only changes through stock-in. The parser also only recognises the 12 items listed in [Features](#3-features).

### 4.14 Offline queue

- **What it is for:** Kirana connectivity is patchy. An entry made offline must not be lost.
- **What to do:** Nothing special. Save entries as usual. If the browser is offline (or the save request fails), the entry is queued instead. Reconnect, and the queue syncs by itself.
- **Say:** Any normal entry while offline.
- **App shows and says:** "Offline â€” sync pending ðŸ“¥". While anything is queued, Home shows a yellow banner: "ðŸ“¥ Sync pending: N entry â€” net aane par sync hogi". On the browser `online` event, queued entries are POSTed to `/api/entries` in order and removed from the queue.
- **Honest limits:** The queue lives in the browser's IndexedDB (`aawaz-khata` database). It survives a page refresh in the same browser, but not clearing site data. Also, speech recognition itself usually needs a connection (see [Requirements](#7-requirements)) â€” offline, the manual text box is the reliable path.

### 4.15 Language toggle

- **What it is for:** Switching the interface between Hindi (default) and English labels.
- **What to do:** Tap the **English / à¤¹à¤¿à¤‚à¤¦à¥€** button in the header, or the language button on the **âš™ï¸ Settings** screen.
- **Say:** Nothing â€” this is a tap.
- **App shows and says:** Button and nav labels switch (e.g. "Tap & speak â€” to record udhaar", "Customers", "Daily Summary").
- **Partial, honestly:** Spoken read-backs, replies, quick-say chips, and many messages stay Hindi/Hinglish in both modes, and the speech recogniser always listens with `hi-IN`. It is a label toggle, not a full English mode.

### 4.16 Demo mode

- **What it is for:** Showing the whole product with no mic, no noise, and no setup â€” built for hackathon judges.
- **What to do:** Tap **â–¶ Demo** in the header. Each tap runs the next of 8 scripted steps (the button shows e.g. `â–¶ Demo (3/8)`). The steps replay through the same parser and screens as real speech.
- **The 8 steps** (from [packages/core/demoScript.json](./packages/core/demoScript.json)):
  1. `Suresh Kumar ko ek packet namak aur do packet doodh udhaar diya, sau rupaye` (confidence 0.92) â†’ confirmation card.
  2. `haan` â†’ saves the entry.
  3. `Suresh ko paanch sau udhaar` â†’ "Kaun sa Suresh?" disambiguation. Tap a candidate, then confirm.
  4. `umm hmm` (confidence 0.3) â†’ noise retry message.
  5. `umm hmm` again â†’ second failure; keypad fallback appears.
  6. `Pichli entry hata do` â†’ undo (reversal).
  7. `Mukesh ka total kitna baki hai?` â†’ spoken balance + ledger.
  8. `Aaj ka kul udhaar kitna hua?` â†’ daily summary.
- **App shows and says:** The same screens and spoken replies as the real voice flow. Auto-save is disabled in Demo mode, so step 2 (`haan`) is what saves step 1.
- See also the timed presenter script in [docs/DEMO_SCRIPT.md](./docs/DEMO_SCRIPT.md). Note: that doc's first line is a shorter variant ("Suresh ko â€¦"); the app actually replays the `demoScript.json` lines above.

### 4.17 Customers, ledger, and adding a new customer

- **What it is for:** Browsing the khata book: who owes what, since when, and entry by entry.
- **What to do:** Open **à¤—à¥à¤°à¤¾à¤¹à¤• (Customers)**, search by name, tap a customer. The ledger shows balance, credit limit with a usage bar, the WhatsApp reminder button, and every entry with its own **Undo** for saved entries.
- **Adding someone new:** If you speak an unknown name, the app says a new khata can be opened and shows the manual panel. Fill **"Naya khata: naam"** and **Phone**, tap **Kholo**. The same form is always available in the manual panel on Home.
- **App shows and says:** For an unknown spoken name: `Naya khata kholun? "â€¦" â€” neeche naam likhkar banayein` ("Shall I open a new khata? Write the name below to create it").

> ðŸ“· **Screenshot placeholder â€” Confirmation card and Ledger:** No screenshot files exist in this repo. The confirmation card shows customer, type, amount in words and rupees, items, promise date, and three buttons: âœ… Haan, likho Â· ðŸŽ¤ Bolkar Haan/Galat Â· âŒ Galat.

## 5. How It Handles Problems

| Situation | What the app does |
|---|---|
| Noise, mumbling, or a very short transcript (< 2 words, or confidence < 0.6) | Treats it as noise (`isNoisy`). Speaks "à¤†à¤µà¤¾à¤œà¤¼ à¤¸à¤¾à¤«à¤¼ à¤¨à¤¹à¥€à¤‚ à¤†à¤ˆ, à¤«à¤¿à¤° à¤¸à¥‡ à¤¬à¥‹à¤²à¤¿à¤" and asks you to repeat. After 2 failed attempts, the keypad + customer picker open automatically |
| Accents and slight mishearings of names | Customer resolution tries exact name/alias, then prefix match, then Levenshtein distance â‰¤ 2, then a soundex-like comparison. "Muksh" still finds Mukesh (covered by tests) |
| Mixed Hindiâ€“English (Hinglish) | The rule parser is regex-based over Roman Hindi, Devanagari, and digits, so "à¤¸à¥à¤°à¥‡à¤¶ ko 500 udhaar diya" and "à¤°à¤®à¥‡à¤¶ à¤•à¥‹ à¤¡à¥‡à¤¢à¤¼ à¤¸à¥Œ à¤‰à¤§à¤¾à¤°" both parse (covered by tests) |
| Misheard numbers (sau/saath, pachaas/pachpan) | The parser returns both readings in `ambiguous_amounts`; the confirm card shows both as buttons and waits for a tap instead of guessing |
| Missing name or amount | The extraction lists it in `missing[]`; the app asks for just that piece ("Kiska naam?" / "Kitne rupaye?") and opens the manual panel |
| Spoken balance disagrees with the ledger | Yellow mismatch flag on the confirmation card showing both numbers, before anything is saved |
| Amount would cross the credit limit | The limit-warning branch runs, but the read-back immediately overwrites its status text and cancels its speech, so the warning flashes past; the save is still allowed (see [4.9](#49-credit-limit-warning)) |
| Offline while saving | The entry goes to the IndexedDB offline queue, the "Sync pending" banner appears, and it syncs on reconnect |
| Microphone permission denied | The recogniser's `not-allowed` error is handled: status shows "Mic ki anumati nahi mili. Mic allow karein, ya neeche likhkar entry karein." and the manual panel opens |
| Browser has no Web Speech API | A message says voice typing is not available in this browser and shows the text box / Demo button. (The web UI calls `/api/transcribe` only when the Wispr speech engine is selected — see [Features](#3-features)) |
| API or network failure while extracting/saving | Extraction failure shows "à¤•à¥à¤› à¤—à¤¡à¤¼à¤¬à¤¡à¤¼ à¤¹à¥à¤ˆ, à¤«à¤¿à¤° à¤¸à¥‡ à¤¬à¥‹à¤²à¤¿à¤". A failed save falls back to the offline queue |
| Optional LLM fails or returns bad JSON | The Claude output is Zod-validated; any network error, non-200 response, unparseable text, or schema mismatch silently falls back to the deterministic rule parser |
| Speech-to-text service not configured | `POST /api/transcribe` returns `501` with `{"error": "STT not configured â€” use text box", "fallback": "manual"}` (verified against the running server) |
| Wispr failure/timeout | Falls through to legacy STT proxy when set (with safe wispr_error code), else the 501 manual-box response; UI shows Hindi fallback message and switches to browser speech for the session |
## 6. Tech Stack and Architecture

```mermaid
flowchart LR
    subgraph Browser["Browser (PWA shell)"]
        UI["app/page.tsx<br/>single-page UI, 7 screens"]
        SR["Web Speech API<br/>SpeechRecognition hi-IN<br/>+ speechSynthesis read-back"]
        IDB["IndexedDB offline queue<br/>lib/offline.ts"]
        SW["Service worker<br/>public/sw.js"]
        UI <--> SR
        UI <--> IDB
    end
    subgraph Next["Next.js server (app/api)"]
        EX["POST /api/extract"]
        EN["/api/entries GETÂ·POSTÂ·PATCH"]
        CU["/api/customers GETÂ·POST"]
        ST["/api/stock GETÂ·POST"]
        SU["GET /api/summary"]
        TR["GET status + POST /api/transcribe"]
    end
    subgraph Core["packages/core (shared, framework-free)"]
        PA["parser.ts â€” rule extraction"]
        NU["numbers.ts â€” Hindi number words"]
        CR["customers.ts â€” name resolution"]
        SM["stateMachine.ts â€” voice states, auto-save, approval, limit rules"]
        SC["schema.ts â€” Zod schemas"]
        SE["seed.ts â€” demo customers, stock, 90 history entries"]
        RP["replies.ts + strings.ts â€” spoken/UI copy"]
    end
    subgraph Data["Data (this repo)"]
        DB[("SQLite file<br/>data/aawaz.db<br/>better-sqlite3, WAL")]
    end
    EXT1["Anthropic Claude API<br/>(optional, only if key set)"]
    EXT2["Wispr Flow API + Whisper-compatible STT URL<br/>(optional, only if set)"]

    UI -->|"fetch JSON"| EX & EN & CU & ST & SU
    IDB -->|"sync on 'online'"| EN
    EX --> PA
    EX -.->|"ANTHROPIC_API_KEY set"| EXT1
    TR -.->|"WISPR_API_KEY set: Wispr ladder, else STT_API_URL set: legacy proxy, else 501"| EXT2
    EN & CU & ST & SU --> DB
    PA --> NU & CR & SC
    UI --> RP
```

The web app's [`lib/`](./lib/) folder mostly re-exports [`packages/core/src/`](./packages/core/src/) so the same parser, resolver, rules, and copy can be shared with a future mobile client. `lib/db.ts`, `lib/llm.ts`, and `lib/offline.ts` are web/server-specific.

### Main libraries (exact versions from `package.json`)

Root [`package.json`](./package.json) â€” dependencies:

| Library | Version (as written) | Used for |
|---|---|---|
| next | `^16.4.6` | App framework, routing, API routes |
| react | `^18.3.1` | UI |
| react-dom | `^18.3.1` | UI rendering |
| better-sqlite3 | `^11.3.0` | Local SQLite database (native module) |
| zod | `^4.6.7` | Request/extraction validation |

Root [`package.json`](./package.json) â€” devDependencies:

| Library | Version (as written) | Used for |
|---|---|---|
| typescript | `^5.5.4` | Type checking |
| vitest | `^5.1.2` | Unit tests |
| tailwindcss | `^3.4.10` | Styling |
| postcss | `^8.4.40` | CSS pipeline |
| autoprefixer | `^10.4.20` | CSS vendor prefixes |
| @types/node | `^22.0.0` | Node type definitions |
| @types/react | `^18.3.3` | React type definitions |
| @types/react-dom | `^18.3.0` | React DOM type definitions |
| @types/better-sqlite3 | `^7.6.11` | SQLite type definitions |

[`packages/core/package.json`](./packages/core/package.json): `@aawaz/core` `1.0.0`, depends only on `zod ^4.6.7`.

Not used, despite what one might expect: there is **no** Anthropic SDK and **no** Whisper/OpenAI SDK â€” both are plain `fetch` calls. There is no auth library, no ORM, and no state-management library.

### Folder map (real repo)

```text
.
â”œâ”€â”€ app/
â”‚   â”œâ”€â”€ page.tsx            # The whole web UI (all 7 screens, voice flow)
â”‚   â”œâ”€â”€ layout.tsx          # Root layout, PWA manifest link, service-worker registration
â”‚   â”œâ”€â”€ globals.css         # Tailwind + large tap targets + mic pulse animation
â”‚   â””â”€â”€ api/
â”‚       â”œâ”€â”€ customers/route.ts   # GET list with balances, POST create
â”‚       â”œâ”€â”€ entries/route.ts     # GET list, POST create, PATCH approve/undo
â”‚       â”œâ”€â”€ extract/route.ts     # POST transcript -> extracted JSON
â”‚       â”œâ”€â”€ stock/route.ts       # GET list, POST stock-in
â”‚       â”œâ”€â”€ summary/route.ts     # GET today's totals, pending approvals, due list
â”‚       â””â”€â”€ transcribe/route.ts  # POST audio -> optional STT proxy (501 if unconfigured)
â”œâ”€â”€ lib/
â”‚   â”œâ”€â”€ db.ts               # SQLite setup, schema, auto-seed, balance/entry queries
â”‚   â”œâ”€â”€ llm.ts              # Optional Claude extraction with rule-parser fallback
â”‚   â”œâ”€â”€ offline.ts          # IndexedDB offline queue
â”‚   â”œâ”€â”€ parser.ts           # Re-exports packages/core parser
â”‚   â”œâ”€â”€ customers.ts        # Re-exports packages/core customer resolution
â”‚   â”œâ”€â”€ numbers.ts          # Re-exports packages/core number words
â”‚   â”œâ”€â”€ schema.ts           # Re-exports packages/core Zod schemas
â”‚   â””â”€â”€ stateMachine.ts     # Re-exports packages/core voice state machine + rules
â”œâ”€â”€ packages/
â”‚   â””â”€â”€ core/
â”‚       â”œâ”€â”€ demoScript.json # The 8-step demo script replayed by the Demo button
â”‚       â”œâ”€â”€ package.json    # @aawaz/core
â”‚       â”œâ”€â”€ src/            # parser, numbers, customers, stateMachine, schema, seed, replies, strings
â”‚       â””â”€â”€ tests/
â”‚           â””â”€â”€ parser.test.ts  # The only test file (40 tests)
â”œâ”€â”€ docs/
â”‚   â”œâ”€â”€ DEMO_SCRIPT.md      # Timed 3-minute presenter script
â”‚   â”œâ”€â”€ PAIN_POINT.md       # Problem framing
â”‚   â”œâ”€â”€ IMPACT.md           # Impact notes
â”‚   â”œâ”€â”€ PARITY.md           # Intended web/mobile parity (mobile app not in this repo)
â”‚   â””â”€â”€ WISPR_FLOW_NOTE.md  # Unfilled template â€” placeholders, not content
â”œâ”€â”€ public/
â”‚   â”œâ”€â”€ manifest.json       # PWA manifest
â”‚   â”œâ”€â”€ icon.svg            # App icon
â”‚   â””â”€â”€ sw.js               # Service worker (cache-first fallback for GET)
â”œâ”€â”€ data/                   # Local SQLite DB is created here at runtime (git-ignored)
â”œâ”€â”€ .env.example            # All environment variables (see Installation)
â”œâ”€â”€ next.config.js
â”œâ”€â”€ package.json
â”œâ”€â”€ tailwind.config.ts
â”œâ”€â”€ tsconfig.json
â””â”€â”€ vitest.config.ts        # Tests: packages/core/tests/**/*.test.ts only
```

Notes: `package.json` declares workspaces `packages/*` and `apps/*`, but there is no `apps/` folder in this repo. The root `tests/` folder is empty; the real tests live in `packages/core/tests/`.

## 7. Requirements

| Requirement | Detail |
|---|---|
| Node.js | **No `engines` field in `package.json` and no `.nvmrc` exist in this repo.** This README was verified with **Node v22.14.0** and **npm 10.9.2** (`package-lock.json` is lockfileVersion 3). Use Node 22 LTS to match what was tested |
| Package manager | npm (a `package-lock.json` is committed; no yarn/pnpm lockfile exists) |
| Browser for voice | The UI uses `window.SpeechRecognition || window.webkitSpeechRecognition`. In practice: **Chrome and Edge** (desktop and Android Chrome) support it and are the browsers to use. **Firefox does not support `SpeechRecognition`.** Safari support is limited/version-dependent and is not relied on here. On any unsupported browser the app shows the manual text box instead. Browser voice support was **not** re-tested per browser for this README; the unit tests run in Node |
| Speech language | The recogniser is fixed to `hi-IN`; read-back uses `speechSynthesis` with `hi-IN` |
| Microphone | A working mic, and mic permission for the site. Browsers only allow mic/speech APIs in secure contexts: `https://` or `http://localhost`. Opening the app via a plain-HTTP LAN IP will generally block the microphone |
| Internet | Needed for speech recognition in most browsers (Chrome sends audio to a server-side service), for the optional Claude/STT calls, and for API sync. Manual text entry and the offline *queue* work without it, but queued entries only sync when the connection returns |
| API keys | **None are required.** With no keys set, the deterministic rule parser handles all extraction and the browser's Web Speech API handles speech. See the variable table in [Installation](#8-installation) |
| Database | None to install locally: SQLite is embedded via `better-sqlite3`, and the DB file is created and seeded automatically on first server use |

What works with **no** keys at all: voice entry (in Chrome/Edge), jama, balance, summary, undo, disambiguation, stock, offline queue, WhatsApp links, Demo mode â€” the full demo. Keys only add: optional Claude-based extraction (`ANTHROPIC_API_KEY`) and an optional external speech-to-text endpoint (`STT_API_URL`/`STT_API_KEY`, route is called by the web UI only when the Wispr speech engine is selected).

## 8. Installation

Commands below were run successfully in this repo on Windows 11 / PowerShell with Node v22.14.0, except the `git clone` line, which uses a placeholder URL because this checkout has no git remote configured.

### Step 1 â€” Clone and install

```powershell
git clone <repository-url>
cd Web
npm install
```

`npm install` installs the root app and the `@aawaz/core` workspace package.

### Step 2 â€” Configure environment variables

```powershell
Copy-Item .env.example .env.local
```

Then edit `.env.local`. Every variable from [.env.example](./.env.example), explained:

| Variable | Purpose | Required? | Example placeholder |
|---|---|---|---|
| `ANTHROPIC_API_KEY` | Enables optional Claude-based transcript extraction in `POST /api/extract`. Without it, the rule parser is used (full functionality) | Optional | `ANTHROPIC_API_KEY=` (leave empty, or your own key â€” never commit a real key) |
| `STT_API_URL` | Whisper-compatible speech-to-text endpoint proxied by `POST /api/transcribe`. Without it, that route returns 501 | Optional | `STT_API_URL=` (leave empty) |
| `STT_API_KEY` | Bearer token sent to `STT_API_URL` if set | Optional | `STT_API_KEY=` (leave empty) |
| `WISPR_API_KEY` | Wispr Flow voice API key (server-only, never NEXT_PUBLIC_); empty = Wispr disabled | Optional | `WISPR_API_KEY=` (leave empty) |
| `WISPR_API_URL` | Wispr Flow REST endpoint override | Optional | `WISPR_API_URL=https://platform-api.wisprflow.ai/api/v1/dash/api` |
| `WISPR_LANGUAGES` | Wispr language hints (ISO 639-1, comma separated) | Optional | `WISPR_LANGUAGES=hi,en` |
| `WISPR_ASSUMED_CONFIDENCE` | Confidence reported for Wispr transcripts (must stay below 0.8 auto-save threshold) | Optional | `WISPR_ASSUMED_CONFIDENCE=0.75` |
| `WISPR_TIMEOUT_MS` | Wispr request timeout in milliseconds | Optional | `WISPR_TIMEOUT_MS=10000` |
| `NEXT_PUBLIC_SHOP_UPI` | The shop's UPI id inserted into the WhatsApp reminder's `upi://pay` line. Has a built-in fallback of `kirana@paytm` | Optional | `NEXT_PUBLIC_SHOP_UPI=kirana@paytm` |
| `NEXT_PUBLIC_SHOP_NAME` | Listed in `.env.example`, but **not read anywhere in the current code** (verified by search). Setting it changes nothing today | Optional (unused) | `NEXT_PUBLIC_SHOP_NAME=Aawaz Khata Kirana` |
| `EXPO_PUBLIC_API_URL` | API base URL for the Expo mobile app. The mobile app is **not in this repo**, and nothing here reads this variable | Optional (unused here) | `EXPO_PUBLIC_API_URL=http://192.168.1.10:3000` |
| `EXPO_PUBLIC_SHOP_UPI` | Shop UPI id for the mobile app. Also unused in this repo | Optional (unused here) | `EXPO_PUBLIC_SHOP_UPI=kirana@paytm` |

Notes:

- Variables starting with `NEXT_PUBLIC_` are visible to the browser. Never put a real secret in them.
- `.env` and `.env.local` are git-ignored in this repo. `ANTHROPIC_API_KEY` and `STT_API_KEY` are server-only and must stay out of git.

### Step 3 â€” Database setup and seeding

There is **no migration command and no seed script** in `package.json`, and none is needed locally.
On first use, [lib/db.ts](./lib/db.ts):

1. Creates `data/aawaz.db` (SQLite, WAL mode) if missing.
2. Creates the `customers`, `entries`, and `stock` tables if missing.
3. If `customers` is empty, seeds 10 customers, 8 stock items, and 90 days-spread history entries from [packages/core/src/seed.ts](./packages/core/src/seed.ts).

This happens automatically when the server first handles a request. Just start the app (Step 4).

To re-seed from scratch: stop the server, delete `data/aawaz.db` (plus `aawaz.db-shm`/`aawaz.db-wal` if present), and start again. **Unverified** â€” this was not run while writing this README, because it would erase the existing local data. It will delete all local entries, so only do it on a throwaway checkout.

### Step 4 â€” Run the dev server

```powershell
npm run dev
```

Open **http://localhost:3000** in Chrome or Edge.

To open the app on a phone on the same Wi-Fi, run `npm run dev:lan`, find this computer's IPv4 address with `ipconfig`, then visit `http://<IPv4-address>:3000` on the phone. Allow Node.js through Windows Firewall on **Private networks** if prompted. On a plain-HTTP LAN address, browsers may block microphone access; tap the mic button to reveal the text/keypad fallback, or use HTTPS for voice input.

There is **no login**. There are no seeded demo credentials, because there is no authentication at all â€” the app opens straight on the Home screen. The Owner/Helper button in the header is a role toggle, not a login.

For a production-style local run, these commands were verified:

```powershell
npm run build
npx next start -p 3100
```

Then open **http://localhost:3100**.

### Step 5 â€” Run Demo mode

1. Open the app (dev server above).
2. Tap **â–¶ Demo** in the header.
3. Keep tapping it to walk through all 8 steps listed in [4.16](#416-demo-mode). No microphone is needed.

### Verify it works

- [ ] http://localhost:3000 loads and shows today's udhaar / jama / total-due cards and a big red mic button.
- [ ] **Customers** shows 10 seeded customers (two of them named Suresh) with balances and credit limits.
- [ ] **Stock** shows 8 items, with `chai` flagged low stock.
- [ ] Tapping **â–¶ Demo** 8 times replays the full script: entry â†’ confirm (`haan`) â†’ two-Suresh question â†’ two noise retries with keypad fallback â†’ undo â†’ Mukesh balance â†’ daily summary.
- [ ] `GET http://localhost:3000/api/customers` returns JSON with the 10 customers and balances.
- [ ] `GET http://localhost:3000/api/summary` returns JSON with `today`, `total_due`, `pending`, and `due`.
- [ ] Saying (or typing in the manual box) `Mukesh bhai 500 jama, baki 120` produces a jama confirmation card with a mismatch flag.

## 9. Testing

Run the suite:

```powershell
npm test
```

Expected result (verified for this README): **1 test file, 40 tests, all passing** â€” `packages/core/tests/parser.test.ts`. (`npm run test:watch` also exists in `package.json` for watch mode; it was not run for this README.)

What the tests cover (all in the shared core, run in Node â€” no browser, no database, no server):

- **Number words:** `dedh sau` = 150, `dhai sau` = 250, `paanch sau` = 500, `do hazaar` = 2000, digits, Devanagari (à¤¡à¥‡à¤¢à¤¼ à¤¸à¥Œ), and the sau/saath ambiguity flag.
- **Required utterances:** the full Suresh namak+doodh entry, Mukesh jama with stated balance, balance query, daily summary, undo, promise date ("Shanivar"), stock-in, missing-amount flagging, yes/no words, and mixed Devanagari/Roman input.
- **Customer resolution:** two-Suresh disambiguation returns `many`, exact alias returns `one`, a Levenshtein-2 typo ("Muksh") still matches, an unknown name returns `none`.
- **Rules and state machine:** auto-save (< â‚¹500 and confidence â‰¥ 0.8), helper approval (> â‚¹2,000), credit-limit check, and valid/invalid voice-state transitions.
- **Shared copy and fixtures:** exact read-back/reply strings, the 90-entry seed fixture, and a full demo-script replay â€” every demo utterance is parsed, the first entry's items/amount/ambiguit
y/ambiguity are checked, a simulated save followed by undo restores the seeded balance.
- **Verified for this README:** `npm test` â†’ 1 file, 40 tests, all passing.

What is **not** tested: the API routes (`app/api/*`), the SQLite layer (`lib/db.ts`), the web UI (`app/page.tsx`), the offline queue, and any real browser speech recognition. There are no end-to-end tests in this repo. The Claude extraction path is also untested (no key was used).

## 10. Using the API

The app exposes JSON API routes under `app/api/`. These are the only routes that exist (verified in the build output and against the running server).

### Authentication

**There is none.** No login, no tokens, no cookies, no CORS headers. Anyone who can reach the server can read and write the ledger. Do not expose this API to the public internet as-is.

There is also **no health endpoint**: `GET /api/health` returns the app's 404 page (verified). Use `GET /api/summary` as a liveness check.

### Endpoints that actually exist

| Method and path | What it does | Body / params |
|---|---|---|
| `GET /api/customers` | Lists all customers with computed `balance` | â€” |
| `POST /api/customers` | Creates a customer | `{ "name": "Ramesh Gupta", "phone": "9876543213", "credit_limit": 1500 }` â€” `name` min 2 chars; others optional; default `credit_limit` 2000 |
| `GET /api/entries` | Latest 100 entries; add `?customer_id=<id>` to filter | query param |
| `POST /api/entries` | Creates an entry. Helper entries above 2000 return `pending_approval` | `{ "customer_id": 3, "type": "udhaar", "amount": 500 }` â€” or use `customer_name` instead of `customer_id` (server resolves it; ambiguous name â†’ `409`, unknown â†’ `404`) |
| `PATCH /api/entries` | `{ "id": 1, "action": "approve" }` approves a pending entry; `{ "id": 1, "action": "undo" }` marks it reversed and appends a reversal entry | JSON body |
| `POST /api/extract` | Turns a transcript into structured JSON (intent, customer, items, amount, promise date, ambiguity) | `{ "transcript": "Mukesh bhai 500 jama, baki 120", "confidence": 0.9 }` |
| `GET /api/stock` | Lists stock items with qty, unit, reorder level | â€” |
| `POST /api/stock` | Adds stock-in quantity (upserts by lowercase name) | `{ "name": "namak", "qty": 10, "unit": "packet" }` |
| `GET /api/summary` | Today's totals, `total_due`, `pending` approvals, `due` promise list | â€” |
| `GET /api/transcribe` | Provider status `{"providers":{"wispr":bool,"stt":bool}}` (booleans only, never secrets); `?warmup=1` fires a server-side Wispr warm-up and returns `{ok:true}` | — |`
| `POST /api/transcribe` | Provider ladder: Wispr (JSON `{"audio":"<base64 16kHz WAV>","language":["hi","en"]}` when `WISPR_API_KEY` set) → legacy `STT_API_URL` proxy (raw audio body as before) → `501 {"error":"STT not configured — use text box","fallback":"manual"}`; errors carry safe `wispr_error` codes; guards: body > 3 MB → `413`, audio > 20 s → `400`, > 20 req/min/IP → `429 {"error":"rate_limited"}`; success `{"transcript","provider":"wispr"/"stt","detected_language"?,"confidence"}` | JSON `{"audio","language"?}` (Wispr path) or raw audio body (legacy STT path) |

Validation is Zod-based. Bad entry bodies return `400` with `schema-invalid, repeat please`; a bad extract body returns `400 invalid body`; ambiguous `customer_name` returns `409 ambiguous_customer` with candidates; an unknown name returns `404 customer_not_found`.

### Example curl calls

Windows note: the multi-line `curl.exe` forms below were verified in PowerShell 5.1. Keep the JSON on one line; if quoting gets in the way, save the JSON to a file and use `--data-binary "@file.json"` instead.

Liveness check (there is no `/api/health` route):

```bash
curl.exe -s http://localhost:3000/api/summary
```

Extract (no auth or login call exists â€” this replaces the usual "login" step):

```bash
curl.exe -s -X POST http://localhost:3000/api/extract -H "content-type: application/json" -d "{\"transcript\":\"Mukesh bhai 500 jama, baki 120\",\"confidence\":0.9}"
```

Verified response:

```json
{"intent":"jama","customer":"Mukesh","items":[],"amount":500,"stated_balance":120,"confidence":0.9,"promise_date":null,"ambiguous_amounts":[],"missing":[]}
```

Create one entry:

```bash
curl.exe -s -X POST http://localhost:3000/api/entries -H "content-type: application/json" -d "{\"customer_name\":\"Mukesh Verma\",\"type\":\"jama\",\"amount\":500,\"transcript\":\"Mukesh bhai 500 jama\",\"confidence\":0.9,\"created_by\":\"owner\"}"
```

A successful create returns the new `id`, `status` (`saved` or `pending_approval`), the new `balance`, `prev_balance`, the customer row, and `limit_exceeded`. This exact create call shape was not run against a fresh database while writing this README; the unknown-customer error path (`404 customer_not_found`) was run and verified.

## 11. Troubleshooting

| Problem | Likely cause | Fix |
|---|---|---|
| Microphone blocked / "Mic ki anumati nahi mili" | Permission denied, or the page is not a secure context | Allow the mic in the browser site settings. Serve over `https://` or use `http://localhost` â€” plain-HTTP LAN addresses generally cannot use the mic. The manual box still works |
| Voice button does nothing / unsupported browser | `SpeechRecognition` is missing (for example Firefox) | Use Chrome or Edge, or use Demo mode / the manual text box. There is no installed speech engine to configure |
| Missing env var warnings | None are required — the app runs with zero keys | Leave `ANTHROPIC_API_KEY`, `STT_API_URL`, `STT_API_KEY`, and `WISPR_API_KEY` empty for the rule parser. Only set `NEXT_PUBLIC_SHOP_UPI` to change the WhatsApp UPI id |
| Wispr key not set | Settings shows `Wispr Flow: key not set`; choosing the Wispr engine falls back to browser speech | Set `WISPR_API_KEY` to enable Wispr, or use Auto/Browser |
| Wispr 401 | Bad/revoked key or API access not approved by Wispr | Check the key in the Developer Platform → API Keys; access may require Wispr approval |
| Wispr 429 / rate_limited | Upstream quota or > 20 req/min/IP guard tripped | Wait and retry; server never logs audio or the key |
| Microphone/format problems | `getUserMedia`/MediaRecorder blocked, non-HTTPS origin, or corrupt WAV header | Allow the mic on HTTPS/`localhost`, use Chrome/Edge, or type in the manual box |
| Database looks empty / not seeded | `data/aawaz.db` was deleted or never created | Start the server and load any page once; `lib/db.ts` creates and seeds automatically. To reset, stop the server and delete `data/aawaz.db*` (this erases local data â€” **Unverified**, not run for this README) |
| CORS error from another app or origin | This repo sets no CORS headers at all | There is no CORS config to tweak. A separate mobile app cannot call this API cross-origin until CORS headers are added in code (**Unverified** â€” no mobile app exists in this repo to test with) |
| Port 3000 already in use | Another dev server is running (Next prints the existing URL and PID) | Stop the other server, or run on another port: `npx next dev -p 3100`. Note `npm run dev -- -p 3100` fails on npm 10 (it misparses the flag); the `--port` form failed the same way in testing â€” use the `npx` form |
| LLM key missing / extraction "falls back" | By design | With no `ANTHROPIC_API_KEY`, `POST /api/extract` uses the deterministic rule parser. Nothing is broken. If you set a bad key, failures also fall back silently |
| Build errors | Native module or config issues | Delete `node_modules` and the lockfile-resolved install (`npm install`) and rebuild. Expect two non-fatal warnings today: Next 16 moved `serverComponentsExternalPackages` out of `experimental` in `next.config.js`, and React 18 is deprecated under Next 16. Both were seen in the verified build; the build still succeeded |

## 12. Known Limitations and Roadmap

Honest list, from reading the code:

- **No auth / login / CORS.** Single-shop, single-device assumption. Not safe to expose publicly as-is.
- **SQLite file storage** â€” great locally, does not persist on Vercel (see [Deployment](#15-deployment-on-vercel)).
- **Cash/UPI jama split does not move for new entries** â€” neither the UI nor `POST /api/entries` sets `payment_mode`; only seeded history has cash/UPI values.
- **Credit-limit warning flashes past** â€” the read-back overwrites its status text and cancels its speech immediately after it is set.
- **Promise dates are labels, not dates** ("Saturday (Shanivar)"), with no calendar math, sorting, or notifications.
- **Stock never decreases** when udhaar items are given; only stock-in changes quantities.
- **Language toggle is labels-only** â€” replies, chips, and read-backs stay Hindi/Hinglish; speech is always `hi-IN`.
- **`/api/transcribe` legacy STT fallback is not the default UI path** — the web UI calls `/api/transcribe` only when the Wispr speech engine is selected; otherwise without Web Speech it goes straight to the manual box.
- **No health endpoint** (`/api/health` is a 404 page). `GET /api/summary` is the liveness check.
- **Tests now cover UI voice flows (Playwright, fake recognizer), API routes, and the database-backed flows via the API** (`npm test`: 96 Vitest; `npm run test:e2e`: 27 passed, 1 mobile-only check skipped). Real-microphone accuracy is NOT covered — see docs/TEST_REPORT.md. â€” only the shared core parser/rules are tested (40 tests).
- **Wispr text is edited by Wispr, so Wispr transcripts always need confirmation** (WISPR_ASSUMED_CONFIDENCE default 0.75 stays below the 0.8 auto-save threshold).
- **API access may require approval from Wispr** (unapproved access fails soft and falls back).
- **PWA caching is basic** â€” network-first for GET with cache fallback; mutations are never queued by the service worker (the offline queue is IndexedDB, at the entry level only).
- **Mobile app is absent from this repo** â€” `docs/PARITY.md` describes the intended Expo app; this repo holds the shared core and the web API only.

Roadmap (from the app's own About/roadmap strings and docs â€” these are plans, not promises): diary photo OCR ("abhi out of scope"), a mobile client against this API, and real promise-date handling.

## 13. Privacy and Security

- **Voice stays in the browser where possible:** speech recognition uses the browser's Web Speech API. In Chrome, that means audio is processed by the browser vendor's service â€” it is not fully on-device. Read-backs use the browser's `speechSynthesis`.
- **Transcripts are stored:** each saved entry keeps its spoken `transcript` and `confidence` in the local SQLite file. Treat `data/aawaz.db` as sensitive shop data.
- **Optional external calls:** if `ANTHROPIC_API_KEY` is set, transcripts are sent to Anthropic for extraction. If `STT_API_URL` is set, audio posted to `/api/transcribe` is forwarded there. With no keys set, neither happens. When `WISPR_API_KEY` is set, recorded audio is sent to Wispr's servers.
- **No authentication or authorisation** exists. The owner/helper toggle is a UI workflow guard, not security. Anyone with the phone or the URL can read, write, approve, and undo.
- **WhatsApp reminders are never auto-sent.** The app only builds a `wa.me` link with a prefilled message including the balance and a `upi://pay` line; the owner taps send in WhatsApp.
- **Secrets:** `.env` and `.env.local` are git-ignored. Never commit real keys. `NEXT_PUBLIC_*` values are visible to browsers â€” never put a secret in them. Customer phone numbers in the seed data are demo placeholders.

## 14. License and Credits

**License:** No `LICENSE` file exists in this repository yet. Placeholder: all rights reserved by the author until a license is added. If you plan to open-source this, add a `LICENSE` file (for example MIT) before publishing.

**Credits:**

- Built with Next.js, React, TypeScript, Tailwind CSS, better-sqlite3, and Zod (versions in [Tech Stack](#6-tech-stack-and-architecture)).
- Speech uses the browser Web Speech API; optional extraction uses Anthropic Claude via `fetch` (only when a key is configured).
- Problem framing informed by [docs/PAIN_POINT.md](docs/PAIN_POINT.md) and [docs/IMPACT.md](docs/IMPACT.md).
- Demo experience: [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) and [packages/core/demoScript.json](packages/core/demoScript.json).
- [docs/WISPR_FLOW_NOTE.md](docs/WISPR_FLOW_NOTE.md) is an unfilled template with `[FILL IN]` placeholders. It makes no claims and is credited here only for completeness.

## 15. Deployment on Vercel

### First: the database problem (read this before deploying)

**This repo stores data in a local SQLite file.** [lib/db.ts](lib/db.ts) opens `better-sqlite3` at `data/aawaz.db` (relative to `process.cwd()`), creates tables, and seeds on first use.

**Vercel's serverless filesystem is read-only/ephemeral. Data will NOT persist there.** Writes may appear to work briefly inside one warm instance and then vanish on the next cold start or redeploy. Balances would reset without warning. Do not demo persistence on Vercel with this setup.

**The supported fix for this repo is a hosted database.** Two realistic paths:

- **Recommended: Turso / libSQL.** It keeps a SQLite-shaped model, so the migration is smallest. `better-sqlite3` itself cannot open a remote libSQL database, so the fix includes replacing the driver with a libSQL client, or moving to a serverless Postgres driver if you choose Neon.
- **Also fine: Postgres from the Vercel Marketplace (for example Neon).** Bigger change: SQL dialect, schema types, and date functions change. Treat it as a rewrite of `lib/db.ts`, not a config tweak.

**Exact change list for either path (this is the real work â€” it is not done in this repo):**

1. Replace `better-sqlite3` usage in `lib/db.ts` with the hosted driver. Keep the same exported helpers (`getCustomers`, `balanceOf`, `getEntries`, `db`-style access) or update every route under `app/api/` (**customers**, **entries**, **stock**, **summary**) that imports them.
2. Port the schema 1:1. Today it is (**SQLite, created in `lib/db.ts`**):
   - `customers(id INTEGER PRIMARY KEY, name TEXT, aliases TEXT default '[]', phone TEXT, credit_limit INTEGER default 2000, promise_date TEXT)`
   - `entries(id INTEGER PRIMARY KEY, customer_id INTEGER, type TEXT, amount INTEGER, items TEXT default '[]', transcript TEXT, confidence REAL default 0.5, status TEXT default 'saved', reverses_id INTEGER, created_by TEXT default 'owner', payment_mode TEXT default 'udhaar', created_at TEXT default localtime now)`
   - `stock(id INTEGER PRIMARY KEY, name TEXT UNIQUE, qty REAL default 0, unit TEXT default 'packet', reorder_level REAL default 5)`
   - Balances are computed, not stored: `udhaar` adds, everything else subtracts, `status='saved'` only.
3. Port the seed honestly: 10 customers, 8 stock items, 90 history entries from `packages/core/src/seed.ts`. Seed **once** against the hosted database, guarded by an empty-`customers` check like the current code.
4. Watch the dialect traps: `datetime('now','localtime', ?)` offsets used for seed history, `date(created_at)=date('now','localtime')` in `/api/summary`, text-stored JSON for `aliases`/`items`, and `ON CONFLICT(name) DO UPDATE` in `/api/stock`. SQLite and libSQL accept these; Postgres needs rewrites.

Until that migration is done, a Vercel deployment is **UI + parser + Demo only**, with non-persistent data. Say exactly that in any demo.

### Prerequisites

- A Vercel account.
- This repository pushed to GitHub (this local checkout currently has **no git remote configured** â€” add one before importing).
- Node version matching the project. No `engines` field or `.nvmrc` exists here; this README was verified on **Node v22.14.0**. Set the Vercel project Node version to 22.x.
- A hosted database created first (Turso/libSQL or Neon Postgres), **Blocker for persistence â€” see above.** Skip it and the app runs but forgets everything.

### Step by step

1. Push this repo to GitHub (**Unverified** â€” no remote exists in this checkout).
2. In Vercel: **Add New â†’ Project â†’ Import** the repository.
3. **Framework Preset:** Next.js (auto-detected).
4. **Root Directory:** leave as the repository root â€” the app is at the repo root, not in a subfolder.
5. **Install Command:** `npm install`. **Build Command:** `npm run build` (from `package.json`). **Output:** default (`.next`).
6. **Node.js Version:** set to 22.x under Project Settings â†’ General (matches the tested local version).
7. Add the environment variables in the table below under **Project Settings â†’ Environment Variables**.
8. Deploy. Then run the migration/seed step once (next section) before trusting any data.

### Environment variables (Vercel Project Settings â†’ Environment Variables)

Apply server secrets to **Production, Preview, and Development** unless noted. Next.js requires a redeploy after changing env vars.

| Variable | Where to get it | Required? | Environments |
|---|---|---|---|
| `DATABASE_URL` (or Turso's `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`) | Your hosted DB provider (Neon/Turso) after creating the database | **Required for persistence** â€” does not exist in the current code until the `lib/db.ts` migration is done | Production, Preview, Development |
| `ANTHROPIC_API_KEY` | Anthropic console | Optional â€” rule parser covers everything without it | Production, Preview, Development |
| `STT_API_URL` | Your Whisper-compatible STT provider | Optional â€” `/api/transcribe` returns 501 without it, and the web UI calls it only when the Wispr engine is selected | Production, Preview, Development |
| `WISPR_API_KEY` | Wispr Flow Developer Platform -> API Keys | Optional -- `/api/transcribe` Wispr path disabled without it | Production, Preview, Development |
| `WISPR_API_URL` | Wispr docs default (override only) | Optional | Production, Preview, Development |
| `WISPR_LANGUAGES` | `hi,en` unless you need otherwise | Optional | Production, Preview, Development |
| `WISPR_ASSUMED_CONFIDENCE` | Keep `0.75` (below 0.8 auto-save) | Optional | Production, Preview, Development |
| `WISPR_TIMEOUT_MS` | `10000` unless tuned | Optional | Production, Preview, Development |
| `STT_API_KEY` | Same STT provider | Optional, paired with `STT_API_URL` | Production, Preview, Development |
| `NEXT_PUBLIC_SHOP_UPI` | Your shop's UPI id (for example from Paytm/PhonePe business) | Optional â€” falls back to `kirana@paytm` | Production, Preview, Development |
| `NEXT_PUBLIC_SHOP_NAME` | Your shop name | Optional â€” currently **unused by the code**; harmless to set | Production, Preview |
| `EXPO_PUBLIC_API_URL` | Your deployed Vercel `https://â€¦` URL | Optional â€” only for the mobile app, which is not in this repo; nothing here reads it | n/a in this repo |
| `EXPO_PUBLIC_SHOP_UPI` | Your shop's UPI id | Optional â€” mobile only, unused here | n/a in this repo |
| Auth secret | â€” | **None exists.** This app has no auth secret to set. Do not invent one | â€” |
| Allowed CORS origin | â€” | **None exists.** No CORS is configured in this repo | â€” |

Never commit real values. Set them only in Vercel (or `.env.local` locally).

### Database migration and seeding on the deployed database

Today there is **no migration tool, no migration command, and no seed script** in this repo. Locally, `lib/db.ts` creates and seeds on first request because the filesystem is writable. That assumption is exactly what breaks on Vercel.

Safe one-time approach after the hosted-DB migration (**Unverified** â€” the migration does not exist yet, so these steps describe the required process, not a tested run):

1. Create the hosted database (Turso/libSQL or Neon) and copy its URL/token into Vercel env vars from the table above.
2. Create the three tables (`customers`, `entries`, `stock`) with the schema listed in the database-fix section, using your provider's SQL console or a one-off script run from your machine against the hosted URL.
3. Insert the seed (10 customers, 8 stock items, 90 history entries from `packages/core/src/seed.ts`) exactly once. Guard it: only proceed if `customers` is empty, mirroring the local behaviour.
4. Deploy, then open `/api/customers` on the deployed URL and confirm 10 customers with balances come back.
5. Re-run nothing. Seeding twice would duplicate customers and entries.

Do **not** try to seed by shipping the local `data/aawaz.db` file â€” it is git-ignored and Vercel cannot persist writes to it anyway.

### Function timeouts (LLM / transcription routes)

- Routes that can wait on external services: **`/api/extract`** (optional Claude call, `lib/llm.ts`) and **`/api/transcribe`** (optional Wispr/STT calls). All other routes are local parser/SQLite work and finish fast.
- `app/api/transcribe/route.ts` sets `export const maxDuration = 30;` (in the code; **Unverified** on Vercel itself), so Vercel defaults apply everywhere else.
- Verified against current Vercel documentation (the "Configuring Functions â€” Duration" page, fetched 2026-11-29): with fluid compute (the default), the default duration is **300s**, the Hobby maximum is **300s**, and Pro/Enterprise can go to **800s** (with an extended 1800s beta noted). **Doc-update note:** the page I fetched carried a "Last updated August 24, 2026" stamp, which is in the future relative to parts of this project's history â€” treat 300s/800s as "as fetched on 2026-11-29", and re-check the page before quoting plan limits to a judge.
- **Applied here:** `app/api/transcribe/route.ts` sets `export const maxDuration = 30;`. For `app/api/extract/route.ts`, add `export const maxDuration = 60;` before deploying if needed (**Unverified** — not applied here).

### Microphone and speech on Vercel

- Voice needs a secure context and mic permission. Vercel serves everything over **HTTPS automatically**, so the deployed URL satisfies the mic requirement. Use Chrome or Edge for the actual speech recognition.
- Read-back uses the browser's `speechSynthesis`, which needs no server support.
- Nothing about Vercel changes the browser-support rules in [Requirements](#7-requirements): Firefox still has no `SpeechRecognition`.

### Connecting an Android app

- Use the deployed **`https://` URL** as the app's Server URL (this is what `EXPO_PUBLIC_API_URL` in `.env.example` is for).
- **CORS must be enabled for it â€” and this repo does not enable CORS.** An Android/Expo or web client on another origin will be blocked until CORS headers are added to the API routes in code (**Unverified** â€” no Android app or contract-test script exists in this repository, so there is no contract check to run from here).
- [docs/PARITY.md](docs/PARITY.md) is the parity spec for the mobile client, not a shipped app.

### Custom domain, previews, rollbacks

- **Custom domain (optional):** Project â†’ Settings â†’ Domains â†’ add your domain and follow Vercel's DNS instructions. HTTPS is automatic (**Unverified** â€” no domain was attached for this README).
- **Preview deployments:** every pushed branch/PR gets its own preview URL with Production-like settings. Use the Preview environment values from the env table, especially a **separate database** if you do not want previews writing into production data.
- **Redeploy on push:** pushes to the production branch deploy automatically. Use **Deployments â†’ â€¦ â†’ Redeploy** for a manual one (needed after env-var changes).
- **Rollback:** Deployments â†’ pick a known-good deployment â†’ **Promote to Production** (instant rollback). Remember: rollback restores code, not data â€” and with SQLite-on-Vercel there is no durable data to restore anyway, which is the point of the migration above.

### Post-deployment checklist

- [ ] Health/liveness: `GET https://<your-app>.vercel.app/api/summary` returns JSON (there is no `/api/health`).
- [ ] Login works: **N/A** â€” there is no login. Instead, confirm the Home screen loads and the role toggle switches between Owner and Helper.
- [ ] A voice entry (Chrome/Edge, mic allowed) saves, and the balance is still correct **after a page refresh**.
- [ ] The same balance survives **after a redeploy**. If it does not, you are still on ephemeral SQLite â€” that failure is expected until the hosted-DB migration is done.
- [ ] Demo mode: tap **Demo** 8 times and reach the daily summary.
- [ ] No secrets in the repo: search the git history for keys before going public; keys live only in Vercel env vars.
- [ ] `NEXT_PUBLIC_SHOP_UPI` is the shop's real UPI id (otherwise reminders point at the `kirana@paytm` fallback).

### Common deployment errors and fixes

| Error | Cause | Fix |
|---|---|---|
| Build fails on `better-sqlite3` native module | Native compilation on Vercel's builders is fragile across Node versions | Pin Node 22.x (the tested version). If the native build still fails, the real fix is the hosted-DB migration â€” remove `better-sqlite3` from the request path entirely (**Unverified** â€” the build was verified locally only) |
| Works on first deploy, data gone later | Ephemeral/read-only serverless filesystem with file SQLite | Expected behaviour, not a bug to chase. Migrate `lib/db.ts` to Turso/libSQL or Neon Postgres as described above |
| Missing env vars in production | Vars set for the wrong environment, or no redeploy after adding them | Set values for Production (and Preview/Development as needed), then redeploy â€” env changes do not apply to old deployments |
| Database connection errors | Wrong URL/token, wrong env scope, or the hosted DB was never created/seeded | Re-check the provider URL, confirm the tables exist (`customers`, `entries`, `stock`), and confirm the one-time seed ran. Until the migration exists, there is no valid `DATABASE_URL` for this codebase at all |
| 504 / function timeout on `/api/extract` or `/api/transcribe` | Slow or hanging external LLM/STT call | `/api/transcribe` sets `maxDuration = 30` (in code; **Unverified** on Vercel); for `/api/extract` add `export const maxDuration = 60;` if needed (**Unverified**), and remember both routes already fall back safely: extract falls back to the rule parser, transcribe returns a manual-fallback error |
| CORS error from a mobile/web client | No CORS headers in this repo | Add CORS handling to the API routes in code, then redeploy (**Unverified** â€” no second client exists in this repo to test against) |
| Mic does nothing on the deployed site | Non-Chrome browser, or mic permission denied | HTTPS is already provided by Vercel; use Chrome/Edge and allow the microphone. Firefox has no `SpeechRecognition` |