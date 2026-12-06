import { createServer } from 'node:http';
import cloudbase from '@cloudbase/node-sdk';
import { latestSamples, recentSamples } from './document-store';
const db = cloudbase.init({ env: cloudbase.SYMBOL_CURRENT_ENV, timeout: 5000 }).database();
const allowedOrigin = process.env.SHOWCASE_ORIGIN;
const port = Number(process.env.PORT || 9000);

createServer(async (request, response) => {
  const origin = request.headers.origin;
  if (origin && origin !== allowedOrigin) return response.writeHead(403).end();
  if (origin) response.setHeader('Access-Control-Allow-Origin', origin);
  response.setHeader('Vary', 'Origin');
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'public, max-age=60');
  const url = new URL(request.url ?? '/', 'http://localhost');
  const path = url.pathname;
  if (!['/api/hot', '/api/trends', '/api/sampling/status'].includes(path)) return response.writeHead(404).end();
  if (request.method === 'OPTIONS') return response.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, OPTIONS' }).end();
  if (request.method !== 'GET') return response.writeHead(405).end();
  try {
    const collection = db.collection('viewscope_hot_v13');
    if (path === '/api/trends') {
      const ids = [...new Set((url.searchParams.get('topicIds') ?? '').split(',').filter(Boolean))];
      const to = url.searchParams.has('to') ? Date.parse(url.searchParams.get('to')!) : Date.now();
      const hours = Number(url.searchParams.get('hours') ?? 24);
      const from = url.searchParams.has('from') ? Date.parse(url.searchParams.get('from')!) : to - hours * 3600000;
      if (!ids.length || ids.length > 5 || ids.some(id => !/^www_zhihu_com_question_\d+$|^zhuanlan_zhihu_com_p_\d+$/.test(id)) ||
          !Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > 168 * 3600000)
        return response.writeHead(400).end();
      const samples = (await recentSamples(collection)).filter(sample => Date.parse(sample.window) >= from && Date.parse(sample.window) <= to);
      return response.end(JSON.stringify({ mode: 'live', points: samples.reverse().map(sample => ({
        capturedAt: sample.window, sampledAt: sample.sampledAt ?? null, status: sample.status,
        ranks: Object.fromEntries(ids.map(id => [id, sample.status === 'ok' ? sample.items?.find(t => t.id === id)?.rank ?? null : null])),
      })) }));
    }
    const { latest, current } = await latestSamples(collection);
    if (path === '/api/sampling/status') {
      return response.end(JSON.stringify({ latest: latest && { ...latest, items: undefined },
        latestSuccess: current && { window: current.window, sampledAt: current.sampledAt } }));
    }
    if (!current) return response.writeHead(503, { 'Cache-Control': 'no-store' }).end(JSON.stringify({ error: 'NO_SUCCESSFUL_SAMPLE' }));
    response.end(JSON.stringify({
      mode: 'live', dataset: 'sample', items: current.items, capturedAt: current.sampledAt,
      notice: '知乎官方热榜最近一次成功采样。',
    }));
  } catch {
    response.writeHead(503, { 'Cache-Control': 'no-store' }).end(JSON.stringify({ error: 'STORAGE_UNAVAILABLE' }));
  }
}).listen(port, '0.0.0.0');
