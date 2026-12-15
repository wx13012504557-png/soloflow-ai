# SoloFlow AI · 比赛版 v2.1

SoloFlow AI 为个人视频剪辑师和小型内容制作服务者整理客户咨询、计算报价、安排执行并记录交付。公开示例可免登录体验同一订单从需求到回访的流程，正式工作区使用独立账户。摄影、家教和自定义行业可整理需求、保存草稿及向 AI 自由提问。

## 在线打开产品

- [打开 SoloFlow AI 首页](https://soloflow-ai-yt4b.onrender.com/)
- [免注册体验示例订单](https://soloflow-ai-yt4b.onrender.com/demo)
- [登录或创建正式工作区账号](https://soloflow-ai-yt4b.onrender.com/login)

直接用手机或电脑浏览器打开上述链接即可。Render 免费实例休眠后首次访问可能需要等待约一分钟。当前演示部署使用临时数据库，实例重建时账号和订单可能丢失，请勿输入真实隐私资料或依赖其长期保存重要数据。

## 本机运行源码

在 GitHub 点击 **Code → Download ZIP** 下载并解压，或使用 `git clone https://github.com/wx13012504557-png/soloflow-ai.git`。进入项目目录后安装 Node.js 22.13 或更新版本，运行以下命令。启动后在本机浏览器打开终端显示的地址，通常是 `http://127.0.0.1:3000`。实时 AI 需要在本机 `.env.local` 配置自己的 DeepSeek API key，参考下方说明。

## 启动

需要 Node.js 22.13 或更新版本和 npm。项目使用 Next.js、React、TypeScript、Zod 和 Node 内置 SQLite。

```sh
npm ci
npm run dev
```

浏览 [公开首页](http://127.0.0.1:3000)、[免注册示例](http://127.0.0.1:3000/demo) 或 [正式工作区](http://127.0.0.1:3000/app)。生产运行使用 `npm run build` 及 `npm start`。用 `npm start -- --port 3100` 指定端口。默认监听本机地址，远程部署可在主机上使用 `npx next start --hostname 0.0.0.0` 并由 HTTPS 反向代理接入。

首次请求自动创建数据库和表。默认文件 `.data/soloflow.sqlite`，也可用 `SOLOFLOW_DB_PATH` 指定持久卷内的路径。示例咨询由代码载入，已完成订单回顾标记为固定虚构样例。每次免登录示例提供独立的服务端身份，刷新保留数据。有效期 14 天，创建新的演示会话时清理过期会话。生产服务使用单个长驻 Node 实例和可写持久卷。备份时用 SQLite 安全备份接口，或在服务停机后整体备份数据库及其 WAL 文件。仅在可信代理覆盖来访 IP 头、且 Node 端口限于该代理访问时，开启 `SOLOFLOW_TRUST_PROXY=1`。

## 真实 AI 接入

复制 `.env.example` 到 `.env.local` 并设置服务端变量。兼容 OpenAI Chat Completions。模型应理解中文并支持 JSON 输出。

| 环境变量 | 含义 |
|---|---|
| `MODEL_BASE_URL` | 供应商的 OpenAI 兼容基础地址，例如 `https://<provider>/v1` |
| `MODEL_NAME` | 供应商提供的模型名或本地服务别名 |
| `MODEL_API_KEY` | 远程服务密钥。loopback 模型可留空 |
| `MODEL_TIMEOUT_MS` | 默认 12000 毫秒 |
| `MODEL_RESPONSE_FORMAT` | 可选。远程默认 `json_object`，loopback 默认 `json_schema` |

当前项目默认切换为 DeepSeek Flash 的 OpenAI 兼容接口。DeepSeek 的 API key 只放在部署服务器的环境变量中，不写进前端、不提交到 Git。没有网络或 API 额度时，仍可改回本机 llama.cpp；模型权重和可执行文件独立于源码。

```dotenv
MODEL_BASE_URL=https://api.deepseek.com
MODEL_NAME=deepseek-flash
MODEL_API_KEY=服务端环境变量中的 DeepSeek key
MODEL_RESPONSE_FORMAT=json_object
```

DeepSeek 官方当前的 Flash 模型名为 `deepseek-flash`，接口使用 `https://api.deepseek.com`。若改回本机 llama.cpp，再使用 `http://127.0.0.1:18081/v1` 和本地模型别名。

四个入口是分析咨询、问 AI、生成任务草案、整理交付与回访。模型只返回建议或草案，经营者在对应页面确认后写入。没有模型时仍能手填、加载未修改的预置咨询回放，并用标记为模板的任务和交付草案完成演示。真实问答无上下文起步，操作人可明确授权当前咨询或当前订单，后续只带最近四轮。公共示例实时调用限额为每日每会话 24 次、每网络标识 120 次。分析上限 6,000 字，问题上限 2,000 字。

## 90 秒比赛演示

1. 打开首页，点选证据条，原话会高亮。点击 **体验示例订单**。
2. 点击 **分析咨询**，定位「这周」对应的原话。用 **填入模拟客户补充** 录入林晓、抖音竖屏、具体周五首版日期和一轮修改。客户预算保持未知。确认需求并建单。
3. 查看系统价格拆分。基价 ¥600、字幕 ¥100、配乐 ¥80、加急 ¥120，合计 **¥900.00**，经营者保存报价并记录客户在系统外的同意。
4. 生成并复核任务，开始服务，完成任务并录入完成项和待确认项。生成交付与回访，分别确认并保存，再记录系统外验收并结项。现场时间有限时，可从工作区打开明确标记的 **已完成示例** 快速回顾同一案例。
5. 回 **经营总览**，刷新确认保存状态。打开摄影案例，启用 **参考当前咨询**，问「给客户先确认什么？」并追问一条现场问题。摄影和家教草稿使用通用服务模式。

## 数据和验证

- 金额按整数分计算。每次保存报价保留金额、明细和规则快照。状态变更由服务端检查，并记录操作者、前后状态、时间和备注。
- 账户与演示会话分别持有 HttpOnly Cookie。会话令牌在数据库中只存哈希。账户使用独立盐值的 scrypt 密码哈希。存取按服务端解析的 owner ID 限定，订单关联客户和 AI 运行时由 SQLite 复合外键检查。此版本采用应用层归属控制及复合外键，数据库为 SQLite。
- 模型运行和用户确认分开记录。问答正文由浏览器临时保留。正式区在输入处说明文本会发给所配置的模型。示例咨询与演示素材均为项目自制的虚构数据。图标来自 Lucide。
- `npm run check` 做类型检查，`npm run build` 生成生产构建。`npm run test:e2e` 运行验收脚本。默认对 `3100` 端口运行，可用 `SOLOFLOW_TEST_URL` 指定测试服务地址。测试使用 Chrome 或 Playwright Chromium，测试数据库应与正式或公开演示数据库分开。
- 加上 `SOLOFLOW_VERIFY_LIVE=1` 运行真实四处模型、摄影、家教和陌生行业的用例。建议使用测试数据库，测试会创建账号和订单。浏览器录像依赖可通过 `npx playwright install ffmpeg` 安装。

长期演进所需的连接点保留在订单模式、报价版本、用户确认与服务记录中。比赛版从一位剪辑师的交付流程切入，通过可操作的通用模式验证相邻服务，再决定哪些职业需要独立规则和流程。
