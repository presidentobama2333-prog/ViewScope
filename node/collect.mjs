import { collect } from '../dist/server/index.js';
import { bindings } from './runtime.mjs';

const minute = new Date().getUTCMinutes();
const due = process.argv.includes('--manual') || minute === 0 || (process.env.SAMPLING_MINUTES === '30' && minute === 30);
if (!due || process.env.SAMPLING_ENABLED !== 'true') {
  console.log(JSON.stringify({ status: 'disabled' }));
} else {
  const env = bindings();
  try {
    if (!env.ZHIHU_ACCESS_SECRET) throw Object.assign(new Error(), { code: 'MISSING_ACCESS_SECRET' });
    console.log(JSON.stringify(await collect(env, Date.now(), 'native_cron')));
  } catch (error) {
    const code = /^[A-Z0-9_]{1,80}$/.test(error?.code) ? error.code : 'COLLECT_FAILED';
    console.error(JSON.stringify({ status: 'error', code }));
    process.exitCode = 1;
  } finally {
    env.DB.close();
  }
}
