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
  ChevronDown,
  SlidersHorizontal,
  Cloud,
} from 'lucide-react';
import { COLLECTION_CATEGORIES, type CollectionCategory } from '@videogames-db/shared';
import type { CachedGamePlaylog, CachedHallOfFameItem } from '../db/offline-db.js';
import {
  useAppData,
  matchesOwnershipFilter,
  type OwnershipFilter,
} from '../context/AppDataContext.js';
import { SearchInput } from '../components/SearchInput.js';
import { GameCoverThumbnail } from '../components/GameCoverThumbnail.js';
import { PaginationBar } from '../components/PaginationBar.js';

const CATEGORY_ICONS: Record<
  CollectionCategory,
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

  const validCat = (c?: string | null): CollectionCategory => {
    if (COLLECTION_CATEGORIES.includes(c as CollectionCategory)) {
      return c as CollectionCategory;
    }
    return 'games';
  };

  const [selectedCategory, setSelectedCategory] = useState<CollectionCategory>(() =>
    validCat(initialCategory)
  );
  const [explorerQuery, setExplorerQuery] = useState('');
  const [explorerPlatformId, setExplorerPlatformId] = useState<number | ''>('');
  const [onlyCollectorsEdition, setOnlyCollectorsEdition] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [showOtherFilters, setShowOtherFilters] = useState(false);
  const [explorerGenreId, setExplorerGenreId] = useState<number | ''>('');
  const [explorerSeriesId, setExplorerSeriesId] = useState<number | ''>('');
  const [explorerDeveloperId, setExplorerDeveloperId] = useState<number | ''>('');
  const [explorerCompanyId, setExplorerCompanyId] = useState<number | ''>('');
  const [explorerMarketId, setExplorerMarketId] = useState<number | ''>('');
  const [explorerReleaseFilter, setExplorerReleaseFilter] = useState('');
  const [explorerBacklogStatus, setExplorerBacklogStatus] = useState('');
  const [explorerExtraFilter, setExplorerExtraFilter] = useState<
    '' | 'any_extra' | 'steelbook' | 'guide' | 'artbook' | 'nfc'
  >('');

  const sortedGenres = useMemo(
    () =>
      [...(lookups?.genres ?? [])].sort((a, b) =>
        collator.compare(
          locale === 'en' ? a.nameEn : a.nameEs,
          locale === 'en' ? b.nameEn : b.nameEs
        )
      ),
    [lookups?.genres, locale, collator]
  );
  const sortedSeries = useMemo(
    () => [...(lookups?.series ?? [])].sort((a, b) => collator.compare(a.name, b.name)),
    [lookups?.series, collator]
  );
  const sortedDevelopers = useMemo(
    () => [...(lookups?.developers ?? [])].sort((a, b) => collator.compare(a.name, b.name)),
    [lookups?.developers, collator]
  );
  const sortedCompanies = useMemo(
    () => [...(lookups?.companies ?? [])].sort((a, b) => collator.compare(a.name, b.name)),
    [lookups?.companies, collator]
  );
  const sortedMarkets = useMemo(
    () =>
      [...(lookups?.markets ?? [])].sort((a, b) =>
        collator.compare(
          locale === 'en' ? a.nameEn : a.nameEs,
          locale === 'en' ? b.nameEn : b.nameEs
        )
      ),
    [lookups?.markets, locale, collator]
  );

  const releaseYearOptions = useMemo(() => {
    const years = new Set<number>();
    const decades = new Set<number>();
    for (const e of gameEntries) {
      const g = lookupMaps.gameMap.get(e.gameId);
      const raw = g?.releaseDateEu || g?.releaseDateUs || g?.releaseDateJp || '';
      const m = /^(\d{4})/.exec(raw);
      if (m) {
        const yr = Number(m[1]);
        if (yr >= 1970 && yr <= 2035) {
          years.add(yr);
          decades.add(Math.floor(yr / 10) * 10);
        }
      }
    }
    return {
      decades: [...decades].sort((a, b) => b - a),
      years: [...years].sort((a, b) => b - a),
    };
  }, [gameEntries, lookupMaps.gameMap]);

  const playlogByGameId = useMemo(() => {
    const priority: Record<string, number> = {
      dropped: 0,
      to_play: 1,
      on_hold: 2,
      playing: 3,
      completed: 4,
      mastered: 5,
    };
    const map = new Map<number, CachedGamePlaylog>();
    for (const p of lookups?.playlogs ?? []) {
      const rank = priority[p.status] ?? 0;
      const prev = map.get(p.gameId);
      if (!prev || rank > (priority[prev.status] ?? 0)) {
        map.set(p.gameId, p);
      }
    }
    return map;
  }, [lookups?.playlogs]);

  const otherFiltersCount =
    (explorerGenreId ? 1 : 0) +
    (explorerSeriesId ? 1 : 0) +
    (explorerDeveloperId ? 1 : 0) +
    (explorerCompanyId ? 1 : 0) +
    (explorerMarketId ? 1 : 0) +
    (explorerReleaseFilter ? 1 : 0) +
    (explorerBacklogStatus ? 1 : 0) +
    (explorerExtraFilter ? 1 : 0);

  const activeFiltersCount =
    (explorerPlatformId ? 1 : 0) +
    (ownershipFilter !== 'physical' ? 1 : 0) +
    (onlyCollectorsEdition ? 1 : 0) +
    otherFiltersCount;

  const clearOtherFilters = () => {
    setExplorerGenreId('');
    setExplorerSeriesId('');
    setExplorerDeveloperId('');
    setExplorerCompanyId('');
    setExplorerMarketId('');
    setExplorerReleaseFilter('');
    setExplorerBacklogStatus('');
    setExplorerExtraFilter('');
  };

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
    explorerGenreId,
    explorerSeriesId,
    explorerDeveloperId,
    explorerCompanyId,
    explorerMarketId,
    explorerReleaseFilter,
    explorerBacklogStatus,
    explorerExtraFilter,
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
      if (explorerGenreId) {
        const target = Number(explorerGenreId);
        filtered = filtered.filter((item) => item.game?.genreId === target);
      }
      if (explorerSeriesId) {
        const target = Number(explorerSeriesId);
        filtered = filtered.filter((item) => item.game?.seriesId === target);
      }
      if (explorerDeveloperId) {
        const target = Number(explorerDeveloperId);
        filtered = filtered.filter((item) => item.game?.developerId === target);
      }
      if (explorerCompanyId) {
        const target = Number(explorerCompanyId);
        filtered = filtered.filter((item) => item.game?.companyId === target);
      }
      if (explorerMarketId) {
        const target = Number(explorerMarketId);
        filtered = filtered.filter((item) => item.marketId === target);
      }
      if (explorerReleaseFilter) {
        if (explorerReleaseFilter.startsWith('decade:')) {
          const dec = Number(explorerReleaseFilter.slice(7));
          filtered = filtered.filter((item) => {
            const raw =
              item.game?.releaseDateEu ||
              item.game?.releaseDateUs ||
              item.game?.releaseDateJp ||
              '';
            const m = /^(\d{4})/.exec(raw);
            if (!m) return false;
            const yr = Number(m[1]);
            return yr >= dec && yr < dec + 10;
          });
        } else if (explorerReleaseFilter.startsWith('year:')) {
          const yrPrefix = explorerReleaseFilter.slice(5);
          filtered = filtered.filter((item) => {
            const raw =
              item.game?.releaseDateEu ||
              item.game?.releaseDateUs ||
              item.game?.releaseDateJp ||
              '';
            return raw.startsWith(yrPrefix);
          });
        }
      }
      if (explorerBacklogStatus) {
        if (explorerBacklogStatus === 'none') {
          filtered = filtered.filter((item) => !playlogByGameId.has(item.gameId));
        } else {
          filtered = filtered.filter(
            (item) => playlogByGameId.get(item.gameId)?.status === explorerBacklogStatus
          );
        }
      }
      if (explorerExtraFilter) {
        filtered = filtered.filter((item) => {
          const anc = lookups?.ancillaryCountsByGame?.[item.gameId];
          if (!anc) return false;
          if (explorerExtraFilter === 'steelbook') return anc.steelbooks > 0;
          if (explorerExtraFilter === 'guide') return anc.guides > 0;
          if (explorerExtraFilter === 'artbook') return anc.artbooks > 0;
          if (explorerExtraFilter === 'nfc') return anc.nfcFigures > 0;
          return anc.steelbooks + anc.guides + anc.artbooks + anc.nfcFigures > 0;
        });
      }
    }
    return sortItemsClientSide(filtered, sortBy, sortDir);
  }, [
    categoryItems,
    selectedCategory,
    ownershipFilter,
    onlyCollectorsEdition,
    explorerGenreId,
    explorerSeriesId,
    explorerDeveloperId,
    explorerCompanyId,
    explorerMarketId,
    explorerReleaseFilter,
    explorerBacklogStatus,
    explorerExtraFilter,
    playlogByGameId,
    lookups?.ancillaryCountsByGame,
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
        {COLLECTION_CATEGORIES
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
      <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        {/* Search + Actions */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <SearchInput
            value={explorerQuery}
            onChange={setExplorerQuery}
            placeholder={t('storeMode.searchPlaceholder')}
            className="relative min-w-0 flex-1"
            inputClassName="w-full rounded-xl border border-slate-700 bg-slate-950/90 pl-10 pr-9 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
          />
          <div className="grid grid-cols-3 gap-2.5 sm:flex sm:shrink-0 sm:items-center">
            {selectedCategory === 'games' ? (
              <button
                type="button"
                aria-expanded={showFilters}
                onClick={() => setShowFilters((prev) => !prev)}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition ${
                  showFilters || activeFiltersCount > 0
                    ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-200 hover:bg-indigo-500/25'
                    : 'border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4 text-indigo-400" />
                <span>{t('storeMode.filtersBtn')}</span>
                {activeFiltersCount > 0 && (
                  <span className="rounded-full bg-indigo-500 px-1.5 py-0.2 text-[10px] font-bold text-white">
                    {activeFiltersCount}
                  </span>
                )}
              </button>
            ) : (
              ['platforms', 'controllers', 'accessories', 'steelbooks'].includes(
                selectedCategory
              ) && (
                <select
                  value={explorerPlatformId}
                  onChange={(e) =>
                    setExplorerPlatformId(e.target.value ? Number(e.target.value) : '')
                  }
                  className="min-w-0 max-w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none sm:w-56"
                >
                  <option value="">{t('storeMode.allPlatforms')}</option>
                  {lookups?.platforms.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.abbreviation} — {p.name}
                    </option>
                  ))}
                </select>
              )
            )}
            <button
              type="button"
              onClick={() =>
                openCollectionModal({
                  mode: 'collection-item',
                  category: selectedCategory,
                })
              }
              className="col-span-2 flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-indigo-600 px-3.5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span className="truncate">{t('forms.addCollectionItem')}</span>
            </button>
          </div>
        </div>

        {/* Collapsible Filter Panel (Games) */}
        {selectedCategory === 'games' && showFilters && (
          <div className="space-y-2.5 rounded-xl border border-slate-800/90 bg-slate-950/60 p-3">
            {/* Level 1: Primary Filters (symmetric 2x2 grid on mobile, 4-col on lg) */}
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              <select
                value={explorerPlatformId}
                onChange={(e) =>
                  setExplorerPlatformId(e.target.value ? Number(e.target.value) : '')
                }
                className="min-w-0 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="">{t('storeMode.allPlatforms')}</option>
                {lookups?.platforms.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.abbreviation} — {p.name}
                  </option>
                ))}
              </select>
              <select
                value={ownershipFilter}
                onChange={(e) => {
                  setOwnershipFilter(e.target.value as OwnershipFilter);
                  setExplorerPage(1);
                }}
                className="min-w-0 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="physical">{t('toggles.ownershipFilter.physical')}</option>
                <option value="owned">{t('toggles.ownershipFilter.owned')}</option>
                <option value="all">{t('toggles.ownershipFilter.all')}</option>
                <option value="digital_and_sub">{t('toggles.ownershipFilter.digital_and_sub')}</option>
                <option value="digital">{t('toggles.ownershipFilter.digital')}</option>
              </select>
              <button
                type="button"
                onClick={() => setOnlyCollectorsEdition((v) => !v)}
                className={`w-full truncate rounded-xl border px-3 py-2.5 text-sm font-medium transition ${
                  onlyCollectorsEdition
                    ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                    : 'border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800 hover:text-white'
                }`}
              >
                ★ {onlyCollectorsEdition ? t('fields.onlyCollectors') : t('fields.allEditions')}
              </button>
              <button
                type="button"
                aria-expanded={showOtherFilters}
                onClick={() => setShowOtherFilters((prev) => !prev)}
                className={`flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-sm font-semibold shadow-sm transition ${
                  showOtherFilters || otherFiltersCount > 0
                    ? 'border-indigo-500/60 bg-indigo-500/20 text-indigo-100 hover:bg-indigo-500/30'
                    : 'border-indigo-500/30 bg-slate-800/80 text-slate-100 hover:border-indigo-500/50 hover:bg-slate-800'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                <span className="truncate">{t('storeMode.otherFiltersBtn')}</span>
                {otherFiltersCount > 0 && (
                  <span className="shrink-0 rounded-full bg-indigo-500 px-1.5 py-0.2 text-[10px] font-bold text-white">
                    {otherFiltersCount}
                  </span>
                )}
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-indigo-300 transition-transform ${showOtherFilters ? 'rotate-180' : ''}`}
                />
              </button>
            </div>

            {/* Level 2: Other Filters */}
            {showOtherFilters && (
              <div className="space-y-2.5 border-t border-slate-800/80 pt-2.5">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                <select
                  value={explorerGenreId}
                  onChange={(e) => setExplorerGenreId(e.target.value ? Number(e.target.value) : '')}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">{t('storeMode.allGenres')}</option>
                  {sortedGenres.map((g) => (
                    <option key={g.id} value={g.id}>
                      {locale === 'en' ? g.nameEn : g.nameEs}
                    </option>
                  ))}
                </select>
                <select
                  value={explorerSeriesId}
                  onChange={(e) => setExplorerSeriesId(e.target.value ? Number(e.target.value) : '')}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">{t('storeMode.allSeries')}</option>
                  {sortedSeries.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <select
                  value={explorerBacklogStatus}
                  onChange={(e) => setExplorerBacklogStatus(e.target.value)}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">{t('storeMode.backlogStatusAll')}</option>
                  <option value="to_play">{t('backlog.statuses.to_play')}</option>
                  <option value="playing">{t('backlog.statuses.playing')}</option>
                  <option value="completed">{t('backlog.statuses.completed')}</option>
                  <option value="mastered">{t('backlog.statuses.mastered')}</option>
                  <option value="on_hold">{t('backlog.statuses.on_hold')}</option>
                  <option value="dropped">{t('backlog.statuses.dropped')}</option>
                  <option value="none">{t('storeMode.backlogStatusNone')}</option>
                </select>
                <select
                  value={explorerDeveloperId}
                  onChange={(e) =>
                    setExplorerDeveloperId(e.target.value ? Number(e.target.value) : '')
                  }
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">{t('storeMode.allDevelopers')}</option>
                  {sortedDevelopers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <select
                  value={explorerCompanyId}
                  onChange={(e) => setExplorerCompanyId(e.target.value ? Number(e.target.value) : '')}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">{t('storeMode.allPublishers')}</option>
                  {sortedCompanies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={explorerReleaseFilter}
                  onChange={(e) => setExplorerReleaseFilter(e.target.value)}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">{t('storeMode.allYears')}</option>
                  <optgroup label={t('storeMode.decadesLabel')}>
                    {releaseYearOptions.decades.map((dec) => (
                      <option key={dec} value={`decade:${dec}`}>
                        {t('storeMode.decadeOption', { decade: dec })}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={t('storeMode.yearsLabel')}>
                    {releaseYearOptions.years.map((yr) => (
                      <option key={yr} value={`year:${yr}`}>
                        {yr}
                      </option>
                    ))}
                  </optgroup>
                </select>
                <select
                  value={explorerMarketId}
                  onChange={(e) => setExplorerMarketId(e.target.value ? Number(e.target.value) : '')}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">{t('storeMode.allMarkets')}</option>
                  {sortedMarkets.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.code} — {locale === 'en' ? m.nameEn : m.nameEs}
                    </option>
                  ))}
                </select>
                <select
                  value={explorerExtraFilter}
                  onChange={(e) =>
                    setExplorerExtraFilter(
                      e.target.value as
                        | ''
                        | 'any_extra'
                        | 'steelbook'
                        | 'guide'
                        | 'artbook'
                        | 'nfc'
                    )
                  }
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">{t('storeMode.extrasAll')}</option>
                  <option value="any_extra">{t('storeMode.extrasAny')}</option>
                  <option value="steelbook">{t('storeMode.extrasSteelbook')}</option>
                  <option value="guide">{t('storeMode.extrasGuide')}</option>
                  <option value="artbook">{t('storeMode.extrasArtbook')}</option>
                  <option value="nfc">{t('storeMode.extrasNfc')}</option>
                </select>
                </div>
                {otherFiltersCount > 0 && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={clearOtherFilters}
                      className="text-xs font-medium text-indigo-300 hover:text-indigo-200 hover:underline"
                    >
                      {t('storeMode.clearFilters')}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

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
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                              (item.ownershipType ?? 'physical') === 'subscription'
                                ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                                : (item.ownershipType ?? 'physical') === 'digital'
                                ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
                                : 'border-slate-700 bg-slate-800/70 text-slate-300'
                            }`}
                          >
                            {item.ownershipType === 'digital' && (
                              <Cloud className="h-3 w-3 shrink-0" />
                            )}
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

                  <td className="px-4 py-3 font-mono text-slate-300">
                    {formatDate(item.purchaseDate)}
                  </td>
                  <td className="px-4 py-3 text-slate-300">{item.store?.name ?? '—'}</td>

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
