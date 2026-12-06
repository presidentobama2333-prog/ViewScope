import { describe, expect, it, vi } from 'vitest';
import { sampleHot, type Sample, type SampleStore } from '../../cloudbase/sampling';
import { createStandaloneHot } from '../../cloudbase/live-cache';

const date = new Date('2026-12-06T06:00:00Z');
function provider(remaining=90) {
 return {quotas:vi.fn(async()=>[{APIID:'hot_list',APIName:'热榜',TotalQuota:100,TotalUsed:100-remaining,RemainingQuota:remaining}]),
  hot:vi.fn(async()=>({Total:1,Items:[{Title:'样例',Summary:'',ThumbnailUrl:'',Url:'https://www.zhihu.com/question/123'}]}))};
}
function memory() {
 const rows=new Map<string,Sample>();
 const store:SampleStore={async claim(id, sample){if(rows.has(id))return false;rows.set(id,sample);return true;},
  async save(id,sample){rows.set(id,sample);}};
 return {rows,store};
}
describe('独立小时采样',()=>{
 it('共享存储并发占用只发一次，并保存实际采集时间和原排名',async()=>{
  const {rows,store}=memory(), upstream=provider();
  const attempts=await Promise.all([sampleHot(store,upstream,date,()=>date),sampleHot(store,upstream,date,()=>date)]);
  expect(attempts.map(a=>a.status).sort()).toEqual(['deduplicated','ok']);
  expect(upstream.hot).toHaveBeenCalledTimes(1);
  expect([...rows.values()][0]).toMatchObject({sampledAt:date.toISOString(),items:[{rank:1}]});
 });
 it('共享官方额度过低时停止调用并记录原因',async()=>{
  const {rows,store}=memory(), upstream=provider(1);
  expect((await sampleHot(store,upstream,date)).status).toBe('quota_blocked');
  expect(upstream.hot).not.toHaveBeenCalled();
  expect([...rows.values()][0].errorCode).toBe('HOT_QUOTA_BLOCKED');
 });
 it('写入失联不重放可能已经消耗的请求',async()=>{
  const {store}=memory(), upstream=provider();
  store.save=async()=>{throw new Error('storage unavailable')};
  await expect(sampleHot(store,upstream,date)).rejects.toThrow();
  expect((await sampleHot(store,upstream,date)).status).toBe('deduplicated');
  expect(upstream.hot).toHaveBeenCalledTimes(1);
 });
 it('无数据库多并发合并请求，失败回退旧榜与归档',async()=>{
  let now=date;
  const upstream=provider();
  const archive={items:[],capturedAt:'2026-12-06T05:00:00Z'};
  const reader=createStandaloneHot(upstream,archive,()=>now);
  expect((await Promise.all(Array.from({length:8},reader))).every(x=>x.dataset==='sample')).toBe(true);
  expect(upstream.hot).toHaveBeenCalledTimes(1);
  now=new Date(+date+3_600_000);
  upstream.hot.mockRejectedValue(new Error());
  expect((await reader()).dataset).toBe('stale');
  expect((await createStandaloneHot(upstream,archive,()=>now)()).dataset).toBe('archive');
 });
});
