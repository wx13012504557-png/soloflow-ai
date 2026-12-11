import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "SoloFlow AI · 把客户咨询变成可交付的订单",
  description: "给独立接单者的 AI 服务经营助手。从视频剪辑接单开始，在同一笔订单里理清需求、规则报价、完成交付。",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
