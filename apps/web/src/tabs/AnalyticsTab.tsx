import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Calendar } from 'lucide-react';
import { useAppData } from '../context/AppDataContext.js';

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
  byYear: Array<{
    year: string;
    gamesCount: number;
    gamesSpent: number;
    totalCount: number;
    totalSpent: number;
  }>;
}

export const AnalyticsTab: React.FC = () => {
  const { t } = useTranslation();
  const { includeFamily, formatPrice, gameEntries, lookups } = useAppData();

  const analytics = useMemo<AnalyticsSummary | null>(() => {
    if (!lookups) return null;

    const other = lookups.otherCategories ?? {};
    const filteredGames = includeFamily
      ? gameEntries
      : gameEntries.filter((g) => !g.isFamilyShared);
    const platformsOwned = (other.platforms ?? []) as Array<{ purchaseDate?: string | null; price?: number | string | null }>;
    const controllers = (other.controllers ?? []) as Array<{ purchaseDate?: string | null; price?: number | string | null }>;
    const accessories = (other.accessories ?? []) as Array<{ purchaseDate?: string | null; price?: number | string | null }>;
    const emulationConsoles = (other['emulation-consoles'] ?? []) as Array<{ purchaseDate?: string | null; price?: number | string | null }>;
    const rawNfc = (other['nfc-figures'] ?? []) as Array<{ purchaseDate?: string | null; price?: number | string | null; isFamilyShared?: boolean }>;
    const filteredNfc = includeFamily ? rawNfc : rawNfc.filter((n) => !n.isFamilyShared);
    const steelbooks = (other.steelbooks ?? []) as Array<{ purchaseDate?: string | null; price?: number | string | null }>;
    const guides = (other.guides ?? []) as Array<{ purchaseDate?: string | null; price?: number | string | null }>;
    const artbooks = (other.artbooks ?? []) as Array<{ purchaseDate?: string | null; price?: number | string | null }>;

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

    const byYearMap = new Map<
      string,
      { year: string; gamesCount: number; gamesSpent: number; totalCount: number; totalSpent: number }
    >();

    const recordYearSpend = (
      purchaseDate: string | null | undefined,
      priceVal: number | string | null | undefined,
      isGame: boolean
    ) => {
      const year = purchaseDate && purchaseDate.length >= 4 ? purchaseDate.slice(0, 4) : 'Unknown';
      const entry = byYearMap.get(year) ?? {
        year,
        gamesCount: 0,
        gamesSpent: 0,
        totalCount: 0,
        totalSpent: 0,
      };
      const p = priceVal ? Number(priceVal) : 0;
      entry.totalCount += 1;
      entry.totalSpent = Number((entry.totalSpent + p).toFixed(2));
      if (isGame) {
        entry.gamesCount += 1;
        entry.gamesSpent = Number((entry.gamesSpent + p).toFixed(2));
      }
      byYearMap.set(year, entry);
    };

    for (const g of filteredGames) recordYearSpend(g.purchaseDate, g.price, true);
    for (const p of platformsOwned) recordYearSpend(p.purchaseDate, p.price, false);
    for (const c of controllers) recordYearSpend(c.purchaseDate, c.price, false);
    for (const a of accessories) recordYearSpend(a.purchaseDate, a.price, false);
    for (const e of emulationConsoles) recordYearSpend(e.purchaseDate, e.price, false);
    for (const n of filteredNfc) recordYearSpend(n.purchaseDate, n.price, false);
    for (const s of steelbooks) recordYearSpend(s.purchaseDate, s.price, false);
    for (const gu of guides) recordYearSpend(gu.purchaseDate, gu.price, false);
    for (const ar of artbooks) recordYearSpend(ar.purchaseDate, ar.price, false);

    const byYear = Array.from(byYearMap.values()).sort((a, b) => a.year.localeCompare(b.year));

    return {
      totalItems,
      totalSpent,
      avgItemPrice,
      categoryBreakdown,
      byYear,
    };
  }, [includeFamily, gameEntries, lookups]);

  if (!analytics) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-xs text-slate-400">
        Loading analytics…
      </div>
    );
  }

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
                <div className="text-[11px] text-slate-400">{c.count} items</div>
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
