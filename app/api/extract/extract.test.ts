import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({
  getCustomers: () => [
    { id: 1, name: "Suresh Kumar (gali 3)", aliases: ["Suresh"], phone: "", credit_limit: 2000 },
    { id: 3, name: "Mukesh Verma", aliases: ["Mukesh"], phone: "", credit_limit: 2000 },
  ],
}));

vi.mock("@/lib/llm", () => ({
  extract: async (transcript: string, _customers: any[]) => {
    if (transcript === "__boom__") throw new Error("llm exploded");
    const { ruleParse } = await import("@/packages/core/src/parser");
    return ruleParse(transcript, [
      { id: 1, name: "Suresh Kumar (gali 3)", aliases: ["Suresh"] },
      { id: 3, name: "Mukesh Verma", aliases: ["Mukesh"] },
    ] as any);
  },
}));

import { POST } from "@/app/api/extract/route";

function req(body: unknown, contentType = "application/json"): Request {
  return new Request("http://localhost/api/extract", {
    method: "POST",
    headers: { "content-type": contentType },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("POST /api/extract", () => {
  beforeEach(() => vi.clearAllMocks());

  it("extracts a normal sentence (200)", async () => {
    const res = await POST(req({ transcript: "Suresh ko 500 udhaar", confidence: 0.9 }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.intent).toBe("udhaar");
    expect(data.amount).toBe(500);
  });

  it("extracts Devanagari input", async () => {
    const res = await POST(req({ transcript: "रमेश को डेढ़ सौ उधार", confidence: 0.9 }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ intent: "udhaar", amount: 150 });
  });

  it("accepts confidence 0, 1, and missing", async () => {
    for (const confidence of [0, 1, undefined]) {
      const body: any = { transcript: "Suresh ko 500 udhaar" };
      if (confidence !== undefined) body.confidence = confidence;
      const res = await POST(req(body));
      expect(res.status).toBe(200);
    }
  });

  it("rejects empty transcript with 400, never 500", async () => {
    const res = await POST(req({ transcript: "", confidence: 0.9 }));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "invalid_body" });
  });

  it("rejects a >2000 char transcript with 400", async () => {
    const res = await POST(req({ transcript: "a".repeat(2001), confidence: 0.9 }));
    expect(res.status).toBe(400);
  });

  it("rejects non-JSON body with 400", async () => {
    const res = await POST(req("not json at all"));
    expect(res.status).toBe(400);
  });

  it("never returns 500 for bad input (bug: generic gadbad on bad shape)", async () => {
    for (const body of [{}, { transcript: 5 }, { confidence: 0.9 }, null]) {
      const res = await POST(req(body));
      expect(res.status).toBe(400);
    }
  });

  it("returns 500 with a code when extraction itself throws", async () => {
    const res = await POST(req({ transcript: "__boom__", confidence: 0.9 }));
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ code: "extract_failed" });
  });
});
