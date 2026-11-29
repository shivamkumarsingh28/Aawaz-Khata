# Demo Script — 3 Minutes (0:00–3:00)

Use the **▶ Demo** button (scripted utterances, no mic needed) or speak the lines yourself. This script applies to both web and mobile; app defaults to Hindi and has a helper/owner toggle.

| Time | Action | Say / Tap | Expected result |
|---|---|---|---|
| 0:00–0:20 | Problem framing (voice-over) | — | Show Home: today's totals, big mic. "Typing at the counter is why udhaar is lost." |
| 0:20–0:50 | **Voice entry** | 🎤 / Demo 1: "Suresh ko ek packet namak aur do packet doodh udhaar diya, sau rupaye" | Interim text live → confirm card: 1 namak + 2 doodh, ₹100 |
| 0:50–1:05 | **Confirm + read-back** | Tap ✅ Haan (or say "haan") | TTS read-back, saved, "Total baki ₹…" + 5s Undo bar |
| 1:05–1:25 | **Two-Suresh disambiguation** | Demo: "Suresh ko paanch sau udhaar" | "Kaun sa Suresh: gali 3 ya doodhwala?" → tap one → confirm |
| 1:25–1:45 | **Noise failure** | Make noise / Demo with gibberish in manual box | "आवाज़ साफ़ नहीं आई, फिर से बोलिए" — repeat once → after 2nd failure keypad + customer picker appears |
| 1:45–2:00 | **Undo** | "Pichli entry hata do" | Append-only reversal created (original never deleted), balance updated |
| 2:00–2:15 | **Balance query** | "Mukesh ka total kitna baki hai?" | Spoken + shown balance, opens Mukesh ledger with limit bar |
| 2:15–2:35 | **Reminder** | Ledger → 📲 WhatsApp Reminder | wa.me link opens with balance + `upi://pay` line pre-filled |
| 2:35–2:50 | **Jama + mismatch flag** | "Mukesh bhai 500 jama, baki 120" | Yellow flag if stated ₹120 ≠ computed balance; confirm & save |
| 2:50–3:00 | **Daily summary + close** | Bottom nav → आज का हिसाब / "Aaj ka kul udhaar kitna hua?" | Cash / UPI / Udhaar totals, pending approvals. Close: "Boliye, likha gaya." |

Notes: sau/saath ambiguity shows two large buttons ("Sau ya saath?"); toggle role to Helper and enter >₹2,000 to show owner-approval flow if time permits.
