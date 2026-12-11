import { mkdir } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("公开问答面板支持摄影案例、授权引用和多轮追问", async ({ browser, baseURL }, testInfo) => {
  test.skip(process.env.SOLOFLOW_VERIFY_LIVE !== "1", "设置 SOLOFLOW_VERIFY_LIVE=1 后运行实时问答");
  const record = process.env.SOLOFLOW_CAPTURE_VIDEO === "1";
  await mkdir("artifacts", { recursive: true });
  const context = await browser.newContext({
    baseURL, viewport: { width: 1440, height: 1000 },
    ...(record ? { recordVideo: { dir: testInfo.outputPath("video"), size: { width: 1280, height: 888 } } } : {}),
  });
  const page = await context.newPage();
  const video = page.video();
  try {
    await page.goto("/demo");
    await page.getByRole("button", { name: /活动摄影.*通用整理/ }).click();
    await expect(page.getByLabel("客户说了什么？")).toHaveValue(/20 张精修/);
    await page.getByRole("button", { name: "分析咨询", exact: true }).click();
    await expect(page.locator(".sf-intake-head .sf-mini-status")).toHaveText("实时 AI");
    const sourceEvidence = page.locator(".sf-evidence-list button").first();
    await sourceEvidence.click();
    await expect(page.locator(".sf-source-trace mark")).toBeVisible();
    const launch = page.getByRole("button", { name: "问 AI", exact: true });
    await launch.click();
    const drawer = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "问 AI" }) });
    const contextCheck = drawer.getByRole("checkbox", { name: "参考当前咨询" });
    const questionBox = drawer.locator("textarea");
    await expect(contextCheck).not.toBeChecked();
    await contextCheck.check();
    await questionBox.fill("给客户先确认什么？");
    await drawer.getByRole("button", { name: "发送问题" }).click();
    const replies = drawer.locator(".sf-ask-answer");
    await expect(replies.first()).toContainText("实时 AI");
    await expect(replies.first()).toContainText(/场地|时段|交付/);
    if (record) await page.waitForTimeout(950);
    await questionBox.fill("场地还没敲定，签约前怎么约定改地点的情况？");
    await drawer.getByRole("button", { name: "发送问题" }).click();
    await expect(replies).toHaveCount(2);
    await expect(replies.last()).toContainText(/场地|变更|改/);
    await page.screenshot({ path: "artifacts/ask-desktop.png", animations: "disabled" });
    if (record) await page.waitForTimeout(1300);
    await page.keyboard.press("Escape");
    await expect(launch).toBeFocused();
  } finally {
    await context.close();
    if (video && record) await video.saveAs("artifacts/soloflow-live-ask.webm");
  }
});
