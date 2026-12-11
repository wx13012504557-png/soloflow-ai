"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowDownRight, BadgeCheck, Check, ClipboardList, FileText, Plus, Sparkles, Ticket } from "lucide-react";
import {
  activeQuote, calculateQuote, displayDate, money, sourceNames, statusNames, taskStates,
  type AiSource, type Customer, type DraftTask, type Mode, type Order, type PricingRules, type Requirements,
} from "@/lib/domain";
import { AssistantLauncher } from "./assistant";
import "./order-detail.css";

type Props = { order: Order; customers: Customer[]; rules: PricingRules; demo: boolean; onChange: (order: Order) => void };
type Action = (name: string, data?: object) => Promise<boolean>;
const stages = ["需求", "报价", "执行", "交付"];

function Box({ id, title, tag, children }: { id: string; title: string; tag?: string; children: ReactNode }) {
  return <section className="sf-panel sf-order-section" id={id}>
    <div className="sf-panel-head"><h2>{title}</h2>{tag && <span className="status">{tag}</span>}</div>{children}
  </section>;
}
function Form({ children, onSave }: { children: ReactNode; onSave: (fields: FormData) => void }) {
  return <form className="sf-stacked" onSubmit={(e: FormEvent<HTMLFormElement>) => { e.preventDefault(); onSave(new FormData(e.currentTarget)); }}>{children}</form>;
}
function Input({ name, label, value, long, type, required }: { name: string; label: string; value?: string; long?: boolean; type?: string; required?: boolean }) {
  return <label>{label}{long
    ? <textarea className="field" name={name} defaultValue={value} rows={3} maxLength={3000} required={required} />
    : <input className="field" name={name} defaultValue={value} type={type} maxLength={500} required={required} />}
  </label>;
}
function Confirm({ busy, label, children, onAccept }: { busy: boolean; label: string; children: ReactNode; onAccept: (fields: FormData) => Promise<boolean> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);
  return <>
    <button type="button" className={`button ${label === "取消订单" ? "button-danger" : "button-primary"}`} disabled={busy} onClick={() => { setFailed(false); dialog.current?.showModal(); }}>{label}</button>
    <dialog ref={dialog} aria-label={label} className="sf-panel sf-order-dialog">
      <h3>{label}</h3>
      <Form onSave={async (fields) => { if (await onAccept(fields)) dialog.current?.close(); else setFailed(true); }}>
        {children}
        {failed && <p className="field-error" role="alert">操作未保存。返回页面可查看具体原因。</p>}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 9 }}>
          <button type="submit" className="button button-primary" disabled={busy}>确认</button>
          <button type="button" className="button" onClick={() => dialog.current?.close()}>返回</button>
        </div>
      </Form>
    </dialog>
  </>;
}
const field = (data: FormData, key: string) => String(data.get(key) ?? "");
const lines = (value: string) => value.split("\n").map((item) => item.trim()).filter(Boolean);

function RequirementEditor({ order, busy, submit }: { order: Order; busy: boolean; submit: Action }) {
  const req = order.requirements;
  return <details><summary className="button button-secondary">编辑需求</summary>
    <Form onSave={(form) => {
      const mode = field(form, "mode") as Mode;
      const requirements: Requirements = {
        ...req, customerName: field(form, "customer"), serviceType: field(form, "service"), scope: field(form, "scope"),
        deliverables: lines(field(form, "deliverables")), requestedTime: field(form, "requested"), plannedDate: field(form, "date"),
        materials: field(form, "materials"), location: field(form, "location"), budget: field(form, "budget"),
        constraints: lines(field(form, "constraints")), revisions: field(form, "revision") === "" ? null : Number(field(form, "revision")),
        options: { subtitles: form.has("subtitles"), music: form.has("music"), rush: form.has("rush") },
      };
      void submit("editRequirements", { mode, modeReviewed: form.has("reviewed"), requirements });
    }}>
      <label>服务模式<select className="field" name="mode" defaultValue={order.mode}><option value="video_editing">视频剪辑</option><option value="general">通用服务</option></select></label>
      <Input name="customer" label="客户名称" value={req.customerName} /><Input name="service" label="服务项目" value={req.serviceType} />
      <Input name="scope" label="服务范围" value={req.scope} long /><Input name="deliverables" label="交付物（每行一项）" value={req.deliverables.join("\n")} long />
      <Input name="requested" label="客户原话中的时间" value={req.requestedTime} /><Input name="date" label={order.mode === "video_editing" ? "约定首版日期" : "约定时间"} value={req.plannedDate} type="date" />
      <Input name="materials" label="客户提供资料" value={req.materials} /><Input name="location" label="地点或线上方式" value={req.location} />
      <Input name="budget" label="客户预算" value={req.budget} /><Input name="constraints" label="补充约定（每行一项）" value={req.constraints.join("\n")} long />
      {order.mode === "video_editing" && <>
        <Input name="revision" label="包含的修改次数" value={req.revisions?.toString()} type="number" />
        {(["subtitles", "music", "rush"] as const).map((key, idx) => <label key={key} style={{ display: "flex", alignItems: "center", gap: 8 }}><input name={key} type="checkbox" defaultChecked={req.options[key]} />{["字幕制作", "配乐处理", "加急处理"][idx]}</label>)}
        {!order.modeReviewed && <label style={{ display: "flex", gap: 8 }}><input name="reviewed" type="checkbox" /> 我已核对，本单确属视频剪辑</label>}
      </>}
      <button className="button button-primary" disabled={busy}>保存需求并复核</button>
    </Form>
  </details>;
}

export default function OrderDetail({ order, customers, rules, demo, onChange }: Props) {
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const lastWrite = useRef<{ args: string; id: string } | null>(null);
  const [adjustment, setAdjustment] = useState("");
  const [tasks, setTasks] = useState<DraftTask[] | null>(null);
  const [taskSource, setTaskSource] = useState<AiSource>("manual");
  const [taskRun, setTaskRun] = useState<string>();
  const [delivery, setDelivery] = useState(order.delivery?.text || "");
  const [followup, setFollowup] = useState(order.followup?.text || "");
  const [draftDate, setDraftDate] = useState(order.followup?.dueAt || "");
  const [deliverySource, setDeliverySource] = useState<AiSource>("manual");
  const [deliveryRun, setDeliveryRun] = useState<string>();
  const [logRevision, setLogRevision] = useState(0);
  const logPanel = useRef<HTMLDetailsElement>(null);
  const sample = !!order.sample;
  const area = demo ? "demo" : "app";
  const active = activeQuote(order);
  const req = order.requirements;
  const displayCustomer = customers.find((entry) => entry.id === order.customerId)?.name || req.customerName || "待补充客户";
  const stage = ["new_inquiry", "needs_information"].includes(order.status) ? 0 : ["pending_quote", "pending_customer_confirmation"].includes(order.status) ? 1
    : ["confirmed", "in_progress"].includes(order.status) ? 2 : 3;
  const nextSteps: Record<Order["status"], string> = {
    new_inquiry: "复核咨询和服务范围", needs_information: "补齐关键约定，再复核需求",
    pending_quote: order.mode === "general" ? "与客户确认计价范围和费用构成" : "核对规则报价及费用明细",
    pending_customer_confirmation: "记录客户对当前报价的系统外确认",
    confirmed: "保存任务清单并开始服务", in_progress: "记录服务进展，整理交付与回访",
    pending_acceptance: "记录客户验收并结项", completed: "回顾已交付内容和回访草案", cancelled: "查看取消原因和历史记录",
  };
  const canEdit = !sample && ["new_inquiry", "needs_information", "pending_quote", "pending_customer_confirmation"].includes(order.status);
  const canManageTasks = !sample && ["confirmed", "in_progress", "pending_acceptance"].includes(order.status);
  const canRecord = !sample && ["in_progress", "pending_acceptance"].includes(order.status);
  const showQuote = order.mode === "video_editing" && order.confirmed && ["pending_quote", "pending_customer_confirmation"].includes(order.status) && !sample;
  const analysis = order.analysis as { evidence?: { field: string; quote: string }[] } | null;
  const [highlight, setHighlight] = useState("");
  const quoteAmount = Number(adjustment || 0);
  const adjustmentCents = Number.isFinite(quoteAmount) ? Math.round(quoteAmount * 100) : 0;
  let quoteLines: ReturnType<typeof calculateQuote> = [];
  if (showQuote) try { quoteLines = calculateQuote(req, rules, adjustmentCents); } catch { quoteLines = []; }

  async function run(url: string, body: object) {
    if (lock.current) return null;
    lock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "操作未完成，原有内容已保留。");
      return result;
    } catch (failure) {
      setError((failure as Error).message);
      return null;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const submit: Action = async (action, data = {}) => {
    const args = JSON.stringify({ action, data });
    const requestId = lastWrite.current?.args === args ? lastWrite.current.id : crypto.randomUUID();
    lastWrite.current = { args, id: requestId };
    const result = await run("/api/workspace", { area, action, data, id: order.id, requestId });
    if (!result?.order) return false;
    lastWrite.current = null;
    onChange(result.order);
    setMessage("已保存");
    return true;
  };
  async function generate(task: "draftTasks" | "draftDelivery", source: "live" | "template") {
    const result = await run("/api/ai", { area, task, orderId: order.id, source });
    if (!result) return;
    if (task === "draftTasks") { setTasks(result.result.items); setTaskSource(result.source); setTaskRun(result.runId); }
    else { setDelivery(result.result.deliverySummary); setFollowup(result.result.followupDraft); setDeliverySource(result.source); setDeliveryRun(result.runId); }
    setMessage(`已生成 · ${sourceNames[result.source as AiSource]}`);
  }
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); setMessage("已复制草案"); } catch { setError("复制失败，可选中文字手动复制。"); }
  }
  const evidencePos = highlight ? order.sourceText.indexOf(highlight) : -1;
  return <article className="sf-order">
    <div className="sf-work-title sf-order-hero">
      <div><p className="eyebrow">{sample ? "已完成示例 · 虚构资料" : order.mode === "video_editing" ? "视频剪辑 · 完整案例" : "通用服务 · 整理与草稿"} · {order.number}</p>
        <h1>{req.serviceType || "待确认服务"}</h1><p className="sf-order-meta">{displayCustomer} <span aria-hidden="true">·</span> {displayDate(req.plannedDate)} <span className="status" data-state={order.status}>{statusNames[order.status]}</span></p>
      </div>
      {!sample && <AssistantLauncher demo={demo} modeLabel={order.mode === "video_editing" ? "视频剪辑" : "通用服务"} orderId={order.id} caseKey={order.caseKey} />}
    </div>
    <nav aria-label="订单阶段" className="sf-order-track">
      {stages.map((label, index) => <a key={label} className={`sf-track-item ${index < stage ? "sf-track-done" : ""}`} aria-current={index === stage ? "step" : undefined} href={`#sf-order-${index}`}>{index < stage ? <Check size={17} /> : <ArrowDownRight size={17} />}{label}</a>)}
    </nav>
    <div className="sf-order-next"><a href={`#sf-order-${stage}`}>{nextSteps[order.status]} <ArrowDownRight size={17} /></a>{message && <span className="status" role="status">{message}</span>}</div>
    <details className="sf-order-mobile-links"><summary className="button button-quiet">快速定位</summary><nav aria-label="订单内容">{stages.map((label, index) => <a href={`#sf-order-${index}`} className="button" key={label}>{label}</a>)}</nav></details>
    {error && <p className="field-error" role="alert" style={{ position: "sticky", top: 8, zIndex: 5 }}>{error}</p>}
    <Box id="sf-order-0" title="需求与原文" tag={sourceNames[order.analysisSource]}>
      <p>{req.scope || "待补服务范围"}</p>
      <p className="sf-muted">交付物 {req.deliverables.join("、") || "待补充"} · 客户预算 {req.budget || "未知"}{order.mode === "video_editing" && ` · 修改 ${req.revisions ?? "待确认"} 轮`}</p>
      {req.industryFields.map((item) => <span className="status" key={item.label}>{item.label} · {item.value}</span>)}
      <details open={!!highlight}><summary className="button button-quiet"><FileText size={16}/> 咨询原文</summary>
        <blockquote style={{ margin: "8px 0", whiteSpace: "pre-wrap", background: "#f6effc", padding: 12, borderRadius: 10, overflowWrap: "anywhere" }}>
          {evidencePos < 0 ? order.sourceText : <>{order.sourceText.slice(0, evidencePos)}<mark>{highlight}</mark>{order.sourceText.slice(evidencePos + highlight.length)}</>}
        </blockquote>
        {analysis?.evidence?.filter((item) => item.quote && order.sourceText.includes(item.quote)).map((item) => <button key={item.quote} className="button button-secondary" onClick={() => setHighlight(item.quote)}>{item.quote}</button>)}
      </details>
      {canEdit && <RequirementEditor key={order.updatedAt} order={order} busy={busy} submit={submit} />}
    </Box>
    <Box id="sf-order-1" title="规则报价" tag={active ? `已保存版本 ${active.version}` : undefined}>
      {order.mode === "general" ? <p>尚未配置此类服务的价格规则。可确认服务时长、交付数量及附加工作。</p> : <>
        {active && <div style={{ display: "grid", gap: 5 }}>{active.lines.map((line) => <div key={line.label} style={{ display: "flex", justifyContent: "space-between", gap: 12 }}><span>{line.label} × {line.quantity}</span><b>{money(line.totalCents)}</b></div>)}<h3>报价合计 {money(active.totalCents)}</h3></div>}
        {!active && !showQuote && <p className="sf-muted">确认需求后可计算报价。</p>}
        {showQuote && <div className="sf-order-quote">
          {quoteLines.map((line) => <div key={line.label} style={{ display: "flex", justifyContent: "space-between", gap: 12 }}><span>{line.label} × {line.quantity}</span><b>{money(line.totalCents)}</b></div>)}
          <b className="sf-order-total"><Ticket size={18} /> 系统计算 <strong>{quoteLines.length ? money(quoteLines.reduce((sum, line) => sum + line.totalCents, 0)) : "请核对金额"}</strong></b>
          <label>手动调整金额（元）<input className="field" type="number" step=".01" value={adjustment} onChange={(event) => setAdjustment(event.target.value)} /></label>
          <Confirm busy={busy || !quoteLines.length} label="保存报价" onAccept={(data) => submit("saveQuote", { confirmed: true, adjustmentCents, reason: field(data, "note"), expectedLines: quoteLines, confirmedAt: order.confirmed?.at })}>
            <p>确认后保存当前报价明细和规则快照。</p>{adjustmentCents !== 0 && <Input label="调整原因" name="note" required />}
          </Confirm>
        </div>}
        {order.quotes.length > 0 && <details><summary className="button button-quiet">历史报价</summary>{order.quotes.map((quote) => <p key={quote.version}>版本 {quote.version} · {money(quote.totalCents)} · {quote.invalidatedAt ? "范围变更，已失效" : displayDate(quote.at)}</p>)}</details>}
        {order.status === "pending_customer_confirmation" && !sample && <Confirm busy={busy} label="记录客户确认" onAccept={(data) => submit("confirmCustomer", { confirmed: true, note: field(data, "note"), quoteVersion: active?.version })}>
          <p>请核实客户在系统外接受了版本 {active?.version} 的报价。</p><Input label="客户确认记录" name="note" value={demo ? "林晓在系统外接受当前报价（模拟记录）。" : ""} long />
        </Confirm>}
      </>}
    </Box>
    <Box id="sf-order-2" title="执行任务与服务记录">
      {order.tasks.map((task) => <details key={task.id}><summary className="button button-quiet"><ClipboardList size={16}/>{task.title} · {taskStates[task.status]}</summary>
        <p>{task.description}</p>
        {canManageTasks && <Form onSave={(data) => void submit("editTask", { taskId: task.id, title: field(data, "title"), description: field(data, "description"), status: field(data, "status"), priority: field(data, "priority"), dueAt: field(data, "date") })}>
          <Input name="title" label="任务名称" value={task.title} required /><Input name="description" label="任务说明" value={task.description} long />
          <label>任务状态<select name="status" aria-label="任务状态" className="field" defaultValue={task.status}>{Object.entries(taskStates).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
          <label>优先级<select name="priority" className="field" defaultValue={task.priority}><option value="normal">普通</option><option value="high">高</option></select></label>
          <Input name="date" label="截止时间" value={task.dueAt} type="date" /><button className="button button-secondary" disabled={busy}>保存任务</button>
          <button type="button" className="button button-danger" disabled={busy} onClick={() => window.confirm(`删除「${task.title}」？`) && void submit("deleteTask", { taskId: task.id, confirmed: true })}>删除任务</button>
        </Form>}
      </details>)}
      {(canManageTasks || order.mode === "general" && !sample) && <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 11 }}>
        <button className="button button-primary" disabled={busy} onClick={() => generate("draftTasks", "live")}><Sparkles size={16}/> 生成任务草案</button>
        {order.mode === "video_editing" && <button className="button" disabled={busy} onClick={() => generate("draftTasks", "template")}>使用任务模板</button>}
        {canManageTasks && <button className="button" disabled={busy} onClick={() => { setTasks((old) => [...(old ?? []), { id: crypto.randomUUID(), title: "", description: "", dependsOn: [] }]); if (!tasks) setTaskSource("manual"); }}><Plus size={16}/> 手填任务</button>}
      </div>}
      {tasks && <div className="sf-stacked" style={{ marginBlock: 13 }}><span className="status">{sourceNames[taskSource]} · 待复核</span>
        {tasks.map((task, index) => <div key={task.id} className="sf-stacked"><label>任务 {index + 1}<input className="field" value={task.title} maxLength={150} onChange={(event) => setTasks(tasks.map((item) => item.id === task.id ? { ...item, title: event.target.value } : item))}/></label>
          <textarea className="field" aria-label={`任务 ${index + 1} 说明`} rows={2} value={task.description} onChange={(event) => setTasks(tasks.map((item) => item.id === task.id ? { ...item, description: event.target.value } : item))}/>
          <button className="button button-quiet" onClick={() => setTasks(tasks.filter((item) => item.id !== task.id).map((item) => ({ ...item, dependsOn: item.dependsOn.filter((id) => id !== task.id) })))}>移除草案项</button>
        </div>)}
        {canManageTasks && <button className="button button-primary" disabled={busy || !tasks.length || tasks.some((task) => !task.title.trim())} onClick={async () => {
          if (await submit("saveTasks", { items: tasks, source: taskSource, runId: taskRun, confirmed: true })) setTasks(null);
        }}>确认并保存任务</button>}
      </div>}
      {!sample && order.status === "confirmed" && <div style={{ marginBlock: 14 }}><Confirm busy={busy || !order.tasks.length} label="开始服务" onAccept={() => submit("startWork", { confirmed: true })}><p>本单会进入服务进行中。</p></Confirm></div>}
      {order.logs.map((log) => <div className="sf-panel" key={log.id} style={{ marginBlock: 7, background: "#f4fbf6" }}>
        <b>{displayDate(log.at)} · 服务记录</b><p style={{ margin: "5px 0" }}>{log.completed || log.deliverables}</p>{log.pending && <p style={{ margin: 0 }}>待确认 · {log.pending}</p>}
      </div>)}
      {canRecord && <details ref={logPanel}><summary className="button button-secondary"><Plus size={16}/> 新增服务记录</summary>
        <Form key={logRevision} onSave={async (data) => {
          const fields = Object.fromEntries(["completed", "pending", "feedback", "deliverables", "differences", "next"].map((key) => [key, field(data, key)]));
          if (await submit("addLog", fields)) {
            setMessage("服务记录已保存");
            setLogRevision((revision) => revision + 1);
            if (logPanel.current) logPanel.current.open = false;
          }
        }}>
          <Input name="completed" label="已完成内容" long /><Input name="pending" label="待确认事项" long />
          <Input name="feedback" label="客户反馈" /><Input name="deliverables" label="交付物说明" />
          <Input name="differences" label="与原需求的差异" /><Input name="next" label="下一步建议" />
          <button className="button button-primary" disabled={busy}>保存服务记录</button>
        </Form>
      </details>}
    </Box>
    <Box id="sf-order-3" title="交付、验收与回访" tag={order.status === "completed" ? "已完成" : undefined}>
      {deliveryRun && <p className="status">{sourceNames[deliverySource]} · 草案待复核</p>}
      {!sample && canRecord && <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
        <button className="button button-primary" disabled={busy || !order.logs.length} onClick={() => generate("draftDelivery", "live")}><Sparkles size={16}/> 生成交付草案</button>
        <button className="button" disabled={busy || !order.logs.length} onClick={() => generate("draftDelivery", "template")}>使用交付模板</button>
        {!order.logs.length && <span className="sf-muted">添加服务记录后可生成。</span>}
      </div>}
      {(canRecord || order.delivery) && <div className="sf-stacked">
        <label>交付摘要<textarea className="field" aria-label="交付摘要" rows={4} value={delivery} readOnly={!canRecord} onChange={(event) => setDelivery(event.target.value)} /></label>
        {delivery && <button type="button" className="button button-quiet" onClick={() => copy(delivery)}>复制交付摘要</button>}
        {canRecord && <Confirm busy={busy || !order.logs.length || !delivery.trim()} label="保存交付摘要" onAccept={() => submit("saveDelivery", { text: delivery, source: deliverySource, runId: deliveryRun, confirmed: true })}><p>确认交付摘要来自本单服务记录。保存后进入待验收。</p></Confirm>}
      </div>}
      {(canRecord || order.followup || !sample && order.status === "completed") && <div className="sf-stacked" style={{ marginTop: 17 }}>
        <label>回访草案<textarea className="field" aria-label="回访草案" rows={4} value={followup} readOnly={sample} onChange={(event) => setFollowup(event.target.value)} /></label>
        {followup && <button className="button button-quiet" onClick={() => copy(followup)}>复制回访草案</button>}
        {!sample && <><label>回访提示日期（选填）<input className="field" type="date" value={draftDate} onChange={(event) => setDraftDate(event.target.value)} /></label>
          <button className="button button-secondary" disabled={busy || !followup.trim()} onClick={() => submit("saveFollowup", { text: followup, source: deliverySource, runId: deliveryRun, dueAt: draftDate })}>保存回访草案</button></>}
      </div>}
      {order.acceptance && <p style={{ marginTop: 12 }}><BadgeCheck size={18} /> 系统外验收 · {order.acceptance}</p>}
      {order.status === "pending_acceptance" && !sample && <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
        <Confirm busy={busy} label="记录验收" onAccept={(data) => submit("accept", { confirmed: true, note: field(data, "note") })}><Input label="系统外验收结论" name="note" value={demo ? "林晓确认片尾品牌与成片，验收通过（模拟记录）。" : ""} long required /></Confirm>
        <Confirm busy={busy || !order.acceptance || !order.followup} label="确认结项" onAccept={() => submit("complete", { confirmed: true })}><p>确认后，本单会标记为已完成。</p></Confirm>
        <Confirm busy={busy} label="退回修改" onAccept={(data) => submit("reopen", { confirmed: true, note: field(data, "note") })}><Input name="note" label="修改原因" long required /></Confirm>
      </div>}
    </Box>
    <Box id="sf-order-events" title="订单记录"><ol>{order.events.map((event) => <li key={event.id}><b>{event.action}</b> · {statusNames[event.next]} · {displayDate(event.at)} · {event.by}{event.note && ` · ${event.note}`}</li>)}</ol>
      {!sample && !["completed", "cancelled"].includes(order.status) && <Confirm busy={busy} label="取消订单" onAccept={(data) => submit("cancel", { confirmed: true, note: field(data, "note") })}><Input name="note" label="取消原因" long required /></Confirm>}
    </Box>
  </article>;
}
