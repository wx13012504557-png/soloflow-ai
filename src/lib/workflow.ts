import { randomUUID } from "node:crypto";
import { z } from "zod";
import { DEMO_CASES, simulatedFriday } from "./cases";
import {
  activeQuote, calculateQuote, defaultRules, displayDate, emptyRequirements, missingCore, requirementsSchema, statusNames,
  type AiSource, type Mode, type Order, type Status, type Task,
} from "./domain";
import {
  AppError, analysisFor, attachRun, bumpSession, citedLogs, customerOf, customersOf, db, inTransaction, orderOf, ordersOf,
  resetDemo, rulesOf, saveCustomer, saveOrder, saveRules, type Actor,
} from "./store";

export const modes = z.enum(["general", "video_editing"]);
const caseKeys = z.enum(["editing", "photo", "tutor", "general"]);
const sources = z.enum(["live", "manual", "replay", "template"]);
const required = z.string().trim().min(1, "请填写必填内容").max(3000);
const text = z.string().trim().max(6000).default("");
const date = z.union([z.iso.date(), z.literal("")]).default("");
const confirmation = z.literal(true, { error: "请先确认这项操作。" });
const accountFields = z.object({ name: required.max(120), contact: text, notes: text, id: z.uuid().optional() });
const editFields = z.object({
  requirements: requirementsSchema, mode: modes, modeReviewed: z.boolean().optional(), customerId: z.uuid().optional(),
});
const createFields = editFields.extend({
  sourceText: z.string().max(6000).refine((value) => !!value.trim(), "请保留客户咨询原文。"),
  caseKey: caseKeys.default("general"), aiRunId: z.uuid().nullish(),
});
export const draftTaskSchema = z.object({
  id: z.string().trim().min(1).max(100), title: required.max(160), description: text,
  dependsOn: z.array(z.string().max(100)).max(20).default([]),
});
export const newLogSchema = z.object({
  completed: text, pending: text, feedback: text, deliverables: text, differences: text, next: text,
}).refine((data) => Object.values(data).some(Boolean), "请至少填写一项服务记录。");

function checkState(order: Order, statuses: Status[]) {
  if (!statuses.includes(order.status)) throw new AppError(`当前订单处于「${statusNames[order.status]}」，请先完成对应步骤。`, 409, "transition");
}

function record(actor: Actor, order: Order, action: string, next: Status, note = "") {
  const at = new Date().toISOString();
  order.events.push({ id: randomUUID(), at, by: actor.name, action, previous: order.status, next, note });
  order.status = next;
  order.updatedAt = at;
}

function linkCustomer(actor: Actor, name: string, explicitId?: string) {
  if (explicitId) return customerOf(actor, explicitId).id;
  if (!name) return null;
  const match = customersOf(actor).find((entry) => entry.name === name);
  if (match) return match.id;
  const id = randomUUID();
  saveCustomer(actor, { id, name, contact: "", notes: "", updatedAt: new Date().toISOString() });
  return id;
}

function mismatch(analysis: unknown, mode: Mode) {
  return mode === "video_editing" && !!analysis && typeof analysis === "object" &&
    "suggested_mode" in analysis && analysis.suggested_mode === "general";
}
function confirmRequirements(actor: Actor, order: Order) {
  const missing = missingCore(order.mode, order.requirements);
  if (!order.modeReviewed) missing.push("服务模式复核");
  if (missing.length) {
    order.confirmed = null;
  } else if (!order.confirmed || JSON.stringify(order.confirmed.requirements) !== JSON.stringify(order.requirements)) {
    order.confirmed = {
      requirements: structuredClone(order.requirements), by: actor.name, at: new Date().toISOString(), runId: order.aiRunId,
    };
    (order.requirementHistory ??= []).push(order.confirmed);
  }
  return missing;
}
function createOrder(actor: Actor, input: unknown) {
  const data = createFields.parse(input);
  const sourceText = data.sourceText;
  if (data.mode === "general" && (!data.requirements.customerName || !data.requirements.serviceType)) {
    throw new AppError("保存通用草稿需要填写客户和服务名称。");
  }
  const analysis = data.aiRunId ? analysisFor(actor, data.aiRunId, sourceText) : null;
  for (const field of data.requirements.industryFields) {
    if (field.evidence && !sourceText.includes(field.evidence)) delete field.evidence;
  }
  const now = new Date().toISOString();
  const id = randomUUID();
  const order: Order = {
    id, number: `SF-${displayDate(now).replaceAll("-", "").slice(2)}-${id.slice(0, 6).toUpperCase()}`,
    customerId: linkCustomer(actor, data.requirements.customerName, data.customerId),
    mode: data.mode, modeReviewed: !mismatch(analysis?.result, data.mode) || data.modeReviewed === true,
    caseKey: actor.area === "demo" ? data.caseKey : "general",
    status: "new_inquiry", sourceText, aiRunId: data.aiRunId ?? null,
    analysis: analysis?.result ?? null, analysisSource: analysis?.source ?? "manual",
    requirements: data.requirements, confirmed: null, quotes: [], tasks: [], logs: [], delivery: null,
    followup: null, acceptance: "", events: [], createdAt: now, updatedAt: now,
  };
  const missing = confirmRequirements(actor, order);
  record(actor, order, "创建订单", missing.length ? "needs_information" : "pending_quote", missing.join("、"));
  saveOrder(actor, order);
  if (order.aiRunId) attachRun(actor, order.aiRunId, order.id);
  return order;
}

function ensureDraftSource(actor: Actor, order: Order, kind: "draftTasks" | "draftDelivery", source: AiSource, runId?: string) {
  if (source === "manual") return;
  const run = runId && db().prepare("SELECT id FROM ai_runs WHERE owner=? AND id=? AND orderId=? AND task=? AND source=? AND validation='valid'")
    .get(actor.id, runId, order.id, kind, source);
  if (!run) throw new AppError("草案来源与本单不匹配，请重新生成或标为手工录入。", 409, "provenance");
}

function updateOrder(actor: Actor, order: Order, action: string, input: unknown) {
  const update = (label: string, status = order.status, note = "") => record(actor, order, label, status, note);
  const confirm = z.object({ confirmed: confirmation, note: text });
  switch (action) {
    case "editRequirements": {
      checkState(order, ["new_inquiry", "needs_information", "pending_quote", "pending_customer_confirmation"]);
      const data = editFields.parse(input);
      if (data.mode === "general" && (!data.requirements.customerName || !data.requirements.serviceType)) {
        throw new AppError("请填写客户和服务名称。");
      }
      for (const field of data.requirements.industryFields) if (field.evidence && !order.sourceText.includes(field.evidence)) delete field.evidence;
      const modeChanged = data.mode !== order.mode;
      const changed = modeChanged || JSON.stringify(data.requirements) !== JSON.stringify(order.requirements);
      if (changed) {
        const invalidatedAt = new Date().toISOString();
        for (const quote of order.quotes) quote.invalidatedAt ??= invalidatedAt;
      }
      order.mode = data.mode;
      order.modeReviewed = !mismatch(order.analysis, data.mode) || order.modeReviewed && !modeChanged || data.modeReviewed === true;
      order.requirements = data.requirements;
      order.customerId = linkCustomer(actor, data.requirements.customerName, data.customerId);
      if (modeChanged) {
        order.confirmed = null;
        update("切换服务模式", "needs_information", "当前报价失效，请重新确认需求");
        break;
      }
      const missing = confirmRequirements(actor, order);
      const next = !order.confirmed ? "needs_information" : activeQuote(order) ? "pending_customer_confirmation" : "pending_quote";
      update("保存需求", next, missing.join("、"));
      break;
    }
    case "saveQuote": {
      checkState(order, ["pending_quote", "pending_customer_confirmation"]);
      if (order.mode !== "video_editing") throw new AppError("尚未配置此类服务的价格规则。", 409, "pricing");
      if (!order.confirmed || !order.modeReviewed) throw new AppError("请先确认需求和适用的服务模式。", 409, "transition");
      const data = z.object({
        confirmed: confirmation, adjustmentCents: z.number().int().min(-10_000_000).max(10_000_000).default(0), reason: text,
        expectedLines: z.array(z.object({ label: z.string().max(100), unitCents: z.number().int(), quantity: z.number().int(), totalCents: z.number().int() })).max(16).optional(),
        confirmedAt: z.string().max(50).optional(),
      }).parse(input);
      if (data.adjustmentCents && !data.reason) throw new AppError("请记录手动调整原因。");
      const rules = rulesOf(actor);
      let lines;
      try {
        lines = calculateQuote(order.confirmed.requirements, rules, data.adjustmentCents);
      } catch (error) {
        throw new AppError((error as Error).message, 409, "pricing");
      }
      if (data.confirmedAt && order.confirmed.at !== data.confirmedAt || data.expectedLines && JSON.stringify(lines) !== JSON.stringify(data.expectedLines)) {
        throw new AppError("报价规则或需求已更新，请刷新并核对新明细后确认。", 409, "quote_changed");
      }
      const version = order.quotes.length + 1;
      order.quotes.push({
        version, lines, totalCents: lines.reduce((sum, line) => sum + line.totalCents, 0), currency: "CNY",
        rules, reason: data.reason, at: new Date().toISOString(), by: actor.name,
      });
      update("保存报价", "pending_customer_confirmation", `报价版本 ${version}`);
      break;
    }
    case "confirmCustomer": {
      checkState(order, ["pending_customer_confirmation"]);
      const { note, quoteVersion } = confirm.extend({ quoteVersion: z.number().int().positive().optional() }).parse(input);
      const quote = activeQuote(order);
      if (!quote) throw new AppError("请先保存有效报价。", 409, "transition");
      if (quoteVersion !== undefined && quoteVersion !== quote.version) throw new AppError("当前报价已有新版，请刷新并确认客户接受的版本。", 409, "quote_changed");
      update("客户同意报价 · 系统外确认", "confirmed", note || `接受报价版本 ${quote.version}`);
      break;
    }
    case "saveTasks": {
      checkState(order, ["confirmed", "in_progress", "pending_acceptance"]);
      const { items, source, runId } = z.object({
        items: z.array(draftTaskSchema).max(30), source: sources.default("manual"), runId: z.uuid().optional(), confirmed: confirmation,
      }).parse(input);
      ensureDraftSource(actor, order, "draftTasks", source, runId);
      if (!items.length) throw new AppError("请至少保留一项任务。");
      const itemIds = new Set(items.map((item) => item.id));
      if (itemIds.size !== items.length || items.some((item) => item.dependsOn.some((id) => !itemIds.has(id)))){
        throw new AppError("任务依赖必须引用同一份草案中的任务。");
      }
      const lookup = new Map(items.map((item) => [item.id, item]));
      const visited = new Set<string>();
      const active = new Set<string>();
      function visit(id: string) {
        if (active.has(id)) throw new AppError("草案中的任务依赖形成了循环。");
        if (visited.has(id)) return;
        active.add(id);
        lookup.get(id)?.dependsOn.forEach(visit);
        active.delete(id);
        visited.add(id);
      }
      for (const id of itemIds) visit(id);
      const byTitle = new Map(order.tasks.map((task) => [task.title, task.id]));
      const byId = new Map(order.tasks.map((task) => [task.id, task]));
      const mapped = new Map(items.map((item) => [item.id, byId.has(item.id) ? item.id : byTitle.get(item.title) || item.id]));
      let added = 0;
      for (const item of items) {
        const id = mapped.get(item.id)!;
        if (byId.has(id) || byTitle.has(item.title)) continue;
        const task: Task = { ...item, id, dependsOn: item.dependsOn.map((key) => mapped.get(key)!), status: "todo", priority: "normal", dueAt: "" };
        order.tasks.push(task);
        byId.set(id, task);
        byTitle.set(item.title, id);
        added++;
      }
      if (added) update("保存任务", order.status, `新增 ${added} 项 · ${source}`);
      break;
    }
    case "editTask": {
      checkState(order, ["confirmed", "in_progress", "pending_acceptance"]);
      const { taskId, ...changed } = z.object({
        taskId: required, title: required.max(160), description: text,
        status: z.enum(["todo", "in_progress", "blocked", "done", "optional"]),
        priority: z.enum(["normal", "high"]).default("normal"), dueAt: date,
      }).parse(input);
      const task = order.tasks.find((item) => item.id === taskId);
      if (!task) throw new AppError("没有找到本单的这项任务。", 404);
      if (order.tasks.some((item) => item.title === changed.title && item.id !== taskId)) throw new AppError("本单已有同名任务。");
      Object.assign(task, changed);
      update("更新任务", order.status, task.title);
      break;
    }
    case "deleteTask": {
      checkState(order, ["confirmed", "in_progress", "pending_acceptance"]);
      const { taskId } = z.object({ taskId: required, confirmed: confirmation }).parse(input);
      const task = order.tasks.find((item) => item.id === taskId);
      if (!task) throw new AppError("没有找到本单的这项任务。", 404);
      order.tasks = order.tasks.filter((item) => item.id !== taskId);
      for (const item of order.tasks) item.dependsOn = item.dependsOn.filter((id) => id !== taskId);
      update("删除任务", order.status, task.title);
      break;
    }
    case "startWork": {
      checkState(order, ["confirmed"]);
      confirm.parse(input);
      if (!order.tasks.length) throw new AppError("请先保存任务清单。", 409, "transition");
      update("开始服务", "in_progress");
      break;
    }
    case "addLog": {
      checkState(order, ["in_progress", "pending_acceptance"]);
      const data = newLogSchema.parse(input);
      order.logs.push({ ...data, id: randomUUID(), at: new Date().toISOString() });
      update("新增服务记录");
      break;
    }
    case "saveDelivery": {
      checkState(order, ["in_progress", "pending_acceptance"]);
      const data = z.object({ confirmed: confirmation, text: required.max(3000), source: sources, runId: z.uuid().optional() }).parse(input);
      if (!order.logs.length) throw new AppError("请先添加一条服务记录。", 409, "transition");
      ensureDraftSource(actor, order, "draftDelivery", data.source, data.runId);
      const logIds = data.source !== "manual" && data.runId ? citedLogs(actor, data.runId) : order.logs.map((item) => item.id);
      order.delivery = { text: data.text, at: new Date().toISOString(), source: data.source, logIds };
      order.acceptance = "";
      update("记录交付摘要", "pending_acceptance");
      break;
    }
    case "saveFollowup": {
      checkState(order, ["in_progress", "pending_acceptance", "completed"]);
      const data = z.object({ text: required.max(3000), source: sources, dueAt: date, runId: z.uuid().optional() }).parse(input);
      ensureDraftSource(actor, order, "draftDelivery", data.source, data.runId);
      order.followup = { text: data.text, at: new Date().toISOString(), source: data.source, dueAt: data.dueAt };
      update("保存回访草案");
      break;
    }
    case "accept": {
      checkState(order, ["pending_acceptance"]);
      const { note } = confirm.extend({ note: required }).parse(input);
      if (!order.delivery) throw new AppError("请先保存交付摘要。", 409, "transition");
      order.acceptance = note;
      update("客户验收 · 系统外确认", order.status, note);
      break;
    }
    case "complete": {
      checkState(order, ["pending_acceptance"]);
      confirm.parse(input);
      if (!order.acceptance || !order.followup || !order.delivery) throw new AppError("请记录验收结果并保存回访草案后结项。", 409, "transition");
      update("结项", "completed");
      break;
    }
    case "reopen": {
      checkState(order, ["pending_acceptance"]);
      const { note } = confirm.extend({ note: required }).parse(input);
      order.acceptance = "";
      update("退回修改", "in_progress", note);
      break;
    }
    case "cancel": {
      checkState(order, ["new_inquiry", "needs_information", "pending_quote", "pending_customer_confirmation", "confirmed", "in_progress", "pending_acceptance"]);
      const { note } = confirm.extend({ note: required }).parse(input);
      update("取消订单", "cancelled", note);
      break;
    }
    default: throw new AppError("这个操作不可用。", 400, "action");
  }
  saveOrder(actor, order);
  return order;
}

export function workspaceData(actor: Actor) {
  return { orders: ordersOf(actor), customers: customersOf(actor), name: actor.name, rules: rulesOf(actor) };
}

export function applyAction(actor: Actor, command: {
  action: string; id?: string; requestId: string; data?: unknown;
}) {
  return inTransaction(() => {
    const { action, id, requestId } = command;
    const previous = db().prepare("SELECT action,result FROM writes WHERE owner=? AND id=?").get(actor.id, requestId);
    if (previous) {
      if (previous.action !== action) throw new AppError("操作编号已被使用，请重新提交。", 409, "duplicate");
      return JSON.parse(String(previous.result)) as object;
    }
    const data = command.data ?? {};
    let result: object;
    if (action === "saveCustomer") {
      const fields = accountFields.parse(data);
      if (fields.id) customerOf(actor, fields.id);
      const customer = { name: fields.name, contact: fields.contact, notes: fields.notes, id: fields.id ?? randomUUID(), updatedAt: new Date().toISOString() };
      saveCustomer(actor, customer);
      result = { customer };
    } else if (action === "createOrder") {
      result = { order: createOrder(actor, data) };
    } else if (action === "resetDemo") {
      z.object({ confirmed: confirmation }).parse(data);
      if (actor.area !== "demo") throw new AppError("此操作仅用于示例会话。", 403);
      resetDemo(actor);
      bumpSession(actor);
      result = workspaceData(actor);
    } else if (action === "saveRules") {
      const cents = z.number().int().min(0).max(10_000_000);
      const rules = z.object({ base: cents, subtitles: cents, music: cents, rush: cents, revision: cents, includedRevisions: z.number().int().min(0).max(100) }).parse(data);
      saveRules(actor, rules);
      result = { rules };
    } else {
      if (!id) throw new AppError("请先选择订单。");
      result = { order: updateOrder(actor, orderOf(actor, id), action, data) };
    }
    db().prepare("INSERT INTO writes VALUES (?,?,?,?)").run(actor.id, requestId, action, JSON.stringify(result));
    return result;
  });
}

export function completedExample(): Order {
  const date = simulatedFriday();
  const at = `${date}T10:00:00+08:00`;
  const requirements = {
    ...emptyRequirements, customerName: "林晓", serviceType: "视频剪辑", scope: "约 2 分钟的产品宣传视频，发抖音竖屏",
    requestedTime: "这周", plannedDate: date, deliverables: ["约 2 分钟竖屏 MP4", "字幕与背景音乐"], revisions: 1,
    materials: "客户手机拍摄素材", constraints: ["不做封面"], options: { subtitles: true, music: true, rush: true },
  };
  const lines = calculateQuote(requirements, defaultRules);
  const logId = "demo-log";
  const events: Array<[Status, Status, string, string]> = [
    ["new_inquiry", "pending_quote", "创建订单", "采用模拟客户补充确认需求"],
    ["pending_quote", "pending_customer_confirmation", "保存报价", "报价版本 1"],
    ["pending_customer_confirmation", "confirmed", "客户同意报价 · 系统外确认", "林晓确认 ¥900.00"],
    ["confirmed", "in_progress", "开始服务", "任务已安排"],
    ["in_progress", "pending_acceptance", "记录交付摘要", "保存交付摘要与回访草案"],
    ["pending_acceptance", "completed", "结项", "验收通过 · 系统外确认"],
  ];
  return {
    id: "completed-example", number: "SF-DEMO-0900", customerId: null, mode: "video_editing", modeReviewed: true,
    caseKey: "editing", status: "completed", sourceText: DEMO_CASES.editing.text,
    aiRunId: null, analysis: { evidence: [{ field: "deliverables", quote: "大约 2 分钟的产品宣传视频" }, { field: "requested_time", quote: "这周能先出一个版本" }] },
    analysisSource: "replay", requirements,
    confirmed: { requirements, at, by: "示例经营者", runId: null },
    quotes: [{ version: 1, lines, totalCents: 90000, currency: "CNY", rules: defaultRules, reason: "", at, by: "示例经营者" }],
    tasks: ["整理客户原始素材", "剪辑竖屏初版", "制作字幕与配乐", "复核并交付成片"].map((title, index) => ({
      id: `sample-task-${index}`, title, description: "", dependsOn: [], status: "done", priority: "normal", dueAt: date,
    })),
    logs: [{
      id: logId, at, completed: "完成约 2 分钟竖屏剪辑、字幕及配乐，完成首版复核。",
      pending: "等待客户确认片尾品牌名称", feedback: "客户反馈节奏合适", deliverables: "产品宣传片竖屏 MP4",
      differences: "无范围变更", next: "客户确认片尾品牌名称后结项",
    }],
    delivery: { text: "已交付约 2 分钟竖屏 MP4，含字幕与配乐。交付时待核对片尾品牌名称。", at, source: "template", logIds: [logId] },
    followup: { text: "林晓你好，竖屏成片已交付。发布后如果有节奏或字幕方面的反馈，欢迎告诉我。", at, source: "template", dueAt: "" },
    acceptance: "林晓已确认品牌名称与成片，验收通过。",
    events: events.map(([previous, next, action, note], index) => ({ id: `sample-event-${index}`, at, by: "示例经营者", action, previous, next, note })),
    createdAt: at, updatedAt: at, sample: true,
  };
}
