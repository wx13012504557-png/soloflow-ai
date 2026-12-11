import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import type { Area } from "./domain";
import { AppError, setSessionCookie } from "./store";

export function json(payload: unknown, status = 200) {
  return NextResponse.json(payload, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}

export async function readJson(request: NextRequest) {
  const origin = request.headers.get("origin");
  const validHosts = [request.nextUrl.host, request.headers.get("host")];
  let trustedOrigin = !origin;
  if (origin) {
    try { trustedOrigin = validHosts.includes(new URL(origin).host); } catch { trustedOrigin = false; }
  }
  if (!trustedOrigin || request.headers.get("sec-fetch-site") === "cross-site") {
    throw new AppError("请在 SoloFlow 的页面内使用此功能。", 403);
  }
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    throw new AppError("请求格式不正确。", 415);
  }
  const limit = 100_000;
  if (Number(request.headers.get("content-length")) > limit) throw new AppError("输入内容过长。", 413);
  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  if (reader) {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        void reader.cancel();
        throw new AppError("输入内容过长。", 413);
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new AppError("请求无法读取。");
  }
}

export function requestNetwork(request: NextRequest) {
  if (process.env.SOLOFLOW_TRUST_PROXY === "1") {
    return request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  }
  return "local";
}

export function respondWithSession(request: NextRequest, area: Area, token: string | undefined, payload: unknown, status = 200) {
  const response = json(payload, status);
  if (token) setSessionCookie(response, request, area, token);
  return response;
}

export function handleError(error: unknown) {
  if (error instanceof AppError) return json({ error: error.message, code: error.code }, error.status);
  if (error instanceof ZodError) return json({ error: error.issues[0]?.message ?? "请核对输入内容。", code: "validation" }, 400);
  console.error("SoloFlow server error", error instanceof Error ? error.name : "Unknown");
  return json({ error: "保存时遇到问题，你的输入仍可修改。请稍后重试。", code: "server" }, 500);
}
