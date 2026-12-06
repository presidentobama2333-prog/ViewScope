-- Feature the reviewed rail case and preserve distinctions between ticket price categories.
UPDATE analysis_reports
SET report_json=json_set(report_json,
 '$.featured',json('true'),'$.editorialReview',json('{"note":"12306 规则原文区分公布票价和执行票价，并列明动车组商务座起码里程。G71 的两个时点和价格来自媒体查询及对工作人员的转述，多个转载不是独立确认。围绕餐食权利和服务分层的讨论涉及不同价值判断。","sources":[{"title":"中国铁路 12306 · 铁路客运价格规则，第七、二十二条","url":"https://kyfw.12306.cn/otn/gonggao/deliveryPrice.html","date":"网页原文，发布日期未标明"},{"title":"中国旅游新闻网转载中国铁路 12306 的规则解读","url":"https://www.ctnews.com.cn/chanye/content/2026-12/04/content_195218.html","date":"2026-12-04"},{"title":"中国青年报综合报道（新浪转载） · G71 票价对比与工作人员说明","url":"https://news.sina.com.cn/c/2026-12-04/doc-inkaxtcq9645734.shtml","date":"2026-12-04"}]}'),
 '$.coreDispute','短途商务座的起码里程可以核查。个别车次报道中的公布价、执行价和试点折扣需要分开比较；讨论还涉及短途旅客的购票权益与商务座服务定位。','$.sources[#]',json('{"id":"review-12306-passenger-rule","url":"https://kyfw.12306.cn/otn/gonggao/deliveryPrice.html","title":"中国铁路 12306 · 铁路客运价格规则，第七、二十二条","excerpt":"第七条定义公布票价与执行票价。第二十二条列明计价起码里程。","votes":null,"comments":null,"dateSemantics":"unknown","observedAt":"2026-12-05T10:41:00.000Z","origin":"独立来源复核","kind":"background"}'),
 '$.factChecks',json('[{"claimId":"b0_C1","state":"supported","reason":"12306 规则第二十二条支持 100 千米这一计价口径，适用范围以规则第三条为准。","evidence":[{"sourceId":"review-12306-passenger-rule","excerpt":"商务座100千米"}]},{"claimId":"b4_C1","state":"supported","reason":"12306 规则第二十二条支持 100 千米这一计价口径，适用范围以规则第三条为准。","evidence":[{"sourceId":"review-12306-passenger-rule","excerpt":"商务座100千米"}]},{"claimId":"b0_C2","state":"limited","reason":"媒体转述 G71 的某次查询，转载并非独立证据；价格受乘车日期与折扣口径影响。铁路规则原文可核对公布票价和执行票价的定义，不提供该次查询的 200 元票价。","evidence":[{"sourceId":"review-12306-passenger-rule","excerpt":"公布票价是无折扣的全价票票价"}]}]'),'$.claims[0].kind','fact','$.claims[4].kind','fact',
 '$.claims[4].conditions','以 12306 公布的规则适用范围及生效时间为准。',
 '$.edges[0].from','b4_C2','$.edges[0].to','b0_C2','$.edges[0].relation','qualifies',
 '$.edges[0].why','同一报道样本的旧价相近，新价却有公开票价、计费结果和试点折扣三种标签。第二条为第一条补充口径，不构成独立的相互验证。','$.edges[0].confidence',0.78,
 '$.metrics.sourceCount',json_array_length(report_json,'$.sources')+1)
WHERE analysis_id='087f58e4-c2f3-4ba9-8979-4bd13d9c8237'
 AND is_demo=0 AND json_extract(report_json,'$.claims[0].id')='b0_C1'
 AND json_extract(report_json,'$.claims[4].id')='b4_C1'
 AND json_extract(report_json,'$.edges[0].from')='b0_C2'
 AND json_extract(report_json,'$.edges[0].to')='b4_C2'
 AND coalesce(json_type(report_json,'$.editorialReview'),'')=''
 AND EXISTS(SELECT 1 FROM analysis_runs a WHERE a.id=analysis_reports.analysis_id AND a.status='report_ready');
UPDATE atomic_claims SET claim_kind='fact'
WHERE analysis_id='087f58e4-c2f3-4ba9-8979-4bd13d9c8237' AND id IN (analysis_id||':b0_C1',analysis_id||':b4_C1')
 AND EXISTS(SELECT 1 FROM analysis_reports r WHERE r.analysis_id=atomic_claims.analysis_id AND json_type(r.report_json,'$.editorialReview')='object');
UPDATE claim_edges
SET from_claim_id=analysis_id||':b4_C2',to_claim_id=analysis_id||':b0_C2',relation_type='qualifies',
 reasoning='同一报道样本的旧价相近，新价却有公开票价、计费结果和试点折扣三种标签。第二条为第一条补充口径，不构成独立的相互验证。',confidence=0.78,evidence_status='editorial_review'
WHERE analysis_id='087f58e4-c2f3-4ba9-8979-4bd13d9c8237' AND id=analysis_id||':e0'
 AND EXISTS(SELECT 1 FROM analysis_reports r WHERE r.analysis_id=claim_edges.analysis_id AND json_type(r.report_json,'$.editorialReview')='object');
