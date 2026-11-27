import Database from "better-sqlite3";
import path from "path";
import fs from "fs";

const dir = path.join(process.cwd(), "data");
if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
const DB_PATH = path.join(dir, "aawaz.db");
// In tests / serverless fallback: allow override
let db: Database.Database;
declare global { var __aawazDb: Database.Database | undefined }
if (globalThis.__aawazDb) db = globalThis.__aawazDb;
else { db = new Database(DB_PATH); db.pragma("journal_mode = WAL"); globalThis.__aawazDb = db; }
export { db };

db.exec(`
CREATE TABLE IF NOT EXISTS customers(id INTEGER PRIMARY KEY, name TEXT NOT NULL, aliases TEXT DEFAULT '[]', phone TEXT DEFAULT '', credit_limit INTEGER DEFAULT 2000, promise_date TEXT);
CREATE TABLE IF NOT EXISTS entries(id INTEGER PRIMARY KEY, customer_id INTEGER, type TEXT, amount INTEGER, items TEXT DEFAULT '[]', transcript TEXT DEFAULT '', confidence REAL DEFAULT 0.5, status TEXT DEFAULT 'saved', reverses_id INTEGER, created_by TEXT DEFAULT 'owner', payment_mode TEXT DEFAULT 'udhaar', created_at TEXT DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS stock(id INTEGER PRIMARY KEY, name TEXT UNIQUE, qty REAL DEFAULT 0, unit TEXT DEFAULT 'packet', reorder_level REAL DEFAULT 5);
`);

const SEED_CUSTOMERS: [string, string[], string, number][] = [
  ["Suresh Kumar (gali 3)", ["Suresh","Suresh gali 3","Suresh Kumar"], "9876543210", 2000],
  ["Suresh Doodhwala", ["Suresh doodhwala","Doodhwala Suresh","Suresh"], "9876543211", 3000],
  ["Mukesh Verma", ["Mukesh","Mukesh bhai"], "9876543212", 2000],
  ["Ramesh Gupta", ["Ramesh"], "9876543213", 1500],
  ["Sharma Ji", ["Sharma","Sharma ji","Mr Sharma"], "9876543214", 5000],
  ["Priya Devi", ["Priya","Priya didi"], "9876543215", 1000],
  ["Amit Yadav", ["Amit"], "9876543216", 2000],
  ["Sunita Kumari", ["Sunita"], "9876543217", 1000],
  ["Rajesh Singh", ["Rajesh"], "9876543218", 2500],
  ["Kavita Sharma", ["Kavita"], "9876543219", 1500],
];
function seed() {
  const count = (db.prepare("SELECT COUNT(*) c FROM customers").get() as any).c;
  if (count > 0) return;
  const insC = db.prepare("INSERT INTO customers(name,aliases,phone,credit_limit) VALUES(?,?,?,?)");
  for (const [name, aliases, phone, limit] of SEED_CUSTOMERS) insC.run(name, JSON.stringify(aliases), phone, limit);
  const insE = db.prepare("INSERT INTO entries(customer_id,type,amount,items,transcript,confidence,status,created_by,payment_mode,created_at) VALUES(?,?,?,?,?,?,?,?,?, datetime('now','localtime',?))");
  const itemsCycle = [[{name:"doodh",qty:2,unit:"packet"}],[{name:"aata",qty:5,unit:"kg"}],[{name:"namak",qty:1,unit:"packet"}],[{name:"cheeni",qty:1,unit:"kg"}],[]];
  // deterministic pseudo-random
  let seedVal = 42; const rnd = () => { seedVal = (seedVal * 1103515245 + 12345) % 2147483648; return seedVal / 2147483648; };
  for (let day = 29; day >= 0; day--) {
    const n = 2 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const cid = 1 + Math.floor(rnd() * 10);
      const isJama = rnd() > 0.65;
      const amt = [100,150,200,250,500,300,450][Math.floor(rnd()*7)];
      insE.run(cid, isJama ? "jama" : "udhaar", amt, JSON.stringify(itemsCycle[Math.floor(rnd()*itemsCycle.length)]), "seed entry", 0.9, "saved", "owner", isJama ? (rnd()>0.5?"upi":"cash") : "udhaar", `-${day} days`);
    }
  }
  // ensure Suresh gali 3 has a known-ish balance by adding a recent entry
  insE.run(1, "udhaar", 350, JSON.stringify([{name:"doodh",qty:2,unit:"packet"}]), "Suresh ko doodh udhaar", 0.9, "saved", "owner", "udhaar", "-0 days");
  const insS = db.prepare("INSERT OR IGNORE INTO stock(name,qty,unit,reorder_level) VALUES(?,?,?,?)");
  [["doodh",40,"packet",10],["aata",60,"kg",10],["namak",8,"packet",10],["cheeni",25,"kg",5],["chawal",30,"kg",5],["tel",12,"litre",5],["biscuit",50,"packet",10],["chai",3,"packet",5]].forEach(s=>insS.run(...s));
}
seed();

export function getCustomers() {
  return (db.prepare("SELECT * FROM customers ORDER BY name").all() as any[]).map(c=>({...c, aliases: JSON.parse(c.aliases||"[]")}));
}
export function balanceOf(customerId: number): number {
  const row = db.prepare(`SELECT COALESCE(SUM(CASE WHEN type='udhaar' THEN amount ELSE -amount END),0) b FROM entries WHERE customer_id=? AND status='saved'`).get(customerId) as any;
  return row.b;
}
export function getEntries(customerId?: number) {
  const rows = customerId
    ? db.prepare("SELECT e.*, c.name customer_name FROM entries e JOIN customers c ON c.id=e.customer_id WHERE e.customer_id=? ORDER BY e.id DESC LIMIT 100").all(customerId)
    : db.prepare("SELECT e.*, c.name customer_name FROM entries e JOIN customers c ON c.id=e.customer_id ORDER BY e.id DESC LIMIT 100").all();
  return (rows as any[]).map(r=>({...r, items: JSON.parse(r.items||"[]")}));
}
