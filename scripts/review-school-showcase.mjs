import { readFile, writeFile } from 'node:fs/promises';

const [input,output] = process.argv.slice(2);
const reportId = '9d2fe85f-4fdd-4413-be09-e20a35ad8735';
const production = JSON.parse(await readFile(input,'utf8'));
const report = production.reports.find(r=>r.id===reportId);
if (!report || report.isDemo !== false || report.claims.length!==15 || report.edges.length!==7) {
  throw new Error('School patrol production report differs from the reviewed revision');
}
const links = [
 {id:'review_xian_2023',title:'西安市公安局：西咸公安校园周边护学实践',url:'https://police.xa.gov.cn/jwzq/xxxqfj/jwdt/63f85740f8fd1c4c214334c1.html',date:'2023-02-24',excerpt:'科学安排辖区警力，提前到岗'},
 {id:'review_gov_2024',title:'公安部：校园安防建设及2023年“护校安园”部署',url:'https://app.www.gov.cn/govdata/gov/202402/25/512341/article.html',date:'2024-02-25',excerpt:'联合中央政法委印发“护校安园”专项行动方案'},
 {id:'review_moe_2026',title:'教育部发布的两办《关于深入推进基础教育高质量发展的意见》',url:'https://www.moe.gov.cn/jyb_xxgk/moe_1777/moe_1778/202612/t20261202_1460472.html',date:'2026-12-02',excerpt:'加强校园及周边安全治理'},
 {id:'review_press_2026',title:'人民网：12月4日教育部新闻发布会报道',url:'https://edu.people.com.cn/n1/2026/1204/c367001-40845925.html',date:'2026-12-04',excerpt:''}
];
const kept = new Map(Object.entries({
 b0_c1:'两办《意见》提出加强校园及周边安全治理；12月4日发布会报道给出了公安机关护学岗等具体安防措施。',
 b0_c2:'12月4日发布会报道转述，教育部提出重点加强“四个100%”及上下学“三见”；报道未列出每校门固定配警方案。',
 b0_c4:'一位答主按每个校门固定配置民警和警车的假设推演，认为局部同一时段可能调配不足。',
 b4_C2:'一位答主担心，若长期大量抽调警力值守，其他警情处置可能受挤压。',
 b4_C3:'一位答主认为家长参与应自愿，并质疑缺少可执行规则；这是对制度的解释与评价。',
 b8_C2:'一位答主将护学岗理解为补充安保力量，并强调家庭参与应出于自愿。',
 b8_C3:'一位答主主张以交警、学校保安及教职工为主要值守力量，家长志愿者作为补充。',
 b8_C4:'韩城公安的知乎报道记载，2025年当地按“定人、定岗、定责”调整护学勤务。',
 b12_C1:'商南公安的知乎报道记载，2024年当地统筹民警、保安、教职工及家长志愿者轮班值守。',
 b12_C2:'掇刀公安的知乎报道记载，2025年当地为78所中小学及幼儿园设置护学岗，并采用高峰勤务。',
 b12_C3:'公安部2024年发布的回顾材料记载，2023年初部署了“护校安园”专项行动。'
}));
const claims=report.claims.filter(c=>kept.has(c.id)).map(c=>({...c,text:kept.get(c.id)}));
const byClaim = new Map(claims.map(c=>[c.id,c]));
for (const [id,source] of [['b0_c1',links[2]],['b12_C3',links[1]]]) {
  byClaim.get(id).evidence.push({sourceId:source.id,excerpt:source.excerpt});
}
const whys = new Map([
 ['b4_C2:b0_c4','两个回答讨论同一高峰调配问题。一条担心挤占日常出警，另一条按固定配置推演，前者支持关注警力开销的理由，不证明具体数量。'],
 ['b12_C1:b0_c2','商南早期轮班案例补充了一种当地执行方式。两份材料的时间及辖区不同；早期案例无法证明2026年发布会的要求已执行。'],
 ['b12_C1:b8_C3','商南把家长志愿者纳入当地轮班。报道未给出各群体的工时权重，无法推断谁是主力。'],
 ['b4_C2:b0_c2','可能挤占处警精力的前提是长期大量抽调人员。有关判断是条件性的，需要警力编制、任务量和出警数据进一步验证。']
]);
const edges=report.edges.filter(e=>whys.has(e.from+':'+e.to)).map(e=>({...e,why:whys.get(e.from+':'+e.to)}));
const keepHistory = new Set(['zhuanlan_zhihu_com_p_604124023','zhuanlan_zhihu_com_p_717964052']);
const referenced = new Set([...claims.flatMap(c=>c.evidence.map(e=>e.sourceId)),...keepHistory]);
const officialSources = links.filter(s=>s.excerpt).map(({date,...s})=>({...s,kind:'background',origin:'editorial review',
  rawTime:date+'T00:00:00.000Z',dateSemantics:'created',observedAt:production.exportedAt,votes:null,comments:null}));
const sources=[...report.sources.filter(s=>referenced.has(s.id)),...officialSources];
const sourceById = new Map(sources.map(s=>[s.id,s]));
const factChecks=[
 {claimId:'b12_C3',state:'supported',reason:'公安部回顾材料明确记载2023年部署。',evidence:[{sourceId:links[1].id,excerpt:links[1].excerpt}]},
 {claimId:'b0_c1',state:'limited',reason:'教育部公开《意见》的校园安全条款可查，发布会的具体措施以报道为依据。',evidence:[{sourceId:links[2].id,excerpt:links[2].excerpt}]},
 {claimId:'b12_C1',state:'unverified',reason:'保留当地实践为带出处的报告陈述；未独立证实2024年的人数、学校数量或全国推行情况。',evidence:[]}
];
for (const c of claims) for (const e of c.evidence) {
  if (!sourceById.get(e.sourceId)?.excerpt.includes(e.excerpt)) throw new Error('Evidence excerpt missing: '+c.id);
}
for (const e of edges) {
  if (![e.from,e.to].every(id=>byClaim.has(id)) || !e.sourceIds.every(id=>sourceById.has(id)))
    throw new Error('Dangling edge reference');
}
const review = {
 ...report, featured:true, title:'护学岗跨期研究｜从高峰勤务到警力配置',
 coreDispute:'各地如何将校园安全要求落实为定点、巡逻和轮班？现有公开材料可比较不同做法，缺少校级和地区警力数据。',
 claims,edges,sources,factChecks,
 disagreements:report.disagreements.map((x,i)=>({...x,text:i===0
  ?'发布会报道提及“三见”；2024年商南为多方轮班的地方实践，无法据此确定2026年各地每个校门的安排。'
  :'对于长期大量抽调警力的情形，有答主担心其他警情受影响。缺少跨地区的编制与调度数据。'})),
 limitations:[...report.limitations,'编辑复核后删除了无原始规范支撑的2015年政策表述、未获独立证实的跨区域泛化及隐私关联的个例。','历史日期为内容发布日期或知乎创建时间。地方案例和跨期类比不能证明全国覆盖、观点传播或因果。'],
 editorialReview:{note:'2023年西咸高峰护学与“护校安园”部署，2024年商南轮班，2025年韩城、掇刀的勤务实例，与2026年全国政策发布会和知乎讨论对照。地方做法来自特定样本；警力不足是部分答主的情景推演。',sources:links.map(({id,excerpt,...s})=>s)},
 metrics:{sourceCount:sources.length,datedCount:sources.filter(s=>s.dateSemantics==='created').length,
  claimCount:claims.length,citationCoverage:1,engagementKnown:sources.filter(s=>s.votes!==null).length}
};
delete review.candidateCoverage;
await writeFile(output,JSON.stringify({reportId,report:review},null,2)+'\n');
console.log(JSON.stringify({claims:claims.length,edges:edges.length,sources:sources.length,featured:true}));
