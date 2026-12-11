import { NextRequest } from "next/server";
import { z } from "zod";
import { handleError, json, readJson, requestNetwork } from "@/lib/http";
import { AppError, setSessionCookie, signIn, signOut } from "@/lib/store";

export const runtime = "nodejs";
const authInput = z.object({
  action: z.enum(["login", "register"]),
  email: z.email().max(254),
  password: z.string().min(8, "密码至少需要 8 个字符。").max(128),
  name: z.string().trim().min(1, "请填写你的称呼。").max(60).optional(),
});

const attempts = new Map<string, { count: number; until: number }>();

export async function POST(request: NextRequest) {
  try {
    const body = await readJson(request);
    if (typeof body === "object" && body !== null && "action" in body && body.action === "logout") {
      signOut(request);
      const response = json({ ok: true });
      setSessionCookie(response, request, "app", "", true);
      return response;
    }
    const data = authInput.parse(body);
    const now = Date.now();
    for (const [key, item] of attempts) if (item.until <= now) attempts.delete(key);
    const key = requestNetwork(request);
    const slot = attempts.get(key) ?? { count: 0, until: now + 60_000 };
    if (slot.count >= 12) throw new AppError("尝试次数过多，请稍后再试。", 429, "quota");
    slot.count++;
    attempts.set(key, slot);
    if (data.action === "register" && !data.name) throw new AppError("请填写你的称呼。");
    const token = signIn(data.email, data.password, data.action === "register" ? data.name : undefined);
    const response = json({ ok: true });
    setSessionCookie(response, request, "app", token);
    return response;
  } catch (error) {
    return handleError(error);
  }
}
