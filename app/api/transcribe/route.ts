import { NextResponse } from "next/server";
// Whisper-compatible fallback. Without STT_API_URL, returns 501 so UI falls back to manual text box.
export async function POST(req: Request) {
  const url = process.env.STT_API_URL;
  if (!url) return NextResponse.json({ error: "STT not configured — use text box", fallback: "manual" }, { status: 501 });
  try {
    const contentType = req.headers.get("content-type");
    const body = await req.arrayBuffer();
    const headers: Record<string, string> = {};
    if (contentType) headers["content-type"] = contentType;
    if (process.env.STT_API_KEY) headers.Authorization = `Bearer ${process.env.STT_API_KEY}`;
    const upstream = await fetch(url, { method: "POST", headers, body });
    if (!upstream.ok) return NextResponse.json({ error: "STT failed", fallback: "manual" }, { status: 502 });
    const data: any = await upstream.json();
    return NextResponse.json({ transcript: data.text ?? "", confidence: 0.85 });
  } catch { return NextResponse.json({ error: "STT failed", fallback: "manual" }, { status: 502 }); }
}
