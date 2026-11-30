import { describe, expect, it } from "vitest";
import { parseAmount } from "../src/numbers";
import { ruleParse } from "../src/parser";

const CUSTOMERS: any[] = [
  { id: 1, name: "Suresh Kumar (gali 3)", aliases: ["Suresh", "Suresh gali 3"] },
  { id: 3, name: "Mukesh Verma", aliases: ["Mukesh", "Mukesh bhai"] },
  { id: 4, name: "Ramesh Gupta", aliases: ["Ramesh"] },
  { id: 5, name: "Sharma Ji", aliases: ["Sharma", "Sharma ji"] },
  { id: 6, name: "Priya Devi", aliases: ["Priya"] },
];
const P = (s: string, c = 0.9) => ruleParse(s, CUSTOMERS, c);

describe("extended Hinglish utterances", () => {
  it("Roman: teen sau udhaar", () => expect(P("Mukesh ko teen sau udhaar").amount).toBe(300));
  it("Roman: chaar sau jama", () =>
    expect(P("Priya ne chaar sau jama kiya")).toMatchObject({ intent: "jama", amount: 400 }));
  it("Roman: chhah sau", () => expect(parseAmount("chhah sau").amount).toBe(600));
  it("Roman: saat sau udhaar", () => expect(P("Ramesh ko saat sau udhaar").amount).toBe(700));
  it("Roman: aath sau", () => expect(parseAmount("aath sau").amount).toBe(800));
  it("Roman: nau sau", () => expect(parseAmount("nau sau").amount).toBe(900));
  it("Roman: paanch hazaar", () => expect(parseAmount("paanch hazaar").amount).toBe(5000));
  it("Roman: dedh sau Ramesh", () =>
    expect(P("Ramesh ko dedh sau udhaar")).toMatchObject({ amount: 150 }));
  it("Roman: dhai sau Sharma", () =>
    expect(P("Sharma ji ko dhai sau udhaar")).toMatchObject({ amount: 250 }));
  it("Roman: ek lakh", () => expect(parseAmount("ek lakh udhaar").amount).toBe(100000));
  it("Devanagari digits: ७५०", () =>
    expect(P("Mukesh ko 500 udhaar, Shukravar tak dega").promise_date).toBe("Friday (Shukravar)"));
  it("Devanagari: पाँच सौ उधार", () =>
    expect(P("सुरेश को पाँच सौ उधार").amount).toBe(500));
  it("Devanagari: ढाई सौ जमा", () =>
    expect(P("प्रिया ने ढाई सौ जमा किया").amount).toBe(250));
  it("Devanagari: साठ रुपये ambiguity", () =>
    expect(parseAmount("साठ रुपये").ambiguous).toContain(60));
  it("mixed: Suresh ko 250 jama", () =>
    expect(P("Suresh ko 250 jama").amount).toBe(250));
  it("pachaas/pachpan ambiguity flagged", () =>
    expect(parseAmount("pachaas rupaye").ambiguous.length).toBeGreaterThan(0));
  it("pachpan = 55", () => expect(parseAmount("pachpan rupaye").amount).toBe(55));
  it("cheeni item with qty", () => {
    const e = P("Mukesh ko do kilo cheeni udhaar, do sau rupaye");
    expect(e.items.find((i) => i.name === "cheeni")?.qty).toBe(2);
    expect(e.amount).toBe(200);
  });
  it("chawal stock-in", () =>
    expect(P("5 kilo chawal stock aaya").intent).toBe("stock_in"));
  it("tel stock-in", () => expect(P("do litre tel stock aaya").intent).toBe("stock_in"));
  it("undo variant: last entry hatao", () =>
    expect(P("last entry hatao").intent).toBe("undo"));
  it("undo variant: pichli entry wapas lo", () =>
    expect(P("pichli entry wapas lo").intent).toBe("undo"));
  it("promise: Somvar", () =>
    expect(P("Suresh ko 100 udhaar, Somvar tak dega").promise_date).toContain("Somvar"));
  it("promise: agle hafte", () =>
    expect(P("Mukesh ko 200 udhaar, agle hafte dega").promise_date).toBe("Next week"));
  it("promise: kal", () =>
    expect(P("Ramesh ko 300 udhaar, kal dega").promise_date).toContain("tomorrow"));
  it("promise: month end", () =>
    expect(P("Sharma ji ko 400 udhaar, month end tak").promise_date).toBe("Month end"));
  it("jama variant: mila", () =>
    expect(P("Mukesh se 200 mila").intent).toBe("jama"));
  it("jama variant: de diya", () =>
    expect(P("Priya ne 300 de diya jama").intent).toBe("jama"));
  it("balance variant: hisaab batao", () =>
    expect(P("Mukesh ka hisaab batao, kitna baki hai").intent).toBe("balance_query"));
  it("balance variant: total udhaar", () =>
    expect(P("Ramesh ka total kitna baki").intent).toBe("balance_query"));
  it("summary variant: aaj ka hisaab", () =>
    expect(P("aaj ka hisaab batao").intent).toBe("daily_summary"));
  it("samaan fallback stock item", () => {
    const e = P("samaan stock aaya 10 packet");
    expect(e.intent).toBe("stock_in");
  });
});
