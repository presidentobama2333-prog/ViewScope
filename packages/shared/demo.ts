import { type Topic,type Source,type Claim,type Edge } from './model';
import { makeReport } from '../research/engine';
const titles=[['人工智能进入课堂后，学习应该如何改变？','科技','从解题效率、独立思考到教育公平，重新理解学习的意义。'],['年轻人应该选择大城市，还是回到家乡？','社会','机会、生活成本与归属感，如何找到自己的权衡点。'],['读研究生，最重要的是论文还是研究能力？','教育','短期产出与长期积累之间，研究训练该如何取舍。'],['每周工作四天，真的能提高工作效率吗？','职场','从注意力、组织协作与行业差异出发，讨论工时边界。'],['消费越来越理性，是观念变化还是环境变化？','经济','区分个人选择、经济预期与消费结构。'],['我们为什么越来越需要户外运动？','生活','健康、社交与城市生活节奏之间的联系。'],['一部好电影，应该让人舒服还是让人思考？','文化','审美体验、表达责任与观众期待之间的分歧。'],['开源大模型会改变技术创新的路径吗？','科技','开放协作、算力门槛与商业可持续性。'],['大学应该先学通识，还是尽早专业化？','教育','知识广度和研究深度不必总是二选一。'],['远程办公适合所有人吗？','职场','灵活性与协作成本，需要放在具体条件中讨论。'],['城市更新应该如何保留老街的记忆？','社会','基础设施改善与文化保留之间的选择。'],['减少刷手机，能让我们更快乐吗？','生活','设备使用时长只是起点，内容和情境同样重要。'],['电子书会替代纸质阅读吗？','文化','不同介质的便利、记忆与阅读体验。'],['低利率环境下，普通人如何理解风险？','经济','风险认知、流动性和长期规划。'],['机器人走进家庭，还缺少哪些条件？','科技','从实验室能力到日常可靠性的距离。']];
export const demoTopics:Topic[]=titles.map(([title,category,summary],i)=>({id:`demo-${i+1}`,title,category,summary,rank:i+1,url:`https://www.zhihu.com/search?type=content&q=${encodeURIComponent(title)}`,source:'demo'}));
export function demoReport(id='demo-1'){
 const topic=demoTopics.find(t=>t.id===id)||demoTopics[0];const ai=id==='demo-1';
 const texts=ai?[
 '在本演示设定的一次课堂试验中，使用AI反馈的小组用20分钟完成了练习。',
 '在本演示设定的同一次课堂试验中，使用AI反馈的小组用40分钟完成了练习。',
 '在本演示设定的课堂中，所有学生都先独立作答，再查看AI提示。',
 '在本演示设定的学校中，部分学生没有可用的智能终端。',
 '如果AI能缩短反馈周期，应优先用于基础练习的纠错。',
 '即使反馈更快，也应优先保障学生独立思考。',
 '只在独立作答后提供分层提示，可以保留推理练习。',
 '工具使用的公平性与学习效率同样值得重视。',
 '如果直接把生成答案作为作业结果，学生可能减少自主推理。',
 '学校引入AI前应先提供基本设备支持，降低使用门槛。',
 '在本演示设定的较早讨论中，教师已经强调技术工具只能辅助教学。',
 '早期关于教师角色的讨论，可以为今天的AI教学边界提供类比。'
 ]:['在本演示设定的调查中，参与者面对不同的资源条件。','在本演示设定的另一份记录中，相同条件下的结果存在争议。','明确个人目标后，才有可能在不同方案之间作出权衡。','评价一种选择还应考虑长期公平与资源差异。'];
 const facts=ai?[0,1,2,3,10]:[0,1];
 const sources:Source[]=texts.map((excerpt,i)=>({id:`s${i+1}`,url:`https://www.zhihu.com/search?type=content&q=${encodeURIComponent(ai?'AI 教育 '+['效率','效率 试验','独立作答','教育公平','学习反馈','独立思考','分层提示','技术公平','答案依赖','设备差异','教师角色','教育技术历史'][i]:topic.title)}`,title:`合成演示材料 ${i+1} · ${i>=10?'历史类比':'当下视角'}`,excerpt,author:'演示角色（非知乎作者）',votes:null,comments:null,dateSemantics:i===10?'edited_or_published':'unknown',rawTime:i===10?'2023-07-01T00:00:00Z':undefined,observedAt:'2026-11-30T08:00:00Z',origin:'synthetic_fixture',kind:i>=10?'historical':'current',isDemo:true}));
 const claims:Claim[]=sources.map((s,i)=>({id:`c${i+1}`,text:s.excerpt,kind:facts.includes(i)?'fact':i===5||i===7?'value':i===8?'prediction':'policy',stance:facts.includes(i)?'事实主张':i===5?'独立思考':i===7||i===9?'公平视角':'教学条件',subject:ai?'AI辅助课堂学习':'选择与条件',scope:i<2?'合成同一课堂试验':'合成演示材料中的适用范围',conditions:i<2?'同一时间、同一小组、同一练习':'详见摘要条件，不推及所有情境',evidence:[{sourceId:s.id,excerpt:s.excerpt}],confidence:.8}));
 const edges:Edge[]=ai?[
 {from:'c1',to:'c2',relation:'contradicts',why:'合成材料声称同一次试验的同一完成耗时分别为20分钟和40分钟，两项具体数值不能同时成立。尚未独立核验。',sourceIds:['s1','s2'],confidence:.95,compatibility:{sameSubject:true,sameScope:true,sameConditions:true,explanation:'同一课堂试验、同一小组、同一任务，完成耗时数值直接冲突；只是合成逻辑测试。'}},
 ...[['c5','c1','s5','s1'],['c6','c3','s6','s3'],['c7','c3','s7','s3'],['c8','c4','s8','s4'],['c10','c4','s10','s4'],['c12','c11','s12','s11']].map(([from,to,a,b])=>({from,to,relation:'relies_on' as const,why:'该观点以演示材料中的事实主张作为论证前提，不表示该前提已经被证实。',sourceIds:[a,b],confidence:.85})),
 {from:'c3',to:'c1',relation:'qualifies',why:'先独立作答再使用提示，是解释效率结果时需要保留的课堂条件。',sourceIds:['s3','s1'],confidence:.8},
 {from:'c9',to:'c7',relation:'qualifies',why:'直接提交答案与作答后看提示的适用条件不同，不能简单认定观点矛盾。',sourceIds:['s9','s7'],confidence:.85},
 {from:'c12',to:'c7',relation:'extends',why:'历史教师角色的类比延伸到当下教学条件，时间字段不可靠，因此不是已证实的年代演化或因果。',sourceIds:['s12','s7'],confidence:.75}
 ]:[];
 const report=makeReport(`report-${topic.id}`,topic.id,topic.title,sources,claims,edges,[topic.title,`${topic.title} 早期讨论`],true);
 report.coreDispute=ai?'AI带来的效率收益是否可靠，以及在什么教学条件下，效率、独立思考与资源公平能够兼顾？':'不同选择背后的事实条件和价值权衡是什么？';
 report.disagreements=ai?[
 {kind:'fact_conflict',label:'先核对效率结论的事实前提',text:'合成材料对同一次试验的完成耗时给出了20分钟和40分钟两个冲突值。不能先把效率收益当作已证实事实。',nodeIds:['c1','c2'],sourceIds:['s1','s2']},
 {kind:'shared_basis',label:'共享事实基础，仍有不同取舍',text:'先独立作答这一共同前提，既被用于支持分层提示，也被用于强调独立思考。共享依据不要求价值判断完全一致。',nodeIds:['c3','c6','c7'],sourceIds:['s3','s6','s7']},
 {kind:'value',label:'效率之外还有公平标准',text:'设备条件差异支持资源公平视角。公平与效率的关注点不同，不因此强制生成冲突边。',nodeIds:['c4','c8','c10'],sourceIds:['s4','s8','s10']},
 {kind:'conditions',label:'不同使用条件，不等于相互反驳',text:'直接提交生成答案，与独立作答后查看提示，是不同教学环节；依赖风险与提示收益可以同时成立。',nodeIds:['c7','c9'],sourceIds:['s7','s9']}
 ]:[];
 return report;
}
export function demoTrends(ids:string[],hours:number,end=Date.parse('2026-11-11T08:00:00Z')){return Array.from({length:Math.min(hours*2+1,337)},(_,i)=>({capturedAt:new Date(end-(hours*2-i)*1800000).toISOString(),status:'demo',ranks:Object.fromEntries(ids.map((id,j)=>[id,i%17===0?null:Math.max(1,Math.min(30,Math.round(8+j*4+Math.sin(i*.2+j)*5-i*.015)))]))}));}
