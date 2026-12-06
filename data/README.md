# 数据使用说明

公开代码候选包不附真实知乎数据。默认使用 `packages/shared/demo.ts` 的合成演示。正式作品的真实研究与排名可通过 README 的知乎链接体验。

经权利人及平台授权后，才可在本地放置 `data/public-snapshot.json`、`showcase/archive.json`、`showcase/school-review.json`，使用原始导入/构建流程。三个文件已加入 .gitignore。不要把真实数据文件强制加入 Git。

原始工程中的快照导入烟雾测试 `node tests/node/smoke.mjs` 需要初始 V1.4 数据（4份报告），生产展示浏览器测试需要 V1.5 审定快照。独立演示、单元测试和磁盘 SQLite 测试不需要这些数据。部署脚本 `deploy/install.sh` 当前要求已构建 `dist` 与原始授权快照；无快照请使用 README 本地体验流程，不要直接运行生产安装脚本。

授权快照构建（仅在文件具备且获准使用时）：

```bash
npm ci
sh scripts/build-showcase.sh ./out-showcase
PORT=3000 node out-showcase/server.mjs
```

完整导出参数见 `scripts/export-showcase.mjs`。真实生产数据不得因复制到本地而默认拥有再分发权限。
