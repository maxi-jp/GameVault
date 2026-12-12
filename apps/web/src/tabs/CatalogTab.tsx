import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  Copy,
  Image,
  Plus,
  Edit3,
} from 'lucide-react';
import { SearchInput } from '../components/SearchInput.js';
import { PaginationBar } from '../components/PaginationBar.js';
import { useAppData } from '../context/AppDataContext.js';
import { offlineDb, queueOrExecuteMutation, type CachedGameEntry } from '../db/offline-db.js';

function normalizeSearch(str: string): string {
  return str
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export type CatalogSubTab =
  | 'games'
  | 'platforms'
  | 'stores'
  | 'nfcTypes'
  | 'nfcSeries'
  | 'series'
  | 'companies'
  | 'developers'
  | 'genres';

const VALID_SUB_TABS: ReadonlySet<CatalogSubTab> = new Set([
  'games',
  'platforms',
  'stores',
  'nfcTypes',
  'nfcSeries',
  'series',
  'companies',
  'developers',
  'genres',
]);

interface CatalogTabProps {
  initialSubTab?: string | null;
  onSubTabChange?: (sub: string) => void;
}

export const CatalogTab: React.FC<CatalogTabProps> = ({ initialSubTab, onSubTabChange }) => {
  const { t } = useTranslation();
  const {
    locale,
    collator,
    catalogGames,
    gameEntries,
    includeFamily,
    lookups,
    setLookups,
    lookupMaps,
    searchKeyByGameId,
    pageSize,
    handleSync,
    scheduleVisibleCoverResolution,
    formatDate,
    formatPrice,
    appOptions,
    renderPlatformBadge,
    renderConditionBadge,
    renderMarketBadge,
    openCollectionModal,
    openCatalogEntityModal,
    setLightboxCover,
  } = useAppData();

  const resolvedInitial: CatalogSubTab =
    initialSubTab && VALID_SUB_TABS.has(initialSubTab as CatalogSubTab)
      ? (initialSubTab as CatalogSubTab)
      : 'games';

  const [catalogSubTab, setCatalogSubTab] = useState<CatalogSubTab>(resolvedInitial);
  const [catalogQuery, setCatalogQuery] = useState<string>('');
  const deferredCatalogQuery = useDeferredValue(catalogQuery);
  const [catalogSortBy, setCatalogSortBy] = useState<string>('name');
  const [catalogSortDir, setCatalogSortDir] = useState<'asc' | 'desc'>('asc');
  const [catalogPage, setCatalogPage] = useState<number>(1);
  const [expandedGameIds, setExpandedGameIds] = useState<Set<number>>(() => new Set());

  const entriesByGameId = useMemo(() => {
    const map = new Map<number, CachedGameEntry[]>();
    for (const entry of gameEntries) {
      if (!includeFamily && entry.isFamilyShared) continue;
      const list = map.get(entry.gameId) ?? [];
      list.push(entry);
      map.set(entry.gameId, list);
    }
    return map;
  }, [gameEntries, includeFamily]);

  const toggleExpandGame = (gameId: number) => {
    setExpandedGameIds((prev) => {
      const next = new Set(prev);
      if (next.has(gameId)) {
        next.delete(gameId);
      } else {
        next.add(gameId);
      }
      return next;
    });
  };

  // Quick-add catalog entity state
  const [newCatalogName, setNewCatalogName] = useState<string>('');
  const [newCatalogNameEn, setNewCatalogNameEn] = useState<string>('');
  const [newCatalogCode, setNewCatalogCode] = useState<string>('');
  const [newCatalogUrl, setNewCatalogUrl] = useState<string>('');
  const [newCatalogCompanyId, setNewCatalogCompanyId] = useState<number | ''>('');
  const [newCatalogDeveloperId, setNewCatalogDeveloperId] = useState<number | ''>('');
  const [newCatalogNfcTypeId, setNewCatalogNfcTypeId] = useState<number | ''>('');

  useEffect(() => {
    if (initialSubTab && VALID_SUB_TABS.has(initialSubTab as CatalogSubTab)) {
      setCatalogSubTab(initialSubTab as CatalogSubTab);
    }
  }, [initialSubTab]);

  useEffect(() => {
    setCatalogPage(1);
  }, [deferredCatalogQuery, catalogSubTab, pageSize]);

  const selectSubTab = (sub: CatalogSubTab) => {
    setCatalogSubTab(sub);
    setCatalogSortBy('name');
    setCatalogSortDir('asc');
    onSubTabChange?.(sub);
  };

  const toggleCatSort = (field: string) => {
    if (catalogSortBy === field) {
      setCatalogSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setCatalogSortBy(field);
      setCatalogSortDir('asc');
    }
  };

  const renderCatSortIcon = (field: string) => {
    if (catalogSortBy !== field) {
      return <ArrowUpDown className="h-3.5 w-3.5 text-slate-600 group-hover:text-slate-400" />;
    }
    return catalogSortDir === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-indigo-400" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-indigo-400" />
    );
  };

  const { platMap, compMap, devMap, genreMap, seriesMap, nfcTypeMap } = lookupMaps;
  const qNorm = normalizeSearch(deferredCatalogQuery);
  const qLower = deferredCatalogQuery.trim().toLowerCase();
  const mult = catalogSortDir === 'desc' ? -1 : 1;

  const catalogSortedGames = useMemo(() => {
    return [...catalogGames].sort((a, b) => {
      if (catalogSortBy === 'shortCode') {
        return (a.shortCode ?? '').localeCompare(b.shortCode ?? '') * mult;
      }
      if (catalogSortBy === 'platform') {
        const pa = a.originalPlatformId ? platMap.get(a.originalPlatformId)?.abbreviation ?? '' : '';
        const pb = b.originalPlatformId ? platMap.get(b.originalPlatformId)?.abbreviation ?? '' : '';
        return pa.localeCompare(pb) * mult;
      }
      if (catalogSortBy === 'genre') {
        const ga = a.genreId
          ? locale === 'en'
            ? genreMap.get(a.genreId)?.nameEn ?? ''
            : genreMap.get(a.genreId)?.nameEs ?? ''
          : '';
        const gb = b.genreId
          ? locale === 'en'
            ? genreMap.get(b.genreId)?.nameEn ?? ''
            : genreMap.get(b.genreId)?.nameEs ?? ''
          : '';
        return collator.compare(ga, gb) * mult;
      }
      if (catalogSortBy === 'series') {
        const sa = a.seriesId ? seriesMap.get(a.seriesId)?.name ?? '' : '';
        const sb = b.seriesId ? seriesMap.get(b.seriesId)?.name ?? '' : '';
        return collator.compare(sa, sb) * mult;
      }
      if (catalogSortBy === 'developer') {
        const da = a.developerId ? devMap.get(a.developerId)?.name ?? '' : '';
        const db = b.developerId ? devMap.get(b.developerId)?.name ?? '' : '';
        return collator.compare(da, db) * mult;
      }
      if (catalogSortBy === 'publisher') {
        const pua = a.companyId ? compMap.get(a.companyId)?.name ?? '' : '';
        const pub = b.companyId ? compMap.get(b.companyId)?.name ?? '' : '';
        return collator.compare(pua, pub) * mult;
      }
      if (catalogSortBy === 'releaseDateEu') {
        return (a.releaseDateEu ?? '9999').localeCompare(b.releaseDateEu ?? '9999') * mult;
      }
      const ta = a.localizedTitles?.[locale] ?? a.title;
      const tb = b.localizedTitles?.[locale] ?? b.title;
      return collator.compare(ta, tb) * mult;
    });
  }, [
    catalogGames,
    catalogSortBy,
    mult,
    locale,
    collator,
    platMap,
    genreMap,
    seriesMap,
    devMap,
    compMap,
  ]);

  const catalogFilteredGames = useMemo(() => {
    if (!qNorm) return catalogSortedGames;
    return catalogSortedGames.filter((g) => {
      const key = searchKeyByGameId.get(g.id) ?? '';
      return key.includes(qNorm);
    });
  }, [catalogSortedGames, qNorm, searchKeyByGameId]);

  // Visible cover auto-resolution for current page of DB games
  useEffect(() => {
    if (catalogSubTab !== 'games') return;
    const visibleGameIds = catalogFilteredGames
      .slice((catalogPage - 1) * pageSize, catalogPage * pageSize)
      .map((g) => g.id);
    return scheduleVisibleCoverResolution(visibleGameIds);
  }, [catalogSubTab, catalogFilteredGames, catalogPage, pageSize, scheduleVisibleCoverResolution]);

  const handleQuickAddCatalogEntity = async (e: React.FormEvent) => {
    e.preventDefault();

    const applyLocalQuickAdd = async (
      subTab: CatalogSubTab,
      data: Record<string, unknown>
    ): Promise<number> => {
      const tempId = -Math.floor(Math.random() * 1_000_000);
      const bundle = await offlineDb.lookupBundles.get('current');
      if (!bundle) return tempId;
      const nextBundle = { ...bundle };
      if (subTab === 'genres') {
        nextBundle.genres = [...bundle.genres, { id: tempId, ...(data as { code: string; nameEs: string; nameEn: string }) }];
      } else if (subTab === 'stores') {
        nextBundle.stores = [...bundle.stores, { id: tempId, name: String(data.name), websiteUrl: (data.websiteUrl as string | null) ?? null }];
      } else if (subTab === 'nfcTypes') {
        nextBundle.nfcFigureTypes = [...bundle.nfcFigureTypes, { id: tempId, name: String(data.name), companyId: (data.companyId as number | null) ?? null }];
      } else if (subTab === 'nfcSeries') {
        nextBundle.nfcFigureSeries = [...bundle.nfcFigureSeries, { id: tempId, name: String(data.name), typeId: (data.typeId as number | null) ?? null, companyId: (data.companyId as number | null) ?? null }];
      } else if (subTab === 'series') {
        nextBundle.series = [...bundle.series, { id: tempId, name: String(data.name), companyId: (data.companyId as number | null) ?? null, developerId: (data.developerId as number | null) ?? null }];
      } else if (subTab === 'companies') {
        nextBundle.companies = [...bundle.companies, { id: tempId, name: String(data.name), websiteUrl: (data.websiteUrl as string | null) ?? null }];
      } else if (subTab === 'developers') {
        nextBundle.developers = [...bundle.developers, { id: tempId, name: String(data.name), websiteUrl: (data.websiteUrl as string | null) ?? null }];
      }
      await offlineDb.lookupBundles.put(nextBundle);
      setLookups(nextBundle);
      return tempId;
    };

    if (catalogSubTab === 'genres') {
      if (!newCatalogCode.trim() && !newCatalogName.trim() && !newCatalogNameEn.trim()) {
        return;
      }
      const genrePayload = {
        code: newCatalogCode.trim(),
        nameEs: newCatalogName.trim(),
        nameEn: newCatalogNameEn.trim(),
      };
      const tempId = await applyLocalQuickAdd('genres', genrePayload);
      if (!navigator.onLine) {
        await queueOrExecuteMutation('UPSERT_CATALOG_ENTITY', {
          entityType: 'genres',
          id: null,
          tempId,
          data: genrePayload,
        });
      } else {
        try {
          const res = await fetch('/api/v1/catalog/genres', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(genrePayload),
            signal: AbortSignal.timeout(5000),
          });
          if (!res.ok) throw new Error('Genre create failed');
          await handleSync();
        } catch {
          await queueOrExecuteMutation('UPSERT_CATALOG_ENTITY', {
            entityType: 'genres',
            id: null,
            tempId,
            data: genrePayload,
          });
        }
      }
      setNewCatalogCode('');
      setNewCatalogName('');
      setNewCatalogNameEn('');
      return;
    }

    if (!newCatalogName.trim()) return;
    const endpointBySubTab: Partial<Record<CatalogSubTab, string>> = {
      stores: '/api/v1/catalog/stores',
      nfcTypes: '/api/v1/catalog/nfc-types',
      nfcSeries: '/api/v1/catalog/nfc-series',
      series: '/api/v1/catalog/series',
      companies: '/api/v1/catalog/companies',
      developers: '/api/v1/catalog/developers',
    };
    const endpoint = endpointBySubTab[catalogSubTab];
    if (!endpoint) return;

    const entityPayload = {
      name: newCatalogName.trim(),
      websiteUrl: newCatalogUrl.trim() || null,
      companyId: newCatalogCompanyId ? Number(newCatalogCompanyId) : null,
      developerId: newCatalogDeveloperId ? Number(newCatalogDeveloperId) : null,
      typeId: newCatalogNfcTypeId ? Number(newCatalogNfcTypeId) : null,
    };
    const tempId = await applyLocalQuickAdd(catalogSubTab, entityPayload);
    if (!navigator.onLine) {
      await queueOrExecuteMutation('UPSERT_CATALOG_ENTITY', {
        entityType: catalogSubTab,
        id: null,
        tempId,
        data: entityPayload,
      });
    } else {
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(entityPayload),
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) throw new Error('Catalog entity create failed');
        await handleSync();
      } catch {
        await queueOrExecuteMutation('UPSERT_CATALOG_ENTITY', {
          entityType: catalogSubTab,
          id: null,
          tempId,
          data: entityPayload,
        });
      }
    }
    setNewCatalogName('');
    setNewCatalogUrl('');
  };

  const allSubTabs: Array<{ id: CatalogSubTab; label: string; count: number }> = [
    { id: 'games', label: t('catalogTabs.games'), count: catalogGames.length },
    { id: 'platforms', label: t('catalogTabs.platforms'), count: lookups?.platforms.length ?? 0 },
    { id: 'stores', label: t('catalogTabs.stores'), count: lookups?.stores.length ?? 0 },
    {
      id: 'nfcTypes',
      label: t('catalogTabs.nfcTypes'),
      count: lookups?.nfcFigureTypes.length ?? 0,
    },
    {
      id: 'nfcSeries',
      label: t('catalogTabs.nfcSeries'),
      count: lookups?.nfcFigureSeries.length ?? 0,
    },
    { id: 'series', label: t('catalogTabs.series'), count: lookups?.series.length ?? 0 },
    { id: 'companies', label: t('catalogTabs.companies'), count: lookups?.companies.length ?? 0 },
    {
      id: 'developers',
      label: t('catalogTabs.developers'),
      count: lookups?.developers.length ?? 0,
    },
    { id: 'genres', label: t('catalogTabs.genres'), count: lookups?.genres.length ?? 0 },
  ];

  const subTabs = allSubTabs.filter((st) => appOptions.visibleCatalogSubTabs[st.id]);

  const renderDbId = (id: number) =>
    appOptions.showDbIds ? (
      <span className="ml-1.5 font-mono text-[10px] font-normal text-slate-500">#{id}</span>
    ) : null;

  useEffect(() => {
    if (subTabs.length > 0 && !appOptions.visibleCatalogSubTabs[catalogSubTab]) {
      selectSubTab(subTabs[0].id);
    }
  }, [subTabs, catalogSubTab, appOptions.visibleCatalogSubTabs, selectSubTab]);

  return (
    <div className="space-y-4">
      {/* Sub-tab Selector Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2">
        {subTabs.map((st) => (
          <button
            key={st.id}
            type="button"
            onClick={() => selectSubTab(st.id)}
            className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              catalogSubTab === st.id
                ? 'bg-indigo-600 text-white shadow'
                : 'border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <span>{st.label}</span>
            <span className="rounded-full bg-slate-950/60 px-2 py-0.5 text-[10px]">
              {st.count}
            </span>
          </button>
        ))}
      </div>

      {/* Filter & Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        <SearchInput
          value={catalogQuery}
          onChange={setCatalogQuery}
          placeholder={t('placeholders.searchCatalog')}
          className="relative flex-1 min-w-[220px]"
        />

        {catalogSubTab === 'games' && (
          <button
            type="button"
            onClick={() => openCollectionModal({ mode: 'catalog-game', preselectedGame: null })}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            {t('forms.addCatalogGame')}
          </button>
        )}

        {catalogSubTab === 'platforms' && (
          <button
            type="button"
            onClick={() => openCatalogEntityModal('platforms', {})}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            {t('forms.addCatalogPlatform')}
          </button>
        )}

        {['stores', 'nfcTypes', 'nfcSeries', 'series', 'companies', 'developers'].includes(
          catalogSubTab
        ) && (
          <form onSubmit={handleQuickAddCatalogEntity} className="flex w-full min-w-0 flex-wrap gap-2 sm:w-auto">
            <input
              type="text"
              required
              value={newCatalogName}
              onChange={(e) => setNewCatalogName(e.target.value)}
              placeholder={t('fields.title')}
              className="w-full min-w-0 max-w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white sm:w-auto"
            />
            {['stores', 'companies', 'developers'].includes(catalogSubTab) && (
              <input
                type="url"
                value={newCatalogUrl}
                onChange={(e) => setNewCatalogUrl(e.target.value)}
                placeholder="https://..."
                className="w-full min-w-0 max-w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white sm:w-auto"
              />
            )}
            {catalogSubTab === 'nfcSeries' && (
              <select
                value={newCatalogNfcTypeId}
                onChange={(e) =>
                  setNewCatalogNfcTypeId(e.target.value ? Number(e.target.value) : '')
                }
                className="w-full min-w-0 max-w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white sm:w-auto"
              >
                <option value="">-- {t('fields.nfcType')} --</option>
                {lookups?.nfcFigureTypes.map((nt) => (
                  <option key={nt.id} value={nt.id}>
                    {nt.name}
                  </option>
                ))}
              </select>
            )}
            {['nfcTypes', 'nfcSeries', 'series'].includes(catalogSubTab) && (
              <select
                value={newCatalogCompanyId}
                onChange={(e) =>
                  setNewCatalogCompanyId(e.target.value ? Number(e.target.value) : '')
                }
                className="w-full min-w-0 max-w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white sm:w-auto"
              >
                <option value="">-- {t('fields.company')} --</option>
                {[...(lookups?.companies ?? [])]
                  .sort((a, b) => collator.compare(a.name, b.name))
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            )}
            {catalogSubTab === 'series' && (
              <select
                value={newCatalogDeveloperId}
                onChange={(e) =>
                  setNewCatalogDeveloperId(e.target.value ? Number(e.target.value) : '')
                }
                className="w-full min-w-0 max-w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white sm:w-auto"
              >
                <option value="">-- {t('fields.developer')} --</option>
                {[...(lookups?.developers ?? [])]
                  .sort((a, b) => collator.compare(a.name, b.name))
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </select>
            )}
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              {t('catalogTabs.addNew')}
            </button>
          </form>
        )}

        {catalogSubTab === 'genres' && (
          <form onSubmit={handleQuickAddCatalogEntity} className="flex flex-wrap gap-2">
            <input
              type="text"
              required
              value={newCatalogCode}
              onChange={(e) => setNewCatalogCode(e.target.value)}
              placeholder={t('catalogTabs.abbreviation')}
              className="w-28 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
            />
            {locale === 'en' ? (
              <>
                <input
                  type="text"
                  required
                  value={newCatalogNameEn}
                  onChange={(e) => setNewCatalogNameEn(e.target.value)}
                  placeholder={t('catalogTabs.codeEn')}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                />
                <input
                  type="text"
                  required
                  value={newCatalogName}
                  onChange={(e) => setNewCatalogName(e.target.value)}
                  placeholder={t('catalogTabs.codeEs')}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                />
              </>
            ) : (
              <>
                <input
                  type="text"
                  required
                  value={newCatalogName}
                  onChange={(e) => setNewCatalogName(e.target.value)}
                  placeholder={t('catalogTabs.codeEs')}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                />
                <input
                  type="text"
                  required
                  value={newCatalogNameEn}
                  onChange={(e) => setNewCatalogNameEn(e.target.value)}
                  placeholder={t('catalogTabs.codeEn')}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                />
              </>
            )}
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              {t('catalogTabs.addNew')}
            </button>
          </form>
        )}
      </div>

      {/* 1. GAMES CATALOG TABLE */}
      {catalogSubTab === 'games' &&
        (() => {
          const filtered = catalogFilteredGames;
          const paginatedGames = filtered.slice(
            (catalogPage - 1) * pageSize,
            catalogPage * pageSize
          );

          return (
            <div className="space-y-3">
              <PaginationBar
                currentPage={catalogPage}
                totalItemsCount={filtered.length}
                onPageChange={setCatalogPage}
              />
              <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] text-slate-400 select-none">
                    <tr>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleCatSort('name')}
                          className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                        >
                          <span>
                            {t('fields.title')} ({filtered.length})
                          </span>
                          {renderCatSortIcon('name')}
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleCatSort('shortCode')}
                          className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                        >
                          <span>{t('fields.shortCode')}</span>
                          {renderCatSortIcon('shortCode')}
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleCatSort('platform')}
                          className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                        >
                          <span>{t('fields.originalPlatform')}</span>
                          {renderCatSortIcon('platform')}
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleCatSort('genre')}
                          className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                        >
                          <span>{t('fields.genre')}</span>
                          {renderCatSortIcon('genre')}
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleCatSort('series')}
                          className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                        >
                          <span>{t('fields.series')}</span>
                          {renderCatSortIcon('series')}
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleCatSort('developer')}
                          className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                        >
                          <span>{t('fields.developer')}</span>
                          {renderCatSortIcon('developer')}
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleCatSort('publisher')}
                          className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                        >
                          <span>{t('fields.publisher')}</span>
                          {renderCatSortIcon('publisher')}
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleCatSort('releaseDateEu')}
                          className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                        >
                          <span>🇪🇺 {t('fields.releaseDateEu')}</span>
                          {renderCatSortIcon('releaseDateEu')}
                        </button>
                      </th>
                      <th className="px-4 py-3 text-right">{t('fields.actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {paginatedGames.map((g) => {
                      const title = g.localizedTitles?.[locale] ?? g.title;
                      const origPlat = g.originalPlatformId
                        ? platMap.get(g.originalPlatformId)
                        : null;
                      const genre = g.genreId ? genreMap.get(g.genreId) : null;
                      const ser = g.seriesId ? seriesMap.get(g.seriesId) : null;
                      const dev = g.developerId ? devMap.get(g.developerId) : null;
                      const pub = g.companyId ? compMap.get(g.companyId) : null;
                      const copies = entriesByGameId.get(g.id) ?? [];
                      const isExpanded = copies.length > 0 && expandedGameIds.has(g.id);
                      return (
                        <React.Fragment key={g.id}>
                          <tr className="hover:bg-slate-800/40">
                            <td className="px-4 py-2 font-medium text-white">
                              <div className="flex items-center gap-2">
                                {copies.length > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => toggleExpandGame(g.id)}
                                    title={t('explorer.categories.games')}
                                    className={`inline-flex shrink-0 items-center gap-0.5 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold transition ${
                                      isExpanded
                                        ? 'border-indigo-500/60 bg-indigo-500/20 text-indigo-200'
                                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-indigo-500/50 hover:text-white'
                                    }`}
                                  >
                                    {isExpanded ? (
                                      <ChevronDown className="h-3 w-3" />
                                    ) : (
                                      <ChevronRight className="h-3 w-3" />
                                    )}
                                    <span>{copies.length}</span>
                                  </button>
                                ) : (
                                  <span className="inline-block w-8 shrink-0" />
                                )}
                                {g.coverUrl ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLightboxCover({ url: g.coverUrl!, title })
                                    }
                                    className="shrink-0 overflow-hidden rounded border border-slate-700 hover:border-indigo-400"
                                  >
                                    <img
                                      src={g.coverUrl}
                                      alt={title}
                                      loading="lazy"
                                      className="h-9 w-7 object-cover"
                                    />
                                  </button>
                                ) : (
                                  <div className="flex h-9 w-7 shrink-0 items-center justify-center rounded border border-slate-800 bg-slate-900/90 text-slate-600">
                                    <Image className="h-3.5 w-3.5" />
                                  </div>
                                )}
                                <span>{title}</span>
                                {appOptions.showDbIds && (
                                  <span className="font-mono text-[10px] font-normal text-slate-500">
                                    #{g.id}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-2 font-mono text-indigo-300">
                              {g.shortCode ?? '—'}
                            </td>
                            <td className="px-4 py-2">
                              {renderPlatformBadge(origPlat?.abbreviation, origPlat?.name)}
                            </td>
                            <td className="px-4 py-2 text-slate-300">
                              {genre ? (locale === 'en' ? genre.nameEn : genre.nameEs) : '—'}
                            </td>
                            <td className="px-4 py-2 text-slate-300">{ser?.name ?? '—'}</td>
                            <td className="px-4 py-2 text-slate-300">{dev?.name ?? '—'}</td>
                            <td className="px-4 py-2 text-slate-300">{pub?.name ?? '—'}</td>
                            <td className="px-4 py-2 font-mono text-slate-400">
                              {formatDate(g.releaseDateEu)}
                            </td>
                            <td className="px-4 py-2 text-right">
                              <div className="inline-flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  title={t('storeMode.quickAdd')}
                                  onClick={() =>
                                    openCollectionModal({
                                      mode: 'collection-item',
                                      category: 'games',
                                      preselectedGame: g,
                                    })
                                  }
                                  className="rounded-lg border border-indigo-500/40 bg-indigo-500/15 p-1 text-indigo-300 hover:bg-indigo-600 hover:text-white"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openCollectionModal({ mode: 'game-override', preselectedGame: g })
                                  }
                                  className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                          {isExpanded && (
                            <tr className="bg-slate-950/75">
                              <td colSpan={9} className="px-6 py-3">
                                <div className="space-y-1.5 rounded-xl border border-slate-800/90 bg-slate-900/60 p-2.5">
                                  {copies.map((copy) => {
                                    const copyPlat = copy.platformId
                                      ? platMap.get(copy.platformId)
                                      : null;
                                    const copyMarket = copy.marketId
                                      ? lookupMaps.mktMap.get(copy.marketId)
                                      : null;
                                    const copyCond = copy.conditionId
                                      ? lookupMaps.condMap.get(copy.conditionId)
                                      : null;
                                    const copyStore = copy.storeId
                                      ? lookupMaps.stMap.get(copy.storeId)
                                      : null;
                                    return (
                                      <div
                                        key={copy.id}
                                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/70 bg-slate-950/60 px-3 py-1.5 text-[11px]"
                                      >
                                        <div className="flex flex-wrap items-center gap-2">
                                          {appOptions.showDbIds && (
                                            <span className="font-mono text-[10px] text-slate-500">
                                              #{copy.id}
                                            </span>
                                          )}
                                          {renderPlatformBadge(
                                            copyPlat?.abbreviation,
                                            copyPlat?.name
                                          )}
                                          {copy.ownershipType !== 'physical' && (
                                            <span className="rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                                              {t(`fields.ownershipTypes.${copy.ownershipType}`)}
                                            </span>
                                          )}
                                          {copy.isSpecialEdition && (
                                            <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                                              CE
                                            </span>
                                          )}
                                          {copy.isFamilyShared && (
                                            <span className="rounded border border-blue-500/40 bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-blue-300">
                                              {t('fields.family')}
                                            </span>
                                          )}
                                          {copyMarket &&
                                            renderMarketBadge(
                                              copyMarket.code,
                                              locale === 'en'
                                                ? copyMarket.nameEn
                                                : copyMarket.nameEs
                                            )}
                                          {copyCond &&
                                            renderConditionBadge(
                                              copyCond.id,
                                              locale === 'en' ? copyCond.nameEn : copyCond.nameEs
                                            )}
                                          {copyStore && (
                                            <span className="text-slate-300">{copyStore.name}</span>
                                          )}
                                          {copy.purchaseDate && (
                                            <span className="font-mono text-slate-400">
                                              {formatDate(copy.purchaseDate)}
                                            </span>
                                          )}
                                          {copy.notes && (
                                            <span className="max-w-xs truncate text-slate-400 italic">
                                              “{copy.notes}”
                                            </span>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-2">
                                          <span className="font-mono font-semibold text-emerald-400">
                                            {formatPrice(copy.price)}
                                          </span>
                                          <button
                                            type="button"
                                            title={t('fields.duplicate')}
                                            onClick={() =>
                                              openCollectionModal({
                                                mode: 'collection-item',
                                                category: 'games',
                                                editingItem: {
                                                  ...copy,
                                                  id: undefined,
                                                  __isDuplicate: true,
                                                },
                                                preselectedGame: g,
                                              })
                                            }
                                            className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-indigo-300"
                                          >
                                            <Copy className="h-3.5 w-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              openCollectionModal({
                                                mode: 'collection-item',
                                                category: 'games',
                                                editingItem: copy,
                                                preselectedGame: g,
                                              })
                                            }
                                            className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                                          >
                                            <Edit3 className="h-3.5 w-3.5" />
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                currentPage={catalogPage}
                totalItemsCount={filtered.length}
                onPageChange={setCatalogPage}
              />
            </div>
          );
        })()}

      {/* 2. PLATFORMS CATALOG */}
      {catalogSubTab === 'platforms' &&
        (() => {
          const list = [...(lookups?.platforms ?? [])]
            .filter(
              (p) =>
                !qLower ||
                p.name.toLowerCase().includes(qLower) ||
                p.abbreviation.toLowerCase().includes(qLower)
            )
            .sort((a, b) => {
              if (catalogSortBy === 'abbreviation') {
                return a.abbreviation.localeCompare(b.abbreviation) * mult;
              }
              if (catalogSortBy === 'generation') {
                return ((a.generation ?? 99) - (b.generation ?? 99)) * mult;
              }
              if (catalogSortBy === 'releaseDateEu') {
                return (a.releaseDateEu ?? '9999').localeCompare(b.releaseDateEu ?? '9999') * mult;
              }
              return collator.compare(a.name, b.name) * mult;
            });
          return (
            <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] text-slate-400 select-none">
                  <tr>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleCatSort('abbreviation')}
                        className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                      >
                        <span>{t('catalogTabs.abbreviation')}</span>
                        {renderCatSortIcon('abbreviation')}
                      </button>
                    </th>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleCatSort('name')}
                        className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                      >
                        <span>{t('fields.platform')}</span>
                        {renderCatSortIcon('name')}
                      </button>
                    </th>
                    <th className="px-4 py-3">{t('fields.company')}</th>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleCatSort('generation')}
                        className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                      >
                        <span>{t('catalogTabs.generation')}</span>
                        {renderCatSortIcon('generation')}
                      </button>
                    </th>
                    <th className="px-4 py-3">🇯🇵 {t('fields.releaseDateJp')}</th>
                    <th className="px-4 py-3">🇺🇸 {t('fields.releaseDateUs')}</th>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleCatSort('releaseDateEu')}
                        className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                      >
                        <span>🇪🇺 {t('fields.releaseDateEu')}</span>
                        {renderCatSortIcon('releaseDateEu')}
                      </button>
                    </th>
                    <th className="px-4 py-3 text-right">{t('fields.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {list.map((plat) => (
                    <tr key={plat.id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-2.5">
                        {renderPlatformBadge(plat.abbreviation, plat.name)}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-white">
                        {plat.name}
                        {renderDbId(plat.id)}
                      </td>
                      <td className="px-4 py-2.5 text-slate-300">
                        {plat.companyId ? compMap.get(plat.companyId)?.name ?? '—' : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-slate-400">
                        {plat.generation ? `Gen ${plat.generation}` : '—'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-300">
                        {formatDate(plat.releaseDateJp)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-300">
                        {formatDate(plat.releaseDateUs)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-emerald-300 font-medium">
                        {formatDate(plat.releaseDateEu)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openCatalogEntityModal('platforms', plat)}
                          className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })()}

      {/* 3. STORES CATALOG */}
      {catalogSubTab === 'stores' &&
        (() => {
          const list = [...(lookups?.stores ?? [])]
            .filter(
              (s) =>
                !qLower ||
                s.name.toLowerCase().includes(qLower) ||
                (s.websiteUrl?.toLowerCase().includes(qLower) ?? false)
            )
            .sort((a, b) => collator.compare(a.name, b.name) * mult);
          return (
            <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] text-slate-400 select-none">
                  <tr>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleCatSort('name')}
                        className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                      >
                        <span>{t('fields.store')}</span>
                        {renderCatSortIcon('name')}
                      </button>
                    </th>
                    <th className="px-4 py-3">{t('catalogTabs.website')}</th>
                    <th className="px-4 py-3">{t('fields.ownershipTypes.digital')}</th>
                    <th className="px-4 py-3 text-right">{t('fields.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {list.map((st) => (
                    <tr key={st.id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-medium text-white">
                        {st.name}
                        {renderDbId(st.id)}
                      </td>
                      <td className="px-4 py-2.5">
                        {st.websiteUrl ? (
                          <a
                            href={st.websiteUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-indigo-400 hover:underline"
                          >
                            {st.websiteUrl}
                          </a>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        {st.isDigital ? (
                          <span className="rounded bg-indigo-500/20 px-2 py-0.5 text-[10px] font-semibold text-indigo-300">
                            {t('fields.yes')}
                          </span>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openCatalogEntityModal('stores', st)}
                          className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })()}

      {/* 4. NFC FIGURE TYPES */}
      {catalogSubTab === 'nfcTypes' &&
        (() => {
          const list = [...(lookups?.nfcFigureTypes ?? [])]
            .filter((nt) => !qLower || nt.name.toLowerCase().includes(qLower))
            .sort((a, b) => collator.compare(a.name, b.name) * mult);
          return (
            <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] text-slate-400 select-none">
                  <tr>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleCatSort('name')}
                        className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                      >
                        <span>{t('fields.nfcType')}</span>
                        {renderCatSortIcon('name')}
                      </button>
                    </th>
                    <th className="px-4 py-3">{t('fields.company')}</th>
                    <th className="px-4 py-3 text-right">{t('fields.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {list.map((nt) => (
                    <tr key={nt.id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-medium text-white">
                        <span className="rounded border border-purple-500/30 bg-purple-500/15 px-2.5 py-0.5 font-semibold text-purple-300">
                          {nt.name}
                        </span>
                        {renderDbId(nt.id)}
                      </td>
                      <td className="px-4 py-2.5 text-slate-300">
                        {nt.companyId ? compMap.get(nt.companyId)?.name ?? '—' : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openCatalogEntityModal('nfcTypes', nt)}
                          className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })()}

      {/* 5. NFC FIGURE SERIES */}
      {catalogSubTab === 'nfcSeries' &&
        (() => {
          const list = [...(lookups?.nfcFigureSeries ?? [])]
            .filter((ns) => !qLower || ns.name.toLowerCase().includes(qLower))
            .sort((a, b) => {
              if (catalogSortBy === 'type') {
                const ta = a.typeId ? nfcTypeMap.get(a.typeId)?.name ?? '' : '';
                const tb = b.typeId ? nfcTypeMap.get(b.typeId)?.name ?? '' : '';
                return collator.compare(ta, tb) * mult;
              }
              return collator.compare(a.name, b.name) * mult;
            });
          return (
            <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] text-slate-400 select-none">
                  <tr>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleCatSort('name')}
                        className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                      >
                        <span>{t('fields.nfcSeries')}</span>
                        {renderCatSortIcon('name')}
                      </button>
                    </th>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleCatSort('type')}
                        className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                      >
                        <span>{t('fields.nfcType')}</span>
                        {renderCatSortIcon('type')}
                      </button>
                    </th>
                    <th className="px-4 py-3">{t('fields.company')}</th>
                    <th className="px-4 py-3 text-right">{t('fields.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {list.map((ns) => (
                    <tr key={ns.id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-medium text-white">
                        {ns.name}
                        {renderDbId(ns.id)}
                      </td>
                      <td className="px-4 py-2.5">
                        {ns.typeId && nfcTypeMap.get(ns.typeId) ? (
                          <span className="rounded border border-purple-500/30 bg-purple-500/15 px-2 py-0.5 text-[11px] font-semibold text-purple-300">
                            {nfcTypeMap.get(ns.typeId)?.name}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-slate-300">
                        {ns.companyId ? compMap.get(ns.companyId)?.name ?? '—' : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openCatalogEntityModal('nfcSeries', ns)}
                          className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })()}

      {/* 6. SERIES / FRANCHISES */}
      {catalogSubTab === 'series' &&
        (() => {
          const list = [...(lookups?.series ?? [])]
            .filter((s) => !qLower || s.name.toLowerCase().includes(qLower))
            .sort((a, b) => collator.compare(a.name, b.name) * mult);
          const paginated = list.slice((catalogPage - 1) * pageSize, catalogPage * pageSize);
          return (
            <div className="space-y-3">
              <PaginationBar
                currentPage={catalogPage}
                totalItemsCount={list.length}
                onPageChange={setCatalogPage}
              />
              <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] text-slate-400 select-none">
                    <tr>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleCatSort('name')}
                          className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                        >
                          <span>{t('fields.series')}</span>
                          {renderCatSortIcon('name')}
                        </button>
                      </th>
                      <th className="px-4 py-3">{t('fields.company')}</th>
                      <th className="px-4 py-3">{t('fields.developer')}</th>
                      <th className="px-4 py-3 text-right">{t('fields.actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {paginated.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-800/40">
                        <td className="px-4 py-2.5 font-medium text-white">
                          {s.name}
                          {renderDbId(s.id)}
                        </td>
                        <td className="px-4 py-2.5 text-slate-300">
                          {s.companyId ? compMap.get(s.companyId)?.name ?? '—' : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-slate-300">
                          {s.developerId ? devMap.get(s.developerId)?.name ?? '—' : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => openCatalogEntityModal('series', s)}
                            className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                currentPage={catalogPage}
                totalItemsCount={list.length}
                onPageChange={setCatalogPage}
              />
            </div>
          );
        })()}

      {/* 7. COMPANIES & 8. DEVELOPERS */}
      {(catalogSubTab === 'companies' || catalogSubTab === 'developers') &&
        (() => {
          const rawList =
            catalogSubTab === 'companies'
              ? lookups?.companies ?? []
              : lookups?.developers ?? [];
          const list = [...rawList]
            .filter((c) => !qLower || c.name.toLowerCase().includes(qLower))
            .sort((a, b) => collator.compare(a.name, b.name) * mult);
          const paginated = list.slice((catalogPage - 1) * pageSize, catalogPage * pageSize);
          return (
            <div className="space-y-3">
              <PaginationBar
                currentPage={catalogPage}
                totalItemsCount={list.length}
                onPageChange={setCatalogPage}
              />
              <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] text-slate-400 select-none">
                    <tr>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleCatSort('name')}
                          className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                        >
                          <span>
                            {catalogSubTab === 'companies'
                              ? t('fields.company')
                              : t('fields.developer')}
                          </span>
                          {renderCatSortIcon('name')}
                        </button>
                      </th>
                      <th className="px-4 py-3">{t('catalogTabs.website')}</th>
                      <th className="px-4 py-3 text-right">{t('fields.actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {paginated.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-800/40">
                        <td className="px-4 py-2.5 font-medium text-white">
                          {item.name}
                          {renderDbId(item.id)}
                        </td>
                        <td className="px-4 py-2.5">
                          {item.websiteUrl ? (
                            <a
                              href={item.websiteUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-indigo-400 hover:underline"
                            >
                              {item.websiteUrl}
                            </a>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => openCatalogEntityModal(catalogSubTab, item)}
                            className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                currentPage={catalogPage}
                totalItemsCount={list.length}
                onPageChange={setCatalogPage}
              />
            </div>
          );
        })()}

      {/* 9. GENRES */}
      {catalogSubTab === 'genres' &&
        (() => {
          const list = [...(lookups?.genres ?? [])]
            .filter(
              (g) =>
                !qLower ||
                g.code.toLowerCase().includes(qLower) ||
                g.nameEs.toLowerCase().includes(qLower) ||
                g.nameEn.toLowerCase().includes(qLower)
            )
            .sort((a, b) => {
              const na = locale === 'en' ? a.nameEn : a.nameEs;
              const nb = locale === 'en' ? b.nameEn : b.nameEs;
              return collator.compare(na, nb) * mult;
            });
          return (
            <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] text-slate-400 select-none">
                  <tr>
                    <th className="px-4 py-3">{t('catalogTabs.abbreviation')}</th>
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleCatSort('name')}
                        className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                      >
                        <span>{t('catalogTabs.codeEs')}</span>
                        {renderCatSortIcon('name')}
                      </button>
                    </th>
                    <th className="px-4 py-3">{t('catalogTabs.codeEn')}</th>
                    <th className="px-4 py-3 text-right">{t('fields.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {list.map((g) => (
                    <tr key={g.id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-mono text-indigo-300">{g.code}</td>
                      <td className="px-4 py-2.5 font-medium text-white">
                        {g.nameEs}
                        {renderDbId(g.id)}
                      </td>
                      <td className="px-4 py-2.5 text-slate-300">{g.nameEn}</td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openCatalogEntityModal('genres', g)}
                          className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })()}
    </div>
  );
};
