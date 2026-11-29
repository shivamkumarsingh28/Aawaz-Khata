# Web / Mobile parity

The shared parser, schemas, customer resolver, state rules, response templates, seed fixtures, and scripted utterances live in `packages/core`. Both clients call those exports and use the same API contract. `npm test` includes the shared-core suite, which checks demo parsing, confirmation/reply text, customer ambiguity, and seeded-balance reversal math.

| Screen / flow / copy area | Web | Mobile | Same? |
|---|---|---|---|
| Home totals and three quick-entry chips | `app/page.tsx` | `apps/mobile/app/index.tsx` | Yes — same labels, totals, and chip utterances |
| Microphone, interim transcript, confirmation card | Web Speech API; manual route when unsupported | `expo-speech-recognition` with interim results | Same pipeline and confirmation copy; native permission/audio UX is platform-specific |
| Customers list and search | `/api/customers` data | Expo SQLite cache and `/api/customers` | Same customer records, balance/limit/date content, and search behavior |
| Ledger, balance bar, entries, reminder | Web ledger view and `waLink` | Native ledger view and `Linking.openURL` | Same data, balance-limit math, and `wa.me` + `upi://pay` message template |
| Due-soon list | `/api/summary` due rows | SQLite summary cache | Same promise-date customer set and displayed balances |
| Daily summary | `/api/summary` | SQLite summary cache | Same fields: udhaar, cash jama, UPI jama, jama total, count, pending approval |
| Stock and low-stock warning | `/api/stock` | SQLite stock table and `/api/stock` | Same seed rows, quantities, units, and reorder threshold |
| Settings: Hindi/English, confidence threshold, role | Web state controls | Native state controls | Same defaults and limits (`0.6`, `0.3–0.9`, owner/helper); settings are session-local |
| About: pain point and impact | Web About section | Native About section | Same product explanation; copy is sourced from `packages/core/src/strings.ts` |
| Noise / low confidence, keypad and picker | retry count, then manual entry UI | retry count, then text/keypad/customer picker | Same retry threshold and second-failure fallback |
| Ambiguous `sau/saath`, `pachaas/pachpan` | two amount choices | two amount choices | Yes — `parseAmount` output shared |
| Multiple Suresh | candidate list and selection | candidate list and selection | Yes — candidate resolution shared |
| Helper approval above ₹2,000 | API status `pending_approval` | API status and SQLite cache | Yes — `needsApproval` shared |
| Limit warning and stated-balance mismatch | before confirmation/save | before confirmation/save | Yes — shared limit math and parsed stated balance |
| Mic permission denied | Hindi explanation and manual path | Hindi/English native permission text and manual path | Same fallback path; permission prompts are platform-native |
| Offline save and reconnect | browser IndexedDB queue | Expo SQLite queue + NetInfo | Same `/api/entries` payload; storage mechanisms differ by platform |
| Five-second Undo | append-only reversal API | append-only reversal API + local cache | Same reversal behavior; UI countdown is client-side |
| Demo script | `packages/core/demoScript.json` → normal extraction/confirm handlers | same JSON → normal extraction/confirm handlers | Same utterances, extracted schema, read-back templates, and shared seed rows |

## Demo replay verification

The shared Vitest suite replays the scripted input through the deterministic parser and verifies:

- The voice-entry transcript and extracted intent, customer alias, item quantities, amount, confidence, and ambiguous amount choices.
- The resolved customer and exact shared confirmation-card read-back.
- The second Suresh utterance resolves to multiple candidates.
- A simulated ₹100 save followed by append-only undo restores the seeded balance; reply, balance-query, and daily-summary text use shared templates.

This is a shared-core parity check, not a claim that the app has been run on a physical Android/iOS device. The native EAS APK build and end-to-end voice/permission/offline run require the developer's EAS account, web API host, and device. Run those checks using the commands in [README.md](../README.md); update this table with device/build results when available.
