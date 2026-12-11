"use client";

import Link from "next/link";
import {
  ArrowDown,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Camera,
  Check,
  Clapperboard,
  Clock3,
  FileCheck2,
  GraduationCap,
  Menu,
  MessageCircleMore,
  NotebookPen,
  Play,
  Quote,
  ScanLine,
  Sparkles,
  Ticket,
} from "lucide-react";
import { useState } from "react";
import "./landing.css";

const evidence = [
  { number: "01", label: "交付物", value: "约 2 分钟的产品宣传视频" },
  { number: "02", label: "制作要求", value: "字幕和背景音乐" },
  { number: "03", label: "首版时间", value: "这周，待确认具体日期" },
] as const;

const workflow = [
  {
    step: "01",
    title: "理清需求",
    description: "粘贴客户原话，核对 AI 标出的依据，补齐缺失的约定。",
    icon: ScanLine,
    color: "lilac",
  },
  {
    step: "02",
    title: "规则报价",
    description: "勾选服务项目，看清每笔费用，再记录客户对报价的确认。",
    icon: Ticket,
    color: "peach",
  },
  {
    step: "03",
    title: "执行与交付",
    description: "拆任务、记进度、整理交付和回访，在同一笔订单结项。",
    icon: FileCheck2,
    color: "mint",
  },
] as const;

const cases = [
  {
    id: "editing",
    title: "视频剪辑",
    kind: "完整案例",
    summary: "从一段客户咨询进入订单，按规则报价，再跟进到交付。",
    icon: Clapperboard,
    color: "lilac",
  },
  {
    id: "photo",
    title: "摄影",
    kind: "通用整理",
    summary: "从活动时长、精修张数和地点，整理一份摄影订单草稿。",
    icon: Camera,
    color: "mint",
  },
  {
    id: "tutor",
    title: "家庭教师",
    kind: "场景示例",
    summary: "读懂教学科目、课时和试课要求，找出还要确认的安排。",
    icon: GraduationCap,
    color: "yellow",
  },
] as const;

function Brand() {
  return (
    <Link href="/" className="sf-home-brand" aria-label="SoloFlow AI 首页">
      <span className="sf-home-brand-icon" aria-hidden="true"><Clapperboard size={20} strokeWidth={2.4} /></span>
      <span>SoloFlow<span className="sf-home-brand-ai"> AI</span></span>
    </Link>
  );
}

function HeroPreview() {
  const [selected, setSelected] = useState(0);

  return (
    <div className="sf-home-preview" aria-label="视频剪辑案例互动预览">
      <div className="sf-home-board">
        <div className="sf-home-board-head">
          <span className="sf-home-board-dot" aria-hidden="true" />
          <span>接单工作台</span>
          <span className="sf-home-board-line" aria-hidden="true" />
          <span>演示预览</span>
        </div>
        <div className="sf-home-board-art sf-home-board-art-round" aria-hidden="true" />
        <div className="sf-home-board-art sf-home-board-art-four" aria-hidden="true">✳</div>

        <div className="sf-home-preview-card sf-home-quote">
          <div className="sf-home-preview-head">
            <span className="sf-home-quote-icon"><Quote size={16} aria-hidden="true" /></span>
            <strong>客户原话</strong>
            <span className="sf-home-preview-meta">林晓 · 虚构咨询</span>
          </div>
          <p>你好，我想做一个<mark className={selected === 0 ? "is-active" : ""}>大约 2 分钟的产品宣传视频</mark>，手里有一些手机拍摄素材。最好<mark className={selected === 2 ? "is-active" : ""}>这周能先出一个版本</mark>。<mark className={selected === 1 ? "is-active" : ""}>字幕和背景音乐</mark>也需要处理。</p>
        </div>

        <div className="sf-home-preview-connector" aria-hidden="true"><ArrowDownRight size={28} /></div>

        <div className="sf-home-preview-card sf-home-evidence">
          <div className="sf-home-preview-head">
            <span className="sf-home-evidence-icon"><Sparkles size={16} aria-hidden="true" /></span>
            <strong>AI 需求证据</strong>
            <span className="sf-home-preview-meta">点选回看原文</span>
          </div>
          <div className="sf-home-evidence-list">
            {evidence.map((item, index) => (
              <button
                key={item.number}
                type="button"
                aria-pressed={selected === index}
                onClick={() => setSelected(index)}
                className="sf-home-evidence-button"
              >
                <span className="sf-home-evidence-number">{item.number}</span>
                <span className="sf-home-evidence-label">{item.label}</span>
                <span className="sf-home-evidence-value">{item.value}</span>
                <ArrowUpRight size={13} aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>

        <div className="sf-home-preview-card sf-home-ticket">
          <div className="sf-home-ticket-main">
            <span className="sf-home-ticket-icon"><Ticket size={20} aria-hidden="true" /></span>
            <div>
              <strong>剪辑订单草稿</strong>
              <span className="sf-home-ticket-hint"><Clock3 size={13} aria-hidden="true" /> 待确认首版日期</span>
            </div>
          </div>
          <Link href="/demo" className="sf-home-ticket-link" aria-label="打开剪辑订单示例"><ArrowRight size={20} /></Link>
        </div>
      </div>
    </div>
  );
}

export default function LandingPage() {
  const [navigationOpen, setNavigationOpen] = useState(false);

  return (
    <div className="sf-home">
      <header className="sf-home-header">
        <div className="sf-home-wrap sf-home-header-content">
          <Brand />
          <button
            type="button"
            className="sf-home-menu"
            aria-label={navigationOpen ? "关闭导航" : "展开导航"}
            aria-controls="sf-home-navigation"
            aria-expanded={navigationOpen}
            onClick={() => setNavigationOpen(!navigationOpen)}
          ><Menu size={22} aria-hidden="true" /></button>
          <nav id="sf-home-navigation" className={navigationOpen ? "is-open" : ""} aria-label="首页导航">
            <a href="#workflow" onClick={() => setNavigationOpen(false)}>工作流程</a>
            <a href="#audience" onClick={() => setNavigationOpen(false)}>适用人群</a>
            <a href="#roadmap" onClick={() => setNavigationOpen(false)}>产品路线</a>
          </nav>
          <Link href="/login" className="sf-home-login">登录工作区 <ArrowUpRight size={15} aria-hidden="true" /></Link>
        </div>
      </header>

      <main>
        <section className="sf-home-wrap sf-home-hero" aria-labelledby="sf-home-title">
          <div className="sf-home-hero-copy">
            <p className="sf-home-eyebrow"><Clapperboard size={16} aria-hidden="true" /> 个人剪辑师与小型创作团队</p>
            <h1 id="sf-home-title">把一段客户咨询，<span>变成可交付的订单</span></h1>
            <p className="sf-home-intro">SoloFlow AI 是为独立接单者打造的 AI 服务经营助手。从视频剪辑接单开始，帮你理清需求、按规则报价，把任务、交付和回访留在同一笔订单里。</p>
            <div className="sf-home-hero-actions">
              <Link href="/demo" className="sf-home-primary"><Play size={18} fill="currentColor" aria-hidden="true" /> 体验示例订单 <ArrowRight size={19} aria-hidden="true" /></Link>
              <a href="#workflow" className="sf-home-secondary">查看工作流程 <ArrowDown size={17} aria-hidden="true" /></a>
            </div>
            <p className="sf-home-demo-note"><Check size={16} aria-hidden="true" /> 免注册体验，内置虚构订单</p>
          </div>
          <HeroPreview />
        </section>

        <section id="workflow" className="sf-home-workflow">
          <div className="sf-home-wrap">
            <h2>这笔订单如何流转</h2>
            <ol className="sf-home-steps">
              {workflow.map(({ step, title, description, icon: Icon, color }) => (
                <li key={step} className={`sf-home-step sf-home-${color}`}>
                  <div className="sf-home-step-top"><span className="sf-home-step-icon"><Icon size={24} aria-hidden="true" /></span><span aria-hidden="true" className="sf-home-step-number">{step}</span></div>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="audience" className="sf-home-wrap sf-home-section">
          <div className="sf-home-section-head">
            <div>
              <h2>适用人群</h2>
              <p>挑一个与你接单方式相近的案例，打开就能试。</p>
            </div>
            <Link href="/demo?case=general" className="sf-home-general-link"><NotebookPen size={17} aria-hidden="true" /> 自定义通用模式 <ArrowUpRight size={16} aria-hidden="true" /></Link>
          </div>
          <div className="sf-home-cases">
            {cases.map(({ id, title, kind, summary, icon: Icon, color }) => (
              <Link href={`/demo?case=${id}`} key={id} className={`sf-home-case sf-home-${color}`}>
                <div className="sf-home-case-top"><span className="sf-home-case-icon"><Icon size={24} aria-hidden="true" /></span><ArrowUpRight size={21} aria-hidden="true" /></div>
                <p className="sf-home-case-kind">{kind}</p>
                <h3>{title}</h3>
                <p className="sf-home-case-summary">{summary}</p>
              </Link>
            ))}
          </div>
        </section>

        <section id="roadmap" className="sf-home-wrap sf-home-section sf-home-roadmap">
          <h2>产品路线</h2>
          <div className="sf-home-roadmap-body">
            <div><span className="sf-home-roadmap-current"><Check size={15} aria-hidden="true" /> 当前可体验</span><h3>剪辑接单到交付</h3><p>完整视频剪辑订单、跨行业通用草稿和自由问答。</p></div>
            <div><span className="sf-home-roadmap-later"><MessageCircleMore size={15} aria-hidden="true" /> 待验证方向</span><h3>更多小型服务业务</h3><p>先验证设计、摄影的项目交付需求，再探索家庭教师等周期服务。</p></div>
          </div>
        </section>
      </main>

      <footer className="sf-home-footer">
        <div className="sf-home-wrap sf-home-footer-content"><Brand /><Link href="/demo" className="sf-home-footer-link">体验示例订单 <ArrowUpRight size={17} aria-hidden="true" /></Link></div>
      </footer>
    </div>
  );
}
