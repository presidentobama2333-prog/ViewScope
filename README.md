# 知见 · ViewScope

**热点之外，看见观点。**

知乎黑客松 S3 · AI × 知识与探索 · V1.5 参赛版本

[正式作品：知乎 AI Works](https://www.zhihu.com/project/detail/240995)

知见把知乎热点讨论中的事实主张、观点、依据与适用条件组织为可交互的论证网络，并以真实时间材料比较跨期讨论，以实际采样记录观察热榜变化。它不以模型置信度代替事实核验，也不将点赞数直接解释为某条主张的认可度。

## 已实现的功能

- **事实—观点网络**：区分事实主张与观点，支持、限定、延伸等关系附理由和原始材料链接。
- **历史视角**：检索过往材料，区分内容创建时间、事件时间和观察时间；跨期类比不等于观点传播或因果证明。
- **热榜趋势**：真实排名快照、缺失窗口保留、多议题对比、动画及导出。
- **研究引擎**：知乎热榜、站内搜索、全网搜索与直答，配合结构化提取、证据复核与任务阶段控制。
- **独立运行**：Node.js 24、Hono、SQLite、systemd 定时采样、调用预算、管理鉴权和备份。

## 参赛成果与运行边界

| 公开 V1.5 数据（北京时间 2026-12-06 19:31 左右） | 数量 |
|---|---:|
| 当次热榜 | 30 |
| 精选研究 | 5 |
| 议题 | 60 |
| 真实采样窗口 | 23 |
| 排名记录 | 350 |

护学岗案例覆盖 2023—2026 年，审定稿含 13 份来源及时间材料、11 条主张、4 条关系。公开 AI Works 版是可交互的只读快照；私有独立服务器已验证每半小时采样及真实后台研究，但公开动态 HTTPS 回源尚未完成验收。两者不可混称。真实数据请通过正式作品体验。

## 本地快速体验（无需知乎密钥）

需要 Git、Node.js **24 LTS** 和 npm。先进入仓库根目录：

```bash
npm ci
npm run check
npm run test:node
npm run start:node
```

浏览器访问 `http://localhost:9000`。使用新数据库且未配置知乎密钥时，应用提供明确标记的合成演示模式；演示材料和排名不是知乎真实数据。无需部署腾讯云，不会自动启动采样定时器。不要在本地演示时加载生产环境凭证。

## 工程目录

```text
apps/
  web/                 React 界面、图谱、趋势、证据检查
  api/                 Hono API、鉴权、任务与数据访问
packages/
  zhihu/               知乎官方接口客户端
  ai/                  直答模型调用及预算管理
  research/            检索计划、主张、候选关系、历史对齐
  shared/              类型与合成演示材料
  visualizations/      图谱布局
node/                  Node 独立服务、SQLite、采样、备份
cloudbase/             备选部署适配（非当前生产方案）
db/migrations/         SQLite / D1 迁移
drizzle/              托管迁移镜像
deploy/               Linux 安装、systemd 与配置模板
scripts/              构建、导出、复核工具
showcase/             AI Works 只读展示服务
tests/                单元、集成、磁盘 SQLite 与浏览器测试
docs/                 架构、验收及安全边界
.github/workflows/    GitHub Actions 工程检查
```

## 结构与数据流

```mermaid
flowchart LR
 A[知乎开放 API] --> B[采样与多阶段研究]
 B --> C[SQLite 持久化]
 C --> D[Hono API / React 私有应用]
 C --> E[只读导出与证据复核]
 E --> F[AI Works 公开静态展示]
 G[systemd timer] --> B
```

真实服务部署见 [deploy/README.md](deploy/README.md)，工程说明见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)，测试范围见 [docs/VALIDATION.md](docs/VALIDATION.md)。

## 数据与复现范围

本仓库候选包基于 V1.5 完整工程源码，保留核心程序、数据库迁移、测试、依赖锁及部署脚本。为避免未经确认的第三方内容再分发，未附生产数据快照、审定报告 JSON、数据库与日志。真实快照导入、生产快照回归和只读展示构建需要另行取得可合法使用的资料，见 [data/README.md](data/README.md)。个案复核脚本和迁移仍包含引用链接及少量证据文本，发布者应确认其引用和授权范围。第三方内容与依赖不因项目代码公开而改变原有权利归属。

## 工程检查与贡献

`npm run check` 包含类型检查、Vitest 测试和构建；`npm run test:node` 验证磁盘 SQLite；Playwright 测试按文档运行。GitHub Actions 配置仅执行无密钥检查，不调用真实知乎服务。欢迎提交可复现的问题和测试，不要在 Issue 或 PR 中粘贴真实密钥、用户数据和生产数据库。

代码开源许可证由项目权利人发布前确认；第三方依赖按各自许可证使用。安全说明：[SECURITY.md](SECURITY.md)。
