# Buckeye Baton 收尾与上线方案

2026-11-30。比赛已结束，项目继续由用户自行完成。本方案由 Kiro 与 Codex 各自独立出方案后合并，用户已确认：数据库 Neon（托管 PostgreSQL），部署 AWS Amplify（比赛 credit 2026-12-24 到期），公网保留演示身份并标注 “Public demo · fictional data”，一次性授权（技术验收与产品验收通过后可合并 main、部署、推送，部署前只停一次核对清单）。

## 已定选择

| 项 | 选择 |
|---|---|
| 数据库 | Neon，pooled TLS 连接，测试用 Neon 分支库 |
| 托管 | Amplify Hosting（WEB_COMPUTE、Node 22），关闭自动构建，手动发布 |
| 自动邀请 | 云上关闭 `instrumentation.ts` 的 60 秒循环；EventBridge Scheduler `rate(1 minute)` 直接调用派发 Lambda（仅 IAM 可调用，不开公开 HTTP 入口）；本地常驻 Node 仍用原 runner |
| 密钥 | 构建时写入 `.env.production`（Amplify 官方做法；账号仅用户本人） |
| OpenAI | 公网不配置 key；P2 用预先生成的虚构简介 |
| 定时器 | 长期开启；credit 到期前按用户决定保留或清理 AWS 资源，并设置 AWS Budgets 提醒 |

## 阶段

1. **P4 收尾**：日期固定 en-US；已取消/到期邀请不再显示 Unread/Mark as read；全量复跑；独立端口预览；用户产品验收。
2. **云端改造**（Codex 写，Kiro 审与复跑）：派发 Lambda 与 SAM 模板、`amplify.yml`、独立迁移命令（不依赖 `.env.local`、迁移与演示数据分开）、Staff 状态卡改为显示调度配置和数据库最近成功/失败时间、身份接口 `Cache-Control: private, no-store`、P4 契约 §9 修订与 DECISIONS 记录。
3. **真实 PostgreSQL 验证**：Neon 分支库上多连接测试双派发、派发与回复/接棒/关闭邀请竞争、事务回滚、限额去重、微秒排序、删帖不泄露。
4. **发布前核对（唯一一次停顿）**：候选 SHA、合并方式、地区与预算、环境变量、定时器开关、回退办法。
5. **合并与上线**：完整 PR 合入 main（取代仅含 P2 的 #3）；先预发布分支 + Neon 测试库冒烟，再发布生产；核对线上 SHA、`/api/health` 为 postgres、四身份读写、无缓存串读、无浏览器时定时器产生邀请且不重复。
6. **作品展示**：相对时间、可重复导入的演示数据；README 项目介绍与上线地址；简短演示说明。
7. **可选**：整理 `src/server/api.ts` 压缩写法；状态文档收敛到单一来源。
8. **credit 到期处理**：12-24 前列出 AWS 资源与预计费用，按用户决定保留或清理。

## 只有用户能做的事

- 阶段 1 末：产品验收（20–30 分钟）。
- 阶段 2 期间：开通/确认 AWS 账号与 credit、MFA、Budgets 提醒；开通 Neon（20–30 分钟）。
- 给 Kiro 一个权限受限的 AWS CLI 配置（推荐 `aws configure sso`，10–15 分钟）；可在 `permissions.yaml` 加 `aws *`、`sam *`。
- 在 Amplify 和 Lambda 配置中粘贴 Neon 连接串（5–10 分钟）。
- 浏览器内授权 Amplify GitHub App，仅此仓库（5 分钟）。
- 阶段 4 核对清单（10 分钟）。

## 风险

- Lambda/Neon 冷启动与派发查询耗时需实测，超时则优化查询。
- 地区连通、`pg` 打包、超时预算只能在预发布环境确认。
- 费用：每月约 43,200 次调度，加 Neon 持续计算；credit 到期后按量计费，需按实际账单核对。
- 公网站点共享可写，展示前重新导入演示数据。
