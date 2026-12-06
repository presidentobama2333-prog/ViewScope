import type { SampleStore } from './sampling';
import { sampleHot, type Sample } from './sampling';
import type { ZhihuClient } from '../packages/zhihu/client';

const HOUR = 3_600_000;
export function createStandaloneHot(provider: Pick<ZhihuClient, 'quotas' | 'hot'>, archive: { items: unknown[]; capturedAt: string }, clock: () => Date = () => new Date()) {
  let current: Sample | undefined;
  let attempted = -1;
  let inFlight: Promise<unknown> | undefined;
  const store: SampleStore = {
    async claim() { return true; },
    async save(_id, sample) { if (sample.status === 'ok') current = sample; },
  };

  return async function readHot() {
    const now = clock();
    const hour = Math.floor(now.getTime() / HOUR);
    if (!inFlight && hour > attempted) {
      attempted = hour;
      inFlight = sampleHot(store, provider, now, clock).finally(() => { inFlight = undefined; });
    }
    await inFlight;
    if (!current) return { ...archive, mode: 'live', dataset: 'archive', notice: '知乎真实归档快照，当前未取得新榜单。' };
    return {
      mode: 'live', dataset: current.window === new Date(hour * HOUR).toISOString() ? 'sample' : 'stale',
      items: current.items, capturedAt: current.sampledAt,
      notice: current.window === new Date(hour * HOUR).toISOString() ? '最近一次知乎官方采样。' : '本轮未取得新榜，显示上一次成功观测。',
    };
  };
}
