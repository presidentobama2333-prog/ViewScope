import {z} from 'zod';
import {nodeType,type Claim,type FactCheck,type Source,type Report} from '../shared/model';

export const factsSchema = z.object({checks:z.array(z.object({
  claimId:z.string(),state:z.enum(['supported','questioned','conflicting','limited','unverified']),
  reason:z.string().max(240),
  evidence:z.array(z.object({sourceId:z.string(),excerpt:z.string().min(12).max(300)})).max(3)
})).max(3)});

export function validateFactChecks(checks:FactCheck[], claims:Claim[], sources:Source[]):FactCheck[] {
  const permitted = new Set(claims.filter(c=>nodeType(c)==='fact_claim').map(c=>c.id));
  const external = new Map(sources.filter(s=>s.origin==='global_search').map(s=>[s.id,s]));
  return checks.filter(check=>permitted.has(check.claimId)).map(check=>{
    const evidence=check.evidence.filter(e=>external.get(e.sourceId)?.excerpt.includes(e.excerpt));
    const distinctDomains=new Set(evidence.map(e=>new URL(external.get(e.sourceId)!.url).hostname));
    const strong=check.state==='conflicting'?distinctDomains.size>=2:evidence.length>0;
    return {...check,evidence,state:strong?check.state:'unverified',
      reason:strong?check.reason:'未取得可逐字复核的匹配外部证据。'};
  });
}

export function opinionSignals(report: Report, claim: Claim) {
  const ids=new Set(claim.evidence.map(e=>e.sourceId));
  const sources=report.sources.filter(s=>ids.has(s.id) && s.origin==='zhihu_search');
  const votes=sources.flatMap(s=>s.votes!==null?[s.votes]:[]);
  const comments=sources.flatMap(s=>s.comments!==null?[s.comments]:[]);
  const relevant=report.edges.filter(e=>e.from===claim.id || e.to===claim.id);
  const opponent=relevant.filter(e=>e.relation==='contradicts').length;
  const premises=relevant.filter(e=>e.from===claim.id && e.relation==='relies_on').map(e=>e.to);
  const premiseConflicts=report.edges.filter(e=>e.relation==='contradicts' && premises.some(p=>p===e.from||p===e.to)).length;
  const linkedHistory=relevant.some(e=>report.claims.some(c=>c.id===(e.from===claim.id?e.to:e.from) &&
    c.evidence.some(v=>report.sources.some(s=>s.id===v.sourceId && s.kind==='historical'))));
  return {votes:votes.length?votes.reduce((sum,x)=>sum+x,0):null,voteSamples:votes.length,
    comments:comments.length?comments.reduce((sum,x)=>sum+x,0):null,commentSamples:comments.length,
    selectedComments:sources.flatMap(s=>s.selectedComments??[]).length,
    dispute:opponent+premiseConflicts?('发现 '+(opponent+premiseConflicts)+' 条同条件冲突'):'样本不足以评级',
    novelty:linkedHistory?'有历史样本对应，需比较论据与情境':'历史对应材料不足，无法判断'};
}
