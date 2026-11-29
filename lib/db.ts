import Database from "better-sqlite3";
import path from "path";
import fs from "fs";
import { SEED_CUSTOMERS, SEED_STOCK, createSeedEntries } from "../packages/core/src/seed";

function resolveDbPath(): string {
  const raw = process.env.DATABASE_PATH?.trim();
  if (raw) return path.isAbsolute(raw) ? raw : path.join(process.cwd(), raw);
  return path.join(process.cwd(), "data", "aawaz.db");
}

declare global { var __aawazDb: Database.Database | undefined }

function initDb(): Database.Database {
  const dbPath = resolveDbPath();
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const instance = new Database(dbPath);
  instance.pragma("journal_mode = WAL");
  instance.exec(`
CREATE TABLE IF NOT EXISTS customers(id INTEGER PRIMARY KEY, name TEXT NOT NULL, aliases TEXT DEFAULT '[]', phone TEXT DEFAULT '', credit_limit INTEGER DEFAULT 2000, promise_date TEXT);
CREATE TABLE IF NOT EXISTS entries(id INTEGER PRIMARY KEY, customer_id INTEGER, type TEXT, amount INTEGER, items TEXT DEFAULT '[]', transcript TEXT DEFAULT '', confidence REAL DEFAULT 0.5, status TEXT DEFAULT 'saved', reverses_id INTEGER, created_by TEXT DEFAULT 'owner', payment_mode TEXT DEFAULT 'udhaar', created_at TEXT DEFAULT (datetime('now','localtime')));
CREATE TABLE IF NOT EXISTS stock(id INTEGER PRIMARY KEY, name TEXT UNIQUE, qty REAL DEFAULT 0, unit TEXT DEFAULT 'packet', reorder_level REAL DEFAULT 5);
`);
  seed(instance);
  return instance;
}

function seed(instance: Database.Database) {
  const count = (instance.prepare("SELECT COUNT(*) c FROM customers").get() as any).c;
  if (count > 0) return;
  const insC = instance.prepare("INSERT INTO customers(name,aliases,phone,credit_limit) VALUES(?,?,?,?)");
  for (const [name, aliases, phone, limit] of SEED_CUSTOMERS) insC.run(name, JSON.stringify(aliases), phone, limit);
  const insE = instance.prepare("INSERT INTO entries(customer_id,type,amount,items,transcript,confidence,status,created_by,payment_mode,created_at) VALUES(?,?,?,?,?,?,?,?,?, datetime('now','localtime',?))");
  for (const entry of createSeedEntries()) {
    insE.run(entry.customerId, entry.type, entry.amount, JSON.stringify(entry.items), "seed entry", 0.9, "saved", "owner", entry.paymentMode, `-${entry.createdDaysAgo} days`);
  }
  const insS = instance.prepare("INSERT OR IGNORE INTO stock(name,qty,unit,reorder_level) VALUES(?,?,?,?)");
  SEED_STOCK.forEach(s=>insS.run(...s));
}

export function getDb(): Database.Database {
  if (!globalThis.__aawazDb) globalThis.__aawazDb = initDb();
  return globalThis.__aawazDb;
}

// Kept for existing imports; initialization is still lazy via the proxy so
// importing this module (e.g. during `next build`) never touches the disk.
export const db: Database.Database = new Proxy({} as Database.Database, {
  get(_target, prop) {
    const instance = getDb() as any;
    const value = instance[prop];
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

export function getCustomers() {
  return (getDb().prepare("SELECT * FROM customers ORDER BY name").all() as any[]).map(c=>({...c, aliases: JSON.parse(c.aliases||"[]")}));
}
export function balanceOf(customerId: number): number {
  const row = getDb().prepare(`SELECT COALESCE(SUM(CASE WHEN type='udhaar' THEN amount ELSE -amount END),0) b FROM entries WHERE customer_id=? AND status='saved'`).get(customerId) as any;
  return row.b;
}
export function getEntries(customerId?: number) {
  const instance = getDb();
  const rows = customerId
    ? instance.prepare("SELECT e.*, c.name customer_name FROM entries e JOIN customers c ON c.id=e.customer_id WHERE e.customer_id=? ORDER BY e.id DESC LIMIT 100").all(customerId)
    : instance.prepare("SELECT e.*, c.name customer_name FROM entries e JOIN customers c ON c.id=e.customer_id ORDER BY e.id DESC LIMIT 100").all();
  return (rows as any[]).map(r=>({...r, items: JSON.parse(r.items||"[]")}));
}
