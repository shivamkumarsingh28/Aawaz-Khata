import { devaToRoman, normalizeText, parseAmount } from "./numbers";
import { levenshtein, resolveCustomer, type CustomerLike } from "./customers";
import type { Extracted } from "./schema";
import { limitWarning, readBack, savedReply } from "./replies";
import { uiString, type Language } from "./strings";

export type DialogStage =
  | "idle" | "awaiting_command" | "awaiting_amount_choice" | "awaiting_customer_choice"
  | "awaiting_new_customer_confirm" | "awaiting_new_customer_name" | "awaiting_missing_name"
  | "awaiting_missing_amount" | "awaiting_limit_confirm" | "awaiting_mismatch_confirm"
  | "awaiting_entry_confirm" | "saving" | "done" | "cancelled";

export interface ChoiceOption { id: string; label: string; customer?: CustomerLike; amount?: number }
export interface PendingEntry {
  intent: "udhaar" | "jama"; transcript: string; confidence: number; customer: CustomerLike | null;
  customerName: string | null; items: Extracted["items"]; amount: number | null;
  statedBalance: number | null; promiseDate: string | null; ambiguousAmounts: number[];
  limitAcknowledged: boolean; mismatchAcknowledged: boolean; fromDemo: boolean;
}
export interface DialogState {
  stage: DialogStage; pending: PendingEntry | null; candidates: CustomerLike[];
  amountOptions: number[]; silenceCount: number; unclearCount: number; startedAt: number | null;
}
export type DialogEffect =
  | { type: "extract"; transcript: string; confidence: number }
  | { type: "resolveCustomer"; name: string }
  | { type: "createCustomer"; name: string }
  | { type: "saveEntry" }
  | { type: "undoEntry" }
  | { type: "queryBalance"; name: string }
  | { type: "getSummary" }
  | { type: "stockIn"; extracted: Extracted };
export type DialogButton =
  | { type: "yes" } | { type: "no" } | { type: "cancel" } | { type: "newCustomer" }
  | { type: "choice"; index: number } | { type: "amount"; amount: number };
export type DialogInput =
  | { kind: "start" }
  | { kind: "utterance"; text: string; confidence?: number | null }
  | { kind: "button"; action: DialogButton }
  | { kind: "timeout" }
  | { kind: "effectResult"; effect: "extract"; extracted: Extracted }
  | { kind: "effectResult"; effect: "resolveCustomer"; result: "one" | "many" | "none"; customer?: CustomerLike; candidates?: CustomerLike[]; name: string }
  | { kind: "effectResult"; effect: "createCustomer"; customer: CustomerLike; name: string }
  | { kind: "effectResult"; effect: "saveEntry"; entryId: number; balance: number; status: string }
  | { kind: "effectResult"; effect: "undoEntry"; balance: number }
  | { kind: "effectResult"; effect: "queryBalance"; customer: CustomerLike | null; candidates?: CustomerLike[]; name: string }
  | { kind: "effectResult"; effect: "getSummary"; udhaar: number; jama: number }
  | { kind: "effectResult"; effect: "stockIn"; ok: boolean };

export interface DialogOutput { state: DialogState; say: string[]; buttons: DialogButton[]; buttonsEnabled: boolean; effects: DialogEffect[]; listen: boolean; chatUser?: string; }
const YES = new Set(["haan","ha","han","ji","jee","sahi","sahee","theek","thik","thik hai","theek hai","kar do","likh do","likho","ok","okay","yes","bilkul","haa","sahi hai","ji haan","ji han","jee haँ","haँ"]);
const NO = new Set(["nahi","nahin","naheen","na","galat","mat","mat likho","nahi likho","galat hai"]);
const STOP = new Set(["cancel","band","bnd","band karo","bnd karo","ruko","chhodo","chodo","rahne do","rehne do","rahane do","band kar do"]);
const ORDINALS: Record<string, number> = { "1":0,"one":0,"pehla":0,"pehle":0,"pehla wala":0,"pehle wala":0,"first":0,"pahela":0,"pahala":0,"2":1,"two":1,"dusra":1,"doosra":1,"doosara":1,"dusra wala":1,"second":1,"3":2,"three":2,"teesra":2,"tisra":2,"third":2 };

export function normalizeAnswer(text: string): string {
  return devaToRoman(normalizeText(text || ""))
    .replace(/\bvala\b/g, "wala")
    .replace(/[।,.!?;:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
export function classifyShortAnswer(text: string): "yes" | "no" | "stop" | "unknown" {
  const t = normalizeAnswer(text);
  if (!t) return "unknown";
  if (STOP.has(t) || /(^| )(band karo|cancel|chhodo|rahne do|rehne do)( |$)/.test(t)) return "stop";
  if (NO.has(t) || /(^| )(nahi|nahin|galat|mat likho)( |$)/.test(t)) return "no";
  if (YES.has(t) || /(^| )(haan|likh do|kar do|ji haan|theek hai|sahi hai)( |$)/.test(t)) return "yes";
  return "unknown";
}
function ambiguousOptions(amount: number, options: number[]): number[] {
  if (options.length >= 2) return options;
  return amount === 100 ? [100, 60] : amount === 60 ? [60, 100] : amount === 50 ? [50, 55] : amount === 55 ? [55, 50] : [];
}
export function matchChoice(text: string, candidates: CustomerLike[]): number {
  const t = normalizeAnswer(text);
  if (!t) return -1;
  const ordinal = ORDINALS[t];
  if (ordinal != null) return ordinal < candidates.length ? ordinal : -1;
  if (/^\d+$/.test(t)) { const n = parseInt(t, 10) - 1; return n >= 0 && n < candidates.length ? n : -1; }
  const matches: number[] = [];
  candidates.forEach((c, idx) => {
    const names = [c.name, ...(c.aliases || [])].map(normalizeAnswer).filter(Boolean);
    const nameWords = new Set(names.flatMap(n => n.split(/\s+/)).filter(w => w.length > 2));
    for (const w of [...nameWords]) if (w.endsWith("wala") && w.length > 4) { nameWords.add(w.slice(0, -4)); nameWords.add(`${w.slice(0, -4)} wala`); }
    const distinctive = new Set([...nameWords].filter(w => candidates.every((other, oi) => oi === idx || !normalizeAnswer(`${other.name} ${(other.aliases || []).join(" ")}`).split(/\s+/).includes(w))));
    const queryWords = t.split(/\s+/).filter(Boolean);
    const fullHit = names.some(n => n === t || n.includes(t));
    const hit = fullHit || queryWords.some(q => distinctive.has(q) || [...distinctive].some(w => levenshtein(q, w) <= (q.length > 4 ? 2 : 1)));
    if (hit) matches.push(idx);
  });
  return matches.length === 1 ? matches[0] : matches.length > 1 ? -2 : -1;
}
export function parseAmountAnswer(text: string, allowed: number[] = []): { amount: number | null; ambiguous: number[] } {
  const parsed = parseAmount(text);
  if (parsed.amount == null) return { amount: null, ambiguous: [] };
  if (allowed.length && !allowed.includes(parsed.amount)) return { amount: null, ambiguous: [] };
  return { amount: parsed.amount, ambiguous: parsed.ambiguous.length ? parsed.ambiguous : ambiguousOptions(parsed.amount, []) };
}
export function initialDialog(now = Date.now()): DialogState {
  return { stage: "idle", pending: null, candidates: [], amountOptions: [], silenceCount: 0, unclearCount: 0, startedAt: null };
}
function out(state: DialogState, say: string[], buttons: DialogButton[], effects: DialogEffect[], listen = true, buttonsEnabled = !listen, chatUser?: string): DialogOutput {
  return { state, say, buttons, effects, listen, buttonsEnabled, chatUser };
}
function buttonsFor(state: DialogState): DialogButton[] {
  if (state.stage === "awaiting_amount_choice") return state.amountOptions.map(amount => ({ type: "amount" as const, amount }));
  if (state.stage === "awaiting_customer_choice") return state.candidates.map((_, index) => ({ type: "choice" as const, index }));
  if (state.stage === "awaiting_new_customer_confirm") return [{ type: "newCustomer" }, { type: "no" }];
  if (["awaiting_limit_confirm","awaiting_mismatch_confirm","awaiting_entry_confirm","awaiting_new_customer_name"].includes(state.stage)) return [{ type: "yes" }, { type: "no" }];
  return [];
}
function sayFor(state: DialogState, lang: Language): string[] {
  const p = state.pending;
  if (state.stage === "awaiting_amount_choice") return [uiString(lang, "sauAsk")];
  if (state.stage === "awaiting_customer_choice") return [`${uiString(lang, "chooseSuresh")} ${state.candidates.map(c => c.name).join(" ya ")}?`];
  if (state.stage === "awaiting_new_customer_confirm") return [uiString(lang, "dialogNewCustomer").replace("{name}", state.pending?.customerName || "")];
  if (state.stage === "awaiting_missing_amount") return [uiString(lang, "dialogAmountQuestion")];
  if (state.stage === "awaiting_missing_name" || state.stage === "awaiting_new_customer_name") return [uiString(lang, "dialogNameQuestion")];
  if (state.stage === "awaiting_entry_confirm" && p?.customer && p.amount != null) return [readBack(p.customer.name, p.amount, p.intent)];
  if (state.stage === "awaiting_limit_confirm" && p?.customer && p.amount != null) return [limitWarning(p.customer.name, p.customer.credit_limit ?? 0, (p.customer.balance ?? 0) + p.amount), uiString(lang, "dialogShortConfirm")];
  if (state.stage === "awaiting_mismatch_confirm" && p?.customer) return [uiString(lang, "dialogMismatch").replace("{stated}", String(p.statedBalance)).replace("{balance}", String(p.customer.balance ?? 0))];
  return [];
}
function unresolved(state: DialogState, lang: Language, chatUser?: string): DialogOutput {
  const next = { ...state, unclearCount: state.unclearCount + 1 };
  const say = [uiString(lang, "dialogUnclear"), ...sayFor(state, lang)];
  if (next.unclearCount >= 2) return out(next, say, buttonsFor(state), [], false, true, chatUser);
  return out(next, say, buttonsFor(state), [], true, true, chatUser);
}
function toConfirm(state: DialogState, lang: Language): DialogOutput {
  const p = state.pending!;
  if (p.intent === "udhaar" && !p.limitAcknowledged && (p.customer?.credit_limit ?? 0) > 0 && (p.customer!.balance ?? 0) + (p.amount ?? 0) > (p.customer!.credit_limit ?? 0)) {
    const next = { ...state, stage: "awaiting_limit_confirm" as const, unclearCount: 0, silenceCount: 0 };
    return out(next, sayFor(next, lang), buttonsFor(next), []);
  }
  if (!p.mismatchAcknowledged && p.statedBalance != null && p.customer && p.customer.balance !== p.statedBalance) {
    const next = { ...state, stage: "awaiting_mismatch_confirm" as const, unclearCount: 0, silenceCount: 0 };
    return out(next, sayFor(next, lang), buttonsFor(next), []);
  }
  const next = { ...state, stage: "awaiting_entry_confirm" as const, unclearCount: 0, silenceCount: 0 };
  return out(next, sayFor(next, lang), buttonsFor(next), []);
}
function withCustomer(state: DialogState, customer: CustomerLike, lang: Language): DialogOutput {
  const pending = { ...state.pending!, customer, customerName: customer.name };
  const next = { ...state, pending };
  if (pending.amount == null) { const s = { ...next, stage: "awaiting_missing_amount" as const, unclearCount: 0, silenceCount: 0 }; return out(s, sayFor(s, lang), buttonsFor(s), []); }
  if (pending.ambiguousAmounts.length >= 2) { const s = { ...next, stage: "awaiting_amount_choice" as const, amountOptions: pending.ambiguousAmounts, unclearCount: 0, silenceCount: 0 }; return out(s, sayFor(s, lang), buttonsFor(s), []); }
  return toConfirm(next, lang);
}
function displayName(name: string | null): string | null {
  if (!name) return name;
  return name === name.toLowerCase() ? name.replace(/\b\w/g, c => c.toUpperCase()) : name;
}
function startPending(state: DialogState, extracted: Extracted, transcript: string, confidence: number, fromDemo: boolean): DialogState {
  return { ...state, pending: { intent: extracted.intent === "jama" ? "jama" : "udhaar", transcript, confidence, customer: null, customerName: displayName(extracted.customer), items: extracted.items, amount: extracted.amount, statedBalance: extracted.stated_balance, promiseDate: extracted.promise_date, ambiguousAmounts: extracted.ambiguous_amounts, limitAcknowledged: false, mismatchAcknowledged: false, fromDemo }, candidates: [], amountOptions: [] };
}

export function stepDialog(state: DialogState, input: DialogInput, lang: Language = "hi", now = Date.now()): DialogOutput {
  if (state.startedAt != null && now - state.startedAt > 120_000 && state.stage !== "idle" && state.stage !== "done" && state.stage !== "cancelled") {
    const next = { ...initialDialog(now), stage: "cancelled" as const }; return out(next, [uiString(lang, "dialogSessionTimeout")], [], [], false, false);
  }
  if (input.kind === "button" && input.action.type === "cancel") { const next = { ...initialDialog(now), stage: "cancelled" as const }; return out(next, [uiString(lang, "dialogCancelled")], [], [], false, false); }
  if (input.kind === "start") { const next = { ...initialDialog(now), stage: "awaiting_command" as const, startedAt: now }; return out(next, [], [], []); }
  if (state.stage === "awaiting_command") {
    if (input.kind === "timeout") return handleTimeout(state, lang);
    if (input.kind === "utterance") {
      if (classifyShortAnswer(input.text) === "stop") { const next = { ...initialDialog(now), stage: "cancelled" as const }; return out(next, [uiString(lang, "dialogCancelled")], [], [], false, false, input.text); }
      if (!input.text.trim() || (input.confidence != null && input.confidence < 0.6 && input.text.trim().split(/\s+/).length < 2)) return unresolved(state, lang, input.text);
      return out(state, [], [], [{ type: "extract", transcript: input.text, confidence: input.confidence ?? 0.9 }], false, false, input.text);
    }
    if (input.kind === "effectResult" && input.effect === "extract") {
      const ex = input.extracted;
      if (ex.intent === "daily_summary") return out(state, [], [], [{ type: "getSummary" }], false, false);
      if (ex.intent === "undo") return out(state, [], [], [{ type: "undoEntry" }], false, false);
      if (ex.intent === "stock_in") return out(state, [], [], [{ type: "stockIn", extracted: ex }], false, false);
      if (ex.intent === "balance_query") return out(state, [], [], [{ type: "queryBalance", name: ex.customer || "" }], false, false);
      if (ex.intent !== "udhaar" && ex.intent !== "jama") return unresolved(state, lang);
      const pendingState = startPending(state, ex, "", ex.confidence, false);
      if (!ex.customer) { const s = { ...pendingState, stage: "awaiting_missing_name" as const }; return out(s, sayFor(s, lang), buttonsFor(s), []); }
      return out(pendingState, [], [], [{ type: "resolveCustomer", name: ex.customer }], false, false);
    }
    if (input.kind === "effectResult" && input.effect === "resolveCustomer") {
      if (input.result === "one" && input.customer) return withCustomer(state, input.customer, lang);
      if (input.result === "many") { const s = { ...state, stage: "awaiting_customer_choice" as const, candidates: input.candidates || [], unclearCount: 0, silenceCount: 0 }; return out(s, sayFor(s, lang), buttonsFor(s), []); }
      const s = { ...state, stage: "awaiting_new_customer_confirm" as const, unclearCount: 0, silenceCount: 0 }; return out(s, sayFor(s, lang), buttonsFor(s), []);
    }
    if (input.kind === "effectResult" && input.effect === "queryBalance") {
      if (input.customer) return out({ ...initialDialog(now), stage: "done" as const }, [`${input.customer.name} ka total ₹${input.customer.balance ?? 0} baki hai.`], [], [], false, false);
      if (input.candidates?.length) { const s = { ...state, stage: "awaiting_customer_choice" as const, candidates: input.candidates }; return out(s, sayFor(s, lang), buttonsFor(s), []); }
      return out({ ...initialDialog(now), stage: "done" as const }, [uiString(lang, "nameNotUnderstood")], [], [], false, false);
    }
    if (input.kind === "effectResult" && input.effect === "getSummary") return out({ ...initialDialog(now), stage: "done" as const }, [`Aaj ka kul udhaar ₹${input.udhaar} hua. Jama ₹${input.jama}.`], [], [], false, false);
    if (input.kind === "effectResult" && input.effect === "undoEntry") return out({ ...initialDialog(now), stage: "done" as const }, ["Pichli entry hata di"], [], [], false, false);
    if (input.kind === "effectResult" && input.effect === "stockIn") return out({ ...initialDialog(now), stage: "done" as const }, [uiString(lang, "stockAdded")], [], [], false, false);
  }
  if (input.kind === "timeout") return handleTimeout(state, lang);
  if (input.kind === "effectResult" && input.effect === "createCustomer") return withCustomer({ ...state, pending: { ...state.pending!, customerName: input.name } }, input.customer, lang);
  if (input.kind === "effectResult" && input.effect === "saveEntry") {
    const p = state.pending!;
    const say = input.status === "pending_approval" ? [uiString(lang, "helperApproval").replace("{amount}", String(p.amount ?? 0))] : [savedReply(p.customer?.name || p.customerName || "", p.amount ?? 0, input.balance)];
    return out({ ...initialDialog(now), stage: "done" as const }, say, [], [], false, false);
  }
  if (input.kind === "effectResult" && input.effect === "resolveCustomer" && state.pending) {
    if (input.result === "one" && input.customer) return withCustomer(state, input.customer, lang);
    if (input.result === "many") { const s = { ...state, stage: "awaiting_customer_choice" as const, candidates: input.candidates || [] }; return out(s, sayFor(s, lang), buttonsFor(s), []); }
    const s = { ...state, stage: "awaiting_new_customer_confirm" as const, pending: { ...state.pending, customerName: input.name } }; return out(s, sayFor(s, lang), buttonsFor(s), []);
  }
  if (input.kind === "button") return handleButton(state, input.action, lang);
  if (input.kind !== "utterance") return out(state, [], buttonsFor(state), []);
  const answer = input.text;
  const cls = classifyShortAnswer(answer);
  if (cls === "stop") { const next = { ...initialDialog(now), stage: "cancelled" as const }; return out(next, [uiString(lang, "dialogCancelled")], [], [], false, false, answer); }
  switch (state.stage) {
    case "awaiting_amount_choice": {
      const parsed = parseAmountAnswer(answer, state.amountOptions);
      if (parsed.amount == null) return unresolved(state, lang, answer);
      // The selected option itself disambiguates, even if parseAmount would flag the bare word.
      return toConfirm({ ...state, pending: { ...state.pending!, amount: parsed.amount, ambiguousAmounts: [] }, unclearCount: 0, silenceCount: 0 }, lang);
    }
    case "awaiting_customer_choice": {
      const idx = matchChoice(answer, state.candidates);
      if (idx < 0) return unresolved(state, lang, answer);
      const c = state.candidates[idx];
      if (!state.pending) return out({ ...initialDialog(now), stage: "done" as const }, [`${c.name} ka total ₹${c.balance ?? 0} baki hai.`], [], [], false, false, answer);
      return { ...withCustomer(state, c, lang), chatUser: answer };
    }
    case "awaiting_new_customer_confirm":
      if (cls === "yes") return out(state, [], [], [{ type: "createCustomer", name: state.pending?.customerName || "" }], false, false, answer);
      if (cls === "no") { const s = { ...state, stage: "awaiting_new_customer_name" as const, unclearCount: 0, silenceCount: 0 }; return out(s, [uiString(lang, "dialogCorrectName")], buttonsFor(s), [], true, true, answer); }
      return unresolved(state, lang, answer);
    case "awaiting_new_customer_name":
    case "awaiting_missing_name": {
      const name = answer.trim();
      if (!name || cls !== "unknown") return unresolved(state, lang, answer);
      return out({ ...state, pending: { ...state.pending!, customerName: displayName(name) } }, [], [], [{ type: "resolveCustomer", name }], false, false, answer);
    }
    case "awaiting_missing_amount": {
      const parsed = parseAmountAnswer(answer);
      if (parsed.amount == null) return unresolved(state, lang, answer);
      if (parsed.ambiguous.length >= 2) { const s = { ...state, stage: "awaiting_amount_choice" as const, amountOptions: parsed.ambiguous, pending: { ...state.pending!, amount: parsed.amount, ambiguousAmounts: parsed.ambiguous } }; return out(s, sayFor(s, lang), buttonsFor(s), [], true, true, answer); }
      return toConfirm({ ...state, pending: { ...state.pending!, amount: parsed.amount }, unclearCount: 0, silenceCount: 0 }, lang);
    }
    case "awaiting_limit_confirm":
      if (cls === "yes") return toConfirm({ ...state, pending: { ...state.pending!, limitAcknowledged: true }, unclearCount: 0, silenceCount: 0 }, lang);
      if (cls === "no") { const next = { ...initialDialog(now), stage: "cancelled" as const }; return out(next, [uiString(lang, "dialogCancelled")], [], [], false, false, answer); }
      return unresolved(state, lang, answer);
    case "awaiting_mismatch_confirm":
      if (cls === "yes") return toConfirm({ ...state, pending: { ...state.pending!, mismatchAcknowledged: true }, unclearCount: 0, silenceCount: 0 }, lang);
      if (cls === "no") { const next = { ...initialDialog(now), stage: "cancelled" as const }; return out(next, [uiString(lang, "dialogCancelled")], [], [], false, false, answer); }
      return unresolved(state, lang, answer);
    case "awaiting_entry_confirm":
      if (cls === "yes") { const s = { ...state, stage: "saving" as const }; return out(s, [], [], [{ type: "saveEntry" }], false, false, answer); }
      if (cls === "no") { const next = { ...initialDialog(now), stage: "cancelled" as const }; return out(next, [uiString(lang, "dialogCancelled")], [], [], false, false, answer); }
      return unresolved(state, lang, answer);
    default: return out(state, [], buttonsFor(state), []);
  }
}
function handleTimeout(state: DialogState, lang: Language): DialogOutput {
  if (state.stage === "idle" || state.stage === "done" || state.stage === "cancelled") return out(state, [], [], [], false, false);
  if (state.silenceCount === 0) { const s = { ...state, silenceCount: 1 }; return out(s, [uiString(lang, "dialogShortConfirm")], buttonsFor(state), [], true, true); }
  const s = { ...state, stage: state.stage, silenceCount: 2 };
  return out(s, [uiString(lang, "dialogButtonsReady")], buttonsFor(state), [], false, true);
}
function handleButton(state: DialogState, action: DialogButton, lang: Language): DialogOutput {
  if (action.type === "yes") return stepDialog(state, { kind: "utterance", text: "haan", confidence: 1 }, lang);
  if (action.type === "no") {
    if (state.stage === "awaiting_new_customer_confirm") return stepDialog(state, { kind: "utterance", text: "nahi", confidence: 1 }, lang);
    const next = { ...initialDialog(), stage: "cancelled" as const }; return out(next, [uiString(lang, "dialogCancelled")], [], [], false, false);
  }
  if (action.type === "newCustomer") return out(state, [], [], [{ type: "createCustomer", name: state.pending?.customerName || "" }], false, false);
  if (action.type === "choice" && state.candidates[action.index]) {
    const c = state.candidates[action.index];
    if (!state.pending) return out({ ...initialDialog(), stage: "done" as const }, [`${c.name} ka total ₹${c.balance ?? 0} baki hai.`], [], [], false, false);
    return withCustomer(state, c, lang);
  }
  if (action.type === "amount") return toConfirm({ ...state, pending: { ...state.pending!, amount: action.amount, ambiguousAmounts: [] } }, lang);
  return out(state, [], buttonsFor(state), []);
}
export { resolveCustomer };
