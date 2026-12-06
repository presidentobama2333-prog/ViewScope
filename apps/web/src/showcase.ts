import {z} from 'zod';
import {demoReport,demoTopics,demoTrends} from '../../../packages/shared/demo';
import {alignHistory} from '../../../packages/research/engine';
import type {Report,Topic} from '../../../packages/shared/model';

type RankPoint={capturedAt:string;sampledAt:string|null;status:string;complete?:boolean;ranks:Record<string,number|null>};
type Archive={
 exportedAt:string;
 hot:{items:Topic[];capturedAt:string};
 featured:{id:string;topic_id:string;title:string;summary?:string}[];
 reports:Report[];
 topics:Record<string,Topic>;
 trends:RankPoint[];
 trendTopics?:{id:string;observations:number}[];
 halfHourSince?:string|null;
};
let archive:Promise<Archive>|undefined;
const observedTopics = new Map<string, Topic>();
const apiBase = import.meta.env.VITE_VIEWSCOPE_PUBLIC_API;
const hotResponse = z.object({
 mode:z.literal('live'),dataset:z.enum(['sample','stale']),capturedAt:z.string(),notice:z.string(),
 items:z.array(z.object({id:z.string().min(1),url:z.url(),title:z.string(),summary:z.string(),category:z.string(),
  rank:z.number().int().min(1).max(30),source:z.literal('live')})).min(1).max(30)
});
async function readRemote(path: string): Promise<unknown> {
 if (!apiBase) return null;
 const base = new URL(apiBase);
 if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) return null;
 const endpoint = new URL(path, base.href.replace(/\/$/, '') + '/');
 const reply = await fetch(endpoint, {credentials:'omit', redirect:'error', signal:AbortSignal.timeout(5000)});
 return reply.ok ? reply.json() : null;
}
async function readRemoteHot(snapshot: Archive) {
 try {
  const parsed = hotResponse.safeParse(await readRemote('api/hot'));
  if (!parsed.success) return null;
  const value = parsed.data;
  if (!Number.isFinite(Date.parse(value.capturedAt)) || Date.parse(value.capturedAt)<Date.parse(snapshot.hot.capturedAt)) return null;
  for (const topic of value.items) {
   const url = new URL(topic.url);
   if (url.protocol!=='https:' || url.username || url.password || url.port || !['www.zhihu.com','zhuanlan.zhihu.com'].includes(url.hostname)) return null;
  }
  observedTopics.clear();
  for (const topic of value.items) observedTopics.set(topic.id, topic);
  return value;
 } catch { return null; }
}
function loadArchive() {
 return archive??=(fetch('/manifest.json').then(async response=>{
  if(!response.ok)throw new Error('暂时无法加载导出资料');
  return (await response.json()) as Archive;
 }).catch(error=>{archive=undefined;throw error;}));
}

// A missing window only creates an empty slot. A partial archive cannot establish absence.
function rankWindow(points:RankPoint[],ids:string[],start:number,end:number,halfHourSince?:string|null) {
 const byTime=new Map(points.filter(p=>{const at=Date.parse(p.capturedAt);return at>=start&&at<=end;}).map(p=>[p.capturedAt,p]));
 const cadence=30*60_000, began=halfHourSince?Date.parse(halfHourSince):Infinity;
 const addGap=(at:number)=>{const slot=new Date(at).toISOString();
  if(!byTime.has(slot))byTime.set(slot,{capturedAt:slot,sampledAt:null,status:'missing',ranks:{}});
 };
 for(let at=Math.ceil(Math.max(start,began)/cadence)*cadence;at<=end;at+=cadence)addGap(at);
 const earlier=[...byTime.values()].map(p=>Date.parse(p.capturedAt)).filter(at=>at<began).sort((a,b)=>a-b);
 for(let i=1;i<earlier.length;i++)if(earlier[i]-earlier[i-1]>60*60_000)addGap(earlier[i-1]+60*60_000);
 return [...byTime.values()].sort((a,b)=>a.capturedAt.localeCompare(b.capturedAt)).map(p=>({
  ...p,ranks:Object.fromEntries(ids.map(id=>[id,p.status==='ok'?p.ranks[id]??null:null]))
 }));
}

export async function showcaseApi(path:string,options:RequestInit={}):Promise<unknown>{
 const url=new URL(path,location.origin);
 const {pathname:p,searchParams:q}=url;
 const snapshot=await loadArchive();
 if(options.method && options.method!=='GET'){
  if(['/api/preferences','/api/interaction','/api/me/data'].includes(p))return {ok:true};
  throw new Error('只读参赛展示版仅开放已保存的真实报告。');
 }
 const demo=q.get('mode')==='demo';
 if(p==='/api/hot')return demo
  ?{mode:'demo',items:demoTopics,capturedAt:null,notice:'合成演示数据。'}
  :(await readRemoteHot(snapshot))??{...snapshot.hot,mode:'live',notice:'已导出的知乎真实热榜快照。'};
 if(p==='/api/capabilities')return {live:!!apiBase,demo:true,structuredAI:false,oauth:false,sampling:'真实采样快照'};
 if(p==='/api/trend-topics')return {items:(snapshot.trendTopics??snapshot.hot.items.map(t=>({id:t.id})))
  .flatMap(t=>snapshot.topics[t.id]?[{...snapshot.topics[t.id],...t}]:[])};
 if(p==='/api/auth/me')return {mode:'guest'};
 if(p==='/api/model-budget')return {configured:false,limit:0,used:0};
 if(p==='/api/featured')return {items:snapshot.featured};
 if(p==='/api/reports')return {items:snapshot.reports.map(r=>({id:r.id,topic_id:r.topicId,title:r.title,status:'report_ready',updated_at:r.createdAt})),demos:[]};
 if(p==='/api/discover'){
  const cats=new Set(q.get('categories')?.split(',').filter(Boolean));
  return {items:[...snapshot.hot.items].sort((a,b)=>Number(cats.has(b.category))-Number(cats.has(a.category)))
   .filter(t=>!cats.size||q.get('diverse')!=='false'||cats.has(t.category))
   .map(t=>({...t,reason:cats.has(t.category)?'符合你的领域偏好':'来自导出热榜快照'}))};
 }
 if(p==='/api/trends'){
  const ids=(q.get('topicIds')??'').split(',').filter(Boolean).slice(0,5);
  const end=q.has('to')?Date.parse(q.get('to')!):Date.parse(snapshot.exportedAt);
  const hours=Number(q.get('hours')??24);
  const start=q.has('from')?Date.parse(q.get('from')!):end-hours*3600000;
  if(!Number.isFinite(end)||!Number.isFinite(start)||end<=start||end-start>168*3600000)throw new Error('时间窗口无效');
  if(ids.every(id=>id.startsWith('demo-'))&&ids.length){
   const aligned=Math.floor(end/1800000)*1800000,n=Math.floor((aligned-start)/1800000);
   return {mode:'demo',points:n<0?[]:demoTrends(ids,n/2,aligned)};
  }
  if(apiBase && ids.length) {
   try {
    const pointsSchema=z.object({mode:z.literal('live'),points:z.array(z.object({
     capturedAt:z.iso.datetime(),sampledAt:z.iso.datetime().nullable(),status:z.enum(['pending','ok','empty','error','quota_blocked','missing']),
     ranks:z.record(z.string(),z.number().int().min(1).max(30).nullable())
    })).max(337)});
    const result=pointsSchema.safeParse(await readRemote('api/trends?'+q));
    if(result.success&&result.data.points.length){
     const remoteEnd=q.has('to')?end:Date.now(),remoteStart=q.has('from')?start:remoteEnd-hours*3600000;
     return {mode:'live',points:rankWindow([...snapshot.trends,...result.data.points],ids,remoteStart,remoteEnd,snapshot.halfHourSince)};
    }
   }catch { /* Keep the last verified export if the public API is unavailable. */ }
  }
  return {mode:'live',points:rankWindow(snapshot.trends,ids,start,end,snapshot.halfHourSince),
   note:'仅展示已归档的观测。旧归档仅覆盖当时导出的题目。'};
 }
 const topic=p.match(/^\/api\/topics\/([^/]+)$/)?.[1];
 if(topic){
  const found=observedTopics.get(decodeURIComponent(topic))??snapshot.topics[decodeURIComponent(topic)]??demoTopics.find(x=>x.id===topic);
  if(found)return found;
 }
 const match=p.match(/^\/api\/analyses\/([^/]+)\/(progress|report|evidence)$/);
 if(match){
  const id=decodeURIComponent(match[1]);
  const report=id.startsWith('report-demo-')?demoReport(id.slice(7)):snapshot.reports.find(r=>r.id===id);
  if(report){
   if(match[2]==='progress')return {id,status:'report_ready',stage:6};
   return match[2]==='evidence'?report.sources:report;
  }
 }
 const evolutionId=p.match(/^\/api\/evolution\/([^/]+)$/)?.[1];
 const report=evolutionId&&snapshot.reports.find(r=>r.id===evolutionId);
 if(report)return alignHistory(report);
 throw new Error('该页面或数据不在已导出的展示资料内');
}
