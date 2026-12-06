import {nodeType, type Claim, type Source} from '../shared/model';

const normalize = (s = '') => s.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\s]/gu, '');
const negation = /不|无|未|非|没有|不能|并非|难以/gu;
const quantities = /\d+(?:\.\d+)?(?:%|℃|元|年|月|天|倍|亿|万)?/g;
const signature = (s: string, pattern: RegExp) => (s.match(pattern) ?? []).sort().join('|');
const context = (c: Claim) => [c.kind,c.subject,c.scope,c.conditions,c.timeScope,c.region].map(normalize).join('|');
const full = (c: Claim) => [c.subject,c.dimension,c.text,c.scope].filter(Boolean).join(' ');
const features = (s: string) => {
  const t = normalize(s);
  return new Set(Array.from({length:Math.max(0,t.length-1)}, (_,i) => t.slice(i,i+2)));
};
function similarity(a: Set<string>, b: Set<string>) {
  let overlap = 0;
  for (const x of a) if (b.has(x)) overlap++;
  return overlap / (Math.sqrt(a.size*b.size) || 1);
}

export function poolSources(sources: Source[], cap = 24): Source[] {
  const map = new Map<string,Source>();
  for (const source of sources) {
    const old = map.get(source.url);
    if (!old) map.set(source.url, source);
    else {
      const primary = source.excerpt.length >= old.excerpt.length ? source : old;
      map.set(source.url, {...old,...source,excerpt:primary.excerpt,
        kind:old.kind==='current' || source.kind==='current' ? 'current' : source.kind,
        votes:source.votes ?? old.votes, comments:source.comments ?? old.comments,
        dateSemantics:old.dateSemantics==='created'?'created':source.dateSemantics,
        rawTime:old.dateSemantics==='created'?old.rawTime:source.rawTime ?? old.rawTime});
    }
  }
  const rate = (a:Source) => (a.excerpt.length>90?2:0)+(a.votes!==null?1:0)+(a.dateSemantics==='created'?2:0);
  const ranked = (kind:Source['kind']) => [...map.values()].filter(s=>s.kind===kind).sort((a,b)=>rate(b)-rate(a));
  const historical = ranked('historical');
  const datedGroups = new Map<string,Source[]>();
  for (const source of historical) {
    if (source.dateSemantics!=='created' || source.historicalMode==='analogy' || !source.rawTime) continue;
    const date = new Date(source.rawTime);
    if (!Number.isFinite(date.getTime())) continue;
    const key = date.getUTCFullYear()+'-'+Math.floor(date.getUTCMonth()/3);
    const bucket = datedGroups.get(key) ?? [];
    bucket.push(source);
    datedGroups.set(key,bucket);
  }
  const representatives = [...datedGroups.entries()].sort(([a],[b])=>b.localeCompare(a)).map(([,bucket])=>bucket[0]);
  const represented = new Set(representatives.map(source=>source.id));
  const history = [...representatives,...historical.filter(source=>!represented.has(source.id))];
  return [...ranked('current').slice(0,Math.ceil(cap/2)),...history.slice(0,Math.floor(cap/2)),...ranked('background').slice(0,8)];
}

export function deduplicateClaims(claims: Claim[]) {
  const groups = new Map<string,Claim>();
  for (const c of claims) {
    // Conservative identity, including negation, quantities, time, region and scope.
    const key = normalize(c.text)+'|'+context(c)+'|'+signature(c.text,negation)+'|'+signature(c.text,quantities);
    const previous = groups.get(key);
    if (!previous) groups.set(key,{...c});
    else {
      const evidence = new Map([...previous.evidence,...c.evidence].map(e=>[e.sourceId+'|'+e.excerpt,e]));
      groups.set(key,{...previous,evidence:[...evidence.values()].slice(0,12),confidence:Math.max(previous.confidence,c.confidence)});
    }
  }
  return [...groups.values()];
}

export type Pair = {a:string;b:string;score:number;dimension:string;crossTime:boolean};
export function selectPairs(claims: Claim[], sources: Source[], limit = 18) {
  const featuresByClaim = claims.map(c=>features(full(c)));
  const period = new Map(sources.map(s=>[s.id,s.kind]));
  const pairs: Pair[] = [];
  for (let i=0;i<claims.length;i++) for (let j=i+1;j<claims.length;j++) {
    const a=claims[i], b=claims[j];
    const ids=new Set([...a.evidence,...b.evidence].map(e=>e.sourceId));
    if (ids.size<2) continue;
    const similarityScore=similarity(featuresByClaim[i],featuresByClaim[j]);
    const sameObject=!!a.subject && normalize(a.subject)===normalize(b.subject);
    const sameDimension=!!a.dimension && normalize(a.dimension)===normalize(b.dimension);
    if (similarityScore<.12 && !sameObject && !sameDimension) continue;
    const periods=new Set([...ids].map(id=>period.get(id)));
    const crossTime=periods.has('current') && periods.has('historical');
    const mixed=nodeType(a)!==nodeType(b);
    const numberDifference=signature(a.text,quantities)!==signature(b.text,quantities);
    const polarityDifference=signature(a.text,negation)!==signature(b.text,negation);
    const score=similarityScore+(sameObject?.22:0)+(sameDimension?.16:0)+(mixed?.10:0)
      +(crossTime?.13:0)+(similarityScore>.3 && (numberDifference || polarityDifference)?.13:0);
    pairs.push({a:a.id,b:b.id,score,dimension:a.dimension||b.dimension||'待分类',crossTime});
  }
  pairs.sort((a,b)=>b.score-a.score || a.a.localeCompare(b.a) || a.b.localeCompare(b.b));
  const selected: Pair[]=[];
  const degree=new Map<string,number>();
  const dimensions=new Map<string,number>();
  const add=(pair:Pair)=>{
    selected.push(pair);
    degree.set(pair.a,(degree.get(pair.a)??0)+1);
    degree.set(pair.b,(degree.get(pair.b)??0)+1);
    dimensions.set(pair.dimension,(dimensions.get(pair.dimension)??0)+1);
  };
  for (const pair of pairs.filter(p=>p.crossTime).slice(0,Math.min(3,limit))) add(pair);
  while (selected.length<limit) {
    let best:Pair|undefined, bestScore=-Infinity;
    for (const p of pairs) {
      if (selected.includes(p)) continue;
      const a=degree.get(p.a)??0,b=degree.get(p.b)??0;
      const score=p.score+.22*Number(a===0)+.22*Number(b===0)-.075*(a+b)-.025*(dimensions.get(p.dimension)??0);
      if (score>bestScore) {best=p;bestScore=score;}
    }
    if (!best) break;
    add(best);
  }
  return {selected, eligible:pairs.length, possible:claims.length*(claims.length-1)/2,
    covered:new Set(selected.flatMap(p=>[p.a,p.b])).size};
}
