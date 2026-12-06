# ViewScope V1.4 运维
将部署压缩包上传到服务器用户的家目录后，从用户自己的新目录解压，运行 `sudo bash deploy/install.sh`。安装脚本使用已构建资产，安装固定 SHA-256 的官方 Node.js 24，服务只监听 127.0.0.1:9000。它以独立账户运行，安装时不开任何公网端口，也不启动定时任务。
 
安装完成后，通过 OrcaTerm 私密输入运行 `sudo bash /opt/viewscope/configure-secrets.sh`。输入不回显。不要将凭证复制到聊天、命令参数或日志。用以下命令只输出业务状态，不打印密钥：
 
```bash
curl -fsS http://127.0.0.1:9000/api/health
curl -fsS http://127.0.0.1:9000/api/quotas
free -m
df -h /var/lib/viewscope
sudo systemctl show viewscope -p MemoryCurrent -p MemoryPeak
```

验收后使用 `sudoedit /etc/viewscope/viewscope.env` 将 SAMPLING_ENABLED 和 RESEARCH_BACKGROUND 改为 true，并重启 viewscope。先保持 SAMPLING_MINUTES=60。启动三个定时器：
 
```bash
sudo systemctl restart viewscope
sudo systemctl enable --now viewscope-sample.timer viewscope-research.timer viewscope-backup.timer
systemctl list-timers 'viewscope-*'
sudo journalctl -u viewscope-sample --no-pager -n 30
curl -fsS http://127.0.0.1:9000/api/sampling/status
```

确认连续两次真实自动写入、官方预算充足后，把 SAMPLING_MINUTES 改为 30，重启 viewscope。定时器每半小时检查配置；采样只在启用的窗口发生。所有调用台账、小时和半小时窗口以及失败状态保存在 SQLite，时间以 UTC 存储。独立部署的热榜预算上限是 60 次/日或官方值中的较低者，默认 24 次/日，半小时配置计划 48 次/日。预算不跨互不共享数据库的旧站，应只保留一个采样器。暂停采样使用 `sudo systemctl disable --now viewscope-sample.timer`，同时把 SAMPLING_ENABLED 改回 false。暂停后后台研究和只读查询仍可运行。
 
备份使用 `sudo systemctl start viewscope-backup.service`，保存于 /var/lib/viewscope/backups，备份前后一致并执行 SQLite quick_check。可从 OrcaTerm 认证下载备份与安装包，提前在免费期限结束前验证异机恢复。不要上传公开位置。恢复时停止计时器和应用，保留原数据库和对应 WAL/SHM 在同一备份目录，复制通过 quick_check 的完整备份到数据路径，设置 viewscope:viewscope、0600，然后启动并检查历史与报告，再恢复调度。凭证应在新机器现场重新配置。免费环境到期前至少提前三天下载最终备份与运行包。
 
公网阶段保持现有 AI Works 版本。服务器侧确认真实采样和研究后，若经授权做受限测试，只使用证书覆盖的 HTTPS 和精确 CORS 原点。仅代理经过验收的只读路径，认证和研究写入优先部署为同源或保留在私有应用。IP 证书不替代面向公众运营所需的备案。

## AI Works 隔离回源测试

在服务器本地使用 `SHOWCASE_ORIGIN=https://<实际隔离预览域名> /opt/viewscope/runtime/bin/node /opt/viewscope/app/node/aiworks-readonly.mjs` 启动可选网关。网关监听 127.0.0.1:9001，只提供热榜与排名趋势的 GET 请求，并为指定的 HTTPS 原点返回 CORS 响应。它使用系统已经采集保存的观测，无需另配知乎密钥，不触发额外采样或研究。管理员认证仍由主应用处理。

本地验证使用 `curl -i -H 'Origin: https://<实际隔离预览域名>' http://127.0.0.1:9001/api/hot`。浏览器 CORS 原点是页面的实际协议、主机及端口，可在独立预览页查看；CORS 只约束浏览器访问，部署公网时仍需在 HTTPS 入口配置限流。通过合规 HTTPS 入口后，使用 VITE_VIEWSCOPE_PUBLIC_API 构建隔离展示版，并验证宿主页 CSP 允许连到该地址。保留已打包的真实快照，回源异常时自动回退。

## 停止运行和迁移

停止三个调度器使用 `sudo systemctl disable --now viewscope-sample.timer viewscope-research.timer viewscope-backup.timer`，停止 HTTP 服务使用 `sudo systemctl stop viewscope`。管理员页面路径为 /admin。登录 Cookie 要求 HTTPS，公开阶段只通过可信的 HTTPS 同源入口提供此页面。

免费期到期前至少三天，先下载部署包并验收备份，再暂停采样和研究定时器，等正在执行的单元退出，启动 `sudo systemctl start viewscope-backup.service` 生成最后一份 SQLite 一致备份。把备份和部署包通过认证连接交给获授权的目标主机，重新进入安全终端设置两项密钥。目标实例通过数据库完整性和报告、热榜读回后，才能恢复计时器。
