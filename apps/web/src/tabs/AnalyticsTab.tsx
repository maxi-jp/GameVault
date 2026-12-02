import React, { useEffect, useState } from 'react';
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
  byPlatform: Array<{
    platformId: number;
    abbreviation: string;
    name: string;
    count: number;
    totalSpent: number;
  }>;
  byStore: Array<{
    storeId: number;
    name: string;
    count: number;
    totalSpent: number;
  }>;
}

export const AnalyticsTab: React.FC = () => {
  const { t } = useTranslation();
  const { includeFamily, formatPrice } = useAppData();
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/v1/analytics/summary?includeFamily=${includeFamily}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data) setAnalytics(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [includeFamily]);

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
