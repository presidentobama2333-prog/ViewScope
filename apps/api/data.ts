import {ZhihuClient,ApiError,type Quota} from '../../packages/zhihu/client';
import {topicId,canonical,category,type Topic,type Source} from '../../packages/shared/model';
import type {Env} from './types';
import type {HistoryWindow} from '../../packages/research/history-plan';
export const now=()=>new Date().toISOString();
export const day=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Shanghai'});
export async function cached<T>(env:Env,key:string,ttl:number,fn:()=>Promise<T>):Promise<T>{const hit=await env.DB.prepare('SELECT value FROM cache WHERE key=? AND expires_at>?').bind(key,Date.now()).first<{value:string}>();if(hit)return JSON.parse(hit.value);const result=await fn();await env.DB.prepare('INSERT INTO cache(key,value,expires_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,expires_at=excluded.expires_at').bind(key,JSON.stringify(result),Date.now()+ttl).run();return result;}
export async function quotas(env:Env){return cached<Quota>(env,'quotas',60000,()=>new ZhihuClient(env.ZHIHU_ACCESS_SECRET||'').quotas());}
const FREE_LIMITS: Record<string,number> = {
  hot_list:100, zhihu_search:5000, global_search:5000, question_discovery:100,
  zhida_openai:100, user_data:10000
};

export async function paidCall<T>(env:Env, apiId:string, operation:string, fn:()=>Promise<T>):Promise<T> {
  const configured = FREE_LIMITS[apiId];
  const group = (await quotas(env)).find(item=>item.APIID===apiId);
  if (!configured || !group || group.RemainingQuota<=0) throw new ApiError('QUOTA_BLOCKED',429);
  const limit = Math.min(configured,group.TotalQuota,apiId==='hot_list'&&env.NODE_INDEPENDENT?60:configured,apiId==='zhida_openai'?Number(env.ZHIDA_DAILY_LIMIT||100):configured);
  const date=day();
  if (apiId==='zhida_openai') {
    await env.DB.prepare('INSERT INTO model_daily_usage(day,used) VALUES(?,?) ON CONFLICT(day) DO UPDATE SET used=MAX(used,excluded.used)').bind(date,group.TotalUsed).run();
    const reservation = await env.DB.prepare('UPDATE model_daily_usage SET used=used+1 WHERE day=? AND used<? RETURNING used').bind(date,limit).first();
    if (!reservation) throw new ApiError('ZHIDA_DAILY_BUDGET_EXHAUSTED',429);
  } else {
    await env.DB.prepare('INSERT INTO daily_api_usage(day,api_id,used) VALUES(?,?,?) ON CONFLICT(day,api_id) DO UPDATE SET used=MAX(used,excluded.used)').bind(date,apiId,group.TotalUsed).run();
    const reservation = await env.DB.prepare('UPDATE daily_api_usage SET used=used+1 WHERE day=? AND api_id=? AND used<? RETURNING used').bind(date,apiId,limit).first();
    if (!reservation) throw new ApiError('API_DAILY_BUDGET_EXHAUSTED',429);
  }
  const id=crypto.randomUUID(), started=Date.now();
  await env.DB.prepare('INSERT INTO api_usage(id,provider,api_id,operation,request_time) VALUES(?,?,?,?,?)').bind(id,'zhihu',apiId,env.ANALYSIS_RUN_ID?operation+'@'+env.ANALYSIS_RUN_ID:operation,now()).run();
  try {
    const result=await fn();
    await env.DB.prepare('UPDATE api_usage SET success=1,latency_ms=?,status_code=? WHERE id=?').bind(Date.now()-started,'0',id).run();
    return result;
  } catch(e) {
    const code=e instanceof ApiError?e.code:'UPSTREAM_SCHEMA';
    await env.DB.batch([
      env.DB.prepare('UPDATE api_usage SET latency_ms=?,status_code=? WHERE id=?').bind(Date.now()-started,code,id),
      env.DB.prepare('DELETE FROM cache WHERE key=?').bind('quotas')
    ]);
    throw e;
  }
}
export const samplingMinutes=(env:Env)=>env.NODE_INDEPENDENT&&env.SAMPLING_MINUTES==='30'?30:60;
export async function collect(env:Env,at=Date.now(),trigger='manual'){const period=samplingMinutes(env)*60000;const bucket=new Date(Math.floor(at/period)*period).toISOString();const id=`hot-${bucket}`;const inserted=await env.DB.prepare("INSERT OR IGNORE INTO hot_snapshots(id,captured_at,status,source,error_code,trigger_kind) VALUES(?,?,'error','zhihu','IN_PROGRESS',?) RETURNING id").bind(id,bucket,trigger).first();if(!inserted)return {id,deduplicated:true};try{const data=await paidCall(env,'hot_list','collect',()=>new ZhihuClient(env.ZHIHU_ACCESS_SECRET||'').hot());if(!data.Items.length){await env.DB.prepare("UPDATE hot_snapshots SET status='empty',error_code='EMPTY_UPSTREAM' WHERE id=?").bind(id).run();return {id,status:'empty'};}const stmts:D1PreparedStatement[]=[];data.Items.forEach((x,i)=>{const url=canonical(x.Url),tid=topicId(url);stmts.push(env.DB.prepare('INSERT INTO topics VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(canonical_url) DO UPDATE SET title=excluded.title,summary=excluded.summary,category=excluded.category,last_seen_at=excluded.last_seen_at').bind(tid,url,x.Title,x.Summary,url.includes('/question/')?'question':'article',category(x.Title),now(),bucket,bucket));stmts.push(env.DB.prepare('INSERT OR IGNORE INTO hot_snapshot_items (snapshot_id,topic_id,rank,captured_at,observed_title) VALUES(?,?,?,?,?)').bind(id,tid,i+1,bucket,x.Title));});stmts.push(env.DB.prepare("UPDATE hot_snapshots SET status='ok',error_code=NULL,sampled_at=? WHERE id=?").bind(now(),id));await env.DB.batch(stmts);return {id,status:'ok',count:data.Items.length};}catch(e){await env.DB.prepare('UPDATE hot_snapshots SET error_code=? WHERE id=?').bind(e instanceof ApiError?e.code:'COLLECTION_FAILED',id).run();throw e;}}
export function asTopic(x:any):Topic{return {id:x.id,title:x.title,url:x.canonical_url,summary:x.summary,category:x.category,rank:x.rank??null,source:'live',firstSeen:x.first_seen_at,lastSeen:x.last_seen_at};}
export async function hot(env:Env){const snapshot=await env.DB.prepare("SELECT * FROM hot_snapshots WHERE status='ok' ORDER BY captured_at DESC LIMIT 1").first<any>();if(!snapshot)return {items:[],capturedAt:null};const r=await env.DB.prepare('SELECT t.*,i.rank FROM hot_snapshot_items i JOIN topics t ON t.id=i.topic_id WHERE i.snapshot_id=? ORDER BY i.rank').bind(snapshot.id).all();return {items:r.results.map(asTopic),capturedAt:snapshot.sampled_at||snapshot.captured_at,samplingWindow:snapshot.captured_at,imported:snapshot.trigger_kind==='archive_import',timestampPrecision:snapshot.sampled_at?'observed_at':'legacy_window_start'};}
function validCreated(value:unknown) {
  if (value===undefined || value===null || value==='') return undefined;
  const x=Number(value);
  const timestamp=Number.isFinite(x)?(x<1e12?x*1000:x):Date.parse(String(value));
  return timestamp>=Date.UTC(1990,0,1) && timestamp<=Date.now()+86400000 ? new Date(timestamp).toISOString():undefined;
}
export function normalizeSearch(items:any[],kind:Source['kind'],mode?:Source['historicalMode'],window?:HistoryWindow):Source[] {
  return items.flatMap(item=>{
    try {
      const url=canonical(item.Url);
      const created=validCreated(item.CreateTime);
      if (kind==='historical' && window && created) {
        const seconds=Date.parse(created)/1000;
        if(seconds<=window.from||seconds>=window.to)return [];
      }
      return [{id:topicId(url),url,title:item.Title,excerpt:item.ContentText.slice(0,1600),
        author:item.AuthorName,votes:item.VoteUpCount??null,comments:item.CommentCount??null,
        rawTime:created||(item.EditTime?String(item.EditTime):undefined),
        dateSemantics:created?'created':item.EditTime?'edited_or_published':'unknown',
        observedAt:now(),origin:'zhihu_search',kind,historicalMode:mode,
        selectedComments:item.CommentInfoList?.slice(0,4).map((c:{Content:string})=>c.Content.slice(0,250))
      } satisfies Source];
    } catch { return []; }
  });
}
export async function normalizeGlobal(result: unknown):Promise<Source[]> {
  if (!result || typeof result!=='object') return [];
  const data=result as Record<string,unknown>;
  const rows=[data.Items,data.WebPages,data.Results,data.ResultList,data.items,data.results].find(Array.isArray);
  if (!rows) throw new ApiError('GLOBAL_SEARCH_SCHEMA');
  const out:Source[]=[];
  for (const item of rows.slice(0,10)) {
    try {
      const url=new URL(item.Url??item.URL??item.url??item.Link??item.link);
      if (url.protocol!=='https:' || url.username || url.password || url.port || url.hostname.endsWith('.local') ||
          /^(localhost|\d+[.:]|\[)/.test(url.hostname) || /(?:^|\.)zhihu\.com$/.test(url.hostname)) continue;
      const title=item.Title??item.title;
      const excerpt=item.ContentText??item.Summary??item.Snippet??item.Content??item.Description??item.snippet??item.summary;
      if (typeof title!=='string' || typeof excerpt!=='string' || excerpt.length<20) continue;
      url.hash='';
      for (const key of [...url.searchParams.keys()]) if (key.startsWith('utm_')) url.searchParams.delete(key);
      const id='web_'+Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(url.href)))).slice(0,12).map(x=>x.toString(16).padStart(2,'0')).join('');
      out.push({id,url:url.href,title:title.slice(0,220),excerpt:excerpt.slice(0,1300),
        votes:null,comments:null,dateSemantics:'unknown',observedAt:now(),origin:'global_search',kind:'background'});
    } catch { /* Skip malformed search hits. */ }
  }
  return out.sort((a,b)=>Number(/\.gov\.|\.edu\./.test(b.url))-Number(/\.gov\.|\.edu\./.test(a.url)));
}
export async function rateLimit(env:Env,key:string,limit:number,ms:number,errorCode='RATE_LIMITED'){const k=`${key}:${Math.floor(Date.now()/ms)}`;const r=await env.DB.prepare('INSERT INTO rate_limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(k,Date.now()+ms).first<{count:number}>();if((r?.count||0)>limit)throw new ApiError(errorCode,429);}
