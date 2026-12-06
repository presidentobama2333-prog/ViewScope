import {nodeType,type Claim,type Edge} from '../shared/model';
export type Position={x:number;y:number};
export function selectNetwork(claims:Claim[],edges:Edge[],limit=18){
 const score=(c:Claim)=>edges.filter(e=>e.from===c.id||e.to===c.id).reduce((s,e)=>s+e.confidence*(e.relation==='relies_on'?2:1),0)+c.evidence.length*.3+c.confidence;
 const selected=[...claims].sort((a,b)=>score(b)-score(a)||a.id.localeCompare(b.id)).slice(0,Math.min(18,Math.max(1,limit)));
 const ids=new Set(selected.map(c=>c.id));return {claims:selected,edges:edges.filter(e=>ids.has(e.from)&&ids.has(e.to)&&!['independent','reframes'].includes(e.relation)&&e.confidence>=.6)};
}
function hash(s:string){let h=2166136261;for(const c of s){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}return h>>>0;}
// Deterministic signed force layout. Distances encode inferred argument relations, never truth or influence.
export function semanticLayout(claims:Claim[],edges:Edge[],variation=0):Record<string,Position>{
 const sorted=[...claims].sort((a,b)=>a.id.localeCompare(b.id));const ids=new Set(sorted.map(c=>c.id));const valid=edges.filter(e=>ids.has(e.from)&&ids.has(e.to)&&e.confidence>=.6&&!['independent','reframes'].includes(e.relation));
 const parents=new Map(sorted.map(c=>[c.id,c.id]));const root=(id:string):string=>parents.get(id)===id?id:root(parents.get(id)!);
 for(const e of valid.filter(e=>e.relation!=='contradicts')){const a=root(e.from),b=root(e.to);if(a!==b)parents.set(a,b);}
 const groups=[...new Set(sorted.map(c=>root(c.id)))].sort();const nodes=sorted.map((c,i)=>{const group=groups.indexOf(root(c.id));const a=2*Math.PI*group/Math.max(1,groups.length),local=hash(c.id)%628/100;return {id:c.id,x:Math.cos(a)*Math.sqrt(groups.length)*145+Math.cos(local)*150+(hash(c.id+'x'+variation)%13),y:Math.sin(a)*Math.sqrt(groups.length)*145+Math.sin(local)*150+(hash(c.id+'y'+variation)%13),dx:0,dy:0};});
 const by=new Map(nodes.map(n=>[n.id,n]));
 for(let iteration=0;iteration<240;iteration++){
  nodes.forEach(n=>{n.dx=-n.x*.001;n.dy=-n.y*.001;});
  for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){const a=nodes[i],b=nodes[j];let x=b.x-a.x,y=b.y-a.y,d=Math.max(1,Math.hypot(x,y));if(d===1&&x===0&&y===0)x=1;
   const repel=Math.min(30,22000/(d*d)+Math.max(0,265-d)*.18);const fx=x/d*repel,fy=y/d*repel;a.dx-=fx;a.dy-=fy;b.dx+=fx;b.dy+=fy;
  }
  for(const e of valid){const a=by.get(e.from)!,b=by.get(e.to)!;const x=b.x-a.x,y=b.y-a.y,d=Math.max(1,Math.hypot(x,y));let force=0;
   if(e.relation==='contradicts')force=-Math.max(0,620-d)*.07*e.confidence;
   else{const weights:Record<string,number>={relies_on:.055,supports:.045,qualifies:.03,extends:.025};force=(d-295)*(weights[e.relation]||.025)*e.confidence;}
   const fx=x/d*force,fy=y/d*force;a.dx+=fx;a.dy+=fy;b.dx-=fx;b.dy-=fy;
  }
  const step=.7*(1-iteration/300);nodes.forEach(n=>{n.x+=Math.max(-35,Math.min(35,n.dx))*step;n.y+=Math.max(-35,Math.min(35,n.dy))*step;});
 }
 const minX=Math.min(0,...nodes.map(n=>n.x)),minY=Math.min(0,...nodes.map(n=>n.y));return Object.fromEntries(nodes.map(n=>[n.id,{x:Math.round(n.x-minX+50),y:Math.round(n.y-minY+50)}]));
}
