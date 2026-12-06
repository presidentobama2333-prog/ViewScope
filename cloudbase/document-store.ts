import type { Sample, SampleStore } from './sampling';

interface Collection {
  add(value: Sample & { _id: string }): Promise<unknown>;
  where(values: Record<string, string>): Query;
  orderBy(field: string, order: string): Query;
  doc(id: string): { update(sample: Sample): Promise<unknown> };
}
interface Query {
  limit(count: number): Query;
  skip(count: number): Query;
  orderBy(field: string, order: string): Query;
  get(): Promise<{ data: Sample[] }>;
}

export function sampleStore(collection: Collection): SampleStore {
  return {
    async claim(id, sample) {
      try {
        await collection.add({ _id: id, ...sample });
        return true;
      } catch (error) {
        // A failed write may have succeeded remotely. Refuse another quota call when ownership is ambiguous.
        const existing = await collection.where({ _id: id }).limit(1).get();
        if (existing.data.length) return false;
        throw error;
      }
    },
    async save(id, sample) { await collection.doc(id).update(sample); },
  };
}

export async function latestSamples(collection: Collection) {
  const [latest, current] = await Promise.all([
    collection.orderBy('window', 'desc').limit(1).get(),
    collection.where({ status: 'ok' }).orderBy('window', 'desc').limit(1).get(),
  ]);
  return { latest: latest.data[0] ?? null, current: current.data[0] ?? null };
}

export async function recentSamples(collection: Collection) {
  const first = await collection.orderBy('window', 'desc').limit(100).get();
  if (first.data.length < 100) return first.data;
  const next = await collection.orderBy('window', 'desc').skip(100).limit(72).get();
  return [...first.data, ...next.data];
}
