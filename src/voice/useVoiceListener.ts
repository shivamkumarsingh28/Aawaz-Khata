import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from "expo-speech-recognition";

export type ListenOptions = {
  locale?: string;
  interimResults?: boolean;
  maxDurationMs?: number;
  silenceMs?: number;
};

const LISTEN_TIMEOUT_MS = 15_000;

/**
 * Thin wrapper over expo-speech-recognition: permission, start/stop,
 * interim + final results, 15s max, and an explicit unavailable signal
 * so the caller can fall back to expo-audio recording + /api/transcribe.
 */
export function useVoiceListener() {
  const [interim, setInterim] = useState("");
  const [listening, setListening] = useState(false);
  const [available, setAvailable] = useState<boolean | null>(null);
  const finalRef = useRef<{ transcript: string; confidence: number } | null>(null);
  const resolveRef = useRef<((v: { transcript: string; confidence: number }) => void) | null>(null);
  const rejectRef = useRef<((e: Error) => void) | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useSpeechRecognitionEvent("result", (event) => {
    const first = event.results?.[0];
    if (!first) return;
    if (event.isFinal) {
      finalRef.current = {
        transcript: first.transcript,
        confidence: typeof first.confidence === "number" ? first.confidence : -1,
      };
      finishOk();
    } else {
      setInterim(first.transcript);
    }
  });

  useSpeechRecognitionEvent("error", (event) => {
    const code = event.error;
    if (code === "aborted") return;
    finishErr(new Error(`speech:${code} ${event.message ?? ""}`.trim()));
  });

  useSpeechRecognitionEvent("end", () => {
    if (finalRef.current) finishOk();
  });

  function clearTimer() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }

  function finishOk() {
    clearTimer();
    setListening(false);
    const r = resolveRef.current;
    resolveRef.current = null;
    rejectRef.current = null;
    try {
      ExpoSpeechRecognitionModule.stop();
    } catch {
      // already stopped
    }
    if (r && finalRef.current) r(finalRef.current);
  }

  function finishErr(e: Error) {
    clearTimer();
    setListening(false);
    const rej = rejectRef.current;
    resolveRef.current = null;
    rejectRef.current = null;
    try {
      ExpoSpeechRecognitionModule.stop();
    } catch {
      // ignore
    }
    if (rej) rej(e);
  }

  useEffect(
    () => () => {
      clearTimer();
      try {
        ExpoSpeechRecognitionModule.abort();
      } catch {
        // ignore
      }
    },
    [],
  );

  async function ensurePermission(): Promise<boolean> {
    try {
      const res = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      return !!res.granted;
    } catch {
      return false;
    }
  }

  function recognitionSupported(): boolean {
    try {
      if (Platform.OS === "web") return true;
      return ExpoSpeechRecognitionModule.isRecognitionAvailable();
    } catch {
      return false;
    }
  }

  async function listen(
    opts: ListenOptions = {},
  ): Promise<{ transcript: string; confidence: number }> {
    const granted = await ensurePermission();
    if (!granted) throw new Error("mic-denied");
    if (!recognitionSupported()) throw new Error("stt-unavailable");

    finalRef.current = null;
    setInterim("");
    setListening(true);

    return new Promise((resolve, reject) => {
      resolveRef.current = resolve;
      rejectRef.current = reject;
      timerRef.current = setTimeout(() => {
        if (finalRef.current) finishOk();
        else finishErr(new Error("speech:speech-timeout no speech"));
      }, opts.maxDurationMs ?? LISTEN_TIMEOUT_MS);
      try {
        ExpoSpeechRecognitionModule.start({
          lang: opts.locale ?? "hi-IN",
          interimResults: opts.interimResults ?? true,
          maxAlternatives: 3,
          addsPunctuation: true,
        });
      } catch (e) {
        finishErr(e instanceof Error ? e : new Error("stt-unavailable"));
      }
    });
  }

  function stop() {
    try {
      ExpoSpeechRecognitionModule.stop();
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    setAvailable(recognitionSupported());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { interim, listening, available, listen, stop };
}
