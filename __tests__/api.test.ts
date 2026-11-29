import { ApiError } from "../src/api/errors";
import * as client from "../src/api/client";

const okJson = (data: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(data), { status }));

describe("api client", () => {
  beforeEach(() => {
    (global as unknown as { fetch: unknown }).fetch = jest.fn();
  });

  function mockFetch(impl: (...args: never[]) => Promise<Response>) {
    (global as Record<string, unknown>).fetch = jest.fn(impl) as unknown as typeof fetch;
  }

  test("success parses health", async () => {
    mockFetch(() => okJson({ ok: true, version: "1.0" }));
    await expect(client.checkHealth("http://x")).resolves.toEqual({ ok: true, version: "1.0" });
  });

  test("401 clears token and throws UNAUTHORIZED", async () => {
    mockFetch(() => okJson({ error: { code: "X", message: "no" } }, 401));
    await expect(client.fetchCustomers("")).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  test("409 duplicate treated as success for createEntry", async () => {
    const entry = {
      id: "e1", type: "udhaar", amount: 100, items: [], status: "saved",
      createdAt: new Date().toISOString(), createdBy: "owner",
    };
    let calls = 0;
    mockFetch(() => {
      calls += 1;
      return okJson({
        error: { code: "DUPLICATE", message: "Already" },
        entry, balance: 200, spokenReply: "Save ho gaya.",
      }, 409);
    });
    const res = await client.createEntry({
      idempotencyKey: "k1", customerId: "c1", type: "udhaar", amount: 100,
      items: [], clientCreatedAt: new Date().toISOString(),
    });
    expect(res.balance).toBe(200);
    expect(calls).toBe(1);
  });

  test("timeout becomes TIMEOUT error", async () => {
    mockFetch(() => new Promise<Response>((_, rej) => {
      const e = new Error("aborted");
      e.name = "AbortError";
      setTimeout(() => rej(e), 5);
    }));
    await expect(
      client.request("/api/health", (j) => j, { baseUrl: "http://x", token: null, timeoutMs: 20, retryOnNetworkError: false }),
    ).rejects.toMatchObject({ code: "TIMEOUT" });
  });

  test("invalid shape becomes VALIDATION error, never throws raw", async () => {
    mockFetch(() => okJson({ ok: "yes" }));
    const err = await client.checkHealth("http://x").catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe("VALIDATION");
  });

  test("network failure retries once then throws NETWORK", async () => {
    let calls = 0;
    mockFetch(() => {
      calls += 1;
      return Promise.reject(new TypeError("fetch failed"));
    });
    await expect(
      client.request("/api/health", (j) => j, { baseUrl: "http://x", token: null, timeoutMs: 1000 }),
    ).rejects.toMatchObject({ code: "NETWORK" });
    expect(calls).toBe(2);
  });
});
