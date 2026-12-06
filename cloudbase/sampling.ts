import { ZhihuClient, ApiError } from '../packages/zhihu/client';
import { canonical, category, topicId, type Topic } from '../packages/shared/model';

const HOUR = 3_600_000;
const FREE_HOT_LIMIT = 100;
const COLLECTOR_ACCOUNT_CEILING = 74; // reserve headroom for the hourly legacy cutover
export type Sample = {
  window: string;
  status: 'pending' | 'ok' | 'empty' | 'error' | 'quota_blocked';
  sampledAt?: string;
  items?: Topic[];
  errorCode?: string;
};
export interface SampleStore {
  claim(id: string, sample: Sample): Promise<boolean>;
  save(id: string, sample: Sample): Promise<void>;
}
type HotProvider = Pick<ZhihuClient, 'hot' | 'quotas'>;

export async function sampleHot(store: SampleStore, provider: HotProvider, when: Date, now: () => Date = () => new Date()) {
  const window = new Date(Math.floor(when.getTime() / HOUR) * HOUR).toISOString();
  const id = 'zhihu-hot-' + window.slice(0, 13).replace(/\D/g, '');
  if (!await store.claim(id, { window, status: 'pending' })) return { status: 'deduplicated', window };
  let sample: Sample;
  try {
    const quota = (await provider.quotas()).find(group => group.APIID === 'hot_list');
    if (!quota || quota.RemainingQuota <= 1 || quota.TotalUsed >= Math.min(FREE_HOT_LIMIT, COLLECTOR_ACCOUNT_CEILING, quota.TotalQuota)) {
      sample = { window, status: 'quota_blocked', errorCode: 'HOT_QUOTA_BLOCKED' };
    } else {
      const hot = await provider.hot();
      const items = hot.Items.flatMap((row, index) => {
        try {
          const url = canonical(row.Url);
          return [{ id: topicId(url), url, title: row.Title, summary: row.Summary.slice(0, 450), category: category(row.Title), rank: index + 1, source: 'live' as const }];
        } catch { return []; }
      });
      if (!items.length) sample = { window, status: 'empty', errorCode: 'EMPTY_UPSTREAM' };
      else sample = { window, status: 'ok', sampledAt: now().toISOString(), items };
    }
  } catch (error) {
    sample = { window, status: 'error', errorCode: error instanceof ApiError && /^[A-Z0-9_]+$/.test(error.code) ? error.code : 'UPSTREAM_FAILURE' };
  }
  await store.save(id, sample);
  return { status: sample.status, window, sampledAt: sample.sampledAt, count: sample.items?.length ?? 0 };
}
