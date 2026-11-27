import { NextResponse } from "next/server";
import { EntryInputSchema } from "@/lib/schema";
import { db, getEntries, balanceOf, getCustomers } from "@/lib/db";
import { resolveCustomer } from "@/lib/customers";
import { needsApproval } from "@/lib/stateMachine";

export async function GET(req: Request) {
  const cid = new URL(req.url).searchParams.get("customer_id");
  return NextResponse.json(getEntries(cid ? Number(cid) : undefined));
}
export async function POST(req: Request) {
  const p = EntryInputSchema.safeParse(await req.json().catch(()=>null));
  if (!p.success) return NextResponse.json({ error: "schema-invalid, repeat please", details: p.error.flatten() }, { status: 400 });
  const d = p.data;
  let customerId = d.customer_id ?? null;
  if (!customerId && d.customer_name) {
    const r = resolveCustomer(d.customer_name, getCustomers() as any);
    if (r.kind === "one") customerId = r.customer.id;
    else if (r.kind === "many") return NextResponse.json({ error: "ambiguous_customer", candidates: r.candidates }, { status: 409 });
    else return NextResponse.json({ error: "customer_not_found" }, { status: 404 });
  }
  if (!customerId) return NextResponse.json({ error: "customer required" }, { status: 400 });
  const cust: any = db.prepare("SELECT * FROM customers WHERE id=?").get(customerId);
  const prevBalance = balanceOf(customerId);
  const status = needsApproval(d.amount, d.created_by) ? "pending_approval" : "saved";
  if (d.promise_date) db.prepare("UPDATE customers SET promise_date=? WHERE id=?").run(d.promise_date, customerId);
  // stock decrement on udhaar items / increment handled via /api/stock
  const info = db.prepare("INSERT INTO entries(customer_id,type,amount,items,transcript,confidence,status,created_by) VALUES(?,?,?,?,?,?,?,?)")
    .run(customerId, d.type, d.amount, JSON.stringify(d.items), d.transcript, d.confidence, status, d.created_by);
  const newBalance = balanceOf(customerId);
  return NextResponse.json({ id: info.lastInsertRowid, status, balance: newBalance, prev_balance: prevBalance, customer: cust, limit_exceeded: d.type==="udhaar" && cust.credit_limit>0 && newBalance>cust.credit_limit });
}
export async function PATCH(req: Request) {
  const body = await req.json().catch(()=>null);
  if (!body?.id) return NextResponse.json({ error: "id required" }, { status: 400 });
  if (body.action === "approve") { db.prepare("UPDATE entries SET status='saved' WHERE id=?").run(body.id); return NextResponse.json({ ok: true }); }
  if (body.action === "undo") {
    const e: any = db.prepare("SELECT * FROM entries WHERE id=?").get(body.id);
    if (!e) return NextResponse.json({ error: "not found" }, { status: 404 });
    if (e.status === "reversed") return NextResponse.json({ error: "already reversed" }, { status: 400 });
    db.prepare("UPDATE entries SET status='reversed' WHERE id=?").run(e.id);
    const revType = e.type === "udhaar" ? "jama" : "udhaar";
    // Append-only reversal: original marked reversed, reversal entry records the undo (excluded via reversed link handling in balance: reversed original no longer counts)
    const info = db.prepare("INSERT INTO entries(customer_id,type,amount,items,transcript,confidence,status,reverses_id,created_by) VALUES(?,?,?,?,?,?,?,?,?)")
      .run(e.customer_id, revType, e.amount, e.items, "Reversal of entry #" + e.id, 1, "reversed", e.id, body.created_by ?? "owner");
    return NextResponse.json({ ok: true, reversal_id: info.lastInsertRowid, balance: balanceOf(e.customer_id) });
  }
  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
