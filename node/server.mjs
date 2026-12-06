import { createServer } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import app from '../dist/server/index.js';
import { bindings } from './runtime.mjs';

const env = bindings();
const port = Number(process.env.PORT || 9000);
const origin = new URL(process.env.PUBLIC_ORIGIN || `http://localhost:${port}`);
if (origin.pathname !== '/' || origin.search || origin.username || origin.password || !['http:', 'https:'].includes(origin.protocol))
  throw new Error('Invalid PUBLIC_ORIGIN');

const server = createServer(async (request, response) => {
  try {
    if (!request.url?.startsWith('/') || request.url.startsWith('//')) return response.writeHead(400).end();
    const url = new URL(origin.origin + request.url);
    const headers = new Headers();
    for (const [name, value] of Object.entries(request.headers)) {
      if (!value || name === 'host' || name === 'cf-connecting-ip' || name.startsWith('x-forwarded-') ||
        name.startsWith('oai-') || name.startsWith('x-viewscope-')) continue;
      for (const item of Array.isArray(value) ? value : [value]) headers.append(name, item);
    }
    const init = { method: request.method, headers };
    if (!['GET', 'HEAD'].includes(request.method)) {
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > 16384) return response.writeHead(413).end();
        chunks.push(chunk);
      }
      init.body = Buffer.concat(chunks);
    }
    const result = await app.fetch(new Request(url, init), env);
    response.statusCode = result.status;
    for (const [name, value] of result.headers) if (name !== 'set-cookie') response.setHeader(name, value);
    const cookies = result.headers.getSetCookie();
    if (cookies.length) response.setHeader('Set-Cookie', cookies);
    if (request.method === 'HEAD' || !result.body) return response.end();
    await pipeline(Readable.fromWeb(result.body), response);
  } catch {
    if (response.headersSent) response.destroy();
    else response.writeHead(500).end();
  }
});
server.listen(port, process.env.HOST || '127.0.0.1');
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => server.close(() => env.DB.close()));
