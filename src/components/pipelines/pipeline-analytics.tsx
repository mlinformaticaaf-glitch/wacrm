'use client';

import { useMemo } from 'react';
import type { Deal, PipelineStage } from '@/types';
import {
  DollarSign,
  TrendingUp,
  Target,
  BarChart3,
  Trophy,
  XCircle,
  Info,
} from 'lucide-react';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { formatCurrency } from '@/lib/currency';
import { isBrlDeal, sumBrlDeals } from '@/lib/deal-totals';
import { useTranslations } from 'next-intl';

interface PipelineAnalyticsProps {
  stages: PipelineStage[];
  deals: Deal[];
}

/**
 * Weighted pipeline value: value × per-stage probability.
 * First stage ≈ 10%, stages interpolate up to 90% before the final stage,
 * final stage (Won) = 100%. Lost deals excluded.
 */
function computeStageProbability(
  stage: PipelineStage,
  sortedStages: PipelineStage[]
): number {
  const n = sortedStages.length;
  if (n <= 1) return 1;
  const index = sortedStages.findIndex((s) => s.id === stage.id);
  if (index < 0) return 0;
  if (index === n - 1) return 1;
  const slots = n - 1;
  if (slots <= 1) return 0.1;
  const t = index / (slots - 1);
  return 0.1 + t * (0.9 - 0.1);
}

export function PipelineAnalytics({ stages, deals }: PipelineAnalyticsProps) {
  const t = useTranslations('Pipelines.analytics');
  const tCurrency = useTranslations('CurrencyTotals');
  const sortedStages = useMemo(
    () => [...stages].sort((a, b) => a.position - b.position),
    [stages]
  );

  const stats = useMemo(() => {
    const active = deals.filter((d) => d.status !== 'lost');
    const openDeals = active.filter((d) => d.status !== 'won');

    const totalCount = active.length;
    const brlDeals = active.filter(isBrlDeal);
    const totalValue = sumBrlDeals(brlDeals);
    const avgValue = brlDeals.length > 0 ? totalValue / brlDeals.length : 0;

    const stageById = new Map(sortedStages.map((s) => [s.id, s]));
    const weightedValue = openDeals.filter(isBrlDeal).reduce((sum, d) => {
      const stage = stageById.get(d.stage_id);
      if (!stage) return sum;
      const prob = computeStageProbability(stage, sortedStages);
      return sum + Number(d.value || 0) * prob;
    }, 0);

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const thisMonth = (d: Deal) => {
      const ts = d.updated_at ?? d.created_at;
      return ts ? new Date(ts) >= monthStart : false;
    };
    const wonThisMonth = deals.filter(
      (d) => d.status === 'won' && thisMonth(d)
    ).length;
    const lostThisMonth = deals.filter(
      (d) => d.status === 'lost' && thisMonth(d)
    ).length;

    return {
      totalCount,
      totalValue,
      avgValue,
      weightedValue,
      wonThisMonth,
      lostThisMonth,
    };
  }, [deals, sortedStages]);

  return (
    <TooltipProvider>
      <div className="border-border bg-card/60 grid grid-cols-2 gap-3 rounded-xl border p-4 sm:grid-cols-3 xl:grid-cols-6">
        <Metric
          icon={<BarChart3 className="text-muted-foreground h-4 w-4" />}
          label={t('totalDeals')}
          value={String(stats.totalCount)}
          tooltip={t('totalDealsTooltip')}
          t={t}
        />
        <Metric
          icon={<DollarSign className="text-primary h-4 w-4" />}
          label={t('pipelineValue')}
          value={formatCurrency(stats.totalValue, 'BRL')}
          tooltip={t('pipelineValueTooltip')}
          t={t}
        />
        <Metric
          icon={<Target className="h-4 w-4 text-blue-400" />}
          label={t('avgDealSize')}
          value={formatCurrency(stats.avgValue, 'BRL')}
          tooltip={t('avgDealSizeTooltip')}
          t={t}
        />
        <Metric
          icon={<TrendingUp className="text-primary h-4 w-4" />}
          label={t('weightedValue')}
          value={formatCurrency(stats.weightedValue, 'BRL')}
          tooltip={t('weightedValueTooltip')}
          t={t}
        />
        <Metric
          icon={<Trophy className="text-primary h-4 w-4" />}
          label={t('wonThisMonth')}
          value={String(stats.wonThisMonth)}
          tooltip={t('wonThisMonthTooltip')}
          t={t}
        />
        <Metric
          icon={<XCircle className="h-4 w-4 text-red-400" />}
          label={t('lostThisMonth')}
          value={String(stats.lostThisMonth)}
          tooltip={t('lostThisMonthTooltip')}
          t={t}
        />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{tCurrency('brlOnly')}</p>
    </TooltipProvider>
  );
}

function Metric({
  icon,
  label,
  value,
  tooltip,
  t,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  tooltip: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  t: any;
}) {
  return (
    <div className="bg-muted/50 rounded-lg p-3">
      <div className="text-muted-foreground flex items-center gap-1.5 text-[10px] font-medium tracking-wider uppercase">
        {icon}
        <span>{label}</span>
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-label={t('howCalculated', { label })}
                className="text-muted-foreground hover:text-foreground ml-auto focus:outline-none"
              />
            }
          >
            <Info className="h-3 w-3" />
          </TooltipTrigger>
          <TooltipContent side="top" className="max-w-xs text-left">
            {tooltip}
          </TooltipContent>
        </Tooltip>
      </div>
      <p className="text-foreground mt-1 text-base font-semibold">{value}</p>
    </div>
  );
}
