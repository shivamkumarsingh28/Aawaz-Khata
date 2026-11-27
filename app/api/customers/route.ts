import { NextResponse } from "next/server";
import { z } from "zod";
import { db, getCustomers, balanceOf } from "@/lib/db";
export async function GET() {
  return NextResponse.json(getCustomers().map(c=>({...c, balance: balanceOf(c.id)})));
}
const Body = z.object({ name: z.string().min(2), phone: z.string().optional(), credit_limit: z.number().positive().optional(), aliases: z.array(z.string()).optional() });
export async function POST(req: Request) {
  const p = Body.safeParse(await req.json().catch(()=>null));
  if (!p.success) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const info = db.prepare("INSERT INTO customers(name,aliases,phone,credit_limit) VALUES(?,?,?,?)").run(p.data.name, JSON.stringify(p.data.aliases??[p.data.name]), p.data.phone??"", p.data.credit_limit??2000);
  return NextResponse.json({ id: info.lastInsertRowid });
}
