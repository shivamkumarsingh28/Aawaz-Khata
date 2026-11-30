# Conversation (dialog) engine

The multi-turn voice conversation is a pure reducer in
`packages/core/src/dialog.ts`:

```ts
stepDialog(state, input, lang) -> { state, say, buttons, buttonsEnabled, effects, listen, chatUser }
```

No DOM, no fetch. The UI layer (`app/HomeClient.tsx`) speaks `say[]`, listens
once, executes `effects[]` (extract/resolve/create/save/undo/balance/summary/
stock) against the existing API routes, and feeds results back as
`effectResult` inputs. Follow-up utterances are interpreted by the dialog's own
grammar and are **never** sent to `/api/extract` as new commands.

## States

`idle → awaiting_command →` one of:

- `awaiting_amount_choice` — sau/saath, pachaas/pachpan
- `awaiting_customer_choice` — several name matches
- `awaiting_new_customer_confirm` → `awaiting_new_customer_name`
- `awaiting_missing_name` / `awaiting_missing_amount`
- `awaiting_limit_confirm` — credit-limit warning, needs explicit haan
- `awaiting_mismatch_confirm` — stated balance ≠ ledger, "Phir bhi likhun?"
- `awaiting_entry_confirm` — read-back, haan saves
- `saving → done | cancelled`

One-shot intents (balance query, daily summary, undo, stock-in) emit a single
effect and finish with no confirm step.

## Grammar (short answers)

Normalised with the existing numbers/customers modules (Roman + Devanagari +
mixed, case/punctuation-insensitive):

- YES: haan, ha, ji, ji haan, sahi, theek hai, kar do, likh do, likho, ok,
  okay, yes, bilkul, हाँ, हां, जी, सही, ठीक है, लिख दो
- NO: nahi, nahin, na, galat, mat likho, नहीं, गलत, मत लिखो
- STOP (any state): cancel, band karo, ruko, chhodo, रहने दो, बंद करो
- CHOICE: ordinal (pehla/dusra, 1/2, first/second, पहला/दूसरा) or any
  distinctive word of a candidate's name/alias ("doodhwala", "doodh wala",
  "gali teen", "gali 3", "Suresh Kumar"); shared first names stay ambiguous.
  Levenshtein ≤ 2 via the existing resolver normalisation.
- AMOUNT: Hindi number words/digits via `parseAmount` ("do sau", "dedh sau",
  "100", "sau", "saath").
- NAME: free text, resolved through the existing customer resolver.

Retries: silence (7 s listen window) → shorter re-ask once → buttons with
listening stopped. Unintelligible answer → re-ask at most twice → buttons.
Session cap: 2 minutes, then cancel without saving.

## Adding a new phrase

1. Add the word/phrase to the relevant set in `dialog.ts` (`YES`, `NO`,
   `STOP`, `ORDINALS`) or to `parseAmount`'s number words in `numbers.ts`.
2. Add a case to `packages/core/tests/dialog.test.ts` (grammar tables are
   `it.each` lists — one line per phrase).
3. Run `npm test`. If the phrase belongs in spoken UI copy, add it to
   `packages/core/src/strings.ts` (both `hi` and `en`) instead of hard-coding.

All spoken/shown dialog text comes from `packages/core/src/strings.ts`
(`dialog*` keys) or `replies.ts`, so the future mobile client reuses it.
