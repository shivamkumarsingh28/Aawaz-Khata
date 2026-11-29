import { randomUUID } from "node:crypto";
import express from "express";

const app = express();
app.use(express.json({ limit: "2mb" }));

const PORT = Number(process.env.MOCK_PORT ?? 3000);

// ---------- In-memory store ----------
type Customer = {
  id: string;
  name: string;
  aliases: string[];
  hint: string | null;
  phone: string | null;
  creditLimit: number;
  balance: number;
  promiseDate: string | null;
};
type Entry = {
  id: string;
  customerId: string;
  type: "udhaar" | "jama";
  amount: number;
  items: { name: string; qty: number; unit: string }[];
  status: "saved" | "pending_approval" | "reversed";
  createdAt: string;
  createdBy: string;
  transcript?: string;
};
type StockItem = {
  id: string;
  name: string;
  qty: number;
  unit: string;
  reorderLevel: number;
  low: boolean;
};

const customers: Customer[] = [
  { id: "c-suresh-gali", name: "Suresh", aliases: ["suresh"], hint: "गली 3", phone: null, creditLimit: 2000, balance: 450, promiseDate: null },
  { id: "c-suresh-doodh", name: "Suresh", aliases: ["suresh"], hint: "doodhwala", phone: null, creditLimit: 1000, balance: 120, promiseDate: null },
  { id: "c-ramesh", name: "Ramesh", aliases: ["ramesh"], hint: "परचून", phone: null, creditLimit: 5000, balance: 800, promiseDate: null },
  { id: "c-mohan", name: "Mohan", aliases: ["mohan"], hint: "चाय वाला", phone: null, creditLimit: 1500, balance: 0, promiseDate: null },
  { id: "c-geeta", name: "Geeta", aliases: ["geeta", "gita"], hint: "सिलाई", phone: null, creditLimit: 3000, balance: 250, promiseDate: null },
  { id: "c-rahul", name: "Rahul", aliases: ["rahul"], hint: "मोबाइल", phone: null, creditLimit: 2000, balance: 0, promiseDate: null },
  { id: "c-sunita", name: "Sunita", aliases: ["sunita"], hint: "ब्यूटी", phone: null, creditLimit: 2500, balance: 600, promiseDate: null },
  { id: "c-anil", name: "Anil", aliases: ["anil"], hint: "नाई", phone: null, creditLimit: 1000, balance: 90, promiseDate: null },
  { id: "c-priya", name: "Priya", aliases: ["priya"], hint: "स्कूल", phone: null, creditLimit: 4000, balance: 0, promiseDate: null },
  { id: "c-vikas", name: "Vikas", aliases: ["vikas"], hint: "मिस्त्री", phone: null, creditLimit: 3500, balance: 1500, promiseDate: null },
];

const entries: Entry[] = [];
const idempotency = new Map<string, { entry?: Entry; balance?: number; spokenReply?: string; reversal?: Entry }>();
const stock: StockItem[] = [
  { id: "s-doodh", name: "doodh", qty: 40, unit: "packet", reorderLevel: 10, low: false },
  { id: "s-aata", name: "aata", qty: 8, unit: "kg", reorderLevel: 10, low: true },
  { id: "s-chawal", name: "chawal", qty: 25, unit: "kg", reorderLevel: 5, low: false },
  { id: "s-cheeni", name: "cheeni", qty: 12, unit: "kg", reorderLevel: 5, low: false },
];

// 30 days of history
(function seed() {
  const now = Date.now();
  const day = 86_400_000;
  for (let d = 29; d >= 1; d--) {
    const n = 1 + ((d * 7) % 3);
    for (let k = 0; k < n; k++) {
      const c = customers[(d + k) % customers.length]!;
      const type = (d + k) % 4 === 3 ? "jama" : "udhaar";
      const amount = 50 * (1 + ((d * 3 + k * 11) % 9));
      const e: Entry = {
        id: randomUUID(),
        customerId: c.id,
        type,
        amount,
        items: [{ name: "samaan", qty: 1, unit: "packet" }],
        status: "saved",
        createdAt: new Date(now - d * day - k * 3600_000).toISOString(),
        createdBy: "owner",
      };
      entries.push(e);
      c.balance += type === "udhaar" ? amount : -amount;
      if (c.balance < 0) c.balance = 0;
    }
  }
})();

// Hindi number words (Devanagari + Roman)
const NUMBER_WORDS: Record<string, number> = {
  ek: 1, "एक": 1, do: 2, "दो": 2, teen: 3, "तीन": 3, char: 4, "चार": 4,
  paanch: 5, "पाँच": 5, "पांच": 5, chhah: 6, "छह": 6, saat: 6, "सात": 6,
  saath: 60, "साठ": 60, sath: 60, aath: 8, "आठ": 8, nau: 9, "नौ": 9,
  das: 10, "दस": 10, bees: 20, "बीस": 20, tees: 30, "तीस": 30,
  chalis: 40, "चालीस": 40, pachaas: 50, "पचास": 50, assi: 80, "अस्सी": 80,
  nabbe: 90, "नब्बे": 90, sau: 100, "सौ": 100, so: 100,
  dedh: 1.5, "डेढ़": 1.5, dhai: 2.5, "ढाई": 2.5,
  hazaar: 1000, "हज़ार": 1000, "हजार": 1000,
};

function parseAmountWords(t: string): number | null {
  const lower = t.toLowerCase();
  const digit = lower.match(/(\d+(?:\.\d+)?)/);
  if (digit) {
    const n = Number(digit[1]);
    if (lower.includes("hazaar") || lower.includes("हज़ार") || lower.includes("हजार")) return n * 1000;
    return n;
  }
  let total = 0;
  let found = false;
  for (const [w, v] of Object.entries(NUMBER_WORDS)) {
    if (lower.includes(w)) {
      // "sau"/"saath" handled as ambiguous below; take largest mention
      total = Math.max(total, v);
      found = true;
    }
  }
  return found ? total : null;
}

function findCustomers(t: string) {
  const lower = t.toLowerCase();
  const hits: { id: string; name: string; hint: string | null; score: number }[] = [];
  for (const c of customers) {
    const names = [c.name.toLowerCase(), ...c.aliases.map((a) => a.toLowerCase())];
    if (names.some((n) => n && lower.includes(n))) {
      hits.push({ id: c.id, name: c.name, hint: c.hint, score: 0.9 });
    }
  }
  return hits;
}

const err = (code: string, message: string, status = 400) => ({ status, body: { error: { code, message } } });

function auth(req: express.Request): string | null {
  const h = req.headers.authorization;
  if (!h?.startsWith("Bearer ")) return null;
  const tok = h.slice(7);
  if (tok === "mock-owner-token") return "owner";
  if (tok === "mock-helper-token") return "helper";
  return null;
}

const open = ["/api/health", "/api/auth/login", "/api/transcribe"];

// Auth gate
app.use((req, res, next) => {
  if (open.some((p) => req.path === p)) return next();
  if (!req.path.startsWith("/api/")) return next();
  const role = auth(req);
  if (!role) return res.status(401).json({ error: { code: "UNAUTHORIZED", message: "Login required" } });
  (req as unknown as { role: string }).role = role;
  next();
});

app.get("/api/health", (_req, res) => res.json({ ok: true, version: "mock-1.0.0" }));

app.post("/api/auth/login", (req, res) => {
  const { shopCode, pin } = req.body ?? {};
  if (shopCode === "demo" && pin === "1234") {
    return res.json({ token: "mock-owner-token", user: { id: "u-owner", name: "Owner", role: "owner", shopId: "s1" } });
  }
  if (shopCode === "demo" && pin === "0000") {
    return res.json({ token: "mock-helper-token", user: { id: "u-helper", name: "Helper", role: "helper", shopId: "s1" } });
  }
  return res.status(401).json({ error: { code: "INVALID_CREDENTIALS", message: "Galat shop code ya PIN" } });
});

app.get("/api/customers", (req, res) => {
  const q = String(req.query.query ?? "").toLowerCase();
  const list = q
    ? customers.filter((c) => c.name.toLowerCase().includes(q) || (c.hint ?? "").toLowerCase().includes(q))
    : customers;
  res.json({ customers: list });
});

app.post("/api/customers", (req, res) => {
  const { name, phone, hint, creditLimit } = req.body ?? {};
  if (!name || typeof name !== "string") {
    const e = err("VALIDATION", "name chahiye");
    return res.status(e.status).json(e.body);
  }
  const c: Customer = {
    id: randomUUID(),
    name,
    aliases: [name.toLowerCase()],
    hint: hint ?? null,
    phone: phone ?? null,
    creditLimit: Number(creditLimit ?? 0),
    balance: 0,
    promiseDate: null,
  };
  customers.push(c);
  res.json({ customer: c });
});

app.patch("/api/customers/:id", (req, res) => {
  const c = customers.find((x) => x.id === req.params.id);
  if (!c) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Customer nahi mila" } });
  const { promiseDate, creditLimit, phone } = req.body ?? {};
  if (promiseDate !== undefined) c.promiseDate = promiseDate;
  if (creditLimit !== undefined) c.creditLimit = Number(creditLimit);
  if (phone !== undefined) c.phone = phone;
  res.json({ customer: c });
});

app.get("/api/customers/:id/ledger", (req, res) => {
  const c = customers.find((x) => x.id === req.params.id);
  if (!c) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Customer nahi mila" } });
  const list = entries
    .filter((e) => e.customerId === c.id)
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  res.json({ customer: c, balance: c.balance, entries: list.map(({ customerId: _c, transcript: _t, ...rest }) => rest) });
});

// ---------- Rule-based /api/voice/parse ----------
app.post("/api/voice/parse", (req, res) => {
  const transcript = String(req.body?.transcript ?? "");
  const t = transcript.toLowerCase();

  const mk = (p: Record<string, unknown>) =>
    res.json({
      intent: "unknown",
      customerMatches: [],
      newCustomerName: null,
      items: [],
      amount: null,
      statedBalance: null,
      confidence: 0.4,
      amountOptions: null,
      missing: [],
      spokenReadback: "Samajh nahi aaya.",
      spokenReply: null,
      requiresConfirmation: true,
      autoSaveEligible: false,
      requiresApproval: false,
      warnings: [],
      ...p,
    });

  if (/(aaj ka hisaab|aaj ka hisab|daily|hisab)/.test(t)) {
    return mk({ intent: "daily_summary", confidence: 0.95, spokenReadback: "Aaj ka hisaab sunata hoon.", spokenReply: "summary", requiresConfirmation: false });
  }
  if (/(baki|baaki|balance|khata|batao)/.test(t) && /(kya|kitna|bata)/.test(t)) {
    return mk({ intent: "balance_query", confidence: 0.9, customerMatches: findCustomers(t), spokenReadback: "Balance bata raha hoon.", requiresConfirmation: false });
  }
  if (/(pichli|pichhli|last|hatao|galat|undo|wapas)/.test(t)) {
    return mk({ intent: "undo", confidence: 0.9, spokenReadback: "Pichli entry hata raha hoon.", requiresConfirmation: false });
  }
  if (/(stock|maal|samaan aaya|inventory)/.test(t)) {
    return mk({ intent: "stock_in", confidence: 0.85, spokenReadback: "Stock entry samajh gaya.", requiresConfirmation: true });
  }
  if (/(naya khata|naya customer|naya grahak)/.test(t)) {
    const m = transcript.match(/(?:naya khata|naya customer|naya grahak)\s+([a-zA-Z\u0900-\u097F]+)/i);
    const nm = m?.[1] ?? null;
    return mk({ intent: "udhaar", confidence: 0.8, newCustomerName: nm, missing: nm ? ["amount"] : ["customer", "amount"], spokenReadback: nm ? `${nm} ka naya khata?` : "Naam bolein." });
  }

  const isJama = /(jama|wapas|lautaya|de diya|chukaya)/.test(t);
  const isUdhaar = /(udhaar|udhar|liye|liya|diya|khata me|khate me)/.test(t);
  if (!isJama && !isUdhaar) return mk({});

  const matches = findCustomers(t);
  const amount = parseAmountWords(t);
  const sauSaath = /(sau|सौ)\b/.test(t) || /(saath|साठ)\b/.test(t);
  const items: { name: string; qty: number; unit: string }[] = [];
  const itemMatch = t.match(/(doodh|दूध|aata|आटा|chawal|चावल|cheeni|चीनी|tel|तेल|namak|नमक|packet|packets?)\s*(?:ke|ka|ki)?\s*(\d+)?/);
  if (/(doodh|दूध)/.test(t)) items.push({ name: "doodh", qty: 2, unit: "packet" });
  else if (itemMatch) items.push({ name: "samaan", qty: 1, unit: "packet" });

  const cust = matches[0];
  const intent = isJama ? "jama" : "udhaar";
  const amtText = amount != null ? `${amount} rupaye` : "rakam batayein";
  const readback = cust
    ? `${cust.name} ko ${intent === "udhaar" ? "udhaar" : "jama"} ${amtText}. Pakka?`
    : `Kiska khata? ${amtText}.`;

  if (sauSaath && amount != null && (amount === 100 || amount === 60)) {
    return mk({
      intent, customerMatches: matches, confidence: 0.7, items,
      amount: null, amountOptions: [100, 60],
      missing: matches.length ? [] : ["customer"],
      newCustomerName: matches.length ? null : guessName(transcript),
      spokenReadback: "Sau ya saath?",
    });
  }

  const warnings: { code: "CREDIT_LIMIT" | "BALANCE_MISMATCH"; message: string; spoken: string }[] = [];
  if (cust && amount != null) {
    const full = customers.find((c) => c.id === cust.id)!;
    if (intent === "udhaar" && full.creditLimit > 0 && full.balance + amount > full.creditLimit) {
      warnings.push({
        code: "CREDIT_LIMIT",
        message: `Credit limit ${full.creditLimit} paar ho jayegi (balance ${full.balance}).`,
        spoken: `Credit limit paar ho jayegi. Pakka save karun?`,
      });
    }
  }

  return mk({
    intent,
    customerMatches: matches,
    newCustomerName: matches.length === 0 ? guessName(transcript) : null,
    items,
    amount,
    confidence: 0.88,
    amountOptions: null,
    missing: [...(matches.length === 0 ? ["customer"] : []), ...(amount == null ? ["amount"] : [])] as ("customer" | "amount")[],
    spokenReadback: readback,
    requiresConfirmation: true,
    autoSaveEligible: matches.length === 1 && amount != null && amount <= 200 && warnings.length === 0,
    requiresApproval: false,
    warnings,
  });
});

function guessName(transcript: string): string | null {
  const m = transcript.match(/([A-Z\u0900-\u097F][a-zA-Z\u0900-\u097F]{2,})/);
  if (!m) return null;
  const stop = ["packet", "doodh", "udhaar", "jama", "rupaye", "sau", "saath", "diya", "liye", "ko", "ka", "ki", "ke", "mein", "me"];
  const w = m[1]!;
  if (stop.includes(w.toLowerCase())) return null;
  return w;
}

app.post("/api/entries", (req, res) => {
  const { idempotencyKey, customerId, type, amount, items, transcript, confidence } = req.body ?? {};
  if (!idempotencyKey) return res.status(400).json({ error: { code: "VALIDATION", message: "idempotencyKey chahiye" } });
  if (idempotency.has(idempotencyKey)) {
    const prev = idempotency.get(idempotencyKey)!;
    return res.status(409).json({
      error: { code: "DUPLICATE", message: "Yah entry pehle se save hai." },
      entry: prev.entry, balance: prev.balance, spokenReply: prev.spokenReply,
    });
  }
  const c = customers.find((x) => x.id === customerId);
  if (!c) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Customer nahi mila" } });
  const role = (req as unknown as { role: string }).role;
  const amt = Number(amount);
  const e: Entry = {
    id: randomUUID(),
    customerId: c.id,
    type: type === "jama" ? "jama" : "udhaar",
    amount: amt,
    items: Array.isArray(items) ? items : [],
    status: role === "helper" ? "pending_approval" : "saved",
    createdAt: new Date().toISOString(),
    createdBy: role,
    transcript,
  };
  entries.unshift(e);
  c.balance += e.type === "udhaar" ? amt : -amt;
  if (c.balance < 0) c.balance = 0;
  const spokenReply = `${c.name} ka naya balance ${c.balance} rupaye. ${e.status === "pending_approval" ? "Owner approval pending hai." : "Save ho gaya."}`;
  void confidence;
  idempotency.set(idempotencyKey, { entry: e, balance: c.balance, spokenReply });
  const { customerId: _c, transcript: _t, ...rest } = e;
  res.json({ entry: rest, balance: c.balance, spokenReply });
});

app.post("/api/entries/:id/reverse", (req, res) => {
  const orig = entries.find((e) => e.id === req.params.id);
  if (!orig) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Entry nahi mili" } });
  const { idempotencyKey } = req.body ?? {};
  if (idempotencyKey && idempotency.has(idempotencyKey)) {
    const prev = idempotency.get(idempotencyKey)!;
    return res.status(409).json({ error: { code: "DUPLICATE", message: "Already reversed." }, reversal: prev.reversal, balance: prev.balance, spokenReply: prev.spokenReply });
  }
  orig.status = "reversed";
  const c = customers.find((x) => x.id === orig.customerId)!;
  c.balance += orig.type === "udhaar" ? -orig.amount : orig.amount;
  if (c.balance < 0) c.balance = 0;
  const reversal: Entry = {
    id: randomUUID(), customerId: c.id,
    type: orig.type === "udhaar" ? "jama" : "udhaar",
    amount: orig.amount, items: [], status: "saved",
    createdAt: new Date().toISOString(), createdBy: (req as unknown as { role: string }).role,
  };
  entries.unshift(reversal);
  const spokenReply = `Entry wapas le li. ${c.name} ka balance ${c.balance} rupaye.`;
  if (idempotencyKey) idempotency.set(idempotencyKey, { reversal, balance: c.balance, spokenReply });
  const { customerId: _c, transcript: _t, ...rest } = reversal;
  res.json({ reversal: rest, balance: c.balance, spokenReply });
});

app.post("/api/entries/:id/approve", (req, res) => {
  const role = (req as unknown as { role: string }).role;
  if (role !== "owner") return res.status(403).json({ error: { code: "FORBIDDEN", message: "Yah anumati sirf malik ke paas hai." } });
  const e = entries.find((x) => x.id === req.params.id);
  if (!e) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Entry nahi mili" } });
  e.status = "saved";
  const { customerId: _c, transcript: _t, ...rest } = e;
  res.json({ entry: rest });
});

app.get("/api/entries/last", (_req, res) => {
  const e = entries[0];
  if (!e) return res.json({ entry: null });
  const { customerId: _c, transcript: _t, ...rest } = e;
  res.json({ entry: rest });
});

function dayRange(date: string) {
  const start = new Date(`${date}T00:00:00`);
  const end = new Date(`${date}T23:59:59.999`);
  return { start, end };
}

app.get("/api/summary/daily", (req, res) => {
  const date = String(req.query.date ?? new Date().toISOString().slice(0, 10));
  const { start, end } = dayRange(date);
  let totalUdhaar = 0, totalJama = 0;
  for (const e of entries) {
    const t = new Date(e.createdAt);
    if (t >= start && t <= end && e.status !== "reversed") {
      if (e.type === "udhaar") totalUdhaar += e.amount;
      else totalJama += e.amount;
    }
  }
  const cash = Math.round(totalJama * 0.7);
  const upi = totalJama - cash;
  res.json({ date, totalUdhaar, totalJama, cash, upi, spokenSummary: `Aaj ${totalUdhaar} udhaar, ${totalJama} jama.` });
});

app.get("/api/dues", (_req, res) => {
  res.json({
    dues: customers
      .filter((c) => c.balance > 0)
      .map((c) => ({ customerId: c.id, name: c.name, balance: c.balance, promiseDate: c.promiseDate })),
  });
});

app.get("/api/reminders/:customerId", (req, res) => {
  const c = customers.find((x) => x.id === req.params.customerId);
  if (!c) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Customer nahi mila" } });
  const text = `Namaste ${c.name} ji, aapka ${c.balance} rupaye baki hai. Kripya jald chuka dein. - Aawaz Khata`;
  res.json({ text, whatsappUrl: `https://wa.me/?text=${encodeURIComponent(text)}` });
});

app.get("/api/stock", (_req, res) => res.json({ items: stock }));

app.post("/api/stock/movements", (req, res) => {
  const { name, qty, unit, direction } = req.body ?? {};
  let item = stock.find((s) => s.name.toLowerCase() === String(name ?? "").toLowerCase());
  if (!item) {
    item = { id: randomUUID(), name: String(name), qty: 0, unit: unit ?? "packet", reorderLevel: 5, low: false };
    stock.push(item);
  }
  const q = Number(qty ?? 0);
  item.qty += direction === "out" ? -q : q;
  if (item.qty < 0) item.qty = 0;
  item.low = item.qty <= item.reorderLevel;
  res.json({ item, spokenReply: `${item.name} ka stock ${item.qty} ${item.unit}.` });
});

app.post("/api/transcribe", (_req, res) => {
  res.json({ transcript: "Suresh ko do packet doodh udhaar, sau rupaye", confidence: 0.8 });
});

app.get("/api/demo/script", (_req, res) => {
  res.json({
    utterances: [
      { id: "d1", transcript: "Suresh ko do packet doodh udhaar diya, sau rupaye", note: "Basic udhaar with item" },
      { id: "d2", transcript: "Suresh ka baki kitna hai", note: "Ambiguous: two Sureshs" },
      { id: "d3", transcript: "Gali wale Suresh ka khata kholo", note: "Pick by hint" },
      { id: "d4", transcript: "Ramesh ne paanch sau rupaye jama kiye", note: "Jama entry" },
      { id: "d5", transcript: "Suresh ko doodh diya, saath rupaye", note: "sau/saath ambiguity (60)" },
      { id: "d6", transcript: "Aaj ka hisaab batao", note: "Daily summary" },
      { id: "d7", transcript: "Mohan ko do hazaar udhaar", note: "Credit-limit warning" },
      { id: "d8", transcript: "Pichli entry hatao", note: "Undo last entry" },
    ],
  });
});

app.listen(PORT, () => console.log(`mock-server on http://localhost:${PORT}`));
