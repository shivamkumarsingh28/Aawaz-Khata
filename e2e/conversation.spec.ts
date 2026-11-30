import { expect, test, type Page } from "@playwright/test";
import { fakeSpeechInitScript } from "./fake-sr";

async function gotoHome(page: Page) {
  await page.addInitScript(fakeSpeechInitScript());
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Aawaz Khata/ })).toBeVisible();
}
async function queue(page: Page, scripts: any[]) {
  await page.evaluate((list) => { (window as any).__srQueue.length = 0; list.forEach((s) => (window as any).__srPush(s)); }, scripts);
}
async function tapMic(page: Page) {
  await page.getByRole("button", { name: /बोलिए|Tap & speak|रद्द/ }).first().click();
}
async function customers(page: Page) {
  const r = await page.request.get("/api/customers");
  return r.json();
}
async function entries(page: Page) {
  const r = await page.request.get("/api/entries");
  return r.json();
}
async function summary(page: Page) {
  const r = await page.request.get("/api/summary");
  return r.json();
}

test.describe("multi-turn conversation (fake SR/TTS)", () => {
  test("1 duplicate Suresh -> doodhwala -> haan saves right customer", async ({ page }) => {
    await gotoHome(page);
    const before = await customers(page);
    const target = before.find((c: any) => c.name.includes("Doodhwala"));
    await queue(page, [
      { transcript: "Suresh ko 500 udhaar", confidence: 0.92 },
      { transcript: "doodhwala", confidence: 0.9 },
      { transcript: "haan", confidence: 0.98 },
      { transcript: "haan", confidence: 0.98 },
    ]);
    await tapMic(page);
    await expect(page.getByText(/Suresh Doodhwala ke khate mein/).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Total baki/).first()).toBeVisible({ timeout: 15000 });
    const after = await customers(page);
    expect(after.find((c: any) => c.id === target.id).balance).toBe(target.balance + 500);
  });

  test("2 Devanagari answer दूध वाला + हाँ", async ({ page }) => {
    await gotoHome(page);
    await queue(page, [
      { transcript: "Suresh ko 500 udhaar", confidence: 0.92 },
      { transcript: "दूध वाला", confidence: 0.9 },
      { transcript: "हाँ", confidence: 0.98 },
      { transcript: "हाँ", confidence: 0.98 },
    ]);
    await tapMic(page);
    await expect(page.getByText(/Suresh Doodhwala ke khate mein/).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Total baki/).first()).toBeVisible({ timeout: 15000 });
  });

  test("3 new customer haan creates and saves pending entry", async ({ page }) => {
    await gotoHome(page);
    const name = `Qadir${Date.now().toString().split("").map(d => "abcdefghij"[Number(d)]).join("")}`;
    await queue(page, [
      { transcript: `${name} ko 200 udhaar`, confidence: 0.92 },
      { transcript: "haan", confidence: 0.98 },
      { transcript: "haan", confidence: 0.98 },
      { transcript: "haan", confidence: 0.98 },
    ]);
    await tapMic(page);
    await expect(page.getByText(/Total baki/).first()).toBeVisible({ timeout: 15000 });
    const list = await customers(page);
    const created = list.find((c: any) => c.name.toLowerCase() === name.toLowerCase());
    expect(created, "created customer in DB").toBeTruthy();
    expect(created.balance).toBe(200);
  });

  test("4 new customer nahi -> corrected existing name", async ({ page }) => {
    await gotoHome(page);
    const name = `Wrong${"ABCDEFGH"[Math.floor(Math.random() * 8)]}${"XYZ"[Math.floor(Math.random() * 3)]}`;
    await queue(page, [
      { transcript: `${name} ko 200 udhaar`, confidence: 0.92 },
      { transcript: "nahi", confidence: 0.98 },
      { transcript: "Mukesh", confidence: 0.9 },
      { transcript: "haan", confidence: 0.98 },
    ]);
    await tapMic(page);
    await expect(page.getByText(/Mukesh Verma ke khate mein/).first()).toBeVisible({ timeout: 15000 });
  });

  test("5 jama mismatch -> haan -> haan saved", async ({ page }) => {
    await gotoHome(page);
    const before = await customers(page);
    const mukesh = before.find((c: any) => c.name.includes("Mukesh"));
    await queue(page, [
      { transcript: "Mukesh bhai 500 jama, baki 120", confidence: 0.92 },
      { transcript: "haan", confidence: 0.98 },
      { transcript: "haan", confidence: 0.98 },
    ]);
    await tapMic(page);
    await expect(page.getByText(/Phir bhi likhun/).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Total baki/).first()).toBeVisible({ timeout: 15000 });
    const after = await customers(page);
    expect(after.find((c: any) => c.id === mukesh.id).balance).toBe(mukesh.balance - 500);
  });

  test("6 sau/saath answer by voice", async ({ page }) => {
    await gotoHome(page);
    await queue(page, [
      { transcript: "Mukesh ko sau rupaye udhaar", confidence: 0.92 },
      { transcript: "sau", confidence: 0.9 },
      { transcript: "haan", confidence: 0.98 },
    ]);
    await tapMic(page);
    await expect(page.getByText(/Sau ya saath/).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Mukesh Verma ke khate mein/).first()).toBeVisible({ timeout: 15000 });
  });

  test("7 missing amount -> do sau digits answer", async ({ page }) => {
    await gotoHome(page);
    await queue(page, [
      { transcript: "Mukesh ko udhaar", confidence: 0.92 },
      { transcript: "200", confidence: 0.9 },
      { transcript: "haan", confidence: 0.98 },
    ]);
    await tapMic(page);
    await expect(page.getByText(/Kitne rupaye/).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Mukesh Verma ke khate mein ₹200|Mukesh Verma ke khate mein.*200/).first()).toBeVisible({ timeout: 15000 });
  });

  test("8 credit limit spoken and needs haan", async ({ page }) => {
    await gotoHome(page);
    const list = await customers(page);
    const ramesh = list.find((c: any) => c.name.includes("Ramesh"));
    const amount = Math.max(100, (ramesh.credit_limit || 2000) - (ramesh.balance || 0) + 100);
    await queue(page, [
      { transcript: `Ramesh ko ${amount} udhaar`, confidence: 0.92 },
      { transcript: "haan", confidence: 0.98 },
      { transcript: "haan", confidence: 0.98 },
    ]);
    await tapMic(page);
    await expect(page.getByText(/limit/).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Ramesh Gupta ke khate mein/).first()).toBeVisible({ timeout: 15000 });
  });

  test("9 two silences -> buttons, listening stops, nothing saved", async ({ page }) => {
    await gotoHome(page);
    const before = await summary(page);
    await queue(page, [{ transcript: "Mukesh ko 100 udhaar", confidence: 0.92 }, { silence: true }, { silence: true }]);
    await tapMic(page);
    await expect(page.getByText(/Neeche button se jawab dein|button se jawab/).first()).toBeVisible({ timeout: 20000 });
    const starts = await page.evaluate(() => (window as any).__srStarts);
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => (window as any).__srStarts)).toBe(starts);
    expect((await summary(page)).total_due).toBe(before.total_due);
  });

  test("10 unintelligible twice -> buttons", async ({ page }) => {
    await gotoHome(page);
    await queue(page, [
      { transcript: "Mukesh ko 100 udhaar", confidence: 0.92 },
      { transcript: "blah xyz", confidence: 0.85 },
      { transcript: "blah xyz", confidence: 0.85 },
    ]);
    await tapMic(page);
    await expect(page.getByRole("button", { name: /Haan, likho/ }).first()).toBeVisible({ timeout: 15000 });
  });

  test("11 cancel at confirm saves nothing", async ({ page }) => {
    await gotoHome(page);
    const before = await summary(page);
    await queue(page, [{ transcript: "Mukesh ko 100 udhaar", confidence: 0.92 }, { transcript: "cancel", confidence: 0.98 }]);
    await tapMic(page);
    await expect(page.getByText(/Entry nahi likhi/).first()).toBeVisible({ timeout: 15000 });
    expect((await summary(page)).total_due).toBe(before.total_due);
  });

  test("12 button tap mid-conversation works", async ({ page }) => {
    await gotoHome(page);
    await queue(page, [{ transcript: "Mukesh ko 100 udhaar", confidence: 0.92 }, { silence: true }, { silence: true }, { silence: true }]);
    await tapMic(page);
    const yes = page.getByRole("button", { name: /Haan, likho/ }).first();
    await expect(yes).toBeVisible({ timeout: 15000 });
    await yes.click();
    await expect(page.getByText(/Total baki/).first()).toBeVisible({ timeout: 15000 });
  });

  test("13 recognizer network error mid-conversation shows specific message + buttons", async ({ page }) => {
    await gotoHome(page);
    await queue(page, [{ transcript: "Mukesh ko 100 udhaar", confidence: 0.92 }, { error: "network" }]);
    await tapMic(page);
    await expect(page.getByText(/network/).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("button", { name: /Haan, likho/ }).first()).toBeVisible();
  });

  test("14 mic tapped twice does not start two sessions", async ({ page }) => {
    await gotoHome(page);
    await queue(page, [{ transcript: "Mukesh ko 100 udhaar", confidence: 0.92 }, { silence: true }]);
    await tapMic(page);
    await page.waitForTimeout(300);
    await tapMic(page);
    await expect(page.getByText(/Entry nahi likhi/).first()).toBeVisible({ timeout: 15000 });
  });

  test("15 demo walks steps through dialog", async ({ page }) => {
    await gotoHome(page);
    await page.getByRole("button", { name: /Demo \(1\/8\)/ }).click();
    await expect(page.getByText(/Voice Entry/).first()).toBeVisible({ timeout: 10000 });
    await page.getByRole("button", { name: /Demo \(2\/8\)/ }).click();
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: /Demo \(3\/8\)/ }).click();
    await expect(page.getByText(/दो Suresh|Kaun sa Suresh/).first()).toBeVisible({ timeout: 10000 });
  });
});
