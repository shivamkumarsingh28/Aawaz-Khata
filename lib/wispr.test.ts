import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  __resetTranscribeRateLimit,
  base64ByteLength,
  callWispr,
  getWisprConfig,
  transcribeRequest,
  wavDurationSeconds,
  WisprError,
  WISPR_DEFAULT_CONFIDENCE,
} from "./wispr";

function wavBase64(seconds: number, sampleRate = 16000): string {
  const samples = Math.floor(seconds * sampleRate);
  const buf = Buffer.alloc(44 + samples * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + samples * 2, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(samples * 2, 40);
  return buf.toString("base64");
}

const envWithWispr = {
  WISPR_API_KEY: "k",
  WISPR_API_URL: "https://example.invalid/api",
  WISPR_LANGUAGES: "hi,en",
  WISPR_ASSUMED_CONFIDENCE: "0.75",
  WISPR_TIMEOUT_MS: "10000",
};

describe("wispr config", () => {
  it("stays below the 0.8 auto-save threshold by default", () => {
    expect(getWisprConfig({}).assumedConfidence).toBe(WISPR_DEFAULT_CONFIDENCE);
    expect(WISPR_DEFAULT_CONFIDENCE).toBeLessThan(0.8);
  });
});

describe("callWispr", () => {
  it("sends Bearer auth, correct URL and body, maps text", async () => {
    const fetchFn: any = vi.fn(async () => ({
      ok: true,
      json: async () => ({ text: "Suresh ko sau", detected_language: "hi" }),
    }));
    const out = await callWispr("QUJD", {
      apiKey: "secret",
      apiUrl: "https://example.invalid/w",
      languages: ["hi", "en"],
      timeoutMs: 1000,
      fetchFn,
      env: {},
    });
    expect(out).toEqual({ text: "Suresh ko sau", detected_language: "hi" });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe("https://example.invalid/w");
    expect(init.headers.Authorization).toBe("Bearer secret");
    expect(JSON.parse(init.body)).toEqual({ audio: "QUJD", language: ["hi", "en"] });
  });

  it("maps 401, 429, timeout and network to safe codes without leaking the key", async () => {
    const bad401: any = async () => ({ ok: false, status: 401 });
    await expect(callWispr("a", { apiKey: "sekret-key", fetchFn: bad401, env: {} })).rejects.toMatchObject({ code: "http_401" });
    const bad429: any = async () => ({ ok: false, status: 429 });
    await expect(callWispr("a", { apiKey: "x", fetchFn: bad429, env: {} })).rejects.toMatchObject({ code: "http_429" });
    const hanging: any = (_u: string, init: any) =>
      new Promise((_res, rej) => {
        init.signal?.addEventListener("abort", () => {
          const e: any = new Error("aborted");
          e.name = "AbortError";
          rej(e);
        });
      });
    await expect(
      callWispr("a", { apiKey: "shhh", timeoutMs: 20, fetchFn: hanging, env: {} })
    ).rejects.toMatchObject({ code: "timeout" });
    const down: any = async () => {
      throw new Error("boom");
    };
    try {
      await callWispr("a", { apiKey: "super-secret", fetchFn: down, env: {} });
      expect.unreachable();
    } catch (err: any) {
      expect(err).toBeInstanceOf(WisprError);
      expect(err.code).toBe("network");
      expect(String(err.message)).not.toContain("super-secret");
      expect(String(err.stack ?? "")).not.toContain("super-secret");
    }
  });
});

describe("provider ladder", () => {
  beforeEach(() => __resetTranscribeRateLimit());

  it("(no keys) returns the existing 501", async () => {
    const out = await transcribeRequest({
      contentType: "application/json",
      body: Buffer.from(JSON.stringify({ audio: wavBase64(1) })),
      clientIp: "1.1.1.1",
      env: {},
    });
    expect(out.status).toBe(501);
    expect(out.body).toEqual({ error: "STT not configured — use text box", fallback: "manual" });
  });

  it("(wispr ok) returns provider wispr", async () => {
    const fetchFn: any = async () => ({
      ok: true,
      json: async () => ({ text: "hello", detected_language: "hi" }),
    });
    const out = await transcribeRequest({
      contentType: "application/json",
      body: Buffer.from(JSON.stringify({ audio: wavBase64(1) })),
      clientIp: "1.1.1.2",
      env: envWithWispr,
      fetchFn,
    });
    expect(out.status).toBe(200);
    expect(out.body).toMatchObject({ transcript: "hello", provider: "wispr", confidence: 0.75 });
  });

  it("(wispr fails + STT set) falls back to stt with safe code", async () => {
    let n = 0;
    const fetchFn: any = async (url: string) => {
      n++;
      if (String(url).includes("example.invalid")) return { ok: false, status: 429 };
      return { ok: true, json: async () => ({ text: "legacy hello" }) };
    };
    const out = await transcribeRequest({
      contentType: "application/json",
      body: Buffer.from(JSON.stringify({ audio: wavBase64(1) })),
      clientIp: "1.1.1.3",
      env: { ...envWithWispr, STT_API_URL: "https://stt.invalid/x" },
      fetchFn,
    });
    expect(n).toBe(2);
    expect(out.status).toBe(200);
    expect(out.body).toMatchObject({ transcript: "legacy hello", provider: "stt", wispr_error: "http_429" });
  });

  it("(wispr fails + no STT) returns 501", async () => {
    const fetchFn: any = async () => ({ ok: false, status: 500 });
    const out = await transcribeRequest({
      contentType: "application/json",
      body: Buffer.from(JSON.stringify({ audio: wavBase64(1) })),
      clientIp: "1.1.1.4",
      env: envWithWispr,
      fetchFn,
    });
    expect(out.status).toBe(501);
  });

  it("legacy raw-audio path still proxies when configured", async () => {
    const fetchFn: any = async () => ({ ok: true, json: async () => ({ text: "raw ok" }) });
    const out = await transcribeRequest({
      contentType: "audio/webm",
      body: Buffer.from("raw-bytes"),
      clientIp: "1.1.1.5",
      env: { STT_API_URL: "https://stt.invalid/x", STT_API_KEY: "k" },
      fetchFn,
    });
    expect(out).toEqual({
      status: 200,
      body: { transcript: "raw ok", provider: "stt", confidence: 0.85 },
    });
  });
});

describe("guards", () => {
  beforeEach(() => __resetTranscribeRateLimit());

  it("rejects oversized bodies with 413", async () => {
    const out = await transcribeRequest({
      contentType: "audio/webm",
      body: Buffer.alloc(3 * 1024 * 1024 + 1),
      clientIp: "9.9.9.9",
      env: {},
    });
    expect(out.status).toBe(413);
  });

  it("rejects too-long audio with 400", async () => {
    const out = await transcribeRequest({
      contentType: "application/json",
      body: Buffer.from(JSON.stringify({ audio: wavBase64(21) })),
      clientIp: "9.9.9.8",
      env: {},
    });
    expect(out.status).toBe(400);
    expect(out.body).toMatchObject({ error: "audio too long" });
  });

  it("rate limits the 21st request in a minute with 429", async () => {
    let last = { status: 0, body: {} as any };
    for (let i = 0; i < 21; i++) {
      last = await transcribeRequest({
        contentType: "audio/webm",
        body: Buffer.from("x"),
        clientIp: "9.9.9.7",
        env: {},
        now: 1_000_000,
      });
    }
    expect(last.status).toBe(429);
    expect(last.body).toEqual({ error: "rate_limited" });
  });
});

describe("wav helpers", () => {
  it("estimates duration from the WAV header", () => {
    const bytes = new Uint8Array(Buffer.from(wavBase64(2), "base64"));
    expect(wavDurationSeconds(bytes)).toBeCloseTo(2, 5);
    expect(base64ByteLength(wavBase64(1))).toBeGreaterThan(44);
  });
});
