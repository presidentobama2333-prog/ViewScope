# 工程架构

| 模块 | 职责 | 代码入口 |
|---|---|---|
| 前端 | 热点、图谱、趋势、报告与游客偏好 | `apps/web/src/main.tsx` |
| HTTP API | 数据查询、任务提交、管理与认证 | `apps/api/index.ts`, `auth.ts`, `jobs.ts` |
| 研究 | 历史检索、事实与观点、关系筛选及报告 | `packages/research/` |
| 上游 | 知乎开放 API、直答调用 | `packages/zhihu/client.ts`, `packages/ai/zhida.ts` |
| 存储 | 持久化、事务、迁移与备份 | `node/sqlite.mjs`, `node/backup.mjs`, `db/migrations/` |
| 调度 | 热榜采样与后台研究 | `node/collect.mjs`, `node/research-tick.mjs`, `deploy/*.timer` |
| 公开展示 | 快照导出、真实与演示数据区分、可选只读回源 | `scripts/export-showcase.mjs`, `apps/web/src/showcase.ts`, `node/aiworks-readonly.mjs` |

独立服务默认回环监听。密钥仅由服务端环境提供；部署模板默认关闭采样与后台研究。调用预算、失败、缺失窗口和重复触发均应保留真实状态。

CloudBase 适配与 Worker 兼容代码作为历史及备选实现保留，不代表已在 CloudBase 上完成生产部署。推荐从 Node 独立入口运行。
