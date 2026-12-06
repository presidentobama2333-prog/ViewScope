import {describe,it,expect,vi} from 'vitest';
import {ZhihuClient} from '../../packages/zhihu/client';
import {canonical,metrics} from '../../packages/shared/model';
import {demoReport} from '../../packages/shared/demo';
import {validateExtraction,alignHistory,plan} from '../../packages/research/engine';
describe('知乎 HTTP 契约',()=>{
 const mock=(data:any)=>vi.fn().mockResolvedValue(new Response(JSON.stringify(data)));
 it('设置 Bearer 与秒级时间戳，热榜 Limit=30',async()=>{const f=mock({Code:0,Data:{Total:0,Items:[]}});await new ZhihuClient('fixture-secret',f).hot();const [url,init]=f.mock.calls[0];expect(String(url)).toContain('Limit=30');expect(init.headers.Authorization).toBe('Bearer fixture-secret');expect(init.headers['X-Request-Timestamp']).toMatch(/^\d{10}$/);});
 it('知乎检索上限10',async()=>{const f=mock({Code:0,Data:{HasMore:false,Items:[]}});await new ZhihuClient('x',f).search('AI',100);expect(String(f.mock.calls[0][0])).toContain('Count=10');});
 it.each([20001,30001,30002,90001])('HTTP200业务错误 %s 不作为成功',async code=>{const f=mock({Code:code,Data:null});await expect(new ZhihuClient('x',f).hot()).rejects.toMatchObject({code:String(code)});expect(f).toHaveBeenCalledTimes(1);});
 it('HTTP429不盲目重试',async()=>{const f=vi.fn().mockResolvedValue(new Response('{}',{status:429}));await expect(new ZhihuClient('x',f).hot()).rejects.toMatchObject({code:'UPSTREAM_RATE_LIMITED'});expect(f).toHaveBeenCalledTimes(1);});
 it('保留分页NextOffset，接受空页',async()=>{const f=mock({Code:0,Data:{Items:[],Paging:{IsEnd:false,NextOffset:400}}});const a=await new ZhihuClient('x',f).answers('https://www.zhihu.com/question/123');expect(a.Paging.NextOffset).toBe(400);expect(a.Items).toHaveLength(0);});
 it('文章不可送到问题接口',async()=>{await expect(new ZhihuClient('x').answers('https://zhuanlan.zhihu.com/p/1')).rejects.toMatchObject({code:'NOT_A_QUESTION'});});
 it('直答只发送正式支持的三个字段',async()=>{const f=mock({choices:[{message:{content:'待核实'}}]});await new ZhihuClient('x',f).clues('人工智能');const body=JSON.parse(f.mock.calls[0][1].body);expect(Object.keys(body).sort()).toEqual(['messages','model','stream']);expect(body.model).toBe('zhida-agent');});
 it('直答错误/超时不自动重试',async()=>{const f=vi.fn().mockRejectedValue(new Error('timeout'));await expect(new ZhihuClient('x',f).clues('AI')).rejects.toMatchObject({code:'UPSTREAM_NETWORK'});expect(f).toHaveBeenCalledTimes(1);});
});
describe('证据与时间约束',()=>{
 it.each(['http://www.zhihu.com/question/1','https://www.zhihu.com.evil.test/a','https://user@www.zhihu.com/question/1','https://127.0.0.1'])('拒绝外部/不安全地址 %s',url=>{expect(()=>canonical(url)).toThrow();});
 it('URL去除跟踪参数和fragment',()=>expect(canonical('https://zhihu.com/question/1?track=x#x')).toBe('https://www.zhihu.com/question/1'));
 it('拒绝不存在的引用与伪造摘录',()=>{const r=demoReport();r.claims[0].evidence[0].excerpt='编造的证据不存在';const v=validateExtraction(r,r.sources);expect(v.claims).toHaveLength(r.claims.length-1);expect(v.edges.every(e=>e.from!=='c1'&&e.to!=='c1')).toBe(true);});
 it('不能将EditTime放入确定时间轴',()=>{const r=demoReport();expect(alignHistory(r).dated).toHaveLength(0);expect(r.metrics.datedCount).toBe(0);});
 it('空语料指标不除零',()=>expect(metrics([],[]).citationCoverage).toBe(0));
 it('演示来源全部标识合成，不冒充原文',()=>{const r=demoReport();expect(r.isDemo).toBe(true);expect(r.sources.every(s=>s.isDemo&&s.origin==='synthetic_fixture')).toBe(true);});
 it('历史查询计划多样且有条件检索',()=>{expect(new Set(plan('AI')).size).toBe(4);expect(plan('AI')[1]).toContain('条件');});
});
describe('关键结论数值约束',()=>{it('引用存在也不能凭空增加年份或数字',()=>{const r=demoReport();r.claims[0].text='2022年调查显示99%的学生都受益于AI。';const checked=validateExtraction(r,r.sources);expect(checked.claims.some(c=>c.id==='c1')).toBe(false);});});
describe('保守历时对齐',()=>{it('只有双端来源均有可靠创建时间时才出现语义对齐边',()=>{const r=demoReport();r.sources[0].dateSemantics='created';r.sources[0].rawTime='2020-01-01T00:00:00Z';r.sources[2].dateSemantics='created';r.sources[2].rawTime='2025-01-01T00:00:00Z';const h=alignHistory(r);expect(h.edges).toHaveLength(1);expect(h.edges[0].relation).toBe('analogous');expect(h.caution).toContain('不证明社会因果');});});
describe('Worker原生fetch兼容',()=>{it('不以Client实例作为原生fetch接收者',async()=>{let receiver:unknown='unset';const http=function(this:unknown){receiver=this;return Promise.resolve(new Response('{"Code":0,"Data":{"Total":0,"Items":[]}}'));};await new ZhihuClient('fixture',http as typeof fetch).hot();expect(receiver).toBeUndefined();});it('Secret中不可用于HTTP头的字符在发送前被拒绝',async()=>{const f=vi.fn();await expect(new ZhihuClient('含中文的错误占位',f).hot()).rejects.toMatchObject({code:'ACCESS_SECRET_INVALID_CHARACTERS'});expect(f).not.toHaveBeenCalled();});});
