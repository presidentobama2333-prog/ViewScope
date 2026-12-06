import { build } from 'esbuild';
import { mkdir, writeFile, copyFile } from 'node:fs/promises';

for (const [name, entry] of [['sampler', 'sampler-entry'], ['http', 'http-entry']]) {
  const root = `dist/cloudbase/${name}`;
  await mkdir(root, { recursive: true });
  await build({ entryPoints: [`cloudbase/${entry}.ts`], outfile: `${root}/index.js`, bundle: true,
    platform: 'node', target: 'node20', format: 'cjs', external: ['@cloudbase/node-sdk'] });
  await writeFile(`${root}/package.json`, JSON.stringify({ name: 'viewscope-' + name, version: '1.3.0',
    private: true, dependencies: { '@cloudbase/node-sdk': '4.0.0' } }, null, 2) + '\n');
  if (name === 'sampler') await copyFile('cloudbase/config.json', `${root}/config.json`);
  else await writeFile(`${root}/scf_bootstrap`, '#!/bin/sh\nexport PORT=9000\nexec node index.js\n', { mode: 0o755 });
}

await build({entryPoints:['node/live-http.ts'],outfile:'dist/live-hot.cjs',bundle:true,platform:'node',target:'node20',format:'cjs'});
