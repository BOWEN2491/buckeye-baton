# Buckeye Baton：现阶段项目总览

更新：2026-10-24。本文用于快速理解项目；详细已批准规则见 MVP_SPEC.md，实际接口见 API_CONTRACT.md。

## 我们要解决什么

前一组学生完成或暂停项目后，经验、未完成部分和导师建议容易随团队散去。Buckeye Baton 让这些内容留在项目中，帮助下一组找到起点，并通过 Staff 连接合适的 Mentor。

**一句话定位：面向 OSU 学生的项目交接、接棒与导师连接平台。**

项目是一个团队负责的一次有明确目标的实践。经验直接嵌在项目里；代码通过 GitHub、演示和文档链接访问。

## 产品如何运作

浏览项目 → 阅读成果与经验 → 选择重现 / 继续 / 改进 → 创建自己的关联项目 → 提出具体问题 → Staff 引荐 Mentor → Mentor 回复 → 更新进展和成果 → 来源团队看见后续贡献。

| 项目状态 | 内容重点 |
|---|---|
| Ongoing | 目标、当前进展、项目问题与指导 |
| Finished | 成果、问题及解决方式、给下一组的建议 |
| Paused | 暂停原因、重做建议、可复用材料 |

Student 负责项目与经验、提问和推进；Staff 针对问题找人并说明引荐理由；Mentor 提供指导。导师参与不是发布或接棒的前提。

## 已实现与下一步

最新分级路线见EXECUTION_ROADMAP.md。P2含评论删除已通过验收，main合并未获最新授权；P3最终产品修订及Detail38e4901现已通过用户验收。P4已在codex/p4-implementation实现（372646c），独立技术验收K1–K10通过10/10，见[P4_ACCEPTANCE.md](P4_ACCEPTANCE.md)，2026-11-30用户产品验收通过（70a0861）。上线方案见[RELEASE_PLAN.md](RELEASE_PLAN.md)。3000保留P3预览，旧P1/P2服务已停、数据库与配置保留。

| 状态 | 功能 |
|---|---|
| 已实现 | 项目首页、关键词搜索与状态筛选、创建项目、三状态详情、所有者编辑、重复经验条目增删、校验后保存状态、刷新持久化、四身份演示 |
| 已清理 | 独立 Lesson 页面/表单/讨论界面、逐条采用面板和统计；旧 Lesson 链接跳回项目，旧采用写接口返回 410 |
| P1 已实现并本地验收 | 三种接棒创建关联项目、来源与后续链接、项目问题、人工引荐、Mentor 多轮回复、角色工作台；旧期望日期UI已在P3撤下 |
| P2 总控及用户验收通过，待main合并 | 所有者确认的AI简介与标签、Mentor Awaiting reply计数、评论删除；见P2_ACCEPTANCE.md |
| P3 总控及修订产品验收通过 | 年龄规则推荐/工作台Priority、Suggestions与Detail、按状态编辑表单；无期限分/日期UI，R1关闭 |
| P4 技术验收10/10及用户产品验收通过 | 所有角色Activity Inbox、匹配自动邀请、限频去重、接受/忽略/设置；P4_AGENT_TASK与P4_CONTRACT为入口 |
| 暂缓 | AI导师推荐、真实登录、邮件/推送、上传、完整 Git fork、网页代码编辑、复杂接力图、Office Hours、活动报名和行业内容 Feed |

状态切换保留过去内容；接棒创建新项目，原项目与所有权不变。关系数量不等于成功数量。

## 技术实现

- Next.js 15 App Router + React + TypeScript：页面和 /api 接口位于同一个应用。
- Tailwind 与自定义 CSS：沿用现有导航及三状态内容布局。
- Node.js 22；通过 pg 接入 PostgreSQL。当前运行使用显式启用的本地持久 PGlite，单数据目录只运行一个应用进程。
- Project.reflection 使用 JSONB 保存进展、成果、问题经验、下一组建议、暂停原因、重做建议和材料。新增字段的迁移可重复执行，旧记录不重置。
- 服务端校验所有者、输入和状态必填内容；PATCH 在事务内合并并校验后保存。
- 四个演示身份通过 x-demo-user-id 切换，属于演示机制，未实现真实认证。
- 总控对提交 61ff34b 独立通过类型检查、生产构建/启动、5 个后端测试和 7 个浏览器测试，P1 十项本地验收通过；详见 P1_ACCEPTANCE.md。真实 PostgreSQL 多连接、Neon/AWS 与公网部署未验证。

## 设计稿的地位

队友已交付 design/relay/ 的接棒与问题—引荐—回复原型。P1 已按冻结契约实现其中批准部分；原型中其余扩展仍不自动纳入范围。

仍暂缓：Ongoing接棒、共同所有者、自动延续Mentor、选择性复制、帖子编辑。评论删除已实现并验收；继续遵守“保留历史、单所有者、人工引荐”。自动邀请接受不改变这些权限。

design/cards/ 只取视觉与内容结构，旧 AI/采用数字不恢复；design/feed/ 属于后续构想。开发前以仓库规格协调差异，不将外部文档的“已确认”字样视为本仓库需求已更新。

## 仓库与协作

- main包含P0/P1；本轮协调基线origin/codex/p4-integration包含验收P2/P3和P4文档。main合并另按明确授权。
- 总控目录：C:/Users/23678/.codex/workspaces/buckeye-baton；worker按任务用独立clone/worktree，不能覆盖活跃预览。
- 旧前后端预备分支与工作目录没有独立提交或未提交内容，已清理。
- 后续按具体任务创建短期 codex/ 分支，合入 main 后清理；不预先维护永久 frontend/backend 分支。
- Downloads 里的设计原件是交付来源，不是 Git 仓库。后续协作使用仓库内 design/。
- 旧实施记录在 docs/legacy/，用于追溯，不作为当前操作指南。

入口：README.md（启动）、PROJECT_CONTEXT.md（当前状态）、MVP_SPEC.md（批准范围）、API_CONTRACT.md（运行接口）、PHASE1_ACCEPTANCE.md（当前验收）、ACCEPTANCE.md（完整未来目标）、HANDOFF.md（协作）。
