"use client";

import {
  AlertCircle, ArrowRight, Camera, Check, Clipboard, ClipboardList, FileText, Film, GraduationCap, Info,
  Link2, PenLine, Play, Plus, Sparkles, X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { DEMO_CASES, SIMULATED_REPLY, simulatedFriday, type CaseKey } from "@/lib/cases";
import type { AnalysisOutput as Analysis } from "@/lib/ai-model";
import type { Mode as ServiceMode, Requirements } from "@/lib/domain";
import { AssistantLauncher } from "./assistant";
import "./intake.css";

type SelectedMode = ServiceMode | "auto";
type IndustryField = Requirements["industryFields"][number];
type Evidence = { field: string; quote: string };
type DraftSource = "live" | "replay" | "manual";

const caseKeys: CaseKey[] = ["editing", "photo", "tutor", "general"];
const caseIcons = { editing: Film, photo: Camera, tutor: GraduationCap, general: Plus };
const sourceLabels: Record<DraftSource, string> = { live: "实时 AI", replay: "示例回放", manual: "手工录入" };
const evidenceLabels: Record<string, string> = {
  customer_name: "客户",
  service_type: "服务项目",
  service_description: "服务范围",
  requested_time: "期望时间",
  location: "地点",
  budget: "客户预算",
  deliverables: "交付物",
  constraints: "约束",
  materials_status: "客户提供资料",
  revision_expectation: "修改次数",
};

function emptyRequirements(mode: ServiceMode): Requirements {
  return {
    customerName: "",
    serviceType: mode === "video_editing" ? "视频剪辑" : "",
    scope: "",
    deliverables: [],
    requestedTime: "",
    plannedDate: "",
    location: "",
    budget: "",
    materials: "",
    revisions: null,
    constraints: [],
    options: { subtitles: false, music: false, rush: false },
    industryFields: [],
  };
}

function stringValue(value: string | number | null | undefined) {
  return value == null ? "" : String(value);
}

function draftRequirements(result: Analysis, text: string, mode: ServiceMode): Requirements {
  const revisionSource = result.revision_expectation?.trim() ?? "";
  const numericRevisions = /^\d{1,2}$/.test(revisionSource) ? Number(revisionSource) : null;
  return {
    ...emptyRequirements(mode),
    customerName: result.customer_name ?? "",
    serviceType: result.service_type ?? "",
    scope: result.service_description ?? "",
    deliverables: result.deliverables ?? [],
    requestedTime: result.requested_time ?? "",
    location: result.location ?? "",
    budget: stringValue(result.budget),
    materials: result.materials_status ?? "",
    revisions: numericRevisions,
    industryFields: (result.industry_fields ?? []).map(({ label, value, evidence }) => ({
      label,
      value,
      evidence: evidence && text.includes(evidence) ? evidence : undefined,
    })),
    constraints: result.constraints ?? [],
  };
}

function Field({ name, children, wide }: { name: string; children: ReactNode; wide?: boolean }) {
  return <label className={`sf-req-field${wide ? " sf-req-wide" : ""}`}><span>{name}</span>{children}</label>;
}

function entries(value: string) {
  return value.split("\n");
}

function cleanEntries(values: string[]) {
  return values.map((value) => value.trim()).filter(Boolean);
}

function checkedDraft(draft: Requirements): Requirements {
  return {
    ...draft,
    customerName: draft.customerName.trim(),
    serviceType: draft.serviceType.trim(),
    scope: draft.scope.trim(),
    deliverables: cleanEntries(draft.deliverables),
    constraints: cleanEntries(draft.constraints),
    industryFields: draft.industryFields
      .filter(({ label, value }) => label.trim() && value.trim())
      .map(({ label, value, evidence }) => ({ label: label.trim(), value: value.trim(), evidence })),
  };
}

export function Intake({ demo, initialCase = demo ? "editing" : "general" }: { demo: boolean; initialCase?: CaseKey }) {
  const router = useRouter();
  const start = caseKeys.includes(initialCase) ? initialCase : "general";
  const [caseKey, setCaseKey] = useState<CaseKey>(start);
  const [selection, setSelection] = useState<SelectedMode>(demo ? DEMO_CASES[start].mode : "auto");
  const [text, setText] = useState<string>(demo ? DEMO_CASES[start].text : "");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [mode, setMode] = useState<ServiceMode>(selection === "auto" ? "general" : selection);
  const [draft, setDraft] = useState<Requirements>(emptyRequirements(mode));
  const [provenance, setProvenance] = useState<DraftSource | null>(null);
  const [runId, setRunId] = useState<string | undefined>();
  const [analyzedText, setAnalyzedText] = useState("");
  const [evidence, setEvidence] = useState<Evidence | null>(null);
  const [working, setWorking] = useState<DraftSource | null>(null);
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [usedSimulation, setUsedSimulation] = useState(false);
  const [editedDraft, setEditedDraft] = useState(false);
  const [clarifications, setClarifications] = useState("");
  const [copied, setCopied] = useState("");
  const [nextCase, setNextCase] = useState<CaseKey | null>(null);
  const source = useRef<HTMLTextAreaElement>(null);
  const confirm = useRef<HTMLDialogElement>(null);
  const analysisRequest = useRef<AbortController | null>(null);
  const savingRequest = useRef(false);
  const saveOperation = useRef<{ signature: string; id: string } | null>(null);
  const effectiveCase = DEMO_CASES[caseKey];
  const canReplay = demo && caseKey !== "general" && text === effectiveCase.text;
  const stale = provenance !== null && text !== analyzedText;
  const mismatch = selection === "video_editing" && analysis?.suggested_mode === "general" && !stale;
  const validEvidence = stale ? [] : (analysis?.evidence ?? [])
    .filter((item) => item.quote && text.includes(item.quote));
  const completeCore = Boolean(draft.customerName.trim() && draft.serviceType.trim()
    && draft.scope.trim() && draft.deliverables.some((item) => item.trim()) && draft.plannedDate
    && (mode === "general" || draft.revisions !== null) && (!mismatch || reviewed));

  useEffect(() => () => analysisRequest.current?.abort(), []);

  function stopAnalysis() {
    analysisRequest.current?.abort();
    analysisRequest.current = null;
    setWorking(null);
  }

  function beginCase(key: CaseKey) {
    stopAnalysis();
    const next = DEMO_CASES[key];
    setCaseKey(key);
    setSelection(next.mode);
    setMode(next.mode);
    setText(next.text);
    setAnalysis(null);
    setDraft(emptyRequirements(next.mode));
    setProvenance(null);
    setRunId(undefined);
    setEvidence(null);
    setError("");
    setSaveError("");
    setReviewed(false);
    setUsedSimulation(false);
    setEditedDraft(false);
    setClarifications("");
    setCopied("");
    confirm.current?.close();
    setNextCase(null);
    requestAnimationFrame(() => source.current?.focus());
  }

  function selectCase(key: CaseKey) {
    const initialText = demo ? effectiveCase.text : "";
    if (text !== initialText || editedDraft) {
      setNextCase(key);
      confirm.current?.showModal();
      return;
    }
    if (key === caseKey) {
      source.current?.focus();
      return;
    }
    beginCase(key);
  }

  function replaceText(value: string) {
    stopAnalysis();
    setText(value);
    setEvidence(null);
    setError("");
    setSaveError("");
    setReviewed(false);
  }

  function changeSelection(value: SelectedMode) {
    stopAnalysis();
    setSelection(value);
    setMode(value === "auto" ? (analysis?.suggested_mode ?? "general") : value);
    setReviewed(false);
    setError("");
    setSaveError("");
  }

  async function analyze(which: "live" | "replay") {
    if (analysisRequest.current || savingRequest.current) return;
    if (!text.trim() || text.length > 6000) {
      setError(!text.trim() ? "请先粘贴一段客户咨询。" : "咨询超过 6,000 字。请保留与本单有关的片段再分析。");
      source.current?.focus();
      return;
    }
    if (which === "replay" && !canReplay) return;
    const controller = new AbortController();
    analysisRequest.current = controller;
    setWorking(which);
    setError("");
    setSaveError("");
    try {
      const response = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ area: demo ? "demo" : "app", task: "analyzeInquiry", text, mode: selection, source: which, caseKey }),
        signal: controller.signal,
      });
      const payload = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok || !payload.result) throw new Error(payload.error || "没有收到可用的分析结果。请重试或手填。");
      const result: Analysis = payload.result;
      const activeMode = selection === "auto"
        ? (result.suggested_mode === "video_editing" ? "video_editing" : "general")
        : selection;
      setMode(activeMode);
      setAnalysis(result);
      setDraft(draftRequirements(result, text, activeMode));
      setAnalyzedText(text);
      setProvenance(which);
      setRunId(payload.runId);
      setEvidence(null);
      setReviewed(false);
      setUsedSimulation(false);
      setEditedDraft(false);
      setClarifications(result.clarifying_questions.join("\n"));
      setCopied("");
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof Error ? failure.message : "连接失败，请重试或手填。");
      }
    } finally {
      if (analysisRequest.current === controller) {
        analysisRequest.current = null;
        setWorking(null);
      }
    }
  }

  function manual() {
    if (provenance && !stale) {
      document.getElementById("sf-customer-input")?.focus();
      return;
    }
    stopAnalysis();
    setProvenance("manual");
    setAnalysis(null);
    setRunId(undefined);
    setAnalyzedText(text);
    setEvidence(null);
    setError("");
    setSaveError("");
    requestAnimationFrame(() => document.getElementById("sf-customer-input")?.focus());
  }

  function showEvidence(item: Evidence) {
    const start = text.indexOf(item.quote);
    if (start < 0) return;
    setEvidence(item);
    source.current?.focus();
    source.current?.setSelectionRange(start, start + item.quote.length);
  }

  function edit<K extends keyof Requirements>(key: K, value: Requirements[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setEditedDraft(true);
    setSaveError("");
  }

  async function copyClarifications() {
    try {
      await navigator.clipboard.writeText(clarifications.trim());
      setCopied("澄清草案已复制");
    } catch {
      setCopied("可以选中草案文字手工复制");
    }
  }

  function editIndustry(index: number, patch: Partial<IndustryField>) {
    edit("industryFields", draft.industryFields.map((item, position) => {
      if (position !== index) return item;
      return { ...item, ...patch, evidence: undefined };
    }));
  }

  function addSimulation() {
    setDraft((current) => ({
      ...current,
      customerName: "林晓",
      serviceType: "视频剪辑",
      scope: "约 2 分钟产品宣传视频，抖音竖屏发布，不做封面。",
      deliverables: ["1 条约 2 分钟抖音竖屏产品宣传视频", "字幕与背景音乐"],
      plannedDate: simulatedFriday(),
      revisions: 1,
      options: { subtitles: true, music: true, rush: true },
      constraints: [...new Set([...cleanEntries(current.constraints), "抖音竖屏", "不做封面", "按加急安排"])],
    }));
    setUsedSimulation(true);
    setEditedDraft(true);
    setSaveError("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRequest.current || stale) return;
    const requirements = checkedDraft(draft);
    if (mode === "general" && (!requirements.customerName || !requirements.serviceType)) {
      setSaveError("请填写客户名称和服务项目后保存。其余未确认信息可以稍后补充。");
      return;
    }
    if (!text.trim() || text.length > 6000) {
      setSaveError("请填写客户咨询原文，长度不超过 6,000 字。");
      source.current?.focus();
      return;
    }

    const data = {
      sourceText: text,
      mode,
      caseKey,
      requirements,
      aiRunId: runId,
      modeReviewed: Boolean(mismatch && reviewed),
    };
    const signature = JSON.stringify(data);
    const requestId = saveOperation.current?.signature === signature ? saveOperation.current.id : crypto.randomUUID();
    saveOperation.current = { signature, id: requestId };
    savingRequest.current = true;
    setSaving(true);
    setSaveError("");
    try {
      const response = await fetch("/api/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ area: demo ? "demo" : "app", action: "createOrder", data, requestId }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.order?.id) throw new Error(payload.error || "暂时无法保存。输入仍在，请重试。");
      router.push(`${demo ? "/demo" : "/app"}?view=orders&id=${encodeURIComponent(payload.order.id)}`);
      router.refresh();
    } catch (failure) {
      setSaveError(failure instanceof Error ? failure.message : "暂时无法保存。输入仍在，请重试。");
      savingRequest.current = false;
      setSaving(false);
    }
  }

  const showSimulation = demo && mode === "video_editing" && caseKey === "editing" && canReplay;
  const quotedIndex = evidence ? text.indexOf(evidence.quote) : -1;
  const caseModeLabel = demo && selection === effectiveCase.mode ? `${effectiveCase.title} · ${effectiveCase.label}`
    : mode === "video_editing" ? "视频剪辑 · 完整工作流" : "通用服务 · 整理与草稿";

  return (
    <section className="sf-intake">
      <header className="sf-intake-head">
        <div>
          <span className="sf-intake-kicker"><Sparkles size={15} aria-hidden="true" /> {caseModeLabel}</span>
          <h1>AI 接单台</h1>
          <p>从客户原话整理需求，核对后保存到同一笔订单。</p>
        </div>
        {provenance && <span className="sf-mini-status" role="status">{stale ? "待重新核对" : sourceLabels[provenance]}</span>}
      </header>

      {demo && (
        <div className="sf-intake-cases" aria-label="体验案例">
          {caseKeys.map((key) => {
            const item = DEMO_CASES[key];
            const Icon = caseIcons[key];
            return (
              <button key={key} type="button" className="sf-case" data-case={key} aria-pressed={caseKey === key} disabled={saving} onClick={() => selectCase(key)}>
                <span className="sf-case-icon"><Icon size={21} aria-hidden="true" /></span>
                <span><strong>{item.title}</strong><small>{item.label}</small></span>
              </button>
            );
          })}
        </div>
      )}

      <div className="sf-intake-grid">
        <section className="sf-intake-panel" aria-labelledby="sf-source-heading">
          <header className="sf-panel-top">
            <div>
              <span className="sf-stage-tag"><FileText size={15} aria-hidden="true" /> 客户对话</span>
              <h2 id="sf-source-heading">咨询原文</h2>
              <p>保留客户原话，核对时间、范围和交付约定。</p>
            </div>
            <AssistantLauncher
              demo={demo}
              consultation={text}
              modeLabel={caseModeLabel}
              caseKey={caseKey}
              suggestedPrompt={demo ? effectiveCase.suggestedQuestion : undefined}
            />
          </header>
          <form className="sf-source-form" onSubmit={(event) => { event.preventDefault(); void analyze("live"); }}>
            <label className="sf-source-field">
              <span>服务模式</span>
              <select value={selection} disabled={saving} onChange={(event) => changeSelection(event.target.value as SelectedMode)}>
                <option value="auto">自动识别</option>
                <option value="video_editing">视频剪辑 · 完整工作流</option>
                <option value="general">通用服务 · 整理与草稿</option>
              </select>
            </label>
            <label className="sf-source-field">
              <span>客户说了什么？</span>
              <textarea
                ref={source}
                className="sf-source-text"
                rows={6}
                value={text}
                readOnly={saving}
                onChange={(event) => replaceText(event.target.value)}
                placeholder="把客户关于服务范围、交付和时间的咨询粘贴到这里。"
                aria-describedby="sf-source-limit"
              />
            </label>
            <div className="sf-source-meta" id="sf-source-limit">
              <span><Info size={15} aria-hidden="true" /> {demo ? "本页案例为虚构，体验时请使用脱敏文本。" : "实时分析会把这段文字发给已配置的模型服务，请先去掉无关的个人信息。"}</span>
              <span className="sf-count">{text.length.toLocaleString()} / 6,000</span>
            </div>
            {evidence && quotedIndex >= 0 && (
              <div className="sf-source-trace" aria-live="polite">
                <b><Link2 size={14} aria-hidden="true" /> 证据定位 · {evidenceLabels[evidence.field] ?? evidence.field}</b>
                <q>
                  {quotedIndex > 12 && "…"}{text.slice(Math.max(0, quotedIndex - 12), quotedIndex)}
                  <mark>{evidence.quote}</mark>
                  {text.slice(quotedIndex + evidence.quote.length, quotedIndex + evidence.quote.length + 14)}
                  {quotedIndex + evidence.quote.length + 14 < text.length && "…"}
                </q>
              </div>
            )}
            <div className="sf-intake-actions">
              <button type="submit" className="button button-primary" disabled={working !== null || saving}>
                <Sparkles size={17} aria-hidden="true" /> {working === "live" ? "分析中…" : analysis && !stale ? "重新分析" : "分析咨询"}
              </button>
              {canReplay && (
                <button type="button" className="button button-secondary" disabled={working !== null || saving} onClick={() => analyze("replay")}>
                  <Play size={16} aria-hidden="true" /> {working === "replay" ? "加载回放…" : "示例回放"}
                </button>
              )}
              <button type="button" className="sf-subaction" onClick={manual} disabled={saving}>
                <PenLine size={15} aria-hidden="true" /> {stale ? "按新原文手填" : provenance ? "编辑字段" : "手工录入"}
              </button>
            </div>
            {working && <p className="sf-source-meta" role="status">正在整理需求，仍可修改上方咨询。</p>}
            {error && <p className="sf-inline-alert is-error" role="alert"><AlertCircle size={16} /> {error} 原文和已录入内容都已保留。</p>}
          </form>
        </section>

        <section className="sf-intake-panel" aria-labelledby="sf-result-heading">
          <header className="sf-panel-top">
            <div>
              <span className="sf-stage-tag"><ClipboardList size={15} aria-hidden="true" /> 经营者复核</span>
              <h2 id="sf-result-heading">需求核对</h2>
              <p>原文证据可回查，缺失项可留待补充。</p>
            </div>
            {provenance && <span className={`sf-mini-status${provenance === "manual" ? " is-operator" : ""}`}>{sourceLabels[provenance]}</span>}
          </header>
          {!provenance ? (
            <div className="sf-result-empty">
              <div>
                <span><ClipboardList size={24} aria-hidden="true" /></span>
                <h3>还没有需求草稿</h3>
                <p>分析后查看需求字段、原文证据和需要追问的事项。你也可以直接手填。</p>
              </div>
            </div>
          ) : (
            <form className="sf-result-body" onSubmit={save}>
              {stale && <p className="sf-inline-alert" role="status"><AlertCircle size={16} /> 原文已修改。请重新分析，或选择按新原文手填后保存。</p>}
              {mismatch && (
                <div className="sf-clarify">
                  <h3>建议切换到通用服务</h3>
                  <span>这段咨询可能与剪辑计价规则不匹配。</span>
                  <button type="button" className="sf-subaction" onClick={() => changeSelection("general")}>切换到通用服务</button>
                  <label className="sf-ask-optin"><input type="checkbox" checked={reviewed} onChange={(event) => setReviewed(event.target.checked)} />已复核，确认是视频剪辑服务</label>
                </div>
              )}
              {analysis && !stale && <p className="sf-result-summary">{analysis.summary}</p>}
              {validEvidence.length > 0 && (
                <div className="sf-evidence-list" aria-label="原文证据">
                  {validEvidence.map((item, index) => (
                    <button
                      key={index}
                      type="button"
                      className="sf-evidence-button"
                      aria-pressed={evidence === item}
                      onClick={() => showEvidence(item)}
                    >
                      <span>{index + 1}</span>{evidenceLabels[item.field] ?? item.field}
                    </button>
                  ))}
                </div>
              )}
              {analysis && !stale && validEvidence.length < analysis.evidence.length && (
                <p className="sf-inline-alert"><Info size={16} /> 有证据未找到逐字对应的原文，请手工核验相关字段。</p>
              )}
              {analysis && !stale && Boolean(analysis.clarifying_questions.length + analysis.missing_information.length + analysis.risk_flags.length) && (
                <div className="sf-clarify">
                  {analysis.missing_information.length > 0 && <div><h3>待补充</h3><ul>{analysis.missing_information.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
                  {analysis.risk_flags.length > 0 && <div><h3>需要留意</h3><ul>{analysis.risk_flags.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
                  {analysis.clarifying_questions.length > 0 && (
                    <div className="sf-clarify-copy">
                      <Field name="澄清问题草案">
                        <textarea value={clarifications} rows={3} onChange={(event) => {
                          setClarifications(event.target.value);
                          setEditedDraft(true);
                          setCopied("");
                        }} />
                      </Field>
                      <button className="sf-subaction" type="button" disabled={!clarifications.trim()} onClick={copyClarifications}><Clipboard size={15} /> 复制草案</button>
                      {copied && <span role="status">{copied}</span>}
                    </div>
                  )}
                </div>
              )}
              {showSimulation && (
                <div className="sf-simulated">
                  <p><strong>模拟客户补充</strong>　「{SIMULATED_REPLY}。」</p>
                  <button type="button" className="sf-subaction" onClick={addSimulation}>
                    {usedSimulation ? <Check size={16} /> : <ArrowRight size={16} />} {usedSimulation ? "已填入模拟补充，可继续编辑" : "填入模拟客户补充"}
                  </button>
                </div>
              )}
              <div className="sf-req-grid">
                <Field name="客户名称">
                  <input id="sf-customer-input" value={draft.customerName} maxLength={120} placeholder="填写客户名称" onChange={(event) => edit("customerName", event.target.value)} />
                </Field>
                <Field name="服务项目">
                  <input value={draft.serviceType} maxLength={120} placeholder="例如，活动摄影" onChange={(event) => edit("serviceType", event.target.value)} />
                </Field>
                <Field name="服务范围 / 目标" wide>
                  <textarea value={draft.scope} maxLength={3000} placeholder="填写商定的服务范围" onChange={(event) => edit("scope", event.target.value)} />
                </Field>
                <Field name="交付物（每行一项）" wide>
                  <textarea value={draft.deliverables.join("\n")} maxLength={2400} placeholder="填写商定的交付内容" onChange={(event) => edit("deliverables", entries(event.target.value))} />
                </Field>
                <Field name="期望时间原话">
                  <input value={draft.requestedTime} maxLength={200} placeholder="例如，这周" onChange={(event) => edit("requestedTime", event.target.value)} />
                </Field>
                <Field name={mode === "video_editing" ? "约定首版日期" : "约定时间"}>
                  <input type="date" value={draft.plannedDate} onChange={(event) => edit("plannedDate", event.target.value)} />
                </Field>
                <Field name="地点 / 线上方式">
                  <input value={draft.location} maxLength={240} placeholder="待确认" onChange={(event) => edit("location", event.target.value)} />
                </Field>
                <Field name="客户预算">
                  <input value={draft.budget} maxLength={200} placeholder="未知" onChange={(event) => edit("budget", event.target.value)} />
                </Field>
                <Field name={mode === "video_editing" ? "素材情况" : "客户提供资料"}>
                  <input value={draft.materials} maxLength={450} placeholder="待确认" onChange={(event) => edit("materials", event.target.value)} />
                </Field>
                {mode === "video_editing" && (
                  <Field name="已确认修改次数">
                    <input type="number" min={0} max={100} step={1} value={draft.revisions ?? ""} placeholder="待确认" onChange={(event) => edit("revisions", event.target.value === "" ? null : Number(event.target.value))} />
                  </Field>
                )}
                <Field name="补充约定（每行一项）" wide>
                  <textarea value={draft.constraints.join("\n")} maxLength={2400} placeholder="填写约束和额外说明" onChange={(event) => edit("constraints", entries(event.target.value))} />
                </Field>
                {mode === "video_editing" && (
                  <fieldset className="sf-req-options sf-req-wide">
                    <legend>报价附加项 · 由你确认</legend>
                    {Object.entries({ subtitles: "字幕", music: "配乐处理", rush: "加急" }).map(([name, label]) => {
                      const key = name as keyof Requirements["options"];
                      return <label key={name}><input type="checkbox" checked={draft.options[key]} onChange={(event) => edit("options", { ...draft.options, [key]: event.target.checked })} />{label}</label>;
                    })}
                  </fieldset>
                )}
              </div>
              <div className="sf-industry-editor">
                {draft.industryFields.length > 0 && <h3>行业字段</h3>}
                {draft.industryFields.map((item, index) => (
                  <div className="sf-industry-row" key={index}>
                    <label className="sf-req-field"><input aria-label={`行业字段 ${index + 1} 名称`} value={item.label} maxLength={80} placeholder="字段名" onChange={(event) => editIndustry(index, { label: event.target.value })} /></label>
                    <label className="sf-req-field"><input aria-label={item.label ? `${item.label}的内容` : `行业字段 ${index + 1} 内容`} value={item.value} maxLength={300} placeholder="字段值" onChange={(event) => editIndustry(index, { value: event.target.value })} /></label>
                    <button type="button" className="sf-subaction" aria-label={`移除${item.label || "行业字段"}`} onClick={() => edit("industryFields", draft.industryFields.filter((_, position) => position !== index))}><X size={18} /></button>
                    {item.evidence && !stale && (
                      <button type="button" className="sf-evidence-button sf-req-wide" onClick={() => showEvidence({ field: item.label, quote: item.evidence! })}>
                        <Link2 size={15} /> {item.evidence}
                      </button>
                    )}
                  </div>
                ))}
                {mode === "general" && draft.industryFields.length < 10 && (
                  <button type="button" className="sf-subaction" onClick={() => edit("industryFields", [...draft.industryFields, { label: "", value: "" }])}><Plus size={16} /> 添加行业字段</button>
                )}
              </div>
              {saveError && <p className="sf-inline-alert is-error" role="alert"><AlertCircle size={16} /> {saveError}</p>}
              <div className="sf-intake-bottom">
                <p>{mode === "general" ? "尚未配置此类服务的价格规则。" : completeCore ? "报价金额将在下一步按规则计算。" : "核心约定尚待确认，保存后可继续补充。"}</p>
                <button type="submit" className="button button-primary" disabled={stale || saving || Boolean(working)}>
                  {saving ? "保存中…" : mode === "general" ? "保存订单草稿" : completeCore ? "确认需求并建单" : "保存待补充订单"} <ArrowRight size={17} />
                </button>
              </div>
            </form>
          )}
        </section>
      </div>

      <dialog
        className="sf-intake-dialog"
        ref={confirm}
        aria-labelledby="sf-switch-heading"
        onClose={() => setNextCase(null)}
      >
        <h2 id="sf-switch-heading">切换体验案例？</h2>
        <p>切换后，当前接单台未保存的原文及需求草稿会被替换。</p>
        <div className="sf-intake-actions">
          <button type="button" className="button button-secondary" onClick={() => confirm.current?.close()}>继续当前案例</button>
          <button type="button" className="button button-primary" onClick={() => nextCase && beginCase(nextCase)}>切换案例</button>
        </div>
      </dialog>
    </section>
  );
}

export default Intake;
