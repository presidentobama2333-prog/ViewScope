import {describe,it,expect} from 'vitest';
import {demoReport} from '../../packages/shared/demo';
import {validateExtraction} from '../../packages/research/engine';
import {nodeType} from '../../packages/shared/model';
import {semanticLayout,selectNetwork} from '../../packages/visualizations/layout';
import {parseModelJSON} from '../../packages/ai/zhida';
describe('事实—观点网络',()=>{
 it('两种节点可区分，来源不是主图节点',()=>{const r=demoReport();expect(r.claims.some(c=>nodeType(c)==='fact_claim')).toBe(true);expect(r.claims.some(c=>nodeType(c)==='opinion')).toBe(true);expect(r.claims.every(c=>!r.sources.some(s=>s.id===c.id))).toBe(true);});
 it('依据关系只能由观点指向事实主张',()=>{const r=demoReport();const edge={from:'c1',to:'c5',relation:'relies_on',why:'错误方向测试',sourceIds:['s1','s5'],confidence:.9};const out=validateExtraction({claims:r.claims,edges:[edge]},r.sources);expect(out.edges).toHaveLength(0);});
 it('不同立场没有同条件检查，不被标成矛盾',()=>{const r=demoReport();const e={...r.edges[0],compatibility:undefined};expect(validateExtraction({claims:r.claims,edges:[e]},r.sources).edges).toHaveLength(0);});
 it('不同条件也不能当直接矛盾',()=>{const r=demoReport(),e={...r.edges[0],compatibility:{...r.edges[0].compatibility!,sameConditions:false}};expect(validateExtraction({claims:r.claims,edges:[e]},r.sources).edges).toHaveLength(0);});
 it('真实同条件的合成事实冲突可保留，且保持事实主张身份',()=>{const r=demoReport();expect(validateExtraction(r,r.sources).edges.some(e=>e.relation==='contradicts')).toBe(true);});
 it('布局重复计算完全稳定且位置有限',()=>{const r=demoReport(),a=semanticLayout(r.claims,r.edges),b=semanticLayout(r.claims,r.edges);expect(a).toEqual(b);expect(Object.values(a).every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))).toBe(true);});
 it('支持/依据靠近，同条件冲突分离',()=>{const r=demoReport();const claims=r.claims.filter(c=>['c1','c2','c5'].includes(c.id)),edges=r.edges.filter(e=>['c1','c2','c5'].includes(e.from)&&['c1','c2','c5'].includes(e.to));const p=semanticLayout(claims,edges);const d=(a:string,b:string)=>Math.hypot(p[a].x-p[b].x,p[a].y-p[b].y);expect(d('c1','c2')).toBeGreaterThan(d('c1','c5')*1.3);});
 it('默认不超过18节点，无直接关系不被布局新增连线',()=>{const r=demoReport();const selected=selectNetwork(r.claims,r.edges);expect(selected.claims.length).toBeLessThanOrEqual(18);expect(selected.edges.every(e=>r.edges.includes(e))).toBe(true);});
});
describe('有限JSON解析',()=>{it('兼容代码围栏和前后说明，但不把正文当有效JSON',()=>{expect(parseModelJSON('说明```json\n{"claims":[],"edges":[]}\n```')).toEqual({claims:[],edges:[]});expect(()=>parseModelJSON('我认为没有必要输出JSON')).toThrow();});it('带引号或花括号的文本仍可正确解析',()=>expect(parseModelJSON('说明 {"a":"{不是对象}","b":1} 结束')).toEqual({a:'{不是对象}',b:1}));});
