import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
export async function GET() { return NextResponse.json(db.prepare("SELECT * FROM stock ORDER BY name").all()); }
const Body = z.object({ name: z.string().min(1), qty: z.number(), unit: z.string().default("packet") });
export async function POST(req: Request) {
  const p = Body.safeParse(await req.json().catch(()=>null));
  if (!p.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  db.prepare("INSERT INTO stock(name,qty,unit) VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET qty=qty+excluded.qty").run(p.data.name.toLowerCase(), p.data.qty, p.data.unit);
  const row: any = db.prepare("SELECT * FROM stock WHERE name=?").get(p.data.name.toLowerCase());
  return NextResponse.json({ ...row, low_stock: row.qty <= row.reorder_level });
}
