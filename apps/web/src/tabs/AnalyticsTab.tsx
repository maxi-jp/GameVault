import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Calendar, BarChart3, Store, Gamepad2 } from 'lucide-react';
import { useAppData } from '../context/AppDataContext.js';

interface PeriodSpend {
  period: string;
  gamesCount: number;
  gamesSpent: number;
  totalCount: number;
  totalSpent: number;
}

interface RankedSpend {
  id: number | string;
  label: string;
  abbreviation?: string | null;
  count: number;
  totalSpent: number;
}

interface AnalyticsSummary {
  totalItems: number;
  totalSpent: number;
  avgItemPrice: number;
  categoryBreakdown: Array<{
    category: string;
    count: number;
    totalSpent: number;
    avgPrice: number;
  }>;
  byYear: Array<PeriodSpend & { year: string }>;
  byMonth: PeriodSpend[];
  topStores: RankedSpend[];
  topPlatforms: RankedSpend[];
}

export const AnalyticsTab: React.FC = () => {
  const { t } = useTranslation();
  const {
    includeFamily,
    hidePrices,
    formatPrice,
    renderPlatformBadge,
    gameEntries,
    lookups,
    lookupMaps,
  } = useAppData();

  const [chartMode, setChartMode] = useState<'yearly' | 'monthly'>('yearly');
  const [selectedYear, setSelectedYear] = useState<string>('all');

  const analytics = useMemo<AnalyticsSummary | null>(() => {
    if (!lookups) return null;

    const other = lookups.otherCategories ?? {};
    const filteredGames = includeFamily
      ? gameEntries
      : gameEntries.filter((g) => !g.isFamilyShared);

    type RawItem = {
      purchaseDate?: string | null;
      price?: number | string | null;
      storeId?: number | null;
      platformId?: number | null;
      isFamilyShared?: boolean;
    };

    const platformsOwned = (other.platforms ?? []) as RawItem[];
    const controllers = (other.controllers ?? []) as RawItem[];
    const accessories = (other.accessories ?? []) as RawItem[];
    const emulationConsoles = (other['emulation-consoles'] ?? []) as RawItem[];
    const rawNfc = (other['nfc-figures'] ?? []) as RawItem[];
    const filteredNfc = includeFamily ? rawNfc : rawNfc.filter((n) => !n.isFamilyShared);
    const steelbooks = (other.steelbooks ?? []) as RawItem[];
    const guides = (other.guides ?? []) as RawItem[];
    const artbooks = (other.artbooks ?? []) as RawItem[];

    const sumPrice = (items: Array<{ price?: number | string | null }>) =>
      Number(items.reduce((acc, item) => acc + (item.price ? Number(item.price) : 0), 0).toFixed(2));

    const makeBreakdown = (category: string, items: Array<{ price?: number | string | null }>) => {
      const totalSpent = sumPrice(items);
      return {
        category,
        count: items.length,
        totalSpent,
        avgPrice: items.length > 0 ? Number((totalSpent / items.length).toFixed(2)) : 0,
      };
    };

    const categoryBreakdown = [
      makeBreakdown('games', filteredGames),
      makeBreakdown('platforms', platformsOwned),
      makeBreakdown('controllers', controllers),
      makeBreakdown('accessories', accessories),
      makeBreakdown('emulation-consoles', emulationConsoles),
      makeBreakdown('nfc-figures', filteredNfc),
      makeBreakdown('steelbooks', steelbooks),
      makeBreakdown('guides', guides),
      makeBreakdown('artbooks', artbooks),
    ];

    const totalItems = categoryBreakdown.reduce((acc, c) => acc + c.count, 0);
    const totalSpent = Number(
      categoryBreakdown.reduce((acc, c) => acc + c.totalSpent, 0).toFixed(2)
    );
    const avgItemPrice = totalItems > 0 ? Number((totalSpent / totalItems).toFixed(2)) : 0;

    const byYearMap = new Map<string, PeriodSpend>();
    const byMonthMap = new Map<string, PeriodSpend>();
    const storeMap = new Map<number, { count: number; totalSpent: number }>();
    const platMap = new Map<number, { count: number; totalSpent: number }>();

    const recordPeriod = (
      map: Map<string, PeriodSpend>,
      key: string,
      p: number,
      isGame: boolean
    ) => {
      const entry = map.get(key) ?? {
        period: key,
        gamesCount: 0,
        gamesSpent: 0,
        totalCount: 0,
        totalSpent: 0,
      };
      entry.totalCount += 1;
      entry.totalSpent = Number((entry.totalSpent + p).toFixed(2));
      if (isGame) {
        entry.gamesCount += 1;
        entry.gamesSpent = Number((entry.gamesSpent + p).toFixed(2));
      }
      map.set(key, entry);
    };

    const recordItem = (item: RawItem, isGame: boolean) => {
      const p = item.price ? Number(item.price) : 0;
      const year =
        item.purchaseDate && item.purchaseDate.length >= 4
          ? item.purchaseDate.slice(0, 4)
          : 'Unknown';
      recordPeriod(byYearMap, year, p, isGame);

      if (item.purchaseDate && /^\d{4}-\d{2}/.test(item.purchaseDate)) {
        recordPeriod(byMonthMap, item.purchaseDate.slice(0, 7), p, isGame);
      }

      if (item.storeId) {
        const sid = Number(item.storeId);
        const cur = storeMap.get(sid) ?? { count: 0, totalSpent: 0 };
        cur.count += 1;
        cur.totalSpent = Number((cur.totalSpent + p).toFixed(2));
        storeMap.set(sid, cur);
      }

      if (item.platformId) {
        const pid = Number(item.platformId);
        const cur = platMap.get(pid) ?? { count: 0, totalSpent: 0 };
        cur.count += 1;
        cur.totalSpent = Number((cur.totalSpent + p).toFixed(2));
        platMap.set(pid, cur);
      }
    };

    for (const g of filteredGames) recordItem(g, true);
    for (const p of platformsOwned) recordItem(p, false);
    for (const c of controllers) recordItem(c, false);
    for (const a of accessories) recordItem(a, false);
    for (const e of emulationConsoles) recordItem(e, false);
    for (const n of filteredNfc) recordItem(n, false);
    for (const s of steelbooks) recordItem(s, false);
    for (const gu of guides) recordItem(gu, false);
    for (const ar of artbooks) recordItem(ar, false);

    const byYear = Array.from(byYearMap.values())
      .map((entry) => ({ ...entry, year: entry.period }))
      .sort((a, b) => a.year.localeCompare(b.year));

    const byMonth = Array.from(byMonthMap.values()).sort((a, b) =>
      a.period.localeCompare(b.period)
    );

    const topStores: RankedSpend[] = Array.from(storeMap.entries())
      .map(([id, stats]) => ({
        id,
        label: lookupMaps.stMap.get(id)?.name ?? `#${id}`,
        count: stats.count,
        totalSpent: stats.totalSpent,
      }))
      .sort((a, b) => b.totalSpent - a.totalSpent || b.count - a.count)
      .slice(0, 10);

    const topPlatforms: RankedSpend[] = Array.from(platMap.entries())
      .map(([id, stats]) => {
        const plat = lookupMaps.platMap.get(id);
        return {
          id,
          label: plat?.name ?? `#${id}`,
          abbreviation: plat?.abbreviation ?? null,
          count: stats.count,
          totalSpent: stats.totalSpent,
        };
      })
      .sort((a, b) => b.totalSpent - a.totalSpent || b.count - a.count)
      .slice(0, 10);

    return {
      totalItems,
      totalSpent,
      avgItemPrice,
      categoryBreakdown,
      byYear,
      byMonth,
      topStores,
      topPlatforms,
    };
  }, [includeFamily, gameEntries, lookups, lookupMaps]);

  const chartSeries = useMemo(() => {
    if (!analytics) return [];
    if (chartMode === 'yearly') {
      return analytics.byYear.filter((y) => y.year !== 'Unknown');
    }
    const filtered =
      selectedYear === 'all'
        ? analytics.byMonth.slice(-18)
        : analytics.byMonth.filter((m) => m.period.startsWith(`${selectedYear}-`));
    return filtered;
  }, [analytics, chartMode, selectedYear]);

  const chartMax = useMemo(() => {
    if (chartSeries.length === 0) return 1;
    const vals = chartSeries.map((d) => (hidePrices ? d.totalCount : d.totalSpent));
    return Math.max(1, ...vals);
  }, [chartSeries, hidePrices]);

  if (!analytics) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-xs text-slate-400">
        Loading analytics…
      </div>
    );
  }

  const knownYears = analytics.byYear
    .map((y) => y.year)
    .filter((y) => y !== 'Unknown')
    .reverse();

  const maxStoreMetric = Math.max(
    1,
    ...analytics.topStores.map((s) => (hidePrices ? s.count : s.totalSpent))
  );
  const maxPlatMetric = Math.max(
    1,
    ...analytics.topPlatforms.map((p) => (hidePrices ? p.count : p.totalSpent))
  );

  return (
    <div className="space-y-6">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
          <div className="text-xs font-medium text-slate-400">{t('analytics.totalItems')}</div>
          <div className="mt-2 text-3xl font-extrabold text-white">
            {analytics.totalItems.toLocaleString()}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
          <div className="text-xs font-medium text-slate-400">{t('analytics.totalSpent')}</div>
          <div className="mt-2 text-3xl font-extrabold text-emerald-400">
            {formatPrice(analytics.totalSpent)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
          <div className="text-xs font-medium text-slate-400">{t('analytics.avgPrice')}</div>
          <div className="mt-2 text-3xl font-extrabold text-indigo-400">
            {formatPrice(analytics.avgItemPrice)}
          </div>
        </div>
      </div>

      {/* Monthly / Yearly Spending Chart */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-base font-bold text-white">
            <BarChart3 className="h-4 w-4 text-indigo-400" />
            {t('analytics.spendChartTitle')}
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            {chartMode === 'monthly' && (
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="all">{t('analytics.allYears')} (18m)</option>
                {knownYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            )}
            <div className="flex rounded-xl border border-slate-800 bg-slate-950 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setChartMode('yearly')}
                className={`rounded-lg px-3 py-1 font-semibold transition ${
                  chartMode === 'yearly'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {t('analytics.yearlyMode')}
              </button>
              <button
                type="button"
                onClick={() => setChartMode('monthly')}
                className={`rounded-lg px-3 py-1 font-semibold transition ${
                  chartMode === 'monthly'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {t('analytics.monthlyMode')}
              </button>
            </div>
          </div>
        </div>

        {chartSeries.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">—</div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {chartSeries.map((row) => {
              const totalMetric = hidePrices ? row.totalCount : row.totalSpent;
              const gamesMetric = hidePrices ? row.gamesCount : row.gamesSpent;
              const totalPct = Math.max(2, Math.round((totalMetric / chartMax) * 100));
              const gamesPct =
                totalMetric > 0 ? Math.round((gamesMetric / totalMetric) * totalPct) : 0;
              return (
                <div key={row.period} className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-3 text-xs">
                  <span className="font-mono font-semibold text-slate-300">{row.period}</span>
                  <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-950">
                    <div className="flex h-full" style={{ width: `${totalPct}%` }}>
                      <div
                        className="h-full bg-indigo-500"
                        style={{
                          width: `${totalPct > 0 ? Math.round((gamesPct / totalPct) * 100) : 0}%`,
                        }}
                      />
                      <div className="h-full flex-1 bg-emerald-500/80" />
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-right font-mono">
                    <span className="text-[11px] text-slate-400">
                      {t('analytics.itemsCount', { count: row.totalCount })}
                    </span>
                    <span className="min-w-[4.5rem] font-semibold text-emerald-400">
                      {formatPrice(row.totalSpent)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Top Stores & Top Platforms by Total Spent */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <h3 className="flex items-center gap-2 text-base font-bold text-white">
            <Store className="h-4 w-4 text-emerald-400" />
            {t('analytics.topStoresBySpendTitle')}
          </h3>
          <div className="mt-4 space-y-3">
            {analytics.topStores.map((st) => {
              const metric = hidePrices ? st.count : st.totalSpent;
              const pct = Math.max(4, Math.round((metric / maxStoreMetric) * 100));
              return (
                <div key={st.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-semibold text-white">{st.label}</span>
                    <div className="flex shrink-0 items-center gap-2 font-mono">
                      <span className="text-[11px] text-slate-400">
                        {t('analytics.itemsCount', { count: st.count })}
                      </span>
                      <span className="font-bold text-emerald-400">
                        {formatPrice(st.totalSpent)}
                      </span>
                    </div>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-950">
                    <div
                      className="h-full rounded-full bg-emerald-500/80"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <h3 className="flex items-center gap-2 text-base font-bold text-white">
            <Gamepad2 className="h-4 w-4 text-indigo-400" />
            {t('analytics.topPlatformsBySpendTitle')}
          </h3>
          <div className="mt-4 space-y-3">
            {analytics.topPlatforms.map((pl) => {
              const metric = hidePrices ? pl.count : pl.totalSpent;
              const pct = Math.max(4, Math.round((metric / maxPlatMetric) * 100));
              return (
                <div key={pl.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      {renderPlatformBadge(pl.abbreviation, pl.label)}
                      <span className="truncate font-semibold text-white">{pl.label}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 font-mono">
                      <span className="text-[11px] text-slate-400">
                        {t('analytics.itemsCount', { count: pl.count })}
                      </span>
                      <span className="font-bold text-indigo-300">
                        {formatPrice(pl.totalSpent)}
                      </span>
                    </div>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-950">
                    <div
                      className="h-full rounded-full bg-indigo-500/85"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 9 Categories Breakdown */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
        <h3 className="text-base font-bold text-white">
          {t('analytics.categoryBreakdownTitle')}
        </h3>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {analytics.categoryBreakdown.map((c) => (
            <div
              key={c.category}
              className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3.5"
            >
              <div>
                <div className="text-xs font-semibold text-white">
                  {t(`categories.${c.category}`)}
                </div>
                <div className="text-[11px] text-slate-400">
                  {t('analytics.itemsCount', { count: c.count })}
                </div>
              </div>
              <div className="text-right">
                <div className="font-mono text-sm font-bold text-emerald-400">
                  {formatPrice(c.totalSpent)}
                </div>
                <div className="text-[10px] text-slate-400">
                  {t('analytics.avgShort')}: {formatPrice(c.avgPrice)}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Yearly Spending Table */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
        <h3 className="text-base font-bold text-white flex items-center gap-2">
          <Calendar className="h-4 w-4 text-indigo-400" />
          {t('analytics.yearlySpendTitle')}
        </h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2 pr-4">{t('analytics.yearCol')}</th>
                <th className="py-2 px-4">{t('analytics.gamesBoughtCol')}</th>
                <th className="py-2 px-4">{t('analytics.gamesSpentCol')}</th>
                <th className="py-2 px-4">{t('analytics.totalItemsCol')}</th>
                <th className="py-2 pl-4 text-right">{t('analytics.totalSpentCol')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {analytics.byYear.map((yr) => (
                <tr key={yr.year}>
                  <td className="py-2 pr-4 font-bold text-white">{yr.year}</td>
                  <td className="py-2 px-4 text-slate-300">{yr.gamesCount}</td>
                  <td className="py-2 px-4 font-mono text-indigo-300">
                    {formatPrice(yr.gamesSpent)}
                  </td>
                  <td className="py-2 px-4 text-slate-300">{yr.totalCount}</td>
                  <td className="py-2 pl-4 text-right font-mono font-semibold text-emerald-400">
                    {formatPrice(yr.totalSpent)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
