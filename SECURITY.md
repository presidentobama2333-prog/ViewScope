# 安全与隐私

- 不提交真实 `ZHIHU_ACCESS_SECRET`、`ADMIN_TOKEN`、OAuth 密钥、会话密钥、SSH 私钥、`.env` 或数据库。
- `.env.example` 和 `deploy/viewscope.env.example` 仅为配置模板，不将密钥放入 `VITE_` 环境变量。
- 本地演示使用空白密钥、新 SQLite 文件、禁用自动采样。真实运行先核对知乎接口授权和免费额度。
- 不为公网部署开放数据库及内部服务端口。只读网关需要独立合规 HTTPS、精确 CORS 和真实链路验收。CORS 不是身份验证。
- 不在公开 Issue 提交生产日志、用户数据和凭证；发现凭证泄漏时应立即撤销或轮换。
- 公开候选包的静态扫描不等同于渗透测试或版权审查，公开前应由权利人复核。
