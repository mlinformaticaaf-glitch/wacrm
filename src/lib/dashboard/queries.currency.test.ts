import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadMetrics, loadPipelineDonut } from './queries';

describe('dashboard BRL aggregation', () => {
  it('keeps deal counts while excluding foreign or unknown currencies from totals', async () => {
    const deals = [
      { stage_id: 'stage', value: 50, currency: 'BRL' },
      { stage_id: 'stage', value: 200, currency: 'USD' },
      { stage_id: 'stage', value: 300, currency: null },
    ];
    const db = {
      from(table: string) {
        const data = table === 'deals' ? deals : table === 'pipeline_stages'
          ? [{ id: 'stage', name: 'Stage', color: '#fff' }]
          : [];
        const result = { data, count: 0, error: null };
        const query = {
          select: () => query, eq: () => query, gte: () => query,
          lt: () => query, order: () => query,
          then: (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve),
        };
        return query;
      },
    } as unknown as SupabaseClient;

    const metrics = await loadMetrics(db);
    const donut = await loadPipelineDonut(db);
    expect(metrics.openDealsCount).toBe(3);
    expect(metrics.openDealsValue).toBe(50);
    expect(donut.totalValue).toBe(50);
    expect(donut.stages[0].dealCount).toBe(3);
  });
});
