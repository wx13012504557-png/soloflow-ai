import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";

test("公开首页的证据联动、免注册入口和三个响应式尺寸", async ({ browser }) => {
  const target = process.env.SOLOFLOW_TEST_URL ?? "http://127.0.0.1:3100";
  await mkdir("artifacts", { recursive: true });
  for (const [name, width, height] of [["desktop", 1440, 1000], ["mobile", 390, 844], ["narrow", 320, 760]] as const) {
    const context = await browser.newContext({ viewport: { width, height } });
    try {
      const page = await context.newPage();
      await page.goto(target, { waitUntil: "networkidle" });
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(/把一段客户咨询，.*变成可交付的订单/);
      await expect(page.getByRole("link", { name: "体验示例订单", exact: true }).first()).toBeVisible();
      const cta = await page.getByRole("link", { name: "体验示例订单", exact: true }).first().boundingBox();
      expect((cta?.y ?? height) + (cta?.height ?? 0)).toBeLessThan(height);
      await expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
      const item = page.getByRole("button", { name: /首版时间/ });
      await item.focus();
      await item.press("Enter");
      await expect(item).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("mark.is-active")).toContainText("这周");
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `artifacts/home-${name}.png`, fullPage: true, animations: "disabled" });
      if (name === "desktop") {
        await page.getByRole("link", { name: "体验示例订单", exact: true }).first().click();
        await expect(page.getByRole("heading", { name: "AI 接单台" })).toBeVisible();
        await expect(page.getByLabel("客户说了什么？")).toHaveValue(/产品宣传视频/);
      }
    } finally {
      await context.close();
    }
  }
});
