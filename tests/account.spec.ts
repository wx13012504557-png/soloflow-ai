import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("正式区返回目标页并在浏览器新建、编辑和刷新客户", async ({ page }) => {
  await page.goto("/app?view=customers");
  await expect(page).toHaveURL(/\/login\?/);
  await page.getByRole("button", { name: "第一次来？创建账号" }).click();
  await page.getByLabel("你的称呼").fill("评审验收用户");
  await page.getByLabel("邮箱").fill(`browser-${randomUUID()}@example.com`);
  await page.getByLabel("密码").fill(`test-${randomUUID()}`);
  await page.getByRole("button", { name: "创建并进入" }).click();
  await expect(page).toHaveURL(/\/app\?view=customers$/);
  await page.getByRole("button", { name: "新增客户" }).click();
  await page.getByLabel("客户名称").fill("浏览器验收客户");
  await page.getByLabel("备注（选填）").fill("首笔订单沟通记录");
  await page.getByRole("button", { name: "保存客户" }).click();
  await expect(page.getByRole("button", { name: /浏览器验收客户/ })).toBeVisible();
  await page.getByLabel("客户名称").fill("浏览器验收客户二");
  await page.getByRole("button", { name: "保存客户" }).click();
  await expect(page.getByRole("button", { name: /浏览器验收客户二/ })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: /浏览器验收客户二/ }).click();
  await expect(page.getByLabel("备注（选填）")).toHaveValue("首笔订单沟通记录");
  await page.getByRole("button", { name: "退出登录" }).click();
  await expect(page).toHaveURL(/\/login$/);
});
