import {build} from 'esbuild';
import {readdir,readFile,mkdir,writeFile,cp} from 'node:fs/promises';
import path from 'node:path';
const files={};
async function walk(dir){for(const d of await readdir(dir,{withFileTypes:true})){const p=path.join(dir,d.name);if(d.isDirectory())await walk(p);else{const ext=path.extname(p);files['/'+path.relative('dist/client',p)]={body:await readFile(p,'utf8'),type:({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml'})[ext]||'text/plain'};}}}
await walk('dist/client');await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});
await build({entryPoints:['apps/api/index.ts'],bundle:true,format:'esm',target:'es2022',platform:'browser',outfile:'dist/server/index.js',minify:true,plugins:[{name:'assets',setup(b){b.onResolve({filter:/^virtual:assets$/},()=>({path:'virtual:assets',namespace:'virtual'}));b.onLoad({filter:/.*/,namespace:'virtual'},()=>({contents:`export const assets=${JSON.stringify(files)}`,loader:'js'}));}}]});
try { await cp('.openai/hosting.json','dist/.openai/hosting.json'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
console.log('Built React assets + Hono Worker. Embedded static assets; no CLI binary.');
