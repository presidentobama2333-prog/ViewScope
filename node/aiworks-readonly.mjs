import { createServer } from 'node:http';

const origin = new URL(process.env.SHOWCASE_ORIGIN ?? '');
if (!process.env.SHOWCASE_ORIGIN || origin.protocol !== 'https:' || origin.origin !== process.env.SHOWCASE_ORIGIN) {
  throw new Error('SHOWCASE_ORIGIN must be an exact HTTPS origin without a trailing slash');
}

const backend = 'http://127.0.0.1:9000';
const trendKeys = new Set(['topicIds', 'hours', 'from', 'to']);

createServer(async (request, response) => {
  response.setHeader('Vary', 'Origin');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  response.setHeader('Cache-Control', 'no-store');
  if (request.headers.origin !== origin.origin) return response.writeHead(403).end();
  response.setHeader('Access-Control-Allow-Origin', origin.origin);
  if (!request.url?.startsWith('/') || request.url.startsWith('//') || request.url.length > 1500) {
    return response.writeHead(400).end();
  }
  const url = new URL(backend + request.url);
  if (!['/api/hot', '/api/trends'].includes(url.pathname)) return response.writeHead(404).end();
  if (request.method === 'OPTIONS' && request.headers['access-control-request-method'] === 'GET') {
    response.setHeader('Access-Control-Allow-Methods', 'GET');
    return response.writeHead(204).end();
  }
  if (request.method !== 'GET') return response.writeHead(405).end();
  if (url.pathname === '/api/hot') url.search = '';
  if (url.pathname === '/api/trends') {
    if ([...url.searchParams.keys()].some(key => !trendKeys.has(key))) return response.writeHead(400).end();
    const ids = url.searchParams.get('topicIds')?.split(',') ?? [];
    if (!ids.length || ids.length > 5 || ids.some(id => !/^(?:www_zhihu_com_question_|zhuanlan_zhihu_com_p_)\d{1,24}$/.test(id))) {
      return response.writeHead(400).end();
    }
  }
  try {
    const upstream = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(3000) });
    if (upstream.status === 400) return response.writeHead(400).end();
    if (!upstream.ok) return response.writeHead(503).end();
    const data = await upstream.json();
    if (data.mode !== 'live') return response.writeHead(503).end();
    if (url.pathname === '/api/hot') {
      const capturedAt = Date.parse(data.capturedAt);
      if (!Number.isFinite(capturedAt) || !Array.isArray(data.items) || !data.items.length) {
        return response.writeHead(503).end();
      }
      data.dataset = data.imported || Date.now() - capturedAt > 90 * 60_000 ? 'stale' : 'sample';
    }
    response.setHeader('Cache-Control', 'public, max-age=60');
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.end(JSON.stringify(data));
  } catch {
    response.writeHead(503).end();
  }
}).listen(9001, '127.0.0.1');
