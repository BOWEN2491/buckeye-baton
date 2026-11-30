# P4 总控独立技术验收

日期：2026-11-25。复验提交：`372646c7d5338c09a2868b3c8191d1a4dfdcf835`（`codex/p4-implementation`）。

**P4 独立技术验收 K1–K10 全部通过，10/10（100%），无返修项。**

**产品验收（2026-11-30）：通过。** gpt-6.1-terra 用自写 Playwright 脚本在隔离服务上完成浏览器验收（A1–A7、B1–B5、C1–C6 及补测 G1–G5 通过），发现 zh-CN 浏览器下日期显示中文；另发现已取消邀请卡片仍显示 Unread。两项在 70a0861 修复（日期固定 en-US，卡片未读与 unreadCount 同一口径），新增 `tests/e2e/locale.spec.ts`、`tests/e2e/unread-display.spec.ts`；复跑 typecheck、backend 20/20、build、e2e 25/25。用户随后在 3450 预览确认通过。合并 main 按 [RELEASE_PLAN.md](RELEASE_PLAN.md) 的一次性授权在上线阶段进行。

## 独立环境

按用户选择在 worker clone `D:/Codes/Buckeye-baton` 复跑，复用 `node_modules`，删除 `.next` 后重新构建。验收环境的独立性因此较弱。Windows、Node v22.15.1、`NEXT_TELEMETRY_DISABLED=1`。端口为 3430（e2e）、3519（mock）、3440（探针）。

显式使用 `DATABASE_MODE=pglite` 和路径包含 `e2e` 的临时 `PGLITE_DATA_DIR`，注入假的 `OPENAI_API_KEY`。未读取 `.env.local` 或真实 key，真实模型调用 0 次。探针脚本 `probe.mjs`、`snapshot.mjs` 保留在本机临时目录，未提交。此 clone 无 `P4_REVIEW.md` 或 `P4_RECHECK.md`，R1–R3 和 R2 后续项的核对依据为回归复跑与代码审读。

## 复跑结果

| 检查 | 总控结果 |
|---|---|
| `npm run typecheck` | 通过 |
| `npm run test:backend` | 20/20 通过，168 秒 |
| `npm run build` | 通过。设置 `INVITATION_RUNNER_ENABLED=1` 并指向不存在的临时数据库目录，构建期间没有 `[invitations]` 日志，数据库目录未创建 |
| `npm run test:e2e` | 23/23 通过，2.7 分钟。Inbox 9 项、P0–P3 旧旅程 14 项，覆盖 390px |

## 独立抽查

### Activity（runner 关闭，41/41 通过）

- 未提供身份返回 401。非法 filter/limit 返回 400。PATCH 他人消息返回 404。他人的或未知的游标返回 400。已读请求体严格为 `{read:true}`。重复标记已读幂等，未读数减 1，Unread 筛选排除已读条目。
- 五项被拒绝的业务写分别返回 403、403、409、403、400，均未创建消息。引荐只通知提问者和 Mentor，带理由预览。重复引荐返回 409，不创建消息。
- `mentor_reply` 通知项目所有者、提问者和引荐 Staff。提问者的普通评论只通知项目所有者，`follow_up` 通知项目所有者和指定 Mentor。
- 项目所有者删除回复后未产生新消息。四个身份的所有筛选及 `limit=1` 分页 JSON 均无原文，相关条目为 `removed:true`、`preview:null`。
- 自己提问不通知自己。同一收件人同时是项目所有者和提问者时，合并成一条带两个原因的消息。200 个 emoji 的预览按 160 个 Unicode 码点截断，带省略号，无孤立代理项。四个身份的 `limit=1` 分页结果均与完整列表一致，无重复。
- 邀请偏好默认 true，请求体严格校验。非 Staff 读取 status 或 interested-helpers 返回 403。未知问题返回 404。应答未知邀请返回 404。

### GET 无写入与迁移重跑

停服取快照，重启时 PGlite 重跑初始化与种子数据，随后对所有私有 GET 各执行三轮，再停服取快照。前后快照完全一致，包括全部 `inbox_items` 行的 MD5。包含历史引荐与正式回复的新库仍有 0 条 `inbox_items`，确认未回填。

### 邀请（runner 开启）

| 首检收件人 | 类型和目标 | 匹配证据 |
|---|---|---|
| Mia | pickup，Study Room Finder Pilot | Campus Map Kiosk，共同标签 maps |
| Sarah | help，`p3-old-question` | `mentor_reply` 历史 |
| Alex | help，`question-events-shifts` | Finished 项目 Campus Signup 及历史 lessons，共同标签 web/forms，Alex 不是目标项目所有者 |

Kevin 和目标项目所有者均未收到邀请。理由文案未声称解决数量、专家身份或认证。有效期恰为 7×24 小时。

- Sarah 应答 Mia 的邀请返回 404，非法 action 返回 400。Mia 关闭自动邀请后，邀请从 pending 变为 cancelled，`actionable=false`，未读数从 1 降至 0。接受返回 409 `INVITATION_UNAVAILABLE`，Activity 仍可到达，重新启用成功。
- Sarah 接受返回 200，重复接受仍为 200 且 `respondedAt` 相同，随后忽略返回 409。Staff 可在 Interested helpers 查到 Sarah，Student 和 Mentor 查询均返回 403。
- 接受后问题仍为 `needs_referral`。快照中 relations 为 0，引荐只有 fixture 中的一条及后来人工添加的一条。正式回复后 Interested helpers 为空，Sarah 的邀请仍为 accepted，`actionable=false`。
- 两处探针断言经数据复核未发现产品缺陷。一处把 Alex 无邀请的预期设得过宽，另一处在负载比较中包含每次变化的 `asOf`。

### 生产 runner（无浏览器，只读 GET）

| 场景 | 时间 | 结果 |
|---|---|---|
| A：新库，runner 开启 | 03:37:14.576Z | 自动首检创建 3 条 |
| A：第二次检查 | 03:38:14.751Z（约 60.18 秒后） | 新增 0 条，邀请 ID 相同 |
| B：同库重启，runner 开启 | 03:38:53.663Z | 立即检查，新增 0 条，快照 MD5 与 A 结束时一致 |
| C：新库，runner 关闭 | 等待 70 秒 | `enabled:false`、`lastCompletedAt:null`、邀请数为 0，无 `[invitations]` 日志 |

日志仅包含时间与数量摘要，未见帖子正文或 `sk-`。

## 代码审读

- 增量 DDL 定义 CHECK、FK、`UNIQUE("recipientId","eventKey")`、索引和单行派发锁。askQuestion、addPost、refer、deletePost、pickup、项目 PATCH、respond、preferences 和 dispatch 均在事务内先获取 lockDispatch。
- 通知按收件人去重、排除事件发起人，存储不含帖子正文。预览在读取时生成，游标由数据库比较 `("createdAt", id)`。
- 邀请资格复用 P3 的 pendingEvent、questionPriority 和 noPickup。限额与永久去重在持锁后以同一时点计算，GET 只计算有效状态。
- runner 在 `finally` 中调度下次检查，停止后不再调度，轮次不重叠。instrumentation 仅在 nodejs 环境显式启用时启动 runner，构建期间不启动。
- Inbox 页面使用请求代次与单独的 `moreRequest` 丢弃迟到响应并释放忙状态。每 30 秒、窗口获焦和页面恢复可见时刷新。

## 门槛

| 门槛 | 结果 | 主要依据 |
|---|---|---|
| K1 增量 schema、历史、重跑与重启 | 通过 | schema 审读、重启快照一致、含历史的新库零通知、后端迁移测试 |
| K2 角色事件、去重与事务 | 通过 | Activity 探针、后端 `CHECK(false)` 回滚测试、事务审读 |
| K3 私有 Inbox、权限、分页与脱敏 | 通过 | Activity 探针、GET 快照、后端 R1 回归 |
| K4 四角色页面、刷新与恢复 | 通过 | Inbox e2e 9 项，含 R2 和 R2 后续项，页面代码审读 |
| K5 邀请资格与真实证据匹配 | 通过 | 三条邀请均可由规则推导，后端边界测试 |
| K6 限额、永久去重与锁 | 通过（PGlite 串行） | 60 秒后与重启均无重复，每位收件人对同一目标最多一条，后端限额测试与锁审读 |
| K7 邀请应答、到期、取消与开关 | 通过 | 邀请探针、后端过期与周期测试 |
| K8 帮助意向与人工引荐 | 通过 | 邀请探针与快照、e2e 预选引荐 |
| K9 生产 runner、停用、恢复与重启 | 通过 | runner 时间线、构建探针、后端 R3 和代码审读。失败恢复依据仅为测试与审读 |
| K10 完整复跑与旧旅程 | 通过 | 复跑结果表、390px 覆盖及 O1 |

## 观察（不扣分）

- **O1 种子数据会随时间改变邀请数量。** [手动验收剧本](P4_MANUAL_ACCEPTANCE.md) 原日期为 10-24。`question-events-shifts` 已等待超过 3 天，首检因此多给 Alex 一条 help 邀请，从实现报告的 2 条变为本次的 3 条，符合契约。已在剧本邀请旅程中补注。
- **O2 验收环境独立性较弱。** 按用户选择在 worker clone 复跑。
- **O3 生产进程未注入故障。** runner 的失败恢复依据为后端 R3 回归与代码审读。
- **O4 并发验证限于 PGlite 串行逻辑。** 限额与竞争相关检查使用单连接 PGlite。

## Not run

- 真实 PostgreSQL 多连接或多实例。
- Neon、AWS/Amplify 或公开部署。
- 真实身份认证、云端或 serverless 调度。
- 用户产品验收。待安排在独立端口与临时数据库进行，3000 继续提供 P3 预览。
