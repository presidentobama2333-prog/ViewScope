-- Promote a reviewed production report. Match its exact report ID and original claim IDs.
UPDATE analysis_reports
SET report_json=json_set(report_json,
 '$.featured', json('true'),
 '$.editorialReview', json('{"note":"国务院令第 810 号及税务总局公告支持平台报送的对象与时间。两篇知乎来源对折价交易是否需要自行申报有不同说法，图中保留出处与条件。2025 年文件与 2026 年问答是政策背景；当前样本没有可支持观点演化的同期历史知乎材料。","sources":[{"title":"国家行政法规库 · 互联网平台企业涉税信息报送规定","url":"https://xzfg.moj.gov.cn/front/law/detail?LawID=1772","date":"2025-06-20"},{"title":"国家税务总局公告 2025 年第 15 号","url":"https://app.www.gov.cn/govdata/gov/202506/27/531768/article.html","date":"2025-06-27"},{"title":"新华社转述 12366 热点问答","url":"https://www.xinhuanet.com/20261204/fdff7d80ad9c40e58c8567ad20dfd002/c.html","date":"2026-12-04"}]}'),
 '$.sources[#]', json('{"id":"review-prc-order-810","url":"https://xzfg.moj.gov.cn/front/law/detail?LawID=1772","title":"国家行政法规库 · 互联网平台企业涉税信息报送规定","excerpt":"第二条和第四条明确涉税信息报送对象与季度口径。","votes":null,"comments":null,"dateSemantics":"created","rawTime":"2025-06-20T00:00:00+08:00","observedAt":"2026-12-05T10:38:00.000Z","origin":"独立来源复核","kind":"background"}'),
 '$.factChecks', json('[{"claimId":"b0_C1","state":"supported","reason":"已对照国务院令第 810 号第二、四条。仅说明平台的一般报送义务及相应范围，第四条另有特定例外。","evidence":[{"sourceId":"review-prc-order-810","excerpt":"报送平台内经营者和从业人员"}]},{"claimId":"b4_C1","state":"supported","reason":"已对照国务院令第 810 号第二、四条。仅说明平台的一般报送义务及相应范围，第四条另有特定例外。","evidence":[{"sourceId":"review-prc-order-810","excerpt":"报送平台内经营者和从业人员"}]}]'),
 '$.claims[0].kind', 'fact',
 '$.claims[4].kind', 'fact',
 '$.claims[0].conditions', '按国务院令第 810 号所规定的对象、范围及例外执行。',
 '$.claims[4].conditions', '一般规则，另有特定人员收入及已代办信息等例外。',
 '$.metrics.sourceCount', json_array_length(report_json,'$.sources')+1,
 '$.metrics.datedCount', json_extract(report_json,'$.metrics.datedCount')+1)
WHERE analysis_id='9aa07106-803a-4896-bf27-cc6ade88165d'
 AND is_demo=0
 AND json_extract(report_json,'$.claims[0].id')='b0_C1'
 AND json_extract(report_json,'$.claims[4].id')='b4_C1'
 AND coalesce(json_type(report_json,'$.editorialReview'),'')=''
 AND EXISTS(SELECT 1 FROM analysis_runs a WHERE a.id=analysis_reports.analysis_id AND a.status='report_ready');
UPDATE atomic_claims SET claim_kind='fact'
WHERE analysis_id='9aa07106-803a-4896-bf27-cc6ade88165d'
 AND id IN (analysis_id||':b0_C1',analysis_id||':b4_C1')
 AND EXISTS(SELECT 1 FROM analysis_reports r WHERE r.analysis_id=atomic_claims.analysis_id AND json_type(r.report_json,'$.editorialReview')='object');
