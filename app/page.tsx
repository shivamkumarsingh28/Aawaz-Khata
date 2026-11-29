import HomeClient from "./HomeClient";
import { getDb, getCustomers, balanceOf } from "@/lib/db";
import { getServerConfig } from "@/lib/config";

export const dynamic = "force-dynamic";

export default function HomePage() {
  // Server-rendered shell so curl / no-JS sees the real app name and totals;
  // the interactive HomeClient renders the single clean header below it.
  getDb();
  const customers = getCustomers().map((c: any) => ({ ...c, balance: balanceOf(c.id) }));
  const summary: any = getDb().prepare(`SELECT
    COALESCE(SUM(CASE WHEN type='udhaar' THEN amount END),0) udhaar,
    COALESCE(SUM(CASE WHEN type='jama' THEN amount END),0) jama,
    COUNT(*) cnt FROM entries WHERE date(created_at)=date('now','localtime') AND status='saved'`).get();
  const totalDue: any = getDb().prepare(`SELECT COALESCE(SUM(CASE WHEN type='udhaar' THEN amount ELSE -amount END),0) b FROM entries WHERE status='saved'`).get();
  const config = getServerConfig();
  const suresh = customers.filter((c: any) => c.name.includes("Suresh")).map((c: any) => c.name).join(" and ");

  return (
    <>
      <p className="sr-only">
        Aawaz Khata demo shop {config.shopName}: today Udhaar ₹{summary.udhaar}, Jama ₹{summary.jama},
        total due ₹{totalDue.b}, {summary.cnt} entries today, {customers.length} customers seeded including {suresh}.
        {!config.aiKeySet ? " AI key not set, using built-in parser." : ""}
        {!config.sttConfigured ? " Speech API key not set." : ""}
      </p>
      <HomeClient initialConfig={config} />
    </>
  );
}
