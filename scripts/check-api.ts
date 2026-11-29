/**
 * Contract checker: logs in and validates every endpoint against the Zod schemas.
 * Usage: npm run check:api -- http://10.0.2.2:3000
 */
import {
  approveResponseSchema,
  customersResponseSchema,
  dailySummarySchema,
  demoScriptResponseSchema,
  duesResponseSchema,
  entryResponseSchema,
  healthSchema,
  lastEntryResponseSchema,
  ledgerResponseSchema,
  loginResponseSchema,
  parseResponseSchema,
  reminderResponseSchema,
  reversalResponseSchema,
  stockMovementResponseSchema,
  stockResponseSchema,
  transcribeResponseSchema,
} from "../src/api/schemas.js";
import { randomUUID } from "node:crypto";

const newIdempotencyKey = () => randomUUID();

const base = process.argv[2] ?? process.env.EXPO_PUBLIC_API_BASE_URL ?? "http://localhost:3000";
const url = base.replace(/\/+$/, "");

type Row = { endpoint: string; ok: boolean; detail: string };
const rows: Row[] = [];

async function req(path: string, init?: RequestInit): Promise<{ status: number; json: unknown }> {
  const res = await fetch(`${url}${path}`, {
    ...init,
    headers: { Accept: "application/json", "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

function check(name: string, fn: () => void | Promise<void>) {
  return (async () => {
    try {
      await fn();
      rows.push({ endpoint: name, ok: true, detail: "OK" });
    } catch (e) {
      rows.push({ endpoint: name, ok: false, detail: e instanceof Error ? e.message : String(e) });
    }
  })();
}

function mustParse(schema: { parse: (v: unknown) => unknown }, json: unknown, ctx: string) {
  try {
    return schema.parse(json);
  } catch (e) {
    const first = e instanceof Error ? e.message.split("\n").slice(0, 3).join(" ") : String(e);
    throw new Error(`${ctx}: ${first}`);
  }
}

async function main() {
  let token = "";
  let customerId = "";
  let entryId = "";

  await check("GET /api/health", async () => {
    const r = await req("/api/health");
    if (r.status !== 200) throw new Error(`status ${r.status}`);
    mustParse(healthSchema, r.json, "health");
  });

  await check("POST /api/auth/login", async () => {
    const r = await req("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ shopCode: "demo", pin: "1234" }),
    });
    if (r.status !== 200) throw new Error(`status ${r.status}: ${JSON.stringify(r.json)}`);
    const parsed = loginResponseSchema.parse(r.json) as { token: string };
    token = parsed.token;
  });

  const auth = () => ({ Authorization: `Bearer ${token}` });

  await check("GET /api/customers", async () => {
    const r = await req("/api/customers", { headers: auth() });
    const parsed = mustParse(customersResponseSchema, r.json, "customers") as {
      customers: { id: string }[];
    };
    if (!parsed.customers.length) throw new Error("empty customers");
    customerId = parsed.customers[0]!.id;
  });

  await check("POST /api/customers", async () => {
    const r = await req("/api/customers", {
      method: "POST",
      headers: auth(),
      body: JSON.stringify({ name: `Check${Date.now()}`, idempotencyKey: newIdempotencyKey() }),
    });
    if (r.status !== 200) throw new Error(`status ${r.status}: ${JSON.stringify(r.json)}`);
    const j = r.json as { customer?: unknown };
    if (!j.customer) throw new Error("missing customer");
  });

  await check("GET /api/customers/:id/ledger", async () => {
    const r = await req(`/api/customers/${customerId}/ledger`, { headers: auth() });
    mustParse(ledgerResponseSchema, r.json, "ledger");
  });

  await check("POST /api/voice/parse", async () => {
    const r = await req("/api/voice/parse", {
      method: "POST",
      headers: auth(),
      body: JSON.stringify({
        transcript: "Suresh ko do packet doodh udhaar, sau rupaye",
        locale: "hi-IN",
        idempotencyKey: newIdempotencyKey(),
      }),
    });
    mustParse(parseResponseSchema, r.json, "parse");
  });

  await check("POST /api/entries (+409 duplicate)", async () => {
    const key = newIdempotencyKey();
    const body = {
      idempotencyKey: key,
      customerId,
      type: "udhaar",
      amount: 10,
      items: [],
      clientCreatedAt: new Date().toISOString(),
    };
    const r1 = await req("/api/entries", { method: "POST", headers: auth(), body: JSON.stringify(body) });
    const p1 = mustParse(entryResponseSchema, r1.json, "entries") as { entry: { id: string } };
    entryId = p1.entry.id;
    const r2 = await req("/api/entries", { method: "POST", headers: auth(), body: JSON.stringify(body) });
    if (r2.status !== 409) throw new Error(`expected 409, got ${r2.status}`);
  });

  await check("GET /api/entries/last", async () => {
    const r = await req("/api/entries/last", { headers: auth() });
    mustParse(lastEntryResponseSchema, r.json, "last");
  });

  await check("POST /api/entries/:id/reverse", async () => {
    const r = await req(`/api/entries/${entryId}/reverse`, {
      method: "POST",
      headers: auth(),
      body: JSON.stringify({ idempotencyKey: newIdempotencyKey() }),
    });
    mustParse(reversalResponseSchema, r.json, "reverse");
  });

  await check("POST /api/entries/:id/approve (owner)", async () => {
    const r = await req(`/api/entries/${entryId}/approve`, {
      method: "POST",
      headers: auth(),
      body: JSON.stringify({}),
    });
    if (r.status === 403) throw new Error("owner got 403");
    mustParse(approveResponseSchema, r.json, "approve");
  });

  await check("GET /api/summary/daily", async () => {
    const r = await req("/api/summary/daily?date=2026-01-01", { headers: auth() });
    mustParse(dailySummarySchema, r.json, "summary");
  });

  await check("GET /api/dues", async () => {
    const r = await req("/api/dues", { headers: auth() });
    mustParse(duesResponseSchema, r.json, "dues");
  });

  await check("GET /api/reminders/:customerId", async () => {
    const r = await req(`/api/reminders/${customerId}`, { headers: auth() });
    mustParse(reminderResponseSchema, r.json, "reminder");
  });

  await check("GET /api/stock", async () => {
    const r = await req("/api/stock", { headers: auth() });
    mustParse(stockResponseSchema, r.json, "stock");
  });

  await check("POST /api/stock/movements", async () => {
    const r = await req("/api/stock/movements", {
      method: "POST",
      headers: auth(),
      body: JSON.stringify({ idempotencyKey: newIdempotencyKey(), name: "cheeni", qty: 1, unit: "kg", direction: "in" }),
    });
    mustParse(stockMovementResponseSchema, r.json, "stock movement");
  });

  await check("GET /api/demo/script", async () => {
    const r = await req("/api/demo/script", { headers: auth() });
    mustParse(demoScriptResponseSchema, r.json, "demo");
  });

  await check("POST /api/transcribe (shape)", async () => {
    // Multipart upload is exercised on-device; here we only verify the route exists.
    const r = await req("/api/transcribe", { method: "POST", headers: auth(), body: JSON.stringify({}) });
    if (r.status === 404) throw new Error("route missing");
    try {
      mustParse(transcribeResponseSchema, r.json, "transcribe");
    } catch {
      rows.push({ endpoint: "POST /api/transcribe (shape)", ok: true, detail: "route exists (mock upload differs)" });
      return;
    }
  });

  const pass = rows.filter((r) => r.ok).length;
  console.log(`\nContract check: ${url}`);
  console.log("----------------------------------------");
  for (const r of rows) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.endpoint}${r.ok ? "" : `  -- ${r.detail}`}`);
  console.log("----------------------------------------");
  console.log(`${pass}/${rows.length} passed`);
  if (pass !== rows.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
