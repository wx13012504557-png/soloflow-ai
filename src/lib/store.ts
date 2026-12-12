import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { NextRequest, NextResponse } from "next/server";
import { defaultRules, type AiSource, type AiTask, type Area, type Customer, type Order, type PricingRules } from "./domain";

export type Actor = { id: string; area: Area; name: string };
export class AppError extends Error {
  constructor(message: string, readonly status = 400, readonly code = "validation") {
    super(message);
  }
}

const DAY = 86_400_000;
const DEMO_DAYS = 14;
const SESSION_DAYS = 30;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const demoCookie = "sf_demo";
const userCookie = "sf_user";
const cookieName = (area: Area) => area === "demo" ? demoCookie : userCookie;

let database: DatabaseSync | undefined;
export function db() {
  if (database) return database;
  const configuredPath = resolve(/*turbopackIgnore: true*/ process.env.SOLOFLOW_DB_PATH || ".data/soloflow.sqlite");
  let path = configuredPath;
  try {
    mkdirSync(dirname(path), { recursive: true });
  } catch {
    // Free hosts may expose an environment variable for a paid persistent disk
    // even when that mount is unavailable. Keep the demo usable on ephemeral
    // plans while preserving the configured path when the disk is present.
    path = resolve(".data/soloflow.sqlite");
    mkdirSync(dirname(path), { recursive: true });
  }
  const instance = new DatabaseSync(path);
  instance.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS owners (
      id TEXT PRIMARY KEY, area TEXT NOT NULL CHECK(area IN ('demo','app')),
      name TEXT NOT NULL, email TEXT UNIQUE, password TEXT, expires INTEGER, rules TEXT
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS customers (
      owner TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE, id TEXT NOT NULL,
      name TEXT NOT NULL, contact TEXT NOT NULL, notes TEXT NOT NULL, updatedAt TEXT NOT NULL,
      PRIMARY KEY(owner,id)
    );
    CREATE TABLE IF NOT EXISTS orders (
      owner TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE, id TEXT NOT NULL, customerId TEXT,
      snapshot TEXT NOT NULL, updatedAt TEXT NOT NULL, PRIMARY KEY(owner,id),
      FOREIGN KEY(owner,customerId) REFERENCES customers(owner,id)
    );
    CREATE TABLE IF NOT EXISTS ai_runs (
      owner TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE, id TEXT NOT NULL, orderId TEXT,
      task TEXT NOT NULL, source TEXT NOT NULL, model TEXT, elapsedMs INTEGER, mode TEXT, validation TEXT NOT NULL,
      inputHash TEXT, result TEXT, usage TEXT, createdAt TEXT NOT NULL, PRIMARY KEY(owner,id),
      FOREIGN KEY(owner,orderId) REFERENCES orders(owner,id)
    );
    CREATE TABLE IF NOT EXISTS writes (
      owner TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE, id TEXT NOT NULL,
      action TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY(owner,id)
    );
    CREATE TABLE IF NOT EXISTS ai_limits (
      owner TEXT NOT NULL REFERENCES owners(id) ON DELETE CASCADE, day TEXT NOT NULL, count INTEGER NOT NULL,
      PRIMARY KEY(owner,day)
    );
    CREATE TABLE IF NOT EXISTS ai_network_limits (
      network TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(network,day)
    );
    CREATE TABLE IF NOT EXISTS reset_versions (
      owner TEXT PRIMARY KEY REFERENCES owners(id) ON DELETE CASCADE, value INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ai_run_inputs (
      owner TEXT NOT NULL, run TEXT NOT NULL, logIds TEXT NOT NULL, PRIMARY KEY(owner,run),
      FOREIGN KEY(owner,run) REFERENCES ai_runs(owner,id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS orders_recent ON orders(owner,updatedAt DESC);
  `);
  database = instance;
  return instance;
}

export function inTransaction<T>(operation: () => T): T {
  const connection = db();
  connection.exec("BEGIN IMMEDIATE");
  try {
    const result = operation();
    connection.exec("COMMIT");
    return result;
  } catch (error) {
    connection.exec("ROLLBACK");
    throw error;
  }
}

function newSession(owner: string, days: number) {
  const token = randomBytes(32).toString("base64url");
  db().prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(digest(token), owner, Date.now() + days * DAY);
  return token;
}

export function identify(area: Area, token?: string): Actor | null {
  if (!token) return null;
  const row = db().prepare(`
    SELECT o.id, o.area, o.name FROM sessions s JOIN owners o ON s.owner=o.id
    WHERE s.token=? AND o.area=? AND s.expires>? AND (o.expires IS NULL OR o.expires>?)
  `).get(digest(token), area, Date.now(), Date.now());
  return (row as Actor | undefined) ?? null;
}

export function resolveActor(request: NextRequest, area: Area, allowNewDemo = true) {
  const existing = identify(area, request.cookies.get(cookieName(area))?.value);
  if (existing) return { actor: existing, token: undefined };
  if (area === "app") throw new AppError("请登录工作区后继续。", 401, "auth");
  if (!allowNewDemo) throw new AppError("示例会话已过期，请刷新后开启新会话。", 401, "session");
  return inTransaction(() => {
    db().prepare("DELETE FROM owners WHERE expires <= ?").run(Date.now());
    db().prepare("DELETE FROM sessions WHERE expires <= ?").run(Date.now());
    db().prepare("DELETE FROM ai_network_limits WHERE day < ?").run(new Date(Date.now() - 2 * DAY).toISOString().slice(0, 10));
    const actor: Actor = { id: randomUUID(), area: "demo", name: "体验访客" };
    db().prepare("INSERT INTO owners(id, area, name, expires) VALUES (?, ?, ?, ?)").run(actor.id, actor.area, actor.name, Date.now() + DEMO_DAYS * DAY);
    return { actor, token: newSession(actor.id, DEMO_DAYS) };
  });
}

export function setSessionCookie(response: NextResponse, request: NextRequest, area: Area, token: string, clear = false) {
  const secure = request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
  response.cookies.set(cookieName(area), token, {
    httpOnly: true, secure, sameSite: "lax", path: "/",
    maxAge: clear ? 0 : (area === "demo" ? DEMO_DAYS : SESSION_DAYS) * DAY / 1000,
  });
}

export function signIn(email: string, password: string, name?: string) {
  const normalized = email.toLowerCase();
  if (name !== undefined) {
    return inTransaction(() => {
      if (db().prepare("SELECT id FROM owners WHERE email=?").get(normalized)) throw new AppError("此邮箱无法注册，请尝试登录。", 409);
      const salt = randomBytes(16).toString("hex");
      const hash = scryptSync(password, salt, 64).toString("hex");
      const owner = randomUUID();
      db().prepare("INSERT INTO owners(id, area, name, email, password) VALUES (?, 'app', ?, ?, ?)").run(owner, name, normalized, `${salt}:${hash}`);
      return newSession(owner, SESSION_DAYS);
    });
  }
  const row = db().prepare("SELECT id, password FROM owners WHERE email=? AND area='app'").get(normalized);
  const stored = typeof row?.password === "string" ? row.password : `invalid:${"0".repeat(128)}`;
  const [salt, hash] = stored.split(":");
  if (!timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(hash, "hex")) || !row) {
    throw new AppError("邮箱或密码不正确。", 401, "auth");
  }
  return newSession(String(row.id), SESSION_DAYS);
}

export function signOut(request: NextRequest) {
  const token = request.cookies.get(userCookie)?.value;
  if (token) db().prepare("DELETE FROM sessions WHERE token=?").run(digest(token));
}

export function ordersOf(actor: Actor) {
  return db().prepare("SELECT snapshot FROM orders WHERE owner=? ORDER BY updatedAt DESC").all(actor.id)
    .map((record) => JSON.parse(String(record.snapshot)) as Order);
}
export function orderOf(actor: Actor, id: string): Order {
  const record = db().prepare("SELECT snapshot FROM orders WHERE owner=? AND id=?").get(actor.id, id);
  if (!record) throw new AppError("当前工作区里没有这笔订单。", 404, "ownership");
  return JSON.parse(String(record.snapshot)) as Order;
}
export function saveOrder(actor: Actor, order: Order) {
  db().prepare(`INSERT INTO orders VALUES (?,?,?,?,?)
    ON CONFLICT(owner,id) DO UPDATE SET customerId=excluded.customerId, snapshot=excluded.snapshot, updatedAt=excluded.updatedAt
  `).run(actor.id, order.id, order.customerId, JSON.stringify(order), order.updatedAt);
}
export function customersOf(actor: Actor) {
  return db().prepare("SELECT id,name,contact,notes,updatedAt FROM customers WHERE owner=? ORDER BY updatedAt DESC").all(actor.id) as Customer[];
}
export function customerOf(actor: Actor, id: string) {
  const record = db().prepare("SELECT id,name,contact,notes,updatedAt FROM customers WHERE owner=? AND id=?").get(actor.id, id);
  if (!record) throw new AppError("当前工作区里没有这位客户。", 404, "ownership");
  return record as Customer;
}
export function saveCustomer(actor: Actor, customer: Customer) {
  db().prepare(`INSERT INTO customers VALUES (?,?,?,?,?,?)
    ON CONFLICT(owner,id) DO UPDATE SET name=excluded.name, contact=excluded.contact, notes=excluded.notes, updatedAt=excluded.updatedAt
  `).run(actor.id, customer.id, customer.name, customer.contact, customer.notes, customer.updatedAt);
}
export function rulesOf(actor: Actor): PricingRules {
  const row = db().prepare("SELECT rules FROM owners WHERE id=?").get(actor.id);
  return row?.rules ? JSON.parse(String(row.rules)) as PricingRules : { ...defaultRules };
}
export function saveRules(actor: Actor, rules: PricingRules) {
  db().prepare("UPDATE owners SET rules=? WHERE id=?").run(JSON.stringify(rules), actor.id);
}

export function resetDemo(actor: Actor) {
  db().prepare("DELETE FROM ai_runs WHERE owner=?").run(actor.id);
  db().prepare("DELETE FROM orders WHERE owner=?").run(actor.id);
  db().prepare("DELETE FROM customers WHERE owner=?").run(actor.id);
  db().prepare("DELETE FROM writes WHERE owner=?").run(actor.id);
  db().prepare("UPDATE owners SET rules=NULL WHERE id=?").run(actor.id);
}

export function saveAiRun(actor: Actor, input: {
  orderId?: string; task: AiTask; source: AiSource; model?: string; elapsedMs?: number; mode?: string;
  validation: string; sourceText?: string; result?: unknown; usage?: unknown; logIds?: string[];
}, expectedSession?: number) {
  const id = randomUUID();
  const orderId = input.orderId && db().prepare("SELECT id FROM orders WHERE owner=? AND id=?").get(actor.id, input.orderId)
    ? input.orderId : null;
  if (expectedSession !== undefined && sessionVersion(actor) !== expectedSession) throw new AppError("示例已经重置，请重新开始。", 409, "session");
  db().prepare("INSERT INTO ai_runs VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)").run(
    actor.id, id, orderId, input.task, input.source, input.model ?? null, input.elapsedMs ?? null, input.mode ?? null,
    input.validation, input.sourceText ? digest(input.sourceText) : null,
    input.result === undefined ? null : JSON.stringify(input.result),
    input.usage === undefined ? null : JSON.stringify(input.usage), new Date().toISOString(),
  );
  if (input.logIds?.length) db().prepare("INSERT INTO ai_run_inputs VALUES (?,?,?)").run(actor.id, id, JSON.stringify(input.logIds));
  return id;
}

export function citedLogs(actor: Actor, runId: string) {
  const row = db().prepare("SELECT logIds FROM ai_run_inputs WHERE owner=? AND run=?").get(actor.id, runId);
  return row ? JSON.parse(String(row.logIds)) as string[] : [];
}
export function sessionVersion(actor: Actor) {
  const row = db().prepare("SELECT value FROM reset_versions WHERE owner=?").get(actor.id);
  return Number(row?.value ?? 0);
}
export function bumpSession(actor: Actor) {
  db().prepare("INSERT INTO reset_versions VALUES (?, 1) ON CONFLICT(owner) DO UPDATE SET value=value+1").run(actor.id);
}

export function analysisFor(actor: Actor, id: string, source: string, orderId?: string) {
  const row = db().prepare("SELECT source, result, inputHash, orderId FROM ai_runs WHERE owner=? AND id=? AND task='analyzeInquiry' AND validation='valid'").get(actor.id, id);
  if (!row || !row.result || row.inputHash !== digest(source) || row.orderId && orderId !== row.orderId) {
    throw new AppError("该分析与当前咨询不匹配，请重新分析或手工录入。", 409, "provenance");
  }
  return { source: row.source as AiSource, result: JSON.parse(String(row.result)) as unknown };
}
export function attachRun(actor: Actor, runId: string, orderId: string) {
  db().prepare("UPDATE ai_runs SET orderId=? WHERE owner=? AND id=? AND (orderId IS NULL OR orderId=?)").run(orderId, actor.id, runId, orderId);
}

const quota = (actor: Actor) => actor.area === "demo" ? 24 : 100;
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai", dateStyle: "short" }).format(new Date());
export function aiRemaining(actor: Actor) {
  const row = db().prepare("SELECT count FROM ai_limits WHERE owner=? AND day=?").get(actor.id, today());
  return Math.max(0, quota(actor) - Number(row?.count ?? 0));
}
export function chargeAi(actor: Actor, network: string) {
  return inTransaction(() => {
    const day = today();
    const networkKey = digest(network);
    const global = db().prepare("SELECT count FROM ai_network_limits WHERE network=? AND day=?").get(networkKey, day);
    if (aiRemaining(actor) < 1 || actor.area === "demo" && Number(global?.count ?? 0) >= 120) {
      throw new AppError("今天的实时 AI 额度已用完。你可以继续手填、使用模板或播放固定案例。", 429, "quota");
    }
    db().prepare("INSERT INTO ai_limits VALUES (?,?,1) ON CONFLICT(owner,day) DO UPDATE SET count=count+1").run(actor.id, day);
    if (actor.area === "demo") {
      db().prepare("INSERT INTO ai_network_limits VALUES (?,?,1) ON CONFLICT(network,day) DO UPDATE SET count=count+1").run(networkKey, day);
    }
    return aiRemaining(actor);
  });
}
