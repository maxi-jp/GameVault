import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, ArrowUpDown, Plus } from 'lucide-react';
import { SearchInput } from '../components/SearchInput.js';
import { useAppData } from '../context/AppDataContext.js';
import { offlineDb, queueOrExecuteMutation } from '../db/offline-db.js';
import { CatalogGamesTable } from './catalog/CatalogGamesTable.js';
import { CatalogEntityTables } from './catalog/CatalogEntityTables.js';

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
  | 'genres'
  | 'barcodes';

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
  'barcodes',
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
    lookups,
    setLookups,
    lookupMaps,
    searchKeyByGameId,
    pageSize,
    handleSync,
    scheduleVisibleCoverResolution,
    appOptions,
    openCollectionModal,
    openCatalogEntityModal,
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

  const { platMap, compMap, devMap, genreMap, seriesMap } = lookupMaps;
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
    { id: 'barcodes', label: t('catalogTabs.barcodes'), count: lookups?.barcodes.length ?? 0 },
  ];

  const subTabs = allSubTabs.filter((st) => appOptions.visibleCatalogSubTabs[st.id]);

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
            onClick={() =>
              openCollectionModal({
                mode: 'catalog-game',
                preselectedGame: null,
                editingItem: catalogQuery.trim() ? { title: catalogQuery.trim() } : null,
              })
            }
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
      {catalogSubTab === 'games' ? (
        <CatalogGamesTable
          filteredGames={catalogFilteredGames}
          catalogPage={catalogPage}
          onPageChange={setCatalogPage}
          toggleCatSort={toggleCatSort}
          renderCatSortIcon={renderCatSortIcon}
        />
      ) : (
        <CatalogEntityTables
          catalogSubTab={catalogSubTab}
          qLower={qLower}
          catalogSortBy={catalogSortBy}
          catalogSortDir={catalogSortDir}
          catalogPage={catalogPage}
          onPageChange={setCatalogPage}
          toggleCatSort={toggleCatSort}
          renderCatSortIcon={renderCatSortIcon}
        />
      )}
    </div>
  );
};
