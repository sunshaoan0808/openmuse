# 计划：从 Meta Muse 吸收什么（分阶段）

> 来源：`/home/ubuntu/muse-pkg/muse.apk`（`com.facebook.aura` v9.0.0.23.178）反编译分析，2026-12-07。
> 反编译产物：`/tmp/muse_jadx`（22321 类）。本文只记结论与计划，不复制对方代码。
>
> **总原则：慢慢吸收，一次只动一层。** 每条都要能回答「改完之后哪个指标变了」，
> 不做没有验收标准的重构。

---

## 一、先看差距在哪（已量化的基线）

| 维度 | Meta Muse | 我们（2026-12-07 实测） | 差距性质 |
|---|---|---|---|
| 工具数量 | 37 个设备工具 | 22 条工具描述（5 个文件） | 规模不同，不可直接比 |
| 工具描述长度 | 平均 589 字 · 中位 500 · 最长 2502 | 平均 202 · 中位 205 · 最长 469 · **0 条 >500** | **可量化的质量差距** |
| 审批分级 | 9 种 payload 类型（结账拆 4 种） | 3 档 risk，仅 `sensitive` 触发审批，**只有 1 个工具标了** | 粒度差距 |
| 渲染契约 | 19 种 presentation + 能力协商 + Unrenderable 兜底 | 4 个分区，写死在两端，无协商无兜底 | 演进能力差距 |

三条差距里，**第一条是投入问题，第二条是设计问题，第三条是架构问题**。
按「改动量 ÷ 收益」排序，就是这个计划的顺序。

---

## 二、P0 · 工具描述审计（先做这个）

### 为什么先做这个

Meta 在 `alarm.set` 这一条上写的 2502 字符，做的是四件事，一件都不能省：

1. **副作用说清**：会进系统时钟 App、会真的响；没有时钟 App 时回退到 App 内闹钟
2. **边界划清**：什么词该用 `alarm.set`、什么词该用 `reminder.set`（"alarm" / "wake me" → alarm）
3. **堵模型的错**：闹钟没有相对时间字段，`in 20 minutes` 必须自己算成绝对 `hour`/`minutes`
4. **返回契约**：`alarm.list` 的 `days` 是 Java Calendar 常量（1=Sunday），
   **明确警告不要按 ISO 读，否则会报错一天**

第 4 条最值得学 —— 那是他们踩过坑之后写进去的。

### 现状

```
22 条工具描述：平均 202 字，中位 205，最长 469，最短 52
其中 5 条不足 100 字（基本等于没写）
```

### 动作

1. 逐条审 22 个工具，按上面四要素补。缺哪条补哪条，不为了长而长。
2. 优先补 5 条 <100 字的，以及所有**有外部副作用**的工具（发邮件、写文件、下单、改日程）。
3. 每条补完之后做一次**实测**：同样的自然语言请求，改前改后各跑 3 次，看参数正确率。
4. 把「返回字段的单位/枚举/编号规则」写进返回说明 —— 这是最容易出隐性错误的地方。

### 验收

- 有副作用的工具，四要素覆盖率 100%
- 全部工具描述 **无一条 <150 字**（当前 5 条不达标）
- 至少 3 条工具在实测中参数正确率有可观测提升（记录改前/改后）

### 不做

不追求把平均长度拉到 589。长度是结果不是目标 —— Meta 的工具复杂度本来就更高。
目标是**每个容易出错的点都有明确说法**。

### 工作量

0.5 ~ 1 天（22 条 + 实测）。

---

## 三、P1 · 审批分级（2026-12-07 已完成第一步）

> **进度**：`ApprovalAction` 类型 + `riskForAction()` 唯一映射已落地，
> 22 个工具全部标注，830/830 测试绿。**第二步（逐个打标）也在同一次里做完了。**

### 先纠正计划里的一个错误

原文写「当前只有 1 个工具标了 sensitive」，**是错的** —— 实际是 3 个：
`site_account`（credential）、`page_act`（external_write）、`git_push`（external_write）。
当时我的统计脚本按固定缩进切块，漏掉了后两个。

所以验收条件里「需要审批的工具从 1 个增加到 ≥4」建立在错误前提上。
审计后的真实结论是：**3 个就是全部该审的工具**，没有漏网的。

### 实际做了什么

```ts
type ApprovalAction =
  | "read_only"       // 读公开数据            → safe
  | "read_private"    // 读用户私有数据        → moderate（进审计，不审批）
  | "local_write"     // 只改本机              → moderate
  | "external_write"  // 写到外部世界          → sensitive
  | "purchase"        // 花钱（暂无这类工具）  → sensitive
  | "credential"      // 碰凭据                → sensitive
  | "egress";         // 把本机数据带出去      → sensitive
```

关键设计：**action 只做声明，不改运行时判定**。`riskForAction()` 换算回
`RiskLevel`，咽喉仍然只看 risk。已有的授权/审批记录（`kind='approvals'|'grants'`）
一字不用改，升级后照常能读。

`read_private` 是新加的：原本 `search_mail` 这类工具会出现「action 说 read_only、
risk 说 moderate」的自我矛盾（读私有数据要进审计）。把这种性质单独表达出来，
两处说法就一致了。

### 一处有意的行为变更

`watch_page` 改动前没声明 risk（= safe），现在是 `local_write` → moderate。
**这会让建监控的调用开始进审计。** 语义上它确实改本机状态（建了一条监控 + 一个
定时任务），进审计是对的，但那不是等价改动，已在测试里单独列出理由。

### 验收对照

| 原验收条件 | 实际 |
|---|---|
| 每个工具都有明确的 ApprovalAction | ✅ 22/22，有测试守着 |
| 需要审批的工具全部标注（预期 ≥4） | ✅ 3 个，**原预期基于错误数字** |
| 既有审批记录仍能读 | ✅ 未改存储格式 |
| 全量测试绿 | ✅ 830/830 |

### 第二步（原计划单独做，本次一并完成）

22 个工具逐个标注 action，并删掉了 13 处与映射重复的显式 `risk` ——
留两处声明迟早会漂移。现在**映射只有一份**，工具只声明 action。

守卫测试：`tests/approval-actions.test.ts`（7 个），检查映射表完整性、
每个工具都有合法 action、显式 risk 覆盖优先级、与改造前的等价性。

## 三（原）· P1 · 审批分级

### 差距

我们的 `RiskLevel` 只有三档：`safe | moderate | sensitive`，
而且**只有 `sensitive` 会触发审批**，全仓只有 1 个工具标了它是 `sensitive`。

Meta 有 9 种 payload 类型：

```
BROWSER_ACTION · BROWSER_CHECKOUT · BROWSER_TASK_CONFIRMATION
CONNECTOR · FLIGHT_CHECKOUT · NETWORK · OUTGOING_MEDIA
SHOPIFY_CHECKOUT · STRIPE_LINK_CHECKOUT
```

支付类单独拆了 4 种 —— 因为「付钱」这件事的确认界面和文案跟「点个链接」完全不同。
展示形态也分 `GENERIC` / `RICH` 两级。

### 动作（分两步，第一步就能独立上线）

**第一步：把布尔判断换成类型枚举**

```ts
// 现在：risk 三档 → 是否审批（布尔）
// 改成：action 类型 → 审批策略
type ApprovalAction =
  | "read_only"          // 不审
  | "external_write"     // 写外部（发信、发帖）→ 审
  | "purchase"           // 花钱 → 审 + 更强文案
  | "credential_access"  // 碰凭据 → 审 + 不显示明文
  | "network_egress";    // 出网到新目标 → 审
```

保留 `RiskLevel` 不动（`approvals.ts` 里它已经有落库和过期逻辑），
在它之上加一层映射：`action → risk`。这样不破坏既有的审批记录。

**第二步：给现有工具逐个打标**

当前 22 个工具里，真正需要审批的远不止 1 个 —— 先把它们全部标出来，
**标的过程本身就是一次审计**。

### 验收

- 每个工具都有明确的 `ApprovalAction`
- 需要审批的工具全部标注（当前只有 1 个，预期 ≥4）
- 既有审批记录仍能读（向后兼容测试）
- 全量测试绿

### 工作量

1 ~ 1.5 天。

---

## 四、P2 · 渲染能力协商（2026-12-07 已完成）

> **核心思想摘自 Muse**：服务端下发结构，客户端声明自己能渲染什么。
> 新分区上线时，旧客户端收不到它渲染不了的部分 —— 不白屏、不显示标签乱码。

### 实现

客户端开启剧本模式时，把自己能渲染的分区名一起报上去：

```ts
PATCH /api/threads/:id
{ storyMode: true, zones: ["narrative", "status", "thoughts", "actions"] }
```

服务端 `zonesForNames()` 取交集，只给这些分区写指令：

| 客户端上报 | 服务端下发 |
|---|---|
| `["narrative","actions"]` | 只有这两个分区 |
| 不传（旧版本） | 全量四分区，与改造前一致 |
| 全是未知名字 | 空 → 不进分区模式（宁可不分区，也不下发渲染不了的） |

**为什么挂在会话上而不是每次请求带**：开关和「能渲染什么」必须来自同一条记录，
分开读会读到两次写之间的中间态，出现「开关是新的、能力是旧的」错配。
`resolveStoryConfig()` 一次读齐两者。

### 真跑证据（不是单测）

`scripts/story-zones-e2e.ts` 起真服务 + 假上游截包：

```
只上报两个分区     请求体 36807 字节  <narrative>有 <actions>有 <status>无 <thoughts>无
不报能力（旧客户端） 请求体 37017 字节  四分区齐全
```

看的是**实际发出去的请求体**，不是日志。日志可以没打，请求体不会骗人。

### 客户端兜底

服务端会过滤，但版本错配仍可能发生（旧 App 连新服务端）。这时客户端不能吞内容：
未声明的分区按带标签的普通段落渲染，内容原样保留。已有测试守着
（`apps/mobile/test/story-render.test.ts` 两个用例）。

### 验收对照

| 原验收条件 | 实际 |
|---|---|
| 客户端声明两个分区时只下发两个 | ✅ 真跑截包确认 |
| 客户端收到未声明分区不崩、不吞内容 | ✅ 两个测试 |
| 旧客户端行为不变 | ✅ 不报能力 → 全量 |

## 四（原）· P2 · 渲染能力协商 + 兜底

### 差距

Meta 有两样我们没有的机制：

1. **`HatchRenderingCapabilities`**：客户端把自己的渲染能力上报给服务端，
   服务端据此决定下发哪种卡片。旧客户端不会收到它渲染不了的东西。
2. **`Unrenderable` 卡片类型**：万一还是收到了不认识的，有个明确的兜底渲染，
   而不是白屏或乱码。

我们的分区契约是**两端写死**的四区。服务端不知道客户端版本，
加一个新分区就会出现「服务端发了、旧客户端当普通文字显示」。

### 动作

1. 客户端在请求里带上支持的分区类型列表（`zones: ["narrative", "status", ...]`）
2. 服务端按交集下发 `zoneInstructions()` —— 只下发对方能渲染的
3. 客户端遇到不认识的分区：按 markdown 显示 + 带标签名（**这个我们已经有**，
   `story-reply-view.tsx` 里未知分区就是这么处理的，把它固化成契约的一部分）
4. 补一个 `unknown` zone 的显式测试

### 验收

- 服务端在客户端只声明两个分区时，只下发两个
- 客户端收到未声明分区时不崩、不吞内容（现有行为补测试固化）
- 全量测试绿

### 工作量

1 ~ 2 天。

---

## 五、P3 · 分区种类扩展（2026-12-07 已完成：路径已通，默认关闭）

> **结论先说**：加一种新分区现在是**两步**的事（注册一条 + 加进白名单），
> 且**默认关闭**、旧客户端收不到。这一步做的不是"多加几种分区"，
> 而是把"以后能安全地加分區"这件事变成已有的能力。

### 实际落地

| 项 | 内容 |
|---|---|
| 新渲染类型 | `table`（两列以上数值表） |
| 新分区 | `stats` / 显示名「数值」 |
| 服务端开关 | `STORY_OPTIONAL_ZONES=stats`（默认空 = 全关） |
| 客户端能力 | 声明 `stats` 才收得到（旧 App 不声明 → 只发四分区） |
| 名字写错 | 启动即报错，不静默忽略 |

三个判断点：

```
客户端能渲染 ∩ 服务端已启用 = 实际下发
```

- 服务端没开 → 客户端声明了也不给（功能开关在服务端）
- 客户端没声明 → 服务端开了也不给（旧 App 不会收到渲染不了的 table）
- 两边都满足 → 才写进提示词

### 真跑证据

`scripts/story-zones-e2e.ts`（起真服务 + 假上游截包）四条：

```
只报两个分区      <narrative>✓ <actions>✓ <status>✗ <thoughts>✗
不报能力（旧）    四分区齐全
新客户端+服务端开 请求体 37128 字节  <stats>✓
旧客户端+服务端开 请求体 37016 字节  <stats>✗
```

### 为什么仍然只有 5 个分区

Meta 19 种是它的场景撑起来的（闹钟、日历、设备控制…）。我们没有那些场景，
加了就是空标签占提示词。P3 交付的是**扩展能力**，不是分区数量。

`media`（配图）仍不做：要配图库，是内容工作不是工程。
要做的时候，注册一条 + 加白名单即可，不需要再动协议。

## 五（原）· P3 · 分区种类扩展（评估后再说）

Meta 有 19 种，我们 4 种。**不是要追到 19 种**，而是确认扩展路径通不通。

候选（按我们的实际用途排序）：

| 候选 | 理由 | 风险 |
|---|---|---|
| `media`（图片/附件） | 剧本加配图是明确需求 | 需要配图库，是内容工作不是工程 |
| `list`（结构化清单） | 已用于 actions，可复用 | 低 |
| `table`（状态表） | 数值系统（好感度等）需要 | 中，前端渲染工作量 |

**先不做。** 等 P2 的能力协商上线后，加一种新分区的成本才有意义地被评估 ——
现在加，旧客户端还是会显示成普通文字。

---

## 六、明确不吸收的

| 项 | 为什么不 |
|---|---|
| **Confidential VM 租约体系** | 他们用 notary 签名 + 租约管理云端电脑（`HatchAcsCvmLease`）。我们的 computer 容器已经够用；上机密计算是另一个量级的工程与合规工作 |
| **Skill = 连接器模型** | 他们的 `Skill` 是连接器（CONNECTED/DISCONNECTED/COMING_SOON + consent 托管）。我们**没有连接器**（`gmail.ts`/`calendar.ts`/`monitors.ts` 都不存在），先有连接器再谈这套模型 |
| **Bloks 服务端驱动 UI** | 与我们的 React Native 路线冲突。学它的**思路**（服务端下发结构、客户端渲染），不学它的**实现**（S 表达式界面描述） |
| **记忆导入入口** | 他们有从聊天记录导入记忆的屏幕。我们的 memory 模块够用，加导入是产品决策不是技术吸收 |
| **19 种卡片全铺** | 见 P3，先解决扩展路径 |

---

## 七、执行顺序与理由

```
P0 工具描述   ← 今天就能开始，不改架构，收益直接体现在模型表现
P1 审批分级   ← 改动集中在 approvals + 工具标注，可独立上线
P2 能力协商   ← 动了数据契约，必须等前两个稳定
P3 分区扩展   ← 等 P2 落地后重新评估
```

理由：**P0 和 P1 都不改数据契约**，出问题只影响局部；
P2 改的是协议，一旦上线就是版本兼容问题，必须放在最后。

---

## 八、进度记录

- [x] P0 工具描述审计（22 条）—— `c107965`，结论：无可测量改善，但发现两个真风险
- [x] P1 审批分级 · 第一步（action → risk 映射）—— `aa1c614`
- [x] P1 审批分级 · 第二步（工具逐个打标）—— 同上，22/22 已标
- [x] P2 渲染能力协商 —— `c27a2af`
- [x] P2 Unrenderable 兜底测试 —— 同上，`story-render.test.ts` 两例
- [x] P3 分区扩展路径 —— `table` + `stats`，默认关闭（见 `feat(story): 分区扩展路径（P3）`）
- [x] P4 前置修复（2026-12-07）：任务工具集补齐、假成功、续跑历史 —— `355fce4` / `20f23dc` / `45e50ea`
- [ ] P4 T1 审批就地等待 · T2 运行时工具发现 · T3 聊天任务合流 —— 见第九节

---

## 九、P4 · 任务执行栈（2026-12-07 新增待办）

> 起因：拿「在 fish.audio 注册账号并取 API key」做真实任务派给后台 agent，连跑 5 轮没做成。
> 失败全部发生在**执行栈**，不是模型判断力 —— 同一个模型（`deepseek-v4.1-flash`）在
> 交互式会话里能跑通同一条流程。下面每条都带当天的实测证据。

### 9.1 结构对比（评估依据，勿重复调研）

| 层 | Muse | 我们（2026-12-07） | 后果 |
|---|---|---|---|
| 工具在哪 | 设备侧 MCP server，37 个工具（`libmcp_server_jni.so` 的 `registerTool/listTools/callTool`） | 23 个聊天工具 + `computer_*` 沙箱；任务只挂 `SANDBOX_TOOL_NAMES` 里的 6 个 | 任务看不到邮箱池和浏览器，模型回「工具不存在」 |
| 工具如何暴露 | 运行时按需发现，核心集常驻 | 编译期工具表 + 每线程按名字过滤 | 加一个工具要改代码 + 重启 |
| 循环 | 聊天与任务同一条 loop | 两套引擎：mastra（聊天）/ tanstack（任务），工具集不同 | 同一条指令两条路径表现不一致 |
| 审批 | 按能力面（8 类：device / connector / network / outgoing_media / browser_checkout / …） | 按工具 + 线程粒度；拦截后抛错并要模型「去告诉用户」 | 无人值守任务在审批处直接停摆 |
| 上下文 | 持久 agent loop，工具结果留在会话里 | 每轮 `runOnce` 重发 messages，历史要手动带 | 连跑三轮都回到「我先从邮箱池开始」 |

Muse 侧结论来自 APK 静态分析（见本文「附：证据索引」），**没有真机跑过**；
我方每格都有今天的实测（9.2）。

### 9.2 当天实测（可复查）

| 轮次 | 任务 id 前缀 | 结果 | 卡在哪 |
|---|---|---|---|
| 1 | `c6a4f136` | `waiting_input` | 工具集里没有 pool_mail / 浏览器 |
| 2 | `18ba4864` | `succeeded`（假成功） | Sentinel 拦 `page_act` → 模型转 ask_user；一段文字被当完成，邮箱 0 封 fish 来信 |
| 3 | `542f1acb` | `succeeded`（假成功） | 续跑 2 轮用尽，停在验证码输入框 |
| 4 | `fd7e4539` | 反复 resume | 每轮重新规划，回到起点 |
| 5 | `52873215` | 进行中 | —— |

人工基线（同一账号、同一浏览器 worker）：注册 90 秒内完成（Turnstile 失败一次后重试），
`POST /v1/tts` `model: s3-pro-free` 返回 200 / 112,849 字节 / 7.05 秒。

复查命令：

```bash
# 任务轨迹
psql -h 127.0.0.1 -U openmuse -d openmuse -c "
select data->>'status', data->>'error' from records
where kind='tasks' and id like '52873215%'"
# 邮箱池是否收到信
ssh -p 36090 root@10.7.0.3 '/root/pool_mail.py messages <email> noreply@fish.audio 2'
```

### 9.3 待办

#### T1. 任务遇到审批要「等」，不要抛给 ask_user 〔2026-12-07 已完成 · `bdc7b68`〕

**现状（2026-12-07 实测）**：`tool-executor.ts` 在 `approval` 分支抛
`ToolApprovalPendingError`，消息由 `pendingApprovalMessage()` 生成，原文含
「Do not retry the same call……请把这件事直接告诉用户」。后台任务照做 → `waiting_input`，
人不在就永远停着。第 2、4 轮都死在这里。

**为什么先不动**：这是 P1 审批分级的**有意**语义 —— 聊天里就该让人拍板，不能为了任务把它拆了。

**触发条件（任一）**：后台任务因审批停摆 ≥2 次 / 出现「批了但任务还在问」的现场。

**已落地（`5c1cbf5` + `bdc7b68`）**：`ToolCallContext.waitForApprovalMs`，只有任务路径传 5 分钟；
拦截后每 3 秒 `acquireGrant`，拿到授权原样继续执行。审计证据：

```
18:41:25  page_act  outcome=awaiting_approval  approval=20261207184125412
18:41:34  page_act  outcome=granted_after_wait  (9010ms)
```

坑：第一版只加了类型字段、拦截分支根本没读，审计行没有 `waiting=Ns` 就是没生效的证据。


#### T2. 工具改成运行时发现 〔2026-12-07 已完成〕

**现状**：任务可见工具由 `model.ts:20` 的 `SANDBOX_TOOL_NAMES`（6 个）白名单决定；
今天为此手改了 3 个文件并重启（`355fce4`）。Muse 是核心集 + 按需 `listTools`。

**已落地**：`apps/server/src/engine/tool-gateway.ts` —— 核心集 8 个（workspace_* / search_web / read_pages / browse_web / page_elements）常驻，
其余通过 `list_tools`（可按 query 过滤）+ `call_tool` 按需执行；`call_tool` 走同一个 `runToolCall`，
审批/等待授权/审计照旧。真跑验证：任务 `1f8daf69` 自己 `list_tools ×3 → call_tool ×3 → pool_mail`，
成功并落 2 条证据。测试 `tests/tool-gateway.test.ts` 5 条。

**处理方式**：常驻核心集（读文件/搜索/交付），其余挂在 `capabilities` 元工具后面按需发现；
`SANDBOX_TOOL_NAMES` 退化为「默认核心集」。注意工具 schema 全量注入约 34.9KB（Muse 侧的实测口径），
按需发现能省掉大部分。

#### T3. 聊天与任务合流 〔2026-12-07 决定不做·只保留契约层〕

**现状**：`mastra-engine.ts`（聊天，`maxSteps: 4`）与 `model.ts`（任务，`maxSteps: 16` + 续跑）
是两套循环，工具集、完成判定、审批语义都不同。今天的「工具不存在」和「假成功」都只发生在任务侧。

**已完成的第一步（`refactor(task): 抽出公共运行循环`）**：`apps/server/src/engine/run-loop.ts`
提供 `TextAccumulator`（正文累计）与 `withRunGuard`（超时/中止/透传），任务侧 `runOnce` 已接入；
聊天侧的重试与步数上报仍在自己的包装里（那部分挪过去会改行为）。

**2026-12-07 的决定：不合并两条循环。** 理由都是当天实测出来的：

1. **差异是功能不是重复**。聊天是交互式的（有人在屏幕前，所以「拦下就问人」是对的，且带
   `maxSteps: 4` 超限转任务）；任务无人值守（必须等审批、必须能续跑、必须拿证据才能结束）。
   今天所有故障都是任务侧错用了聊天的语义，不是「因为有两个循环」。
2. **合流会动到目前唯一顺畅的路径**。`mastra-engine.ts` 有重试、步数上报、直连 AG-UI 事件流；
   把任务的 lease/续跑/证据塞进去，首字延迟与事件时序都有回归风险。
3. **Muse 的「一条 loop」是部署形态给的**：它整个 agent 在手机进程里，没有服务端/worker 之分。
   我们的任务要跨进程拉活、续跑，本就不在同一条执行流上。

**已经拿到的收益**（不必再为合流做一遍）：`toolsOnDemand` 共用工具定义；`run-loop.ts` 共用事件语义；
`finish_task.evidence` 共用完成判定；审批策略按路径传参（任务等 5 分钟，聊天问人）。

**如果将来真要动，只统一契约、不统一循环**：定义 `AgentRuntime`（`buildTools(policy)` /
`runOnce(input)` / `finishPolicy`），两边各自实现。约一天，低风险；收益是整理，不会让任务更快或更稳。

**重新考虑的触发条件（任一）**：同一处 bug 必须在两个引擎各修一遍累计出现 3 次以上；
或两条路径的工具/审批行为开始出现用户可感知的不一致。


#### T4. 任务完成要有验收条件 〔2026-12-07 已完成〕

**现状**：`model.ts` 里只要模型输出过文字就 `service.finish()`；今天改成「没调 finish_task /
计划未完成 / 文字像进度」时续跑最多 5 轮（`355fce4`、`20f23dc`、`45e50ea`），但**第 5 轮之后
仍会以文字收尾**，`succeeded` 依旧可能没有产物。

**2026-12-07 试过的错路**：在兜底 finish 处加「没有产物 / 文字里没有“完成”就落 waiting_input」，
被 `tests/*` 里「模型只回文字也要保留结果」的用例挡住（865 → 864）。纯问答类任务本来就没有产物，
启发式判不了，必须由模型显式给证据。

**已落地**：`finish_task` 的 `evidence` 改为必填（1~6 条，文件路径 / HTTP 状态 / 命令输出 / 掩码 key），
写入 `task.evidence` 并随产物落库；空证据过不了 schema。测试 `tests/finish-evidence.test.ts` 2 条。

**处理方式**：`finish_task` 加必填 `evidence`（文件路径 / HTTP 200 截图 / 命令输出），
空证据时任务落 `waiting_input` 而不是 `succeeded`。

#### T5. 第一次放行后，第二次敏感调用被拒〔2026-12-07 已定位并修复 · `c288853`〕

**现状（2026-12-07 18:41 实测）**：T1 生效、第一次 `page_act` 等待 9 秒后放行；紧接着的第二次
`page_act` 直接失败，模型转述的理由是 `blockedReason()` 的原文「该能力是敏感能力，当前没有审批入口」。
那条路径只在 `backend` 为空或 `registerApproval()` 返回 null 时走到。库里此时确实存在一条
`page_act | session` 授权（18:41:31 创建），且 `acquireGrant` 对非 `once` 授权**不消耗**（`approval-store.ts:149`）。

**根因**：等待拿到授权后只打了日志，没有跳过后面的拒批分支 —— 同一毫秒出现 granted_after_wait + refused。
已用 `grantedAfterWait` 短路；20:11 那轮审计里 `page_act → granted → ok` 连续多次，确认修好。

**附：排查记录（可略）** `store.putApproval` 抛错被吞（只打日志），需要复现时看
`[approval] 待审批登记失败` 那行；当前没抓到。

**触发条件**：任务里连续两次敏感调用。

**处理方式**：复现时 grep 服务日志的 `[approval] 待审批登记失败`；若为空，再确认
`getApprovalBackend()` 在任务执行期间是否被重置（`approval-store.ts:360`）。

### 9.4 耦合点（改配置前必须知道）

**pool_mail 依赖 HK VPS 的邮箱池**
- 现在是 `ssh root@10.7.0.3:36090` + `/root/pool_mail.py` + `/opt/microsoft-email-manage/data/mail.db`（424 个账号，382 个 token 有效，2026-12-07 数）。
- 前提：本机 `ubuntu` 用户对 `.3` 免密；远程脚本用 `refresh_token` 换 Graph token。
- 若池子轮换凭据或 `.3` 换端口 → 工具报 `token failed` / `ssh` 超时，任务表现为「收不到码」。
- 验证：`ssh -p 36090 root@10.7.0.3 '/root/pool_mail.py list 3'` 应返回 3 个地址。

**fish.audio 的免费额度有时限**
- `s3-pro-free` 免费到 2026-12-31；之后需付费（$15/百万 UTF-8 字节）或退 `s2.1-pro-free`。
- 免费模型必须把 `model` 放 **HTTP 头**，放 body 返回 `402 Insufficient API credit`。

### 9.5 开工前必须确认

- [ ] 先做 T1 还是 T1+T2（T1 约半天，T2 约一天）
- [ ] T3 合流是否现在动（会碰引擎边界，建议等 T1/T2 稳定）
- [ ] 用哪条真实任务做验收（建议仍是 fish.audio 注册：有外部证据可验）

---

## 附：证据索引

反编译产物在 `/tmp/muse_jadx`（**临时目录，重启会丢**）。关键位置：

| 内容 | 路径 |
|---|---|
| 设备工具定义（37 个） | `com/facebook/aura/commands/*/​*CommandSpecs.java` |
| 审批类型枚举 | `com/facebook/aura/gateway/AgentPermissionPayloadType.java` |
| 卡片类型（19 种） | `com/facebook/aura/model/*PresentationData.java` |
| 渲染能力上报 | `com/facebook/aura/model/HatchRenderingCapabilities.java` |
| 分区/卡片渲染器 | `com/facebook/aura/conversation/view/Hatch*CardKt.java` |
| 云端电脑租约 | `com/facebook/aura/network/acs/HatchAcs*.java` |
| API 端点表 | `com/facebook/aura/network/api/Stefi*Path.java` |

> 如果需要长期留存，把 `/tmp/muse_jadx` 里有价值的几个目录复制到
> `docs/reference/muse-app/`（只存**我们自己的分析笔记与类名索引**，
> 不存对方反编译源码）。这件事当前未做。
