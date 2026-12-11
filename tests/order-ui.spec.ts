import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function confirm(page: Page, label: string) {
  await button(page, label).click();
  const dialog = page.getByRole("dialog", { name: label });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "确认", exact: true }).click();
  await expect(dialog).not.toBeVisible();
}

test("实机从首页完成剪辑订单并保存桌面证据和备用录屏", async ({ browser, baseURL }, testInfo) => {
  const live = process.env.SOLOFLOW_VERIFY_LIVE === "1";
  const record = process.env.SOLOFLOW_CAPTURE_VIDEO === "1";
  await mkdir("artifacts", { recursive: true });
  const context = await browser.newContext({
    baseURL, viewport: { width: 1440, height: 1000 },
    ...(record ? { recordVideo: { dir: testInfo.outputPath("video"), size: { width: 1280, height: 888 } } } : {}),
  });
  const page = await context.newPage();
  page.setDefaultTimeout(14_000);
  page.setDefaultNavigationTimeout(30_000);
  const video = page.video();
  const showMoment = async () => { if (record) await page.waitForTimeout(650); };
  const expectStatus = (label: string) => expect(page.locator(".sf-order-hero .status")).toHaveText(label);
  const unexpected: string[] = [];
  page.on("pageerror", (error) => unexpected.push(error.message));
  try {
    await page.goto("/");
    await showMoment();
    await page.getByRole("link", { name: "体验示例订单", exact: true }).first().click();
    await button(page, live ? "分析咨询" : "示例回放").click();
    await expect(page.locator(".sf-intake-head .sf-mini-status")).toHaveText(live ? "实时 AI" : "示例回放");
    await page.locator(".sf-evidence-list button").first().click();
    await expect(page.locator(".sf-source-trace mark")).toBeVisible();
    await showMoment();
    await button(page, "填入模拟客户补充").click();
    await button(page, "确认需求并建单").click();
    await expect(page).toHaveURL(/\/demo\?view=orders&id=/);
    const orderUrl = page.url();
    await expectStatus("待报价");
    await expect(page.getByText("¥900.00", { exact: true }).first()).toBeVisible();
    await showMoment();
    await page.screenshot({ path: "artifacts/order-desktop.png", fullPage: true, animations: "disabled" });
    await confirm(page, "保存报价");
    await expectStatus("待客户确认");
    await confirm(page, "记录客户确认");
    await expectStatus("已确认 · 待安排");
    await button(page, live ? "生成任务草案" : "使用任务模板").click();
    await expect(button(page, "确认并保存任务")).toBeEnabled();
    await showMoment();
    await button(page, "确认并保存任务").click();
    await expect(button(page, "开始服务")).toBeEnabled();
    const taskEditor = page.locator("#sf-order-2 details").first();
    await taskEditor.locator("summary").click();
    await taskEditor.locator("select[name=status]").selectOption("done");
    await button(page, "保存任务").first().click();
    await expect(page.locator("#sf-order-2 summary").first()).toContainText("已完成");
    await confirm(page, "开始服务");
    await expectStatus("服务进行中");
    await page.locator("#sf-order-2 summary").filter({ hasText: "新增服务记录" }).click();
    await page.getByLabel("已完成内容").fill("完成约 2 分钟抖音竖屏剪辑，加入字幕和背景音乐。");
    await page.getByLabel("待确认事项").fill("请客户核对片尾品牌名称。");
    await page.getByLabel("交付物说明").fill("约 2 分钟竖屏 MP4 一条。");
    await page.getByLabel("客户反馈").fill("客户反馈节奏合适。");
    await button(page, "保存服务记录").click();
    await expect(page.getByText("待确认 · 请客户核对片尾品牌名称。")).toBeVisible();
    const mobile = await context.newPage();
    await mobile.setViewportSize({ width: 390, height: 844 });
    await mobile.goto(orderUrl);
    await mobile.locator("#sf-order-2 summary").filter({ hasText: "新增服务记录" }).click();
    await mobile.getByLabel("已完成内容").fill("已在手机端复核字幕与片尾画面。");
    await button(mobile, "保存服务记录").click();
    await expect(mobile.getByText("已在手机端复核字幕与片尾画面。", { exact: true })).toBeVisible();
    await mobile.screenshot({ path: "artifacts/order-mobile-log.png", fullPage: true, animations: "disabled" });
    await mobile.close();
    await page.reload();
    await expect(page.getByText("已在手机端复核字幕与片尾画面。", { exact: true })).toBeVisible();
    await button(page, live ? "生成交付草案" : "使用交付模板").click();
    await expect(page.getByLabel("交付摘要", { exact: true })).toHaveValue(/竖屏|MP4/);
    await expect(page.getByLabel("回访草案", { exact: true })).not.toHaveValue("");
    await showMoment();
    await confirm(page, "保存交付摘要");
    await expectStatus("待验收");
    await button(page, "保存回访草案").click();
    await confirm(page, "记录验收");
    await expect(page.getByText(/系统外验收 · 林晓/)).toBeVisible();
    await confirm(page, "确认结项");
    await expectStatus("已完成");
    await showMoment();
    await page.getByRole("link", { name: "经营总览" }).click();
    await expect(page.getByRole("heading", { name: "每一单，都有下一步" })).toBeVisible();
    await expect(page.getByText("已完成", { exact: true })).toBeVisible();
    await page.goto(orderUrl);
    await expectStatus("已完成");
    await expect(page.getByText("报价合计 ¥900.00")).toBeVisible();
    await expect(page.getByLabel("回访草案", { exact: true })).not.toHaveValue("");
    await page.screenshot({ path: "artifacts/order-final-desktop.png", fullPage: true, animations: "disabled" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: "artifacts/order-mobile.png", fullPage: true, animations: "disabled" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.setViewportSize({ width: 320, height: 768 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.getByRole("link", { name: "已完成示例", exact: true }).click();
    await expect(page.locator(".sf-order-hero .eyebrow")).toContainText("已完成示例");
    expect(unexpected).toEqual([]);
  } finally {
    await context.close();
    if (video && record) await video.saveAs("artifacts/soloflow-walkthrough.webm");
  }
});

test("浏览器模型错误保留接单原文和已编辑草稿", async ({ page }) => {
  await page.goto("/demo");
  const consultation = page.getByLabel("客户说了什么？");
  const text = await consultation.inputValue();
  await button(page, "示例回放").click();
  await button(page, "填入模拟客户补充").click();
  await expect(button(page, "确认需求并建单")).toBeEnabled();
  for (const [status, code, error] of [
    [502, "MODEL_INVALID_OUTPUT", "模型结果未通过校验。"],
    [504, "MODEL_TIMEOUT", "实时模型响应超时。"],
  ] as const) {
    await page.route("**/api/ai", (route) => route.fulfill({ status, json: { error, code } }), { times: 1 });
    await button(page, "重新分析").click();
    await expect(page.getByText(error, { exact: false })).toBeVisible();
    await expect(consultation).toHaveValue(text);
    await expect(button(page, "确认需求并建单")).toBeEnabled();
  }
});
