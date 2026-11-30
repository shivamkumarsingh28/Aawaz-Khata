import { NextResponse } from "next/server";
import { z } from "zod";
import { extract } from "@/lib/llm";
import { getCustomers } from "@/lib/db";
const Body = z.object({ transcript: z.string().min(1).max(2000), confidence: z.number().min(0).max(1).optional() });
export async function POST(req: Request) {
  let parsed;
  try {
    parsed = Body.safeParse(await req.json().catch(() => null));
  } catch {
    return NextResponse.json({ error: "invalid body", code: "invalid_json" }, { status: 400 });
  }
  if (!parsed.success)
    return NextResponse.json({ error: "invalid body", code: "invalid_body" }, { status: 400 });
  try {
    const result = await extract(parsed.data.transcript, getCustomers() as any);
    if (parsed.data.confidence != null && parsed.data.confidence < result.confidence)
      result.confidence = parsed.data.confidence;
    return NextResponse.json(result);
  } catch (err) {
    if (process.env.NODE_ENV !== "production") console.error("[extract] failed:", err);
    return NextResponse.json(
      { error: "extraction failed", code: "extract_failed" },
      { status: 500 }
    );
  }
}
