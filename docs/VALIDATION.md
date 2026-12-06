# 验收与复现边界

2026-12-06 原始 V1.4 / V1.5 项目验收报告记录：类型检查、71 项单元及集成测试、1 项磁盘 SQLite 测试通过；V1.5 真实快照桌面 Chromium 与 iPhone 13 视口模拟各 3 项通过；独立服务器完成真实半小时采样、快速及深度研究、进程重启读回和生产备份恢复。以上是历史实际验收，不是本公开候选包的新测试结果。

本次整理在容器 Node v22.16.0 下重新执行 `node --test tests/node/*.test.mjs`，1 项通过。离线 npm 依赖安装由于缓存缺失失败，因此尚未重新执行完整构建和 Vitest 测试。目标运行版本仍为 Node.js 24。GitHub Actions 已配置，需实际推送后观察运行结果；不预填通过徽章。

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run test:node
```

真实快照相关回归需要授权数据，见 `data/README.md`。真实上游 429 恢复、整机重启、异机恢复及公开动态 HTTPS 接入尚无完整实际验收证据。不得用模拟测试替代生产证明。
