import {Hono} from 'hono';
import {secureHeaders} from 'hono/secure-headers';
import {getCookie,setCookie} from 'hono/cookie';
import {z} from 'zod';
import {assets} from 'virtual:assets';
import {demoTopics,demoReport,demoTrends} from '../../packages/shared/demo';
import {STAGES,CATEGORIES} from '../../packages/shared/model';
import {alignHistory} from '../../packages/research/engine';
import {ApiError} from '../../packages/zhihu/client';
import {hot,collect,quotas,asTopic,now,rateLimit,cached,samplingMinutes} from './data';
import {enqueue,tick} from './jobs';
import {auth,oauthEnabled,digest,session} from './auth';
import type {Env} from './types';
export {collect,tick};
export const app=new Hono<{Bindings:Env;Variables:{guest:string}}>();
app.use('*',secureHeaders({contentSecurityPolicy:{defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'","'unsafe-inline'"],imgSrc:["'self'","data:","blob:"],connectSrc:["'self'"],fontSrc:["'self'","data:"],workerSrc:["'self'","blob:"],frameAncestors:["'self'","https://chatgpt.com"]},referrerPolicy:'no-referrer'}));
app.use('/api/*',async(c,next)=>{c.header('Cache-Control','no-store');if(!['GET','HEAD'].includes(c.req.method)){const origin=c.req.header('Origin');if(origin&&origin!==new URL(c.req.url).origin)throw new ApiError('ORIGIN_REJECTED',403);const size=Number(c.req.header('Content-Length')||0);if(size>16384)throw new ApiError('BODY_TOO_LARGE',413);}let guest=getCookie(c,'vs_guest');if(!guest||!/^[-a-f0-9]{36}$/.test(guest)){guest=crypto.randomUUID();setCookie(c,'vs_guest',guest,{httpOnly:true,secure:new URL(c.req.url).protocol==='https:',sameSite:'Lax',maxAge:2592000,path:'/'});}c.set('guest',await digest(guest));await next();});
app.onError((e,c)=>c.json({error:e instanceof ApiError?e.code:e instanceof z.ZodError?'INVALID_INPUT':'INTERNAL_ERROR',message:'操作未完成，请检查配置、额度或稍后重试。'},(e instanceof ApiError?e.status:e instanceof z.ZodError?400:500) as any));
app.get('/api/health',c=>c.json({ok:true,service:'viewscope',version:c.env.NODE_INDEPENDENT?'1.4.0':'1.2.0',time:now(),database:!!c.env.DB,credentials:!!c.env.ZHIHU_ACCESS_SECRET}));
app.get('/api/capabilities',c=>c.json({live:!!c.env.ZHIHU_ACCESS_SECRET,structuredAI:!!c.env.ZHIHU_ACCESS_SECRET,analysisProvider:'ZhihuZhidaProvider',zhidaDailyLimit:100,oauth:oauthEnabled(c.env),demo:true,sampling:c.env.NODE_INDEPENDENT?'独立定时器，每'+samplingMinutes(c.env)+'分钟采样':'全天每两小时（北京时间偶数整点）',scheduler:'采样接口已实现；调度运行状态以实际日程与数据库采样记录为准',notes:['当前榜单只包含接口最多30项','正式数据与演示数据独立','OAuth 未确认 state 前关闭']}));
app.get('/api/quotas',async c=>{if(!c.env.ZHIHU_ACCESS_SECRET)return c.json({state:'unconfigured',items:[]});return c.json({state:'live',items:await quotas(c.env)});});
app.get('/api/connectivity',async c=>c.json(await cached(c.env,'connectivity',1800000,async()=>{const start=Date.now();try{const r=await fetch('https://developer.zhihu.com/api/v1/quota',{headers:{'X-Request-Timestamp':String(Math.floor(Date.now()/1000))},signal:AbortSignal.timeout(15000)});const j:any=await r.json();return {checkedAt:now(),http:r.status,businessCode:j.Code,networkReachable:true,authenticated:false,latencyMs:Date.now()-start,note:'无凭证网络探测；20001是预期鉴权失败，不代表业务接入成功。'};}catch{return {checkedAt:now(),networkReachable:false,authenticated:false,note:'运行环境到知乎连接失败。'};}})));
app.get('/api/hot',async c=>{const data=c.req.query('mode')==='demo'?null:await hot(c.env);if(!data||(!c.env.ZHIHU_ACCESS_SECRET&&(!c.env.NODE_INDEPENDENT||!data.items.length)))return c.json({mode:'demo',items:demoTopics,capturedAt:'2026-11-11T08:00:00Z',notice:'合成演示选题，非知乎实时热榜。原文入口为知乎搜索，不是已验证原始证据。'});return c.json({mode:'live',...data,notice:'imported' in data&&data.imported?'已导入知乎真实快照，部分历史榜单仅覆盖导出题目。':data.items.length?'真实采样排名；仅代表接口返回顺序。':'尚无成功采样，请管理员启动采样。'});});
app.get('/api/topics/:id',async c=>{const id=c.req.param('id');if(id.startsWith('demo-'))return c.json(demoTopics.find(x=>x.id===id)||null);const row=await c.env.DB.prepare('SELECT * FROM topics WHERE id=?').bind(id).first<any>();if(!row)throw new ApiError('TOPIC_NOT_FOUND',404);const sampled=await c.env.DB.prepare("SELECT rank FROM hot_snapshot_items WHERE topic_id=? AND snapshot_id=(SELECT id FROM hot_snapshots WHERE status='ok' ORDER BY captured_at DESC LIMIT 1)").bind(id).first<{rank:number}>();return c.json(asTopic({...row,rank:sampled?.rank??null}));});
app.post('/api/topics/:id/analyze',async c=>{if(c.req.param('id').startsWith('demo-'))return c.json({id:`report-${c.req.param('id')}`,status:'report_ready',stage:6,isDemo:true});await rateLimit(c.env,`analyze:${c.req.header('CF-Connecting-IP')||c.get('guest')}`,3,3600000);return c.json(await enqueue(c.env,c.req.param('id'),c.get('guest'),z.enum(['quick','deep']).default('deep').parse(c.req.query('mode'))),202);});
app.post('/api/analyses/:id/advance',async c=>{const id=c.req.param('id');if(id.startsWith('report-demo-'))return c.json({advanced:false,isDemo:true});const owner=await c.env.DB.prepare('SELECT guest_hash FROM analysis_runs WHERE id=?').bind(id).first<{guest_hash:string}>();if(!owner||owner.guest_hash!==c.get('guest'))throw new ApiError('RUN_OWNER_REQUIRED',403);await rateLimit(c.env,'advance:'+c.get('guest'),30,60000);if(c.env.RESEARCH_BACKGROUND==='true')return c.json({advanced:false,background:true});return c.json(await tick(c.env,id));});
app.post('/api/analyses/:id/retry',async c=>{const id=c.req.param('id');const row=await c.env.DB.prepare('SELECT guest_hash,status,error_code,data_json,stage FROM analysis_runs WHERE id=?').bind(id).first<any>();if(!row||row.guest_hash!==c.get('guest'))throw new ApiError('RUN_OWNER_REQUIRED',403);if(row.status!=='failed'||!['ZHIDA_EMPTY_RESPONSE','ZHIDA_SCHEMA_INVALID_AFTER_REPAIR','ZHIDA_INVALID_JSON'].includes(row.error_code))throw new ApiError('MANUAL_REVIEW_REQUIRED',409);const data=JSON.parse(row.data_json);const retried=data.visitorRetryStages||[];if(retried.includes(row.stage)||retried.length>=2)throw new ApiError('RETRY_LIMIT_REACHED',429);data.visitorRetryStages=[...retried,row.stage];data.postInFlight=false;await c.env.DB.batch([c.env.DB.prepare("UPDATE analysis_runs SET status='queued',error_code=NULL,data_json=?,updated_at=? WHERE id=?").bind(JSON.stringify(data),now(),id),c.env.DB.prepare("UPDATE jobs SET state='queued',last_error=NULL,next_run_at=0,lease_expires_at=0 WHERE analysis_id=?").bind(id)]);return c.json({id,status:'queued',retryMayUseQuota:true});});
app.post('/api/maintenance/collect', async c => {
  const taskKey = c.req.header('X-ViewScope-Sample');
  if (!c.env.SAMPLE_TASK_DIGEST || !taskKey || !/^[a-f0-9]{64}$/.test(taskKey)
      || !equalDigest(await digest(taskKey), c.env.SAMPLE_TASK_DIGEST)) {
    throw new ApiError('SAMPLE_TASK_REQUIRED', 401);
  }
  const trigger = c.req.header('X-ViewScope-Run') === 'test' ? 'service_test' : 'scheduled_task';
  return c.json(await collect(c.env, Date.now(), trigger));
});
app.get('/api/sampling/status', async c => {
  const [latest, latestSuccess, automated] = await Promise.all([
    c.env.DB.prepare('SELECT captured_at,sampled_at,status,error_code,trigger_kind FROM hot_snapshots ORDER BY captured_at DESC LIMIT 1').first(),
    c.env.DB.prepare("SELECT captured_at,sampled_at,trigger_kind FROM hot_snapshots WHERE status='ok' ORDER BY captured_at DESC LIMIT 1").first(),
    c.env.DB.prepare("SELECT captured_at,sampled_at FROM hot_snapshots WHERE status='ok' AND trigger_kind IN ('scheduled_task','native_cron') ORDER BY captured_at DESC LIMIT 1").first()
  ]);
  return c.json({intervalMinutes:c.env.NODE_INDEPENDENT?samplingMinutes(c.env):120,latest,latestSuccess,automated});
});
app.get('/api/model-budget',async c=>{if(!c.env.ZHIHU_ACCESS_SECRET)return c.json({configured:false,limit:100,used:0});const q=await quotas(c.env);const group=q.find(x=>x.APIID==='zhida_openai');const d=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Shanghai'});const row=await c.env.DB.prepare('SELECT used FROM model_daily_usage WHERE day=?').bind(d).first<{used:number}>();const used=Math.max(row?.used||0,group?.TotalUsed||0),limit=Math.max(0,Math.min(100,Number(c.env.ZHIDA_DAILY_LIMIT||100),group?.TotalQuota??100));return c.json({configured:true,day:d,limit,used,officialRemaining:group?.RemainingQuota??null,remaining:Math.max(0,Math.min(limit-used,group?.RemainingQuota||0)),modelsShareBudget:true});});
app.get('/api/analyses/:id/progress',async c=>{
 const id=c.req.param('id');
 if(id.startsWith('report-demo-'))return c.json({id,status:'report_ready',stage:6,isDemo:true});
 const row=await c.env.DB.prepare('SELECT id,status,stage,source_count,started_at,updated_at,error_code,data_json FROM analysis_runs WHERE id=?').bind(id).first<any>();
 if(!row)throw new ApiError('RUN_NOT_FOUND',404);
 const {data_json,...visible}=row;
 const data=JSON.parse(data_json);
 const stageTimes:Record<string,number>={};
 for(const item of data.timings??[])stageTimes[item.stage]=(stageTimes[item.stage]??0)+item.ms;
 const usage=data.mode?(await c.env.DB.prepare("SELECT api_id,COUNT(*) AS requests,SUM(success) AS successful,SUM(latency_ms) AS upstreamMs FROM api_usage WHERE operation LIKE ? GROUP BY api_id").bind('%@'+id).all()).results:[];
 const sources=(data.sources??[]) as import('../../packages/shared/model').Source[];
 return c.json({...visible,stageLabel:STAGES[row.stage],phase:data.phase,mode:data.mode,stageTimes,usage,
  elapsedMs:Math.max(0,Date.parse(row.updated_at)-Date.parse(row.started_at)),
  historicalCount:sources.filter(s=>s.kind==='historical'&&s.dateSemantics==='created').length,
  availableEvidence:sources.slice(0,4).map(s=>({title:s.title,url:s.url})),
  claimCount:data.claims?.length??0});
});
async function report(env:Env,id:string){if(id.startsWith('report-demo-'))return demoReport(id.replace('report-',''));const r=await env.DB.prepare('SELECT report_json FROM analysis_reports WHERE analysis_id=?').bind(id).first<{report_json:string}>();if(!r)throw new ApiError('REPORT_NOT_READY',404);return JSON.parse(r.report_json);}
app.get('/api/analyses/:id/report',async c=>c.json(await report(c.env,c.req.param('id'))));
app.get('/api/analyses/:id/evidence',async c=>c.json((await report(c.env,c.req.param('id'))).sources));
app.get('/api/evolution/:id',async c=>c.json(alignHistory(await report(c.env,c.req.param('id')))));
app.get('/api/topics/:id/sources',async c=>{const row=await c.env.DB.prepare('SELECT id FROM analysis_runs WHERE topic_id=? AND status=? ORDER BY updated_at DESC LIMIT 1').bind(c.req.param('id'),'report_ready').first<{id:string}>();return c.json(row?(await report(c.env,row.id)).sources:[]);});
app.get('/api/featured',async c=>{
  const rows=await c.env.DB.prepare(`SELECT a.id,a.topic_id,coalesce(json_extract(r.report_json,'$.title'),t.title) AS title,
    json_extract(r.report_json,'$.coreDispute') AS summary
    FROM analysis_reports r JOIN analysis_runs a ON a.id=r.analysis_id
    JOIN topics t ON t.id=a.topic_id
    WHERE a.status='report_ready' AND r.is_demo=0 AND
    coalesce(json_extract(r.report_json,'$.featured'),0)=1
    ORDER BY r.created_at DESC LIMIT 8`).all();
  return c.json({items:rows.results});
});
app.get('/api/reports',async c=>{const r=await c.env.DB.prepare('SELECT a.id,a.topic_id,a.status,a.updated_at,t.title FROM analysis_runs a JOIN topics t ON t.id=a.topic_id ORDER BY a.updated_at DESC LIMIT 50').all();return c.json({items:r.results,demos:demoTopics.slice(0,5).map(t=>({id:`report-${t.id}`,topic_id:t.id,title:t.title,status:'report_ready',isDemo:true}))});});
app.post('/api/analyses/:id/cancel',async c=>{await c.env.DB.batch([c.env.DB.prepare("UPDATE analysis_runs SET status='cancelled' WHERE id=? AND guest_hash=? AND status IN ('queued','running')").bind(c.req.param('id'),c.get('guest')),c.env.DB.prepare("UPDATE jobs SET state='cancelled' WHERE analysis_id IN (SELECT id FROM analysis_runs WHERE id=? AND guest_hash=? AND status='cancelled')").bind(c.req.param('id'),c.get('guest'))]);return c.json({ok:true});});
app.get('/api/trends',async c=>{const ids=z.array(z.string().min(1).max(200)).min(1).max(5).parse((c.req.query('topicIds')||'demo-1,demo-2').split(','));const hours=z.coerce.number().int().min(1).max(168).parse(c.req.query('hours')||24);if(ids.some(id=>id.startsWith('demo-'))){if(ids.some(id=>!id.startsWith('demo-')))throw new ApiError('MIXED_MODES',400);const customFrom=c.req.query('from'),customTo=c.req.query('to');if(customFrom||customTo){const e=Date.parse(customTo||''),s=Date.parse(customFrom||'');if(!Number.isFinite(e)||!Number.isFinite(s)||e<=s||e-s>168*3600000)throw new ApiError('INVALID_TIME_RANGE',400);const alignedEnd=Math.floor(e/1800000)*1800000,n=Math.floor((alignedEnd-s)/1800000);return c.json({mode:'demo',points:n<0?[]:demoTrends(ids,n/2,alignedEnd),note:'自定义区间内的合成演示排名，非真实采样。'});}return c.json({mode:'demo',points:demoTrends(ids,hours),note:'合成排名，仅用于演示。空值不插值。'});}const end=c.req.query('to')?Date.parse(c.req.query('to')!):Date.now(),start=c.req.query('from')?Date.parse(c.req.query('from')!):end-hours*3600000;if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start>168*3600000)throw new ApiError('INVALID_TIME_RANGE',400);const snapshots=await c.env.DB.prepare('SELECT id,captured_at,status,sampled_at FROM hot_snapshots WHERE captured_at>=? AND captured_at<=? ORDER BY captured_at LIMIT 337').bind(new Date(start).toISOString(),new Date(end).toISOString()).all<any>();const ranks=await c.env.DB.prepare(`SELECT topic_id,rank,captured_at FROM hot_snapshot_items WHERE topic_id IN (${ids.map(()=>'?').join(',')}) AND captured_at>=? AND captured_at<=?`).bind(...ids,new Date(start).toISOString(),new Date(end).toISOString()).all<any>();const sm=new Map(snapshots.results.map(s=>[s.captured_at,s]));const rm=new Map(ranks.results.map(r=>[`${r.topic_id}:${r.captured_at}`,r.rank]));const windows=new Set(snapshots.results.map(s=>s.captured_at as string));
for(let t=Math.ceil(start/3600000)*3600000;t<=end;t+=3600000) windows.add(new Date(t).toISOString());
const points=[];for(const capturedAt of [...windows].sort()){const s=sm.get(capturedAt);points.push({capturedAt,sampledAt:s?.sampled_at||null,status:s?.status||'missing',ranks:Object.fromEntries(ids.map(id=>[id,s?.status==='ok'?rm.get(`${id}:${capturedAt}`)??null:null]))});}return c.json({mode:'live',points,note:'排名1最高。成功采样未入榜=null；缺失/失败采样也为空，以状态区分。'});});
app.get('/api/discover',async c=>{const cats=(c.req.query('categories')||'').split(',');const diverse=c.req.query('diverse')!=='false';const {items}=c.env.ZHIHU_ACCESS_SECRET?await hot(c.env):{items:demoTopics};return c.json({items:[...items].sort((a,b)=>Number(cats.includes(b.category))-Number(cats.includes(a.category))).map((t,i)=>({...t,reason:cats.includes(t.category)?`与你选择的「${t.category}」相关`:diverse?'拓展到你未选择的领域':'当前热点'})).filter(t=>diverse||!cats.filter(Boolean).length||cats.includes(t.category)),scope:'基于本站主动选择的兴趣和榜单候选；未读取知乎浏览历史。'});});
app.post('/api/preferences',async c=>{const body=z.object({categories:z.array(z.enum(CATEGORIES)).max(8)}).parse(await c.req.json());const s=await session(c);if(s){await c.env.DB.prepare('DELETE FROM preferences WHERE user_id=?').bind(s.user_id).run();if(body.categories.length)await c.env.DB.batch(body.categories.map(k=>c.env.DB.prepare('INSERT INTO preferences VALUES(?,?,1)').bind(s.user_id,k)));}return c.json({ok:true,storage:s?'account':'browser',categories:body.categories});});
app.post('/api/interaction',async c=>{const b=z.object({topicId:z.string().max(200),kind:z.enum(['like','hide','save'])}).parse(await c.req.json());const s=await session(c);if(s&&!b.topicId.startsWith('demo-'))await c.env.DB.prepare('INSERT INTO interactions VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),s.user_id,b.topicId,b.kind,now()).run();return c.json({ok:true,storage:s?'account':'browser'});});
app.route('/api/auth',auth);
app.delete('/api/me/data',async c=>{const s=await session(c);if(s)await c.env.DB.batch([c.env.DB.prepare('DELETE FROM preferences WHERE user_id=?').bind(s.user_id),c.env.DB.prepare('DELETE FROM interactions WHERE user_id=?').bind(s.user_id),c.env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(s.user_id),c.env.DB.prepare('DELETE FROM users WHERE id=?').bind(s.user_id)]);return c.json({ok:true});});
function equalDigest(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
const adminCookie = 'vs_admin';
app.post('/api/admin/login', async c => {
  await rateLimit(c.env, 'admin-login:all', 40, 300000);
  await rateLimit(c.env, 'admin-login:' + (c.req.header('CF-Connecting-IP') || c.get('guest')), 5, 300000);
  const {token} = z.object({token:z.string().min(1).max(512)}).parse(await c.req.json());
  if (!c.env.ADMIN_TOKEN || !equalDigest(await digest(token), await digest(c.env.ADMIN_TOKEN))) {
    throw new ApiError('ADMIN_REQUIRED', 401);
  }
  const sessionId = crypto.randomUUID() + crypto.randomUUID();
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').bind(Date.now()),
    c.env.DB.prepare('INSERT INTO admin_sessions VALUES (?, ?, ?)').bind(await digest(sessionId), await digest(c.env.ADMIN_TOKEN), Date.now() + 3600000)
  ]);
  setCookie(c, adminCookie, sessionId, {httpOnly:true,secure:true,sameSite:'Strict',maxAge:3600,path:'/api/admin'});
  return c.json({ok:true});
});
app.use('/api/admin/*', async (c, next) => {
  const cookie = getCookie(c, adminCookie);
  const token = c.env.ADMIN_TOKEN;
  const row = cookie && cookie.length === 72 && token
    ? await c.env.DB.prepare('SELECT secret_fingerprint FROM admin_sessions WHERE token_hash=? AND expires_at>?').bind(await digest(cookie), Date.now()).first<{secret_fingerprint:string}>()
    : null;
  if (!row || !token || !equalDigest(row.secret_fingerprint, await digest(token))) throw new ApiError('ADMIN_REQUIRED',401);
  await next();
});
app.post('/api/admin/logout', async c => {
  const cookie = getCookie(c, adminCookie);
  if (cookie) await c.env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash=?').bind(await digest(cookie)).run();
  setCookie(c, adminCookie, '', {httpOnly:true,secure:true,sameSite:'Strict',maxAge:0,path:'/api/admin'});
  return c.json({ok:true});
});
app.get('/api/admin/jobs',async c=>c.json((await c.env.DB.prepare('SELECT id,analysis_id,state,step,attempts,last_error,next_run_at FROM jobs ORDER BY next_run_at DESC LIMIT 100').all()).results));
app.get('/api/admin/metrics',async c=>{const [q,s,j,u]=await Promise.all([c.env.ZHIHU_ACCESS_SECRET?quotas(c.env):Promise.resolve([]),c.env.DB.prepare('SELECT * FROM hot_snapshots ORDER BY captured_at DESC LIMIT 48').all(),c.env.DB.prepare('SELECT state,COUNT(*) count FROM jobs GROUP BY state').all(),c.env.DB.prepare('SELECT api_id,SUM(quota_cost) reserved,SUM(success) success FROM api_usage WHERE request_time>=? GROUP BY api_id').bind(new Date(Date.now()-86400000).toISOString()).all()]);return c.json({quotas:q,snapshots:s.results,jobs:j.results,usage:u.results,budgets:{dailyAnalyses:c.env.DAILY_ANALYSIS_LIMIT||10,guestAnalyses:c.env.GUEST_DAILY_LIMIT||2,apiCalls:'按接口'},time:now()});});
app.post('/api/admin/hot/collect',async c=>c.json(await collect(c.env,Date.now(),'admin')));
app.post('/api/admin/reports/:id/feature',async c=>{
  const id=c.req.param('id');
  const {featured}=z.object({featured:z.boolean()}).parse(await c.req.json());
  const row=await c.env.DB.prepare("UPDATE analysis_reports SET report_json=json_set(report_json,'$.featured',json(?)) WHERE analysis_id=? AND is_demo=0 RETURNING id").bind(String(featured),id).first();
  if(!row)throw new ApiError('REPORT_NOT_READY',404);
  return c.json({id,featured});
});
app.post('/api/admin/jobs/tick',async c=>c.json(await tick(c.env)));
app.post('/api/admin/jobs/:id/tick',async c=>c.json(await tick(c.env,c.req.param('id'))));
app.post('/api/admin/retry/:id',async c=>{const id=c.req.param('id');await c.env.DB.batch([c.env.DB.prepare("UPDATE jobs SET state='queued',next_run_at=0,lease_expires_at=0,last_error=NULL WHERE analysis_id=? AND state IN ('failed','quota_blocked')").bind(id),c.env.DB.prepare("UPDATE analysis_runs SET status='queued',error_code=NULL,data_json=json_remove(data_json,'$.postInFlight') WHERE id=? AND status IN ('failed','quota_blocked')").bind(id)]);return c.json({ok:true,warning:'人工重试可能再次消耗当前阶段配额。'});});
app.get('/api/admin/export',async c=>{const [snapshots,items]=await Promise.all([c.env.DB.prepare('SELECT * FROM hot_snapshots ORDER BY captured_at DESC LIMIT 336').all(),c.env.DB.prepare('SELECT * FROM hot_snapshot_items ORDER BY captured_at DESC LIMIT 10080').all()]);c.header('Content-Disposition','attachment; filename="viewscope-snapshots.json"');return c.json({snapshots:snapshots.results,items:items.results});});
app.post('/api/admin/probe',async c=>{const started=Date.now();const r=await fetch('https://developer.zhihu.com/api/v1/quota',{headers:{'X-Request-Timestamp':String(Math.floor(Date.now()/1000)),...(c.env.ZHIHU_ACCESS_SECRET?{Authorization:`Bearer ${c.env.ZHIHU_ACCESS_SECRET}`}:{})},signal:AbortSignal.timeout(15000)});const j:any=await r.json();return c.json({http:r.status,businessCode:j.Code,latencyMs:Date.now()-started,authenticated:j.Code===0,location:'deployed runtime'});});
app.all('/api/*',c=>c.json({error:'NOT_FOUND'},404));
app.get('*',c=>{const path=new URL(c.req.url).pathname;const asset=assets[path]||(!path.split('/').pop()?.includes('.')?assets['/index.html']:null);if(!asset)return c.text('Not found',404);return new Response(asset.body,{headers:{'Content-Type':asset.type,'Cache-Control':path.includes('/assets/')?'public,max-age=31536000,immutable':'no-cache'}});});
export default {fetch:app.fetch,async scheduled(event:ScheduledEvent,env:Env,ctx:ExecutionContext){if(!env.ZHIHU_ACCESS_SECRET)return;if(event.cron==='0 * * * *')ctx.waitUntil(collect(env,event.scheduledTime,'worker_cron').catch(()=>undefined));else ctx.waitUntil(tick(env));}};
