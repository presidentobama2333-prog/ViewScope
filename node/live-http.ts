import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { ZhihuClient } from '../packages/zhihu/client';
import { createStandaloneHot } from '../cloudbase/live-cache';

const { hot } = JSON.parse(readFileSync(process.env.VIEWSCOPE_ARCHIVE || 'data/public-snapshot.json', 'utf8'));
const allowed = process.env.SHOWCASE_ORIGIN;
const provider = new ZhihuClient(process.env.ZHIHU_ACCESS_SECRET ?? '');
const readHot = createStandaloneHot(provider, hot);

createServer(async (request, response) => {
  if (request.url?.split('?')[0] !== '/api/hot') return response.writeHead(404).end();
  if (request.method !== 'GET') return response.writeHead(405).end();
  if (request.headers.origin && request.headers.origin !== allowed) return response.writeHead(403).end();
  if (request.headers.origin) response.setHeader('Access-Control-Allow-Origin', request.headers.origin);
  response.setHeader('Vary', 'Origin');
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'public,max-age=60');
  try { response.end(JSON.stringify(await readHot())); }
  catch { response.writeHead(503).end(JSON.stringify({error:'READ_FAILED'})); }
}).listen(Number(process.env.PORT || 9001), process.env.HOST || '127.0.0.1');
