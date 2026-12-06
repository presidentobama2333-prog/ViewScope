import { readFile } from 'node:fs/promises';
import { bindings } from './runtime.mjs';

const path = process.argv[2];
if (!path) throw new Error('Provide a verified ViewScope public snapshot JSON file');
const archive = JSON.parse(await readFile(path, 'utf8'));
const env = bindings();

function validateDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value) || !Number.isFinite(Date.parse(value))) throw new Error('Invalid snapshot date');
  return new Date(value).toISOString();
}

try {
  const observedAt = validateDate(archive.exportedAt);
  const topics = new Map();
  for (const topic of Object.values(archive.topics)) {
    const url = new URL(topic.url);
    if (url.protocol !== 'https:' || !['www.zhihu.com', 'zhuanlan.zhihu.com'].includes(url.hostname) ||
      url.username || url.password || url.port || topic.source !== 'live') throw new Error('Invalid snapshot topic');
    topics.set(topic.id, topic);
  }
  const statements = [...topics.values()].map(t => env.DB.prepare('INSERT OR IGNORE INTO topics VALUES(?,?,?,?,?,?,?,?,?)')
    .bind(t.id, t.url, t.title, t.summary ?? '', t.url.includes('/question/') ? 'question' : 'article', t.category, observedAt, t.firstSeen || observedAt, t.lastSeen || observedAt));
  const points = new Map();
  for (const p of archive.trends) {
    if (p.status !== 'ok') continue;
    points.set(validateDate(p.capturedAt), { sampled: p.sampledAt ? validateDate(p.sampledAt) : null, ranks: p.ranks });
  }
  if (archive.hot?.items?.length && archive.hot.samplingWindow) {
    const window = validateDate(archive.hot.samplingWindow);
    const current = points.get(window);
    if (!current) points.set(window, { sampled: validateDate(archive.hot.capturedAt),
      ranks: Object.fromEntries(archive.hot.items.map(t => [t.id, t.rank])) });
  }
  for (const [window, { sampled, ranks }] of points) {
    const sampleId = 'hot-' + window;
    statements.push(env.DB.prepare("INSERT OR IGNORE INTO hot_snapshots(id,captured_at,status,source,sampled_at,trigger_kind) VALUES(?,?,'ok','zhihu',?,'archive_import')").bind(sampleId, window, sampled));
    for (const [topic, rank] of Object.entries(ranks)) {
      if (!Number.isInteger(rank) || rank < 1 || rank > 30 || !topics.has(topic)) continue;
      statements.push(env.DB.prepare("INSERT OR IGNORE INTO hot_snapshot_items (snapshot_id,topic_id,rank,captured_at,observed_title) SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM hot_snapshots WHERE id=? AND trigger_kind='archive_import')").bind(sampleId, topic, rank, window, topics.get(topic).title, sampleId));
    }
  }
  let reportCount = 0;
  for (const report of archive.reports ?? []) {
    if (report.isDemo !== false || !topics.has(report.topicId) || !/^[a-f0-9-]{36}$/.test(report.id)) throw new Error('Invalid snapshot report');
    const date = validateDate(report.createdAt);
    const record = { ...report, sources: report.sources.map(({ author, selectedComments, ...source }) => source) };
    statements.push(env.DB.prepare("INSERT OR IGNORE INTO analysis_runs(id,topic_id,idempotency_key,guest_hash,pipeline_version,model_config,status,stage,started_at,updated_at,finished_at,source_count) VALUES(?,?,?,?,?,?,'report_ready',6,?,?,?,?)")
      .bind(report.id, report.topicId, 'archive-import:' + report.id, 'archive-import', report.pipelineVersion, '{}', date, date, date, report.sources.length));
    statements.push(env.DB.prepare('INSERT OR IGNORE INTO analysis_reports(id,analysis_id,report_json,created_at,is_demo) VALUES(?,?,?,?,0)')
      .bind(report.id, report.id, JSON.stringify(record), date));
    reportCount++;
  }
  await env.DB.batch(statements);
  console.log(JSON.stringify({ topics: topics.size, exportedReports: reportCount, importedObservedWindows: points.size, coverage: 'exported topics only' }));
} finally {
  env.DB.close();
}
