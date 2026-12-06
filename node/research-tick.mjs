import { tick } from '../dist/server/index.js';
import { bindings } from './runtime.mjs';
if (process.env.RESEARCH_BACKGROUND === 'true' && process.env.ZHIHU_ACCESS_SECRET) {
  const env = bindings();
  try {
    const result = await tick(env);
    if (result.advanced) console.log(JSON.stringify({advanced:true}));
  } catch {
    console.error('RESEARCH_STAGE_FAILED');
    process.exitCode = 1;
  } finally { env.DB.close(); }
}
