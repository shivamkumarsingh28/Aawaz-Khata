import type { ParseResponse } from "../api/schemas";

export type VoiceState =
  | "idle"
  | "listening"
  | "transcribing"
  | "parsing"
  | "disambiguating"
  | "confirming"
  | "saving"
  | "speaking"
  | "error";

export type VoiceContext = {
  state: VoiceState;
  transcript: string;
  interimTranscript: string;
  confidence: number | null;
  /** Consecutive low-confidence / unknown failures (resets on success). */
  failures: number;
  /** Follow-up attempts for missing customer/amount (max 2, then keypad). */
  followUps: number;
  parse: ParseResponse | null;
  selectedCustomerId: string | null;
  selectedAmount: number | null;
  /** Pending confirmed entry awaiting save (offline-capable). */
  pendingEntry: {
    idempotencyKey: string;
    customerId: string;
    type: "udhaar" | "jama";
    amount: number;
    items: { name: string; qty: number; unit: string }[];
    transcript: string;
    confidence: number;
  } | null;
  lastSaved: {
    entryId: string;
    balance: number;
    spokenReply: string;
    undoUntil: number;
  } | null;
  notice: string | null;
  error: string | null;
  needsKeypad: boolean;
  infoMessage: string | null;
};

export const initialVoiceContext: VoiceContext = {
  state: "idle",
  transcript: "",
  interimTranscript: "",
  confidence: null,
  failures: 0,
  followUps: 0,
  parse: null,
  selectedCustomerId: null,
  selectedAmount: null,
  pendingEntry: null,
  lastSaved: null,
  notice: null,
  error: null,
  needsKeypad: false,
  infoMessage: null,
};

export type VoiceEvent =
  | { type: "START_LISTENING" }
  | { type: "INTERIM"; transcript: string }
  | { type: "FINAL"; transcript: string; confidence: number }
  | { type: "STT_UNAVAILABLE" }
  | { type: "TRANSCRIBE_DONE"; transcript: string; confidence: number }
  | { type: "PARSE_STARTED" }
  | { type: "PARSE_DONE"; parse: ParseResponse }
  | { type: "PARSE_FAILED"; error: string }
  | { type: "SELECT_CUSTOMER"; customerId: string }
  | { type: "SELECT_AMOUNT"; amount: number }
  | { type: "ANSWER_YES" }
  | { type: "ANSWER_NO" }
  | { type: "CONFIRM" }
  | { type: "SAVE_STARTED" }
  | { type: "SAVE_DONE"; entryId: string; balance: number; spokenReply: string }
  | { type: "SAVE_FAILED"; error: string }
  | { type: "UNDO_ELAPSED" }
  | { type: "QUERY_RESULT"; message: string }
  | { type: "LOW_CONFIDENCE" }
  | { type: "NEED_KEYPAD" }
  | { type: "INFO"; message: string }
  | { type: "ERROR"; error: string }
  | { type: "CANCEL" }
  | { type: "RESET" };

export const LOW_CONFIDENCE_THRESHOLD = 0.6;
export const MAX_FAILURES_BEFORE_KEYPAD = 2;
export const MAX_FOLLOWUPS = 2;

export function isLowQualityTranscript(
  transcript: string,
  confidence: number | null,
  intent: ParseResponse["intent"] | null,
): boolean {
  if (intent === "unknown") return true;
  if (transcript.trim().split(/\s+/).filter(Boolean).length < 2) return true;
  if (confidence != null && confidence >= 0 && confidence < LOW_CONFIDENCE_THRESHOLD)
    return true;
  return false;
}

/** Next state purely from a parse response (testable): confirm / disambiguate / keypad / save. */
export function nextStepAfterParse(parse: ParseResponse): VoiceState {
  if (parse.intent === "unknown") return "error";
  if (
    parse.intent === "balance_query" ||
    parse.intent === "daily_summary" ||
    parse.intent === "undo" ||
    parse.intent === "stock_in"
  ) {
    return "saving";
  }
  if (parse.missing.length > 0) return "listening";
  if (parse.customerMatches.length > 1) return "disambiguating";
  if (parse.customerMatches.length === 0 && parse.newCustomerName) return "confirming";
  if (parse.amountOptions && parse.amountOptions.length > 0 && parse.amount == null)
    return "confirming";
  return "confirming";
}

export function voiceReducer(ctx: VoiceContext, event: VoiceEvent): VoiceContext {
  switch (event.type) {
    case "RESET":
      return { ...initialVoiceContext };
    case "CANCEL":
      return {
        ...ctx,
        state: "idle",
        interimTranscript: "",
        error: null,
        notice: "रद्द किया गया",
        needsKeypad: false,
      };
    case "START_LISTENING":
      return {
        ...ctx,
        state: "listening",
        interimTranscript: "",
        notice: "सुन रहा हूँ…",
        error: null,
      };
    case "INTERIM":
      return { ...ctx, interimTranscript: event.transcript };
    case "FINAL":
      return {
        ...ctx,
        state: "transcribing",
        transcript: event.transcript,
        confidence: event.confidence,
      };
    case "STT_UNAVAILABLE":
      return { ...ctx, state: "transcribing", notice: "रिकॉर्ड करके भेज रहे हैं…" };
    case "TRANSCRIBE_DONE":
      return {
        ...ctx,
        state: "parsing",
        transcript: event.transcript,
        confidence: event.confidence,
      };
    case "PARSE_STARTED":
      return { ...ctx, state: "parsing", error: null };
    case "PARSE_DONE": {
      const parse = event.parse;
      if (isLowQualityTranscript(ctx.transcript, ctx.confidence, parse.intent)) {
        const failures = ctx.failures + 1;
        return {
          ...ctx,
          parse,
          failures,
          state: failures >= MAX_FAILURES_BEFORE_KEYPAD ? "error" : "listening",
          notice: "आवाज़ साफ़ नहीं आई, फिर से बोलिए",
          needsKeypad: failures >= MAX_FAILURES_BEFORE_KEYPAD,
          error: failures >= MAX_FAILURES_BEFORE_KEYPAD ? "keypad" : null,
        };
      }
      if (parse.missing.length > 0) {
        const followUps = ctx.followUps + 1;
        const exhausted = followUps > MAX_FOLLOWUPS;
        return {
          ...ctx,
          parse,
          followUps,
          failures: 0,
          state: exhausted ? "error" : "listening",
          needsKeypad: exhausted,
          error: exhausted ? "keypad" : null,
          notice: parse.missing.includes("customer")
            ? "Kiska khata?"
            : "Kitne rupaye?",
        };
      }
      if (parse.intent === "unknown") {
        const failures = ctx.failures + 1;
        return {
          ...ctx,
          parse,
          failures,
          state: failures >= MAX_FAILURES_BEFORE_KEYPAD ? "error" : "listening",
          needsKeypad: failures >= MAX_FAILURES_BEFORE_KEYPAD,
          error: failures >= MAX_FAILURES_BEFORE_KEYPAD ? "keypad" : null,
          notice: "आवाज़ साफ़ नहीं आई, फिर से बोलिए",
        };
      }
      if (parse.customerMatches.length > 1) {
        return {
          ...ctx,
          parse,
          failures: 0,
          followUps: 0,
          state: "disambiguating",
          notice: null,
        };
      }
      return {
        ...ctx,
        parse,
        failures: 0,
        followUps: 0,
        state: "confirming",
        selectedCustomerId: parse.customerMatches[0]?.id ?? null,
        selectedAmount: parse.amount,
        error: null,
      };
    }
    case "PARSE_FAILED":
      return { ...ctx, state: "error", error: event.error };
    case "SELECT_CUSTOMER":
      return {
        ...ctx,
        selectedCustomerId: event.customerId,
        state:
          ctx.parse &&
          (ctx.parse.missing.includes("amount") ||
            (ctx.parse.amountOptions && ctx.parse.amount == null))
            ? "confirming"
            : ctx.state === "disambiguating"
              ? "confirming"
              : ctx.state,
      };
    case "SELECT_AMOUNT":
      return { ...ctx, selectedAmount: event.amount, state: "confirming" };
    case "ANSWER_YES":
    case "CONFIRM":
      return { ...ctx, state: "saving", error: null };
    case "ANSWER_NO":
      return {
        ...ctx,
        state: "listening",
        notice: "Dobara bolein",
        parse: null,
        selectedCustomerId: null,
        selectedAmount: null,
      };
    case "SAVE_STARTED":
      return { ...ctx, state: "saving", error: null };
    case "SAVE_DONE":
      return {
        ...ctx,
        state: "speaking",
        failures: 0,
        followUps: 0,
        pendingEntry: null,
        lastSaved: {
          entryId: event.entryId,
          balance: event.balance,
          spokenReply: event.spokenReply,
          undoUntil: Date.now() + 5000,
        },
        notice: null,
      };
    case "SAVE_FAILED":
      return { ...ctx, state: "error", error: event.error };
    case "UNDO_ELAPSED":
      return { ...ctx, lastSaved: null, state: "idle" };
    case "QUERY_RESULT":
      return { ...ctx, state: "speaking", infoMessage: event.message, failures: 0 };
    case "LOW_CONFIDENCE": {
      const failures = ctx.failures + 1;
      return {
        ...ctx,
        failures,
        state: failures >= MAX_FAILURES_BEFORE_KEYPAD ? "error" : "listening",
        needsKeypad: failures >= MAX_FAILURES_BEFORE_KEYPAD,
        error: failures >= MAX_FAILURES_BEFORE_KEYPAD ? "keypad" : null,
        notice: "आवाज़ साफ़ नहीं आई, फिर से बोलिए",
      };
    }
    case "NEED_KEYPAD":
      return { ...ctx, state: "error", error: "keypad", needsKeypad: true };
    case "INFO":
      return { ...ctx, infoMessage: event.message };
    case "ERROR":
      return { ...ctx, state: "error", error: event.error };
    default:
      return ctx;
  }
}
