import {opinionSignals} from '../../../../packages/research/facts';
import {nodeType,type Claim,type Report} from '../../../../packages/shared/model';

const checkLabels={supported:'有外部摘要支持',questioned:'受外部摘要质疑',conflicting:'外部证据存在分歧',limited:'匹配范围有限',unverified:'尚无法核验'};
export function ResearchSignals({report,claim}:{report:Report;claim:Claim}) {
  const check=report.factChecks?.find(x=>x.claimId===claim.id);
  const signals=opinionSignals(report,claim);
  const links=report.edges.filter(e=>e.from===claim.id||e.to===claim.id);
  const argumentIds=links.filter(e=>e.relation==='relies_on').map(e=>e.from===claim.id?e.to:e.from);
  const argumentsFound=report.claims.filter(c=>argumentIds.includes(c.id));
  return <div className="research-signals">
    {nodeType(claim)==='opinion' ? <>
      <h4>样本互动与争议</h4>
      <p>赞同 {signals.votes??'未知'}{signals.voteSamples?`（${signals.voteSamples}个来源）`:''} · 评论 {signals.comments??'未知'}{signals.commentSamples?`（${signals.commentSamples}个来源）`:''}</p>
      <p>{signals.dispute}。{signals.novelty}。互动归属于来源，不能直接解释为对本条主张的认可。</p>
    </>:<><h4>外部证据</h4>
      <p>{check?checkLabels[check.state]:'本条尚未独立核验'}{check&&'。'+check.reason}</p>
      {check?.evidence.map(e=>{const source=report.sources.find(s=>s.id===e.sourceId);return source?<blockquote key={e.sourceId}>
        {e.excerpt}<br/><a href={source.url} rel="noreferrer" target="_blank">{source.title}</a>
      </blockquote>:null;})}
    </>}
    {argumentsFound.length>0&&<><h4>{nodeType(claim)==='opinion'?'本观点的事实基础':'使用该事实基础的观点'}</h4>
      <ul>{argumentsFound.map(c=><li key={c.id}>{c.text}</li>)}</ul>
    </>}
    {signals.selectedComments>0&&<p>关联来源有 {signals.selectedComments} 条精选评论样本。评论经过平台筛选，未据此计算反对比例。</p>}
  </div>;
}

export function TimeComparison({report}:{report:Report}) {
  const by=new Map(report.sources.map(s=>[s.id,s]));
  const current=(c:Claim)=>c.evidence.some(e=>by.get(e.sourceId)?.kind==='current');
  const older=(c:Claim)=>c.evidence.some(e=>by.get(e.sourceId)?.kind==='historical');
  const cross=report.edges.flatMap(edge=>{
    const a=report.claims.find(c=>c.id===edge.from), b=report.claims.find(c=>c.id===edge.to);
    if(!a||!b)return [];
    if(current(a)&&older(b))return [{edge,current:a,older:b}];
    if(current(b)&&older(a))return [{edge,current:b,older:a}];
    return [];
  }).slice(0,5);
  const historical=report.sources.filter(s=>s.kind==='historical');
  if(!historical.length)return null;
  return <section className="panel">
    <h3>当下与历史材料对照</h3>
    <p>同题对照比较相同议题。历史类比比较不同事件中的论证结构。时间顺序依据来源创建时间。</p>
    {cross.length?cross.map(({edge,current,older})=><article className="comparison-card" key={edge.from+edge.to+edge.relation}>
      <p><b>当前样本</b> {current.text}</p><p><b>历史候选</b> {older.text}</p><p>{edge.why}</p>
    </article>):<p>已保留历史检索材料，暂未找到足够证据建立跨期关系。</p>}
    {(['same_topic','analogy'] as const).map(mode=><details key={mode}><summary>{mode==='same_topic'?'同题档案':'类比档案'}</summary>
      {historical.filter(s=>s.historicalMode===mode).map(s=><p key={s.id}>
        <a href={s.url} rel="noreferrer" target="_blank">{s.title}</a> · {s.dateSemantics==='created'?s.rawTime?.slice(0,10):'发表年代待核'}
      </p>)}
    </details>)}
  </section>;
}
