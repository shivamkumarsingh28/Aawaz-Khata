import { NextResponse } from "next/server";
// Whisper-compatible fallback. Without STT_API_URL, returns 501 so UI falls back to manual text box.
export async function POST(req: Request) {
  const url = process.env.STT_API_URL;
  if (!url) return NextResponse.json({ error: "STT not configured — use text box", fallback: "manual" }, { status: 501 });
  try {
    const form = await req.formData();
    const upstream = await fetch(url, { method: "POST", headers: process.env.STT_API_KEY ? { Authorization: `Bearer ${process.env.STT_API_KEY}` } : {}, body: form });
    if (!upstream.ok) return NextResponse.json({ error: "STT failed", fallback: "manual" }, { status: 502 });
    const data: any = await upstream.json();
    return NextResponse.json({ transcript: data.text ?? "", confidence: 0.85 });
  } catch { return NextResponse.json({ error: "STT failed", fallback: "manual" }, { status: 502 }); }
}
