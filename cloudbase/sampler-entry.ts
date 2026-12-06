import cloudbase from '@cloudbase/node-sdk';
import { ZhihuClient } from '../packages/zhihu/client';
import { sampleHot } from './sampling';
import { sampleStore } from './document-store';

const triggerName = 'viewscopeHourly';
export async function main(event: { Type?: string; TriggerName?: string; Time?: string }) {
  if (process.env.SAMPLING_ENABLED !== 'true') return { status: 'disabled' };
  if (event.Type !== 'Timer' || event.TriggerName !== triggerName || process.env.TRIGGER_SRC !== 'timer') return { status: 'rejected' };
  const time = Date.parse(event.Time ?? '');
  const age = Date.now() - time;
  if (!Number.isFinite(time) || age < -60_000 || age >= 3_600_000) return { status: 'invalid_trigger_time' };
  if (!process.env.ZHIHU_ACCESS_SECRET) return { status: 'missing_credential' };
  const db = cloudbase.init({ env: cloudbase.SYMBOL_CURRENT_ENV, timeout: 5000 }).database();
  return sampleHot(sampleStore(db.collection('viewscope_hot_v13')), new ZhihuClient(process.env.ZHIHU_ACCESS_SECRET), new Date(time));
}
