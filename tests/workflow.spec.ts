import { expect, test, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { DEMO_CASES, simulatedFriday } from "../src/lib/cases";
import { defaultRules, emptyRequirements, type Order, type Requirements, type WorkspaceData } from "../src/lib/domain";

const labComment = {
  completed: "完成 2 分钟抖音竖屏宣传片，已添加字幕与背景音乐。",
  pending: "请客户核对片尾品牌名称。",
  feedback: "客户说节奏合适。",
  deliverables: "交付 1 条竖屏 MP4。",
  differences: "",
  next: "等待片尾品牌名称确认。",
};

const demoRequirements: Requirements = {
  ...emptyRequirements,
  customerName: "林晓",
  serviceType: "视频剪辑",
  scope: "约 2 分钟宣传视频，发抖音竖屏，不做封面",
  deliverables: ["竖屏宣传片", "字幕和配乐"],
  requestedTime: "这周",
  plannedDate: simulatedFriday(),
  revisions: 1,
  options: { subtitles: true, music: true, rush: true },
};

async function workspace(context: APIRequestContext, area = "demo") {
  const result = await context.get(`/api/workspace?area=${area}`);
  expect(result.ok(), await result.text()).toBeTruthy();
  return await result.json() as WorkspaceData;
}

async function action(context: APIRequestContext, actionName: string, data: object, options: {
  area?: string; id?: string; requestId?: string; status?: number;
} = {}) {
  const response = await context.post("/api/workspace", { data: {
    area: options.area ?? "demo", action: actionName, data, id: options.id, requestId: options.requestId ?? randomUUID(),
  } });
  expect(response.status(), await response.text()).toBe(options.status ?? 200);
  return response.json();
}

async function ai(context: APIRequestContext, task: string, input: object, expectedStatus = 200) {
  const response = await context.post("/api/ai", { data: { area: "demo", task, ...input } });
  expect(response.status(), await response.text()).toBe(expectedStatus);
  return response.json();
}

test("剪辑订单报价快照、状态、任务、交付、验收、回访、刷新和会话隔离", async ({ playwright, baseURL }) => {
  const owner = await playwright.request.newContext({ baseURL });
  const stranger = await playwright.request.newContext({ baseURL });
  try {
    await workspace(owner);
    await workspace(stranger);
    const sourceText = DEMO_CASES.editing.text;
    const replay = await ai(owner, "analyzeInquiry", { mode: "video_editing", caseKey: "editing", source: "replay", text: sourceText });
    expect(replay.source).toBe("replay");
    expect(replay.result.budget).toBeNull();
    expect(replay.result.evidence.every(({ quote }: { quote: string }) => sourceText.includes(quote))).toBeTruthy();
    await ai(owner, "analyzeInquiry", { mode: "video_editing", caseKey: "editing", source: "replay", text: sourceText + "今天" }, 400);
    const payload = { sourceText, mode: "video_editing", caseKey: "editing", requirements: { ...demoRequirements, revisions: null }, aiRunId: replay.runId };
    const requestId = randomUUID();
    const created = await action(owner, "createOrder", payload, { requestId });
    const repeated = await action(owner, "createOrder", payload, { requestId });
    const id: string = created.order.id;
    expect(repeated.order.id).toBe(id);
    expect(created.order.status).toBe("needs_information");
    expect((await workspace(owner)).orders).toHaveLength(1);
    expect((await workspace(stranger)).orders).toHaveLength(0);
    expect((await stranger.get(`/api/workspace?area=demo&id=${id}`)).status()).toBe(404);
    await ai(stranger, "askAssistant", { question: "给客户先确认什么", context: { type: "order", orderId: id } }, 404);
    await action(owner, "complete", { confirmed: true }, { id, status: 409 });
    await action(stranger, "cancel", { note: "其他会话", confirmed: true }, { id, status: 404 });
    await action(owner, "saveQuote", { confirmed: true }, { id, status: 409 });
    let order: Order = (await action(owner, "editRequirements", { requirements: demoRequirements, mode: "video_editing" }, { id })).order;
    expect(order.status).toBe("pending_quote");
    order = (await action(owner, "saveQuote", { confirmed: true }, { id })).order;
    expect(order.quotes[0].totalCents).toBe(90000);
    expect(order.quotes[0].lines.map((line) => line.totalCents)).toEqual([60000, 10000, 8000, 12000]);
    await action(owner, "saveRules", { ...defaultRules, base: 70000 });
    expect((await workspace(owner)).orders[0].quotes[0].totalCents).toBe(90000);
    expect((await workspace(owner)).orders[0].quotes[0].rules.base).toBe(60000);
    const confirmId = randomUUID();
    await action(owner, "confirmCustomer", { confirmed: true, note: "林晓系统外接受当前报价" }, { id, requestId: confirmId });
    await action(owner, "confirmCustomer", { confirmed: true, note: "林晓系统外接受当前报价" }, { id, requestId: confirmId });
    await ai(owner, "draftDelivery", { orderId: id, source: "template" }, 400);
    const taskDraft = await ai(owner, "draftTasks", { orderId: id, source: "template" });
    const taskInput = { items: taskDraft.result.items, source: "template", runId: taskDraft.runId, confirmed: true };
    order = (await action(owner, "saveTasks", taskInput, { id })).order;
    const count = order.tasks.length;
    expect(count).toBeGreaterThan(1);
    order = (await action(owner, "saveTasks", taskInput, { id })).order;
    expect(order.tasks).toHaveLength(count);
    const task = order.tasks[0];
    await action(owner, "editTask", { taskId: task.id, title: task.title, description: "素材已核对", status: "done", priority: "high" }, { id });
    await action(owner, "startWork", { confirmed: true }, { id });
    await action(owner, "addLog", labComment, { id });
    const delivery = await ai(owner, "draftDelivery", { orderId: id, source: "template" });
    expect(delivery.result.deliverySummary).toContain(labComment.deliverables);
    await action(owner, "saveDelivery", { text: delivery.result.deliverySummary, source: "template", runId: delivery.runId, confirmed: true }, { id });
    await action(owner, "saveFollowup", { text: delivery.result.followupDraft, source: "template", runId: delivery.runId }, { id });
    await action(owner, "accept", { note: "系统外验收通过，片尾已确认", confirmed: true }, { id });
    await action(owner, "complete", { confirmed: true }, { id });
    const retained = (await workspace(owner)).orders[0];
    expect(retained.status).toBe("completed");
    expect(retained.logs[0].pending).toBe(labComment.pending);
    expect(retained.tasks[0].status).toBe("done");
    expect(retained.delivery?.logIds).toEqual([retained.logs[0].id]);
    expect(retained.followup?.source).toBe("template");
    expect(retained.events.filter((event) => event.action.includes("同意报价"))).toHaveLength(1);
    await action(stranger, "resetDemo", { confirmed: true });
    expect((await workspace(owner)).orders).toHaveLength(1);
    await action(owner, "resetDemo", { confirmed: true });
    expect((await workspace(owner)).orders).toHaveLength(0);
    expect((await workspace(owner)).customers).toHaveLength(0);
  } finally {
    await owner.dispose();
    await stranger.dispose();
  }
});

test("两个正式账户鉴权、跨账户订单和客户关系隔离", async ({ playwright, baseURL }) => {
  const first = await playwright.request.newContext({ baseURL });
  const second = await playwright.request.newContext({ baseURL });
  try {
    expect((await first.get("/api/workspace?area=app")).status()).toBe(401);
    const protectedPage = await first.get("/app?view=customers", { maxRedirects: 0 });
    expect(protectedPage.status()).toBe(307);
    expect(protectedPage.headers().location).toContain("returnTo=%2Fapp%3Fview%3Dcustomers");
    for (const [index, client] of [first, second].entries()) {
      const result = await client.post("/api/auth", { data: {
        action: "register", name: `验收账户 ${index + 1}`, email: `qa-${randomUUID()}@example.com`, password: `Test-${randomUUID()}`,
      } });
      expect(result.ok(), await result.text()).toBeTruthy();
    }
    const { customer } = await action(first, "saveCustomer", { name: "独立测试客户", contact: "test@example.com" }, { area: "app" });
    await action(first, "saveCustomer", { id: customer.id, name: "已编辑客户" }, { area: "app" });
    expect((await workspace(first, "app")).customers[0].name).toBe("已编辑客户");
    expect((await workspace(second, "app")).customers).toHaveLength(0);
    const body = { sourceText: DEMO_CASES.editing.text, mode: "video_editing", requirements: demoRequirements, customerId: customer.id };
    const { order } = await action(first, "createOrder", body, { area: "app" });
    await action(second, "createOrder", body, { area: "app", status: 404 });
    await action(second, "saveCustomer", { id: customer.id, name: "他人编辑" }, { area: "app", status: 404 });
    expect((await second.get(`/api/workspace?area=app&id=${order.id}`)).status()).toBe(404);
    expect((await first.get(`/api/workspace?area=app&id=${order.id}`)).status()).toBe(200);
    const logout = await first.post("/api/auth", { data: { action: "logout" } });
    expect(logout.ok()).toBeTruthy();
    expect((await first.get("/api/workspace?area=app")).status()).toBe(401);
  } finally {
    await first.dispose();
    await second.dispose();
  }
});

test("四个实时模型入口、摄影与家教、陌生行业追问", async ({ playwright, baseURL }, testInfo) => {
  test.skip(process.env.SOLOFLOW_VERIFY_LIVE !== "1", "设置 SOLOFLOW_VERIFY_LIVE=1 后验证外部或本地真实模型");
  test.setTimeout(165_000);
  const context = await playwright.request.newContext({ baseURL });
  try {
    await workspace(context);
    const requests: Array<{ task: string; ms: number }> = [];
    const live = async (kind: string, input: object) => {
      const start = Date.now();
      const result = await ai(context, kind, { ...input, source: "live" });
      expect(result.source).toBe("live");
      expect(result.runId).toMatch(/^[0-9a-f-]{36}$/);
      requests.push({ task: kind, ms: Date.now() - start });
      return result;
    };
    await ai(context, "analyzeInquiry", { text: " ", mode: "auto" }, 400);
    await ai(context, "analyzeInquiry", { text: "字".repeat(6001), mode: "auto" }, 400);
    const analysis = await live("analyzeInquiry", { text: DEMO_CASES.editing.text, mode: "auto" });
    expect(analysis.result.suggested_mode).toBe("video_editing");
    expect(analysis.result.budget).toBeNull();
    expect(analysis.result.evidence.length).toBeGreaterThan(0);
    const { order } = await action(context, "createOrder", {
      sourceText: DEMO_CASES.editing.text, mode: "video_editing", requirements: demoRequirements, caseKey: "editing", aiRunId: analysis.runId,
    });
    const id = order.id;
    await action(context, "saveQuote", { confirmed: true }, { id });
    await action(context, "confirmCustomer", { confirmed: true }, { id });
    const tasks = await live("draftTasks", { orderId: id });
    expect(tasks.result.items.length).toBeGreaterThan(0);
    await action(context, "saveTasks", { items: tasks.result.items, source: "live", runId: tasks.runId, confirmed: true }, { id });
    await action(context, "startWork", { confirmed: true }, { id });
    await action(context, "addLog", labComment, { id });
    const delivery = await live("draftDelivery", { orderId: id });
    expect(delivery.result.deliverySummary).toMatch(/片尾|品牌/);
    expect(delivery.result.deliverySummary).toMatch(/竖屏|MP4/);
    expect(delivery.result.followupDraft.length).toBeGreaterThan(10);
    const photo = await live("analyzeInquiry", { text: DEMO_CASES.photo.text, mode: "general" });
    expect(photo.result.suggested_mode).toBe("general");
    expect(JSON.stringify(photo.result)).toMatch(/20/);
    expect(JSON.stringify(photo.result)).toMatch(/场地/);
    const { order: photoDraft } = await action(context, "createOrder", {
      sourceText: DEMO_CASES.photo.text, mode: "general", caseKey: "photo", aiRunId: photo.runId, requirements: {
        ...emptyRequirements, customerName: "虚构摄影客户", serviceType: "活动摄影", scope: "拍 2 小时公司活动", deliverables: ["20 张精修"], requestedTime: "周六",
      },
    });
    expect((await workspace(context)).orders.find((item) => item.id === photoDraft.id)?.status).toBe("needs_information");
    await action(context, "editRequirements", {
      mode: "general", requirements: { ...photoDraft.requirements, plannedDate: simulatedFriday() },
    }, { id: photoDraft.id });
    const noQuote = await action(context, "saveQuote", { confirmed: true }, { id: photoDraft.id, status: 409 });
    expect(noQuote.error).toContain("尚未配置");
    const ask = await live("askAssistant", {
      question: "给客户先确认什么？", context: { type: "inquiry", text: DEMO_CASES.photo.text },
    });
    expect(ask.result.answer).toMatch(/场地|时段|交付/);
    const tutor = await live("analyzeInquiry", { text: DEMO_CASES.tutor.text, mode: "general" });
    const tutorText = JSON.stringify(tutor.result);
    expect(tutorText).toMatch(/数学/);
    expect(tutorText).toMatch(/90/);
    expect(tutorText).toMatch(/试/);
    const petText = "宠物寄养 3 晚，猫需要单独空间，时间还没确定。";
    const pet = await live("analyzeInquiry", { text: petText, mode: "auto" });
    expect(pet.result.suggested_mode).toBe("general");
    expect(pet.result.clarifying_questions.length).toBeGreaterThan(0);
    const question = "寄养期间，接单前还要确认哪些照护信息？";
    const first = await live("askAssistant", { question, context: { type: "inquiry", text: petText } });
    const second = await live("askAssistant", {
      question: "如果客户说猫只吃自带的粮，怎么把这项要求写进订单？",
      history: [{ question, answer: first.result.answer }], context: { type: "inquiry", text: petText },
    });
    expect(second.result.answer).toMatch(/粮|喂|食/);
    await testInfo.attach("实际模型请求耗时", { body: JSON.stringify(requests, null, 2), contentType: "application/json" });
    console.log("实际模型请求", requests);
  } finally {
    await context.dispose();
  }
});
