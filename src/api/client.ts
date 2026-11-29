import { v4 as uuidv4 } from "uuid";

import { ApiError } from "./errors";
import {
  approveResponseSchema,
  customersResponseSchema,
  customerSchema,
  dailySummarySchema,
  demoScriptResponseSchema,
  duesResponseSchema,
  duplicateEntryBodySchema,
  entryResponseSchema,
  errorBodySchema,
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
  type ApproveResponse,
  type CustomersResponse,
  type Customer,
  type DailySummary,
  type DemoScriptResponse,
  type DuesResponse,
  type EntryResponse,
  type Health,
  type LastEntryResponse,
  type LedgerEntry,
  type LedgerResponse,
  type LoginResponse,
  type ParseResponse,
  type ReminderResponse,
  type ReversalResponse,
  type StockMovementResponse,
  type StockResponse,
  type TranscribeResponse,
} from "./schemas";

const TOKEN_KEY = "aawazkhata.auth.token";
const BASE_URL_KEY = "aawazkhata.server.url";

// Lazily loaded so the pure-Node contract checker (scripts/check-api.ts)
// never pulls React Native / Expo native modules into Node.
type StorageLike = {
  getItem(k: string): Promise<string | null>;
  setItem(k: string, v: string): Promise<void>;
  removeItem(k: string): Promise<void>;
};
let memoryStore: Record<string, string> = {};
const memoryStorage: StorageLike = {
  getItem: async (k) => memoryStore[k] ?? null,
  setItem: async (k, v) => {
    memoryStore[k] = v;
  },
  removeItem: async (k) => {
    delete memoryStore[k];
  },
};

async function asyncStorage(): Promise<StorageLike> {
  if (typeof window === "undefined" && typeof navigator === "undefined") {
    try {
      const mod = await import("expo-secure-store").catch(() => null);
      void mod;
    } catch {
      // ignore
    }
    return memoryStorage;
  }
  try {
    const mod = await import("@react-native-async-storage/async-storage");
    return (mod.default ?? mod) as unknown as StorageLike;
  } catch {
    return memoryStorage;
  }
}

async function secureGet(key: string): Promise<string | null> {
  try {
    const mod = await import("expo-secure-store");
    return await mod.getItemAsync(key);
  } catch {
    return memoryStorage.getItem(key);
  }
}

async function secureSet(key: string, value: string | null): Promise<void> {
  try {
    const mod = await import("expo-secure-store");
    if (value == null) await mod.deleteItemAsync(key);
    else await mod.setItemAsync(key, value);
    return;
  } catch {
    if (value == null) await memoryStorage.removeItem(key);
    else await memoryStorage.setItem(key, value);
  }
}

export const REQUEST_TIMEOUT_MS = 10_000;

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

function constantsHostUri(): string | undefined {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Constants = require("expo-constants").default;
    return Constants?.expoConfig?.hostUri as string | undefined;
  } catch {
    return undefined;
  }
}

export function defaultBaseUrl(): string {
  const fromEnv =
    typeof process !== "undefined" ? process.env.EXPO_PUBLIC_API_BASE_URL : undefined;
  if (fromEnv && fromEnv.trim().length > 0) return stripTrailingSlash(fromEnv.trim());
  const hostUri = constantsHostUri();
  if (hostUri) {
    const host = hostUri.split(":")[0];
    if (host) return `http://${host}:3000`;
  }
  return "http://10.0.2.2:3000";
}

export async function getBaseUrl(): Promise<string> {
  try {
    const store = await asyncStorage();
    const saved = await store.getItem(BASE_URL_KEY);
    if (saved && saved.trim().length > 0) return stripTrailingSlash(saved.trim());
  } catch {
    // storage unavailable: fall back to env
  }
  return defaultBaseUrl();
}

export async function setBaseUrl(url: string): Promise<void> {
  const store = await asyncStorage();
  await store.setItem(BASE_URL_KEY, stripTrailingSlash(url.trim()));
}

export async function getToken(): Promise<string | null> {
  try {
    return await secureGet(TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function setToken(token: string | null): Promise<void> {
  try {
    await secureSet(TOKEN_KEY, token);
  } catch {
    // secure store may be unavailable in some test environments
  }
}

export function newIdempotencyKey(): string {
  return uuidv4();
}

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH";
  body?: unknown;
  token?: string | null;
  baseUrl?: string;
  timeoutMs?: number;
  retryOnNetworkError?: boolean;
  formData?: FormData;
};

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.name === "AbortError" || controller.signal.aborted)
    ) {
      throw new ApiError("TIMEOUT", "Server se jawab nahi aaya (timeout).", {
        status: 0,
      });
    }
    throw new ApiError("NETWORK", "Server se jud nahi pa rahe.", {
      status: 0,
    });
  } finally {
    clearTimeout(timer);
  }
}

function toFormDataShim(fd: FormData): {
  body: BodyInit;
  headers: Record<string, string>;
} {
  return { body: fd as unknown as BodyInit, headers: {} };
}

export async function request<T>(
  path: string,
  parse: (json: unknown) => T,
  options: RequestOptions = {},
): Promise<T> {
  const {
    method = "GET",
    body,
    timeoutMs = REQUEST_TIMEOUT_MS,
    retryOnNetworkError = true,
  } = options;
  const base = stripTrailingSlash(options.baseUrl ?? (await getBaseUrl()));
  const token = options.token ?? (await getToken());
  const url = `${base}${path}`;

  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  let requestBody: BodyInit | undefined;
  if (options.formData) {
    const shim = toFormDataShim(options.formData);
    requestBody = shim.body;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    requestBody = JSON.stringify(body);
  }

  const attempt = async (): Promise<Response> =>
    fetchWithTimeout(url, { method, headers, body: requestBody }, timeoutMs);

  let res: Response;
  try {
    res = await attempt();
  } catch (err) {
    if (err instanceof ApiError && err.code === "NETWORK" && retryOnNetworkError) {
      await new Promise((r) => setTimeout(r, 500));
      res = await attempt();
    } else {
      throw err;
    }
  }

  if (res.status === 401) {
    await setToken(null);
    throw new ApiError("UNAUTHORIZED", "Session khatm ho gaya. Dobara login karein.", {
      status: 401,
    });
  }
  if (res.status === 403) {
    throw new ApiError("FORBIDDEN", "Yah anumati sirf malik ke paas hai.", {
      status: 403,
    });
  }
  if (res.status === 409) {
    let bodyJson: unknown = undefined;
    try {
      bodyJson = await res.json();
    } catch {
      bodyJson = undefined;
    }
    throw new ApiError("DUPLICATE", "Yah entry pehle se save hai.", {
      status: 409,
      body: bodyJson,
    });
  }
  if (res.status >= 500) {
    if (retryOnNetworkError) {
      await new Promise((r) => setTimeout(r, 500));
      try {
        res = await attempt();
      } catch (err) {
        throw err;
      }
      if (res.status >= 500) {
        throw new ApiError("SERVER", "Server me dikkat hai. Thodi der me koshish karein.", {
          status: res.status,
        });
      }
    } else {
      throw new ApiError("SERVER", "Server me dikkat hai. Thodi der me koshish karein.", {
        status: res.status,
      });
    }
  }
  if (!res.ok) {
    let serverCode: string | undefined;
    let message = `Request fail (${res.status}).`;
    try {
      const j = await res.json();
      const parsed = errorBodySchema.safeParse(j);
      if (parsed.success) {
        serverCode = parsed.data.error.code;
        message = parsed.data.error.message;
      }
    } catch {
      // non-JSON error body
    }
    throw new ApiError("SERVER", message, { status: res.status, serverCode });
  }

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new ApiError("VALIDATION", "Server ka jawab samajh nahi aaya.", {
      status: res.status,
    });
  }
  try {
    return parse(json);
  } catch (err) {
    console.warn(`[api] Zod validation failed for ${path}:`, err);
    throw new ApiError("VALIDATION", "Server ka jawab samajh nahi aaya.", {
      status: res.status,
      body: json,
    });
  }
}

function mustParse<T>(schema: { parse: (v: unknown) => T }, json: unknown): T {
  return schema.parse(json);
}

// ---- Endpoint wrappers (the ONLY place fetch is used) ----

export async function checkHealth(baseUrl?: string): Promise<Health> {
  return request("/api/health", (j) => mustParse(healthSchema, j), {
    baseUrl,
    token: null,
  });
}

export async function login(
  shopCode: string,
  pin: string,
  baseUrl?: string,
): Promise<LoginResponse> {
  const res = await request(
    "/api/auth/login",
    (j) => mustParse(loginResponseSchema, j),
    { method: "POST", body: { shopCode, pin }, token: null, baseUrl },
  );
  await setToken(res.token);
  return res;
}

export async function logout(): Promise<void> {
  await setToken(null);
}

export async function fetchCustomers(query = ""): Promise<CustomersResponse> {
  const q = query.trim();
  const path = q ? `/api/customers?query=${encodeURIComponent(q)}` : "/api/customers";
  return request(path, (j) => mustParse(customersResponseSchema, j));
}

export async function createCustomer(input: {
  name: string;
  phone?: string;
  hint?: string;
  creditLimit?: number;
}): Promise<Customer> {
  return createCustomerRaw(input);
}

export async function createCustomerRaw(input: {
  name: string;
  phone?: string;
  hint?: string;
  creditLimit?: number;
}): Promise<Customer> {
  return request("/api/customers", (j) => {
    const asObj = j as { customer?: unknown };
    if (asObj && typeof asObj === "object" && "customer" in asObj) {
      return customerSchema.parse((asObj as { customer: unknown }).customer);
    }
    return customerSchema.parse(j);
  }, { method: "POST", body: { ...input, idempotencyKey: newIdempotencyKey() } });
}

export async function patchCustomer(
  id: string,
  patch: { promiseDate?: string | null; creditLimit?: number; phone?: string },
): Promise<Customer> {
  return request(`/api/customers/${encodeURIComponent(id)}`, (j) => {
    const o = j as { customer?: unknown };
    if (o && typeof o === "object" && "customer" in o) {
      return customerSchema.parse(o.customer);
    }
    return customerSchema.parse(j);
  }, { method: "PATCH", body: patch });
}

export async function fetchLedger(customerId: string): Promise<LedgerResponse> {
  return request(`/api/customers/${encodeURIComponent(customerId)}/ledger`, (j) =>
    mustParse(ledgerResponseSchema, j),
  );
}

export async function parseVoice(input: {
  transcript: string;
  locale?: string;
  idempotencyKey?: string;
}): Promise<ParseResponse> {
  return request("/api/voice/parse", (j) => mustParse(parseResponseSchema, j), {
    method: "POST",
    body: {
      transcript: input.transcript,
      locale: input.locale ?? "hi-IN",
      idempotencyKey: input.idempotencyKey ?? newIdempotencyKey(),
    },
  });
}

export type CreateEntryInput = {
  idempotencyKey: string;
  customerId: string;
  type: "udhaar" | "jama";
  amount: number;
  items: { name: string; qty: number; unit: string }[];
  transcript?: string;
  confidence?: number;
  clientCreatedAt: string;
};

export async function createEntry(input: CreateEntryInput): Promise<EntryResponse> {
  try {
    return await request("/api/entries", (j) => mustParse(entryResponseSchema, j), {
      method: "POST",
      body: input,
    });
  } catch (err) {
    if (err instanceof ApiError && err.code === "DUPLICATE") {
      // 409 means "already saved": treat as success using the echoed body.
      const echoed = duplicateEntryBodySchema.safeParse(err.body);
      if (echoed.success) {
        return {
          entry: echoed.data.entry,
          balance: echoed.data.balance,
          spokenReply: echoed.data.spokenReply,
        };
      }
      // Some servers echo the plain entry response on 409.
      const plain = entryResponseSchema.safeParse(err.body);
      if (plain.success) return plain.data;
    }
    throw err;
  }
}

export async function reverseEntry(id: string): Promise<ReversalResponse> {
  return request(`/api/entries/${encodeURIComponent(id)}/reverse`, (j) =>
    mustParse(reversalResponseSchema, j),
  { method: "POST", body: { idempotencyKey: newIdempotencyKey() } });
}

export async function approveEntry(id: string): Promise<ApproveResponse> {
  return request(`/api/entries/${encodeURIComponent(id)}/approve`, (j) =>
    mustParse(approveResponseSchema, j),
  { method: "POST", body: {} });
}

export async function fetchLastEntry(): Promise<LastEntryResponse> {
  return request("/api/entries/last", (j) => mustParse(lastEntryResponseSchema, j));
}

export async function fetchDailySummary(date: string): Promise<DailySummary> {
  return request(`/api/summary/daily?date=${encodeURIComponent(date)}`, (j) =>
    mustParse(dailySummarySchema, j),
  );
}

export async function fetchDues(): Promise<DuesResponse> {
  return request("/api/dues", (j) => mustParse(duesResponseSchema, j));
}

export async function fetchReminder(customerId: string): Promise<ReminderResponse> {
  return request(`/api/reminders/${encodeURIComponent(customerId)}`, (j) =>
    mustParse(reminderResponseSchema, j),
  );
}

export async function fetchStock(): Promise<StockResponse> {
  return request("/api/stock", (j) => mustParse(stockResponseSchema, j));
}

export async function postStockMovement(input: {
  idempotencyKey: string;
  name: string;
  qty: number;
  unit: string;
  direction: "in" | "out";
}): Promise<StockMovementResponse> {
  return request("/api/stock/movements", (j) => mustParse(stockMovementResponseSchema, j), {
    method: "POST",
    body: input,
  });
}

export async function transcribeAudio(audioUri: string): Promise<TranscribeResponse> {
  const fd = new FormData();
  fd.append("audio", {
    uri: audioUri,
    name: "audio.m4a",
    type: "audio/m4a",
  } as unknown as Blob);
  return request("/api/transcribe", (j) => mustParse(transcribeResponseSchema, j), {
    method: "POST",
    formData: fd,
  });
}

export async function fetchDemoScript(): Promise<DemoScriptResponse> {
  return request("/api/demo/script", (j) => mustParse(demoScriptResponseSchema, j));
}

export type { LedgerEntry };
