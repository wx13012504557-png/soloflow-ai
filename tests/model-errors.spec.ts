import { expect, test } from "@playwright/test";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { callModel } from "../src/lib/ai-model";

test("模型适配器拒绝非法输出，区分配额及超时，校验时间原话", async () => {
  const keys = ["MODEL_BASE_URL", "MODEL_NAME", "MODEL_TIMEOUT_MS", "MODEL_RESPONSE_FORMAT"] as const;
  const original = keys.map((key) => process.env[key]);
  let behavior: "invalid" | "quota" | "timeout" | "analysis" = "invalid";
  const server = createServer((request, response) => {
    request.resume();
    if (behavior === "timeout") return;
    if (behavior === "quota") {
      response.writeHead(429).end();
      return;
    }
    const result = {
      customer_name: null, service_type: "活动摄影", suggested_mode: "general",
      industry_fields: [], clarifying_questions: [], service_description: "", requested_time: "本周",
      location: null, budget: null, deliverables: [], constraints: [], materials_status: null, revision_expectation: null,
      missing_information: [], risk_flags: [], evidence: [{ field: "requested_time", quote: "本周" }], summary: "",
    };
    response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
      choices: [{ message: { content: behavior === "invalid" ? "{" : JSON.stringify(result) } }],
    }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    process.env.MODEL_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
    process.env.MODEL_NAME = "test-fixture";
    process.env.MODEL_TIMEOUT_MS = "1000";
    process.env.MODEL_RESPONSE_FORMAT = "json_object";
    const question = { question: "活动摄影先问什么？", context: { type: "none" } };
    await expect(callModel("askAssistant", question)).rejects.toMatchObject({ code: "MODEL_INVALID_OUTPUT" });
    behavior = "quota";
    await expect(callModel("askAssistant", question)).rejects.toMatchObject({ code: "MODEL_RATE_LIMITED" });
    behavior = "timeout";
    await expect(callModel("askAssistant", question)).rejects.toMatchObject({ code: "MODEL_TIMEOUT" });
    behavior = "analysis";
    const analysis = await callModel("analyzeInquiry", { text: "活动是周六，场地还没定。", mode: "general" });
    expect(analysis.result.requested_time).toBe("周六");
    expect(analysis.result.evidence).toEqual([]);
    expect(analysis.result.risk_flags.length).toBeGreaterThan(0);
  } finally {
    keys.forEach((key, index) => {
      const prior = original[index];
      if (prior === undefined) delete process.env[key];
      else process.env[key] = prior;
    });
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
