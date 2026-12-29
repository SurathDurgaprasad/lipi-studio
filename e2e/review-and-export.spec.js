// End-to-end: generate a demo draft, approve / edit / reject lines, see export gating, export.
const { test, expect } = require("@playwright/test");
const fs = require("fs");

test("review lines line by line and export only approved lines", async ({ page }) => {
  // Block anything that is not the local server: the e2e run makes no real network calls.
  await page.route(/^(?!http:\/\/127\.0\.0\.1:8799).*/, (route) => route.abort());

  // The visitor's key must never show up in a URL, and only generate requests may carry it.
  const KEY = "sk-ant-e2e-placeholder-not-a-real-key";
  const leaks = [];
  page.on("request", (req) => {
    if (req.url().includes(KEY)) leaks.push(`url: ${req.url()}`);
    if (req.headers()["x-anthropic-key"] && !(req.method() === "POST" && req.url().endsWith("/api/projects"))) {
      leaks.push(`header on ${req.method()} ${req.url()}`);
    }
  });

  await page.goto("/");
  await expect(page.locator("#brief-panel")).toBeVisible();

  // Bring your own key: template mode until a key is saved; the key is never shown again.
  await expect(page.getByTestId("key-button")).toContainText("Template mode");
  await expect(page.getByTestId("mode-line")).toContainText("Template mode: add your Claude key for AI-written results");
  await page.getByTestId("key-button").click();
  await expect(page.locator("#key-dialog")).toBeVisible();
  await expect(page.getByTestId("api-key")).toHaveAttribute("type", "password");
  await expect(page.getByTestId("api-key-remember")).not.toBeChecked();
  await page.getByTestId("api-key-save").click();
  await expect(page.locator("#api-key-error")).toContainText("Paste your API key");
  await page.getByTestId("api-key").fill(KEY);
  await page.getByTestId("api-key-save").click();
  await expect(page.locator("#key-dialog")).toBeHidden();
  await expect(page.getByTestId("key-button")).toContainText("Using your key");
  await expect(page.locator("#provider")).toHaveValue("anthropic");
  expect(await page.evaluate(() => [sessionStorage.getItem("lipi-claude-key"), localStorage.getItem("lipi-claude-key")]))
    .toEqual([KEY, null]);
  await page.getByTestId("key-button").click();
  await expect(page.getByTestId("api-key")).toHaveValue("");
  await page.getByTestId("api-key-remove").click();
  await expect(page.getByTestId("key-button")).toContainText("Template mode");
  await expect(page.locator("#provider")).toHaveValue("demo");
  expect(await page.evaluate(() => sessionStorage.getItem("lipi-claude-key"))).toBeNull();
  await expect(page.getByTestId("star-github")).toHaveAttribute("href", "https://github.com/SurathDurgaprasad/lipi-studio");
  await expect(page.locator("#brief-json")).toHaveValue(/Zentarra Millet Mix/);
  await page.getByTestId("reviewer").fill("e2e-reviewer");
  await page.getByTestId("generate").click();

  await expect(page.getByTestId("line-te-1")).toBeVisible();
  await expect(page.getByTestId("progress-text")).toHaveText(/0 of 27 lines decided/);
  await expect(page.getByTestId("line-te-1")).toContainText("needs native review");

  // Export is blocked while lines are pending.
  await page.getByRole("button", { name: "CSV" }).click();
  await expect(page.getByTestId("export-error")).toContainText("27 line(s) still need a decision");

  // Telugu: approve every line with the buttons.
  for (let i = 1; i <= 9; i++) {
    await page.getByTestId(`approve-te-${i}`).click();
    await expect(page.getByTestId(`status-te-${i}`)).toHaveText("approved");
  }
  await expect(page.getByTestId("line-te-1")).not.toContainText("needs native review");

  // Hindi: approve with the keyboard shortcuts (a approves the focused line, j moves down).
  await page.getByTestId("tab-hi").click();
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  for (let i = 1; i <= 9; i++) {
    await page.keyboard.press("a");
    await expect(page.getByTestId(`status-hi-${i}`)).toHaveText("approved");
    await page.keyboard.press("j");
  }

  // Tamil: edit line 2 inline, approve it; reject line 9; comment on line 3; approve the rest.
  await page.getByTestId("tab-ta").click();
  await page.getByTestId("edit-ta-2").click();
  const editor = page.getByTestId("edit-text-ta-2");
  await editor.fill("முழு சிறுதானியங்களால் செய்யப்பட்டது, கூடுதல் சர்க்கரை இல்லை.");
  await page.getByTestId("edit-back-ta-2").fill("Made from whole millets, no added sugar.");
  await page.getByTestId("save-ta-2").click();
  await expect(page.getByTestId("status-ta-2")).toHaveText("edited");
  await page.getByTestId("approve-ta-2").click();
  await expect(page.getByTestId("status-ta-2")).toHaveText("approved");

  await page.getByTestId("comment-ta-3").click();
  await page.getByTestId("comment-text-ta-3").fill("Check the verb ending with a native speaker");
  await page.getByTestId("comment-text-ta-3").press("Enter");
  await expect(page.getByTestId("line-ta-3")).toContainText("e2e-reviewer: Check the verb ending");

  await page.getByTestId("reject-ta-9").click();
  await expect(page.getByTestId("status-ta-9")).toHaveText("rejected");

  // Still blocked with 7 Tamil lines pending (ta-2 approved, ta-9 rejected).
  await page.getByRole("button", { name: "JSON" }).click();
  await expect(page.getByTestId("export-error")).toContainText("7 line(s) still need a decision (ta: 7)");

  for (const i of [1, 3, 4, 5, 6, 7, 8]) {
    await page.getByTestId(`approve-ta-${i}`).click();
  }
  await expect(page.getByTestId("progress-text")).toHaveText(/27 of 27 lines decided: 26 approved, 1 rejected/);
  await expect(page.getByTestId("export-status")).toHaveText("Ready to export 26 approved line(s).");

  // Filters: Rejected shows only ta-9.
  await page.getByRole("button", { name: "Rejected", exact: true }).click();
  await expect(page.locator("#lines-body tr")).toHaveCount(1);
  await page.getByRole("button", { name: "All", exact: true }).click();

  // Export JSON and DOCX; check the contents.
  const [jsonDl] = await Promise.all([page.waitForEvent("download"),
    page.getByRole("button", { name: "JSON" }).click()]);
  const data = JSON.parse(fs.readFileSync(await jsonDl.path(), "utf-8"));
  expect(data.lines).toHaveLength(26);
  expect(data.lines.map((l) => l.id)).not.toContain("ta-9");
  const ta2 = data.lines.find((l) => l.id === "ta-2");
  expect(ta2.edited).toBe(true);
  expect(ta2.target).toContain("செய்யப்பட்டது");
  expect(ta2.back_translation).toBe("Made from whole millets, no added sugar.");
  expect(ta2.back_translation_stale).toBe(false);
  expect(data.review_log.some((e) => e.reviewer === "e2e-reviewer" && e.action === "reject")).toBe(true);

  const [docxDl] = await Promise.all([page.waitForEvent("download"),
    page.getByRole("button", { name: "Word (.docx)" }).click()]);
  expect(docxDl.suggestedFilename()).toBe("zentarra-millet-mix-approved.docx");
  const bytes = fs.readFileSync(await docxDl.path());
  expect(bytes.subarray(0, 2).toString()).toBe("PK");
  expect(leaks).toEqual([]);
});
