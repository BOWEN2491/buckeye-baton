# Buckeye Baton 上线记录与方案

2026-11-30。比赛结束后由用户继续完成。Kiro 与 Codex 各自出方案后合并，用户确认：Neon（托管 PostgreSQL）+ AWS Amplify；公网保留四个演示身份，标注 “Public demo · fictional data · shared by every visitor”；公网不配置 OpenAI key；一次性授权合并 main、部署、推送，部署前停一次核对清单（已确认）。

## 基线更正

本地 clone 曾长期停在 `codex/p4-implementation`（372646c），而远端 main 已于 2026-10-25 合并 P2–P4、P4 产品修订（[P4_PRODUCT_REVISION.md](P4_PRODUCT_REVISION.md)：仅接棒邀请、删帖通知仅删除者可见）和 P5（导师匹配、GitHub Topics）。`codex/p4-implementation` 上 11-25 之后的验收与状态文档针对被取代的 P4，仅作历史。上线工作在 `codex/release`（最新 main + 下列提交）上重做并重新验证。

## 已定配置

| 项 | 选择 |
|---|---|
| 数据库 | Neon production 分支（us-east-2），pooled TLS `sslmode=verify-full`；test 分支用于 `npm run test:pg` |
| 托管 | Amplify Hosting（us-east-1，WEB_COMPUTE，Node 22），关闭自动构建，手动发布 main |
| 定时任务 | EventBridge Scheduler `rate(1 minute)` 调用 IAM-only Lambda（us-east-2，`infra/dispatch`）：一次锁内邀请派发，再处理最多 10 个 AI 任务；无公开派发端点 |
| AI | 公网无 OpenAI key：AI 任务以 `AI_CONFIG_MISSING` 立即失败，侧栏提示 AI 关闭，Staff 可手动引荐；模拟数据的预计算简介/分数照常展示 |
| 数据 | 迁移 + 基础虚构数据 + 20 个 `[Simulation]` 项目和 4 位模拟导师 |
| 费用 | 比赛/免费 credit 已于 2026-11-30 到期；AWS 预计每月约 1–2 美元，已有 Zero-Spend Budget 提醒。Neon 每分钟被唤醒，免费计算时长可能不足，必要时把调度改为 10 分钟 |

## 验证

`codex/release`：typecheck；backend 33/33；build；e2e 26/26（main 原 24 + 日期/未读 2）；Neon test 分支 `npm run test:pg` 10/10（去掉派发锁 `FOR UPDATE` 时 7/10 失败）；gpt-6.1-terra 在隔离服务（mock AI/GitHub）上的 P5 浏览器验收 14/14（P5-1…7、P4 修订、日期与未读修复、390px、键盘、控制台）。真实 OpenAI 与真实 GitHub 未在公网调用。

## 回退

网站：Amplify 重新部署上一成功任务或停用 main 分支。定时任务：`ScheduleState=DISABLED` 重新部署，或 `sam delete --stack-name buckeye-baton-dispatch`。数据：数据均为虚构，可重新导入。

## 未做

真实认证、公网 AI、Neon 密码重置（用户暂缓；该连接串曾出现在对话中）、多实例/高负载压测、自定义域名。

## 下线（2026-12）

AWS credit 到期后按用户要求撤下全部 AWS 部署：已删除 Amplify 应用 d2ecl6j8pyl1km（含 main 分支与构建日志组）、CloudFormation 栈 buckeye-baton-dispatch（Lambda、定时器、IAM 角色、日志组）、aws-sam-cli-managed-default 栈与其 S3 桶；复查无残留，公网地址已失效。保留：GitHub 代码、Neon 数据库（免费计划）、AWS 账号与 Zero-Spend Budget。账号中与本项目无关的 /aws/ecs/default/twitch-b589 日志组未动。重新上线按上文与 infra/dispatch/README.md，约 15 分钟。
