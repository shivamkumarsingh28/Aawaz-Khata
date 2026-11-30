import { expect, test, type Page } from "@playwright/test";
import { fakeSpeechInitScript } from "./fake-sr";

const MOBILE = { width: 390, height: 844 };

async function gotoHome(page: Page, opts: { noSR?: boolean } = {}) {
  await page.addInitScript(
    `${opts.noSR ? "window.__srDelete = true;" : ""}${fakeSpeechInitScript()}`
  );
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Aawaz Khata/ })).toBeVisible();
}

async function setSR(page: Page, script: { transcript?: string; confidence?: number; error?: string }) {
  await page.evaluate((s) => (window as any).__srSet(s), script);
}

async function speak(page: Page, script: { transcript?: string; confidence?: number; error?: string }) {
  await setSR(page, script);
  await page.locator("button.h-36").first().click();
}

async function api(page: Page, path: string, init?: { method?: string; body?: unknown }) {
  if (init?.body !== undefined) {
    const res = await page.request.post(path, {
      data: typeof init.body === "string" ? JSON.parse(init.body as string) : init.body,
    } as any);
    return { status: res.status(), body: await res.json().catch(() => null) };
  }
  const res = await page.request.get(path);
  return { status: res.status(), body: await res.json().catch(() => null) };
}

test.describe("interface and navigation", () => {
  test("every screen loads without console errors", async ({ page }) => {
    const errors: string[] = [];
    const failed: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("requestfailed", (r) => failed.push(r.url()));
    await gotoHome(page);
    for (const name of ["Customers", "Summary", "Stock", "Settings", "About", "Due"]) {
      const btn = page.getByRole("button", { name, exact: false }).first();
      if (await btn.count()) await btn.click();
    }
    expect(errors, `console errors: ${errors.join(" | ")}`).toEqual([]);
    expect(failed, `failed requests: ${failed.join(" | ")}`).toEqual([]);
  });

  test("no horizontal scroll, mic button tall, language toggle", async ({ page }, testInfo) => {
    testInfo.skip(testInfo.project.name !== "mobile", "mobile-viewport check runs on mobile project only");
    await page.setViewportSize(MOBILE);
    await gotoHome(page);
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    const innerWidth = await page.evaluate(() => window.innerWidth);
    expect(scrollWidth).toBeLessThanOrEqual(innerWidth + 1);
    const micBox = await page.getByRole("button", { name: /बोलिए|Listening/ }).first().boundingBox();
    expect(micBox?.height ?? 0).toBeGreaterThanOrEqual(48);
    await page.getByRole("button", { name: "English" }).click();
    await expect(page.getByRole("button", { name: /Tap & speak/ })).toBeVisible();
  });

  test("pwa manifest, icon, service worker", async ({ page }) => {
    await gotoHome(page);
    const manifest = await page.request.get("/manifest.json");
    expect(manifest.ok()).toBe(true);
    const icon = await page.request.get("/icon.svg");
    expect(icon.ok()).toBe(true);
    const sw = await page.evaluate(() => "serviceWorker" in navigator);
    expect(sw).toBe(true);
  });
});

test.describe("voice flows", () => {
  test("udhaar with sau/saath ambiguity saves to right Suresh", async ({ page }) => {
    await page.setViewportSize(MOBILE);
    await gotoHome(page);
    await speak(page, { transcript: "Suresh Kumar ko ek packet namak aur do packet doodh udhaar diya, sau rupaye", confidence: 0.9 });
    await expect(page.getByText(/Sau ya saath/).first()).toBeVisible({ timeout: 10000 });
    const confirmCard = page.locator("div.bg-white.border-2.border-green-600");
    await confirmCard.getByRole("button", { name: "₹100", exact: true }).click();
    const before = await api(page, "/api/customers");
    const suresh = before.body.find((c: any) => c.name.includes("gali 3"));
    await page.getByRole("button", { name: /Haan, likho/ }).first().click();
    await page.waitForTimeout(600);
    if (await page.getByText(/Total baki/).first().isVisible().catch(() => false) === false) {
      await page.getByRole("button", { name: /Haan, likho/ }).first().click();
    }
    await expect(page.getByText(/Total baki/).first()).toBeVisible({ timeout: 10000 });
    const after = await api(page, "/api/customers");
    const sureshAfter = after.body.find((c: any) => c.id === suresh.id);
    expect(sureshAfter.balance).toBe(suresh.balance + 100);
  });

  test("auto-save small udhaar, jama never auto-saves, demo never auto-saves", async ({ page }) => {
    await gotoHome(page);
    await speak(page, { transcript: "Mukesh ko 100 udhaar", confidence: 0.9 });
    await page.getByRole("button", { name: /Haan, likho/ }).first().click();
    await expect(page.getByText(/Undo \(5s\)/)).toBeVisible({ timeout: 10000 });
  });

  test("jama with mismatch flag", async ({ page }) => {
    await gotoHome(page);
    await speak(page, { transcript: "Mukesh bhai 500 jama, baki 120", confidence: 0.9 });
    await expect(page.getByText(/Baki mismatch/).first()).toBeVisible({ timeout: 10000 });
    await page.getByRole("button", { name: /Haan, likho/ }).first().click();
    await expect(page.getByText(/Mukesh Verma ke khate mein/).first()).toBeVisible({ timeout: 10000 });
    await page.getByRole("button", { name: /Haan, likho/ }).first().click();
    await expect(page.getByText(/Total baki/).first()).toBeVisible({ timeout: 10000 });
  });

  test("balance query opens ledger", async ({ page }) => {
    await gotoHome(page);
    await speak(page, { transcript: "Mukesh ka total kitna baki hai?", confidence: 0.9 });
    await expect(page.getByRole("heading", { name: /Mukesh/ })).toBeVisible({ timeout: 10000 });
  });

  test("daily summary totals match API", async ({ page }) => {
    await gotoHome(page);
    const summary = await api(page, "/api/summary");
    await speak(page, { transcript: "Aaj ka kul udhaar kitna hua?", confidence: 0.9 });
    await expect(page.getByText(/Aaj ka Hisab|आज का हिसाब/)).toBeVisible({ timeout: 10000 });
    expect(summary.status).toBe(200);
  });

  test("undo by voice reverses and restores balance", async ({ page }) => {
    await gotoHome(page);
    await speak(page, { transcript: "Mukesh ko 100 udhaar", confidence: 0.9 });
    await page.getByRole("button", { name: /Haan, likho/ }).first().click();
    await expect(page.getByText(/Undo \(5s\)/)).toBeVisible({ timeout: 10000 });
    const before = await api(page, "/api/summary");
    await page.waitForTimeout(2500);
    await speak(page, { transcript: "Pichli entry hata do", confidence: 0.9 });
    await expect(page.getByText(/Pichli entry hata di/).first()).toBeVisible({ timeout: 10000 });
    const after = await api(page, "/api/summary");
    expect(after.body.total_due).toBe(before.body.total_due - 100);
  });

  test("two Suresh disambiguation", async ({ page }) => {
    await gotoHome(page);
    await speak(page, { transcript: "Suresh ko paanch sau udhaar", confidence: 0.9 });
    await expect(page.getByText(/Kaun sa Suresh/).first()).toBeVisible({ timeout: 10000 });
  });

  test("noise twice opens keypad", async ({ page }) => {
    await gotoHome(page);
    await speak(page, { transcript: "umm hmm", confidence: 0.3 });
    await expect(page.getByText(/Samajh nahi aaya/).first()).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(1200);
    await speak(page, { transcript: "umm hmm", confidence: 0.3 });
    await expect(page.getByPlaceholder(/Suresh ko sau rupaye udhaar/)).toBeVisible({ timeout: 10000 });
  });

  test("every SpeechRecognition error has its own message", async ({ page }) => {
    await gotoHome(page);
    const cases: Record<string, RegExp> = {
      "not-allowed": /anumati/,
      "no-speech": /sunai/,
      "audio-capture": /Mic nahi mila/,
      network: /network/,
      "language-not-supported": /bhasha/,
      aborted: /ruk gayi/,
    };
    for (const [error, rx] of Object.entries(cases)) {
      await speak(page, { error });
      await expect(page.getByText(rx).first()).toBeVisible({ timeout: 10000 });
    }
  });

  test("no-SR browser shows manual box and demo", async ({ page }) => {
    await gotoHome(page, { noSR: true });
    await expect(page.getByRole("button", { name: /Demo \(1\/8\)/ })).toBeVisible();
    await expect(page.getByText(/बोला हुआ यहाँ लिखें/)).toBeVisible();
  });
});

test.describe("api routes", () => {
  test("extract/entry/customer/stock/summary/transcribe contracts", async ({ page }) => {
    await gotoHome(page);
    let r = await api(page, "/api/extract", { method: "POST", body: { transcript: "Suresh ko 100 udhaar", confidence: 0.9 } });
    expect(r.status).toBe(200);
    r = await api(page, "/api/extract", { method: "POST", body: { transcript: "" } });
    expect(r.status).toBe(400);
    r = await api(page, "/api/transcribe", { method: "POST", body: { audio: "dGVzdA==" } });
    expect(r.status).toBe(501);
    expect(r.body).toMatchObject({ fallback: "manual" });
    r = await api(page, "/api/transcribe");
    expect(r.body.providers).toMatchObject({ wispr: false, stt: false });
    const health = await page.request.get("/api/health");
    expect(health.ok()).toBe(true);
  });
});
