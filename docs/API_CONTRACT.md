# API Contract — Aawaz Khata (server is source of truth)

All JSON. Errors: `{"error":{"code":string,"message":string}}`.
Auth: `Authorization: Bearer <token>` from `POST /api/auth/login` (except
`/api/health`, `/api/auth/login`, `/api/transcribe` which need no token).
Every write carries a client-generated UUID `idempotencyKey`; a repeated key
returns **409** with the original result echoed, treated as success.

Zod schemas live in `src/api/schemas.ts` — the single source of truth the
typed client (`src/api/client.ts`) and `npm run check:api` validate against.

| Method & path | Request | Response |
|---|---|---|
| GET /api/health | — | `{ok:true, version:string}` |
| POST /api/auth/login | `{shopCode, pin}` | `{token, user:{id,name,role:"owner"\|"helper",shopId}}` |
| GET /api/customers?query= | — | `{customers:[{id,name,aliases:[],hint,phone,creditLimit,balance,promiseDate\|null}]}` |
| POST /api/customers | `{name,phone?,hint?,creditLimit?}` | `{customer}` |
| PATCH /api/customers/:id | `{promiseDate?,creditLimit?,phone?}` | `{customer}` |
| GET /api/customers/:id/ledger | — | `{customer,balance,entries:[{id,type:"udhaar"\|"jama",amount,items:[{name,qty,unit}],status:"saved"\|"pending_approval"\|"reversed",createdAt,createdBy}]}` |
| POST /api/voice/parse | `{transcript,locale:"hi-IN",idempotencyKey}` | `{intent:"udhaar"\|"jama"\|"balance_query"\|"daily_summary"\|"undo"\|"stock_in"\|"unknown",customerMatches:[{id,name,hint,score}],newCustomerName\|null,items,amount\|null,statedBalance\|null,confidence:0-1,amountOptions\|null,missing:("customer"\|"amount")[],spokenReadback,spokenReply\|null,requiresConfirmation,autoSaveEligible,requiresApproval,warnings:[{code:"CREDIT_LIMIT"\|"BALANCE_MISMATCH",message,spoken}]}` |
| POST /api/entries | `{idempotencyKey,customerId,type,amount,items,transcript?,confidence?,clientCreatedAt}` | `{entry,balance,spokenReply}` (409 on duplicate key) |
| POST /api/entries/:id/reverse | `{idempotencyKey}` | `{reversal,balance,spokenReply}` |
| POST /api/entries/:id/approve (owner) | `{}` | `{entry}` (403 for helper) |
| GET /api/entries/last | — | `{entry\|null}` |
| GET /api/summary/daily?date=YYYY-MM-DD | — | `{date,totalUdhaar,totalJama,cash,upi,spokenSummary}` |
| GET /api/dues | — | `{dues:[{customerId,name,balance,promiseDate}]}` |
| GET /api/reminders/:customerId | — | `{text,whatsappUrl}` (app opens the URL, never auto-sends) |
| GET /api/stock | — | `{items:[{id,name,qty,unit,reorderLevel,low}]}` |
| POST /api/stock/movements | `{idempotencyKey,name,qty,unit,direction:"in"\|"out"}` | `{item,spokenReply}` |
| POST /api/transcribe | multipart `audio` | `{transcript,confidence}` |
| GET /api/demo/script | — | `{utterances:[{id,transcript,note}]}` |

Notes
- The server decides all spoken text (`spokenReadback`, `spokenReply`,
  `warnings[].spoken`); the app speaks it verbatim with `hi-IN` TTS.
- The app never computes balances or thresholds; it displays what the API returns.
- Demo login (mock): shop `demo`, owner PIN `1234`, helper PIN `0000`.
