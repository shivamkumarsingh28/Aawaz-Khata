import { NextResponse } from "next/server";
import { fireWisprWarmup, getWisprConfig, transcribeRequest } from "@/lib/wispr";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip")?.trim() || "local";
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const wisprCfg = getWisprConfig();
  const sttConfigured = Boolean(process.env.STT_API_URL?.trim());
  if (url.searchParams.get("warmup") === "1" && wisprCfg.apiKey) {
    fireWisprWarmup();
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({
    providers: { wispr: Boolean(wisprCfg.apiKey), stt: sttConfigured },
  });
}

export async function POST(req: Request) {
  const contentType = req.headers.get("content-type");
  const body = new Uint8Array(await req.arrayBuffer());
  const outcome = await transcribeRequest({
    contentType,
    body,
    clientIp: clientIp(req),
  });
  return NextResponse.json(outcome.body, { status: outcome.status });
}
