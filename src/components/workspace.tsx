"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft, ArrowRight, BadgeCheck, ChevronDown, Clapperboard, ClipboardList, FolderOpen, House,
  LayoutDashboard, LogOut, RotateCcw, Search, Settings2, Sparkles, Ticket, UserRound, Users, X,
} from "lucide-react";
import Intake from "./intake";
import OrderDetail from "./order-detail";
import type { CaseKey } from "@/lib/cases";
import { activeQuote, displayDate, money, statusNames, taskStates, type Customer, type Order, type Status, type WorkspaceData } from "@/lib/domain";
import "./workspace.css";

const views = [
  { id: "overview", text: "经营总览", icon: LayoutDashboard },
  { id: "intake", text: "AI 接单", icon: Sparkles },
  { id: "orders", text: "订单中心", icon: ClipboardList },
  { id: "customers", text: "客户中心", icon: Users },
  { id: "settings", text: "计价规则", icon: Settings2 },
];
const baseFor = (demo: boolean) => demo ? "/demo" : "/app";
const orderLink = (base: string, id: string) => `${base}?view=orders&id=${id}`;
function StatusTag({ status }: { status: Status }) {
  return <span className="status" data-state={status}><span className="sf-status-dot" aria-hidden="true" /> {statusNames[status]}</span>;
}

async function getData<T>(area: string, id?: string): Promise<T> {
  const response = await fetch(`/api/workspace?area=${area}${id ? `&id=${encodeURIComponent(id)}` : ""}`, { cache: "no-store" });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "无法加载工作区。");
  return result;
}
async function sendData<T>(area: string, action: string, data: object): Promise<T> {
  const response = await fetch("/api/workspace", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ area, action, data, requestId: crypto.randomUUID() }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "保存失败，请重试。");
  return result;
}

export default function Workspace({ demo, view: current, orderId, initialCase, initialStatus }: {
  demo: boolean; view: string; orderId?: string; initialCase?: CaseKey; initialStatus?: string;
}) {
  const router = useRouter();
  const view = views.some((entry) => entry.id === current) ? current : "overview";
  const area = demo ? "demo" : "app";
  const base = baseFor(demo);
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [sample, setSample] = useState<Order | null>(null);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState(false);
  const [revision, refresh] = useState(0);
  const [loadedKey, setLoadedKey] = useState("");
  const fetchKey = `${area}:${view}:${orderId ?? ""}:${revision}`;

  useEffect(() => {
    let latest = true;
    getData<WorkspaceData>(area).then(async (result) => {
      if (!latest) return;
      setData(result);
      setLoadError("");
      if (demo && orderId === "completed-example") {
        const extra = await getData<{ order: Order }>(area, orderId);
        if (latest) setSample(extra.order);
      }
      if (latest) setLoadedKey(fetchKey);
    }).catch((error: Error) => {
      if (latest) {
        setLoadError(error.message);
        setLoadedKey(fetchKey);
      }
    });
    return () => { latest = false; };
  }, [area, demo, orderId, fetchKey]);

  const reset = async () => {
    if (busy || !window.confirm("清除本会话的示例订单、客户和草案？正式工作区和其他访客的示例不会受影响。")) return;
    setBusy(true);
    try {
      setData(await sendData<WorkspaceData>(area, "resetDemo", { confirmed: true }));
      refresh((value) => value + 1);
      router.replace("/demo");
    } catch (error) {
      setLoadError((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const updateOrder = useCallback((order: Order) => {
    setData((old) => old && { ...old, orders: old.orders.map((candidate) => candidate.id === order.id ? order : candidate) });
  }, []);
  const updateCustomer = (customer: Customer) => {
    setData((old) => old && { ...old, customers: [customer, ...old.customers.filter((candidate) => candidate.id !== customer.id)] });
  };
  const logout = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"action":"logout"}' });
      if (!response.ok) throw new Error("暂时无法退出，请重试。");
      router.push("/login");
      router.refresh();
    } catch (error) {
      setLoadError((error as Error).message);
      setBusy(false);
    }
  };

  const order = orderId === "completed-example" && demo ? sample : data?.orders.find((item) => item.id === orderId);
  return (
    <div className="sf-workspace">
      <a href="#workspace-content" className="sf-skip">跳到工作区内容</a>
      <header className="sf-work-header">
        <Link className="sf-brand" href="/"><span><Clapperboard size={19} /></span>SoloFlow <b>AI</b></Link>
        <div className="sf-work-head-actions">
          <span className="sf-account-chip"><span aria-hidden="true" /> {demo ? "免登录示例" : data?.name || "正式工作区"}</span>
          <button className="button sf-work-menu" type="button" onClick={() => setOpened(!opened)} aria-expanded={opened} aria-controls="workspace-navigation">菜单 <ChevronDown size={16} /></button>
          <Link href="/" className="button button-quiet sf-work-home"><House size={17} /> 首页</Link>
        </div>
      </header>
      <div className="sf-work-layout">
        <aside className={`sf-sidebar ${opened ? "sf-sidebar-open" : ""}`} id="workspace-navigation">
          <div className="sf-sidebar-label">我的工作区</div>
          <nav aria-label="工作区">
            {views.map(({ id, text, icon: Icon }) => (
              <Link className="sf-work-nav" key={id} href={`${base}?view=${id}`} onClick={() => setOpened(false)} aria-current={view === id ? "page" : undefined}>
                <Icon size={19} /> <span>{text}</span>{view === id && <span className="sf-work-nav-dot" aria-hidden="true" />}
              </Link>
            ))}
          </nav>
          {demo ? <div className="sf-sidebar-example">
            <div className="sf-sidebar-example-icon"><BadgeCheck size={19} /></div>
            <strong>视频剪辑 · 已完成示例</strong>
            <p>回顾同一案例的交付、验收与回访。</p>
            <Link href={orderLink(base, "completed-example")} onClick={() => setOpened(false)}>打开已完成示例 <ArrowRight size={15} /></Link>
          </div> : null}
          <div className="sf-sidebar-end">
            {demo
              ? <button type="button" className="button button-quiet" onClick={reset} disabled={busy || !data}><RotateCcw size={17} /> 重置示例</button>
              : <button type="button" className="button button-quiet" onClick={logout} disabled={busy}><LogOut size={17} /> 退出登录</button>}
          </div>
        </aside>
        <main id="workspace-content" className="sf-work-content">
          {demo && <div className="sf-demo-strip"><span><Ticket size={17} /><b>虚构资料</b> · 请勿输入真实隐私</span><span>保存 14 天，过期后清理</span><Link href={orderLink(base, "completed-example")}>已完成示例 <ArrowRight size={14} /></Link></div>}
          {loadError && <div className="sf-panel"><p className="field-error" role="alert">{loadError}</p><button className="button" onClick={() => refresh((value) => value + 1)}>重新加载</button></div>}
          {!data && !loadError && <div className="sf-panel sf-empty" role="status">正在准备你的工作区…</div>}
          {data && view === "intake" && <Intake key={`${initialCase || "none"}-${revision}`} demo={demo} initialCase={initialCase} />}
          {data && view === "overview" && <Overview data={data} base={base} />}
          {data && view === "orders" && !orderId && <OrderList key={initialStatus || "all"} data={data} base={base} initialStatus={initialStatus} />}
          {data && view === "orders" && orderId && <>
            <Link className="button button-quiet sf-back" href={`${base}?view=orders`}><ArrowLeft size={15} /> 返回订单中心</Link>
            {order
              ? <OrderDetail key={order.id} order={order} customers={data.customers} rules={data.rules} demo={demo} onChange={updateOrder} />
              : <div className="sf-panel sf-empty" role="status">{loadedKey !== fetchKey ? "正在载入订单…" : "本工作区没有这笔订单。"}</div>}
          </>}
          {data && view === "customers" && <Customers data={data} area={area} base={base} onSaved={updateCustomer} />}
          {data && view === "settings" && <Rules data={data} area={area} onSaved={(rules) => setData({ ...data, rules })} />}
        </main>
      </div>
    </div>
  );
}

function Overview({ data, base }: { data: WorkspaceData; base: string }) {
  const groups: Array<{ label: string; statuses: Status[]; style: string; icon: typeof Ticket }> = [
    { label: "待补充信息", statuses: ["needs_information", "new_inquiry"], style: "peach", icon: Sparkles },
    { label: "待报价 / 确认", statuses: ["pending_quote", "pending_customer_confirmation"], style: "lilac", icon: Ticket },
    { label: "进行中订单", statuses: ["confirmed", "in_progress"], style: "mint", icon: ClipboardList },
    { label: "待验收 / 跟进", statuses: ["pending_acceptance"], style: "yellow", icon: BadgeCheck },
  ];
  const tasks = data.orders.flatMap((order) => ["confirmed", "in_progress", "pending_acceptance"].includes(order.status)
    ? order.tasks.filter((task) => !["done", "optional"].includes(task.status)).map((task) => ({ ...task, order })) : []);
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai", dateStyle: "short" }).format(new Date());
  const due = tasks.filter((task) => task.dueAt && task.dueAt <= today);
  const followups = data.orders.filter((order) => order.followup && order.status !== "cancelled");
  return (
    <>
      <div className="sf-work-title"><div><p className="eyebrow">经营总览</p><h1>每一单，都有下一步</h1></div><Link className="button button-primary" href={`${base}?view=intake`}><Sparkles size={18} /> 处理新咨询</Link></div>
      <div className="sf-stat-grid">
        {groups.map(({ label, statuses, style, icon: Icon }) => <Link className={`sf-stat sf-${style}`} href={`${base}?view=orders&status=${style === "yellow" ? "acceptance_followup" : statuses.join(",")}`} key={label}>
          <Icon size={22} /><b>{data.orders.filter((order) => statuses.includes(order.status)).length + (style === "yellow" ? followups.filter((order) => order.status === "completed").length : 0)}</b><span>{label}</span><ArrowRight size={16} />
        </Link>)}
      </div>
      <div className="sf-overview-grid">
        <section className="sf-panel"><div className="sf-panel-head"><h2>最近订单</h2><Link href={`${base}?view=orders`}>全部订单 <ArrowRight size={15} /></Link></div>
          {data.orders.length ? <div className="sf-overview-list">{data.orders.slice(0, 5).map((order) => <Link href={orderLink(base, order.id)} key={order.id}><b>{order.requirements.serviceType || "未命名服务"}</b><span>{order.requirements.customerName || "客户待补充"}</span><StatusTag status={order.status} /></Link>)}</div>
            : <div className="sf-empty"><FolderOpen size={32} /><p>第一笔订单可以从一段客户咨询开始。</p><Link className="button button-secondary" href={`${base}?view=intake`}>前往接单台 <ArrowRight size={16} /></Link></div>}
        </section>
        <section className="sf-panel"><div className="sf-panel-head"><h2>今日待办</h2><span className="status">{due.length}</span></div>
          {due.length ? <div className="sf-overview-list">{due.slice(0, 8).map((task) => <Link key={`${task.order.id}-${task.id}`} href={orderLink(base, task.order.id)}><b>{task.title}</b><span>{taskStates[task.status]} · {displayDate(task.dueAt)}</span></Link>)}</div>
            : <p className="sf-muted">今天没有到期任务{tasks.length ? `，另有 ${tasks.length} 项未完成。` : "。"}</p>}
          <div className="sf-panel-head sf-follow-head"><h2>回访草案</h2><span className="status">{followups.length}</span></div>
          {followups.length ? <div className="sf-overview-list">{followups.slice(0, 4).map((order) => <Link key={order.id} href={orderLink(base, order.id)}><b>{order.requirements.customerName || order.requirements.serviceType}</b><span>{order.followup?.dueAt ? displayDate(order.followup.dueAt) : "待跟进"}</span></Link>)}</div>
            : <p className="sf-muted">交付后可以将回访草案留在这里。</p>}
        </section>
      </div>
    </>
  );
}

function OrderList({ data, base, initialStatus }: { data: WorkspaceData; base: string; initialStatus?: string }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState(initialStatus || "");
  const [service, setService] = useState("");
  const services = [...new Set(data.orders.map((order) => order.requirements.serviceType).filter(Boolean))];
  const filtered = data.orders.filter((order) => {
    const name = data.customers.find((customer) => customer.id === order.customerId)?.name || order.requirements.customerName;
    const text = `${order.number} ${name} ${order.requirements.serviceType} ${order.requirements.scope}`.toLowerCase();
    const grouped = status === "acceptance_followup" && (order.status === "pending_acceptance" || order.status === "completed" && order.followup);
    return (!status || status.split(",").includes(order.status) || grouped)
      && (!service || service === order.requirements.serviceType) && text.includes(query.trim().toLowerCase());
  });
  const reset = () => { setStatus(""); setQuery(""); setService(""); };
  return <>
    <div className="sf-work-title"><div><p className="eyebrow">订单中心</p><h1>服务订单</h1></div><Link className="button button-primary" href={`${base}?view=intake`}>处理新咨询 <ArrowRight size={17} /></Link></div>
    <section className="sf-panel sf-order-table">
      <div className="sf-list-filters">
        <label className="sf-search"><Search size={18} /><span className="sr-only">搜索订单</span><input className="field" placeholder="订单号、客户或服务" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <label><span className="sr-only">按状态筛选</span><select className="field" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">全部状态</option>{status.includes(",") && <option value={status}>总览状态分组</option>}<option value="acceptance_followup">待验收 / 跟进</option>{Object.entries(statusNames).map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>
        <label><span className="sr-only">按服务筛选</span><select className="field" value={service} onChange={(event) => setService(event.target.value)}><option value="">全部服务</option>{services.map((name) => <option key={name}>{name}</option>)}</select></label>
      </div>
      {!filtered.length ? <div className="sf-empty"><FolderOpen size={34} /><p>{data.orders.length ? "没有符合条件的订单。" : "还没有订单。"}</p>{data.orders.length ? <button className="button button-secondary" onClick={reset}>清空筛选</button> : <Link className="button button-secondary" href={`${base}?view=intake`}>创建第一笔订单</Link>}</div> :
        <><table><thead><tr>{["订单编号", "客户", "服务", "金额", "状态", "关键日期", "下一步"].map((text) => <th key={text}>{text}</th>)}</tr></thead><tbody>{filtered.map((order) => {
          const quote = activeQuote(order);
          const customer = data.customers.find((candidate) => candidate.id === order.customerId)?.name || order.requirements.customerName;
          return <tr key={order.id}><td><Link href={orderLink(base, order.id)}>{order.number}</Link></td><td>{customer || "待补充"}</td><td>{order.requirements.serviceType || "待补充"}</td><td>{quote ? money(quote.totalCents) : "待报价"}</td><td><StatusTag status={order.status} /></td><td>{displayDate(order.requirements.plannedDate || order.createdAt)}</td><td><Link href={orderLink(base, order.id)} aria-label={`查看订单 ${order.number}`}>打开 <ArrowRight size={15} /></Link></td></tr>;
        })}</tbody></table>
        <div className="sf-mobile-orders">{filtered.map((order) => {
          const quote = activeQuote(order);
          const customer = data.customers.find((candidate) => candidate.id === order.customerId)?.name || order.requirements.customerName;
          return <Link href={orderLink(base, order.id)} key={order.id}><div><b>{order.requirements.serviceType || "未命名服务"}</b><span>{customer || "待补充客户"} · {order.number}</span></div><div><StatusTag status={order.status} /><b>{quote ? money(quote.totalCents) : "待报价"}</b></div><span>查看订单 <ArrowRight size={14} /></span></Link>;
        })}</div></>}
    </section>
  </>;
}

function Customers({ data, area, base, onSaved }: { data: WorkspaceData; area: string; base: string; onSaved: (value: Customer) => void }) {
  const [selected, setSelected] = useState<Customer | "new" | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const customer = selected && selected !== "new" ? selected : null;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError("");
    try {
      const result = await sendData<{ customer: Customer }>(area, "saveCustomer", { ...fields, id: customer?.id });
      onSaved(result.customer);
      setSelected(result.customer);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setPending(false);
    }
  }
  const open = (customer: Customer | "new" | null) => { setError(""); setSelected(customer); };
  const current = selected === "new" ? null : selected;
  return <>
    <div className="sf-work-title"><div><p className="eyebrow">客户中心</p><h1>我的客户</h1></div><button className="button button-primary" onClick={() => open("new")}>新增客户 <UserRound size={17} /></button></div>
    <div className="sf-overview-grid">
      <section className="sf-panel"><div className="sf-panel-head"><h2>客户档案</h2><span className="status">{data.customers.length}</span></div>
        {data.customers.length ? <div className="sf-customer-list">{data.customers.map((customer) => <button type="button" key={customer.id} className="sf-customer-row" onClick={() => open(customer)}>
          <span className="sf-customer-icon"><UserRound size={19} /></span><span><b>{customer.name}</b><small>最近记录 {displayDate(customer.updatedAt)}</small></span><ArrowRight size={17} />
        </button>)}</div> : <div className="sf-empty">创建客户档案，或从接单台建立关联。</div>}
      </section>
      <section className="sf-panel">{selected ? <>
        <div className="sf-panel-head"><h2>{current ? "编辑客户" : "新客户"}</h2><button className="button button-quiet" onClick={() => open(null)} aria-label="关闭客户资料"><X size={17} /></button></div>
        <form className="sf-stacked" key={current?.id || "new"} onSubmit={save}>
          <label>客户名称<input className="field" name="name" required maxLength={120} defaultValue={current?.name} /></label>
          <label>联系方式（选填）<input className="field" name="contact" maxLength={500} defaultValue={current?.contact} /></label>
          <label>备注（选填）<textarea className="field" name="notes" rows={3} maxLength={3000} defaultValue={current?.notes} /></label>
          {error && <p className="field-error" role="alert">{error}</p>}
          <button className="button button-primary" disabled={pending}>{pending ? "保存中…" : "保存客户"}</button>
        </form>
        {current && <><h3 className="sf-follow-head">历史订单</h3><div className="sf-overview-list">{data.orders.filter((order) => order.customerId === current.id).map((order) => <Link key={order.id} href={orderLink(base, order.id)}><b>{order.requirements.serviceType || order.number}</b><StatusTag status={order.status} /></Link>)}</div></>}
      </> : <div className="sf-empty"><UserRound size={30} />选择客户查看或编辑资料。</div>}</section>
    </div>
  </>;
}

function Rules({ data, area, onSaved }: { data: WorkspaceData; area: string; onSaved: (rules: WorkspaceData["rules"]) => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const fields = [["base", "基础视频剪辑"], ["subtitles", "字幕制作"], ["music", "配乐处理"], ["rush", "加急处理"], ["revision", "额外一轮修改"]] as const;
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!window.confirm("修改后的服务价格用于之后生成的报价。确认保存？")) return;
    const form = new FormData(event.currentTarget);
    const rules = Object.fromEntries(fields.map(([key]) => [key, Math.round(Number(form.get(key)) * 100)]));
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const response = await sendData<{ rules: WorkspaceData["rules"] }>(area, "saveRules", { ...rules, includedRevisions: Number(form.get("includedRevisions")) });
      onSaved(response.rules);
      setMessage("当前规则已保存。");
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <>
    <div className="sf-work-title"><div><p className="eyebrow">计价规则</p><h1>剪辑服务价格</h1></div></div>
    <section className="sf-panel sf-rules"><p className="sf-muted">每次确认报价时，系统保存当时的项目、价格和金额。其他服务可以先整理需求和联系客户。</p>
      <form className="sf-stacked" onSubmit={save}>
        {fields.map(([key, label]) => <label key={key}>{label}（元）<input className="field" type="number" min="0" max="100000" step="0.01" required name={key} defaultValue={data.rules[key] / 100} /></label>)}
        <label>基价内包含的修改轮数<input className="field" type="number" min="0" max="100" step="1" required name="includedRevisions" defaultValue={data.rules.includedRevisions} /></label>
        {error && <p className="field-error" role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
        <button className="button button-primary" disabled={busy}>保存价格规则</button>
      </form>
    </section>
  </>;
}
