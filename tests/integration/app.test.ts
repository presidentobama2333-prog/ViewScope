import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
// @ts-ignore Node's built-in SQLite executes the actual migration.
import {DatabaseSync} from 'node:sqlite';
// @ts-ignore test runtime FS
import {readFileSync} from 'node:fs';
import {app} from '../../apps/api/index';
import {collect} from '../../apps/api/data';
import {ZhihuZhidaProvider} from '../../packages/ai/zhida';
import {z} from 'zod';
import {enqueue,tick} from '../../apps/api/jobs';
import type {Env} from '../../apps/api/types';
let sqlite:any,env:Env;
function database(){return {prepare(sql:string){let values:any[]=[];return {bind(...v:any[]){values=v;return this;},async first(){const row=sqlite.prepare(sql).get(...values);return row||null;},async all(){return {results:sqlite.prepare(sql).all(...values)};},async run(){const r=sqlite.prepare(sql).run(...values);return {meta:{changes:Number(r.changes)},success:true};}};},async batch(statements:any[]){sqlite.exec('BEGIN');try{const out=[];for(const s of statements)out.push(await s.run());sqlite.exec('COMMIT');return out;}catch(e){sqlite.exec('ROLLBACK');throw e;}}} as unknown as D1Database;}
beforeEach(()=>{sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync('db/migrations/0000_init.sql','utf8'));sqlite.exec(readFileSync('db/migrations/0001_zhida_budget.sql','utf8'));sqlite.exec(readFileSync('db/migrations/0002_sample_observed_time.sql','utf8'));sqlite.exec(readFileSync('db/migrations/0003_operations.sql','utf8'));env={DB:database(),ADMIN_TOKEN:'test-only-admin'};});
afterEach(()=>{sqlite.close();vi.unstubAllGlobals();});
const req=(path:string,init?:RequestInit)=>app.request('https://local.test'+path,init,env);
const quota={Code:0,Data:['hot_list','question_discovery','zhihu_search','global_search','zhida_openai'].map(APIID=>({APIID,APIName:APIID,TotalQuota:100,TotalUsed:0,RemainingQuota:100}))};
function upstream(empty=false){return vi.fn(async(input:any,init?:RequestInit)=>{const u=String(input);if(u.includes('/quota'))return new Response(JSON.stringify(quota));if(u.includes('hot_list'))return new Response(JSON.stringify({Code:0,Data:{Total:empty?0:2,Items:empty?[]:[{Title:'AI教育',Url:'https://www.zhihu.com/question/11',Summary:'摘要',ThumbnailUrl:''},{Title:'经济',Url:'https://www.zhihu.com/question/12',Summary:'',ThumbnailUrl:''}]}}));if(u.includes('question_answers'))return new Response(JSON.stringify({Code:0,Data:{Items:[{ContentType:'answer',Url:'https://www.zhihu.com/question/11/answer/10',Summary:'只有在保留独立练习的条件下，AI辅助才能增加反馈效率。'}],Paging:{IsEnd:false}}}));if(u.includes('chat/completions')){const b=JSON.parse(String(init?.body||'{}')),prompt=b.messages?.[0]?.content||'';const content=b.model==='zhida-fast-1p5'?JSON.stringify({category:'教育',summary:'AI与学习'}):b.model==='zhida-agent'?'教育 技术 历史线索待核实':prompt.includes('只从摘要提取')?JSON.stringify({claims:[{id:'c0',text:'只有在保留独立练习的条件下，AI辅助才能增加反馈效率。',kind:'policy',stance:'条件视角',scope:'独立练习',confidence:.8,evidence:[{sourceId:'www_zhihu_com_question_11_answer_10',excerpt:'只有在保留独立练习的条件下，AI辅助才能增加反馈效率。'}]}],edges:[]}):JSON.stringify({edges:[],disagreements:[]});return new Response(JSON.stringify({choices:[{message:{content}}]}));}return new Response(JSON.stringify({Code:0,Data:{HasMore:false,Items:[{Title:'AI教育',Url:'https://www.zhihu.com/question/11/answer/10?track=1',ContentText:'只有在保留独立练习的条件下，AI辅助才能增加反馈效率。',EditTime:1700000000}]}}));});}
describe('真实SQLite迁移 + Hono集成（知乎上游为fixture）',()=>{
 it('游客默认演示，后台拒绝未授权，OAuth保持禁用',async()=>{expect((await(await req('/api/hot')).json() as any).mode).toBe('demo');expect((await req('/api/admin/metrics')).status).toBe(401);expect((await req('/api/auth/zhihu/start')).status).toBe(503);});
 it('演示报告、来源、历史接口可连通',async()=>{for(const p of ['/api/analyses/report-demo-1/report','/api/analyses/report-demo-1/evidence','/api/evolution/report-demo-1'])expect((await req(p)).status).toBe(200);});
 it('管理HTTP端点未配置ADMIN_TOKEN也拒绝',async()=>{env.ADMIN_TOKEN=undefined;expect((await req('/api/admin/metrics',{headers:{Authorization:'Bearer undefined'}})).status).toBe(401);});
 it('跨源写操作被拒绝',async()=>{expect((await req('/api/preferences',{method:'POST',headers:{Origin:'https://evil.test','Content-Type':'application/json'},body:'{"categories":[]}'})).status).toBe(403);});
 it('趋势最多5题，禁止混用真假数据',async()=>{expect((await req('/api/trends?topicIds=a,b,c,d,e,f')).status).toBe(400);expect((await req('/api/trends?topicIds=demo-1,real')).status).toBe(400);});
 it('采样幂等，失败与空榜不伪造掉榜；从未采样为空',async()=>{env.ZHIHU_ACCESS_SECRET='fixture';vi.stubGlobal('fetch',upstream());const at=Date.now();await collect(env,at);expect((await collect(env,at)).deduplicated).toBe(true);expect(sqlite.prepare('SELECT count(*) n FROM hot_snapshot_items').get().n).toBe(2);expect(sqlite.prepare('SELECT sampled_at FROM hot_snapshots').get().sampled_at).toMatch(/^20/);const t=sqlite.prepare('SELECT id FROM topics LIMIT 1').get().id;const r=await(await req('/api/trends?'+new URLSearchParams({topicIds:t,hours:'48'}))).json() as any;expect(r.points.filter((p:any)=>p.status==='missing').every((p:any)=>p.ranks[t]===null)).toBe(true);expect(r.points.some((p:any)=>p.ranks[t]!==null)).toBe(true);});
 it('空响应保留empty状态，不当作正常榜单',async()=>{env.ZHIHU_ACCESS_SECRET='fixture';vi.stubGlobal('fetch',upstream(true));await collect(env);expect(sqlite.prepare('SELECT status FROM hot_snapshots').get().status).toBe('empty');});
 it('完整可恢复流水线、缺NextOffset停止、URL去重、无模型不造关系',async()=>{env.ZHIHU_ACCESS_SECRET='fixture';vi.stubGlobal('fetch',upstream());await collect(env);const tid=sqlite.prepare('SELECT id FROM topics WHERE title=?').get('AI教育').id;const a:any=await enqueue(env,tid,'guest1'),b:any=await enqueue(env,tid,'guest2');expect(a.id).toBe(b.id);for(let i=0;i<15;i++){sqlite.exec('UPDATE jobs SET next_run_at=0');await tick(env);}const run=sqlite.prepare('SELECT * FROM analysis_runs').get();expect(run.status).toBe('report_ready');const r=JSON.parse(sqlite.prepare('SELECT report_json FROM analysis_reports').get().report_json);expect(r.sources).toHaveLength(1);expect(r.edges).toHaveLength(0);expect(r.metrics.datedCount).toBe(0);expect(r.limitations.join()).toContain('NextOffset');expect(sqlite.prepare('SELECT count(*) n FROM atomic_claims').get().n).toBe(1);});
 it('日预算在并发建单中不越限',async()=>{env.ZHIHU_ACCESS_SECRET='fixture';env.DAILY_ANALYSIS_LIMIT='1';vi.stubGlobal('fetch',upstream());await collect(env);const rows=sqlite.prepare('SELECT id FROM topics').all();await enqueue(env,rows[0].id,'g1');await expect(enqueue(env,rows[1].id,'g2')).rejects.toMatchObject({code:'ANALYSIS_BUDGET_EXCEEDED'});});
 it('额度阻断保存状态，不自动无限重试',async()=>{env.ZHIHU_ACCESS_SECRET='fixture';vi.stubGlobal('fetch',upstream());await collect(env);const t=sqlite.prepare('SELECT id FROM topics LIMIT 1').get().id;await enqueue(env,t,'g');sqlite.exec('DELETE FROM cache');vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({Code:0,Data:quota.Data.map(q=>({...q,RemainingQuota:0,TotalUsed:100}))}))));await tick(env);expect(sqlite.prepare('SELECT state FROM jobs').get().state).toBe('quota_blocked');});
 it('OAuth回调无state即拒绝，不交换token',async()=>{env={...env,ZHIHU_OAUTH_APP_ID:'app',ZHIHU_OAUTH_APP_KEY:'fixture',ZHIHU_OAUTH_REDIRECT_URI:'https://local.test/api/auth/zhihu/callback',SESSION_ENCRYPTION_KEY:'fixture-key-at-least-32-characters',OAUTH_STATE_VERIFIED:'true'};const f=upstream();vi.stubGlobal('fetch',f);expect((await req('/api/auth/zhihu/callback?authorization_code=x')).status).toBe(400);expect(f).not.toHaveBeenCalled();});
});
describe('OAuth安全会话（全部为fixture）',()=>{
 function configure(){env={...env,ZHIHU_OAUTH_APP_ID:'app',ZHIHU_OAUTH_APP_KEY:'fixture',ZHIHU_OAUTH_REDIRECT_URI:'https://local.test/api/auth/zhihu/callback',SESSION_ENCRYPTION_KEY:'fixture-key-at-least-32-characters',OAUTH_STATE_VERIFIED:'true'};}
 async function start(){const r=await req('/api/auth/zhihu/start');const state=new URL(r.headers.get('location')!).searchParams.get('state')!;return {state,cookie:`vs_oauth=${state}`};}
 it('一次性state、UID无损、加密token、退出与过期后安全退回游客',async()=>{
  configure();const {state,cookie}=await start();const f=vi.fn(async(url:any)=>String(url).endsWith('/access_token')?new Response(JSON.stringify({code:20000,data:{access_token:'fixture-user-token',expires_in:3600}})):new Response('{"code":20000,"data":{"uid":969570047710216200,"fullname":"fixture-user"}}'));vi.stubGlobal('fetch',f);
  const r=await req(`/api/auth/zhihu/callback?authorization_code=fixture-code&state=${state}`,{headers:{Cookie:cookie}});expect(r.status).toBe(302);const row=sqlite.prepare('SELECT * FROM users').get();expect(row.zhihu_uid_text).toBe('969570047710216200');const session=sqlite.prepare('SELECT * FROM sessions').get();expect(session.token_encrypted).not.toContain('fixture-user-token');const sessionCookie=r.headers.get('set-cookie')!.match(/vs_session=([^;]+)/)![0];const me:any=await(await req('/api/auth/me',{headers:{Cookie:sessionCookie}})).json();expect(me.mode).toBe('zhihu');expect(JSON.stringify(me)).not.toContain('token');
  expect((await req(`/api/auth/zhihu/callback?code=x&state=${state}`,{headers:{Cookie:cookie}})).status).toBe(400);
  sqlite.exec('UPDATE sessions SET expires_at=0');expect((await req('/api/auth/interests',{method:'POST',headers:{Cookie:sessionCookie}})).status).toBe(401);expect(f).toHaveBeenCalledTimes(2);
  await req('/api/auth/logout',{method:'POST',headers:{Cookie:sessionCookie}});expect(sqlite.prepare('SELECT COUNT(*) n FROM sessions').get().n).toBe(0);
 });
 it('拒绝授权与state过期都不交换token',async()=>{configure();const f=vi.fn();vi.stubGlobal('fetch',f);const a=await start();expect((await req(`/api/auth/zhihu/callback?error=access_denied&state=${a.state}`,{headers:{Cookie:a.cookie}})).status).toBe(400);const b=await start();sqlite.exec('UPDATE oauth_states SET expires_at=0');expect((await req(`/api/auth/zhihu/callback?code=x&state=${b.state}`,{headers:{Cookie:b.cookie}})).status).toBe(400);expect(f).not.toHaveBeenCalled();});
});
describe('模型阶段与未知结果恢复',()=>{
 it('两来源的模型关系经过引用验证后可真实落库',async()=>{
  env={...env,ZHIHU_ACCESS_SECRET:'fixture',AI_BASE_URL:'https://model.fixture.test/v1',AI_API_KEY:'fixture',AI_MODEL:'fixture'};const standard=upstream();
  const texts=['在独立练习后使用AI可以缩短反馈周期。','如果跳过独立练习则可能减少自主思考的机会。'];
  vi.stubGlobal('fetch',vi.fn(async(input:any,init?:RequestInit)=>{const u=String(input);
   if(u.includes('chat/completions')){const body=JSON.parse(String(init?.body||'{}'));if(body.model!=='zhida-thinking-1p5')return standard(input,init);const isExtract=body.messages[0].content.includes('只从摘要提取');const obj=isExtract?{claims:texts.map((text,i)=>({id:`c${i}`,text,kind:'policy',stance:'条件视角',scope:'独立练习后',confidence:.8,evidence:[{sourceId:`www_zhihu_com_question_11_answer_${100+i}`,excerpt:text}]})),edges:[]}:{edges:[{from:'b0_c0',to:'b0_c1',relation:'qualifies',why:'需要独立练习的前提',sourceIds:['www_zhihu_com_question_11_answer_100','www_zhihu_com_question_11_answer_101'],confidence:.8}],disagreements:[]};return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(obj)}}]}));}
   if(u.includes('question_answers'))return new Response(JSON.stringify({Code:0,Data:{Items:texts.map((Summary,i)=>({ContentType:'answer',Url:`https://www.zhihu.com/question/11/answer/${100+i}`,Summary})),Paging:{IsEnd:true}}}));return standard(input,init);}));
  await collect(env);const tid=sqlite.prepare("SELECT id FROM topics WHERE title='AI教育'").get().id;await enqueue(env,tid,'g');for(let i=0;i<28;i++){sqlite.exec('UPDATE jobs SET next_run_at=0');await tick(env);}expect(sqlite.prepare('SELECT status FROM analysis_runs').get().status).toBe('report_ready');expect(sqlite.prepare('SELECT COUNT(*) n FROM claim_edges').get().n).toBe(1);
 });
 it('POST未知结果不会在租约恢复后自动重放',async()=>{env.ZHIHU_ACCESS_SECRET='fixture';const f=upstream();vi.stubGlobal('fetch',f);await collect(env);const tid=sqlite.prepare('SELECT id FROM topics LIMIT 1').get().id;await enqueue(env,tid,'g');sqlite.exec("UPDATE analysis_runs SET stage=1,data_json=json_set(data_json,'$.postInFlight',json('true'))");f.mockClear();await tick(env);expect(sqlite.prepare('SELECT last_error FROM jobs').get().last_error).toBe('POST_OUTCOME_UNKNOWN');expect(f).not.toHaveBeenCalled();});
});
describe('自定义演示区间',()=>{it('合成样本同样遵守所选区间与7天限制',async()=>{const r:any=await(await req('/api/trends?topicIds=demo-1&from=2026-10-01T00:00:00Z&to=2026-10-01T01:00:00Z')).json();expect(r.points).toHaveLength(3);expect(r.points[0].capturedAt).toBe('2026-10-01T00:00:00.000Z');expect((await req('/api/trends?topicIds=demo-1&from=2026-10-01&to=2026-11-01')).status).toBe(400);});});
describe('知乎直答统一预算与缓存',()=>{
 const response=(content:string)=>new Response(JSON.stringify({choices:[{message:{content}}]}));
 it('三个模型共享计数，同输入缓存不重复消耗',async()=>{env.ZHIHU_ACCESS_SECRET='fixture';const f=vi.fn(async(input:any)=>String(input).includes('/quota')?new Response(JSON.stringify(quota)):response('测试结果'));vi.stubGlobal('fetch',f);const p=new ZhihuZhidaProvider(env);await p.text('zhida-fast-1p5','测试1','test');await p.text('zhida-thinking-1p5','测试2','test');await p.text('zhida-agent','测试3','test');await p.text('zhida-agent','测试3','test');expect(sqlite.prepare('SELECT used FROM model_daily_usage').get().used).toBe(3);expect(f.mock.calls.filter(a=>String(a[0]).includes('/chat/completions'))).toHaveLength(3);});
 it('使用已用99的账户，只准再发送一次，不发第101次',async()=>{env.ZHIHU_ACCESS_SECRET='fixture';const q={Code:0,Data:quota.Data.map(x=>({...x,TotalUsed:99,RemainingQuota:1}))};const f=vi.fn(async(input:any)=>String(input).includes('/quota')?new Response(JSON.stringify(q)):response('ok'));vi.stubGlobal('fetch',f);const p=new ZhihuZhidaProvider(env);await p.text('zhida-fast-1p5','a','test');await expect(p.text('zhida-thinking-1p5','b','test')).rejects.toMatchObject({code:'ZHIDA_DAILY_BUDGET_EXHAUSTED'});expect(sqlite.prepare('SELECT used FROM model_daily_usage').get().used).toBe(100);expect(f.mock.calls.filter(a=>String(a[0]).includes('/chat/completions'))).toHaveLength(1);});
 it('JSON只修复一次，失败也计费预留',async()=>{env.ZHIHU_ACCESS_SECRET='fixture';const f=vi.fn(async(input:any)=>String(input).includes('/quota')?new Response(JSON.stringify(quota)):response('不是JSON'));vi.stubGlobal('fetch',f);await expect(new ZhihuZhidaProvider(env).structured('zhida-thinking-1p5','测试',z.object({ok:z.boolean()}),'test')).rejects.toMatchObject({code:'ZHIDA_SCHEMA_INVALID_AFTER_REPAIR'});expect(sqlite.prepare('SELECT used FROM model_daily_usage').get().used).toBe(2);});
 it('网络未知结果不自动重放',async()=>{env.ZHIHU_ACCESS_SECRET='fixture';const f=vi.fn(async(input:any)=>{if(String(input).includes('/quota'))return new Response(JSON.stringify(quota));throw new Error('network');});vi.stubGlobal('fetch',f);await expect(new ZhihuZhidaProvider(env).structured('zhida-thinking-1p5','测试',z.object({ok:z.boolean()}),'test')).rejects.toMatchObject({code:'UPSTREAM_NETWORK'});expect(f.mock.calls.filter(a=>String(a[0]).includes('/chat/completions'))).toHaveLength(1);});
 it('有明确HTTP5xx时最多重试一次',async()=>{env.ZHIHU_ACCESS_SECRET='fixture';let called=0;const f=vi.fn(async(input:any)=>{if(String(input).includes('/quota'))return new Response(JSON.stringify(quota));called++;return called===1?new Response('{}',{status:503}):response('{"ok":true}');});vi.stubGlobal('fetch',f);expect(await new ZhihuZhidaProvider(env).structured('zhida-thinking-1p5','测试',z.object({ok:z.boolean()}),'test')).toEqual({ok:true});expect(called).toBe(2);});
});

describe('拥有者有限恢复',()=>{
 it('陌生游客不能推进或恢复他人任务，未知结果必须管理员审查',async()=>{env.ZHIHU_ACCESS_SECRET='fixture';vi.stubGlobal('fetch',upstream());await collect(env);const t=sqlite.prepare('SELECT id FROM topics LIMIT 1').get().id;const run:any=await enqueue(env,t,'other-guest');expect((await req(`/api/analyses/${run.id}/advance`,{method:'POST'})).status).toBe(403);expect((await req(`/api/analyses/${run.id}/retry`,{method:'POST'})).status).toBe(403);});
 it('拥有者可恢复一次明确空响应，不能重放未知POST或无限恢复',async()=>{env.ZHIHU_ACCESS_SECRET='fixture';vi.stubGlobal('fetch',upstream());await collect(env);const t=sqlite.prepare('SELECT id FROM topics LIMIT 1').get().id;const initial=await req('/api/topics/'+t+'/analyze',{method:'POST'});const cookie=initial.headers.get('set-cookie')!.split(';')[0];const run:any=await initial.json();sqlite.prepare("UPDATE analysis_runs SET status='failed',error_code='POST_OUTCOME_UNKNOWN' WHERE id=?").run(run.id);const retry=()=>req(`/api/analyses/${run.id}/retry`,{method:'POST',headers:{Cookie:cookie}});expect((await retry()).status).toBe(409);sqlite.prepare("UPDATE analysis_runs SET status='failed',error_code='ZHIDA_EMPTY_RESPONSE',data_json=json_set(data_json,'$.postInFlight',json('true')) WHERE id=?").run(run.id);expect((await retry()).status).toBe(200);const saved=sqlite.prepare('SELECT status,data_json FROM analysis_runs WHERE id=?').get(run.id);expect(saved.status).toBe('queued');expect(JSON.parse(saved.data_json).postInFlight).toBe(false);sqlite.prepare("UPDATE analysis_runs SET status='failed',error_code='ZHIDA_EMPTY_RESPONSE' WHERE id=?").run(run.id);expect((await retry()).status).toBe(429);});
});

describe('关系失败的诚实降级',()=>{it('已核对主张保留为部分报告，不补造关系且任务可落库',async()=>{env.ZHIHU_ACCESS_SECRET='fixture';const f=upstream();vi.stubGlobal('fetch',vi.fn(async(input:any,init?:RequestInit)=>String(input).includes('chat/completions')?new Response(JSON.stringify({choices:[{message:{content:''},finish_reason:'stop'}]})):f(input,init)));await collect(env);const t=sqlite.prepare('SELECT id FROM topics LIMIT 1').get().id;const run:any=await enqueue(env,t,'g');const sources=[{id:'s1',url:'https://www.zhihu.com/question/11/answer/1',title:'测试来源',excerpt:'在独立练习后提供提示可以增加反馈机会。',dateSemantics:'unknown',votes:null,comments:null,observedAt:new Date().toISOString(),origin:'question_answers',kind:'current'},{id:'s2',url:'https://www.zhihu.com/question/11/answer/2',title:'测试来源',excerpt:'如果不独立练习，学生可能减少推理机会。',dateSemantics:'unknown',votes:null,comments:null,observedAt:new Date().toISOString(),origin:'question_answers',kind:'current'}];const claims=sources.map((s,i)=>({id:'c'+i,text:s.excerpt,kind:'prediction',stance:'条件视角',scope:'独立练习',confidence:.8,evidence:[{sourceId:s.id,excerpt:s.excerpt}]}));sqlite.prepare("UPDATE analysis_runs SET stage=4,data_json=? WHERE id=?").run(JSON.stringify({sources,claims,queries:[],searchIndex:0}),run.id);for(let i=0;i<8;i++){sqlite.exec('UPDATE jobs SET next_run_at=0');await tick(env);}const report=JSON.parse(sqlite.prepare('SELECT report_json FROM analysis_reports').get().report_json);expect(report.completeness).toBe('partial');expect(report.claims).toHaveLength(2);expect(report.edges).toEqual([]);expect(report.limitations.join()).toContain('ZHIDA_EMPTY_RESPONSE');expect(sqlite.prepare('SELECT status FROM analysis_runs').get().status).toBe('report_ready');});});

describe('详情采样排名与调低预算',()=>{it('详情使用最近成功采样的真实排名',async()=>{env.ZHIHU_ACCESS_SECRET='fixture';vi.stubGlobal('fetch',upstream());await collect(env);const id=sqlite.prepare("SELECT id FROM topics WHERE title='AI教育'").get().id;const topic:any=await(await req('/api/topics/'+id)).json();expect(topic.rank).toBe(1);});it('界面剩余次数同时受调低的本地预算约束',async()=>{env.ZHIHU_ACCESS_SECRET='fixture';env.ZHIDA_DAILY_LIMIT='5';vi.stubGlobal('fetch',upstream());sqlite.prepare('INSERT INTO model_daily_usage VALUES(?,?)').run(new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Shanghai'}),4);const b:any=await(await req('/api/model-budget')).json();expect(b.limit).toBe(5);expect(b.remaining).toBe(1);});});

describe('真实任务的限流恢复（模拟上游）',()=>{
 it('上游429保存批次并只在退避到期后恢复',async()=>{
  env.ZHIHU_ACCESS_SECRET='fixture';
  const standard=upstream();
  let attempts=0;
  vi.stubGlobal('fetch',vi.fn(async(input:any,init?:RequestInit)=>{
   if(String(input).includes('/chat/completions')&&++attempts===1)
    return new Response('{}',{status:429,headers:{'Retry-After':'75'}});
   return standard(input,init);
  }));
  await collect(env);
  const topic=sqlite.prepare("SELECT id FROM topics WHERE title='AI教育'").get().id;
  const run:any=await enqueue(env,topic,'g');
  sqlite.exec("UPDATE analysis_runs SET data_json=json_remove(data_json,'$.fastDone')");
  const now=Date.now();
  expect(await tick(env,run.id)).toMatchObject({waiting:true,error:'ZHIDA_UPSTREAM_RATE_LIMIT'});
  const pending=sqlite.prepare('SELECT state,next_run_at FROM jobs').get();
  expect(pending.state).toBe('queued');
  expect(pending.next_run_at).toBeGreaterThanOrEqual(now+75000);
  expect(JSON.parse(sqlite.prepare('SELECT data_json FROM analysis_runs').get().data_json).postInFlight).toBe(false);
  expect(sqlite.prepare("SELECT status_code FROM api_usage WHERE api_id='zhida_openai'").get().status_code).toBe('UPSTREAM_RATE_LIMITED');
  expect(await tick(env,run.id)).toEqual({advanced:false});
  expect(attempts).toBe(1);
  sqlite.exec("UPDATE jobs SET next_run_at=0; DELETE FROM model_locks WHERE key='zhida:upstream-cooldown'");
  expect(await tick(env,run.id)).toMatchObject({advanced:true,stage:0});
  expect(attempts).toBe(2);
  expect(sqlite.prepare('SELECT error_code FROM analysis_runs').get().error_code).toBeNull();
 });
 it('本地拒绝不发出模型请求或消耗预算',async()=>{
  env.ZHIHU_ACCESS_SECRET='fixture';
  const fake=upstream();
  vi.stubGlobal('fetch',fake);
  const rateKey='zhida-global:'+Math.floor(Date.now()/60000);
  sqlite.prepare('INSERT INTO rate_limits VALUES(?,6,?)').run(rateKey,Date.now()+60000);
  await expect(new ZhihuZhidaProvider(env).text('zhida-fast-1p5','文字','test')).rejects.toMatchObject({code:'ZHIDA_LOCAL_RATE_LIMIT'});
  expect(fake).not.toHaveBeenCalled();
  expect(sqlite.prepare('SELECT count(*) AS count FROM model_daily_usage').get().count).toBe(0);
 });
});

it('快速分析只调用回答与搜索，复用完成报告，不消费直答',async()=>{
 env.ZHIHU_ACCESS_SECRET='fixture';
 const fake=upstream();
 vi.stubGlobal('fetch',fake);
 await collect(env);
 const top=sqlite.prepare("SELECT id FROM topics WHERE title='AI教育'").get().id;
 const run:any=await enqueue(env,top,'guest','quick');
 for(let i=0;i<15;i++){sqlite.exec('UPDATE jobs SET next_run_at=0');await tick(env,run.id);}
 const done=await (await req('/api/analyses/'+run.id+'/report')).json() as any;
 expect(done.researchMode).toBe('quick');
 expect(done.edges).toEqual([]);
 expect(done.claims.length).toBeGreaterThan(0);
 expect(fake.mock.calls.some(a=>String(a[0]).includes('/chat/completions'))).toBe(false);
 const progress=await (await req('/api/analyses/'+run.id+'/progress')).json() as any;
 expect(progress.usage.map((x:any)=>x.api_id)).toEqual(['question_discovery','zhihu_search']);
 expect(progress.stageTimes).toHaveProperty('3');
 expect((await enqueue(env,top,'other','quick') as any).id).toBe(run.id);
});
