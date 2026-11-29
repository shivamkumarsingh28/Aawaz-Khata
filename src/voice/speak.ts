import * as Speech from "expo-speech";

let stopped = false;

export async function speakHindi(text: string): Promise<void> {
  stopped = false;
  try {
    const speaking = await Speech.isSpeakingAsync();
    if (speaking) await Speech.stop();
  } catch {
    // ignore
  }
  if (!text.trim()) return;
  await new Promise<void>((resolve) => {
    Speech.speak(text, {
      language: "hi-IN",
      rate: 0.95,
      pitch: 1.0,
      onDone: () => resolve(),
      onStopped: () => resolve(),
      onError: () => resolve(),
    });
  });
}

export async function stopSpeaking(): Promise<void> {
  stopped = true;
  try {
    await Speech.stop();
  } catch {
    // ignore
  }
}

export function wasStopRequested(): boolean {
  return stopped;
}

const YES_WORDS = ["haan", "han", "sahi", "theek", "thik", "yes", "ok", "confirm", "karo", "kar do"];
const NO_WORDS = ["nahi", "naheen", "galat", "no", "ruko", "mat karo"];

export function interpretYesNo(transcript: string): "yes" | "no" | null {
  const raw = transcript.toLowerCase().trim();
  // "don't know" phrases contain "nahi" but are not answers.
  if (/(pata|malum|maalum)\s+nahi(n)?\b/.test(raw)) return null;
  const t = ` ${raw} `;
  const has = (words: string[]) => words.some((w) => t.includes(` ${w} `) || t.includes(` ${w},`) || t.startsWith(`${w} `) || t.endsWith(` ${w}`) || t.trim() === w);
  const hasNo = has(NO_WORDS);
  const hasYes = has(YES_WORDS);
  if (hasNo && !hasYes) return "no";
  if (hasYes && !hasNo) return "yes";
  return null;
}
