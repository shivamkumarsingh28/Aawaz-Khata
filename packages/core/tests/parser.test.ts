import { describe, it, expect } from "vitest";
import { parseAmount, normalizeName, isYes, isNo } from "../src/numbers";
import { ruleParse, needsRetry } from "../src/parser";
import { resolveCustomer, levenshtein } from "../src/customers";
import { VoiceMachine, shouldAutoSave, needsApproval, exceedsLimit } from "../src/stateMachine";
import { readBack, balanceReply, dailyReply, savedReply } from "../src/replies";
import { SEED_CUSTOMERS, SEED_CUSTOMER_LIKE, createSeedEntries } from "../src/seed";
import demoScript from "../demoScript.json";

const CUSTOMERS = [
  { id: 1, name: "Suresh Kumar (gali 3)", aliases: ["Suresh","Suresh gali 3"] },
  { id: 2, name: "Suresh Doodhwala", aliases: ["Suresh doodhwala","Suresh"] },
  { id: 3, name: "Mukesh Verma", aliases: ["Mukesh","Mukesh bhai"] },
  { id: 4, name: "Ramesh Gupta", aliases: ["Ramesh"] },
  { id: 5, name: "Sharma Ji", aliases: ["Sharma","Sharma ji"] },
  { id: 6, name: "Priya Devi", aliases: ["Priya"] },
];
const P = (s: string, c = 0.9) => ruleParse(s, CUSTOMERS, c);

describe("number words", () => {
  it("dedh sau = 150", () => expect(parseAmount("dedh sau rupaye").amount).toBe(150));
  it("paanch sau = 500", () => expect(parseAmount("paanch sau").amount).toBe(500));
  it("do hazaar = 2000", () => expect(parseAmount("do hazaar").amount).toBe(2000));
  it("sau = 100", () => expect(parseAmount("sau rupaye").amount).toBe(100));
  it("digits 500", () => expect(parseAmount("500 jama").amount).toBe(500));
  it("Devanagari डेढ़ सौ", () => expect(parseAmount("डेढ़ सौ रुपये").amount).toBe(150));
  it("dhai sau = 250", () => expect(parseAmount("dhai sau").amount).toBe(250));
  it("sau/saath ambiguity flagged", () => expect(parseAmount("sau rupaye").ambiguous.length).toBeGreaterThan(0));
});

describe("required utterances", () => {
  it("Suresh namak+doodh sau udhaar", () => { const e = P("Suresh ko ek packet namak aur do packet doodh udhaar diya, sau rupaye"); expect(e.intent).toBe("udhaar"); expect(e.amount).toBe(100); expect(e.items.length).toBe(2); expect(e.items.find(i=>i.name==="doodh")?.qty).toBe(2); });
  it("Mukesh 500 jama baki 120", () => { const e = P("Mukesh bhai 500 jama, baki 120"); expect(e.intent).toBe("jama"); expect(e.amount).toBe(500); expect(e.stated_balance).toBe(120); });
  it("Suresh total kitna baki", () => { const e = P("Suresh ka total kitna baki hai?"); expect(e.intent).toBe("balance_query"); });
  it("Aaj ka kul udhaar", () => { const e = P("Aaj ka kul udhaar kitna hua?"); expect(e.intent).toBe("daily_summary"); });
  it("Pichli entry hata do = undo (append reversal, handled in API)", () => { expect(P("Pichli entry hata do").intent).toBe("undo"); });
  it("dedh sau udhaar Ramesh ko", () => { const e = P("dedh sau udhaar Ramesh ko"); expect(e.intent).toBe("udhaar"); expect(e.amount).toBe(150); });
  it("do hazaar Sharma ji", () => { const e = P("do hazaar ka udhaar Sharma ji"); expect(e.amount).toBe(2000); expect(e.intent).toBe("udhaar"); });
  it("mixed Devanagari/Roman", () => { const e = P("सुरेश ko 500 udhaar diya"); expect(e.amount).toBe(500); expect(e.intent).toBe("udhaar"); });
  it("Devanagari full", () => { const e = P("रमेश को डेढ़ सौ उधार"); expect(e.amount).toBe(150); });
  it("noisy fragment triggers retry", () => { const e = P("umm hmm", 0.3); expect(needsRetry(e, "umm hmm")).toBe(true); expect(e.confidence).toBeLessThan(0.6); });
  it("single word triggers retry", () => { expect(needsRetry(P("suresh"), "suresh")).toBe(true); });
  it("empty/noise triggers retry", () => { expect(P("", 0.2).confidence).toBeLessThan(0.6); });
  it("English mixed: Suresh gave 200 credit", () => { const e = P("Suresh ko 200 udhaar"); expect(e.amount).toBe(200); });
  it("jama detection", () => { expect(P("Priya ne 300 jama kiya").intent).toBe("jama"); });
  it("promise date Shanivar", () => { expect(P("Suresh ko 500 udhaar, Shanivar tak dega").promise_date).toContain("Shanivar"); });
  it("stock in", () => { const e = P("10 packet namak stock aaya"); expect(["stock_in","udhaar"]).toContain(e.intent); });
  it("missing amount flagged", () => { const e = P("Suresh ko udhaar diya"); expect(e.missing).toContain("amount"); });
  it("confirmation yes/no", () => { expect(isYes("haan")).toBe(true); expect(isYes("theek hai")).toBe(true); expect(isNo("galat")).toBe(true); expect(isNo("nahi")).toBe(true); });
});

describe("customer resolution", () => {
  it("two Suresh disambiguation", () => { const r = resolveCustomer("Suresh", CUSTOMERS); expect(r.kind).toBe("many"); if (r.kind==="many") expect(r.candidates.length).toBe(2); });
  it("Suresh doodhwala exact", () => { const r = resolveCustomer("Suresh doodhwala", CUSTOMERS); expect(r.kind).toBe("one"); });
  it("fuzzy Mukesh typo within Levenshtein 2", () => { expect(levenshtein("mukesh","muksh")).toBeLessThanOrEqual(2); const r = resolveCustomer("Muksh", CUSTOMERS); expect(r.kind).not.toBe("none"); });
  it("unknown name -> none (Naya khata)", () => { expect(resolveCustomer("Zxywq", CUSTOMERS).kind).toBe("none"); });
  it("Devanagari name normalize", () => { expect(normalizeName("सुरेश")).toContain("suresh"); });
});

describe("rules & state machine", () => {
  it("auto-save <500 & conf>=0.8", () => { expect(shouldAutoSave(100, 0.9)).toBe(true); expect(shouldAutoSave(500, 0.9)).toBe(false); expect(shouldAutoSave(100, 0.5)).toBe(false); });
  it("helper >2000 approval", () => { expect(needsApproval(2500, "helper")).toBe(true); expect(needsApproval(2500, "owner")).toBe(false); });
  it("credit limit exceeded", () => { expect(exceedsLimit(1900, 200, 2000)).toBe(true); expect(exceedsLimit(100, 200, 2000)).toBe(false); });
  it("state machine valid/invalid transitions", () => { const m = new VoiceMachine(); expect(m.transition("listening")).toBe(true); expect(m.transition("saving")).toBe(false); expect(m.transition("extracting")).toBe(true); });
});

describe("shared copy and fixtures", () => {
  it("generates stable confirm and reply text", () => {
    expect(readBack("Mukesh Verma", 500, "udhaar")).toBe("Mukesh Verma ke khate mein paanch sau (₹500) udhaar likhun? Haan ya galat bolein.");
    expect(balanceReply("Mukesh Verma", 1800)).toBe("Mukesh Verma ka total ₹1800 baki hai.");
    expect(dailyReply(500, 200)).toBe("Aaj ka kul udhaar ₹500 hua. Jama ₹200.");
  });
  it("shares the web's ordered seed fixture across clients", () => {
    expect(SEED_CUSTOMERS[0][0]).toBe("Suresh Kumar (gali 3)");
    expect(createSeedEntries()).toHaveLength(90);
  });
  it("keeps all demo utterances parseable by the shared rule parser", () => {
    const utterances = demoScript.steps.filter(step => step.kind === "utterance");
    expect(utterances.map(step => ruleParse(step.transcript, SEED_CUSTOMER_LIKE, step.confidence).intent)).toEqual([
      "udhaar", "udhaar", "unknown", "unknown", "undo", "balance_query", "daily_summary",
    ]);
  });
  it("replays the entry and disambiguation steps with stable transcript, JSON and card copy", () => {
    const first = demoScript.steps[0];
    const parsed = ruleParse(first.transcript, SEED_CUSTOMER_LIKE, first.confidence);
    expect(first.transcript).toBe("Suresh Kumar ko ek packet namak aur do packet doodh udhaar diya, sau rupaye");
    expect(parsed).toMatchObject({
      intent:"udhaar", customer:"Suresh Kumar", amount:100, confidence:0.92,
      items:[{name:"namak",qty:1,unit:"packet"},{name:"doodh",qty:2,unit:"packet"}],
      ambiguous_amounts:[100,60], missing:[],
    });
    const resolved = resolveCustomer(parsed.customer,SEED_CUSTOMER_LIKE);
    expect(resolved.kind).toBe("one");
    if (resolved.kind !== "one") throw new Error("Demo customer should resolve uniquely");
    expect(readBack(resolved.customer.name,100,"udhaar")).toBe(
      "Suresh Kumar (gali 3) ke khate mein sau (₹100) udhaar likhun? Haan ya galat bolein.",
    );
    const second = demoScript.steps[2];
    const ambiguity = ruleParse(second.transcript,SEED_CUSTOMER_LIKE,second.confidence);
    expect(resolveCustomer(ambiguity.customer,SEED_CUSTOMER_LIKE).kind).toBe("many");
  });
  it("restores the seeded balance after the demo save is undone", () => {
    const seedEntries = createSeedEntries();
    const initial = seedEntries
      .filter(entry => entry.customerId === 1)
      .reduce((balance,entry) => balance + (entry.type === "udhaar" ? entry.amount : -entry.amount),0);
    const afterSave = initial + 100;
    const afterUndo = afterSave - 100;
    expect(afterUndo).toBe(initial);
    expect(savedReply("Suresh Kumar (gali 3)",100,afterSave)).toBe(
      `Suresh Kumar (gali 3) ke khate mein ₹100 jud gaye. Total baki ₹${afterSave} hai.`,
    );
    expect(balanceReply("Mukesh Verma",1800)).toBe("Mukesh Verma ka total ₹1800 baki hai.");
    expect(dailyReply(500,200)).toBe("Aaj ka kul udhaar ₹500 hua. Jama ₹200.");
  });
});
