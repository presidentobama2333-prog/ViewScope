export type HistoryWindow={from:number;to:number};
export type QueryStep={query:string;intent:'current'|'historical'|'background';window?:HistoryWindow;mode?:'same_topic'|'analogy'};
const DAY=86400000;
export function historyPlan(title:string,asOf=Date.now()):QueryStep[]{
 const base=title.replace(/^(如何评价|如何看待|怎样看待|为什么|怎么看)[「“" ]*/,'').split(/[，。！？?？：]/)[0].replace(/[」”"]/g,'').trim().slice(0,47)||title.slice(0,47);
 const [core,angle,event]=/程序员|编程|软件工程|大模型写代码/.test(title)
   ?['AI 会取代程序员','ChatGPT 编程 程序员 取代','生成式 AI 编程助手 职业变化']
   :/体育课|学生体质/.test(title)
     ?['中小学生 每天一节体育课','深圳 每天一节体育课 师资','学校 综合体育活动 教育 政策']
     :[base,base+' 经验 实践',base+' 制度 争议'];
 const historical=(query:string,from:number,to:number,mode:QueryStep['mode']='same_topic'):QueryStep=>({
  query,intent:'historical',mode,window:{from:Math.floor((asOf-from*DAY)/1000),to:Math.floor((asOf-to*DAY)/1000)}
 });
 return [
  {query:base,intent:'current'},
  {query:core+' 争议',intent:'current'},
  historical(core,90,7),
  historical(angle,365,90),
  historical(core,730,365),
  historical(angle,Math.max(731,Math.floor((asOf-Date.UTC(2000,0,1))/DAY)),730),
  historical(event,730,7,'analogy'),
  {query:event+' 原始资料',intent:'background'}
 ];
}
