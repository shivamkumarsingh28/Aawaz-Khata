import { describe, expect, it, vi } from "vitest";

async function readWavBytes(blob: Blob): Promise<{ view: DataView; bytes: Uint8Array }> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  return { view: new DataView(buf), bytes };
}

describe("wav encoder", () => {
  it("writes a correct 44-byte header for 16 kHz mono PCM16", async () => {
    const { encodeWavPcm16Mono } = await import("./audio/wav");
    const samples = new Float32Array(16000);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.sin(i / 100);
    const blob = encodeWavPcm16Mono(samples, 16000);
    expect(blob.type).toBe("audio/wav");
    expect(blob.size).toBe(44 + 16000 * 2);
    const { view } = await readWavBytes(blob);
    const str = (at: number, len: number) =>
      Array.from({ length: len }, (_, i) => String.fromCharCode(view.getUint8(at + i))).join("");
    expect(str(0, 4)).toBe("RIFF");
    expect(str(8, 4)).toBe("WAVE");
    expect(str(12, 4)).toBe("fmt ");
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(16000);
    expect(view.getUint16(32, true)).toBe(2);
    expect(view.getUint16(34, true)).toBe(16);
    expect(str(36, 4)).toBe("data");
    expect(view.getUint32(40, true)).toBe(16000 * 2);
    expect(view.getUint32(4, true)).toBe(36 + 16000 * 2);
  });

  it("clamps samples to [-1, 1]", async () => {
    const { encodeWavPcm16Mono } = await import("./audio/wav");
    const blob = encodeWavPcm16Mono(new Float32Array([2, -2, 0]), 16000);
    const { view } = await readWavBytes(blob);
    expect(view.getInt16(44, true)).toBe(32767);
    expect(view.getInt16(46, true)).toBe(-32768);
    expect(view.getInt16(48, true)).toBe(0);
  });

  it("blobToBase64 round-trips base64", async () => {
    const { blobToBase64 } = await import("./audio/wav");
    const wavBytes = Buffer.from("RIFF....WAVEfmt data");
    const blob = new Blob([new Uint8Array(wavBytes)], { type: "audio/wav" });
    const b64 = await blobToBase64(blob);
    expect(Buffer.from(b64, "base64").toString()).toBe("RIFF....WAVEfmt data");
  });

  it("convertBlobTo16kWav decodes and resamples (mocked WebAudio)", async () => {
    vi.stubGlobal("window", {});
    const fakeChannel = new Float32Array(32000).fill(0.5);
    const fakeRendered = { getChannelData: () => fakeChannel, length: fakeChannel.length };
    (globalThis as any).OfflineAudioContext = class {
      constructor(
        public channels: number,
        public length: number,
        public rate: number
      ) {}
      createBufferSource() {
        return { buffer: null as any, connect() {}, start() {} };
      }
      async startRendering() {
        return fakeRendered;
      }
    };
    (globalThis as any).window = {
      AudioContext: class {
        async decodeAudioData() {
          return { length: 96000, sampleRate: 48000 };
        }
        async close() {}
      },
    };
    const { convertBlobTo16kWav } = await import("./audio/wav");
    const out = await convertBlobTo16kWav(new Blob(["x"], { type: "audio/webm" }));
    expect(out.type).toBe("audio/wav");
    // 96000 frames @ 48 kHz resampled to 16 kHz -> 32000 frames.
    expect(out.size).toBe(44 + 32000 * 2);
    vi.unstubAllGlobals();
  });
});
