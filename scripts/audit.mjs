import {readFileSync,readdirSync,existsSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const results=[];
function check(name,ok,detail){results.push({name,passed:ok,detail});if(!ok)process.exitCode=1;}
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
check('迁移SQL镜像一致',readdirSync('db/migrations').filter(p=>p.endsWith('.sql')).every(p=>existsSync('drizzle/'+p)&&sha('db/migrations/'+p)===sha('drizzle/'+p)),'本地Wrangler和托管Drizzle读取同一SQL');
check('临时诊断路由已移除',!existsSync('apps/api/upgrade-audit.ts')&&!readFileSync('apps/api/index.ts','utf8').includes("app.route('/api/upgrade-audit'"),'生产不保留测试专用入口');
const tracked=execFileSync('git',['ls-files'],{encoding:'utf8'}).split('\n');check('敏感本地配置未追踪',!tracked.some(p=>/^(\.dev\.vars|\.env)$/.test(p)),'仅检查是否追踪，不输出配置值');
const env=readFileSync('.env.example','utf8');check('配置模板无长密钥值',!env.split('\n').some(s=>/^[A-Z_]+=.{25}/.test(s)),'示例为空值或非敏感开关');
const js=readdirSync('dist/client/assets').filter(p=>p.endsWith('.js')).map(p=>readFileSync('dist/client/assets/'+p,'utf8')).join('\n');
check('测试token不在前端产物',!['fixture-user-token','fixture-secret','test-only-admin'].some(s=>js.includes(s)),'测试夹具未进入浏览器bundle');
const secretValues=['ZHIHU_ACCESS_SECRET','AI_API_KEY','ZHIHU_OAUTH_APP_KEY','SESSION_ENCRYPTION_KEY'].map(k=>process.env[k]).filter(v=>v&&v.length>8);
check('已配置环境密钥值不在前端',secretValues.every(v=>!js.includes(v)),`本次实际扫描${secretValues.length}个已配置值；0个时不能视为真实密钥泄漏验证`);
const report={time:new Date().toISOString(),results,limitations:'未配置真实密钥；这不是渗透测试或生产OAuth安全认证。'};writeFileSync('docs/security-audit.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
