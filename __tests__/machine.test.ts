import { interpretYesNo } from "../src/voice/speak";
import {
  initialVoiceContext,
  isLowQualityTranscript,
  nextStepAfterParse,
  voiceReducer,
  type VoiceContext,
} from "../src/voice/machine";
import type { ParseResponse } from "../src/api/schemas";

function baseParse(over: Partial<ParseResponse> = {}): ParseResponse {
  return {
    intent: "udhaar",
    customerMatches: [{ id: "c1", name: "Suresh", hint: "गली 3", score: 0.9 }],
    newCustomerName: null,
    items: [],
    amount: 100,
    statedBalance: null,
    confidence: 0.9,
    amountOptions: null,
    missing: [],
    spokenReadback: "Suresh ko udhaar 100. Pakka?",
    spokenReply: null,
    requiresConfirmation: true,
    autoSaveEligible: false,
    requiresApproval: false,
    warnings: [],
    ...over,
  };
}

function ctxWith(transcript: string, confidence: number): VoiceContext {
  let c = voiceReducer(initialVoiceContext, { type: "START_LISTENING" });
  c = voiceReducer(c, { type: "FINAL", transcript, confidence });
  return c;
}

describe("voice machine", () => {
  test("happy path: listening -> parsing -> confirming -> saving -> speaking", () => {
    let c = ctxWith("Suresh ko sau rupaye udhaar", 0.9);
    expect(c.state).toBe("transcribing");
    c = voiceReducer(c, { type: "PARSE_STARTED" });
    expect(c.state).toBe("parsing");
    c = voiceReducer(c, { type: "PARSE_DONE", parse: baseParse() });
    expect(c.state).toBe("confirming");
    c = voiceReducer(c, { type: "CONFIRM" });
    expect(c.state).toBe("saving");
    c = voiceReducer(c, {
      type: "SAVE_DONE",
      entryId: "e1",
      balance: 550,
      spokenReply: "Naya balance 550.",
    });
    expect(c.state).toBe("speaking");
    expect(c.lastSaved?.balance).toBe(550);
  });

  test("two Sureshs -> disambiguating, then pick -> confirming", () => {
    let c = ctxWith("Suresh ka baki", 0.9);
    c = voiceReducer(c, {
      type: "PARSE_DONE",
      parse: baseParse({
        intent: "balance_query",
        customerMatches: [
          { id: "a", name: "Suresh", hint: "गली 3", score: 0.9 },
          { id: "b", name: "Suresh", hint: "doodhwala", score: 0.88 },
        ],
      }),
    });
    expect(c.state).toBe("disambiguating");
    c = voiceReducer(c, { type: "SELECT_CUSTOMER", customerId: "b" });
    expect(c.state).toBe("confirming");
    expect(c.selectedCustomerId).toBe("b");
  });

  test("sau/saath ambiguity keeps confirming until amount picked", () => {
    let c = ctxWith("doodh saath rupaye", 0.7);
    const p = baseParse({ amount: null, amountOptions: [100, 60], missing: [] });
    c = voiceReducer(c, { type: "PARSE_DONE", parse: p });
    expect(c.state).toBe("confirming");
    c = voiceReducer(c, { type: "SELECT_AMOUNT", amount: 60 });
    expect(c.selectedAmount).toBe(60);
  });

  test("unknown intent twice -> keypad error", () => {
    let c = ctxWith("zzz", 0.2);
    c = voiceReducer(c, { type: "PARSE_DONE", parse: baseParse({ intent: "unknown", confidence: 0.2 }) });
    expect(c.state).toBe("listening");
    c = voiceReducer(c, { type: "FINAL", transcript: "zzz", confidence: 0.2 });
    c = voiceReducer(c, { type: "PARSE_DONE", parse: baseParse({ intent: "unknown", confidence: 0.2 }) });
    expect(c.state).toBe("error");
    expect(c.needsKeypad).toBe(true);
  });

  test("low confidence transcript escalates to keypad", () => {
    let c = voiceReducer(initialVoiceContext, { type: "LOW_CONFIDENCE" });
    expect(c.state).toBe("listening");
    c = voiceReducer(c, { type: "LOW_CONFIDENCE" });
    expect(c.state).toBe("error");
    expect(c.error).toBe("keypad");
  });

  test("missing customer asks one follow-up, then keypad after 2 failures", () => {
    let c = ctxWith("sau rupaye udhaar", 0.9);
    const missing = baseParse({ customerMatches: [], newCustomerName: null, missing: ["customer"], amount: 100 });
    c = voiceReducer(c, { type: "PARSE_DONE", parse: missing });
    expect(c.state).toBe("listening");
    expect(c.notice).toMatch("Kiska");
    c = voiceReducer(c, { type: "FINAL", transcript: "pata nahi", confidence: 0.9 });
    c = voiceReducer(c, { type: "PARSE_DONE", parse: missing });
    expect(c.state).toBe("listening");
    c = voiceReducer(c, { type: "FINAL", transcript: "pata nahi", confidence: 0.9 });
    c = voiceReducer(c, { type: "PARSE_DONE", parse: missing });
    expect(c.state).toBe("error");
    expect(c.needsKeypad).toBe(true);
  });

  test("ANSWER_NO returns to listening", () => {
    let c = ctxWith("Suresh sau", 0.9);
    c = voiceReducer(c, { type: "PARSE_DONE", parse: baseParse() });
    c = voiceReducer(c, { type: "ANSWER_NO" });
    expect(c.state).toBe("listening");
    expect(c.notice).toMatch("Dobara");
  });

  test("CANCEL works from every state", () => {
    for (const s of ["listening", "parsing", "confirming", "saving", "error"] as const) {
      const c = voiceReducer({ ...initialVoiceContext, state: s }, { type: "CANCEL" });
      expect(c.state).toBe("idle");
    }
  });

  test("nextStepAfterParse maps intents", () => {
    expect(nextStepAfterParse(baseParse({ intent: "daily_summary" }))).toBe("saving");
    expect(nextStepAfterParse(baseParse({ intent: "unknown" }))).toBe("error");
    expect(
      nextStepAfterParse(baseParse({ customerMatches: [], newCustomerName: "Amit", missing: ["amount"] })),
    ).toBe("listening");
  });
});

describe("low quality detection", () => {
  test("short / low-conf / unknown are low quality", () => {
    expect(isLowQualityTranscript("haan", 0.9, "udhaar")).toBe(true);
    expect(isLowQualityTranscript("Suresh ko sau rupaye", 0.3, "udhaar")).toBe(true);
    expect(isLowQualityTranscript("Suresh ko sau rupaye", 0.9, "unknown")).toBe(true);
    expect(isLowQualityTranscript("Suresh ko sau rupaye udhaar", 0.9, "udhaar")).toBe(false);
  });
});

describe("yes/no interpretation", () => {
  test("hindi yes/no", () => {
    expect(interpretYesNo("haan sahi hai")).toBe("yes");
    expect(interpretYesNo("nahi galat hai")).toBe("no");
    expect(interpretYesNo("theek hai kar do")).toBe("yes");
    expect(interpretYesNo("pata nahi")).toBe(null);
  });
});
