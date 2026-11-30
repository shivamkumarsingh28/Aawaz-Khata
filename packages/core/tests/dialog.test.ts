import { describe, expect, it } from "vitest";
import { classifyShortAnswer, initialDialog, matchChoice, parseAmountAnswer, stepDialog, type DialogState } from "../src/dialog";
import { resolveCustomer } from "../src/customers";
import { ruleParse } from "../src/parser";

const CUSTOMERS: any[] = [
  { id: 1, name: "Suresh Kumar (gali 3)", aliases: ["Suresh", "Suresh gali 3", "Suresh Kumar"], balance: 1650, credit_limit: 2000 },
  { id: 2, name: "Suresh Doodhwala", aliases: ["Suresh doodhwala", "Doodhwala Suresh", "Suresh"], balance: 1100, credit_limit: 3000 },
  { id: 3, name: "Mukesh Verma", aliases: ["Mukesh", "Mukesh bhai"], balance: 350, credit_limit: 2000 },
  { id: 4, name: "Ramesh Gupta", aliases: ["Ramesh"], balance: 1800, credit_limit: 1500 },
];
const NOW = 1_000_000;
function start(): DialogState { return stepDialog(initialDialog(NOW), { kind: "start" }, "hi", NOW).state; }
function command(state: DialogState, text: string, confidence = 0.92) {
  const first = stepDialog(state, { kind: "utterance", text, confidence }, "hi", NOW);
  expect(first.effects[0]?.type).toBe("extract");
  const extracted = ruleParse(text, CUSTOMERS, confidence);
  return stepDialog(first.state, { kind: "effectResult", effect: "extract", extracted: { ...extracted, confidence } }, "hi", NOW);
}
function resolveLast(output: any, name: string) {
  const effect = output.effects.find((e: any) => e.type === "resolveCustomer");
  expect(effect, JSON.stringify(output)).toBeTruthy();
  const result = resolveCustomer(name, CUSTOMERS);
  return stepDialog(output.state, { kind: "effectResult", effect: "resolveCustomer", name, result: result.kind, customer: result.kind === "one" ? result.customer : undefined, candidates: result.kind === "many" ? result.candidates : undefined }, "hi", NOW);
}

describe("grammar: yes/no/stop (60+ cases)", () => {
  const yes = ["haan","ha","ji","ji haan","sahi","theek hai","thik hai","kar do","likh do","likho","ok","okay","yes","bilkul","हाँ","हां","जी","सही","ठीक है","लिख दो","Haan!","जी हाँ","theek","sahi hai"];
  const no = ["nahi","nahin","na","galat","mat likho","नहीं","गलत","मत लिखो","Nahi.","galat hai"];
  const stop = ["cancel","band karo","ruko","chhodo","रहने दो","बंद करो","band kar do"];
  const unknown = ["kuch aur","doodh","500","suresh","xyz",""];
  it.each(yes)("yes: %s", (s) => expect(classifyShortAnswer(s)).toBe("yes"));
  it.each(no)("no: %s", (s) => expect(classifyShortAnswer(s)).toBe("no"));
  it.each(stop)("stop: %s", (s) => expect(["stop","no"]).toContain(classifyShortAnswer(s)));
  it.each(unknown)("unknown: %s", (s) => expect(classifyShortAnswer(s)).toBe("unknown"));
});

describe("choice and amount grammar", () => {
  const candidates = CUSTOMERS.slice(0, 2);
  const choices: [string, number][] = [["pehla",0],["dusra",1],["pehle wala",0],["1",0],["2",1],["first",0],["second",1],["पहला",0],["दूसरा",1],["doodhwala",1],["doodh wala",1],["gali teen",0],["gali 3",0],["Suresh Kumar",0],["तीन नंबर गली",0],["kumar",0]];
  it.each(choices)("choice %s -> %i", (s, i) => expect(matchChoice(s, candidates)).toBe(i));
  it("ambiguous name returns -2", () => expect(matchChoice("suresh", candidates)).toBe(-2));
  it("no match returns -1", () => expect(matchChoice("mukesh", candidates)).toBe(-1));
  const amounts: [string, number][] = [["do sau",200],["dedh sau",150],["100",100],["sau",100],["saath",60],["dhai sau",250],["paanch sau",500],["सौ",100],["साठ",60]];
  it.each(amounts)("amount %s -> %i", (s, v) => expect(parseAmountAnswer(s).amount).toBe(v));
});

describe("flows", () => {
  it("duplicate Suresh -> doodhwala -> haan saves right customer", () => {
    let out: any = command(start(), "Suresh ko 500 udhaar");
    out = resolveLast(out, "Suresh");
    expect(out.state.stage).toBe("awaiting_customer_choice");
    out = stepDialog(out.state, { kind: "utterance", text: "doodhwala", confidence: 0.9 }, "hi", NOW);
    expect(out.state.stage).toBe("awaiting_entry_confirm");
    expect(out.say.join(" ")).toContain("Suresh Doodhwala");
    out = stepDialog(out.state, { kind: "utterance", text: "haan", confidence: 0.98 }, "hi", NOW);
    expect(out.effects).toEqual([{ type: "saveEntry" }]);
    out = stepDialog(out.state, { kind: "effectResult", effect: "saveEntry", entryId: 9, balance: 1600, status: "saved" }, "hi", NOW);
    expect(out.state.stage).toBe("done"); expect(out.say.join(" ")).toContain("1600");
  });
  it("Devanagari choice and yes", () => {
    let out: any = command(start(), "Suresh ko 500 udhaar");
    out = resolveLast(out, "Suresh");
    out = stepDialog(out.state, { kind: "utterance", text: "दूध वाला", confidence: 0.9 }, "hi", NOW);
    expect(out.state.pending?.customer?.name).toContain("Doodhwala");
    out = stepDialog(out.state, { kind: "utterance", text: "हाँ", confidence: 0.98 }, "hi", NOW);
    expect(out.effects).toEqual([{ type: "saveEntry" }]);
  });
  it("new customer yes creates, continues pending, then saves", () => {
    let out: any = command(start(), "Zafar ko 200 udhaar");
    out = resolveLast(out, "Zafar");
    expect(out.state.stage).toBe("awaiting_new_customer_confirm");
    out = stepDialog(out.state, { kind: "utterance", text: "haan", confidence: 0.98 }, "hi", NOW);
    expect(out.effects).toEqual([{ type: "createCustomer", name: "Zafar" }]);
    out = stepDialog(out.state, { kind: "effectResult", effect: "createCustomer", name: "Zafar", customer: { id: 99, name: "Zafar", aliases: ["Zafar"], balance: 0, credit_limit: 2000 } }, "hi", NOW);
    expect(out.state.stage).toBe("awaiting_entry_confirm");
  });
  it("new customer no -> correct name", () => {
    let out: any = command(start(), "Zafar ko 200 udhaar");
    out = resolveLast(out, "Zafar");
    out = stepDialog(out.state, { kind: "utterance", text: "nahi", confidence: 0.98 }, "hi", NOW);
    expect(out.state.stage).toBe("awaiting_new_customer_name");
    out = stepDialog(out.state, { kind: "utterance", text: "Mukesh", confidence: 0.9 }, "hi", NOW);
    expect(out.effects[0]?.type).toBe("resolveCustomer");
  });
  it("jama mismatch asks then haan saves", () => {
    let out: any = command(start(), "Mukesh bhai 500 jama, baki 120");
    out = resolveLast(out, "Mukesh");
    expect(out.state.stage).toBe("awaiting_mismatch_confirm");
    out = stepDialog(out.state, { kind: "utterance", text: "haan", confidence: 0.98 }, "hi", NOW);
    expect(out.state.stage).toBe("awaiting_entry_confirm");
    out = stepDialog(out.state, { kind: "utterance", text: "haan", confidence: 0.98 }, "hi", NOW);
    expect(out.effects).toEqual([{ type: "saveEntry" }]);
  });
  it("sau/saath answer continues", () => {
    let out: any = command(start(), "Mukesh ko sau rupaye udhaar");
    out = resolveLast(out, "Mukesh");
    expect(out.state.stage).toBe("awaiting_amount_choice");
    out = stepDialog(out.state, { kind: "utterance", text: "sau", confidence: 0.9 }, "hi", NOW);
    expect(out.state.stage).toBe("awaiting_entry_confirm"); expect(out.state.pending?.amount).toBe(100);
  });
  it("missing amount answer do sau", () => {
    let out: any = command(start(), "Mukesh ko udhaar");
    out = resolveLast(out, "Mukesh");
    expect(out.state.stage).toBe("awaiting_missing_amount");
    out = stepDialog(out.state, { kind: "utterance", text: "200", confidence: 0.9 }, "hi", NOW);
    expect(out.state.pending?.amount).toBe(200); expect(out.state.stage).toBe("awaiting_entry_confirm");
  });
  it("credit limit warning then haan", () => {
    let out: any = command(start(), "Ramesh ko 500 udhaar");
    out = resolveLast(out, "Ramesh");
    expect(out.state.stage).toBe("awaiting_limit_confirm");
    expect(out.say.join(" ")).toContain("limit");
    out = stepDialog(out.state, { kind: "utterance", text: "haan", confidence: 0.98 }, "hi", NOW);
    expect(out.state.stage).toBe("awaiting_entry_confirm");
  });
  it("timeouts: repeat short, then buttons no listen", () => {
    let out: any = command(start(), "Mukesh ko 100 udhaar");
    out = resolveLast(out, "Mukesh");
    out = stepDialog(out.state, { kind: "timeout" }, "hi", NOW);
    expect(out.listen).toBe(true);
    out = stepDialog(out.state, { kind: "timeout" }, "hi", NOW);
    expect(out.listen).toBe(false); expect(out.buttons.length).toBeGreaterThan(0);
  });
  it("unintelligible twice then buttons", () => {
    let out: any = command(start(), "Mukesh ko 100 udhaar");
    out = resolveLast(out, "Mukesh");
    out = stepDialog(out.state, { kind: "utterance", text: "blah xyz", confidence: 0.8 }, "hi", NOW);
    out = stepDialog(out.state, { kind: "utterance", text: "blah xyz", confidence: 0.8 }, "hi", NOW);
    expect(out.listen).toBe(false); expect(out.buttons.length).toBeGreaterThan(0);
  });
  it("stop at entry confirm saves nothing", () => {
    let out: any = command(start(), "Mukesh ko 100 udhaar");
    out = resolveLast(out, "Mukesh");
    out = stepDialog(out.state, { kind: "utterance", text: "cancel", confidence: 0.98 }, "hi", NOW);
    expect(out.state.stage).toBe("cancelled"); expect(out.effects).toEqual([]);
  });
  it("follow-up never emits extract", () => {
    let out: any = command(start(), "Mukesh ko 100 udhaar");
    out = resolveLast(out, "Mukesh");
    const follow = stepDialog(out.state, { kind: "utterance", text: "haan", confidence: 0.98 }, "hi", NOW);
    expect(follow.effects.some((e: any) => e.type === "extract")).toBe(false);
  });
  it("one-shot intents emit direct effects", () => {
    expect(command(start(), "Mukesh ka total kitna baki hai?").effects[0]?.type).toBe("queryBalance");
    expect(command(start(), "Aaj ka kul udhaar kitna hua?").effects[0]?.type).toBe("getSummary");
    expect(command(start(), "Pichli entry hata do").effects[0]?.type).toBe("undoEntry");
    expect(command(start(), "10 packet namak stock aaya").effects[0]?.type).toBe("stockIn");
  });
});
