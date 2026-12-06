#!/bin/sh
set -eu
test "$#" -eq 1
npx vite build --mode showcase --outDir ../../dist/showcase
root=$1
mkdir -p "$root/public"
cp -R dist/showcase/. "$root/public/"
cp showcase/archive.json "$root/public/manifest.json"
cp showcase/server.mjs "$root/"
cat > "$root/package.json" <<'JSON'
{"name":"viewscope-showcase","version":"1.5.0","private":true,"type":"module","engines":{"node":">=18"},"scripts":{"build":"node --check server.mjs","start":"node server.mjs"}}
JSON
