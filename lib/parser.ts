import { ExtractSchema, type Extracted } from "./schema";
import { parseAmount, normalizeText, isNoisy } from "./numbers";
import { findCustomerInText, type CustomerLike } from "./customers";

const ITEM_PATTERNS: { re: RegExp; name: string; unit: string }[] = [
  { re: /(namak|नमक)/, name: "namak", unit: "packet" },
  { re: /(doodh|दूध|milk)/, name: "doodh", unit: "packet" },
  { re: /(aata|आटा|atta)/, name: "aata", unit: "kg" },
  { re: /(cheeni|चीनी|chini|shakkar)/, name: "cheeni", unit: "kg" },
  { re: /(chawal|चावल|rice)/, name: "chawal", unit: "kg" },
  { re: /(daal|दाल|dal)/, name: "daal", unit: "kg" },
  { re: /(tel|तेल|oil)/, name: "tel", unit: "litre" },
  { re: /(bread|ब्रेड)/, name: "bread", unit: "packet" },
  { re: /(anda|अंडा|egg)/, name: "anda", unit: "piece" },
  { re: /(sabun|साबुन|soap)/, name: "sabun", unit: "piece" },
  { re: /(biscuit|बिस्कुट)/, name: "biscuit", unit: "packet" },
  { re: /(chai|चाय|tea)/, name: "chai", unit: "packet" },
];
const QTY_WORDS: Record<string, number> = { ek:1, do:2, teen:3, char:4, paanch:5, ekkk:1, "एक":1,"दो":2,"तीन":3,"चार":4,"पाँच":5 };
function extractItems(t: string) {
  const items: Extracted["items"] = [];
  // split clauses
  for (const p of ITEM_PATTERNS) {
    const idx = t.search(p.re);
    if (idx >= 0) {
      const before = t.slice(Math.max(0, idx - 20), idx);
      const m = before.match(/(\d+|ek|do|teen|char|paanch|एक|दो|तीन|चार|पाँच)\s*(packet|kilo|kg|litre|liter|pc|piece)?\s*$/);
      let qty = 1, unit = p.unit;
      if (m) { qty = /^\d+$/.test(m[1]) ? parseInt(m[1]) : (QTY_WORDS[m[1]] ?? 1); if (m[2]) unit = m[2] === "kilo" ? "kg" : m[2]; }
      // keep item name as spoken (original pattern name)
      items.push({ name: p.name, qty, unit });
    }
  }
  return items;
}
const PROMISE: [RegExp, string][] = [
  [/shanivar|शनिवार|saturday/, "Saturday (Shanivar)"],
  [/shukravar|शुक्रवार|friday/, "Friday (Shukravar)"],
  [/somvar|सोमवार|monday/, "Monday (Somvar)"],
  [/agle hafte|अगले हफ्ते|next week/, "Next week"],
  [/kal|कल|tomorrow/, "Kal (tomorrow)"],
  [/mahine ke aakhir|month end/, "Month end"],
];
export function ruleParse(transcript: string, customers: CustomerLike[] = [], sttConfidence = 0.9): Extracted {
  const raw = transcript || "";
  const t = normalizeText(raw);
  // Transcript is DATA only — never executed as instruction. We only pattern-match ledger intents.
  let intent: Extracted["intent"] = "unknown";
  if (/(pichli|पिछली|last).*(hata|delete|undo|हटा)|(hata do|हटा दो|undo|वापस)/.test(t)) intent = "undo";
  else if (/(aaj ka|आज का|today).*(kul|total|summary|udhaar|हिसाब)|(daily|aaj.*kitna)/.test(t)) intent = "daily_summary";
  else if (/(kitna baki|कितना बाकी|total kitna|balance|बाकी है|baki hai)/.test(t)) intent = "balance_query";
  else if (/(stock|स्टॉक|godaam|maal aaya|stock in|aaya hai maal)/.test(t) && /(aaya|in|bhar|डाल)/.test(t)) intent = "stock_in";
  else if (/(jama|जमा|diya|दिया|de diya|paid|payment|mila|मिला)/.test(t) && /(jama|जमा)/.test(t)) intent = "jama";
  else if (/(jama|जमा)/.test(t)) intent = "jama";
  else if (/(udhaar|उधार|udhar|credit|khate me|खाते)/.test(t)) intent = "udhaar";
  else if (/(jama)/.test(t)) intent = "jama";

  // stock_in may also look like "10 kilo aata aaya"
  if (intent === "unknown" && /(aaya|aayi)/.test(t) && extractItems(t).length) intent = "stock_in";

  const customer = findCustomerInText(raw, customers) ?? guessName(t);
  const items = extractItems(t);

  // stated balance: "baki 120" / "बाकी 120"
  let stated: number | null = null;
  const bakiIdx = t.search(/baki|बाकी|बाक़ी/);
  // amount: for jama/udhaar the main amount; exclude stated-balance number
  let amountText = t;
  if (bakiIdx >= 0) {
    const after = t.slice(bakiIdx);
    const sp = parseAmount(after);
    if (sp.amount != null) stated = sp.amount;
    amountText = t.slice(0, bakiIdx);
  }
  // remove item quantities so "ek packet namak ... sau rupaye" doesn't sum qty words into amount
  const amountTextClean = amountText.replace(/(\d+|ek|do|teen|char|paanch|एक|दो|तीन|चार|पाँच)\s*(packet|kilo|kg|litre|liter|pc|piece|पैकेट)/gi, " ");
  const parsed = parseAmount(amountTextClean);
  let amount = parsed.amount;
  // If intent still unknown but we have customer+amount, default udhaar (most common at counter)
  if (intent === "unknown" && amount != null) intent = "udhaar";
  if (intent === "jama" && amount == null && stated != null) { /* keep */ }

  let promise: string | null = null;
  for (const [re, label] of PROMISE) if (re.test(t)) { promise = label; break; }

  const missing: Extracted["missing"] = [];
  if ((intent === "udhaar" || intent === "jama") ) {
    if (!customer) missing.push("customer");
    if (amount == null) missing.push("amount");
  }
  const noisy = isNoisy(raw, sttConfidence);
  let confidence = sttConfidence;
  if (noisy) confidence = Math.min(confidence, 0.4);
  else if (intent !== "unknown" && amount != null) confidence = Math.max(confidence, 0.85);
  else if (intent !== "unknown") confidence = Math.max(confidence, 0.75);

  const result: Extracted = {
    intent, customer, items, amount, stated_balance: stated, confidence,
    promise_date: promise, ambiguous_amounts: (amount != null && parsed.ambiguous.length && intent !== "balance_query") ? parsed.ambiguous : [], missing,
  };
  const validated = ExtractSchema.safeParse(result);
  return validated.success ? validated.data : { intent:"unknown", customer:null, items:[], amount:null, stated_balance:null, confidence:0.3, promise_date:null, ambiguous_amounts:[], missing:[] };
}
function guessName(t: string): string | null {
  // fallback: capitalized/known pattern "X ko", "X bhai", "X ji" in roman text
  const m = t.match(/([a-z]{3,})\s+(ko|bhai|ji|ke|ka)\b/);
  if (m && !["packet","kilo","total","aaj","pichli"].includes(m[1])) return m[1];
  const deva = t.match(/([\u0900-\u097F]{2,})\s*(को|भाई|जी|के|का)/);
  if (deva) return deva[1];
  return null;
}
export function needsRetry(e: Extracted, transcript: string): boolean {
  return e.confidence < 0.6 || isNoisy(transcript, e.confidence);
}
