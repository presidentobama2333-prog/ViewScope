import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { openDatabase } from './sqlite.mjs';

const names = ['SAMPLING_MINUTES','RESEARCH_BACKGROUND','ZHIHU_ACCESS_SECRET', 'ADMIN_TOKEN', 'ZHIDA_DAILY_LIMIT', 'DAILY_ANALYSIS_LIMIT',
  'GUEST_DAILY_LIMIT', 'DAILY_API_LIMIT', 'ZHIHU_OAUTH_APP_ID', 'ZHIHU_OAUTH_APP_KEY',
  'ZHIHU_OAUTH_REDIRECT_URI', 'OAUTH_STATE_VERIFIED', 'SESSION_ENCRYPTION_KEY'];

export function bindings() {
  const dbPath = resolve(process.env.VIEWSCOPE_DB_PATH || 'var/viewscope.sqlite');
  mkdirSync(dirname(dbPath), { recursive: true, mode: 0o700 });
  return { ...Object.fromEntries(names.map(name => [name, process.env[name]])), DB: openDatabase(dbPath), NODE_INDEPENDENT: 'true' };
}
