import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';

const { values: args } = parseArgs({ options: {
  sqlite: { type: 'string' }, input: { type: 'string' }, output: { type: 'string', default: 'showcase/archive.json' },
  review: { type: 'string' }, projection: { type: 'boolean', default: false }
}});
if (Boolean(args.sqlite) === Boolean(args.input)) {
  throw new Error('Supply exactly one source: --sqlite /path/to/viewscope.sqlite or --input public-projection.json[.gz]');
}

function cleanUrl(value, topic = false) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      (topic && !['www.zhihu.com', 'zhuanlan.zhihu.com'].includes(url.hostname))) {
    throw new Error('Unexpected URL in public data');
  }
  url.search = '';
  url.hash = '';
  return url.href;
}

function compactReport(report) {
  if (report.isDemo !== false) throw new Error('Unexpected demo report');
  const used = new Map();
  for (const row of [...report.claims, ...(report.factChecks ?? [])]) {
    for (const e of row.evidence ?? []) {
      if (!used.has(e.sourceId)) used.set(e.sourceId, new Set());
      used.get(e.sourceId).add(e.excerpt);
    }
  }
  return { ...report, sources: report.sources.map(({ author, selectedComments, ...source }) => {
    const excerpts = used.get(source.id);
    return { ...source, url: cleanUrl(source.url),
      excerpt: excerpts?.size ? [...excerpts].join('\n') : source.excerpt.slice(0, 180) };
  }) };
}

async function readDatabase(path, extraReportId) {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(path, { readOnly: true });
  db.exec('PRAGMA query_only=ON; BEGIN;');
  try {
    const reports = db.prepare(`SELECT r.report_json FROM analysis_reports r JOIN analysis_runs a ON a.id=r.analysis_id
      WHERE a.status='report_ready' AND r.is_demo=0
        AND (json_extract(r.report_json,'$.featured')=1 OR a.id=?)
      ORDER BY r.created_at DESC`).all(extraReportId ?? '');
    return {
      exportedAt: new Date().toISOString(),
      reports: reports.map(r => compactReport(JSON.parse(r.report_json))),
      topics: db.prepare(`SELECT id,canonical_url,title,substr(summary,1,260) AS summary,category,first_seen_at,last_seen_at
        FROM topics WHERE id IN (SELECT topic_id FROM hot_snapshot_items UNION
        SELECT topic_id FROM analysis_runs WHERE id IN (SELECT analysis_id FROM analysis_reports WHERE is_demo=0))`).all(),
      snapshots: db.prepare(`SELECT id,captured_at,sampled_at,status,trigger_kind FROM hot_snapshots
        WHERE source='zhihu' ORDER BY captured_at`).all(),
      ranks: db.prepare(`SELECT i.snapshot_id,i.topic_id,i.rank FROM hot_snapshot_items i
        JOIN hot_snapshots s ON s.id=i.snapshot_id WHERE s.source='zhihu' AND s.status='ok'
        ORDER BY s.captured_at,i.rank`).all()
    };
  } finally { db.close(); }
}

const review = args.review ? JSON.parse(await readFile(args.review, 'utf8')) : null;
const data = args.sqlite ? await readDatabase(args.sqlite, review?.reportId) : JSON.parse(args.input.endsWith('.gz')
  ? gunzipSync(await readFile(args.input)).toString('utf8') : await readFile(args.input, 'utf8'));

if (!Number.isFinite(Date.parse(data.exportedAt))) throw new Error('Snapshot has no valid export time');
if (args.projection) {
  if (args.input) throw new Error('--projection requires the original database');
  await mkdir(dirname(args.output), { recursive: true });
  await writeFile(args.output, JSON.stringify(data)+'\n');
} else {
  const reports = data.reports.filter(r => r.featured === true || r.id === review?.reportId).map(r => {
    if (r.id !== review?.reportId) return compactReport(r);
    if (review.report.id !== r.id || !review.report.featured || review.report.isDemo !== false)
      throw new Error('Review identity does not match a real report');
    return compactReport(review.report);
  });
  if (review && !reports.some(r => r.id === review.reportId)) throw new Error('Reviewed report absent from production snapshot');
  const topics = Object.fromEntries(data.topics.map(row => [row.id, {
    id: row.id, title: row.title, summary: row.summary.slice(0, 260), url: cleanUrl(row.canonical_url, true),
    category: row.category, source: 'live', rank: null, firstSeen: row.first_seen_at, lastSeen: row.last_seen_at
  }]));
  const counts = new Map();
  const samples = new Map(data.snapshots.map(s => [s.id, {
    capturedAt:s.captured_at, sampledAt:s.sampled_at, status:s.status, source:s.trigger_kind,
    complete:s.trigger_kind !== 'archive_import', ranks:{}
  }]));
  for (const {snapshot_id,topic_id,rank} of data.ranks) {
    const point = samples.get(snapshot_id);
    if (!point || !topics[topic_id] || point.status !== 'ok' || !Number.isInteger(rank) || rank < 1 || rank > 30 ||
        Object.hasOwn(point.ranks, topic_id) || Object.values(point.ranks).includes(rank)) throw new Error('Invalid rank observation');
    point.ranks[topic_id] = rank;
    counts.set(topic_id, 1 + (counts.get(topic_id) ?? 0));
  }
  const trends = [...samples.values()].sort((a,b)=>a.capturedAt.localeCompare(b.capturedAt));
  const latest = trends.findLast(p => p.status === 'ok' && Object.keys(p.ranks).length > 0);
  if (!latest || !reports.length) throw new Error('No verified data to package');
  const items = Object.entries(latest.ranks).sort((a,b)=>a[1]-b[1]).map(([id,rank])=>({...topics[id],rank}));
  for (const t of items) topics[t.id].rank = t.rank;
  const featured = reports.map(r=>({id:r.id,topic_id:r.topicId,title:r.title,summary:r.coreDispute}));
  const trendTopics = [...counts.keys()].sort((a,b)=>counts.get(b)-counts.get(a)||a.localeCompare(b)).map(id=>({
    id, observations:counts.get(id)
  }));
  const halfHourSince = trends.find(p=>p.source === 'native_cron' && new Date(p.capturedAt).getUTCMinutes() === 30)?.capturedAt ?? null;
  const dataArchive = { exportedAt:data.exportedAt, hot:{mode:'live',items,capturedAt:latest.sampledAt??latest.capturedAt,
    samplingWindow:latest.capturedAt}, topics, reports, featured, trends, trendTopics, halfHourSince };
  await mkdir(dirname(args.output), { recursive: true });
  await writeFile(args.output, JSON.stringify(dataArchive)+'\n');
  console.log(JSON.stringify({exportedAt:data.exportedAt,hot:items.length,topics:Object.keys(topics).length,
    featured:featured.length,windows:trends.length,rankRows:data.ranks.length,halfHourSince}));
}
