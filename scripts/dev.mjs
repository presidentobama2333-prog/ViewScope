import {spawn,spawnSync} from 'node:child_process';
const args=process.argv.slice(2),value=(name,fallback)=>{const i=args.indexOf(name);return i>=0?args[i+1]:fallback;};
const build=spawnSync('npm',['run','build'],{stdio:'inherit'});if(build.status)process.exit(build.status);
const child=spawn(process.execPath,['node_modules/wrangler/bin/wrangler.js','dev','--ip','0.0.0.0','--port',value('--port',process.env.PORT||'5173')],{stdio:'inherit'});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal));child.on('exit',code=>process.exit(code??0));
