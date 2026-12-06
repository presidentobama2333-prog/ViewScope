#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
test "$(id -u)" -eq 0
test -t 0
dest=/etc/viewscope/viewscope.env
test -f "$dest"
IFS= read -rsp '知乎 Access Secret：' access; printf '\n'
IFS= read -rsp '管理员令牌（至少 24 字符）：' admin; printf '\n'
[[ "$access" =~ ^[-_./+=A-Za-z0-9]+$ && "$admin" =~ ^[-_./+=A-Za-z0-9]{24,}$ ]] || { echo '输入格式无效，配置未改动'; exit 1; }
temp=$(mktemp /etc/viewscope/.env.XXXXXXXX)
trap 'rm -f -- "$temp"' EXIT
awk '!/^(ZHIHU_ACCESS_SECRET|ADMIN_TOKEN)=/' "$dest" > "$temp"
printf 'ZHIHU_ACCESS_SECRET=%s\nADMIN_TOKEN=%s\n' "$access" "$admin" >> "$temp"
mv -- "$temp" "$dest"
unset access admin
systemctl restart viewscope.service
echo '服务已重新加载。先在服务器本机确认额度与采样。'
