import { blobToBase64, convertBlobTo16kWav } from "./wav";

export type WisprRecorderEvents = {
  onLevel?: (level: number) => void;
  onStop?: (reason: "silence" | "timeout" | "manual") => void;
};

const SILENCE_RMS = 0.02;
const SILENCE_MS = 1500;
const MAX_MS = 15000;

let activeStop: (() => void) | null = null;

export function stopActiveWisprRecording(): void {
  try {
    activeStop?.();
  } catch {
    /* ignore */
  }
}

export async function recordWisprUtterance(
  events: WisprRecorderEvents = {}
): Promise<{ base64: string; speechDetected: boolean }> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const audioCtx = new AudioContext();
  const source = audioCtx.createMediaStreamSource(stream);
  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 2048;
  source.connect(analyser);

  const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
    ? "audio/webm;codecs=opus"
    : MediaRecorder.isTypeSupported("audio/webm")
      ? "audio/webm"
      : "";
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const data = new Float32Array(analyser.fftSize);
  let speechDetected = false;
  let lastSpeechAt = Date.now();
  const startedAt = Date.now();
  let timer: ReturnType<typeof setInterval> | null = null;

  const cleanup = () => {
    if (timer) clearInterval(timer);
    timer = null;
    try {
      source.disconnect();
    } catch {
      /* ignore */
    }
    try {
      void audioCtx.close();
    } catch {
      /* ignore */
    }
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        /* ignore */
      }
    }
  };

  const stopped = new Promise<"silence" | "timeout" | "manual">((resolve) => {
    const stopRecorder = () => {
      try {
        recorder.stop();
      } catch {
        /* ignore */
      }
    };
    activeStop = stopRecorder;
    timer = setInterval(() => {
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
      const rms = Math.sqrt(sum / data.length);
      events.onLevel?.(Math.min(1, rms * 4));
      if (rms > SILENCE_RMS) {
        speechDetected = true;
        lastSpeechAt = Date.now();
      }
      if (speechDetected && Date.now() - lastSpeechAt >= SILENCE_MS) {
        clearInterval(timer!);
        timer = null;
        stopRecorder();
      } else if (Date.now() - startedAt >= MAX_MS) {
        clearInterval(timer!);
        timer = null;
        stopRecorder();
      }
    }, 100);
    recorder.onstop = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      resolve(speechDetected ? "silence" : "manual");
    };
  });

  recorder.start(250);
  const reason = await stopped;
  activeStop = null;
  cleanup();
  events.onStop?.(reason);
  if (!speechDetected) return { base64: "", speechDetected: false };
  const webm = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
  const wav = await convertBlobTo16kWav(webm);
  return { base64: await blobToBase64(wav), speechDetected: true };
}
