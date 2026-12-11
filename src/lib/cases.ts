export const DEMO_CASES = {
  editing: {
    title: "视频剪辑",
    label: "完整案例",
    mode: "video_editing",
    text: "你好，我想做一个大约 2 分钟的产品宣传视频，手里有一些手机拍摄素材，希望剪得更有节奏感，适合发短视频平台。最好这周能先出一个版本。字幕和背景音乐也需要处理，具体价格想先了解一下。",
    suggestedQuestion: "摄影接单要先问什么？",
  },
  photo: {
    title: "活动摄影",
    label: "通用整理",
    mode: "general",
    text: "公司周六要拍一场约 2 小时的活动，要 20 张精修。场地还没定。",
    suggestedQuestion: "给客户先确认什么？",
  },
  tutor: {
    title: "家庭教师",
    label: "场景示例",
    mode: "general",
    text: "初二数学每周两次，每次 90 分钟，先试一节。",
    suggestedQuestion: "数学试课前要了解哪些情况？",
  },
  general: {
    title: "自定义服务",
    label: "通用整理",
    mode: "general",
    text: "",
    suggestedQuestion: "遇到没接过的服务，该怎么确认范围？",
  },
} as const;

export type CaseKey = keyof typeof DEMO_CASES;
export const SIMULATED_REPLY = "发抖音竖屏，周五交首版，含一轮修改，不做封面，按加急安排";

export function simulatedFriday() {
  const shanghai = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
    dateStyle: "short",
  }).format(new Date());
  const date = new Date(`${shanghai}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + ((5 - date.getUTCDay() + 7) % 7 || 7));
  return date.toISOString().slice(0, 10);
}
