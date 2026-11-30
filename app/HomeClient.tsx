"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import type { VoiceState } from "@/lib/stateMachine";
import { isYes, isNo, amountToWords } from "@/lib/numbers";
import { needsRetry } from "@/lib/parser";
import { queueEntry, queuedCount, syncQueue } from "@/lib/offline";
import { STRINGS, balanceReply, dailyReply, limitWarning, readBack, savedReply, uiString, initialDialog, stepDialog, type DialogButton, type DialogInput, type DialogOutput, type DialogState } from "@/packages/core/src";
import demoScript from "@/packages/core/demoScript.json";

type Cust = any; type Entry = any;
const T = STRINGS;

let voicesCache: SpeechSynthesisVoice[] = [];
function refreshVoices() { try { voicesCache = speechSynthesis.getVoices(); } catch {} }
if (typeof window !== "undefined" && "speechSynthesis" in window) { try { refreshVoices(); speechSynthesis.addEventListener("voiceschanged", refreshVoices); } catch {} }
function pickVoice(): SpeechSynthesisVoice | null {
  return voicesCache.find(v => v.lang === "hi-IN") || voicesCache.find(v => v.lang === "en-IN") || voicesCache[0] || null;
}
let speakChain: Promise<void> = Promise.resolve();
function speakOnce(text: string): Promise<void> {
  return new Promise((resolve) => {
    try {
      if (!("speechSynthesis" in window)) { setTimeout(resolve, Math.min(1200, 250 + text.length * 30)); return; }
      const u = new SpeechSynthesisUtterance(text); u.lang = "hi-IN"; u.rate = 0.95;
      const voice = pickVoice(); if (voice) u.voice = voice;
      let done = false; const finish = () => { if (!done) { done = true; resolve(); } };
      u.onend = finish; u.onerror = finish;
      setTimeout(finish, 1500 + text.length * 90);
      speechSynthesis.speak(u);
    } catch { resolve(); }
  });
}
function speak(text: string): Promise<void> {
  speakChain = speakChain.then(() => speakOnce(text));
  return speakChain;
}
function cancelSpeech() { try { speechSynthesis.cancel(); } catch {} speakChain = Promise.resolve(); }
function waLink(c: Cust) {
  const upi = process.env.NEXT_PUBLIC_SHOP_UPI || "kirana@paytm";
  const msg = `Namaste ${c.name} ji, aapka ₹${c.balance} baki hai. Kripya jama karein. UPI: upi://pay?pa=${upi}&pn=Kirana&am=${c.balance}&cu=INR — Aawaz Khata`;
  return `https://wa.me/91${(c.phone||"").replace(/\D/g,"").slice(-10)}?text=${encodeURIComponent(msg)}`;
}

const DEMO_CAPTIONS: Record<string, string> = {
  "voice-entry": "1️⃣ Voice Entry — बोलो, app लिखेगा (Hindi number words + items)",
  "confirm-entry": "2️⃣ Confirm — ‘haan’ बोलो या button दबाओ, entry save",
  "two-suresh": "3️⃣ दो Suresh? — Disambiguation: कौन-सा वाला चुनो",
  "noise-first": "4️⃣ शोर / Noise — साफ़ आवाज़ नहीं तो retry",
  "noise-retry": "4️⃣ Noise retry — दूसरी बार keypad fallback तैयार",
  "undo": "5️⃣ Undo — ‘Pichli entry hata do’ (append-only reversal)",
  "balance-query": "6️⃣ Balance Query — ‘Mukesh ka total kitna baki?’",
  "daily-summary": "7️⃣ Daily Summary — आज का पूरा हिसाब",
};

export default function Home({ initialConfig }: { initialConfig?: any } = {}) {
  const [lang, setLang] = useState<"hi"|"en">("hi");
  const t = T[lang];
  const [screen, setScreen] = useState("home");
  const [state, setState] = useState<VoiceState>("idle");
  const [interim, setInterim] = useState("");
  const [status, setStatus] = useState("");
  const [customers, setCustomers] = useState<Cust[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [stock, setStock] = useState<any[]>([]);
  const [extracted, setExtracted] = useState<any>(null);
  const [resolved, setResolved] = useState<Cust|null>(null);
  const [candidates, setCandidates] = useState<Cust[]>([]);
  const [selected, setSelected] = useState<Cust|null>(null);
  const [failCount, setFailCount] = useState(0);
  const [showManual, setShowManual] = useState(false);
  const [manual, setManual] = useState("");
  const [role, setRole] = useState<"owner"|"helper">("owner");
  const [confidenceThreshold, setConfidenceThreshold] = useState(0.6);
  const [undoEntry, setUndoEntry] = useState<Entry|null>(null);
  const [pendingSync, setPendingSync] = useState(0);
  const [flag, setFlag] = useState("");
  const [search, setSearch] = useState("");
  const recRef = useRef<any>(null);
  const silenceRef = useRef<any>(null);
  const [demoIdx, setDemoIdx] = useState(0);
  const [autoDemo, setAutoDemo] = useState(false);
  const [demoCaption, setDemoCaption] = useState("");
  const [serverConfig, setServerConfig] = useState<any>(initialConfig ?? null);
  const [speechEngine, setSpeechEngine] = useState<"auto"|"browser"|"wispr">("auto");
  const [wisprAvailable, setWisprAvailable] = useState<boolean | null>(null);
  const [wisprSessionFallback, setWisprSessionFallback] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const wisprActiveRef = useRef(false);
  const wisprBusyRef = useRef(false);
  const dialogRef = useRef<DialogState>(initialDialog());
  const customersRef = useRef<Cust[]>([]);
  const roleRef = useRef<"owner"|"helper">("owner");
  const sessionActiveRef = useRef(false);
  const activeRecRef = useRef<any>(null);
  const stopListenRef = useRef<(() => void) | null>(null);
  const [dialogStage, setDialogStage] = useState("idle");
  const [dialogButtons, setDialogButtons] = useState<DialogButton[]>([]);
  const [dialogButtonsEnabled, setDialogButtonsEnabled] = useState(true);
  const [chat, setChat] = useState<{ role: "app" | "user"; text: string }[]>([]);
  const [handsFree, setHandsFree] = useState(false);
  const [isSpeakingUi, setIsSpeakingUi] = useState(false);
  const debugRef = useRef(false);
  useEffect(() => { customersRef.current = customers; }, [customers]);
  useEffect(() => { roleRef.current = role; }, [role]);
  useEffect(() => { try { debugRef.current = new URLSearchParams(window.location.search).get("debug") === "1"; } catch {} try { const saved = window.localStorage.getItem("aawaz-hands-free"); if (saved === "1") setHandsFree(true); } catch {} }, []);
  useEffect(() => { try { window.localStorage.setItem("aawaz-hands-free", handsFree ? "1" : "0"); } catch {} }, [handsFree]);
  function dlog(...args: any[]) { if (process.env.NODE_ENV !== "production" || debugRef.current) console.log("[dialog]", ...args); }

  const refresh = useCallback(async () => {
    try {
      const [c, s, st] = await Promise.all([fetch("/api/customers").then(r=>r.json()), fetch("/api/summary").then(r=>r.json()), fetch("/api/stock").then(r=>r.json())]);
      setCustomers(c); setSummary(s); setStock(st);
      if (selected) { const e = await fetch(`/api/entries?customer_id=${selected.id}`).then(r=>r.json()); setEntries(e); }
      setPendingSync(await queuedCount());
    } catch {}
  }, [selected]);
  useEffect(()=>{ refresh(); const on = async()=>{ const n=await syncQueue(); if(n) refresh(); }; window.addEventListener("online", on); return ()=>window.removeEventListener("online", on); }, [refresh]);
  useEffect(()=>{ if (!initialConfig) fetch("/api/config").then(r=>r.json()).then(setServerConfig).catch(()=>{}); if (!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)) setShowManual(true); }, []); // eslint-disable-line
  useEffect(()=>{ try { const saved = window.localStorage.getItem("aawaz-speech-engine"); if (saved === "auto" || saved === "browser" || saved === "wispr") setSpeechEngine(saved); } catch {} }, []);
  useEffect(()=>{ try { window.localStorage.setItem("aawaz-speech-engine", speechEngine); } catch {} }, [speechEngine]);
  useEffect(()=>{
    fetch("/api/transcribe").then(r=>r.json()).then((d:any)=>{
      const avail = Boolean(d?.providers?.wispr);
      setWisprAvailable(avail);
      if (avail) fetch("/api/transcribe?warmup=1").catch(()=>{});
    }).catch(()=>setWisprAvailable(false));
  }, []);

  const fail = useCallback((msg: string) => {
    setState("error"); speak(msg); setStatus(msg);
    setFailCount(f => { const n = f + 1; if (n >= 2) { setShowManual(true); setStatus(msg + " — अब keypad / ग्राहक चुनें (After 2 tries, use keypad)"); } return n; });
    setTimeout(()=>setState("idle"), 800);
  }, []);

  function extractErrorMessage(res: Response | null, data: any, err: unknown): string {
    if (process.env.NODE_ENV !== "production") console.error("[voice] extract failed:", { status: res?.status, data, err });
    if (err instanceof TypeError) return "Server se connect nahi ho paya — net/app check karein, phir mic dabayein";
    const status = res?.status;
    if (status === 400) return "Request samajh nahi aaya (400) — phir se bolein ya neeche likhein";
    if (status != null && status >= 500) return `Server me dikkat hai (${status}) — thodi der rukkar phir mic dabayein`;
    if (data?.intent === "unknown") return "Samajh nahi aaya — naam aur rupaye ke saath phir se bolein";
    return "Samajh nahi aaya — phir se bolein, ya neeche likhein";
  }

  function speechErrorMessage(kind: string): string {
    switch (kind) {
      case "not-allowed":
      case "service-not-allowed":
        return "Mic ki anumati nahi mili — browser settings me mic allow karein, ya neeche likhein";
      case "no-speech":
        return "Kuch sunai nahi diya — thoda paas/laud bolein, phir mic dabayein";
      case "audio-capture":
        return "Mic nahi mila — mic jodne/check karke phir mic dabayein, ya neeche likhein";
      case "network":
        return "Speech service se connect nahi hua (network) — net check karke phir mic dabayein";
      case "language-not-supported":
        return "Ye bhasha support nahi hai — Chrome/Edge me hi-IN ke saath try karein, ya neeche likhein";
      case "aborted":
        return "Recording ruk gayi — phir se mic dabayein";
      default:
        return "आवाज़ साफ़ नहीं आई, फिर से बोलिए";
    }
  }

  function syncDialogUi(output: DialogOutput) {
    dialogRef.current = output.state;
    setDialogStage(output.state.stage);
    setDialogButtons(output.buttons);
    setDialogButtonsEnabled(output.buttonsEnabled);
    const p: any = output.state.pending;
    if (p) {
      setExtracted({ intent: p.intent, customer: p.customerName, items: p.items, amount: p.amount, stated_balance: p.statedBalance, promise_date: p.promiseDate, ambiguous_amounts: p.ambiguousAmounts, transcript: p.transcript, confidence: p.confidence });
      setResolved(p.customer || null);
      if (p.customer && p.statedBalance != null && p.customer.balance !== p.statedBalance) setFlag(`⚠️ Baki mismatch: aapne kaha ₹${p.statedBalance}, khata me ₹${p.customer.balance} hai`);
      else setFlag("");
    } else if (output.state.stage === "done" || output.state.stage === "cancelled" || output.state.stage === "idle") { setExtracted(null); setResolved(null); }
    setCandidates(output.state.candidates || []);
    dlog("state", output.state.stage, "say", output.say, "effects", output.effects.map(e => e.type), "listen", output.listen);
  }

  async function executeDialogEffects(output: DialogOutput): Promise<DialogOutput> {
    let current = output;
    for (const effect of output.effects) {
      dlog("effect", effect.type);
      if (effect.type === "extract") {
        setState("extracting");
        try {
          const extractRes = await fetch("/api/extract", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ transcript: effect.transcript, confidence: effect.confidence }) });
          const ex = await extractRes.json().catch(() => null);
          if (!extractRes.ok || !ex || typeof ex.intent !== "string") { setShowManual(true); fail(extractErrorMessage(extractRes, ex, null)); return finishSession(current, false); }
          if (needsRetry(ex, effect.transcript, confidenceThreshold) && ex.intent !== "udhaar" && ex.intent !== "jama") { /* dialog handles unclear via its own grammar */ }
          current = stepDialog(current.state, { kind: "effectResult", effect: "extract", extracted: ex }, lang);
          syncDialogUi(current);
          if (current.effects.length) current = await executeDialogEffects(current);
        } catch (err) { setShowManual(true); fail(extractErrorMessage(null, null, err)); return finishSession(current, false); }
      } else if (effect.type === "resolveCustomer" || effect.type === "queryBalance") {
        const { resolveCustomer } = await import("@/lib/customers");
        const result = resolveCustomer(effect.name, customersRef.current);
        if (effect.type === "queryBalance") {
          if (result.kind === "one") { setSelected(result.customer); setScreen("ledger"); }
          current = stepDialog(current.state, { kind: "effectResult", effect: "queryBalance", name: effect.name, customer: result.kind === "one" ? result.customer : null, candidates: result.kind === "many" ? result.candidates : undefined }, lang);
        } else {
          current = stepDialog(current.state, { kind: "effectResult", effect: "resolveCustomer", name: effect.name, result: result.kind, customer: result.kind === "one" ? result.customer : undefined, candidates: result.kind === "many" ? result.candidates : undefined }, lang);
        }
        syncDialogUi(current);
        if (current.effects.length) current = await executeDialogEffects(current);
      } else if (effect.type === "createCustomer") {
        try {
          const r = await fetch("/api/customers", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: effect.name }) });
          const data = await r.json().catch(() => null);
          if (!r.ok || !data?.id) { setShowManual(true); fail("Naya khata nahi bana — neeche naam likhkar banayein"); return finishSession(current, false); }
          const customer = { id: data.id, name: effect.name, aliases: [effect.name], phone: "", credit_limit: 2000, balance: 0 };
          await refresh();
          current = stepDialog(current.state, { kind: "effectResult", effect: "createCustomer", name: effect.name, customer }, lang);
          syncDialogUi(current);
          if (current.effects.length) current = await executeDialogEffects(current);
        } catch { setShowManual(true); fail("Server se connect nahi ho paya — net/app check karein"); return finishSession(current, false); }
      } else if (effect.type === "saveEntry") {
        const saved = await savePendingEntry(current.state.pending);
        if (!saved) return finishSession(current, false);
        if (saved.queued) { setStatus(uiString(lang, "offlinePending")); return finishSession(current, true); }
        current = stepDialog(current.state, { kind: "effectResult", effect: "saveEntry", entryId: saved.id, balance: saved.balance, status: saved.status }, lang);
        syncDialogUi(current);
        if (current.effects.length) current = await executeDialogEffects(current);
      } else if (effect.type === "undoEntry") {
        try {
          const list = await fetch("/api/entries").then(r => r.json());
          const last = Array.isArray(list) ? list.find((e: any) => e.status === "saved") : null;
          let balance = 0;
          if (last) { const r = await fetch("/api/entries", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: last.id, action: "undo" }) }).then(x => x.json()); balance = r.balance ?? 0; }
          current = stepDialog(current.state, { kind: "effectResult", effect: "undoEntry", balance }, lang);
          syncDialogUi(current); refresh();
        } catch { fail("Server se connect nahi ho paya — net/app check karein"); return finishSession(current, false); }
      } else if (effect.type === "getSummary") {
        try {
          const s = await fetch("/api/summary").then(r => r.json());
          setSummary(s);
          current = stepDialog(current.state, { kind: "effectResult", effect: "getSummary", udhaar: s?.today?.udhaar ?? 0, jama: s?.today?.jama ?? 0 }, lang);
          syncDialogUi(current); setScreen("summary");
        } catch { fail("Server se connect nahi ho paya — net/app check karein"); return finishSession(current, false); }
      } else if (effect.type === "stockIn") {
        try {
          const ex: any = effect.extracted;
          for (const it of ex.items.length ? ex.items : [{ name: "samaan", qty: ex.amount || 1, unit: "packet" }]) await fetch("/api/stock", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(it) });
          current = stepDialog(current.state, { kind: "effectResult", effect: "stockIn", ok: true }, lang);
          syncDialogUi(current); refresh(); setScreen("stock");
        } catch { fail("Server se connect nahi ho paya — net/app check karein"); return finishSession(current, false); }
      }
    }
    return current;
  }

  async function savePendingEntry(pending: any): Promise<{ id: number; balance: number; status: string; queued?: boolean } | null> {
    if (!pending?.customer || pending.amount == null) return null;
    setState("saving");
    const payload = { customer_id: pending.customer.id, type: pending.intent === "jama" ? "jama" : "udhaar", amount: pending.amount, items: pending.items || [], transcript: pending.transcript || "", confidence: pending.confidence ?? 0.9, created_by: roleRef.current, promise_date: pending.promiseDate };
    try {
      if (!navigator.onLine) { await queueEntry(payload); setPendingSync(await queuedCount()); return { id: 0, balance: pending.customer.balance ?? 0, status: "saved", queued: true }; }
      const r = await fetch("/api/entries", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const data = await r.json().catch(() => null);
      if (!r.ok) { setStatus("Save nahi hua: " + (data?.error || r.status)); setShowManual(true); return null; }
      setUndoEntry({ id: data.id, amount: pending.amount, customer_name: pending.customer.name });
      setTimeout(() => setUndoEntry(null), 5000);
      refresh();
      return { id: data.id, balance: data.balance, status: data.status };
    } catch { await queueEntry(payload); setPendingSync(await queuedCount()); return { id: 0, balance: pending.customer.balance ?? 0, status: "saved", queued: true }; }
  }

  function finishSession(output: DialogOutput, ok = true): DialogOutput {
    sessionActiveRef.current = false;
    setState("idle");
    return output;
  }

  async function presentDialogOutput(output: DialogOutput, opts: { listen?: boolean } = {}): Promise<void> {
    let current = output;
    if (current.effects.length) current = await executeDialogEffects(current);
    syncDialogUi(current);
    for (const text of current.say) {
      setChat(c => [...c.slice(-19), { role: "app" as const, text }]);
      setStatus(text);
      setIsSpeakingUi(true);
      await speak(text);
      setIsSpeakingUi(false);
      await new Promise(r => setTimeout(r, 400));
    }
    if (current.state.stage === "done" || current.state.stage === "cancelled") {
      const wasDone = current.state.stage === "done";
      finishSession(current);
      if (wasDone && handsFree && sessionWantedRef.current) { startConversation(); }
      return;
    }
    if (opts.listen === false || !current.listen) { setDialogButtonsEnabled(true); return; }
    await listenForAnswer(current);
  }

  async function feedDialog(input: DialogInput, opts: { listen?: boolean } = {}): Promise<void> {
    if ((input as any).chatUser || (input.kind === "utterance" && input.text)) setChat(c => [...c.slice(-19), { role: "user" as const, text: (input as any).text }]);
    dlog("input", input);
    const output = stepDialog(dialogRef.current, input, lang);
    await presentDialogOutput(output, opts);
  }

  const sessionWantedRef = useRef(false);

  async function listenForAnswer(current: DialogOutput): Promise<void> {
    if (!sessionActiveRef.current) return;
    setState("listening"); setStatus(uiString(lang, "dialogListening"));
    const result = await listenOnce({ maxMs: 7000, silenceMs: 1500 });
    dlog("listen result", result);
    if (!sessionActiveRef.current) return;
    if (result.reason === "stopped") return;
    if (result.reason === "error") {
      sessionActiveRef.current = false;
      setShowManual(true);
      setStatus(speechErrorMessage(result.errorCode || "unknown"));
      setDialogButtonsEnabled(true);
      setState("idle");
      return;
    }
    if (result.reason === "silence" || result.reason === "no-speech" || !result.transcript) {
      await feedDialog({ kind: "timeout" });
      return;
    }
    setInterim(result.transcript);
    await feedDialog({ kind: "utterance", text: result.transcript, confidence: result.confidence });
  }

  type ListenResult = { transcript: string; confidence: number | null; reason: "result" | "silence" | "no-speech" | "error" | "stopped"; errorCode?: string };
  async function listenOnce(opts: { maxMs: number; silenceMs: number }): Promise<ListenResult> {
    const useWispr = !wisprSessionFallback && (speechEngine === "wispr" || (speechEngine === "auto" && wisprAvailable === true));
    if (speechEngine === "wispr" && wisprAvailable === false) setStatus("Wispr key not set — browser speech use ho rahi hai");
    if (useWispr) return listenOnceWispr();
    return listenOnceBrowser(opts);
  }

  function listenOnceBrowser(opts: { maxMs: number; silenceMs: number }): Promise<ListenResult> {
    return new Promise((resolve) => {
      if (!window.isSecureContext) { resolve({ transcript: "", confidence: null, reason: "error", errorCode: "insecure" }); return; }
      const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (!SR) { resolve({ transcript: "", confidence: null, reason: "error", errorCode: "unsupported" }); return; }
      let settled = false;
      let finalText = ""; let finalConf: number | null = null;
      let silenceTimer: any = null; let maxTimer: any = null;
      const finish = (r: ListenResult) => { if (settled) return; settled = true; clearTimeout(silenceTimer); clearTimeout(maxTimer); try { rec.stop(); } catch {} resolve(r); };
      let rec: any;
      try { rec = new SR(); } catch { resolve({ transcript: "", confidence: null, reason: "error", errorCode: "unsupported" }); return; }
      activeRecRef.current = rec;
      stopListenRef.current = () => finish({ transcript: "", confidence: null, reason: "stopped" });
      rec.lang = "hi-IN"; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 3;
      const armSilence = () => { clearTimeout(silenceTimer); silenceTimer = setTimeout(() => finish(finalText.trim() ? { transcript: finalText.trim(), confidence: finalConf, reason: "result" } : { transcript: "", confidence: null, reason: "silence" }), opts.silenceMs); };
      rec.onresult = (e: any) => {
        let interimText = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const alt = e.results[i][0];
          if (e.results[i].isFinal) { finalText += alt.transcript; const c = alt?.confidence; if (typeof c === "number" && Number.isFinite(c) && c > 0) finalConf = finalConf == null ? c : Math.min(finalConf, c); }
          else interimText += alt.transcript;
        }
        setInterim(interimText || finalText); setMicLevel(finalText || interimText ? 0.5 : 0.1);
        armSilence();
      };
      rec.onerror = (e: any) => finish({ transcript: "", confidence: null, reason: "error", errorCode: e?.error || "unknown" });
      rec.onend = () => { if (!settled) finish(finalText.trim() ? { transcript: finalText.trim(), confidence: finalConf, reason: "result" } : { transcript: "", confidence: null, reason: "no-speech" }); };
      maxTimer = setTimeout(() => finish(finalText.trim() ? { transcript: finalText.trim(), confidence: finalConf, reason: "result" } : { transcript: "", confidence: null, reason: "silence" }), opts.maxMs);
      try { rec.start(); armSilence(); } catch { finish({ transcript: "", confidence: null, reason: "error", errorCode: "start-failed" }); }
    });
  }

  async function listenOnceWispr(): Promise<ListenResult> {
    if (!(navigator.mediaDevices && (window as any).MediaRecorder)) return listenOnceBrowser({ maxMs: 7000, silenceMs: 1500 });
    if (wisprBusyRef.current) { const { stopActiveWisprRecording } = await import("@/lib/audio/recorder"); stopActiveWisprRecording(); return { transcript: "", confidence: null, reason: "stopped" }; }
    wisprBusyRef.current = true;
    try {
      const { recordWisprUtterance } = await import("@/lib/audio/recorder");
      const { base64, speechDetected } = await recordWisprUtterance({ onLevel: (level: number) => setMicLevel(level) });
      setMicLevel(0);
      if (!speechDetected) return { transcript: "", confidence: null, reason: "no-speech" };
      setState("transcribing"); setStatus("समझ रहा हूँ…");
      const res = await fetch("/api/transcribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ audio: base64 }) });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.transcript?.trim()) return { transcript: data.transcript, confidence: typeof data.confidence === "number" ? data.confidence : 0.75, reason: "result" };
      wisprFallbackToBrowser("Wispr abhi nahi chala, browser speech use ho rahi hai — mic dabayein");
      return { transcript: "", confidence: null, reason: "error", errorCode: "wispr" };
    } catch { wisprFallbackToBrowser("Wispr abhi nahi chala, browser speech use ho rahi hai — mic dabayein"); return { transcript: "", confidence: null, reason: "error", errorCode: "wispr" }; }
    finally { wisprBusyRef.current = false; }
  }

  async function startConversation(firstText?: string, firstConfidence?: number, fromDemo = false) {
    if (sessionActiveRef.current) { cancelConversation(); return; }
    sessionActiveRef.current = true; sessionWantedRef.current = true;
    setChat([]); setShowManual(false); setFailCount(0);
    const started = stepDialog(initialDialog(), { kind: "start" }, lang);
    dialogRef.current = started.state; syncDialogUi(started);
    if (firstText) { await feedDialog({ kind: "utterance", text: firstText, confidence: firstConfidence ?? 0.9 }, { listen: !fromDemo }); return; }
    await listenForAnswer(started);
  }

  function cancelConversation() {
    sessionActiveRef.current = false; sessionWantedRef.current = false;
    try { stopListenRef.current?.(); } catch {}
    try { activeRecRef.current?.abort?.(); } catch {}
    cancelSpeech();
    const output = stepDialog(dialogRef.current, { kind: "button", action: { type: "cancel" } }, lang);
    syncDialogUi(output);
    setStatus(uiString(lang, "dialogCancelled")); setState("idle");
  }

  async function handleTranscript(transcript: string, conf = 0.9, fromDemo = false) {
    if (!transcript.trim()) { fail(uiString(lang, "noiseRetry")); return; }
    const active = sessionActiveRef.current && !["idle", "done", "cancelled"].includes(dialogRef.current.stage);
    if (active && !fromDemo) { await feedDialog({ kind: "utterance", text: transcript, confidence: conf }); return; }
    sessionActiveRef.current = true; sessionWantedRef.current = true;
    const started = stepDialog(initialDialog(), { kind: "start" }, lang);
    dialogRef.current = started.state; syncDialogUi(started);
    await feedDialog({ kind: "utterance", text: transcript, confidence: conf }, { listen: !fromDemo });
  }

  async function saveEntry(cust: Cust, ex: any) {
    // Legacy card buttons route through the dialog; this fallback keeps the payload shape if called directly.
    const saved = await savePendingEntry({ customer: cust, intent: ex.intent, amount: ex.amount, items: ex.items || [], transcript: ex.transcript || "", confidence: ex.confidence ?? 0.9, promiseDate: ex.promise_date });
    if (saved && !saved.queued) { setStatus(saved.status === "pending_approval" ? `₹${ex.amount} owner approval ke liye bheja (Helper limit ₹2,000)` : savedReply(cust.name, ex.amount, saved.balance)); }
  }

  function startListening(confirmMode = false) {
    if (sessionActiveRef.current) { cancelConversation(); return; }
    if (confirmMode) {
      // Speak-confirm button: listen once for the current dialog turn.
      sessionActiveRef.current = true; sessionWantedRef.current = true;
      void listenForAnswer({ state: dialogRef.current, say: [], buttons: dialogButtons, buttonsEnabled: true, effects: [], listen: true });
      return;
    }
    void startConversation();
  }

  function wisprFallbackToBrowser(message: string) {
    setWisprSessionFallback(true);
    setWisprAvailable(false);
    setStatus(message);
  }

  async function onDialogButton(action: DialogButton) {
    try { stopListenRef.current?.(); } catch {}
    try { activeRecRef.current?.abort?.(); } catch {}
    if (action.type === "cancel") { cancelConversation(); return; }
    sessionActiveRef.current = true; sessionWantedRef.current = true;
    await feedDialog({ kind: "button", action });
  }

  function dialogButtonLabel(action: DialogButton): string {
    const state = dialogRef.current;
    if (action.type === "yes") return uiString(lang, "dialogYes");
    if (action.type === "no") return uiString(lang, "dialogNo");
    if (action.type === "newCustomer") return "Naya khata kholo";
    if (action.type === "amount") return `₹${action.amount}`;
    if (action.type === "choice") { const c = state.candidates[action.index]; return c ? `${c.name} — बाकी ₹${c.balance ?? 0}` : `Choice ${action.index + 1}`; }
    return uiString(lang, "dialogCancel");
  }

  async function undoNow() { if (!undoEntry) return; await fetch("/api/entries",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({id:undoEntry.id,action:"undo"})}); setUndoEntry(null); setStatus("Entry wapas le li (undo)"); refresh(); }
  async function demoNext(stepOverride?: number) {
    const idx = stepOverride ?? demoIdx;
    const step = demoScript.steps[idx % demoScript.steps.length];
    setDemoIdx(idx + 1);
    setDemoCaption(DEMO_CAPTIONS[step.id] || step.id);
    setInterim(step.transcript);
    setStatus("Demo: " + step.transcript);
    if (step.kind === "confirm") {
      sessionActiveRef.current = true; sessionWantedRef.current = true;
      await feedDialog({ kind: "utterance", text: step.transcript, confidence: step.confidence }, { listen: false });
      return;
    }
    // Each non-confirm demo step is an independent one-shot through the same dialog engine.
    sessionActiveRef.current = true; sessionWantedRef.current = true;
    const started = stepDialog(initialDialog(), { kind: "start" }, lang);
    dialogRef.current = started.state; syncDialogUi(started);
    await feedDialog({ kind: "utterance", text: step.transcript, confidence: step.confidence }, { listen: false });
  }
  useEffect(() => {
    if (!autoDemo) return;
    const timer = setTimeout(() => {
      if (demoIdx >= demoScript.steps.length) { setAutoDemo(false); setDemoIdx(0); setDemoCaption("✅ Demo khatam — Customers, Summary, Stock tabs bhi dikha do!"); return; }
      demoNext(demoIdx);
    }, demoIdx === 0 ? 600 : 3500);
    return () => clearTimeout(timer);
  }, [autoDemo, demoIdx]); // eslint-disable-line

  const lowStock = stock.filter(s=>s.qty <= s.reorder_level);

  return (
    <main className="max-w-2xl mx-auto p-4 pb-28">
      <header className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold text-amber-800">{t.appTitle}</h1>
          <p className="text-sm text-gray-600">{serverConfig?.shopName || "Aawaz Khata Kirana"} • Demo Owner • <a className="underline" href="/login">Login</a></p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button className="bg-green-600 text-white px-4 py-1 rounded-full font-bold" onClick={()=>{ if (autoDemo) { setAutoDemo(false); } else { setDemoIdx(0); setScreen("home"); setAutoDemo(true); } }}>{autoDemo ? "⏹ Stop Demo" : "▶ Play Full Demo"}</button>
          <button className="bg-amber-700 text-white px-4 py-1 rounded-full" onClick={()=>demoNext()}>{t.demo} ({Math.min(demoIdx + 1, demoScript.steps.length)}/{demoScript.steps.length})</button>
          <button className="border px-3 rounded-full" onClick={()=>setLang(lang==="hi"?"en":"hi")}>{lang==="hi"?"English":"हिंदी"}</button>
          <button className="border px-3 rounded-full" onClick={()=>setRole(role==="owner"?"helper":"owner")}>{role==="owner"?"👑 Owner":"🧑 Helper"}</button>
        </div>
      </header>
      {(autoDemo || demoCaption) && <div className="bg-black text-white rounded-xl p-3 mt-3 text-center font-bold" role="status">{autoDemo ? `🎬 Auto Demo ${Math.min(demoIdx + 1, demoScript.steps.length)}/${demoScript.steps.length}: ` : ""}{demoCaption}<div className="bg-gray-700 h-2 rounded mt-2"><div className="bg-green-500 h-2 rounded" style={{width:`${(Math.min(demoIdx, demoScript.steps.length)/demoScript.steps.length)*100}%`}}/></div></div>}
      {serverConfig && (!serverConfig.aiKeySet || !serverConfig.sttConfigured) && <p className="text-xs text-gray-600 mt-2" role="status">{!serverConfig.aiKeySet && "AI key not set, using built-in parser. "}{!serverConfig.sttConfigured && "Speech API key not set — browser speech ya neeche type karo."}</p>}
      {pendingSync>0 && <div className="bg-yellow-200 p-2 rounded mt-2">{t.syncPending.replace("{count}", String(pendingSync))}</div>}
      {lowStock.length>0 && <div className="bg-red-100 p-2 rounded mt-2">{t.lowStockLabel}: {lowStock.map(s=>s.name).join(", ")}</div>}

      {screen==="home" && <>
        <section className="grid grid-cols-3 gap-2 mt-4 text-center">
          <div className="bg-white border rounded-xl p-3"><div className="text-sm">{t.todayUdhaar}</div><b>₹{summary?.today?.udhaar??0}</b></div>
          <div className="bg-white border rounded-xl p-3"><div className="text-sm">{t.todayJama}</div><b>₹{summary?.today?.jama??0}</b></div>
          <div className="bg-white border rounded-xl p-3"><div className="text-sm">{t.totalDue}</div><b>₹{summary?.total_due??0}</b></div>
        </section>
        <button onClick={()=>startListening()} className={`w-full mt-6 h-36 rounded-full text-2xl font-bold text-white ${state==="listening"?"bg-red-600 mic-pulse":"bg-red-500"}`}>{dialogStage !== "idle" && dialogStage !== "done" && dialogStage !== "cancelled" ? uiString(lang, "dialogCancel") : state==="listening" ? t.listening : t.mic}</button>
        <p className="text-center mt-1 text-sm">{t.state}: <b>{state}</b> • {dialogStage}{isSpeakingUi ? " • " + uiString(lang, "dialogSpeaking") : ""}{speechEngine !== "browser" && wisprAvailable && state === "listening" ? " • Wispr" : ""}</p>
        {state === "listening" && <div className="bg-gray-200 h-2 rounded mt-2"><div className="bg-green-500 h-2 rounded" style={{ width: `${Math.max(8, Math.min(100, Math.round(micLevel * 100)))}%` }} /></div>}
        {interim && <div className="bg-white border rounded-xl p-3 mt-2">🎙️ {interim}</div>}
        {status && <div className="bg-amber-100 border border-amber-400 rounded-xl p-3 mt-2">{status}</div>}
        {flag && <div className="bg-yellow-300 p-3 rounded-xl mt-2 font-semibold">{flag}</div>}
        {(chat.length > 0 || dialogButtons.length > 0) && <section className="bg-white border rounded-xl p-3 mt-2" aria-label={uiString(lang, "dialogChatTitle")}>
          <div className="flex items-center justify-between"><b>{uiString(lang, "dialogChatTitle")}</b><span className="text-sm">{dialogStage}</span></div>
          <div className="mt-2 space-y-1">{chat.map((m, i) => <p key={i} className={m.role === "app" ? "bg-amber-50 rounded-lg p-2" : "bg-green-50 rounded-lg p-2 text-right"}>{m.role === "app" ? "🤖 " : "🎙️ "}{m.text}</p>)}</div>
          {dialogButtons.length > 0 && <div className="flex gap-2 mt-3 flex-wrap">{dialogButtons.map((b, i) => <button key={i} disabled={!dialogButtonsEnabled && false} className="flex-1 min-h-12 bg-amber-600 text-white rounded-xl px-3 font-bold" onClick={() => void onDialogButton(b)}>{dialogButtonLabel(b)}</button>)}<button className="min-h-12 bg-red-100 rounded-xl px-3 font-bold" onClick={() => void onDialogButton({ type: "cancel" })}>{uiString(lang, "dialogCancel")}</button></div>}
          {state === "listening" && <p className="mt-2 font-bold">🎤 {uiString(lang, "dialogStateListening")}</p>}
        </section>}
        <div className="flex gap-2 mt-3 flex-wrap">
          {[t.chipUdhaar,t.chipJama,t.chipSummary].map(chip=><button key={chip} className="bg-white border rounded-full px-4" onClick={()=>handleTranscript(chip)}>{chip}</button>)}
        </div>

        {candidates.length>0 && dialogStage==="awaiting_customer_choice" && <div className="bg-white border-2 border-amber-600 rounded-xl p-4 mt-3"><p className="font-bold">{t.chooseCustomer}</p>{candidates.map((c, idx)=><button key={c.id} className="block w-full text-left bg-amber-100 rounded-xl p-3 mt-2" onClick={()=>void onDialogButton({ type: "choice", index: idx })}>{c.name} — बाकी ₹{c.balance}</button>)}</div>}

        {extracted && resolved && ["awaiting_entry_confirm","awaiting_limit_confirm","awaiting_mismatch_confirm","awaiting_amount_choice"].includes(dialogStage) && <div className="bg-white border-2 border-green-600 rounded-xl p-4 mt-3">
          <h2 className="font-bold text-xl">{t.confirm}</h2>
          <p>{resolved.name} — {extracted.intent==="jama"?"Jama":"Udhaar"}: <b>{amountToWords(extracted.amount)}</b></p>
          {extracted.items?.length>0 && <p>{t.items}: {extracted.items.map((i:any)=>`${i.qty} ${i.unit} ${i.name}`).join(", ")}</p>}
          {extracted.promise_date && <p>{t.promise}: {extracted.promise_date}</p>}
          {extracted.ambiguous_amounts?.length>=2 && dialogStage==="awaiting_amount_choice" && <div className="flex gap-2 mt-2">{extracted.ambiguous_amounts.map((a:number)=><button key={a} className="flex-1 bg-amber-500 text-white rounded-xl text-xl" onClick={()=>void onDialogButton({ type: "amount", amount: a })}>₹{a}</button>)}</div>}
          <div className="flex gap-2 mt-3">
            <button className="flex-1 bg-green-600 text-white rounded-xl text-xl" onClick={()=>void onDialogButton({ type: "yes" })}>{t.yesSave}</button>
            <button className="flex-1 bg-gray-200 rounded-xl text-xl" onClick={()=>startListening(true)}>{t.speakConfirm}</button>
            <button className="flex-1 bg-red-100 rounded-xl text-xl" onClick={()=>void onDialogButton({ type: "no" })}>{t.incorrect}</button>
          </div>
        </div>}

        <div className="flex gap-2 mt-2 flex-wrap">
          <span className="text-sm font-bold py-1">Features:</span>
          {[["👥 Customers","customers"],["📊 Summary","summary"],["📦 Stock","stock"],["⏰ Due","due"],["⚙️ Settings","settings"],["ℹ️ About","about"]].map(([label,s])=><button key={s} className="bg-amber-100 border border-amber-400 rounded-full px-3 text-sm" onClick={()=>setScreen(s)}>{label}</button>)}
        </div>

        {(true) && <div className="bg-white border rounded-xl p-4 mt-3">
          <label className="font-bold">{t.manual}</label>
          <div className="flex gap-2 mt-1"><input className="flex-1 border rounded-xl px-3" value={manual} onChange={e=>setManual(e.target.value)} placeholder={t.chipUdhaar} /><button className="bg-amber-700 text-white px-4 rounded-xl" onClick={()=>manual.trim()&&handleTranscript(manual)}>{t.submit}</button></div>
          <div className="grid grid-cols-5 gap-1 mt-2">{[10,50,100,150,200,250,500,1000,2000,5000].map(n=><button key={n} className="border rounded-lg" onClick={()=>setManual(m=>`${m} ${n} rupaye udhaar `)}>₹{n}</button>)}</div>
          <select className="border rounded-xl px-3 mt-2 w-full" onChange={e=>{const c=customers.find(x=>x.id==Number(e.target.value)); if(c) setManual(m=>`${c.name.split(" ")[0]} ${m}`);}}><option>{t.customerPicker}</option>{customers.map(c=><option key={c.id} value={c.id}>{c.name} (₹{c.balance})</option>)}</select>
          <form className="flex gap-2 mt-2" onSubmit={async e=>{e.preventDefault(); const f=new FormData(e.currentTarget); await fetch("/api/customers",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:f.get("name"),phone:f.get("phone")})}); refresh();}}><input name="name" required placeholder={t.nayaCustomer} className="flex-1 border rounded-xl px-3"/><input name="phone" placeholder={t.phone} className="w-28 border rounded-xl px-3"/><button className="bg-green-600 text-white px-3 rounded-xl">{t.create}</button></form>
        </div>}
        {undoEntry && <div className="fixed bottom-20 left-4 right-4 max-w-2xl mx-auto bg-black text-white rounded-xl p-3 flex justify-between items-center"><span>₹{undoEntry.amount} likha gaya</span><button className="bg-red-500 px-4 rounded-full" onClick={undoNow}>{t.undo}</button></div>}
      </>}

      {screen==="customers" && <section className="mt-4"><input className="w-full border rounded-xl px-3" placeholder={t.search} value={search} onChange={e=>setSearch(e.target.value)}/>{customers.filter(c=>c.name.toLowerCase().includes(search.toLowerCase())).map(c=><button key={c.id} className="block w-full text-left bg-white border rounded-xl p-3 mt-2" onClick={async()=>{setSelected(c); setScreen("ledger"); const e=await fetch(`/api/entries?customer_id=${c.id}`).then(r=>r.json()); setEntries(e);}}><b>{c.name}</b> — बाकी ₹{c.balance} / {t.limit} ₹{c.credit_limit}{c.promise_date?` • ${t.promise}: ${c.promise_date}`:""}</button>)}</section>}

      {screen==="ledger" && selected && <section className="mt-4"><button onClick={()=>setScreen("customers")}>{t.back}</button><h2 className="text-2xl font-bold">{selected.name}</h2><p>{t.balance}: <b>₹{selected.balance}</b> / {t.limit} ₹{selected.credit_limit}</p><div className="bg-gray-200 h-4 rounded"><div className="bg-amber-600 h-4 rounded" style={{width:`${Math.min(100,(selected.balance/selected.credit_limit)*100)}%`}}/></div>
        <a className="inline-block bg-green-600 text-white px-4 py-2 rounded-xl mt-3" target="_blank" href={waLink(selected)}>{t.reminder}</a>
        {entries.map(e=><div key={e.id} className="bg-white border rounded-xl p-3 mt-2 flex justify-between"><span>{e.type==="udhaar"?"🔴 Udhaar":"🟢 Jama"} ₹{e.amount} <small>{e.items?.map((i:any)=>`${i.qty} ${i.name}`).join(", ")} • {e.status}</small></span>{e.status==="saved"&&<button className="text-red-600" onClick={async()=>{await fetch("/api/entries",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({id:e.id,action:"undo"})}); refresh();}}>Undo</button>}</div>)}
      </section>}

      {screen==="summary" && <section className="mt-4 bg-white border rounded-xl p-4"><h2 className="text-2xl font-bold">{t.dailySummary}</h2><p>Udhaar: ₹{summary?.today?.udhaar??0}</p><p>{t.cashJama}: ₹{summary?.today?.cash??0}</p><p>{t.upiJama}: ₹{summary?.today?.upi??0}</p><p>{t.totalJama}: ₹{summary?.today?.jama??0} • {t.entries}: {summary?.today?.cnt??0}</p>
        <h3 className="font-bold mt-4">{t.pendingApproval}</h3>{(summary?.pending||[]).map((e:any)=><div key={e.id} className="flex justify-between border p-2 rounded mt-1"><span>{e.customer_name} ₹{e.amount} (helper)</span><button className="bg-green-600 text-white px-3 rounded" onClick={async()=>{await fetch("/api/entries",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({id:e.id,action:"approve"})}); refresh();}}>{t.approve}</button></div>)}</section>}

      {screen==="due" && <section className="mt-4">{(summary?.due||[]).map((c:any)=><div key={c.id} className="bg-white border rounded-xl p-3 mt-2">{c.name} — ₹{c.balance} • {t.promise}: {c.promise_date}</div>)}{!(summary?.due||[]).length&&<p>{t.noDue}</p>}</section>}

      {screen==="stock" && <section className="mt-4">{stock.map(s=><div key={s.id} className={`border rounded-xl p-3 mt-2 ${s.qty<=s.reorder_level?"bg-red-100":"bg-white"}`}>{s.name}: {s.qty} {s.unit} {s.qty<=s.reorder_level?"⚠️ Low stock!":""}</div>)}<p className="mt-2 text-sm">{t.stockPrompt}</p></section>}

      {screen==="settings" && <section className="mt-4 bg-white border rounded-xl p-4"><h2 className="font-bold text-xl">{t.settings}</h2><p>Language: <button className="border px-3 rounded" onClick={()=>setLang(lang==="hi"?"en":"hi")}>{lang}</button></p><p className="mt-2">Role: {role} (Helper &gt; ₹2,000 = owner approval)</p><p>Confidence threshold: <button className="border px-3 rounded" onClick={()=>setConfidenceThreshold(v=>Math.max(0.3,Number((v-0.1).toFixed(1))))}>−</button> {confidenceThreshold.toFixed(1)} <button className="border px-3 rounded" onClick={()=>setConfidenceThreshold(v=>Math.min(0.9,Number((v+0.1).toFixed(1))))}>+</button></p><p>Auto-save: &lt; ₹500 &amp; confidence ≥ 0.8 • Undo window 5s</p><p>Mic fallback: Web Speech → Whisper API → text/keypad</p><p className="mt-2">Speech engine: <select className="border rounded px-2" value={speechEngine} onChange={e=>{ const v = e.target.value as "auto"|"browser"|"wispr"; setSpeechEngine(v); setWisprSessionFallback(false); }}><option value="auto">Auto</option><option value="browser">Browser</option><option value="wispr">Wispr</option></select></p><p className="mt-1 text-sm" role="status">Wispr Flow: {wisprAvailable ? "connected" : wisprAvailable === false ? "key not set" : "checking…"}</p><p className="mt-2">{uiString(lang, "dialogHandsFree")}: <button className="border px-3 rounded" onClick={()=>setHandsFree(v=>!v)}>{handsFree ? "ON" : "OFF"}</button></p></section>}
      {screen==="about" && <section className="mt-4 bg-white border rounded-xl p-4"><h2 className="font-bold text-xl">{t.aboutTitle}</h2><p>{t.painPoint}</p><p className="mt-2">{t.impact} {t.roadmap}</p></section>}

      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t flex justify-around py-1 text-sm">
        {[["home","🏠 Home"],["customers",t.customers],["due",t.due],["summary",t.summary],["stock",t.stock],["settings","⚙️"],["about","ℹ️"]].map(([k,label])=><button key={k} className={screen===k?"font-bold text-amber-700":""} onClick={()=>setScreen(k)}>{label}</button>)}
      </nav>
    </main>
  );
}
