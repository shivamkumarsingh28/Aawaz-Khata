// Hindi/Hinglish number words -> values. Covers Roman + Devanagari.
export const NUMBER_WORDS: Record<string, number> = {
  ek:1, do:2, teen:3, char:4, chaar:4, paanch:5, panch:5, chhah:6, chhe:6, saat:7, aath:8, nau:9,
  das:10, gyarah:11, baarah:12, terah:13, chaudah:14, pandrah:15, solah:16, satrah:17, athaarah:18, unnees:19,
  bees:20, bis:20, tees:30, chaalees:40, chalis:40, pachaas:50, pachas:50, saath:60, sath:60, sattar:70, assi:80, nabbe:90, nabhey:90,
  sau:100, soo:100, hazaar:1000, hazar:1000, hajar:1000, lakh:100000,
  dedh:150, "dedh sau":150, dhai:250, "dhai sau":250, saade:0, // handled specially below
  // confusables kept distinct for ask-back
  pachpan:55, pachawan:55, chhapan:56,
  // Devanagari
  "एक":1,"दो":2,"तीन":3,"चार":4,"पाँच":5,"पांच":5,"छह":6,"सात":7,"आठ":8,"नौ":9,"दस":10,
  "बीस":20,"तीस":30,"चालीस":40,"पचास":50,"साठ":60,"सत्तर":70,"अस्सी":80,"नब्बे":90,
  "सौ":100,"हज़ार":1000,"हजार":1000,"डेढ़":150,"ढाई":250,"पच्चपन":55,"पचपन":55,"डेढ़ सौ":150,"ढाई सौ":250,
};
const CONFUSABLE: [string, string][] = [["sau","saath"],["सौ","साठ"],["pachaas","pachpan"],["पचास","पचपन"]];

export function normalizeText(s: string): string {
  return s.toLowerCase().replace(/[.,!?;:।"']/g, " ").replace(/\s+/g, " ").trim();
}

// Devanagari -> Roman (rough transliteration for name matching)
const DEVA_MAP: Record<string,string> = {"अ":"a","आ":"aa","इ":"i","ई":"ee","उ":"u","ऊ":"oo","ए":"e","ऐ":"ai","ओ":"o","औ":"au","क":"k","ख":"kh","ग":"g","घ":"gh","च":"ch","छ":"chh","ज":"j","झ":"jh","ट":"t","ठ":"th","ड":"d","ढ":"dh","ण":"n","त":"t","थ":"th","द":"d","ध":"dh","न":"n","प":"p","फ":"ph","ब":"b","भ":"bh","म":"m","य":"y","र":"r","ल":"l","व":"v","श":"sh","ष":"sh","स":"s","ह":"h","ा":"aa","ि":"i","ी":"ee","ु":"u","ू":"oo","े":"e","ै":"ai","ो":"o","ौ":"au","ं":"n","ः":"h","्":"","ृ":"ri","ज्ञ":"gya","त्र":"tr","क्ष":"ksh"};
const CONSONANTS = new Set("कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह".split(""));
export function devaToRoman(s: string): string {
  const chars = [...s]; let out = "";
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]; out += DEVA_MAP[ch] ?? ch;
    if (CONSONANTS.has(ch) && chars[i+1] && CONSONANTS.has(chars[i+1])) out += "a";
  }
  return out.replace(/aa+/g,"a").replace(/[()]/g," ").replace(/\s+/g," ").trim();
}
export function normalizeName(s: string): string {
  let t = devaToRoman(normalizeText(s));
  t = t.replace(/\b(bhai|ji|jee|bhaiya|sahab|wala|wali)\b/g, " ").replace(/\s+/g," ").trim();
  return t;
}

export interface ParsedAmount { amount: number | null; ambiguous: number[]; consumed: string[] }
export function parseAmount(text: string): ParsedAmount {
  const t = " " + normalizeText(text) + " ";
  // digits first e.g. 500, ₹500, 2,000
  const digit = t.match(/₹?\s*(\d[\d,]*)\s*(rupaye|rupay|rupya|rs)?/);
  let ambiguous: number[] = [];
  for (const [a,b] of CONFUSABLE) {
    // if transcript contains a confusable word standalone, flag both readings only when no digits clarify
    if (new RegExp(`(^| )${a}( |$)`).test(t) && !digit) { /* ambiguity surfaced by caller via check */ }
  }
  if (digit && /\d/.test(digit[1])) {
    const v = parseInt(digit[1].replace(/,/g,""),10);
    if (!Number.isNaN(v) && v > 0) return { amount: v, ambiguous, consumed: [digit[0].trim()] };
  }
  // multi-word phrases first
  for (const phrase of ["dedh sau","dhai sau","डेढ़ सौ","ढाई सौ"]) {
    if (t.includes(phrase)) return { amount: NUMBER_WORDS[phrase] ?? null, ambiguous, consumed:[phrase] };
  }
  const words = t.trim().split(/\s+/);
  // pattern: <num> sau/hazaar , e.g. paanch sau, do hazaar, ek hazaar paanch sau
  let total = 0, current = 0, found = false; const consumed: string[] = [];
  for (let i=0;i<words.length;i++) {
    const w = words[i];
    if (w === "dedh" || w === "डेढ़") { total += 150; found=true; consumed.push(w); continue; }
    if (w === "dhai" || w === "ढाई") { total += 250; found=true; consumed.push(w); continue; }
    if (w in NUMBER_WORDS) {
      const v = NUMBER_WORDS[w]; found = true; consumed.push(w);
      if (v === 100 || v === 1000 || v === 100000) { current = (current === 0 ? 1 : current) * v; total += current; current = 0; }
      else current += v;
    }
  }
  total += current;
  // ambiguity: sau(100) vs saath(60), pachaas(50) vs pachpan(55) — present both when bare word used
  const bare = words.filter(w=>["sau","सौ","saath","साठ","pachaas","पचास","pachpan","पचपन"].includes(w));
  if (bare.length && total>0) {
    const alt = words.map(w=>{
      if(w==="sau"||w==="सौ") return "saath"; if(w==="saath"||w==="साठ") return "sau";
      if(w==="pachaas"||w==="पचास") return "pachpan"; if(w==="pachpan"||w==="पचपन") return "pachaas"; return w;
    }).join(" ");
    // only flag if swapping changes value materially and no multiplier made it clear
    const swapped = parseAmountSimple(alt);
    if (swapped && swapped !== total) ambiguous = [total, swapped];
  }
  return { amount: found && total>0 ? total : null, ambiguous, consumed };
}
function parseAmountSimple(text: string): number | null {
  const words = text.trim().split(/\s+/); let total=0, cur=0, found=false;
  for (const w of words) { if (w in NUMBER_WORDS) { found=true; const v=NUMBER_WORDS[w]; if(v>=100){cur=(cur===0?1:cur)*v; total+=cur; cur=0;} else cur+=v; } }
  return found ? total+cur : null;
}
export function amountToWords(n: number): string {
  // digit + simple Hindi word for common values, used in read-back
  const map: Record<number,string> = {100:"sau",150:"dedh sau",200:"do sau",250:"dhai sau",500:"paanch sau",1000:"ek hazaar",2000:"do hazaar"};
  return map[n] ? `${map[n]} (₹${n})` : `₹${n}`;
}
export function isNoisy(text: string, confidence = 1): boolean {
  const w = normalizeText(text).split(/\s+/).filter(Boolean);
  return confidence < 0.6 || w.length < 2;
}
export const YES_WORDS = ["haan","ha","sahi","theek","thik","ok","yes","हाँ","हां","सही","ठीक","likho","likh do"];
export const NO_WORDS = ["nahi","nahin","galat","no","wrong","नहीं","गलत","mat"];
export function isYes(t:string){ const n=normalizeText(t); return YES_WORDS.some(w=>n===w||n.startsWith(w+" ")||n.includes(" "+w)); }
export function isNo(t:string){ const n=normalizeText(t); return NO_WORDS.some(w=>n===w||n.startsWith(w+" ")||n.includes(" "+w)); }
