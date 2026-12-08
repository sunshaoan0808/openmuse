# Meta Muse v19 对标（2026-12-08）

> 样本：`com.facebook.aura` **19.0.0.18.147**（versionCode 1062401822，2026-12-05 构建，APKPure 下载，签名与 APKMirror 公布一致：`a16bbe02…67e99`）
> 旧样本：`9.0.0.23.178`（9-30 那份，结构索引见 `docs/reference/muse-app/结构索引.md`）
> 方法：`aapt2` / `unzip` 清单 / `strings` 扫 dex / `jadx` 全量反编译（34,639 项）
> **只记录类名、枚举、数量与设计结论；不复制对方提示词、文案与资源。**

---

## 0. 一句话结论

v9 → v19 这十个版本，Muse 把重心从「聊天 + 浏览器」挪到了**设备能力 + 权限治理**：
设备工具 37 → 74，审批类型 10 → 15，新增 22 个能力组 × 读写两档的常驻授权模型与 7 个权限界面。
原生 MCP / agentic 运行时的 5 个 `.so` 全部消失，说明设备工具的执行层被重写成了 Kotlin 侧 node host。

我们（OpenMuse）在这三条上是**结构性缺失**，不是细节差距：设备工具 0，无按能力组的常驻授权，工具描述平均 234 字（对方 598）。

---

## 1. 量化对照

| 维度 | Muse v9 | Muse v19 | OpenMuse 现在 |
|---|---|---|---|
| 设备工具（枚举 `NodeCommandId`） | 37 | **74**（+37，无一移除） | **0** |
| 有本地规格的工具（`NodeCommandSpec`） | — | 45 条（其余 29 条走远端） | 25 个 |
| 工具描述长度 | 平均 589 字 | 平均 **598** 字，中位 544，最长 **2502** | 平均 **234** 字，最长 483，<150 字的 6 个 |
| 每个工具是否带「返回值说明」 | — | 有（`NodeCommandSpec` 独立字段） | 无 |
| 审批 payload 类型 | 10 | **15** | 按次审批，无类型 |
| 权限模型 | 一次性审批 | **22 能力组 × READ/WRITE** + 常驻授权 + 历史 | risk 三档（safe/moderate/sensitive） |
| 权限相关界面类 | — | 7 个（审批/待批/理由/历史/任务详情/横幅/决策） | 1 个审批页 |
| 卡片类型 | 19 | 服务端驱动（本地枚举已不在 dex） | 约 10 类渲染器 |
| 原生层 | MCP + agentic runtime（5 个 `.so`） | **全部移除** | 无 |
| 认证/加密栈 | 常规 | OPAQUE 口令、VOPRF、HPKE、ML-KEM / x-wing（后量子）、Hawk、binary transparency | 无（借 OAuth） |
| CVM | `lease_vm` / `bind_cvm` | `cold-lease-cvm`、`cvm/waitlist`、`cvm_migration_status`、`cvm_value_props` | 自建容器沙箱 |
| 文档预览 | — | 本地 xlsx / pptx / docx 渲染（`assets/*viewer`） | 有 `OfficeReader` |
| 主屏入口 | — | AskBar 小部件（Glance） | 无 |
| 年龄验证 | — | `age_verification/{start,status,submit,upload}` + 引导卡 | 无 |

---

## 2. 设备能力：新增的 37 个是什么

```
应用控制   APP_INFO / APP_LIST / APP_OPEN / APP_OPEN_LINK / APP_UPDATE_CHECK / APP_UPDATE_START
            ASSISTANT_SET_DEFAULT / SETTINGS_OPEN / SHORTCUT_ADD_HOME
媒体与音量  MEDIA_CONTROL / MEDIA_NOW_PLAYING / MEDIA_PLAY / MEDIA_VOLUME_SET
勿扰与显示  DND_GET / DND_SET / DISPLAY_BRIGHTNESS_SET / FLASHLIGHT_SET
通讯        MESSAGE_DRAFT / MESSAGE_SEND / EMAIL_COMPOSE / SHARE_CONTENT / CLIPBOARD_SET
照片        PHOTOS_SEARCH / PHOTOS_UPLOAD / PHOTOS_UPLOAD_STATUS / CAMERA_OPEN
时间        TIMER_SET / TIMER_LIST / TIMER_CANCEL
出行与健康  NAVIGATION_START / LOCATION_SET_SHARING_MODE / WORKOUT_START / WORKOUT_CONTROL / WORKOUT_STATUS
通知        NOTIFICATIONS_ANNOUNCE_GET / NOTIFICATIONS_ANNOUNCE_SET
杂项        BUG_REPORT_CREATE
```

读法：这些全是**手机自己才能做的事**。云端 agent 再多浏览器也替不了「打开某个 app」「把勿扰打开」「音量调小」「发一条短信」。
v9 的设备面还只是「读通讯录/日历 + 设闹钟」，v19 是「能操作这台手机」。

---

## 3. 权限：从「逐次弹窗」到「能力组 × 读写」

`NodeHitlCatalog.forCommand()` 把每条命令映射成 `(NodeHitlGroup, NodeHitlAccess)`：

- 22 个组：ALARMS / APPS / BATTERY / BROWSER / BUG_REPORT / CALENDAR / CALL_LOG / CONTACTS / DISPLAY /
  DO_NOT_DISTURB / HEALTH / LOCATION / NAVIGATION / NETWORK / NOTIFICATIONS / OTHER / PHONE_CALL /
  PHOTOS / REMINDERS / SMS / SMS_SEND / SUBSCRIPTIONS
- 两档：[`NodeHitlAccess.READ` | `NodeHitlAccess.WRITE`]

界面侧配套 7 个类：`AgentPermissionApprovalCard`、`AgentPermissionPendingCard`、`AgentPermissionPurposeCard`、
`AgentPermissionDecisionSheet`、`AgentPermissionHistoryDetailsSheet`、`AgentPermissionTaskDetailsSheet`、`AgentPermissionBannerCard`。

设计含义：用户批准的是**「这个能力组、这个读写档」**，不是「这一次调用」。同一组内的后续调用不再打扰；历史里能查「谁在什么时候为了哪件事批了什么」。

我们：`risk` 三档 + 每次调用弹一次审批，没有组、没有常驻、没有历史。用户在真实使用里会把审批当噪音点掉——这正是我们要避免的。

---

## 4. 工具描述：他们写的是「踩坑记录」

45 条本地规格平均 598 字，最长 2502（`calendar.events.create`）。抽样读到的写法（转述，不抄原文）：

- **明确边界**：`alarm.list` 说明「列的是本应用设过的闹钟，不是系统 Clock 里的全部；用户在 Clock 里改过的不会反映」——先堵住「你以为你读到了全部」。
- **反例与纠正**：星期字段是 Calendar 常量（1=周日…7=周六），**不是** ISO 的 1=周一，「直接读会报错一天」。
- **择一规则**：用户说「alarm/wake me」一律用 `alarm.set`，哪怕只有十分钟；说「remind me」才用日历提醒。
- **降级路径**：没有时钟应用时退回应用内闹钟，并说明铃声来源。
- **返回值说明是独立字段**：不是把「返回什么」混在描述里，而是单独一段写给模型看的结果解释。

对照我们：平均 234 字，没有「返回值说明」字段，6 个工具不足 150 字。**这不是文风问题，是模型能不能一次调对的问题。**

---

## 5. 架构变化：原生 MCP 层被拆掉

v9 里有 5 个原生库：`libmcp_server_jni.so`、`libxplat_mcp-sdk_*`（3 个）、`libxplat_agentic_*`（3 个）、`libagentic_runtime_jni.so`。
v19 **一个都不剩**，设备工具枚举反而从 37 涨到 74，且 `NodeCommandSpec` / `NodeHitlCatalog` 都在 Kotlin 侧。

判断（可复核）：设备工具的**定义与执行**搬到了应用进程内（Kotlin node host），MCP 那层传输被去掉。同时新增了大量 Rust 密码学库
（OPAQUE、VOPRF、HPKE、ML-KEM、x-wing、curve25519、argon2、blake2、sha3）与 `cf_hawk`、`binary_transparency`——认证与信道重做了一轮。

对我们的含义：**不要把「设备能力」理解成「再挂一个 MCP server」**。Muse 的走向是应用自己就是 node host，权限在本地判定。

---

## 6. 我们该做什么（按「改动量 ÷ 收益」排序）

### P0 · 工具描述与返回值说明（纯文案，不动契约）

- 每个工具补一段「返回值说明」，独立字段，不混进描述。
- 6 个 <150 字的补齐；给高频工具加「边界/反例/择一规则」三段式。
- 验收：无一条 <200 字；每条都有返回值说明；抽 5 条让模型在无上下文情况下能一次调对（人工核）。

### P1 · 权限模型：能力组 × 读写 + 常驻授权 + 历史

- 服务端：`permissions` 集合（owner、group、access、来源审批、创建/最后使用时间、撤销时间）；
  `GET /api/permissions`、`POST /api/permissions/:id/revoke`；审批通过时写一条常驻记录，执行前按组判定。
- App：权限页（在效列表 + 历史 + 撤销），空态说明「批准过什么会出现在这里」。
- 验收：批一次 → 同组后续调用不再弹；撤销后立刻恢复弹窗；历史能追到来源审批。

### P1 · 设备能力最小集（差异化，需真机）

Expo 侧能直接拿到的先做**只读三件**：电量、位置、通知列表；再加两个低风险写：勿扰开关、手电。
- 每个都按 P0 的规格写描述与返回值；按 P1 的组（BATTERY / LOCATION / NOTIFICATIONS / DO_NOT_DISTURB）挂权限。
- 验收：真机上「把勿扰打开」一句话生效；拒绝授权时给出系统设置入口。

### P2 · 卡片能力协商（动契约，最后做）

客户端上报能渲染的卡片类型，服务端只下发交集。没有这层就加新卡片类型，旧客户端会把它们当纯文本。

---

## 7. 不吸收（写明理由，避免下轮重评）

| 项 | 不做的理由 |
|---|---|
| CVM 租约 / cold-lease / waitlist | 我们的沙箱是容器，租约体系绑定的是他们「每人一台 VM」的云形态 |
| OPAQUE / 后量子认证 | 我们没有自建账号体系，认证借 OAuth；这套投入换不来我们的收益 |
| 年龄验证流程 | 面向美国市场的合规要求，我们不适用 |
| AskBar 主屏小部件 | 需要原生 Glance，Expo 托管层做不了；等有 bare 工程再评估 |
| 19 → 服务端驱动卡片枚举 | 我们已有自有渲染层，先做能力协商，不照搬服务端驱动 |
