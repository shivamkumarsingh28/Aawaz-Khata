import { NextResponse } from "next/server";
import { db } from "@/lib/db";
export async function GET() {
  const today: any = db.prepare(`SELECT
    COALESCE(SUM(CASE WHEN type='udhaar' THEN amount END),0) udhaar,
    COALESCE(SUM(CASE WHEN type='jama' AND payment_mode='cash' THEN amount END),0) cash,
    COALESCE(SUM(CASE WHEN type='jama' AND payment_mode='upi' THEN amount END),0) upi,
    COALESCE(SUM(CASE WHEN type='jama' THEN amount END),0) jama,
    COUNT(*) cnt FROM entries WHERE date(created_at)=date('now','localtime') AND status='saved'`).get();
  const totalDue: any = db.prepare(`SELECT COALESCE(SUM(CASE WHEN type='udhaar' THEN amount ELSE -amount END),0) b FROM entries WHERE status='saved'`).get();
  const pending = db.prepare(`SELECT e.*, c.name customer_name FROM entries e JOIN customers c ON c.id=e.customer_id WHERE e.status='pending_approval' ORDER BY e.id DESC`).all();
  const due = db.prepare(`SELECT c.*, (SELECT COALESCE(SUM(CASE WHEN type='udhaar' THEN amount ELSE -amount END),0) FROM entries WHERE customer_id=c.id AND status='saved') balance FROM customers c WHERE c.promise_date IS NOT NULL ORDER BY c.promise_date`).all();
  return NextResponse.json({ today, total_due: totalDue.b, pending, due });
}
