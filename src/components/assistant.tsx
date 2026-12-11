"use client";

import { Clipboard, Info, MessageCircle, Plus, Send, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import "./intake.css";

type Scope = "general" | "current_inquiry" | "current_order";
type Answer = { scope: Scope; answer: string; clarifyingQuestions: string[] };
type Turn = { question: string; result: Answer; source: "live" | "template" };

type AssistantProps = {
  demo: boolean;
  modeLabel: string;
  consultation?: string;
  orderId?: string;
  caseKey?: string;
  suggestedPrompt?: string;
};

const scopeLabels: Record<Scope, string> = {
  general: "通用建议",
  current_inquiry: "基于当前咨询",
  current_order: "基于本单",
};

const suggestions = "摄影接单要先问什么？";
const questionLimit = 2000;

export function AssistantLauncher({
  demo,
  modeLabel,
  consultation,
  orderId,
  caseKey,
  suggestedPrompt,
}: AssistantProps) {
  const area = demo ? "demo" : "app";
  const [question, setQuestion] = useState("");
  const [reference, setReference] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [available, setAvailable] = useState<boolean | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [opened, setOpened] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const useReference = reference && Boolean(orderId || consultation?.trim());

  useEffect(() => {
    const list = thread.current;
    if (!opened || !list) return;
    const latest = list.querySelector("[data-chat-error]") ?? Array.from(list.querySelectorAll(".sf-ask-message")).at(-1);
    if (!latest) {
      list.scrollTop = 0;
      return;
    }
    list.scrollTop += latest.getBoundingClientRect().top - list.getBoundingClientRect().top - 16;
  }, [error, opened, pending, turns]);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    request.current?.abort();
    request.current = null;
    setReference(false);
    setTurns([]);
    setQuestion("");
    setPending("");
    setError("");
    setCopied("");
  }, [caseKey, modeLabel, orderId, consultation]);

  function newTopic() {
    request.current?.abort();
    request.current = null;
    setPending("");
    setTurns([]);
    setQuestion("");
    setReference(false);
    setError("");
    setCopied("");
    input.current?.focus();
  }

  async function refreshAvailability() {
    try {
      const response = await fetch("/api/ai?area=" + area, { cache: "no-store" });
      const status = await response.json();
      setAvailable(typeof status.configured === "boolean" ? status.configured : null);
      setRemaining(typeof status.remaining === "number" ? status.remaining : null);
    } catch {
      setAvailable(null);
    }
  }

  function openDrawer() {
    dialog.current?.showModal();
    setOpened(true);
    const initialFocus = window.matchMedia("(max-width: 600px)").matches ? closer : input;
    initialFocus.current?.focus({ preventScroll: true });
    void refreshAvailability();
  }

  function closeDrawer() {
    dialog.current?.close();
  }

  function onReference(enabled: boolean) {
    request.current?.abort();
    request.current = null;
    setReference(enabled);
    setPending("");
    setTurns([]);
    setError("");
    setCopied("");
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const draft = question.trim();
    if (!draft || request.current || draft.length > questionLimit || available === false || remaining === 0) return;

    const controller = new AbortController();
    request.current = controller;
    setPending(draft);
    setError("");
    setCopied("");
    const context = useReference && orderId
      ? { type: "order", orderId }
      : useReference && consultation
        ? { type: "inquiry", text: consultation }
        : { type: "none" };
    try {
      const response = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          area,
          task: "askAssistant",
          question: draft,
          history: turns.filter((turn) => turn.source === "live").slice(-4).map(({ question, result }) => ({
            question,
            answer: result.answer,
          })),
          context,
        }),
        signal: controller.signal,
      });
      const payload = await response.json();
      if (controller.signal.aborted) return;
      if (typeof payload.remaining === "number") setRemaining(payload.remaining);
      if (response.status === 429) setRemaining(0);
      if (!response.ok || !payload.result) throw new Error(payload.error || "这次没有收到回答。请稍后重试。");
      setTurns((previous) => [...previous, { question: draft, result: payload.result, source: "live" }]);
      setQuestion("");
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof Error ? failure.message : "这次没有收到回答。请稍后重试。");
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        setPending("");
      }
    }
  }

  function useTemplate() {
    setTurns((previous) => [...previous, {
      question: question.trim() || "通用接单清单",
      source: "template",
      result: {
        scope: "general",
        answer: "先明确这次服务要做到什么，以及客户怎么验收。\n\n• 核对服务范围、成果格式和验收标准。\n• 确认时间、地点和对方需要提供的资料。\n• 询问修改、加急和可能另收费的工作。\n• 把双方已确认的信息记在同一份订单里。",
        clarifyingQuestions: [],
      },
    }]);
    setError("");
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("已复制建议");
    } catch {
      setCopied("可选中答复文字手动复制");
    }
  }

  const prompts = [...new Set([suggestedPrompt || suggestions, suggestions])];
  const liveDisabled = available === false || remaining === 0;

  return (
    <>
      <button ref={launcher} type="button" className="button button-secondary" onClick={openDrawer}>
        <MessageCircle size={18} aria-hidden="true" /> 问 AI
      </button>
      <dialog
        ref={dialog}
        className="sf-ask-drawer"
        aria-label="问 AI"
        onClose={() => {
          setOpened(false);
          launcher.current?.focus({ preventScroll: true });
        }}
      >
        <div className="sf-ask-inner">
          <header className="sf-ask-header">
            <div className="sf-ask-heading">
              <span className="sf-ask-icon"><Sparkles size={22} aria-hidden="true" /></span>
              <div><small>{modeLabel}</small><h2>问 AI</h2></div>
            </div>
            <button ref={closer} type="button" className="sf-ask-close" aria-label="关闭问答" onClick={closeDrawer}><X size={20} /></button>
          </header>
          <div className="sf-ask-config">
            <div className="sf-ask-tools">
              <p>{demo && remaining !== null ? `示例还可调用 ${remaining} 次` : "跨行业接单咨询"}</p>
              <button type="button" className="sf-subaction" onClick={newTopic}><Plus size={16} /> 新开主题</button>
            </div>
            {Boolean(orderId || consultation?.trim()) && (
              <label className="sf-ask-optin">
                <input type="checkbox" checked={useReference} onChange={(event) => onReference(event.target.checked)} />
                {orderId ? "参考当前订单" : "参考当前咨询"}
              </label>
            )}
            <p>{useReference
              ? "此次问答会向已配置的模型发送你授权的必要资料。"
              : "当前使用通用建议。问答中的建议可复制。"}</p>
          </div>
          <div className="sf-ask-thread" ref={thread} aria-live="polite">
            {turns.length === 0 && (
              <div className="sf-ask-intro">
                <p>可以问摄影、家教或其他服务怎么接单、确认范围、安排交付，也可以继续追问。</p>
                <div className="sf-ask-suggestions">
                  {prompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      className="sf-ask-suggestion"
                      onClick={() => { setQuestion(prompt); input.current?.focus(); }}
                    >{prompt}</button>
                  ))}
                </div>
              </div>
            )}
            {turns.map(({ question, result, source }, index) => (
              <div className="sf-ask-message" key={index}>
                <p className="sf-user-message">{question}</p>
                <div className="sf-ask-answer">
                  <span className="sf-mini-status">{source === "live" ? "实时 AI" : "模板建议"} · {scopeLabels[result.scope]}</span>
                  <p>{result.answer}</p>
                  {result.clarifyingQuestions.length > 0 && (
                    <div><strong>还需要确认的信息</strong><ul>{result.clarifyingQuestions.map((item, itemIndex) => <li key={itemIndex}>{item}</li>)}</ul></div>
                  )}
                  <button type="button" className="sf-subaction" onClick={() => copy([result.answer, ...result.clarifyingQuestions].join("\n"))}>
                    <Clipboard size={15} /> 复制建议
                  </button>
                </div>
              </div>
            ))}
            {pending && <div className="sf-ask-message"><p className="sf-user-message">{pending}</p><p>正在整理答复…</p></div>}
            {error && (
              <div className="sf-ask-errors" data-chat-error>
                <p className="sf-inline-alert is-error" role="alert"><Info size={16} /> {error} 输入已保留，可以重试。</p>
                <button type="button" className="sf-subaction" onClick={useTemplate}>打开通用接单清单</button>
              </div>
            )}
            {liveDisabled && (
              <div className="sf-ask-errors">
                <p className="sf-inline-alert"><Info size={16} /> {remaining === 0 ? "当前示例已用完实时问答额度。" : "实时模型当前未配置。"}</p>
                {available === false && <button type="button" className="sf-subaction" onClick={refreshAvailability}>重新检查实时连接</button>}
                {!error && <button type="button" className="sf-subaction" onClick={useTemplate}>打开通用接单清单</button>}
              </div>
            )}
            {copied && <span className="sf-mini-status" role="status">{copied}</span>}
          </div>
          <form className="sf-ask-compose" onSubmit={send}>
            <label className="sf-source-field">
              <span>{turns.length ? "继续追问" : "输入你的问题"}</span>
              <textarea
                ref={input}
                value={question}
                rows={2}
                maxLength={questionLimit}
                placeholder="例如，给客户先确认什么？"
                readOnly={Boolean(pending)}
                onChange={(event) => setQuestion(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
              />
            </label>
            <div className="sf-ask-compose-actions">
              <span>{question.length} / {questionLimit}</span>
              <button type="submit" className="button button-primary" disabled={!question.trim() || Boolean(pending) || liveDisabled}>
                <Send size={16} /> {pending ? "回答中" : "发送问题"}
              </button>
            </div>
          </form>
        </div>
      </dialog>
    </>
  );
}
