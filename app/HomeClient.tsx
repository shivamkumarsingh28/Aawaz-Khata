"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import type { VoiceState } from "@/lib/stateMachine";
import { isYes, isNo, amountToWords } from "@/lib/numbers";
import { needsRetry } from "@/lib/parser";
import { queueEntry, queuedCount, syncQueue } from "@/lib/offline";
import { STRINGS, balanceReply, dailyReply, limitWarning, readBack, savedReply, uiString } from "@/packages/core/src";
import demoScript from "@/packages/core/demoScript.json";

type Cust = any; type Entry = any;
const T = STRINGS;

function speak(text: string) {
  try { const u = new SpeechSynthesisUtterance(text); u.lang = "hi-IN"; u.rate = 0.95; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch {}
}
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

  const fail = useCallback((msg: string) => {
    setState("error"); speak(msg); setStatus(msg);
    setFailCount(f => { const n = f + 1; if (n >= 2) { setShowManual(true); setStatus(msg + " — अब keypad / ग्राहक चुनें (After 2 tries, use keypad)"); } return n; });
    setTimeout(()=>setState("idle"), 800);
  }, []);

  const handleTranscript = useCallback(async (transcript: string, conf = 0.9, fromDemo = false) => {
    if (!transcript.trim()) { fail("आवाज़ साफ़ नहीं आई, फिर से बोलिए"); return; }
    setCandidates([]); setFlag("");
    setState("extracting"); setInterim("");
    try {
      const ex = await fetch("/api/extract", { method:"POST", headers:{"content-type":"application/json"}, body: JSON.stringify({ transcript, confidence: conf }) }).then(r=>r.json());
      // retry path: noise / low confidence / <2 words
      if (needsRetry(ex, transcript, confidenceThreshold)) { fail(uiString(lang, "noiseRetry")); return; }
      setFailCount(0);
      if (ex.intent === "daily_summary") { setScreen("summary"); setState("speaking"); const msg = dailyReply(summary?.today?.udhaar ?? 0, summary?.today?.jama ?? 0); speak(msg); setStatus(msg); setState("idle"); return; }
      if (ex.intent === "undo") {
        const last = await fetch("/api/entries").then(r=>r.json()).then((a:any[])=>a.find((e:any)=>e.status==="saved"));
        if (last) { const r = await fetch("/api/entries",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({id:last.id,action:"undo"})}).then(x=>x.json()); setStatus(`Pichli entry hata di (reversal #${r.reversal_id}). Balance ₹${r.balance}`); speak("Pichli entry hata di"); refresh(); }
        setState("idle"); return;
      }
      if (ex.intent === "stock_in") {
        for (const it of ex.items.length?ex.items:[{name:"samaan",qty:ex.amount||1,unit:"packet"}]) await fetch("/api/stock",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(it)});
        setStatus("Stock jod diya"); speak("Stock jod diya"); refresh(); setScreen("stock"); setState("idle"); return;
      }
      setExtracted({ ...ex, transcript });
      // resolving
      setState("resolving");
      const { resolveCustomer } = await import("@/lib/customers");
      const res = resolveCustomer(ex.customer, customers);
      if (ex.intent === "balance_query") {
        if (res.kind === "one") { const msg = balanceReply(res.customer.name, res.customer.balance ?? 0); setStatus(msg); speak(msg); setSelected(res.customer); setScreen("ledger"); }
        else if (res.kind === "many") { setCandidates(res.candidates); setStatus("Kaun sa wala?"); speak("Kaun sa Suresh: gali 3 ya doodhwala?"); }
        else setStatus("Naam samajh nahi aaya");
        setState("idle"); return;
      }
      if (ex.missing?.includes("customer") || ex.missing?.includes("amount")) {
        setStatus(ex.missing.includes("customer") ? "Kiska naam? Ek baar aur boliye" : "Kitne rupaye? Ek baar aur boliye"); speak("Ek jaankari chhut gayi, phir se boliye"); setShowManual(true); setState("idle"); return;
      }
      if (res.kind === "many") { setCandidates(res.candidates); speak("Kaun sa Suresh: gali 3 ya doodhwala?"); setStatus("Kaun sa Suresh: gali 3 ya doodhwala?"); setState("confirming"); return; }
      if (res.kind === "none") { setStatus(`Naya khata kholun? "${ex.customer}" — neeche naam likhkar banayein`); setShowManual(true); setState("idle"); return; }
      setResolved(res.customer);
      // ambiguous amount ask-back
      if (ex.ambiguous_amounts?.length >= 2) { setState("confirming"); setStatus(uiString(lang, "sauAsk")); speak(uiString(lang, "sauAsk")); return; }
      if (ex.stated_balance != null && res.customer.balance !== ex.stated_balance) setFlag(`⚠️ Baki mismatch: aapne kaha ₹${ex.stated_balance}, khata me ₹${res.customer.balance} hai`);
      else setFlag("");
      // credit limit
      if (ex.intent === "udhaar" && (res.customer.credit_limit??0) > 0 && (res.customer.balance??0) + (ex.amount||0) > (res.customer.credit_limit??0)) {
        setStatus(limitWarning(res.customer.name, res.customer.credit_limit ?? 0, (res.customer.balance??0) + ex.amount)); speak("Limit paar ho jayega. Phir bhi likhun?");
      }
      setState("confirming");
      const readback = readBack(res.customer.name, ex.amount, ex.intent==="jama"?"jama":"udhaar");
      speak(readback); setStatus(readback);
      // auto-save rule
      if (!fromDemo && ex.amount < 500 && ex.confidence >= 0.8 && ex.intent !== "jama") { setTimeout(()=>saveEntry(res.customer, ex), 1200); }
    } catch { fail("कुछ गड़बड़ हुई, फिर से बोलिए"); }
  }, [customers, summary, fail, refresh, confidenceThreshold, lang]); // eslint-disable-line

  async function saveEntry(cust: Cust, ex: any) {
    setState("saving");
    const payload = { customer_id: cust.id, type: ex.intent === "jama" ? "jama" : "udhaar", amount: ex.amount, items: ex.items||[], transcript: ex.transcript||"", confidence: ex.confidence, created_by: role, promise_date: ex.promise_date };
    try {
      if (!navigator.onLine) { await queueEntry(payload); setPendingSync(await queuedCount()); setStatus("Offline — sync pending 📥"); setState("idle"); return; }
      const r = await fetch("/api/entries", { method:"POST", headers:{"content-type":"application/json"}, body: JSON.stringify(payload) });
      const data = await r.json();
      if (!r.ok) { setStatus("Save nahi hua: " + (data.error||"")); setState("idle"); return; }
      const msg = data.status === "pending_approval" ? `₹${ex.amount} owner approval ke liye bheja (Helper limit ₹2,000)` : savedReply(cust.name, ex.amount, data.balance);
      setStatus(msg); speak(msg); setState("speaking");
      setUndoEntry({ id: data.id, amount: ex.amount, customer_name: cust.name });
      setTimeout(()=>setUndoEntry(null), 5000);
      setExtracted(null); setResolved(null); refresh(); setTimeout(()=>setState("idle"), 600);
    } catch { await queueEntry(payload); setPendingSync(await queuedCount()); setStatus("Offline — sync pending 📥"); setState("idle"); }
  }

  function startListening(confirmMode = false) {
    if (!window.isSecureContext) {
      setShowManual(true);
      setStatus("Voice input needs HTTPS on a phone. Use the text box/keypad below, or open this app over HTTPS.");
      return;
    }
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { // MediaRecorder -> /api/transcribe fallback, then manual
      setShowManual(true); setStatus("इस browser में voice typing नहीं है — नीचे लिखें या Demo दबाएँ"); return;
    }
    try {
      const rec = new SR(); recRef.current = rec; rec.lang = "hi-IN"; rec.interimResults = true; rec.continuous = false;
      let finalText = ""; let lastAt = Date.now();
      const maxTimer = setTimeout(()=>{ try{rec.stop()}catch{} }, 15000);
      rec.onresult = (e:any) => {
        lastAt = Date.now(); let interimText = "";
        for (let i=e.resultIndex;i<e.results.length;i++){ if(e.results[i].isFinal) finalText += e.results[i][0].transcript; else interimText += e.results[i][0].transcript; }
        setInterim(interimText || finalText);
        clearTimeout(silenceRef.current); silenceRef.current = setTimeout(()=>{ try{rec.stop()}catch{} }, 1500);
      };
      rec.onerror = (e:any) => { clearTimeout(maxTimer); if (e.error==="not-allowed") { setStatus("Mic ki anumati nahi mili. Mic allow karein, ya neeche likhkar entry karein."); setShowManual(true); speak("Mic ki anumati nahi mili"); } else fail("आवाज़ साफ़ नहीं आई, फिर से बोलिए"); setState("idle"); };
      rec.onend = () => { clearTimeout(maxTimer); const txt = finalText.trim(); if (confirmMode) { if (isYes(txt)) { if (resolved && extracted) saveEntry(resolved, extracted); } else if (isNo(txt)) { setStatus("Theek hai, entry nahi likhi"); setExtracted(null); setState("idle"); } else if (txt) setStatus("Haan ya Galat bolein, ya button dabayein"); }
        else if (txt) { setState("transcribing"); setTimeout(()=>handleTranscript(txt), 200); } else if (!confirmMode) { /* silence */ } };
      setState("listening"); rec.start();
    } catch { setShowManual(true); }
  }

  async function undoNow() { if (!undoEntry) return; await fetch("/api/entries",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({id:undoEntry.id,action:"undo"})}); setUndoEntry(null); setStatus("Entry wapas le li (undo)"); refresh(); }
  function demoNext(stepOverride?: number) {
    const idx = stepOverride ?? demoIdx;
    const step = demoScript.steps[idx % demoScript.steps.length];
    setDemoIdx(idx + 1);
    setDemoCaption(DEMO_CAPTIONS[step.id] || step.id);
    setInterim(step.transcript);
    setStatus("Demo: " + step.transcript);
    if (step.kind === "confirm") {
      if (resolved && extracted) saveEntry(resolved, extracted);
      else setStatus("Demo: pehle voice entry chalao, phir confirm hoga");
      return;
    }
    handleTranscript(step.transcript, step.confidence, true);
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
        <button onClick={()=>startListening()} className={`w-full mt-6 h-36 rounded-full text-2xl font-bold text-white ${state==="listening"?"bg-red-600 mic-pulse":"bg-red-500"}`}>{state==="listening"?t.listening:t.mic}</button>
        <p className="text-center mt-1 text-sm">{t.state}: <b>{state}</b></p>
        {interim && <div className="bg-white border rounded-xl p-3 mt-2">🎙️ {interim}</div>}
        {status && <div className="bg-amber-100 border border-amber-400 rounded-xl p-3 mt-2">{status}</div>}
        {flag && <div className="bg-yellow-300 p-3 rounded-xl mt-2 font-semibold">{flag}</div>}
        <div className="flex gap-2 mt-3 flex-wrap">
          {[t.chipUdhaar,t.chipJama,t.chipSummary].map(chip=><button key={chip} className="bg-white border rounded-full px-4" onClick={()=>handleTranscript(chip)}>{chip}</button>)}
        </div>

        {candidates.length>0 && <div className="bg-white border-2 border-amber-600 rounded-xl p-4 mt-3"><p className="font-bold">{t.chooseCustomer}</p>{candidates.map(c=><button key={c.id} className="block w-full text-left bg-amber-100 rounded-xl p-3 mt-2" onClick={()=>{ setResolved(c); setCandidates([]); if(extracted){ setState("confirming"); const message=readBack(c.name,extracted.amount,extracted.intent==="jama"?"jama":"udhaar"); speak(message); setStatus(message);} else { setSelected(c); setScreen("ledger"); }}}>{c.name} — बाकी ₹{c.balance}</button>)}</div>}

        {extracted && resolved && state==="confirming" && <div className="bg-white border-2 border-green-600 rounded-xl p-4 mt-3">
          <h2 className="font-bold text-xl">{t.confirm}</h2>
          <p>{resolved.name} — {extracted.intent==="jama"?"Jama":"Udhaar"}: <b>{amountToWords(extracted.amount)}</b></p>
          {extracted.items?.length>0 && <p>{t.items}: {extracted.items.map((i:any)=>`${i.qty} ${i.unit} ${i.name}`).join(", ")}</p>}
          {extracted.promise_date && <p>{t.promise}: {extracted.promise_date}</p>}
          {extracted.ambiguous_amounts?.length>=2 && <div className="flex gap-2 mt-2">{extracted.ambiguous_amounts.map((a:number)=><button key={a} className="flex-1 bg-amber-500 text-white rounded-xl text-xl" onClick={()=>setExtracted({...extracted, amount:a, ambiguous_amounts:[]})}>₹{a}</button>)}</div>}
          <div className="flex gap-2 mt-3">
            <button className="flex-1 bg-green-600 text-white rounded-xl text-xl" onClick={()=>saveEntry(resolved, extracted)}>{t.yesSave}</button>
            <button className="flex-1 bg-gray-200 rounded-xl text-xl" onClick={()=>startListening(true)}>{t.speakConfirm}</button>
            <button className="flex-1 bg-red-100 rounded-xl text-xl" onClick={()=>{setExtracted(null); setState("idle");}}>{t.incorrect}</button>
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

      {screen==="settings" && <section className="mt-4 bg-white border rounded-xl p-4"><h2 className="font-bold text-xl">{t.settings}</h2><p>Language: <button className="border px-3 rounded" onClick={()=>setLang(lang==="hi"?"en":"hi")}>{lang}</button></p><p className="mt-2">Role: {role} (Helper &gt; ₹2,000 = owner approval)</p><p>Confidence threshold: <button className="border px-3 rounded" onClick={()=>setConfidenceThreshold(v=>Math.max(0.3,Number((v-0.1).toFixed(1))))}>−</button> {confidenceThreshold.toFixed(1)} <button className="border px-3 rounded" onClick={()=>setConfidenceThreshold(v=>Math.min(0.9,Number((v+0.1).toFixed(1))))}>+</button></p><p>Auto-save: &lt; ₹500 &amp; confidence ≥ 0.8 • Undo window 5s</p><p>Mic fallback: Web Speech → Whisper API → text/keypad</p></section>}
      {screen==="about" && <section className="mt-4 bg-white border rounded-xl p-4"><h2 className="font-bold text-xl">{t.aboutTitle}</h2><p>{t.painPoint}</p><p className="mt-2">{t.impact} {t.roadmap}</p></section>}

      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t flex justify-around py-1 text-sm">
        {[["home","🏠 Home"],["customers",t.customers],["due",t.due],["summary",t.summary],["stock",t.stock],["settings","⚙️"],["about","ℹ️"]].map(([k,label])=><button key={k} className={screen===k?"font-bold text-amber-700":""} onClick={()=>setScreen(k)}>{label}</button>)}
      </nav>
    </main>
  );
}
