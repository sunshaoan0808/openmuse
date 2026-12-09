# Changelog

版本号规则：`0.<小版本>.<构建号>`，Android `versionCode` 由 CI 流水号自动递增，
每个包都能覆盖上一个。发版时给两个仓库打同名 tag（`v0.2.0` 这类）。

## 0.2.0 — 2026-12-09（APK p22）

**前端**

- 聊天只留「问」与「答」：工具调用与中间轮次不再插进对话流
- 移除「这次做完了 N 个任务 / 用时 11 秒」完成卡片（信息冗余，过程留在任务详情）
- 自动续跑时不再弹红色「上一轮出错了」，改成中性的「正在自动重试」

**任务**

- 修 OOM 崩溃：`computer-commands` 审计表三个月涨到 55,410 条 / 6.1 GB，
  `db.list` 一次全读进内存（8.6 GB 峰值），任何碰电脑的请求都会把进程打崩。
  现在每个 owner 只保留最近 300 条，DB 4,571 MB → 53 MB
- 收尾加幂等标记，不再每分钟重复扫容器、重复建产物
- 上游 451 / 400 上下文超限 / 429 / 5xx 整轮重试（最多 3 次，已吐正文不重试）
- 问答类任务不再空转 5 轮「继续」
- 响应正文加 40 万字上限，防网关重放增量

**聊天**

- 聊天步数 4 → 8（「再说一遍」这类追问不再被误判成多步任务甩去后台）
- 转后台时带上最近 6 条对话，任务不再「不知道刚才在说什么」
- 追问不重复搜索（「刚才说的」直接用对话内容，10.6s → 5.9s）
- 半句话结尾的回答判失败并重来（原来流提前结束也记成功，界面上是断掉的半句话）
- `agent_status` 只回摘要（原来回 5.2 MB 完整快照，模型说不出话）
- 限流 120 → 600 次/分钟（App 轮询会撞墙，表现为「点一下报错」）

**工程**

- `npm run loadtest`：并发聊天 + 并行任务 + 轮询压测，失败退出码 1
- 记忆文件化（`MEMORY.md` + 按天/专题）、`search_history` 原话检索、claim 出处链

## 0.1.1 — 2026-11 ~ 2026-12（APK p13 ~ p18）

- 会话存档瘦身（300 条 1.27 MB → 最近 30 条 52 KB），修 `AbortError`
- `/api/agent?slim=1` 快照 5.89 MB → 0.73 MB，ETag/304 空闲轮询零下载
- 轮询走 `startTransition`，点击不再被压住
- 工具按需加载（固定开销 8,145 → 2,947 tokens）
- 池邮箱批量搜索 37s → 9s；一个问题只搜一次
- 任务收尾判据：进度旁白不算交付

## 0.1.0-alpha — 2026-09-15

Initial public OpenMuse alpha.

- Native/web interface using CopilotKit React Native and AG-UI.
- Persistent browser computer, inline PDFs, structured artifacts, and optional Rich Threads integration.
- Durable delegated tasks, reviews/receipts, Ideas, Goals, Tracking, and editable memory.
- Google adapters, supported PDF workflows, and CSV spending summaries.
- Disabled, contract-tested OpenBot adapter for future backend integration.
- Native walkthrough recording, contributor docs, and CI for tests, builds, and real Chromium.
- Fixed Ideas suggesting sent replies or already completed matching work; restored task delegation in the persistent menu.

See [verification](docs/VERIFICATION.md) for actual coverage and [roadmap](ROADMAP.md) for incomplete integrations.
