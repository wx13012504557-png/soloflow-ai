# SoloFlow AI

面向自由职业者和小型内容服务团队的客户需求与订单协作工作台。将客户咨询整理为可确认的需求，制定报价，安排任务，并记录交付和回访。

## 在线体验

- [打开产品首页](https://soloflow-ai-yt4b.onrender.com/)
- [免注册体验示例订单](https://soloflow-ai-yt4b.onrender.com/demo)
- [登录或注册工作区](https://soloflow-ai-yt4b.onrender.com/login)

手机和电脑都可以直接打开。免费托管服务闲置后可能休眠，首次访问可能需要约一分钟。当前免费部署使用临时 SQLite 文件，服务重启或重新部署后数据可能丢失。请使用虚构资料，避免存放重要或敏感信息。

## 产品功能

- **咨询整理**：从客户原话提取需求，核对缺失信息，确认后建立订单。
- **报价管理**：查看费用拆分，保存报价版本，记录客户确认情况。
- **任务与交付**：生成任务草案，人工复核并记录进度、交付和回访。
- **AI 助手**：分析咨询、回答问题、生成任务和交付草案。建议经用户确认后保存。
- **独立工作区**：注册后进入自己的工作区。免注册示例使用独立的演示会话。
- **通用服务草稿**：支持摄影、家教及自定义服务的需求整理和问答。

## 使用流程

1. 打开在线首页，选择免注册体验，或注册并登录工作区。
2. 输入客户咨询，点击分析咨询，核对原话并补全缺失信息。
3. 确认需求并建立订单，查看费用拆分，保存报价。
4. 记录客户同意情况，生成并复核任务，逐项更新进度。
5. 整理交付和回访内容，确认保存并记录验收结果。

示例订单使用虚构资料，可以用于熟悉整个流程。

## 在自己的电脑上运行源码

需要 Node.js 22.13 或更新版本，安装 Node.js 时通常会同时安装 npm。

1. 在 GitHub 的 Code（代码）菜单选择 Download ZIP（下载压缩包），解压到一个文件夹。私有仓库需要获得访问权限。
2. 在项目文件夹中打开 PowerShell 或终端。
3. 依次运行以下命令。

```sh
npm ci
npm run dev
```

- `npm ci` 根据 package-lock.json 安装项目所需的依赖。首次运行或依赖变化后使用。
- `npm run dev` 启动本地开发服务。保持终端运行，在浏览器地址栏输入终端显示的地址，通常是 `http://127.0.0.1:3000`。
- `Ctrl+C` 可以停止服务。

这个本机地址仅在运行服务的电脑上有效。其他人体验请使用上方在线链接。

需要模拟生产运行时，先执行 `npm run build` 生成构建产物，再执行 `npm start` 启动服务。

## 配置 AI

项目通过服务端调用兼容 OpenAI Chat Completions 的模型接口，默认配置面向 DeepSeek。API 密钥由运行服务的一方提供，访客无需自行填写。

在本地将 `.env.example` 复制为 `.env.local`，填写以下变量后重新启动服务。

```dotenv
MODEL_BASE_URL=https://api.deepseek.com
MODEL_NAME=deepseek-flash
MODEL_API_KEY=填写你自己的密钥
MODEL_RESPONSE_FORMAT=json_object
```

- `MODEL_BASE_URL` 是模型服务的接口地址。
- `MODEL_NAME` 是服务商提供的模型名称，需与账号可用模型一致。
- `MODEL_API_KEY` 用于服务端身份验证。不要提交密钥或把它放到网页前端。
- `MODEL_RESPONSE_FORMAT` 控制模型输出格式。
- `MODEL_TIMEOUT_MS` 控制等待模型响应的时间，默认 12000 毫秒。

在 Render 等托管平台上，将这些变量填写在服务的 Environment（环境变量）设置里。密钥需要妥善保管并注意调用费用。模型不可用时，部分流程仍可手动填写或使用标记为模板的草案。

## 技术与数据

项目使用 Next.js、React、TypeScript、Zod 和 SQLite。默认数据库位于 `.data/soloflow.sqlite`，可通过 `SOLOFLOW_DB_PATH` 指定路径。

账户密码使用加盐的 scrypt 哈希保存，会话令牌在数据库中保存哈希。服务端按工作区归属检查数据访问，报价和状态变更保留相应记录。向模型发送内容前请确认其中不包含未经授权的敏感信息。

长期部署需要持久存储和备份。SQLite 部署应使用单个服务实例及可写持久卷。免费 Render Web 服务的本地文件无法保证持久保存。

## 开发与验证

```sh
npm run check
npm run build
npm run test:e2e
```

- `npm run check` 检查 TypeScript 类型。
- `npm run build` 构建生产版本，帮助发现构建错误。
- `npm run test:e2e` 使用浏览器自动检查主要操作流程。测试会创建账号和订单，请使用独立测试数据库。

更详细的历史验证记录见 [VERIFICATION.md](VERIFICATION.md)。
