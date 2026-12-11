import { NextRequest } from "next/server";
import { z } from "zod";
import { replayAnalysis, replayKey, templateDelivery, templateTasks } from "@/lib/ai-examples";
import { callModel, modelConfigured, ModelError } from "@/lib/ai-model";
import { activeQuote, type AiTask, type Order } from "@/lib/domain";
import { handleError, readJson, requestNetwork, respondWithSession } from "@/lib/http";
import {
  aiRemaining, AppError, chargeAi, orderOf, resolveActor, saveAiRun, sessionVersion,
} from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const areaSchema = z.enum(["demo", "app"]);
const intakeText = z.string().min(1, "请先粘贴客户咨询。").max(6000, "咨询最多 6,000 字。").refine((value) => !!value.trim(), "请先粘贴客户咨询。");
const analysisSchema = z.object({
  text: intakeText,
  mode: z.enum(["auto", "video_editing", "general"]),
  source: z.enum(["live", "replay"]).default("live"),
  caseKey: z.enum(["editing", "photo", "tutor", "general"]).optional(),
});
const questionSchema = z.object({
  question: z.string().trim().min(1, "请输入问题。").max(2000, "单条问题最多 2,000 字。"),
  history: z.array(z.object({ question: z.string().max(2000), answer: z.string().max(4000) })).max(4).default([]),
  context: z.discriminatedUnion("type", [
    z.object({ type: z.literal("none") }),
    z.object({ type: z.literal("inquiry"), text: intakeText }),
    z.object({ type: z.literal("order"), orderId: z.uuid() }),
  ]).default({ type: "none" }),
});

function minimalOrder(order: Order, includeLogs = false) {
  const req = order.confirmed?.requirements ?? order.requirements;
  const quote = activeQuote(order);
  return {
    mode: order.mode, serviceType: req.serviceType, scope: req.scope, deliverables: req.deliverables,
    requestedTime: req.requestedTime, plannedDate: req.plannedDate, revisions: req.revisions, constraints: req.constraints,
    options: req.options, industryFields: req.industryFields.map(({ label, value }) => ({ label, value })),
    tasks: order.tasks.slice(0, 30).map(({ title, status, description }) => ({ title, status, description: description.slice(0, 500) })),
    quote: quote ? { currency: quote.currency, totalCents: quote.totalCents, lines: quote.lines } : null,
    ...(includeLogs ? { logs: order.logs.slice(-6).map(({ completed, pending, feedback, deliverables, differences, next }) => ({
      completed: completed.slice(0, 800), pending: pending.slice(0, 500), feedback: feedback.slice(0, 500),
      deliverables: deliverables.slice(0, 600), differences: differences.slice(0, 500), next: next.slice(0, 500),
    })) } : {}),
  };
}

export async function GET(request: NextRequest) {
  try {
    const area = areaSchema.parse(request.nextUrl.searchParams.get("area"));
    const { actor } = resolveActor(request, area, false);
    return respondWithSession(request, area, undefined, { configured: modelConfigured(), remaining: aiRemaining(actor) });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await readJson(request);
    const { area, task } = z.object({
      area: areaSchema,
      task: z.enum(["analyzeInquiry", "askAssistant", "draftTasks", "draftDelivery"]),
    }).parse(body);
    const { actor } = resolveActor(request, area, false);
    const version = sessionVersion(actor);
    const send = (result: unknown, source: "live" | "replay" | "template", runId: string) =>
      respondWithSession(request, area, undefined, { result, source, runId, remaining: aiRemaining(actor) });
    let orderId: string | undefined;
    let modelInput: Parameters<typeof callModel>[1];
    let mode: string | undefined;
    let sourceText: string | undefined;
    let logIds: string[] | undefined;

    if (task === "analyzeInquiry") {
      const input = analysisSchema.parse(body);
      mode = input.mode;
      sourceText = input.text;
      if (input.source === "replay") {
        const key = area === "demo" ? replayKey(input.caseKey, input.text) : undefined;
        if (!key) throw new AppError("示例回放只支持原样保留的预置咨询。你可以重新分析，或手工录入。");
        const result = replayAnalysis(key);
        const id = saveAiRun(actor, { task, source: "replay", validation: "valid", sourceText, result, mode }, version);
        return send(result, "replay", id);
      }
      modelInput = { text: input.text, mode: input.mode };
    } else if (task === "askAssistant") {
      const input = questionSchema.parse(body);
      if (input.context.type === "order") {
        const order = orderOf(actor, input.context.orderId);
        orderId = order.id;
        mode = order.mode;
        modelInput = { question: input.question, history: input.history, context: { type: "current_order", order: minimalOrder(order) } };
      } else if (input.context.type === "inquiry") {
        modelInput = { question: input.question, history: input.history, context: { type: "current_inquiry", text: input.context.text } };
      } else {
        modelInput = { question: input.question, history: input.history, context: { type: "none" } };
      }
    } else {
      const input = z.object({ orderId: z.uuid(), source: z.enum(["live", "template"]).default("live") }).parse(body);
      const order = orderOf(actor, input.orderId);
      orderId = order.id;
      mode = order.mode;
      if (task === "draftDelivery" && !order.logs.length) throw new AppError("请先保存一条服务记录，再整理交付和回访。");
      if (task === "draftTasks" && order.mode === "video_editing" && !order.confirmed) throw new AppError("请先确认剪辑需求。");
      if (input.source === "template") {
        if (task === "draftTasks" && order.mode !== "video_editing") throw new AppError("通用服务可以手工添加任务。");
        const result = task === "draftTasks" ? templateTasks(order) : templateDelivery(order);
        const id = saveAiRun(actor, {
          orderId, task, source: "template", mode, validation: "valid", result,
          logIds: task === "draftDelivery" ? order.logs.map((log) => log.id) : undefined,
        }, version);
        return send(result, "template", id);
      }
      if (task === "draftDelivery") logIds = order.logs.slice(-6).map((log) => log.id);
      modelInput = { order: minimalOrder(order, task === "draftDelivery") };
    }

    if (!modelConfigured()) throw new AppError("实时 AI 尚未配置。你可以保留输入，改用手填或案例回放。", 503, "model_unconfigured");
    chargeAi(actor, requestNetwork(request));
    const started = Date.now();
    try {
      const { result, model, elapsedMs, usage } = await callModel(task as AiTask, modelInput);
      const id = saveAiRun(actor, {
        orderId, task, source: "live", mode, sourceText, validation: "valid",
        result: task === "askAssistant" ? undefined : result, model, elapsedMs, usage, logIds,
      }, version);
      return send(result, "live", id);
    } catch (error) {
      if (error instanceof ModelError) {
        saveAiRun(actor, { orderId, task, source: "live", mode, sourceText, validation: error.code, elapsedMs: Date.now() - started }, version);
        const status = error.code === "MODEL_TIMEOUT" ? 504 : error.code === "MODEL_RATE_LIMITED" ? 429 : 502;
        throw new AppError(error.message, status, error.code);
      }
      throw error;
    }
  } catch (error) {
    return handleError(error);
  }
}
