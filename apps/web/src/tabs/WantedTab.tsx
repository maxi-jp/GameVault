import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Plus,
  ShoppingBag,
  Image,
} from 'lucide-react';
import { SearchInput } from '../components/SearchInput.js';
import { useAppData } from '../context/AppDataContext.js';
import type { CachedWantedGame } from '../db/offline-db.js';

type WantedSortField = 'name' | 'platform' | 'maxPrice' | 'addedDate' | 'catalogLink';

export const WantedTab: React.FC<{
  onPurchased: (wantedGame: CachedWantedGame) => void;
}> = ({ onPurchased }) => {
  const { t } = useTranslation();
  const {
    locale,
    collator,
    lookups,
    lookupMaps,
    formatPrice,
    formatDate,
    appOptions,
    renderPlatformBadge,
    openWantedModal,
    setLightboxCover,
  } = useAppData();

  const [query, setQuery] = useState('');
  const [platformFilterId, setPlatformFilterId] = useState<number | ''>('');
  const [showPurchased, setShowPurchased] = useState(true);
  const [sortBy, setSortBy] = useState<WantedSortField>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const { gameMap, platMap } = lookupMaps;

  const sortedPlatforms = useMemo(
    () =>
      [...(lookups?.platforms ?? [])].sort((a, b) => collator.compare(a.name, b.name)),
    [lookups?.platforms, collator]
  );

  const wantedItems = useMemo(() => {
    const raw = lookups?.wantedGames ?? [];
    const q = query.trim().toLowerCase();
    const mult = sortDir === 'desc' ? -1 : 1;

    const filtered = raw.filter((w) => {
      if (!showPurchased && w.purchasedGameEntryId != null) return false;
      if (platformFilterId && w.platformId !== Number(platformFilterId)) return false;
      if (!q) return true;
      const linked = w.gameId ? gameMap.get(w.gameId) : null;
      const plat = w.platformId ? platMap.get(w.platformId) : null;
      return (
        w.name.toLowerCase().includes(q) ||
        (linked?.title.toLowerCase().includes(q) ?? false) ||
        (linked?.shortCode?.toLowerCase().includes(q) ?? false) ||
        (plat?.name.toLowerCase().includes(q) ?? false) ||
        (plat?.abbreviation.toLowerCase().includes(q) ?? false)
      );
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'platform') {
        const pa = a.platformId ? platMap.get(a.platformId)?.name ?? '' : '';
        const pb = b.platformId ? platMap.get(b.platformId)?.name ?? '' : '';
        const cmp = collator.compare(pa, pb) * mult;
        return cmp !== 0 ? cmp : collator.compare(a.name, b.name);
      }
      if (sortBy === 'maxPrice') {
        const ma = a.maxPrice ?? Number.MAX_SAFE_INTEGER;
        const mb = b.maxPrice ?? Number.MAX_SAFE_INTEGER;
        const diff = (ma - mb) * mult;
        return diff !== 0 ? diff : collator.compare(a.name, b.name);
      }
      if (sortBy === 'addedDate') {
        const da = a.addedDate ?? '';
        const db = b.addedDate ?? '';
        const cmp = da.localeCompare(db) * mult;
        return cmp !== 0 ? cmp : collator.compare(a.name, b.name);
      }
      if (sortBy === 'catalogLink') {
        const la = a.gameId ? 1 : 0;
        const lb = b.gameId ? 1 : 0;
        const diff = (la - lb) * mult;
        return diff !== 0 ? diff : collator.compare(a.name, b.name);
      }
      return collator.compare(a.name, b.name) * mult;
    });
  }, [lookups?.wantedGames, query, platformFilterId, showPurchased, sortBy, sortDir, gameMap, platMap, collator]);

  const totalMaxBudget = useMemo(
    () =>
      Number(
        wantedItems
          .filter((w) => w.purchasedGameEntryId == null)
          .reduce((sum, w) => sum + (w.maxPrice ?? 0), 0)
          .toFixed(2)
      ),
    [wantedItems]
  );

  const toggleSort = (field: WantedSortField) => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir('asc');
    }
  };

  const renderSortIcon = (field: WantedSortField) => {
    if (sortBy !== field) {
      return <ArrowUpDown className="h-3.5 w-3.5 text-slate-600 group-hover:text-slate-400" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-indigo-400" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-indigo-400" />
    );
  };

  return (
    <div className="space-y-4">
      {/* Header & Summary */}
      <div className="rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-indigo-950/40 via-slate-900 to-slate-900 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-white">{t('wanted.title')}</h2>
            <p className="mt-0.5 text-xs text-slate-300">{t('wanted.subtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-1.5 text-xs text-slate-300">
              {t('wanted.totalBudget')}:{' '}
              <strong className="font-mono text-emerald-400">
                {formatPrice(totalMaxBudget)}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => openWantedModal({ editingWantedGame: null })}
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <Plus className="h-4 w-4" />
              {t('wanted.addEntry')}
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder={t('wanted.searchPlaceholder')}
            className="relative flex-1 min-w-[220px]"
          />
          <select
            value={platformFilterId}
            onChange={(e) => setPlatformFilterId(e.target.value ? Number(e.target.value) : '')}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
          >
            <option value="">{t('storeMode.allPlatforms')}</option>
            {sortedPlatforms.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.abbreviation})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowPurchased((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
              showPurchased
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                : 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            {showPurchased ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            {t('wanted.showPurchased')}
          </button>
        </div>
      </div>

      {/* Table */}
      {wantedItems.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-10 text-center text-xs text-slate-400">
          {t('wanted.emptyState')}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] text-slate-400 select-none">
              <tr>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('name')}
                    className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                  >
                    <span>
                      {t('wanted.nameLabel')} ({wantedItems.length})
                    </span>
                    {renderSortIcon('name')}
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('platform')}
                    className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                  >
                    <span>{t('fields.platform')}</span>
                    {renderSortIcon('platform')}
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('maxPrice')}
                    className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                  >
                    <span>{t('wanted.maxPrice')}</span>
                    {renderSortIcon('maxPrice')}
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('addedDate')}
                    className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                  >
                    <span>{t('wanted.addedDate')}</span>
                    {renderSortIcon('addedDate')}
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('catalogLink')}
                    className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                  >
                    <span>{t('wanted.catalogLink')}</span>
                    {renderSortIcon('catalogLink')}
                  </button>
                </th>
                <th className="px-4 py-3 text-right">{t('fields.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {wantedItems.map((w) => {
                const linked = w.gameId ? gameMap.get(w.gameId) : null;
                const plat = w.platformId ? platMap.get(w.platformId) : null;
                const displayTitle = linked?.localizedTitles?.[locale] ?? w.name;
                const isPurchased = w.purchasedGameEntryId != null;
                return (
                  <tr
                    key={w.id}
                    className={
                      isPurchased
                        ? 'bg-emerald-950/25 hover:bg-emerald-950/35'
                        : 'hover:bg-slate-800/40'
                    }
                  >
                    <td className="px-4 py-2.5 font-medium text-white">
                      <div className="flex items-center gap-2.5">
                        {linked?.coverUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxCover({ url: linked.coverUrl!, title: displayTitle })
                            }
                            className="shrink-0 overflow-hidden rounded border border-slate-700 hover:border-indigo-400"
                          >
                            <img
                              src={linked.coverUrl}
                              alt={displayTitle}
                              loading="lazy"
                              className="h-9 w-7 object-cover"
                            />
                          </button>
                        ) : (
                          <div className="flex h-9 w-7 shrink-0 items-center justify-center rounded border border-slate-800 bg-slate-900/90 text-slate-600">
                            <Image className="h-3.5 w-3.5" />
                          </div>
                        )}
                        <span>{w.name}</span>
                        {isPurchased && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            {t('wanted.purchasedBadge')}
                            {appOptions.showDbIds ? ` #${w.purchasedGameEntryId}` : ''}
                          </span>
                        )}
                        {appOptions.showDbIds && (
                          <span className="font-mono text-[10px] font-normal text-slate-500">
                            #{w.id}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      {renderPlatformBadge(plat?.abbreviation, plat?.name)}
                    </td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-emerald-400">
                      {w.maxPrice !== null && w.maxPrice !== undefined
                        ? formatPrice(w.maxPrice)
                        : '—'}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-300">
                      {formatDate(w.addedDate)}
                    </td>
                    <td className="px-4 py-2.5">
                      {linked ? (
                        <span className="inline-flex items-center rounded-md border border-indigo-500/30 bg-indigo-500/15 px-2 py-0.5 text-[11px] font-medium text-indigo-300">
                          #{linked.id} {linked.shortCode ? `(${linked.shortCode})` : ''}
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-500">
                          {t('wanted.customEntry')}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {!isPurchased && (
                          <button
                            type="button"
                            onClick={() => onPurchased(w)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600/90 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                          >
                            <ShoppingBag className="h-3 w-3" />
                            {t('wanted.purchasedBtn')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openWantedModal({ editingWantedGame: w })}
                          className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
