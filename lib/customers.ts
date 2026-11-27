import { normalizeName } from "./numbers";
export interface CustomerLike { id: number; name: string; aliases: string[]; phone?: string; credit_limit?: number; promise_date?: string | null; balance?: number }

export function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
    dp[i][j] = Math.min(dp[i-1][j]+1, dp[i][j-1]+1, dp[i-1][j-1] + (a[i-1]===b[j-1]?0:1));
  return dp[m][n];
}
function soundexLike(s: string): string {
  return s.replace(/[aeiou]/g,"").replace(/bh/g,"b").replace(/ph/g,"f").replace(/v/g,"w").replace(/(.)\1+/g,"$1");
}
export type ResolveResult =
  | { kind: "one"; customer: CustomerLike }
  | { kind: "many"; candidates: CustomerLike[] }
  | { kind: "none" };

export function resolveCustomer(spoken: string | null, customers: CustomerLike[]): ResolveResult {
  if (!spoken) return { kind: "none" };
  const q = normalizeName(spoken);
  if (!q) return { kind: "none" };
  const scored: { c: CustomerLike; score: number }[] = [];
  for (const c of customers) {
    const names = [c.name, ...(c.aliases||[])].map(normalizeName);
    let score = 999;
    for (const nm of names) {
      if (nm === q) score = 0;
      else if (nm.startsWith(q) || q.startsWith(nm)) score = Math.min(score, 1);
      else {
        const d = levenshtein(q, nm);
        const firstQ = q.split(" ")[0], firstN = nm.split(" ")[0];
        const dFirst = levenshtein(firstQ, firstN);
        if (d <= 2 || dFirst <= 2) score = Math.min(score, 2 + Math.min(d, dFirst));
        else if (soundexLike(firstQ) === soundexLike(firstN) && soundexLike(firstQ).length > 2) score = Math.min(score, 5);
      }
    }
    if (score < 999) scored.push({ c, score });
  }
  scored.sort((a,b)=>a.score-b.score);
  if (!scored.length) return { kind: "none" };
  const best = scored[0].score;
  if (best === 0) {
    const exact = scored.filter(s=>s.score===0).map(s=>s.c);
    const unique = [...new Map(exact.map(c=>[c.id,c])).values()];
    if (unique.length > 1) return { kind: "many", candidates: unique };
    return { kind: "one", customer: unique[0] };
  }
  const top = scored.filter(s=>s.score<=best+1).map(s=>s.c);
  if (top.length > 1) return { kind: "many", candidates: top };
  return { kind: "one", customer: scored[0].c };
}
// Find a customer name mentioned anywhere in transcript (longest alias match)
export function findCustomerInText(text: string, customers: CustomerLike[]): string | null {
  const norm = " " + normalizeName(text) + " ";
  let best: string | null = null;
  for (const c of customers) for (const nm of [c.name, ...(c.aliases||[])]) {
    const n = normalizeName(nm);
    if (n && norm.includes(" " + n + " ")) { if (!best || n.length > best.length) best = nm; }
  }
  // also try first names
  if (!best) for (const c of customers) {
    const first = normalizeName(c.name).split(" ")[0];
    if (first && first.length > 2 && norm.includes(" " + first + " ")) return c.name;
    for (const a of c.aliases||[]) { const f = normalizeName(a).split(" ")[0]; if (f.length>2 && norm.includes(" "+f+" ")) return a; }
  }
  return best;
}
