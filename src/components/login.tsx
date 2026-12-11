"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, Clapperboard, LockKeyhole, Sparkles } from "lucide-react";
import { useState, type FormEvent } from "react";
import "./workspace.css";

export default function LoginForm({ returnTo }: { returnTo: string }) {
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: register ? "register" : "login", ...Object.fromEntries(fields) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "请重新尝试。");
      window.location.assign(returnTo);
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="sf-login">
      <Link className="sf-brand" href="/"><span><Clapperboard size={21} /></span>SoloFlow <b>AI</b></Link>
      <div className="sf-login-card">
        <section className="sf-login-story">
          <div className="sf-login-sticker"><Sparkles size={25} /></div>
          <p className="eyebrow">独立服务经营助手</p>
          <h1>你的订单工作区</h1>
          <p>客户、咨询、报价和交付记录，都留在自己的工作区里。</p>
          <Link href="/demo" className="button button-secondary">免注册体验示例 <ArrowRight size={16} /></Link>
        </section>
        <section className="sf-login-form">
          <span className="eyebrow"><LockKeyhole size={15} /> 正式工作区</span>
          <h2>{register ? "创建账号" : "登录工作区"}</h2>
          <form onSubmit={submit}>
            {register && <label>你的称呼<input className="field" name="name" autoComplete="nickname" required maxLength={60} /></label>}
            <label>邮箱<input className="field" name="email" type="email" autoComplete="email" required /></label>
            <label>密码<input className="field" name="password" type="password" autoComplete={register ? "new-password" : "current-password"} minLength={8} maxLength={128} required /></label>
            {error && <p className="field-error" role="alert">{error}</p>}
            <button className="button button-primary" disabled={busy}>{busy ? "正在进入…" : register ? "创建并进入" : "进入工作区"} <ArrowRight size={17} /></button>
          </form>
          <button className="button button-quiet" type="button" onClick={() => { setRegister(!register); setError(""); }}>
            {register ? "已有账号，返回登录" : "第一次来？创建账号"}
          </button>
        </section>
      </div>
      <Link className="button button-quiet" href="/"><ArrowLeft size={16} /> 回到首页</Link>
    </main>
  );
}
