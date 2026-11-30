export const WISPR_DEFAULT_API_URL =
  "https://platform-api.wisprflow.ai/api/v1/dash/api";
export const WISPR_DEFAULT_LANGUAGES = "hi,en";
export const WISPR_DEFAULT_CONFIDENCE = 0.75;
export const WISPR_DEFAULT_TIMEOUT_MS = 10000;

export const TRANSCRIBE_MAX_BODY_BYTES = 3 * 1024 * 1024;
export const TRANSCRIBE_MAX_AUDIO_SECONDS = 20;
export const TRANSCRIBE_RATE_LIMIT = 20;
const TRANSCRIBE_RATE_WINDOW_MS = 60_000;

export type WisprConfig = {
  apiKey: string;
  apiUrl: string;
  languages: string[];
  assumedConfidence: number;
  timeoutMs: number;
};

type EnvLike = Partial<NodeJS.ProcessEnv> & Record<string, string | undefined>;

export function getWisprConfig(env: EnvLike = process.env): WisprConfig {
  const apiKey = (env.WISPR_API_KEY ?? "").trim();
  const apiUrl = (env.WISPR_API_URL ?? "").trim() || WISPR_DEFAULT_API_URL;
  const languages = ((env.WISPR_LANGUAGES ?? "").trim() || WISPR_DEFAULT_LANGUAGES)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const confRaw = (env.WISPR_ASSUMED_CONFIDENCE ?? "").trim();
  const timeoutRaw = (env.WISPR_TIMEOUT_MS ?? "").trim();
  const parsedConfidence = confRaw === "" ? NaN : Number(confRaw);
  const parsedTimeout = timeoutRaw === "" ? NaN : Number(timeoutRaw);
  return {
    apiKey,
    apiUrl,
    languages: languages.length ? languages : WISPR_DEFAULT_LANGUAGES.split(","),
    assumedConfidence: Number.isFinite(parsedConfidence)
      ? parsedConfidence
      : WISPR_DEFAULT_CONFIDENCE,
    timeoutMs:
      Number.isFinite(parsedTimeout) && parsedTimeout > 0
        ? Math.floor(parsedTimeout)
        : WISPR_DEFAULT_TIMEOUT_MS,
  };
}

export function wisprWarmupUrl(apiUrl: string): string {
  return apiUrl.replace(/\/api\/?$/, "/warmup_dash");
}

export type WisprResult = { text: string; detected_language?: string };

export class WisprError extends Error {
  code: string;
  constructor(code: string) {
    super(`wispr ${code}`);
    this.code = code;
  }
}

function toWisprErrorCode(status: number): string {
  if (status === 401) return "http_401";
  if (status === 429) return "http_429";
  if (status >= 500) return "http_5xx";
  return `http_${status}`;
}

export async function callWispr(
  audioBase64: string,
  opts: {
    apiKey?: string;
    apiUrl?: string;
    languages?: string[];
    timeoutMs?: number;
    fetchFn?: typeof fetch;
    env?: EnvLike;
  } = {}
): Promise<WisprResult> {
  const cfg = getWisprConfig(opts.env);
  const apiKey = opts.apiKey ?? cfg.apiKey;
  const apiUrl = opts.apiUrl ?? cfg.apiUrl;
  const languages = opts.languages ?? cfg.languages;
  const timeoutMs = opts.timeoutMs ?? cfg.timeoutMs;
  const fetchFn = opts.fetchFn ?? fetch;
  if (!apiKey) throw new WisprError("not_configured");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchFn(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ audio: audioBase64, language: languages }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new WisprError(toWisprErrorCode(res.status));
    const data: any = await res.json().catch(() => null);
    if (!data || typeof data.text !== "string") throw new WisprError("bad_response");
    return { text: data.text, detected_language: data.detected_language };
  } catch (err: any) {
    if (err instanceof WisprError) throw err;
    if (err?.name === "AbortError") throw new WisprError("timeout");
    throw new WisprError("network");
  } finally {
    clearTimeout(timer);
  }
}

export function fireWisprWarmup(opts: {
  apiKey?: string;
  apiUrl?: string;
  fetchFn?: typeof fetch;
  env?: EnvLike;
} = {}): void {
  const cfg = getWisprConfig(opts.env);
  const apiKey = opts.apiKey ?? cfg.apiKey;
  if (!apiKey) return;
  const fetchFn = opts.fetchFn ?? fetch;
  void fetchFn(wisprWarmupUrl(opts.apiUrl ?? cfg.apiUrl), { method: "GET" })
    .then(() => undefined)
    .catch(() => undefined);
}

export function base64ByteLength(b64: string): number {
  const clean = b64.replace(/\s/g, "");
  if (!clean) return 0;
  const pad = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  return Math.floor((clean.length * 3) / 4) - pad;
}

export function wavDurationSeconds(bytes: Uint8Array): number | null {
  if (bytes.length < 44) return null;
  const ascii = (at: number, len: number) =>
    String.fromCharCode(...bytes.subarray(at, at + len));
  if (ascii(0, 4) !== "RIFF" || ascii(8, 4) !== "WAVE") return null;
  if (ascii(12, 4) !== "fmt " || ascii(36, 4) !== "data") return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(20, true) !== 1) return null;
  const channels = view.getUint16(22, true);
  const sampleRate = view.getUint32(24, true);
  const bitsPerSample = view.getUint16(34, true);
  const dataLen = view.getUint32(40, true);
  if (
    channels < 1 || channels > 8 ||
    sampleRate < 1000 || sampleRate > 192000 ||
    ![8, 16, 24, 32].includes(bitsPerSample)
  ) return null;
  const bytesPerSec = (sampleRate * channels * bitsPerSample) / 8;
  if (bytesPerSec <= 0) return null;
  return dataLen / bytesPerSec;
}

const rateHits = new Map<string, number[]>();

export function checkTranscribeRateLimit(ip: string, now = Date.now()): boolean {
  const recent = (rateHits.get(ip) ?? []).filter((t) => now - t < TRANSCRIBE_RATE_WINDOW_MS);
  if (recent.length >= TRANSCRIBE_RATE_LIMIT) {
    rateHits.set(ip, recent);
    return false;
  }
  recent.push(now);
  rateHits.set(ip, recent);
  return true;
}

export function __resetTranscribeRateLimit(): void {
  rateHits.clear();
}

export type TranscribeOutcome = { status: number; body: Record<string, unknown> };

async function proxyToStt(
  sttUrl: string,
  sttKey: string,
  body: unknown,
  contentType: string,
  fetchFn: typeof fetch
): Promise<TranscribeOutcome> {
  try {
    const headers: Record<string, string> = { "content-type": contentType };
    if (sttKey) headers.Authorization = `Bearer ${sttKey}`;
    const upstream = await fetchFn(sttUrl, {
      method: "POST",
      headers,
      body: body as BodyInit,
    });
    if (!upstream.ok)
      return { status: 502, body: { error: "STT failed", fallback: "manual" } };
    const data: any = await upstream.json();
    return {
      status: 200,
      body: { transcript: data.text ?? "", provider: "stt", confidence: 0.85 },
    };
  } catch {
    return { status: 502, body: { error: "STT failed", fallback: "manual" } };
  }
}

export async function transcribeRequest(input: {
  contentType: string | null;
  body: Uint8Array;
  clientIp: string;
  env?: EnvLike;
  fetchFn?: typeof fetch;
  now?: number;
}): Promise<TranscribeOutcome> {
  const env = input.env ?? process.env;
  const fetchFn = input.fetchFn ?? fetch;
  if (!checkTranscribeRateLimit(input.clientIp, input.now ?? Date.now()))
    return { status: 429, body: { error: "rate_limited" } };
  if (input.body.length > TRANSCRIBE_MAX_BODY_BYTES)
    return { status: 413, body: { error: "audio too large", fallback: "manual" } };

  const isJson = (input.contentType ?? "").toLowerCase().includes("application/json");
  let parsed: any = null;
  if (isJson) {
    try {
      parsed = JSON.parse(Buffer.from(input.body).toString("utf8"));
    } catch {
      parsed = null;
    }
  }

  const sttUrl = (env.STT_API_URL ?? "").trim();
  const sttKey = (env.STT_API_KEY ?? "").trim();
  const notConfigured = () => ({
    status: 501 as const,
    body: { error: "STT not configured — use text box", fallback: "manual" },
  });

  if (parsed && typeof parsed.audio === "string" && parsed.audio.length > 0) {
    if (base64ByteLength(parsed.audio) > TRANSCRIBE_MAX_BODY_BYTES)
      return { status: 413, body: { error: "audio too large", fallback: "manual" } };
    let wavBytes: Uint8Array | null = null;
    try {
      wavBytes = new Uint8Array(Buffer.from(parsed.audio, "base64"));
    } catch {
      wavBytes = null;
    }
    if (wavBytes) {
      const seconds = wavDurationSeconds(wavBytes);
      if (seconds != null && seconds > TRANSCRIBE_MAX_AUDIO_SECONDS)
        return { status: 400, body: { error: "audio too long", fallback: "manual" } };
    }

    const cfg = getWisprConfig(env);
    let wisprError: string | null = null;
    if (cfg.apiKey) {
      try {
        const result = await callWispr(parsed.audio, {
          apiKey: cfg.apiKey,
          apiUrl: cfg.apiUrl,
          languages: Array.isArray(parsed.language) && parsed.language.length
            ? parsed.language.filter((l: any) => typeof l === "string")
            : cfg.languages,
          timeoutMs: cfg.timeoutMs,
          fetchFn,
          env,
        });
        return {
          status: 200,
          body: {
            transcript: result.text,
            provider: "wispr",
            detected_language: result.detected_language,
            confidence: cfg.assumedConfidence,
          },
        };
      } catch (err: any) {
        wisprError = err instanceof WisprError ? err.code : "network";
      }
    }
    if (!sttUrl) return notConfigured();
    const sttBody = wavBytes ?? input.body;
    const outcome = await proxyToStt(
      sttUrl, sttKey, sttBody, "audio/wav", fetchFn
    );
    if (wisprError && outcome.status === 200)
      return { status: 200, body: { ...outcome.body, wispr_error: wisprError } };
    if (wisprError && outcome.status !== 200)
      return { status: outcome.status, body: { ...outcome.body, wispr_error: wisprError } };
    return outcome;
  }

  if (!sttUrl) return notConfigured();
  return proxyToStt(
    sttUrl,
    sttKey,
    input.body,
    input.contentType || "application/octet-stream",
    fetchFn
  );
}
