import { z } from "zod";
import type { CaseKey } from "./cases";

export const statusNames = {
  new_inquiry: "新咨询",
  needs_information: "待补充信息",
  pending_quote: "待报价",
  pending_customer_confirmation: "待客户确认",
  confirmed: "已确认 · 待安排",
  in_progress: "服务进行中",
  pending_acceptance: "待验收",
  completed: "已完成",
  cancelled: "已取消",
};
export type Status = keyof typeof statusNames;
export type Mode = "video_editing" | "general";
export type Area = "demo" | "app";
export type AiTask = "analyzeInquiry" | "askAssistant" | "draftTasks" | "draftDelivery";
export type AiSource = "live" | "replay" | "manual" | "template";
export const sourceNames: Record<AiSource, string> = { live: "实时 AI", replay: "示例回放", manual: "手工录入", template: "模板建议" };

const short = z.string().trim().max(500).default("");
export const requirementsSchema = z.object({
  customerName: short,
  serviceType: short,
  scope: z.string().trim().max(3000).default(""),
  deliverables: z.array(short).max(25).default([]),
  requestedTime: short,
  plannedDate: z.union([z.iso.date(), z.literal("")]).default(""),
  location: short,
  budget: short,
  materials: short,
  revisions: z.number().int().min(0).max(100).nullable().default(null),
  constraints: z.array(short).max(25).default([]),
  options: z.object({ subtitles: z.boolean(), music: z.boolean(), rush: z.boolean() }).default({ subtitles: false, music: false, rush: false }),
  industryFields: z.array(z.object({ label: short, value: short, evidence: z.string().max(500).optional() })).max(20).default([]),
});
export type Requirements = z.infer<typeof requirementsSchema>;
export const emptyRequirements: Requirements = requirementsSchema.parse({});

export function missingCore(mode: Mode, req: Requirements): string[] {
  const fields: Array<[string, unknown]> = [
    ["客户", req.customerName],
    ["服务项目", req.serviceType],
    ["服务范围", req.scope],
    ["交付物", req.deliverables.some(Boolean)],
  ];
  if (mode === "video_editing") {
    fields.push(["约定首版日期", req.plannedDate], ["包含的修改次数", req.revisions !== null]);
  } else {
    fields.push(["约定时间", req.plannedDate]);
  }
  return fields.filter(([, value]) => !value).map(([label]) => label);
}

export type Customer = { id: string; name: string; contact: string; notes: string; updatedAt: string };
export type QuoteLine = { label: string; unitCents: number; quantity: number; totalCents: number };
export type PricingRules = { base: number; subtitles: number; music: number; rush: number; revision: number; includedRevisions: number };
export const defaultRules: PricingRules = { base: 60000, subtitles: 10000, music: 8000, rush: 12000, revision: 10000, includedRevisions: 1 };
export type Quote = { version: number; lines: QuoteLine[]; totalCents: number; currency: "CNY"; rules: PricingRules; reason: string; at: string; by: string; invalidatedAt?: string };
export const taskStates = { todo: "待处理", in_progress: "进行中", blocked: "受阻", done: "已完成", optional: "可选" };
export type TaskState = keyof typeof taskStates;
export type DraftTask = { id: string; title: string; description: string; dependsOn: string[] };
export type Task = DraftTask & { status: TaskState; priority: "normal" | "high"; dueAt: string };
export type ServiceLog = { id: string; completed: string; pending: string; feedback: string; deliverables: string; differences: string; next: string; at: string };
export type OrderEvent = { id: string; at: string; by: string; action: string; previous: Status; next: Status; note: string };
export type RequirementConfirmation = { requirements: Requirements; by: string; at: string; runId: string | null };
export type Order = {
  id: string;
  number: string;
  customerId: string | null;
  mode: Mode;
  modeReviewed: boolean;
  caseKey: CaseKey;
  status: Status;
  sourceText: string;
  aiRunId: string | null;
  analysis: unknown | null;
  analysisSource: AiSource;
  requirements: Requirements;
  confirmed: RequirementConfirmation | null;
  requirementHistory?: RequirementConfirmation[];
  quotes: Quote[];
  tasks: Task[];
  logs: ServiceLog[];
  delivery: { text: string; source: AiSource; at: string; logIds: string[] } | null;
  followup: { text: string; source: AiSource; at: string; dueAt: string } | null;
  acceptance: string;
  events: OrderEvent[];
  createdAt: string;
  updatedAt: string;
  sample?: boolean;
};

export type WorkspaceData = { orders: Order[]; customers: Customer[]; name: string; rules: PricingRules };
export const money = (cents: number) => `¥${(cents / 100).toFixed(2)}`;
export const displayDate = (value: string) =>
  value ? (value.length === 10 ? value : new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai", dateStyle: "short" }).format(new Date(value))) : "待约定";

export function calculateQuote(req: Requirements, rules: PricingRules, adjustment = 0): QuoteLine[] {
  const lines: QuoteLine[] = [];
  function add(label: string, unitCents: number, quantity = 1) {
    if (!Number.isSafeInteger(unitCents) || unitCents < 0 && label !== "经营者调整") throw new Error("尚未配置完整的价格规则");
    lines.push({ label, unitCents, quantity, totalCents: unitCents * quantity });
  }
  add("视频剪辑基础服务", rules.base);
  if (req.options.subtitles) add("字幕制作", rules.subtitles);
  if (req.options.music) add("配乐处理", rules.music);
  if (req.options.rush) add("加急处理", rules.rush);
  const extra = Math.max(0, (req.revisions ?? 0) - rules.includedRevisions);
  if (extra) add("额外修改", rules.revision, extra);
  if (adjustment) add("经营者调整", adjustment);
  if (lines.reduce((sum, line) => sum + line.totalCents, 0) < 0) throw new Error("报价总额不能小于零");
  return lines;
}

export function activeQuote(order: Order) {
  return order.quotes.findLast((quote) => !quote.invalidatedAt);
}
