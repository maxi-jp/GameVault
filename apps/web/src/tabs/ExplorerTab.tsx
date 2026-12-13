import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  Edit3,
  Copy,
  Crown,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  Disc,
  Monitor,
  GamepadDirectional,
  Gamepad2,
  Cable,
  Bot,
  Disc3,
  BookOpen,
  Palette,
  Bookmark,
} from 'lucide-react';
import { COLLECTION_CATEGORIES, type CollectionCategory } from '@videogames-db/shared';
import type { CachedHallOfFameItem } from '../db/offline-db.js';
import {
  useAppData,
  matchesOwnershipFilter,
  type OwnershipFilter,
} from '../context/AppDataContext.js';
import { SearchInput } from '../components/SearchInput.js';
import { GameCoverThumbnail } from '../components/GameCoverThumbnail.js';
import { PaginationBar } from '../components/PaginationBar.js';

const CATEGORY_ICONS: Record<
  CollectionCategory | 'wishlist',
  React.ComponentType<{ className?: string }>
> = {
  games: Disc,
  platforms: Monitor,
  controllers: Gamepad2,
  accessories: Cable,
  'emulation-consoles': GamepadDirectional,
  'nfc-figures': Bot,
  steelbooks: Disc3,
  guides: BookOpen,
  artbooks: Palette,
  wishlist: Bookmark,
};

type ExplorerSortField =
  | 'title'
  | 'platform'
  | 'market'
  | 'ownershipType'
  | 'isSpecialEdition'
  | 'language'
  | 'linkedGame'
  | 'nfcType'
  | 'nfcSeries'
  | 'includedWithConsole'
  | 'includedWithGame'
  | 'purchaseDate'
  | 'store'
  | 'condition'
  | 'price';

interface ExplorerTabProps {
  initialCategory?: string | null;
  onCategoryChange?: (cat: string) => void;
}

export const ExplorerTab: React.FC<ExplorerTabProps> = ({
  initialCategory,
  onCategoryChange,
}) => {
  const { t } = useTranslation();
  const {
    locale,
    collator,
    gameEntries,
    lookups,
    lookupMaps,
    includeFamily,
    ownershipFilter,
    setOwnershipFilter,
    pageSize,
    formatPrice,
    formatDate,
    appOptions,
    renderPlatformBadge,
    renderConditionBadge,
    renderMarketBadge,
    scheduleVisibleCoverResolution,
    openCollectionModal,
    openHallOfFameModal,
    setLightboxCover,
    explorerRefreshTick,
  } = useAppData();

  const validCat = (c?: string | null): CollectionCategory | 'wishlist' => {
    if (c === 'wishlist' || COLLECTION_CATEGORIES.includes(c as CollectionCategory)) {
      return c as CollectionCategory | 'wishlist';
    }
    return 'games';
  };

  const [selectedCategory, setSelectedCategory] = useState<CollectionCategory | 'wishlist'>(() =>
    validCat(initialCategory)
  );
  const [explorerQuery, setExplorerQuery] = useState('');
  const [explorerPlatformId, setExplorerPlatformId] = useState<number | ''>('');
  const [onlyCollectorsEdition, setOnlyCollectorsEdition] = useState(false);

  const hallOfFameByEntryId = useMemo(() => {
    const map = new Map<number, CachedHallOfFameItem>();
    for (const h of lookups?.hallOfFame ?? []) {
      map.set(h.gameEntryId, h);
    }
    return map;
  }, [lookups?.hallOfFame]);
  const [sortBy, setSortBy] = useState<ExplorerSortField>('purchaseDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [explorerPage, setExplorerPage] = useState(1);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [categoryItems, setCategoryItems] = useState<any[]>([]);

  useEffect(() => {
    if (initialCategory) {
      setSelectedCategory(validCat(initialCategory));
    }
  }, [initialCategory]);

  const sortItemsClientSide = useCallback(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (items: any[], field: ExplorerSortField, dir: 'asc' | 'desc') => {
      const mult = dir === 'desc' ? -1 : 1;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const getLabel = (item: any): string =>
        (
          item.title ??
          item.name ??
          item.description ??
          item.game?.title ??
          item.platform?.name ??
          ''
        ).toString();

      return [...items].sort((a, b) => {
        if (field === 'title') {
          return collator.compare(getLabel(a), getLabel(b)) * mult;
        }
        if (field === 'linkedGame') {
          const ga = a.game?.title ?? '';
          const gb = b.game?.title ?? '';
          if (!ga && !gb) return 0;
          if (!ga) return 1;
          if (!gb) return -1;
          const cmp = collator.compare(ga, gb) * mult;
          return cmp !== 0 ? cmp : collator.compare(getLabel(a), getLabel(b));
        }
        if (field === 'language') {
          const la = a.languageRaw ?? '';
          const lb = b.languageRaw ?? '';
          if (!la && !lb) return 0;
          if (!la) return 1;
          if (!lb) return -1;
          const cmp = collator.compare(la, lb) * mult;
          return cmp !== 0 ? cmp : collator.compare(getLabel(a), getLabel(b));
        }
        if (field === 'nfcType') {
          const ta = a.nfcType?.name ?? '';
          const tb = b.nfcType?.name ?? '';
          if (!ta && !tb) return 0;
          if (!ta) return 1;
          if (!tb) return -1;
          return collator.compare(ta, tb) * mult;
        }
        if (field === 'nfcSeries') {
          const sa = a.nfcSeries?.name ?? '';
          const sb = b.nfcSeries?.name ?? '';
          if (!sa && !sb) return 0;
          if (!sa) return 1;
          if (!sb) return -1;
          return collator.compare(sa, sb) * mult;
        }
        if (field === 'includedWithConsole') {
          const ia = a.includedWithConsole ? 1 : 0;
          const ib = b.includedWithConsole ? 1 : 0;
          if (ia !== ib) return (ia - ib) * mult;
          return collator.compare(getLabel(a), getLabel(b));
        }
        if (field === 'includedWithGame') {
          const ia = a.includedWithGame ? 1 : 0;
          const ib = b.includedWithGame ? 1 : 0;
          if (ia !== ib) return (ia - ib) * mult;
          return collator.compare(getLabel(a), getLabel(b));
        }
        if (field === 'platform') {
          const pa = a.platform?.abbreviation ?? a.nfcType?.name ?? '';
          const pb = b.platform?.abbreviation ?? b.nfcType?.name ?? '';
          if (!pa && !pb) return 0;
          if (!pa) return 1;
          if (!pb) return -1;
          const cmp = collator.compare(pa, pb) * mult;
          return cmp !== 0 ? cmp : collator.compare(getLabel(a), getLabel(b));
        }
        if (field === 'market') {
          const ma = a.market?.code ?? '';
          const mb = b.market?.code ?? '';
          if (!ma && !mb) return 0;
          if (!ma) return 1;
          if (!mb) return -1;
          const cmp = collator.compare(ma, mb) * mult;
          return cmp !== 0 ? cmp : collator.compare(getLabel(a), getLabel(b));
        }
        if (field === 'ownershipType') {
          const oa = a.ownershipType ?? 'physical';
          const ob = b.ownershipType ?? 'physical';
          const cmp = collator.compare(oa, ob) * mult;
          return cmp !== 0 ? cmp : collator.compare(getLabel(a), getLabel(b));
        }
        if (field === 'isSpecialEdition') {
          const ea = a.isSpecialEdition ? 1 : 0;
          const eb = b.isSpecialEdition ? 1 : 0;
          if (ea !== eb) return (ea - eb) * mult;
          return collator.compare(getLabel(a), getLabel(b));
        }
        if (field === 'purchaseDate') {
          const da = a.purchaseDate ?? '';
          const db = b.purchaseDate ?? '';
          if (!da && !db) return 0;
          if (!da) return 1;
          if (!db) return -1;
          const cmp = da.localeCompare(db) * mult;
          return cmp !== 0 ? cmp : collator.compare(getLabel(a), getLabel(b));
        }
        if (field === 'store') {
          const sa = a.store?.name ?? '';
          const sb = b.store?.name ?? '';
          if (!sa && !sb) return 0;
          if (!sa) return 1;
          if (!sb) return -1;
          const cmp = collator.compare(sa, sb) * mult;
          return cmp !== 0 ? cmp : collator.compare(getLabel(a), getLabel(b));
        }
        if (field === 'condition') {
          const ca = a.condition?.gradeOrder ?? a.condition?.id ?? a.conditionId ?? null;
          const cb = b.condition?.gradeOrder ?? b.condition?.id ?? b.conditionId ?? null;
          if (ca === null && cb === null) return 0;
          if (ca === null) return 1;
          if (cb === null) return -1;
          if (ca !== cb) return (ca - cb) * mult;
          return collator.compare(getLabel(a), getLabel(b));
        }
        if (field === 'price') {
          const pa = a.price ?? a.targetPrice ?? null;
          const pb = b.price ?? b.targetPrice ?? null;
          if (pa === null && pb === null) return 0;
          if (pa === null) return 1;
          if (pb === null) return -1;
          const diff = (Number(pa) - Number(pb)) * mult;
          return diff !== 0 ? diff : collator.compare(getLabel(a), getLabel(b));
        }
        return 0;
      });
    },
    [collator]
  );

  useEffect(() => {
    setExplorerPage(1);
  }, [
    selectedCategory,
    explorerQuery,
    explorerPlatformId,
    onlyCollectorsEdition,
    includeFamily,
    ownershipFilter,
    sortBy,
    sortDir,
    pageSize,
  ]);

  const fetchCategoryItems = useCallback(async () => {
    const q = explorerQuery.trim().toLowerCase();
    const { gameMap, platMap, condMap, mktMap, stMap, nfcTypeMap, nfcSeriesMap } = lookupMaps;

    if (selectedCategory === 'games' && gameEntries.length > 0) {
      let list = includeFamily ? gameEntries : gameEntries.filter((e) => !e.isFamilyShared);
      if (explorerPlatformId) list = list.filter((e) => e.platformId === Number(explorerPlatformId));
      const enriched = list
        .map((e) => ({
          ...e,
          game: gameMap.get(e.gameId),
          platform: e.platformId ? platMap.get(e.platformId) : null,
          condition: e.conditionId ? condMap.get(e.conditionId) : null,
          market: e.marketId ? mktMap.get(e.marketId) : null,
          store: e.storeId ? stMap.get(e.storeId) : null,
        }))
        .filter((item) =>
          q
            ? (item.game?.title.toLowerCase().includes(q) ?? false) ||
              (item.game?.shortCode?.toLowerCase().includes(q) ?? false) ||
              (item.notes?.toLowerCase().includes(q) ?? false)
            : true
        );
      setCategoryItems(enriched);
      return;
    }

    const cachedRaw = lookups?.otherCategories?.[selectedCategory];
    if (cachedRaw) {
      let list = [...cachedRaw];
      if (!includeFamily && selectedCategory === 'nfc-figures') {
        list = list.filter((r) => !r.isFamilyShared);
      }
      if (explorerPlatformId) {
        list = list.filter((r) => r.platformId === Number(explorerPlatformId));
      }
      const enriched = list
        .map((r) => ({
          ...r,
          game: r.gameId ? gameMap.get(r.gameId) ?? null : null,
          platform: r.platformId ? platMap.get(r.platformId) ?? null : null,
          condition: r.conditionId ? condMap.get(r.conditionId) ?? null : null,
          market: r.marketId ? mktMap.get(r.marketId) ?? null : null,
          store: r.storeId ? stMap.get(r.storeId) ?? null : null,
          nfcType: r.typeId ? nfcTypeMap.get(r.typeId) ?? null : null,
          nfcSeries: r.seriesId ? nfcSeriesMap.get(r.seriesId) ?? null : null,
        }))
        .filter((item) => {
          if (!q) return true;
          const haystack = [
            item.title,
            item.name,
            item.description,
            item.details,
            item.notes,
            item.customTitle,
            item.languageRaw,
            item.game?.title,
            item.platform?.name,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return haystack.includes(q);
        });
      setCategoryItems(enriched);
      return;
    }

    try {
      const params = new URLSearchParams({
        locale,
        includeFamily: String(includeFamily),
        limit: '5000',
      });
      if (q) params.set('q', q);
      if (explorerPlatformId) params.set('platformId', String(explorerPlatformId));

      const res = await fetch(`/api/v1/collection/${selectedCategory}?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setCategoryItems(data.items ?? []);
      }
    } catch {
      // Ignore offline error
    }
  }, [
    selectedCategory,
    locale,
    includeFamily,
    explorerQuery,
    explorerPlatformId,
    gameEntries,
    lookups,
    lookupMaps,
  ]);

  useEffect(() => {
    fetchCategoryItems();
  }, [fetchCategoryItems, explorerRefreshTick]);

  const allSortedCategoryItems = useMemo(() => {
    let filtered = categoryItems;
    if (selectedCategory === 'games') {
      filtered = filtered.filter((item) =>
        matchesOwnershipFilter(item.ownershipType, ownershipFilter)
      );
      if (onlyCollectorsEdition) {
        filtered = filtered.filter((item) => Boolean(item.isSpecialEdition));
      }
    }
    return sortItemsClientSide(filtered, sortBy, sortDir);
  }, [
    categoryItems,
    selectedCategory,
    ownershipFilter,
    onlyCollectorsEdition,
    sortItemsClientSide,
    sortBy,
    sortDir,
  ]);

  const sortedCategoryItems = useMemo(() => {
    const start = (explorerPage - 1) * pageSize;
    return allSortedCategoryItems.slice(start, start + pageSize);
  }, [allSortedCategoryItems, explorerPage, pageSize]);

  useEffect(() => {
    if (selectedCategory !== 'games') return;
    const missingIds = sortedCategoryItems
      .filter((it) => it.game && !it.game.coverUrl)
      .map((it) => it.game.id);
    scheduleVisibleCoverResolution(missingIds);
  }, [selectedCategory, sortedCategoryItems, scheduleVisibleCoverResolution]);

  const handleToggleSort = (field: ExplorerSortField) => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(
        field === 'title' ||
          field === 'platform' ||
          field === 'condition' ||
          field === 'language' ||
          field === 'linkedGame'
          ? 'asc'
          : 'desc'
      );
    }
  };

  const renderSortIcon = (field: ExplorerSortField) => {
    if (sortBy !== field) {
      return <ArrowUpDown className="h-3.5 w-3.5 text-slate-600 group-hover:text-slate-400" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-indigo-400" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-indigo-400" />
    );
  };

  useEffect(() => {
    if (
      selectedCategory !== 'games' &&
      !appOptions.visibleCollectionCategories[selectedCategory]
    ) {
      setSelectedCategory('games');
      onCategoryChange?.('games');
    }
  }, [selectedCategory, appOptions.visibleCollectionCategories, onCategoryChange]);

  const hasPlatformColumn = [
    'games',
    'platforms',
    'controllers',
    'accessories',
    'steelbooks',
    'wishlist',
  ].includes(selectedCategory);

  const hasConditionColumn = [
    'games',
    'platforms',
    'controllers',
    'accessories',
  ].includes(selectedCategory);

  return (
    <div className="space-y-4">
      {/* Category Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2">
        {([...COLLECTION_CATEGORIES, 'wishlist'] as const)
          .filter((cat) => cat === 'games' || appOptions.visibleCollectionCategories[cat])
          .map((cat) => {
            const Icon = CATEGORY_ICONS[cat];
            return (
              <button
                key={cat}
                onClick={() => {
                  setSelectedCategory(cat);
                  onCategoryChange?.(cat);
                }}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  selectedCategory === cat
                    ? 'bg-indigo-600 text-white shadow'
                    : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{t(`categories.${cat}`)}</span>
              </button>
            );
          })}
      </div>

      {/* Filter & Action Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <SearchInput
            value={explorerQuery}
            onChange={setExplorerQuery}
            placeholder={t('storeMode.searchPlaceholder')}
            className="relative min-w-[200px] flex-1"
          />
          {['games', 'platforms', 'controllers', 'accessories', 'steelbooks'].includes(
            selectedCategory
          ) && (
            <select
              value={explorerPlatformId}
              onChange={(e) =>
                setExplorerPlatformId(e.target.value ? Number(e.target.value) : '')
              }
              className="min-w-0 max-w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="">{t('storeMode.allPlatforms')}</option>
              {lookups?.platforms.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.abbreviation} — {p.name}
                </option>
              ))}
            </select>
          )}
          {selectedCategory === 'games' && (
            <>
              <button
                type="button"
                onClick={() => setOnlyCollectorsEdition((v) => !v)}
                className={`whitespace-nowrap rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  onlyCollectorsEdition
                    ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                    : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                }`}
              >
                ★ {onlyCollectorsEdition ? t('fields.onlyCollectors') : t('fields.allEditions')}
              </button>
              <select
                value={ownershipFilter}
                onChange={(e) => {
                  setOwnershipFilter(e.target.value as OwnershipFilter);
                  setExplorerPage(1);
                }}
                className="min-w-0 max-w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-200 focus:border-indigo-500 focus:outline-none"
              >
                <option value="physical">{t('toggles.ownershipFilter.physical')}</option>
                <option value="owned">{t('toggles.ownershipFilter.owned')}</option>
                <option value="all">{t('toggles.ownershipFilter.all')}</option>
                <option value="digital_and_sub">{t('toggles.ownershipFilter.digital_and_sub')}</option>
                <option value="digital">{t('toggles.ownershipFilter.digital')}</option>
              </select>
            </>
          )}
        </div>
        <div className="flex shrink-0 items-center justify-between gap-3">
          <span className="whitespace-nowrap text-xs font-medium text-slate-400">
            Total: <strong className="text-white">{allSortedCategoryItems.length}</strong>
          </span>
          <button
            type="button"
            onClick={() =>
              openCollectionModal({
                mode: 'collection-item',
                category: selectedCategory,
              })
            }
            className="flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            {t('forms.addCollectionItem')}
          </button>
        </div>
      </div>

      {/* Top Pagination Bar */}
      <PaginationBar
        currentPage={explorerPage}
        totalItemsCount={allSortedCategoryItems.length}
        onPageChange={setExplorerPage}
      />

      {/* Category Table with Sortable Headers & Official Color Schemes */}
      <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] uppercase text-slate-400 select-none">
            <tr>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => handleToggleSort('title')}
                  className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                >
                  <span>{t('fields.title')}</span>
                  {renderSortIcon('title')}
                </button>
              </th>

              {['artbooks', 'nfc-figures'].includes(selectedCategory) && (
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => handleToggleSort('linkedGame')}
                    className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                  >
                    <span>{t('fields.linkedGame')}</span>
                    {renderSortIcon('linkedGame')}
                  </button>
                </th>
              )}

              {selectedCategory === 'nfc-figures' && (
                <>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('nfcType')}
                      className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                    >
                      <span>{t('fields.nfcType')}</span>
                      {renderSortIcon('nfcType')}
                    </button>
                  </th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('nfcSeries')}
                      className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                    >
                      <span>{t('fields.nfcSeries')}</span>
                      {renderSortIcon('nfcSeries')}
                    </button>
                  </th>
                </>
              )}

              {hasPlatformColumn && (
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => handleToggleSort('platform')}
                    className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                  >
                    <span>{t('fields.platform')}</span>
                    {renderSortIcon('platform')}
                  </button>
                </th>
              )}

              {selectedCategory === 'guides' && (
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => handleToggleSort('language')}
                    className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                  >
                    <span>{t('fields.language')}</span>
                    {renderSortIcon('language')}
                  </button>
                </th>
              )}

              {selectedCategory === 'games' && (
                <>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('market')}
                      className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                    >
                      <span>{t('fields.market')}</span>
                      {renderSortIcon('market')}
                    </button>
                  </th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('isSpecialEdition')}
                      className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                    >
                      <span>{t('fields.specialEdition')}</span>
                      {renderSortIcon('isSpecialEdition')}
                    </button>
                  </th>
                  {ownershipFilter !== 'physical' && (
                    <th className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleToggleSort('ownershipType')}
                        className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                      >
                        <span>{t('fields.ownershipType')}</span>
                        {renderSortIcon('ownershipType')}
                      </button>
                    </th>
                  )}
                </>
              )}

              {['controllers', 'accessories'].includes(selectedCategory) && (
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => handleToggleSort('includedWithConsole')}
                    className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                  >
                    <span>{t('fields.includedWithConsole')}</span>
                    {renderSortIcon('includedWithConsole')}
                  </button>
                </th>
              )}

              {selectedCategory === 'steelbooks' && (
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => handleToggleSort('includedWithGame')}
                    className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                  >
                    <span>{t('fields.includedWithGame')}</span>
                    {renderSortIcon('includedWithGame')}
                  </button>
                </th>
              )}

              {selectedCategory !== 'wishlist' && (
                <>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('purchaseDate')}
                      className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                    >
                      <span>{t('fields.purchaseDate')}</span>
                      {renderSortIcon('purchaseDate')}
                    </button>
                  </th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('store')}
                      className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                    >
                      <span>{t('fields.store')}</span>
                      {renderSortIcon('store')}
                    </button>
                  </th>
                </>
              )}

              {hasConditionColumn && (
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => handleToggleSort('condition')}
                    className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                  >
                    <span>{t('fields.condition')}</span>
                    {renderSortIcon('condition')}
                  </button>
                </th>
              )}

              <th className="px-4 py-3 text-right">
                <button
                  type="button"
                  onClick={() => handleToggleSort('price')}
                  className="group inline-flex items-center justify-end gap-1.5 font-semibold hover:text-white"
                >
                  <span>{t('fields.price')}</span>
                  {renderSortIcon('price')}
                </button>
              </th>
              <th className="px-4 py-3 text-right">{t('fields.actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {sortedCategoryItems.map((item) => {
              const primaryLabel =
                item.title ??
                item.name ??
                item.description ??
                item.customTitle ??
                item.game?.title ??
                item.platform?.name ??
                `#${item.id}`;
              const conditionLabel = item.condition
                ? locale === 'en'
                  ? item.condition.nameEn
                  : item.condition.nameEs
                : null;
              const conditionId = item.condition?.id ?? item.conditionId;

              return (
                <tr key={item.id} className="hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-semibold text-white">
                    <div className="flex items-center gap-3">
                      <GameCoverThumbnail
                        gameId={item.imageUrl ? undefined : (item.game?.id ?? item.gameId)}
                        itemCategory={item.imageUrl ? selectedCategory : undefined}
                        itemId={item.imageUrl ? item.id : undefined}
                        title={primaryLabel}
                        coverUrl={item.imageUrl || item.game?.coverUrl}
                        platformAbbreviation={
                          item.platform?.abbreviation ??
                          (item.game?.originalPlatformId
                            ? lookupMaps.platMap.get(item.game.originalPlatformId)?.abbreviation
                            : null)
                        }
                        size="sm"
                        shape={['games', 'steelbooks', 'guides', 'artbooks'].includes(selectedCategory) ? 'portrait' : 'square'}
                        onClickZoom={(url, title) => setLightboxCover({ url, title })}
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{primaryLabel}</span>
                          {appOptions.showDbIds && (
                            <span className="font-mono text-[10px] font-normal text-slate-500">
                              #{item.id}
                            </span>
                          )}
                          {selectedCategory === 'games' && item.game?.shortCode && (
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-indigo-300">
                              {item.game.shortCode}
                            </span>
                          )}
                          {item.isFamilyShared && (
                            <span className="rounded bg-blue-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-blue-300">
                              {t('fields.familyShared')}
                            </span>
                          )}
                        </div>
                        {(item.notes || item.details) && (
                          <div className="mt-0.5 text-[11px] text-slate-400">
                            {item.notes ?? item.details}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>

                  {['artbooks', 'nfc-figures'].includes(selectedCategory) && (
                    <td className="px-4 py-3 text-slate-300">
                      {item.game?.title ?? <span className="text-slate-500">—</span>}
                    </td>
                  )}

                  {selectedCategory === 'nfc-figures' && (
                    <>
                      <td className="px-4 py-3">
                        {item.nfcType ? (
                          <span className="rounded-md border border-cyan-500/30 bg-cyan-500/15 px-2 py-0.5 text-[11px] font-semibold text-cyan-300">
                            {item.nfcType.name}
                          </span>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-300">
                        {item.nfcSeries?.name ?? <span className="text-slate-500">—</span>}
                      </td>
                    </>
                  )}

                  {hasPlatformColumn && (
                    <td className="px-4 py-3">
                      {item.platform ? (
                        renderPlatformBadge(item.platform.abbreviation, item.platform.name)
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                  )}

                  {selectedCategory === 'guides' && (
                    <td className="px-4 py-3">
                      {item.languageRaw ? (
                        <span className="inline-flex items-center rounded-md border border-indigo-500/30 bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-indigo-300">
                          {item.languageRaw}
                        </span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                  )}

                  {selectedCategory === 'games' && (
                    <>
                      <td className="px-4 py-3">
                        {item.market ? (
                          renderMarketBadge(item.market.code, item.market.name)
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {item.isSpecialEdition ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/50 bg-gradient-to-r from-amber-950/90 via-yellow-900/60 to-amber-950/90 px-2 py-0.5 text-[11px] font-bold text-amber-300 shadow-xs">
                            ★ {t('fields.yesCollector')}
                          </span>
                        ) : (
                          <span className="text-slate-500 text-[11px]">
                            {t('fields.standardEdition')}
                          </span>
                        )}
                      </td>
                      {ownershipFilter !== 'physical' && (
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                              (item.ownershipType ?? 'physical') === 'subscription'
                                ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                                : (item.ownershipType ?? 'physical') === 'digital'
                                ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                                : 'border-slate-700 bg-slate-800/70 text-slate-300'
                            }`}
                          >
                            {t(`fields.ownershipTypes.${item.ownershipType ?? 'physical'}`)}
                          </span>
                        </td>
                      )}
                    </>
                  )}

                  {['controllers', 'accessories'].includes(selectedCategory) && (
                    <td className="px-4 py-3">
                      {item.includedWithConsole ? (
                        <span className="rounded border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                          {t('fields.yes')}
                        </span>
                      ) : (
                        <span className="text-slate-500 text-[11px]">{t('fields.no')}</span>
                      )}
                    </td>
                  )}

                  {selectedCategory === 'steelbooks' && (
                    <td className="px-4 py-3">
                      {item.includedWithGame ? (
                        <span className="rounded border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                          {t('fields.yes')}
                        </span>
                      ) : (
                        <span className="text-slate-500 text-[11px]">{t('fields.no')}</span>
                      )}
                    </td>
                  )}

                  {selectedCategory !== 'wishlist' && (
                    <>
                      <td className="px-4 py-3 font-mono text-slate-300">
                        {formatDate(item.purchaseDate)}
                      </td>
                      <td className="px-4 py-3 text-slate-300">{item.store?.name ?? '—'}</td>
                    </>
                  )}

                  {hasConditionColumn && (
                    <td className="px-4 py-3 text-slate-300">
                      {conditionLabel ? (
                        renderConditionBadge(conditionId, conditionLabel)
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                  )}

                  <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-400">
                    {formatPrice(item.price ?? item.targetPrice)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1">
                      {selectedCategory === 'games' && (
                        <button
                          type="button"
                          title={
                            hallOfFameByEntryId.has(item.id)
                              ? t('hallOfFame.editEntry')
                              : t('hallOfFame.addEntry')
                          }
                          onClick={() =>
                            openHallOfFameModal({
                              editingHallOfFame: hallOfFameByEntryId.get(item.id) ?? null,
                              preselectedGameEntry: item,
                            })
                          }
                          className={`rounded-lg border p-1 transition ${
                            hallOfFameByEntryId.has(item.id)
                              ? 'border-amber-500/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                              : 'border-slate-700 text-slate-400 hover:bg-slate-800 hover:text-amber-300'
                          }`}
                        >
                          <Crown className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        title={t('fields.duplicate')}
                        onClick={() =>
                          openCollectionModal({
                            mode: 'collection-item',
                            category: selectedCategory,
                            editingItem: { ...item, id: undefined, __isDuplicate: true },
                            preselectedGame: item.game ?? null,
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
                            category: selectedCategory,
                            editingItem: item,
                            preselectedGame: item.game ?? null,
                          })
                        }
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

      {/* Bottom Pagination Bar */}
      <PaginationBar
        currentPage={explorerPage}
        totalItemsCount={allSortedCategoryItems.length}
        onPageChange={setExplorerPage}
      />
    </div>
  );
};
