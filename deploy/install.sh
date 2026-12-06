#!/usr/bin/env bash
set -Eeuo pipefail
umask 027
test "$(id -u)" -eq 0 || { echo 'Run setup with sudo'; exit 1; }
cd "$(dirname "$0")/.."
[[ "$(ps -p 1 -o comm=)" == systemd ]] || { echo 'Ubuntu systemd required'; exit 1; }
test -f dist/server/index.js
command -v curl >/dev/null || { echo 'curl required'; exit 1; }
case "$(uname -m)" in
 x86_64) arch=x64; digest=2fc22187ff0f84142061112bb34fa8e1f5161172f0735b8aa98ba45917fa2369 ;;
 aarch64) arch=arm64; digest=2887a787e600588c0bac69748f8544b5627aff1e6957634225e6f59940297d7b ;;
 *) echo 'Unsupported architecture'; exit 1 ;;
esac
ver=v24.23.0
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
runtime=/opt/viewscope/runtime
install -d -m 0755 "$runtime"
if ! "$runtime/bin/node" --version 2>/dev/null | grep -qx "$ver"; then
  file=node-$ver-linux-$arch.tar.xz
  curl --fail --silent --show-error --retry 2 --max-time 180 "https://nodejs.org/dist/$ver/$file" -o "$work/$file"
  echo "$digest  $work/$file" | sha256sum --check --status
  tar -xJf "$work/$file" --strip-components=1 -C "$runtime"
fi
getent passwd viewscope >/dev/null || useradd --system --user-group --home-dir /var/lib/viewscope --shell /usr/sbin/nologin viewscope
install -d -m 0755 /opt/viewscope/app
install -d -m 0700 -o viewscope -g viewscope /var/lib/viewscope /var/lib/viewscope/backups
install -d -m 0700 /etc/viewscope
cp -R node db data dist package.json /opt/viewscope/app/
chown -R root:viewscope /opt/viewscope/app
chmod -R g+rX,go-w /opt/viewscope/app
if [[ ! -f /etc/viewscope/viewscope.env ]]; then
 install -m 0600 deploy/viewscope.env.example /etc/viewscope/viewscope.env
fi
install -m 0700 deploy/configure-secrets.sh /opt/viewscope/configure-secrets.sh
for file in deploy/*.service deploy/*.timer; do install -m 0644 "$file" /etc/systemd/system/; done
runuser -u viewscope -- env VIEWSCOPE_DB_PATH=/var/lib/viewscope/viewscope.sqlite "$runtime/bin/node" /opt/viewscope/app/node/import-snapshot.mjs /opt/viewscope/app/data/public-snapshot.json
systemctl daemon-reload
systemctl enable --now viewscope.service
systemctl restart viewscope.service
for i in {1..20}; do
  if curl -fsS --max-time 2 http://127.0.0.1:9000/api/health; then printf '\n'; exit 0; fi
  sleep 1
done
systemctl is-active viewscope.service
exit 1
