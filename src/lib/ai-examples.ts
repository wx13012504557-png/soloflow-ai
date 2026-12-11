import { DEMO_CASES, type CaseKey } from "./cases";
import type { Order, DraftTask } from "./domain";

export function replayAnalysis(key: Exclude<CaseKey, "general">) {
  const setup = {
    customer_name: null,
    suggested_mode: key === "editing" ? "video_editing" : "general",
    budget: null,
    location: null,
    materials_status: null,
    revision_expectation: null,
    constraints: [] as string[],
    industry_fields: [] as Array<{label: string; value: string; evidence: string}>,
    evidence: [] as Array<{field: string; quote: string}>,
    service_description: "",
    summary: "",
    requested_time: null as string | null,
  };
  if (key === "editing") return {
    ...setup, service_type: "视频剪辑", service_description: "用手机拍摄素材剪一条更有节奏感、适合短视频平台的产品宣传片",
    requested_time: "这周", materials_status: "有一些手机拍摄素材",
    deliverables: ["大约 2 分钟的产品宣传视频", "字幕", "背景音乐"],
    constraints: ["适合发短视频平台"],
    industry_fields: [{ label: "成片时长", value: "大约 2 分钟", evidence: "大约 2 分钟" }],
    missing_information: ["客户称呼", "发布平台及画幅", "确切首版日期", "包含的修改次数", "是否制作封面"],
    risk_flags: ["这周是模糊时间，需要确认具体首版日期", "修改轮数还未确认，可能影响服务范围"],
    clarifying_questions: ["方便怎么称呼？主要发哪个平台，需要竖屏吗？", "希望哪天看到首版？", "需要几轮修改，是否需要封面？"],
    evidence: [
      { field: "deliverables", quote: "大约 2 分钟的产品宣传视频" },
      { field: "requested_time", quote: "这周能先出一个版本" },
      { field: "materials_status", quote: "手里有一些手机拍摄素材" },
      { field: "constraints", quote: "字幕和背景音乐也需要处理" },
    ],
    summary: "有素材的产品宣传片剪辑需求。待确认时间、画幅和修改范围。",
  };
  if (key === "photo") return {
    ...setup, service_type: "活动摄影", service_description: "为公司活动拍摄约 2 小时",
    requested_time: "周六", location: "场地还没定", deliverables: ["20 张精修照片"],
    industry_fields: [
      { label: "拍摄时长", value: "约 2 小时", evidence: "约 2 小时" },
      { label: "精修数量", value: "20 张", evidence: "20 张精修" },
      { label: "场地", value: "还没定", evidence: "场地还没定" },
    ],
    missing_information: ["客户称呼", "活动场地", "具体日期与时段", "照片交付时间"],
    risk_flags: ["场地未定，需确认拍摄限制和抵达安排"],
    clarifying_questions: ["活动在什么场地？", "周六具体几点开始？", "希望何时收到精修照片？"],
    evidence: [{ field: "service_type", quote: "拍一场约 2 小时的活动" }, { field: "deliverables", quote: "20 张精修" }, { field: "location", quote: "场地还没定" }],
    summary: "公司活动拍摄，约 2 小时，需交付 20 张精修，场地待定。",
  };
  return {
    ...setup, service_type: "初二数学家教", service_description: "初二数学先试一节课，再确认持续辅导安排",
    deliverables: ["一节试课"],
    industry_fields: [
      { label: "科目与年级", value: "初二数学", evidence: "初二数学" },
      { label: "频次", value: "每周两次", evidence: "每周两次" },
      { label: "单次时长", value: "90 分钟", evidence: "每次 90 分钟" },
      { label: "试课", value: "先试一节", evidence: "先试一节" },
    ],
    missing_information: ["联系人", "教学目标", "试课时间", "上课方式与反馈约定"],
    risk_flags: ["教学目标和上课时间均需补充"],
    clarifying_questions: ["这阶段希望重点提高哪些内容？", "试课哪天方便，线上还是线下？", "希望怎么收到每次课程反馈？"],
    evidence: [{ field: "service_type", quote: "初二数学" }, { field: "deliverables", quote: "先试一节" }],
    summary: "初二数学辅导，先试课，意向每周两次、每次 90 分钟。",
  };
}

export function replayKey(caseKey: CaseKey | undefined, text: string): Exclude<CaseKey, "general"> | undefined {
  if (caseKey && caseKey !== "general" && DEMO_CASES[caseKey].text === text) return caseKey;
  return undefined;
}

export function templateTasks(order: Order): { items: DraftTask[] } {
  const tasks = [
    { id: "materials", title: "整理原始素材", description: "核对素材完整性与使用范围。", dependsOn: [] },
    { id: "rough-cut", title: "剪辑首版", description: "按已确认的画幅、时长与范围完成首版。", dependsOn: ["materials"] },
    ...(order.requirements.options.subtitles || order.requirements.options.music
      ? [{ id: "finish", title: "处理字幕与配乐", description: "仅处理确认报价中勾选的附加项。", dependsOn: ["rough-cut"] }] : []),
    { id: "review", title: "复核并交付成片", description: "按订单核对交付物、待确认事项与修改范围。", dependsOn: ["rough-cut"] },
  ];
  return { items: tasks };
}

export function templateDelivery(order: Order) {
  const sections = order.logs.flatMap((log) => [
    log.completed && `已完成：${log.completed}`,
    log.deliverables && `交付物：${log.deliverables}`,
    log.pending && `待确认：${log.pending}`,
    log.feedback && `客户反馈：${log.feedback}`,
    log.differences && `与原需求的差异：${log.differences}`,
    log.next && `下一步：${log.next}`,
  ]).filter(Boolean);
  const pending = order.logs.map((log) => log.pending).filter(Boolean).join("；");
  return {
    deliverySummary: sections.join("\n").slice(0, 3000),
    followupDraft: pending
      ? `你好，想跟你确认这笔订单的后续事项：${pending}。方便时请回复确认，也欢迎提供反馈。`.slice(0, 3000)
      : "你好，想跟进一下这笔订单。方便时请确认交付结果是否符合约定，有反馈也欢迎告诉我。",
  };
}
