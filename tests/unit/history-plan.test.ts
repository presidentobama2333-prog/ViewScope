import {expect,it} from 'vitest';
import {historyPlan} from '../../packages/research/history-plan';
import {poolSources} from "../../packages/research/candidates";
import {normalizeSearch} from '../../apps/api/data';
it('计划覆盖一年内历史、一年以上历史、类比及背景检索',()=>{
 const now=Date.parse('2026-11-30T00:00:00Z');
 const steps=historyPlan('AI 会取代程序员吗',now);
 const days=(s:number)=>(now/1000-s)/86400;
 expect(steps.filter(t=>t.intent==='historical'&&t.mode==='same_topic').map(t=>[days(t.window!.from),days(t.window!.to)]).slice(0,3)).toEqual([[90,7],[365,90],[730,365]]);
 expect(steps.some(t=>t.mode==='analogy')).toBe(true);
 expect(steps.some(t=>t.intent==='background')).toBe(true);
});
it('仅使用明确的创建时间过滤历史窗口，编辑时间保留为未知年代',()=>{
 const t=Date.parse('2026-10-05T00:00:00Z')/1000;
 const item={Title:'旧回答',Url:'https://www.zhihu.com/question/11/answer/23',ContentText:'真实摘要'};
 const window={from:t-100,to:t+100};
 expect(normalizeSearch([{...item,CreateTime:t}],'historical','same_topic',window)[0].dateSemantics).toBe('created');
 expect(normalizeSearch([{...item,CreateTime:t+110}],'historical','same_topic',window)).toEqual([]);
 expect(normalizeSearch([{...item,EditTime:t}],'historical','same_topic',window)[0].dateSemantics).toBe('edited_or_published');
});
it('历史材料池在容量受限时保留不同季度中可确定创建时间的同题来源',()=>{
 const historical=(id:number,year:number,month:number)=>({
  ...normalizeSearch([{Title:'历史回答',Url:'https://www.zhihu.com/question/11/answer/'+id,
   ContentText:'原摘要',CreateTime:Date.UTC(year,month,15)/1000}],'historical','same_topic')[0],
 });
 const recent=Array.from({length:12},(_,i)=>historical(i+50,2026,5));
 const older=historical(93,2024,0);
 expect(poolSources([...recent,older],8).map(source=>source.url)).toContain(older.url);
});
