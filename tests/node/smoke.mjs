import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { spawn, execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const directory = await mkdtemp(join(tmpdir(), 'viewscope-smoke-'));
const env = { ...process.env, VIEWSCOPE_DB_PATH: join(directory, 'smoke.sqlite'), PORT: '18139',
 PUBLIC_ORIGIN: 'http://127.0.0.1:18139', SAMPLING_ENABLED: 'false', ZHIHU_ACCESS_SECRET: '', ADMIN_TOKEN: '' };
let child;
try {
  for (let count=0; count<2; count++) {
    const result = execFileSync(process.execPath, ['node/import-snapshot.mjs', 'data/public-snapshot.json'], {env, encoding:'utf8'});
    assert.equal(JSON.parse(result).exportedReports,4);
  }
  const disabled = execFileSync(process.execPath,['node/collect.mjs'],{env,encoding:'utf8'});
  assert.equal(JSON.parse(disabled).status,'disabled');
  child = spawn(process.execPath,['node/server.mjs'],{env,stdio:'inherit'});
  for(let i=0;i<40;i++){
    try{await fetch(env.PUBLIC_ORIGIN+'/api/health');break;}
    catch{await new Promise(resolve=>setTimeout(resolve,100));}
  }
  const read=path=>fetch(env.PUBLIC_ORIGIN+path).then(response=>response.json());
  const [health,hot,featured,status] = await Promise.all(['/api/health','/api/hot','/api/featured','/api/sampling/status'].map(read));
  assert.equal(health.version,'1.4.0');
  assert.equal(hot.items.length,30);
  assert.equal(hot.imported,true);
  assert.equal(featured.items.length,4);
  assert.equal(status.intervalMinutes,60);
  assert.equal((await fetch(env.PUBLIC_ORIGIN+'/api/maintenance/collect',{method:'POST'})).status,401);
  console.log(JSON.stringify({runtime:health.version,ranked:hot.items.length,featured:featured.items.length,publicWriteRejected:true,disabledSwitch:true}));
} finally {
  if (child&&child.exitCode===null) {
    const exited=new Promise(resolve=>child.once('exit',resolve));
    child.kill();
    await exited;
  }
  await rm(directory,{recursive:true,force:true});
}
