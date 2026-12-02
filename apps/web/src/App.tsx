import React, { useEffect, useState, useMemo, useCallback, useDeferredValue, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Search,
  Barcode,
  Eye,
  EyeOff,
  Users,
  Wifi,
  WifiOff,
  RefreshCw,
  Gamepad2,
  Layers,
  BarChart3,
  Globe,
  Plus,
  Share2,
  Edit3,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Calendar,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  X,
  Image as ImageIcon,
  Trophy,
  Star,
  Clock,
  GripVertical,
  ArrowUpToLine,
} from 'lucide-react';
import {
  COLLECTION_CATEGORIES,
  PLAYLOG_STATUSES,
  type CollectionCategory,
  type PlaylogStatus,
} from '@videogames-db/shared';
import {
  offlineDb,
  syncSnapshotFromServer,
  type CachedCatalogGame,
  type CachedGameEntry,
  type CachedLookupBundle,
  type CachedGamePlaylog,
} from './db/offline-db.js';
import { BarcodeScannerModal } from './components/BarcodeScannerModal.js';
import { CollectionItemFormModal } from './components/CollectionItemFormModal.js';
import { PlaylogFormModal } from './components/PlaylogFormModal.js';
import { SearchInput } from './components/SearchInput.js';
import {
  CatalogEntityEditModal,
  type EditableCatalogEntityType,
} from './components/CatalogEntityEditModal.js';
import { GameCoverThumbnail } from './components/GameCoverThumbnail.js';
import {
  getPlatformBadgeStyle,
  getPlatformDotColor,
  getConditionBadgeStyle,
  getConditionDotColor,
  getMarketBadgeStyle,
} from './utils/badges.js';

type ActiveTab = 'store' | 'explorer' | 'backlog' | 'catalog' | 'analytics' | 'public';
type CatalogSubTab =
  | 'games'
  | 'platforms'
  | 'stores'
  | 'nfcTypes'
  | 'nfcSeries'
  | 'series'
  | 'companies'
  | 'developers'
  | 'genres';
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

export const App: React.FC = () => {
  const { t, i18n } = useTranslation();
  const locale: 'es' | 'en' = i18n.language === 'en' ? 'en' : 'es';
  const collator = useMemo(
    () => new Intl.Collator(locale, { sensitivity: 'base' }),
    [locale]
  );

  const [activeTab, setActiveTab] = useState<ActiveTab>('store');
  const [hidePrices, setHidePrices] = useState<boolean>(false);
  const [includeFamily, setIncludeFamily] = useState<boolean>(true);
  const [showDigital, setShowDigital] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [syncing, setSyncing] = useState<boolean>(false);

  // Offline IndexedDB cached state
  const [catalogGames, setCatalogGames] = useState<CachedCatalogGame[]>([]);
  const [gameEntries, setGameEntries] = useState<CachedGameEntry[]>([]);
  const [lookups, setLookups] = useState<CachedLookupBundle | null>(null);
  const [pendingMutationsCount, setPendingMutationsCount] = useState<number>(0);

  // Store Mode (Quick Check) filters & sorting
  const [storeQuery, setStoreQuery] = useState<string>('');
  const deferredStoreQuery = useDeferredValue(storeQuery);
  const [storePlatformId, setStorePlatformId] = useState<number | ''>('');
  const [storeSortBy, setStoreSortBy] = useState<'title' | 'launchDate' | 'lastBought'>('lastBought');
  const [storeSortDir, setStoreSortDir] = useState<'asc' | 'desc'>('desc');
  const [scannerOpen, setScannerOpen] = useState<boolean>(false);

  // Collection Explorer (9 categories + wishlist)
  const [selectedCategory, setSelectedCategory] = useState<CollectionCategory | 'wishlist'>('games');
  const [explorerQuery, setExplorerQuery] = useState<string>('');
  const deferredExplorerQuery = useDeferredValue(explorerQuery);
  const [explorerPlatformId, setExplorerPlatformId] = useState<number | ''>('');
  const [onlyCollectorsEdition, setOnlyCollectorsEdition] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<ExplorerSortField>('purchaseDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [categoryItems, setCategoryItems] = useState<any[]>([]);
  const [categoryTotal, setCategoryTotal] = useState<number>(0);

  // Pagination state (shared page size 25 / 50 / 100, default 50)
  const [pageSize, setPageSize] = useState<number>(50);
  const [explorerPage, setExplorerPage] = useState<number>(1);
  const [catalogPage, setCatalogPage] = useState<number>(1);

  // Analytics state
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);

  // Public Profile Showcase state
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [publicProfileData, setPublicProfileData] = useState<any>(null);

  // Modals
  const [formModalOpen, setFormModalOpen] = useState<boolean>(false);
  const [formMode, setFormMode] = useState<'collection-item' | 'catalog-game' | 'game-override'>('collection-item');
  const [selectedGameForModal, setSelectedGameForModal] = useState<CachedCatalogGame | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [editingCollectionItem, setEditingCollectionItem] = useState<any | null>(null);

  // Catalog & Platforms Explorer state
  const [catalogSubTab, setCatalogSubTab] = useState<CatalogSubTab>('games');
  const [catalogQuery, setCatalogQuery] = useState<string>('');
  const deferredCatalogQuery = useDeferredValue(catalogQuery);
  const [catalogPlatformFilter, setCatalogPlatformFilter] = useState<number | ''>('');
  const [catalogSortBy, setCatalogSortBy] = useState<string>('name');
  const [catalogSortDir, setCatalogSortDir] = useState<'asc' | 'desc'>('asc');
  const [newCatalogName, setNewCatalogName] = useState<string>('');
  const [newCatalogNameEn, setNewCatalogNameEn] = useState<string>('');
  const [newCatalogCode, setNewCatalogCode] = useState<string>('');
  const [newCatalogUrl, setNewCatalogUrl] = useState<string>('');
  const [newCatalogCompanyId, setNewCatalogCompanyId] = useState<number | ''>('');
  const [newCatalogDeveloperId, setNewCatalogDeveloperId] = useState<number | ''>('');
  const [newCatalogNfcTypeId, setNewCatalogNfcTypeId] = useState<number | ''>('');
  const [editingCatalogEntityType, setEditingCatalogEntityType] =
    useState<EditableCatalogEntityType | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [editingCatalogEntity, setEditingCatalogEntity] = useState<any | null>(null);
  const [catalogModalOpen, setCatalogModalOpen] = useState<boolean>(false);

  // Cover Art Lightbox & Auto-Resolver state
  const [lightboxCover, setLightboxCover] = useState<{ url: string; title: string } | null>(null);
  const [batchFetchingCovers, setBatchFetchingCovers] = useState<boolean>(false);
  const [batchScanProgress, setBatchScanProgress] = useState<{ scanned: number; total: number } | null>(null);
  const attemptedCoverIdsRef = useRef<Set<number>>(new Set());
  const batchStopRef = useRef<boolean>(false);

  // Backlog & Playthrough Tracker state
  const [playlogStatusFilter, setPlaylogStatusFilter] = useState<PlaylogStatus | 'all'>('all');
  const [playlogQuery, setPlaylogQuery] = useState<string>('');
  const deferredPlaylogQuery = useDeferredValue(playlogQuery);
  const [playlogPlatformId, setPlaylogPlatformId] = useState<number | ''>('');
  const [playlogSortBy, setPlaylogSortBy] = useState<
    'manual' | 'title' | 'status' | 'platform' | 'startedDate' | 'finishedDate' | 'hoursPlayed' | 'score'
  >('startedDate');
  const [playlogSortDir, setPlaylogSortDir] = useState<'asc' | 'desc'>('desc');
  const [playlogPage, setPlaylogPage] = useState<number>(1);
  const [draggingPlaylogId, setDraggingPlaylogId] = useState<number | null>(null);
  const [playlogModalOpen, setPlaylogModalOpen] = useState<boolean>(false);
  const [editingPlaylog, setEditingPlaylog] = useState<CachedGamePlaylog | null>(null);
  const [preselectedGameForPlaylog, setPreselectedGameForPlaylog] =
    useState<CachedCatalogGame | null>(null);

  const loadFromIndexedDb = useCallback(async () => {
    const [games, entries, bundle, queueCount] = await Promise.all([
      offlineDb.catalogGames.toArray(),
      offlineDb.gameEntries.toArray(),
      offlineDb.lookupBundles.get('current'),
      offlineDb.mutationQueue.count(),
    ]);
    setCatalogGames(games);
    setGameEntries(entries);
    if (bundle) setLookups(bundle);
    setPendingMutationsCount(queueCount);
  }, []);

  const handleSync = useCallback(async () => {
    setSyncing(true);
    try {
      await syncSnapshotFromServer(locale);
      await loadFromIndexedDb();
    } catch {
      await loadFromIndexedDb();
    } finally {
      setSyncing(false);
    }
  }, [locale, loadFromIndexedDb]);

  useEffect(() => {
    loadFromIndexedDb().then(() => {
      handleSync();
    });
    const onOnline = () => {
      setIsOnline(true);
      handleSync();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [handleSync, loadFromIndexedDb]);

  // Helper to sort items client-side (used for offline fallback or instant resort)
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
          if (ca === null && cb === null) {
            const la = a.languageRaw ?? '';
            const lb = b.languageRaw ?? '';
            if (!la && !lb) return 0;
            if (!la) return 1;
            if (!lb) return -1;
            return la.localeCompare(lb, locale) * mult;
          }
          if (ca === null) return 1;
          if (cb === null) return -1;
          if (ca !== cb) return (ca - cb) * mult;
          return getLabel(a).localeCompare(getLabel(b), locale, { sensitivity: 'base' });
        }
        if (field === 'price') {
          const pa = a.price ?? a.targetPrice ?? null;
          const pb = b.price ?? b.targetPrice ?? null;
          if (pa === null && pb === null) return 0;
          if (pa === null) return 1;
          if (pb === null) return -1;
          const diff = (Number(pa) - Number(pb)) * mult;
          return diff !== 0
            ? diff
            : getLabel(a).localeCompare(getLabel(b), locale, { sensitivity: 'base' });
        }
        return 0;
      });
    },
    [locale]
  );

  // Pre-computed O(1) lookup Maps shared across all tabs to avoid recreating Maps on every render
  const lookupMaps = useMemo(() => {
    return {
      gameMap: new Map(catalogGames.map((g) => [g.id, g])),
      platMap: new Map((lookups?.platforms ?? []).map((p) => [p.id, p])),
      condMap: new Map((lookups?.conditions ?? []).map((c) => [c.id, c])),
      mktMap: new Map((lookups?.markets ?? []).map((m) => [m.id, m])),
      stMap: new Map((lookups?.stores ?? []).map((s) => [s.id, s])),
      seriesMap: new Map((lookups?.series ?? []).map((s) => [s.id, s])),
      compMap: new Map((lookups?.companies ?? []).map((c) => [c.id, c])),
      devMap: new Map((lookups?.developers ?? []).map((d) => [d.id, d])),
      genreMap: new Map((lookups?.genres ?? []).map((g) => [g.id, g])),
      nfcTypeMap: new Map((lookups?.nfcFigureTypes ?? []).map((nt) => [nt.id, nt])),
      nfcSeriesMap: new Map((lookups?.nfcFigureSeries ?? []).map((ns) => [ns.id, ns])),
    };
  }, [catalogGames, lookups]);

  // Reset pagination to page 1 whenever filters or active category/sub-tab change
  useEffect(() => {
    setExplorerPage(1);
  }, [
    selectedCategory,
    deferredExplorerQuery,
    explorerPlatformId,
    onlyCollectorsEdition,
    includeFamily,
    sortBy,
    sortDir,
    pageSize,
  ]);

  useEffect(() => {
    setCatalogPage(1);
  }, [catalogSubTab, deferredCatalogQuery, catalogPlatformFilter, catalogSortBy, catalogSortDir, pageSize]);

  // Load selected category items in Explorer tab — uses 0ms local memory cache first!
  const fetchCategoryItems = useCallback(async () => {
    const q = deferredExplorerQuery.trim().toLowerCase();
    const {
      gameMap,
      platMap,
      condMap,
      mktMap,
      stMap,
      nfcTypeMap,
      nfcSeriesMap,
    } = lookupMaps;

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
      setCategoryTotal(enriched.length);
      setCategoryItems(enriched);
      return;
    }

    const cachedRaw = lookups?.otherCategories?.[selectedCategory];
    if (cachedRaw) {
      let list = [...cachedRaw];
      if (!includeFamily && selectedCategory === 'nfc-figures') {
        list = list.filter((r) => !r.isFamilyShared);
      }
      if (
        explorerPlatformId &&
        ['platforms', 'controllers', 'accessories', 'steelbooks'].includes(selectedCategory)
      ) {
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
          const label = (
            item.title ??
            item.name ??
            item.description ??
            item.game?.title ??
            item.platform?.name ??
            ''
          )
            .toString()
            .toLowerCase();
          const notes = (item.notes ?? item.details ?? '').toString().toLowerCase();
          return label.includes(q) || notes.includes(q);
        });
      setCategoryTotal(enriched.length);
      setCategoryItems(enriched);
      return;
    }

    // Fallback to API request only if local snapshot hasn't populated otherCategories yet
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
        setCategoryTotal(data.total ?? 0);
      }
    } catch {
      // Ignore offline error
    }
  }, [
    selectedCategory,
    locale,
    includeFamily,
    deferredExplorerQuery,
    explorerPlatformId,
    gameEntries,
    lookups,
    lookupMaps,
  ]);

  // Reactive client-side sorting, Digital filter & Collector's Edition filtering across the FULL category
  const allSortedCategoryItems = useMemo(() => {
    let filtered = categoryItems;
    if (selectedCategory === 'games') {
      if (!showDigital) {
        filtered = filtered.filter((item) => (item.ownershipType ?? 'physical') === 'physical');
      }
      if (onlyCollectorsEdition) {
        filtered = filtered.filter((item) => Boolean(item.isSpecialEdition));
      }
    }
    return sortItemsClientSide(filtered, sortBy, sortDir);
  }, [
    categoryItems,
    selectedCategory,
    showDigital,
    onlyCollectorsEdition,
    sortItemsClientSide,
    sortBy,
    sortDir,
  ]);

  // Paginated slice (default 50 rows) so only 50 DOM rows are mounted at any time!
  const sortedCategoryItems = useMemo(() => {
    const start = (explorerPage - 1) * pageSize;
    return allSortedCategoryItems.slice(start, start + pageSize);
  }, [allSortedCategoryItems, explorerPage, pageSize]);

  useEffect(() => {
    if (activeTab === 'explorer') {
      fetchCategoryItems();
    } else if (activeTab === 'analytics') {
      fetch(`/api/v1/analytics/summary?includeFamily=${includeFamily}`)
        .then((r) => r.json())
        .then((data) => setAnalytics(data))
        .catch(() => {});
    } else if (activeTab === 'public') {
      fetch(`/api/v1/public/u/mmira?locale=${locale}`)
        .then((r) => r.json())
        .then((data) => setPublicProfileData(data))
        .catch(() => {});
    }
  }, [activeTab, fetchCategoryItems, includeFamily, locale, catalogGames]);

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

  // Instant Offline-First Quick Check Search & Sort (runs directly against IndexedDB cached arrays in <5ms)
  const storeResults = useMemo(() => {
    const q = deferredStoreQuery.trim().toLowerCase();
    const { platMap, condMap, mktMap, stMap, seriesMap } = lookupMaps;

    const entriesByGame = new Map<number, CachedGameEntry[]>();
    const latestPurchaseByGame = new Map<number, string>();
    for (const e of gameEntries) {
      if (!includeFamily && e.isFamilyShared) continue;
      if (!showDigital && (e.ownershipType ?? 'physical') !== 'physical') continue;
      const list = entriesByGame.get(e.gameId) ?? [];
      list.push(e);
      entriesByGame.set(e.gameId, list);
      if (e.purchaseDate) {
        const prev = latestPurchaseByGame.get(e.gameId) ?? '';
        if (e.purchaseDate > prev) {
          latestPurchaseByGame.set(e.gameId, e.purchaseDate);
        }
      }
    }

    let candidateGames = catalogGames;
    if (q) {
      candidateGames = candidateGames.filter((g) => {
        const displayTitle = g.localizedTitles?.[locale] ?? g.title;
        const seriesName = g.seriesId ? seriesMap.get(g.seriesId)?.name ?? '' : '';
        return (
          displayTitle.toLowerCase().includes(q) ||
          g.title.toLowerCase().includes(q) ||
          g.canonicalTitle.toLowerCase().includes(q) ||
          (g.shortCode?.toLowerCase().includes(q) ?? false) ||
          (g.localizedTitles?.es?.toLowerCase().includes(q) ?? false) ||
          (g.localizedTitles?.en?.toLowerCase().includes(q) ?? false) ||
          (g.localizedTitles?.ja?.toLowerCase().includes(q) ?? false) ||
          seriesName.toLowerCase().includes(q)
        );
      });
    }
    if (storePlatformId) {
      candidateGames = candidateGames.filter((g) => {
        const copies = entriesByGame.get(g.id) ?? [];
        return (
          g.originalPlatformId === Number(storePlatformId) ||
          copies.some((c) => c.platformId === Number(storePlatformId))
        );
      });
    }

    const mult = storeSortDir === 'desc' ? -1 : 1;
    const sortedCandidates = [...candidateGames].sort((a, b) => {
      const titleA = a.localizedTitles?.[locale] ?? a.title;
      const titleB = b.localizedTitles?.[locale] ?? b.title;

      if (storeSortBy === 'launchDate') {
        const da = a.releaseDateEu || a.releaseDateUs || a.releaseDateJp || '';
        const db = b.releaseDateEu || b.releaseDateUs || b.releaseDateJp || '';
        if (!da && !db) return collator.compare(titleA, titleB);
        if (!da) return 1;
        if (!db) return -1;
        const cmp = da.localeCompare(db) * mult;
        return cmp !== 0 ? cmp : collator.compare(titleA, titleB);
      }

      if (storeSortBy === 'lastBought') {
        const pa = latestPurchaseByGame.get(a.id) ?? '';
        const pb = latestPurchaseByGame.get(b.id) ?? '';
        if (!pa && !pb) return collator.compare(titleA, titleB);
        if (!pa) return 1;
        if (!pb) return -1;
        const cmp = pa.localeCompare(pb) * mult;
        return cmp !== 0 ? cmp : collator.compare(titleA, titleB);
      }

      return collator.compare(titleA, titleB) * mult;
    });

    return sortedCandidates.slice(0, 24).map((game) => {
      const allCopies = entriesByGame.get(game.id) ?? [];
      const visibleCopies = includeFamily
        ? allCopies
        : allCopies.filter((c) => !c.isFamilyShared);

      const targetPlat = storePlatformId ? Number(storePlatformId) : null;
      const ownedOnTarget = targetPlat
        ? visibleCopies.some((c) => c.platformId === targetPlat && !c.isFamilyShared)
        : visibleCopies.some((c) => !c.isFamilyShared);
      const ownedOtherPlat = targetPlat
        ? visibleCopies.some((c) => c.platformId !== targetPlat && !c.isFamilyShared)
        : false;
      const hasFamilyCopy = allCopies.some((c) => c.isFamilyShared);
      const onWishlist = lookups?.wishlistGameIds?.includes(game.id) ?? false;

      let status:
        | 'OWNED_ON_PLATFORM'
        | 'OWNED_OTHER_PLATFORM'
        | 'FAMILY_ONLY'
        | 'ON_WISHLIST'
        | 'NOT_OWNED' = 'NOT_OWNED';

      if (ownedOnTarget) status = 'OWNED_ON_PLATFORM';
      else if (ownedOtherPlat) status = 'OWNED_OTHER_PLATFORM';
      else if (hasFamilyCopy) status = 'FAMILY_ONLY';
      else if (onWishlist) status = 'ON_WISHLIST';

      const ancillary = lookups?.ancillaryCountsByGame?.[game.id] ?? {
        steelbooks: 0,
        guides: 0,
        artbooks: 0,
        nfcFigures: 0,
      };

      return {
        game,
        displayTitle: game.localizedTitles?.[locale] ?? game.title,
        originalPlatform: game.originalPlatformId ? platMap.get(game.originalPlatformId) : null,
        seriesName: game.seriesId ? seriesMap.get(game.seriesId)?.name : null,
        status,
        ancillary,
        copies: visibleCopies.map((c) => ({
          ...c,
          platform: c.platformId ? platMap.get(c.platformId) : null,
          condition: c.conditionId ? condMap.get(c.conditionId) : null,
          market: c.marketId ? mktMap.get(c.marketId) : null,
          store: c.storeId ? stMap.get(c.storeId) : null,
        })),
      };
    });
  }, [
    catalogGames,
    gameEntries,
    lookups,
    lookupMaps,
    deferredStoreQuery,
    storePlatformId,
    storeSortBy,
    storeSortDir,
    includeFamily,
    showDigital,
    locale,
  ]);

  const renderPaginationBar = (
    currentPage: number,
    totalItemsCount: number,
    onPageChange: (page: number) => void
  ) => {
    const totalPages = Math.max(1, Math.ceil(totalItemsCount / pageSize));
    const safePage = Math.min(currentPage, totalPages);
    const from = totalItemsCount === 0 ? 0 : (safePage - 1) * pageSize + 1;
    const to = Math.min(safePage * pageSize, totalItemsCount);

    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-slate-900/70 px-4 py-2.5 text-xs">
        <div className="flex items-center gap-3 text-slate-400">
          <span>
            {t('pagination.showing', {
              from,
              to,
              total: totalItemsCount,
            })}
          </span>
          <div className="flex items-center gap-1.5">
            <span className="hidden sm:inline">{t('pagination.rowsPerPage')}</span>
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => onPageChange(1)}
            className="rounded-lg border border-slate-700 bg-slate-950 p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
          >
            <ChevronsLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
            className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t('pagination.prev')}</span>
          </button>
          <span className="px-2.5 font-semibold text-white">
            {t('pagination.pageOf', { page: safePage, totalPages })}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
            className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
          >
            <span className="hidden sm:inline">{t('pagination.next')}</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(totalPages)}
            className="rounded-lg border border-slate-700 bg-slate-950 p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
          >
            <ChevronsRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  };

  const formatPrice = (val: number | null | undefined) => {
    if (hidePrices) return '••• €';
    if (val === null || val === undefined) return '—';
    return `${Number(val).toFixed(2)} €`;
  };

  const toggleLanguage = () => {
    const next = locale === 'es' ? 'en' : 'es';
    i18n.changeLanguage(next);
  };

  const renderPlatformBadge = (abbreviation?: string | null, fullName?: string | null) => {
    if (!abbreviation) return <span className="text-slate-500">—</span>;
    return (
      <span
        style={getPlatformBadgeStyle(abbreviation)}
        title={fullName ?? abbreviation}
        className="inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold tracking-tight shadow-xs"
      >
        <span
          style={{ backgroundColor: getPlatformDotColor(abbreviation) }}
          className="h-1.5 w-1.5 rounded-full"
        />
        {abbreviation}
      </span>
    );
  };

  // Helper to apply newly resolved coverUrls directly into React state and IndexedDB without a full reload
  const applyResolvedCovers = useCallback(
    async (resolved: Array<{ gameId: number; coverUrl: string }>) => {
      if (resolved.length === 0) return;
      const urlByGameId = new Map(resolved.map((r) => [r.gameId, r.coverUrl]));
      setCatalogGames((prev) =>
        prev.map((g) => (urlByGameId.has(g.id) ? { ...g, coverUrl: urlByGameId.get(g.id)! } : g))
      );
      for (const r of resolved) {
        await offlineDb.catalogGames.update(r.gameId, { coverUrl: r.coverUrl });
      }
    },
    []
  );

  // Memoized filter & sort for DB -> Videogames (reused by both table render and visible cover resolver)
  const catalogFilteredGames = useMemo(() => {
    const q = deferredCatalogQuery.trim().toLowerCase();
    const mult = catalogSortDir === 'desc' ? -1 : 1;
    const { platMap, genreMap, seriesMap } = lookupMaps;

    const filtered = catalogGames.filter((g) => {
      if (catalogPlatformFilter && g.originalPlatformId !== Number(catalogPlatformFilter)) {
        return false;
      }
      if (!q) return true;
      const displayTitle = g.localizedTitles?.[locale] ?? g.title;
      return (
        displayTitle.toLowerCase().includes(q) ||
        g.title.toLowerCase().includes(q) ||
        (g.shortCode?.toLowerCase().includes(q) ?? false)
      );
    });

    return filtered.sort((a, b) => {
      const titleA = a.localizedTitles?.[locale] ?? a.title;
      const titleB = b.localizedTitles?.[locale] ?? b.title;
      if (catalogSortBy === 'shortCode') {
        const sa = a.shortCode ?? '';
        const sb = b.shortCode ?? '';
        if (!sa && !sb) return 0;
        if (!sa) return 1;
        if (!sb) return -1;
        return collator.compare(sa, sb) * mult;
      }
      if (catalogSortBy === 'platform') {
        const pa = a.originalPlatformId ? platMap.get(a.originalPlatformId)?.abbreviation ?? '' : '';
        const pb = b.originalPlatformId ? platMap.get(b.originalPlatformId)?.abbreviation ?? '' : '';
        if (!pa && !pb) return 0;
        if (!pa) return 1;
        if (!pb) return -1;
        return collator.compare(pa, pb) * mult;
      }
      if (catalogSortBy === 'genre') {
        const ga = a.genreId
          ? (locale === 'en' ? genreMap.get(a.genreId)?.nameEn : genreMap.get(a.genreId)?.nameEs) ?? ''
          : '';
        const gb = b.genreId
          ? (locale === 'en' ? genreMap.get(b.genreId)?.nameEn : genreMap.get(b.genreId)?.nameEs) ?? ''
          : '';
        if (!ga && !gb) return 0;
        if (!ga) return 1;
        if (!gb) return -1;
        return collator.compare(ga, gb) * mult;
      }
      if (catalogSortBy === 'series') {
        const sa = a.seriesId ? seriesMap.get(a.seriesId)?.name ?? '' : '';
        const sb = b.seriesId ? seriesMap.get(b.seriesId)?.name ?? '' : '';
        if (!sa && !sb) return 0;
        if (!sa) return 1;
        if (!sb) return -1;
        return collator.compare(sa, sb) * mult;
      }
      if (catalogSortBy === 'releaseDateEu') {
        const da = a.releaseDateEu ?? '';
        const db = b.releaseDateEu ?? '';
        if (!da && !db) return 0;
        if (!da) return 1;
        if (!db) return -1;
        return da.localeCompare(db) * mult;
      }
      return collator.compare(titleA, titleB) * mult;
    });
  }, [
    catalogGames,
    deferredCatalogQuery,
    catalogPlatformFilter,
    catalogSortBy,
    catalogSortDir,
    locale,
    lookupMaps,
    collator,
  ]);

  // Automatic On-Demand Cover Resolution for games currently visible on screen
  useEffect(() => {
    if (!isOnline || catalogGames.length === 0) return;
    let visibleGameIds: number[] = [];

    if (activeTab === 'store') {
      visibleGameIds = storeResults
        .filter((r) => !r.game.coverUrl && !attemptedCoverIdsRef.current.has(r.game.id))
        .map((r) => r.game.id);
    } else if (activeTab === 'explorer' && selectedCategory === 'games') {
      visibleGameIds = sortedCategoryItems
        .filter((it) => it.game && !it.game.coverUrl && !attemptedCoverIdsRef.current.has(it.game.id))
        .map((it) => it.game.id);
    } else if (activeTab === 'catalog' && catalogSubTab === 'games') {
      const start = (catalogPage - 1) * pageSize;
      visibleGameIds = catalogFilteredGames
        .slice(start, start + pageSize)
        .filter((g) => !g.coverUrl && !attemptedCoverIdsRef.current.has(g.id))
        .map((g) => g.id);
    }

    const batch = Array.from(new Set(visibleGameIds)).slice(0, 12);
    if (batch.length === 0) return;
    for (const id of batch) attemptedCoverIdsRef.current.add(id);

    const timer = setTimeout(() => {
      fetch('/api/v1/metadata/covers/resolve-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameIds: batch }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.resolved?.length) {
            applyResolvedCovers(data.resolved);
          }
        })
        .catch(() => {});
    }, 200);

    return () => clearTimeout(timer);
  }, [
    activeTab,
    selectedCategory,
    catalogSubTab,
    catalogPage,
    pageSize,
    catalogFilteredGames,
    storeResults,
    sortedCategoryItems,
    isOnline,
    catalogGames.length,
    applyResolvedCovers,
  ]);

  // Background Batch Cover Enricher triggered from BBDD -> Videojuegos
  const toggleBatchCoverEnrichment = async () => {
    if (batchFetchingCovers) {
      batchStopRef.current = true;
      setBatchFetchingCovers(false);
      setBatchScanProgress(null);
      return;
    }
    batchStopRef.current = false;
    setBatchFetchingCovers(true);

    // Explicitly re-scan all games that still don't have a coverUrl!
    const missing = catalogGames.filter((g) => !g.coverUrl);
    setBatchScanProgress({ scanned: 0, total: missing.length });

    for (let i = 0; i < missing.length; i += 10) {
      if (batchStopRef.current) break;
      const chunkIds = missing.slice(i, i + 10).map((g) => g.id);
      for (const id of chunkIds) attemptedCoverIdsRef.current.add(id);
      try {
        const res = await fetch('/api/v1/metadata/covers/resolve-batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ gameIds: chunkIds }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.resolved?.length) {
            await applyResolvedCovers(data.resolved);
          }
        }
      } catch {
        // Keep going with the next batch even if one batch had a transient network error
      }
      setBatchScanProgress({
        scanned: Math.min(i + chunkIds.length, missing.length),
        total: missing.length,
      });
    }
    setBatchFetchingCovers(false);
    setBatchScanProgress(null);
  };

  const renderConditionBadge = (conditionId?: number | null, label?: string | null) => {
    if (!label) return <span className="text-slate-500">—</span>;
    return (
      <span
        style={getConditionBadgeStyle(conditionId)}
        className="inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold shadow-xs"
      >
        <span
          style={{ backgroundColor: getConditionDotColor(conditionId) }}
          className="h-1.5 w-1.5 rounded-full"
        />
        {label}
      </span>
    );
  };

  const renderMarketBadge = (marketCode?: string | null, marketName?: string | null) => {
    if (!marketCode) return <span className="text-slate-500">—</span>;
    return (
      <span
        style={getMarketBadgeStyle(marketCode)}
        title={marketName ?? marketCode}
        className="inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold tracking-tight shadow-xs"
      >
        {marketCode}
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-20 md:pb-8">
      {/* Top Header Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 shadow-lg shadow-indigo-600/30">
              <Gamepad2 className="h-6 w-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-white">{t('appTitle')}</h1>
                <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-[11px] font-semibold text-indigo-300">
                  {t('headerStats', { games: catalogGames.length, copies: gameEntries.length })}
                </span>
              </div>
              <p className="text-xs text-slate-400 hidden sm:block">{t('appSubtitle')}</p>
            </div>
          </div>

          {/* Global Controls: Offline Status, Family Filter, Hide Prices (Discreet Store Mode), ES/EN Language */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSync}
              className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
                isOnline
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
              }`}
            >
              {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              <span className="hidden md:inline">
                {isOnline ? t('toggles.online') : t('toggles.offline')}
              </span>
              <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} />
              {pendingMutationsCount > 0 && (
                <span className="ml-1 rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-bold text-slate-950">
                  {pendingMutationsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setIncludeFamily((v) => !v)}
              className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
                includeFamily
                  ? 'border-blue-500/40 bg-blue-500/15 text-blue-300'
                  : 'border-slate-800 bg-slate-900 text-slate-400'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>{includeFamily ? t('toggles.includeFamily') : t('toggles.personalOnly')}</span>
            </button>

            <button
              type="button"
              onClick={() => setHidePrices((v) => !v)}
              className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
                hidePrices
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  : 'border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {hidePrices ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              <span>{hidePrices ? t('toggles.showPrices') : t('toggles.hidePrices')}</span>
            </button>

            <button
              type="button"
              onClick={toggleLanguage}
              className="flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Globe className="h-3.5 w-3.5 text-indigo-400" />
              <span>{locale.toUpperCase()}</span>
            </button>
          </div>
        </div>

        {/* Desktop Navigation Bar */}
        <nav className="mx-auto hidden max-w-7xl gap-1 px-4 pb-2 md:flex">
          {(
            [
              { id: 'store', label: t('nav.storeMode'), icon: Search },
              { id: 'explorer', label: t('nav.explorer'), icon: Layers },
              { id: 'backlog', label: t('nav.backlog'), icon: Trophy },
              { id: 'catalog', label: t('nav.catalog'), icon: Sparkles },
              { id: 'analytics', label: t('nav.analytics'), icon: BarChart3 },
              { id: 'public', label: t('nav.publicProfile'), icon: Share2 },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-7xl px-4 py-5">
        {/* TAB 1: IN-STORE COMPANION ("MODO TIENDA") */}
        {activeTab === 'store' && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-indigo-950/50 via-slate-900 to-slate-900 p-4 sm:p-6 shadow-xl">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-xl font-bold text-white">{t('storeMode.title')}</h2>
                  <p className="mt-0.5 text-xs text-slate-300">{t('storeMode.subtitle')}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-600/30 hover:bg-indigo-500"
                  >
                    <Barcode className="h-4 w-4" />
                    {t('storeMode.scanBarcode')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGameForModal(null);
                      setFormMode('collection-item');
                      setFormModalOpen(true);
                    }}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-slate-700"
                  >
                    <Plus className="h-4 w-4" />
                    {t('storeMode.quickAdd')}
                  </button>
                </div>
              </div>

              {/* Search & Platform Filter Bar */}
              <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                <SearchInput
                  value={storeQuery}
                  onChange={setStoreQuery}
                  placeholder={t('storeMode.searchPlaceholder')}
                  inputClassName="w-full rounded-xl border border-slate-700 bg-slate-950/90 pl-10 pr-9 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                />
                <select
                  value={storePlatformId}
                  onChange={(e) => setStorePlatformId(e.target.value ? Number(e.target.value) : '')}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none sm:w-52"
                >
                  <option value="">{t('storeMode.allPlatforms')}</option>
                  {[...(lookups?.platforms ?? [])]
                    .sort((a, b) =>
                      a.abbreviation.localeCompare(b.abbreviation, locale, { sensitivity: 'base' })
                    )
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.abbreviation} — {p.name}
                      </option>
                    ))}
                </select>
                <div className="flex items-center gap-1.5">
                  <select
                    value={storeSortBy}
                    onChange={(e) => {
                      const val = e.target.value as 'title' | 'launchDate' | 'lastBought';
                      setStoreSortBy(val);
                      setStoreSortDir(val === 'title' ? 'asc' : 'desc');
                    }}
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none sm:w-56"
                  >
                    <option value="title">{t('storeMode.sortByTitle')}</option>
                    <option value="launchDate">{t('storeMode.sortByLaunchDate')}</option>
                    <option value="lastBought">{t('storeMode.sortByLastBought')}</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setStoreSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
                    className="rounded-xl border border-slate-700 bg-slate-950 p-2.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                    title={storeSortDir === 'asc' ? 'Asc' : 'Desc'}
                  >
                    {storeSortDir === 'asc' ? (
                      <ArrowUp className="h-4 w-4 text-indigo-400" />
                    ) : (
                      <ArrowDown className="h-4 w-4 text-indigo-400" />
                    )}
                  </button>
                </div>
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-300 select-none hover:border-slate-600">
                  <input
                    type="checkbox"
                    checked={showDigital}
                    onChange={(e) => setShowDigital(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-600 accent-indigo-500"
                  />
                  <span>{t('toggles.showDigital')}</span>
                </label>
              </div>
            </div>

            {/* Instant Ownership Cards Grid */}
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
              {storeResults.map((item) => {
                const badgeStyles: Record<string, string> = {
                  OWNED_ON_PLATFORM:
                    'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
                  OWNED_OTHER_PLATFORM:
                    'border-amber-500/40 bg-amber-500/15 text-amber-300',
                  FAMILY_ONLY: 'border-blue-500/40 bg-blue-500/15 text-blue-300',
                  ON_WISHLIST: 'border-purple-500/40 bg-purple-500/15 text-purple-300',
                  NOT_OWNED: 'border-slate-700 bg-slate-800/80 text-slate-400',
                };

                const totalAncillary =
                  item.ancillary.steelbooks +
                  item.ancillary.guides +
                  item.ancillary.artbooks +
                  item.ancillary.nfcFigures;

                const trimmedCover = item.game.coverUrl?.trim() ?? '';
                const cardBgUrl = trimmedCover
                  ? trimmedCover.startsWith('/api/')
                    ? trimmedCover
                    : `/api/v1/covers/game/${item.game.id}?u=${encodeURIComponent(trimmedCover)}`
                  : null;

                return (
                  <div
                    key={item.game.id}
                    className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-800/90 bg-slate-900/75 p-4 transition hover:border-slate-700"
                  >
                    {cardBgUrl && (
                      <>
                        <div
                          aria-hidden="true"
                          style={{
                            backgroundImage: `url("${cardBgUrl}")`,
                            backgroundSize: 'cover',
                            backgroundPosition: 'center',
                            filter: 'blur(2px)',
                            opacity: 0.66,
                          }}
                          className="pointer-events-none absolute -inset-1 z-0 scale-105 transition-opacity duration-300"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 z-0 bg-gradient-to-b from-slate-950/55 via-slate-900/65 to-slate-950/85"
                        />
                      </>
                    )}

                    <div className="relative z-10">
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                            badgeStyles[item.status]
                          }`}
                        >
                          {item.status === 'OWNED_ON_PLATFORM' ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : item.status === 'OWNED_OTHER_PLATFORM' ? (
                            <AlertTriangle className="h-3.5 w-3.5" />
                          ) : null}
                          {t(`storeMode.status.${item.status}`)}
                        </span>

                        {item.game.shortCode && (
                          <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-xs text-indigo-300">
                            {item.game.shortCode}
                          </span>
                        )}
                      </div>

                      <div className="mt-2.5 flex items-start gap-3">
                        <GameCoverThumbnail
                          gameId={item.game.id}
                          title={item.displayTitle}
                          coverUrl={item.game.coverUrl}
                          platformAbbreviation={item.originalPlatform?.abbreviation}
                          size="md"
                          onClickZoom={(url, title) => setLightboxCover({ url, title })}
                        />
                        <div className="min-w-0 flex-1">
                          <h3 className="text-base font-bold text-white leading-snug">
                            {item.displayTitle}
                          </h3>

                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                            {item.originalPlatform &&
                              renderPlatformBadge(
                                item.originalPlatform.abbreviation,
                                item.originalPlatform.name
                              )}
                            {item.seriesName && <span>• {item.seriesName}</span>}
                          </div>

                          {/* 3 Regional Release Dates (EU -> USA -> JP) */}
                          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-slate-400">
                            <span className="rounded bg-slate-950/70 px-1.5 py-0.5">
                              🇪🇺 {locale === 'en' ? 'EU' : 'UE'}: <strong className="text-slate-200">{item.game.releaseDateEu ?? '—'}</strong>
                            </span>
                            <span className="rounded bg-slate-950/70 px-1.5 py-0.5">
                              🇺🇸 USA: <strong className="text-slate-200">{item.game.releaseDateUs ?? '—'}</strong>
                            </span>
                            <span className="rounded bg-slate-950/70 px-1.5 py-0.5">
                              🇯🇵 JP: <strong className="text-slate-200">{item.game.releaseDateJp ?? '—'}</strong>
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Owned copies list */}
                      {item.copies.length > 0 && (
                        <div className="mt-3 space-y-1.5 border-t border-slate-800/80 pt-2.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            {t('storeMode.copiesOwned', { count: item.copies.length })}
                          </div>
                          {item.copies.map((copy) => (
                            <div
                              key={copy.id}
                              className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg bg-slate-950/80 px-2.5 py-1.5 text-xs"
                            >
                              <div className="flex flex-wrap items-center gap-1.5">
                                {renderPlatformBadge(
                                  copy.platform?.abbreviation,
                                  copy.platform?.name
                                )}
                                {copy.market &&
                                  renderMarketBadge(
                                    copy.market.code,
                                    locale === 'en' ? copy.market.nameEn : copy.market.nameEs
                                  )}
                                {copy.condition &&
                                  renderConditionBadge(
                                    copy.condition.id,
                                    locale === 'en'
                                      ? copy.condition.nameEn
                                      : copy.condition.nameEs
                                  )}
                                {copy.isSpecialEdition && (
                                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                                    {t('fields.specialEdition')}
                                  </span>
                                )}
                                {copy.isFamilyShared && (
                                  <span className="rounded bg-blue-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-blue-300">
                                    {t('fields.familyShared')}
                                  </span>
                                )}
                                {copy.ownershipType && copy.ownershipType !== 'physical' && (
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                      copy.ownershipType === 'subscription'
                                        ? 'bg-sky-500/20 text-sky-300'
                                        : 'bg-cyan-500/20 text-cyan-300'
                                    }`}
                                  >
                                    {t(`fields.ownershipTypes.${copy.ownershipType}`)}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono font-semibold text-emerald-400">
                                  {formatPrice(copy.price)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedCategory('games');
                                    setEditingCollectionItem(copy);
                                    setSelectedGameForModal(item.game);
                                    setFormMode('collection-item');
                                    setFormModalOpen(true);
                                  }}
                                  title={t('forms.editCollectionItem')}
                                  className="rounded-md border border-slate-700/80 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                                >
                                  <Edit3 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {totalAncillary > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-indigo-300">
                          <span className="text-slate-400">{t('storeMode.ancillary')}</span>
                          {item.ancillary.steelbooks > 0 && (
                            <span className="rounded bg-indigo-950 px-1.5 py-0.5">
                              {item.ancillary.steelbooks} Steelbook
                            </span>
                          )}
                          {item.ancillary.guides > 0 && (
                            <span className="rounded bg-indigo-950 px-1.5 py-0.5">
                              {item.ancillary.guides} Guía
                            </span>
                          )}
                          {item.ancillary.artbooks > 0 && (
                            <span className="rounded bg-indigo-950 px-1.5 py-0.5">
                              {item.ancillary.artbooks} Artbook
                            </span>
                          )}
                          {item.ancillary.nfcFigures > 0 && (
                            <span className="rounded bg-indigo-950 px-1.5 py-0.5">
                              {item.ancillary.nfcFigures} NFC
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Card Quick Actions */}
                    <div className="relative z-10 mt-3.5 flex items-center justify-between gap-2 border-t border-slate-800/80 pt-3">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedGameForModal(item.game);
                          setFormMode('collection-item');
                          setFormModalOpen(true);
                        }}
                        className="flex-1 rounded-xl bg-indigo-600/20 px-3 py-1.5 text-xs font-semibold text-indigo-300 hover:bg-indigo-600 hover:text-white transition"
                      >
                        {t('storeMode.quickAdd')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPlaylog(null);
                          setPreselectedGameForPlaylog(item.game);
                          setPlaylogModalOpen(true);
                        }}
                        title={t('backlog.addEntry')}
                        className="rounded-xl border border-slate-700 p-1.5 text-amber-400 hover:bg-slate-800 hover:text-amber-300"
                      >
                        <Trophy className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedGameForModal(item.game);
                          setFormMode('game-override');
                          setFormModalOpen(true);
                        }}
                        title={t('forms.customizeOverride')}
                        className="rounded-xl border border-slate-700 p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: COLLECTION EXPLORER (ALL 9 CATEGORIES + WISHLIST WITH SORTABLE COLUMNS & COLOR SCHEMES) */}
        {activeTab === 'explorer' && (
          <div className="space-y-4">
            {/* Category Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-2">
              {([...COLLECTION_CATEGORIES, 'wishlist'] as const).map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    selectedCategory === cat
                      ? 'bg-indigo-600 text-white shadow'
                      : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  {t(`categories.${cat}`)}
                </button>
              ))}
            </div>

            {/* Filter & Action Toolbar */}
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-1 flex-col gap-2 sm:flex-row">
                <SearchInput
                  value={explorerQuery}
                  onChange={setExplorerQuery}
                  placeholder={t('storeMode.searchPlaceholder')}
                />
                {['games', 'platforms', 'controllers', 'accessories', 'steelbooks'].includes(
                  selectedCategory
                ) && (
                  <select
                    value={explorerPlatformId}
                    onChange={(e) =>
                      setExplorerPlatformId(e.target.value ? Number(e.target.value) : '')
                    }
                    className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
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
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setOnlyCollectorsEdition((v) => !v)}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                        onlyCollectorsEdition
                          ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                          : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                      }`}
                    >
                      ★ {onlyCollectorsEdition ? t('fields.onlyCollectors') : t('fields.allEditions')}
                    </button>
                    <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-300 select-none hover:border-slate-600">
                      <input
                        type="checkbox"
                        checked={showDigital}
                        onChange={(e) => {
                          setShowDigital(e.target.checked);
                          setExplorerPage(1);
                        }}
                        className="h-3.5 w-3.5 rounded border-slate-600 accent-indigo-500"
                      />
                      <span>{t('toggles.showDigital')}</span>
                    </label>
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-slate-400">
                  Total:{' '}
                  <strong className="text-white">
                    {allSortedCategoryItems.length}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedGameForModal(null);
                    setEditingCollectionItem(null);
                    setFormMode('collection-item');
                    setFormModalOpen(true);
                  }}
                  className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  <Plus className="h-4 w-4" />
                  {t('forms.addCollectionItem')}
                </button>
              </div>
            </div>

            {/* Top Pagination Bar */}
            {renderPaginationBar(explorerPage, allSortedCategoryItems.length, setExplorerPage)}

            {/* Responsive Sortable Table tailored to each category's exact Access schema */}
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

                    {/* Artbooks & NFC Figures link to a Videojuego in addition to their own Title/Name */}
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

                    {/* NFC Figures have Type (Amiibo, Disney Infinity, LEGO Dimensions) and NFC Series */}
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

                    {/* Platform column ONLY for categories that have Plataforma (NOT emulation-consoles, guides, artbooks, or nfc-figures) */}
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

                    {/* Strategy Guides have a dedicated sortable Language (Idioma) column */}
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

                    {/* Games have Market (Mercado) and Collector's Edition (EdicionEspecial) */}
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
                        {showDigital && (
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

                    {/* Controllers & Accessories have "Incluido con consola" */}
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

                    {/* Steelbooks have "Con Juego" */}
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

                    {/* Condition column ONLY for categories that have Estado in Access (games, platforms, controllers, accessories) */}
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
                        className="group inline-flex items-center justify-end gap-1.5 font-semibold hover:text-white ml-auto"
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
                      item.game?.title ??
                      item.platform?.name ??
                      `#${item.id}`;
                    const conditionLabel =
                      item.condition?.name ??
                      (locale === 'en' ? item.condition?.nameEn : item.condition?.nameEs) ??
                      null;
                    const conditionId = item.condition?.id ?? item.conditionId ?? null;

                    return (
                      <tr key={item.id} className="hover:bg-slate-800/40">
                        <td className="px-4 py-2.5 font-medium text-white">
                          <div className="flex items-center gap-3">
                            {['games', 'steelbooks', 'guides', 'artbooks', 'nfc-figures', 'wishlist'].includes(
                              selectedCategory
                            ) && (
                              <GameCoverThumbnail
                                gameId={item.game?.id ?? item.gameId}
                                title={primaryLabel}
                                coverUrl={item.game?.coverUrl}
                                platformAbbreviation={
                                  item.platform?.abbreviation ??
                                  (item.game?.originalPlatformId
                                    ? lookupMaps.platMap.get(item.game.originalPlatformId)?.abbreviation
                                    : null)
                                }
                                size="sm"
                                onClickZoom={(url, title) => setLightboxCover({ url, title })}
                              />
                            )}
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span>{primaryLabel}</span>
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
                                <span className="rounded border border-purple-500/30 bg-purple-500/15 px-2 py-0.5 text-[11px] font-semibold text-purple-300">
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
                            {showDigital && (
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
                              {item.purchaseDate ?? '—'}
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
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCollectionItem(item);
                              setSelectedGameForModal(item.game ?? null);
                              setFormMode('collection-item');
                              setFormModalOpen(true);
                            }}
                            className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Bottom Pagination Bar */}
            {renderPaginationBar(explorerPage, allSortedCategoryItems.length, setExplorerPage)}
          </div>
        )}

        {/* TAB 2B: BACKLOG & PLAYTHROUGH TRACKER (PLAYED, PLAYING, TO PLAY, DATES, SCORE, COMMENTS) */}
        {activeTab === 'backlog' && (() => {
          const allPlaylogs = lookups?.playlogs ?? [];
          const { gameMap, platMap } = lookupMaps;
          const q = deferredPlaylogQuery.trim().toLowerCase();
          const mult = playlogSortDir === 'desc' ? -1 : 1;

          const statusOrder: Record<PlaylogStatus, number> = {
            playing: 1,
            to_play: 2,
            on_hold: 3,
            completed: 4,
            mastered: 5,
            dropped: 6,
          };

          const statusBadgeStyles: Record<PlaylogStatus, string> = {
            to_play: 'border-slate-600/60 bg-slate-800/80 text-slate-300',
            playing: 'border-indigo-500/50 bg-indigo-500/20 text-indigo-300',
            completed: 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300',
            mastered:
              'border-amber-400/60 bg-gradient-to-r from-amber-950/90 via-yellow-900/60 to-amber-950/90 text-amber-300',
            on_hold: 'border-orange-500/50 bg-orange-500/20 text-orange-300',
            dropped: 'border-rose-500/50 bg-rose-500/20 text-rose-300',
          };

          const countsByStatus: Record<string, number> = { all: allPlaylogs.length };
          for (const st of PLAYLOG_STATUSES) countsByStatus[st] = 0;
          let scoredCount = 0;
          let scoreSum = 0;
          let totalHoursSum = 0;

          for (const p of allPlaylogs) {
            countsByStatus[p.status] = (countsByStatus[p.status] ?? 0) + 1;
            if (p.score !== null && p.score !== undefined) {
              scoredCount += 1;
              scoreSum += Number(p.score);
            }
            if (p.hoursPlayed !== null && p.hoursPlayed !== undefined) {
              totalHoursSum += Number(p.hoursPlayed);
            }
          }
          const avgScore = scoredCount > 0 ? (scoreSum / scoredCount).toFixed(1) : '—';

          const enrichedPlaylogs = allPlaylogs
            .map((p) => {
              const game = gameMap.get(p.gameId);
              const platform = p.platformId
                ? platMap.get(p.platformId)
                : game?.originalPlatformId
                ? platMap.get(game.originalPlatformId)
                : null;
              const displayTitle = game ? game.localizedTitles?.[locale] ?? game.title : `#${p.gameId}`;
              return {
                ...p,
                game,
                platform,
                displayTitle,
              };
            })
            .filter((item) => {
              if (playlogStatusFilter !== 'all' && item.status !== playlogStatusFilter) {
                return false;
              }
              if (playlogPlatformId && item.platform?.id !== Number(playlogPlatformId)) {
                return false;
              }
              if (!q) return true;
              return (
                item.displayTitle.toLowerCase().includes(q) ||
                (item.game?.title.toLowerCase().includes(q) ?? false) ||
                (item.game?.shortCode?.toLowerCase().includes(q) ?? false) ||
                (item.comments?.toLowerCase().includes(q) ?? false)
              );
            })
            .sort((a, b) => {
              if (playlogSortBy === 'manual') {
                const oa = a.sortOrder ?? 0;
                const ob = b.sortOrder ?? 0;
                if (oa !== ob) return oa - ob;
                return a.id - b.id;
              }
              if (playlogSortBy === 'status') {
                const diff = (statusOrder[a.status] - statusOrder[b.status]) * mult;
                return diff !== 0
                  ? diff
                  : a.displayTitle.localeCompare(b.displayTitle, locale, { sensitivity: 'base' });
              }
              if (playlogSortBy === 'platform') {
                const pa = a.platform?.abbreviation ?? '';
                const pb = b.platform?.abbreviation ?? '';
                if (!pa && !pb) return 0;
                if (!pa) return 1;
                if (!pb) return -1;
                const cmp = pa.localeCompare(pb, locale, { sensitivity: 'base' }) * mult;
                return cmp !== 0
                  ? cmp
                  : a.displayTitle.localeCompare(b.displayTitle, locale, { sensitivity: 'base' });
              }
              if (playlogSortBy === 'startedDate') {
                const da = a.startedDate ?? '';
                const db = b.startedDate ?? '';
                if (!da && !db)
                  return a.displayTitle.localeCompare(b.displayTitle, locale, {
                    sensitivity: 'base',
                  });
                if (!da) return 1;
                if (!db) return -1;
                const cmp = da.localeCompare(db) * mult;
                return cmp !== 0
                  ? cmp
                  : a.displayTitle.localeCompare(b.displayTitle, locale, { sensitivity: 'base' });
              }
              if (playlogSortBy === 'finishedDate') {
                const da = a.finishedDate ?? '';
                const db = b.finishedDate ?? '';
                if (!da && !db)
                  return a.displayTitle.localeCompare(b.displayTitle, locale, {
                    sensitivity: 'base',
                  });
                if (!da) return 1;
                if (!db) return -1;
                const cmp = da.localeCompare(db) * mult;
                return cmp !== 0
                  ? cmp
                  : a.displayTitle.localeCompare(b.displayTitle, locale, { sensitivity: 'base' });
              }
              if (playlogSortBy === 'hoursPlayed') {
                const ha = a.hoursPlayed ?? null;
                const hb = b.hoursPlayed ?? null;
                if (ha === null && hb === null) return 0;
                if (ha === null) return 1;
                if (hb === null) return -1;
                const diff = (Number(ha) - Number(hb)) * mult;
                return diff !== 0
                  ? diff
                  : a.displayTitle.localeCompare(b.displayTitle, locale, { sensitivity: 'base' });
              }
              if (playlogSortBy === 'score') {
                const sa = a.score ?? null;
                const sb = b.score ?? null;
                if (sa === null && sb === null) return 0;
                if (sa === null) return 1;
                if (sb === null) return -1;
                const diff = (Number(sa) - Number(sb)) * mult;
                return diff !== 0
                  ? diff
                  : a.displayTitle.localeCompare(b.displayTitle, locale, { sensitivity: 'base' });
              }
              return (
                a.displayTitle.localeCompare(b.displayTitle, locale, { sensitivity: 'base' }) * mult
              );
            });

          const paginatedPlaylogs = enrichedPlaylogs.slice(
            (playlogPage - 1) * pageSize,
            playlogPage * pageSize
          );

          const canManualReorder = playlogStatusFilter !== 'all' && playlogSortBy === 'manual';

          const persistPlaylogOrder = async (orderedIds: number[]) => {
            if (orderedIds.length === 0) return;
            const orderMap = new Map(orderedIds.map((id, idx) => [id, idx]));
            setLookups((prev) => {
              if (!prev) return prev;
              const nextPlaylogs = (prev.playlogs ?? []).map((p) =>
                orderMap.has(p.id) ? { ...p, sortOrder: orderMap.get(p.id)! } : p
              );
              const nextBundle = { ...prev, playlogs: nextPlaylogs };
              offlineDb.lookupBundles.put(nextBundle).catch(() => {});
              return nextBundle;
            });
            try {
              await fetch('/api/v1/playlogs/reorder', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderedIds }),
              });
            } catch {
              // Offline fallback already updated local IndexedDB
            }
          };

          const movePlaylogItem = async (
            playlogId: number,
            action: 'top' | 'up' | 'down' | number
          ) => {
            const currentIds = enrichedPlaylogs.map((x) => x.id);
            const fromIdx = currentIds.indexOf(playlogId);
            if (fromIdx === -1) return;

            const nextIds = [...currentIds];
            const [moved] = nextIds.splice(fromIdx, 1);

            if (action === 'top') {
              nextIds.unshift(moved);
            } else if (action === 'up') {
              nextIds.splice(Math.max(0, fromIdx - 1), 0, moved);
            } else if (action === 'down') {
              nextIds.splice(Math.min(nextIds.length, fromIdx + 1), 0, moved);
            } else if (typeof action === 'number') {
              const targetIdx = nextIds.indexOf(action);
              if (targetIdx === -1) return;
              nextIds.splice(targetIdx, 0, moved);
            }

            await persistPlaylogOrder(nextIds);
          };

          const togglePlaylogSort = (
            field:
              | 'title'
              | 'status'
              | 'platform'
              | 'startedDate'
              | 'finishedDate'
              | 'hoursPlayed'
              | 'score'
          ) => {
            if (playlogSortBy === field) {
              setPlaylogSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
            } else {
              setPlaylogSortBy(field);
              setPlaylogSortDir(
                field === 'title' || field === 'platform' || field === 'status' ? 'asc' : 'desc'
              );
            }
          };

          const renderPlaylogSortIcon = (field: string) => {
            if (playlogSortBy !== field) {
              return (
                <ArrowUpDown className="h-3.5 w-3.5 text-slate-600 group-hover:text-slate-400" />
              );
            }
            return playlogSortDir === 'asc' ? (
              <ArrowUp className="h-3.5 w-3.5 text-indigo-400" />
            ) : (
              <ArrowDown className="h-3.5 w-3.5 text-indigo-400" />
            );
          };

          return (
            <div className="space-y-4">
              {/* Top Header Banner & Quick Summary Stats */}
              <div className="rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950/60 p-5 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-white flex items-center gap-2">
                      <Trophy className="h-5 w-5 text-amber-400" />
                      {t('backlog.title')}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-300">{t('backlog.subtitle')}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs">
                      <Clock className="h-3.5 w-3.5 text-indigo-400" />
                      <span className="text-slate-400">{t('backlog.totalHours')}:</span>
                      <strong className="font-mono text-white">{totalHoursSum.toFixed(1)}h</strong>
                    </div>
                    <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                      <span className="text-slate-400">{t('backlog.avgScore')}:</span>
                      <strong className="font-mono text-amber-300">{avgScore}</strong>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPlaylog(null);
                        setPreselectedGameForPlaylog(null);
                        setPlaylogModalOpen(true);
                      }}
                      className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-600/30 hover:bg-indigo-500"
                    >
                      <Plus className="h-4 w-4" />
                      {t('backlog.addEntry')}
                    </button>
                  </div>
                </div>

                {/* Status Filter Pills */}
                <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPlaylogStatusFilter('all');
                      setPlaylogSortBy('startedDate');
                      setPlaylogSortDir('desc');
                      setPlaylogPage(1);
                    }}
                    className={`whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                      playlogStatusFilter === 'all'
                        ? 'bg-indigo-600 text-white shadow'
                        : 'border border-slate-800 bg-slate-950/80 text-slate-400 hover:text-white'
                    }`}
                  >
                    {t('backlog.allStatuses')} ({countsByStatus.all ?? 0})
                  </button>
                  {PLAYLOG_STATUSES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        setPlaylogStatusFilter(st);
                        setPlaylogSortBy('manual');
                        setPlaylogSortDir('asc');
                        setPlaylogPage(1);
                      }}
                      className={`whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                        playlogStatusFilter === st
                          ? 'bg-indigo-600 text-white shadow'
                          : 'border border-slate-800 bg-slate-950/80 text-slate-400 hover:text-white'
                      }`}
                    >
                      {t(`backlog.statuses.${st}`)} ({countsByStatus[st] ?? 0})
                    </button>
                  ))}
                </div>

                {/* Search & Platform Filter Bar */}
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <SearchInput
                    value={playlogQuery}
                    onChange={(val) => {
                      setPlaylogQuery(val);
                      setPlaylogPage(1);
                    }}
                    placeholder={t('storeMode.searchPlaceholder')}
                  />
                  <select
                    value={playlogPlatformId}
                    onChange={(e) => {
                      setPlaylogPlatformId(e.target.value ? Number(e.target.value) : '');
                      setPlaylogPage(1);
                    }}
                    className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white sm:w-56"
                  >
                    <option value="">{t('storeMode.allPlatforms')}</option>
                    {[...(lookups?.platforms ?? [])]
                      .sort((a, b) =>
                        a.abbreviation.localeCompare(b.abbreviation, locale, {
                          sensitivity: 'base',
                        })
                      )
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.abbreviation} — {p.name}
                        </option>
                      ))}
                  </select>
                  {playlogStatusFilter !== 'all' && playlogSortBy !== 'manual' && (
                    <button
                      type="button"
                      onClick={() => {
                        setPlaylogSortBy('manual');
                        setPlaylogSortDir('asc');
                      }}
                      className="rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3 py-2 text-xs font-semibold text-indigo-300 hover:bg-indigo-500/25 whitespace-nowrap"
                    >
                      {t('backlog.resetManualOrder')}
                    </button>
                  )}
                </div>
              </div>

              {renderPaginationBar(playlogPage, enrichedPlaylogs.length, setPlaylogPage)}

              {/* Playlogs Table */}
              <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] uppercase text-slate-400 select-none">
                    <tr>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => togglePlaylogSort('title')}
                          className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                        >
                          <span>{t('fields.title')}</span>
                          {renderPlaylogSortIcon('title')}
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => togglePlaylogSort('platform')}
                          className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                        >
                          <span>{t('fields.platform')}</span>
                          {renderPlaylogSortIcon('platform')}
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => togglePlaylogSort('status')}
                          className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                        >
                          <span>{t('backlog.status')}</span>
                          {renderPlaylogSortIcon('status')}
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => togglePlaylogSort('startedDate')}
                          className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                        >
                          <span>{t('backlog.startedOn')}</span>
                          {renderPlaylogSortIcon('startedDate')}
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => togglePlaylogSort('finishedDate')}
                          className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                        >
                          <span>{t('backlog.finishedOn')}</span>
                          {renderPlaylogSortIcon('finishedDate')}
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => togglePlaylogSort('hoursPlayed')}
                          className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                        >
                          <span>{t('backlog.hoursPlayed')}</span>
                          {renderPlaylogSortIcon('hoursPlayed')}
                        </button>
                      </th>
                      <th className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => togglePlaylogSort('score')}
                          className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                        >
                          <span>{t('backlog.score')}</span>
                          {renderPlaylogSortIcon('score')}
                        </button>
                      </th>
                      <th className="px-4 py-3">{t('backlog.comments')}</th>
                      <th className="px-4 py-3 text-right">{t('fields.actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {paginatedPlaylogs.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-6 py-10 text-center text-sm text-slate-400">
                          {t('backlog.emptyState')}
                        </td>
                      </tr>
                    ) : (
                      paginatedPlaylogs.map((item) => (
                        <tr
                          key={item.id}
                          draggable={canManualReorder}
                          onDragStart={() => setDraggingPlaylogId(item.id)}
                          onDragOver={(e) => {
                            if (canManualReorder) e.preventDefault();
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (
                              canManualReorder &&
                              draggingPlaylogId !== null &&
                              draggingPlaylogId !== item.id
                            ) {
                              movePlaylogItem(draggingPlaylogId, item.id);
                            }
                            setDraggingPlaylogId(null);
                          }}
                          onDragEnd={() => setDraggingPlaylogId(null)}
                          className={`hover:bg-slate-800/40 ${
                            draggingPlaylogId === item.id ? 'opacity-40 bg-indigo-950/30' : ''
                          }`}
                        >
                          <td className="px-4 py-3 font-semibold text-white">
                            <div className="flex items-center gap-3">
                              {canManualReorder && (
                                <span
                                  title={t('backlog.manualOrder')}
                                  className="cursor-grab text-slate-500 hover:text-slate-300 active:cursor-grabbing"
                                >
                                  <GripVertical className="h-4 w-4" />
                                </span>
                              )}
                              <GameCoverThumbnail
                                gameId={item.gameId}
                                title={item.displayTitle}
                                coverUrl={item.game?.coverUrl}
                                platformAbbreviation={item.platform?.abbreviation}
                                size="sm"
                                onClickZoom={(url, title) => setLightboxCover({ url, title })}
                              />
                              <div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span>{item.displayTitle}</span>
                                  {item.game?.shortCode && (
                                    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-indigo-300">
                                      {item.game.shortCode}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            {renderPlatformBadge(
                              item.platform?.abbreviation,
                              item.platform?.name
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-[11px] font-bold ${
                                statusBadgeStyles[item.status]
                              }`}
                            >
                              {item.status === 'mastered' && '★ '}
                              {t(`backlog.statuses.${item.status}`)}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-300">
                            {item.startedDate ?? '—'}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-300">
                            {item.finishedDate ?? '—'}
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-300">
                            {item.hoursPlayed !== null && item.hoursPlayed !== undefined
                              ? `${Number(item.hoursPlayed).toFixed(1)}h`
                              : '—'}
                          </td>
                          <td className="px-4 py-3">
                            {item.score !== null && item.score !== undefined ? (
                              <span
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs font-bold ${
                                  Number(item.score) >= 8.5
                                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                                    : Number(item.score) >= 7
                                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                                    : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                                }`}
                              >
                                <Star className="h-3 w-3 fill-current" />
                                {Number(item.score).toFixed(1)}
                              </span>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                          <td className="max-w-xs px-4 py-3 text-slate-300">
                            {item.comments ? (
                              <p className="line-clamp-2 text-xs leading-relaxed text-slate-300">
                                {item.comments}
                              </p>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1">
                              {canManualReorder && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => movePlaylogItem(item.id, 'top')}
                                    title={t('backlog.moveToTop')}
                                    className="rounded-lg border border-slate-700 p-1 text-indigo-400 hover:bg-slate-800 hover:text-indigo-300"
                                  >
                                    <ArrowUpToLine className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => movePlaylogItem(item.id, 'up')}
                                    title={t('backlog.moveUp')}
                                    className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                                  >
                                    <ArrowUp className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => movePlaylogItem(item.id, 'down')}
                                    title={t('backlog.moveDown')}
                                    className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                                  >
                                    <ArrowDown className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPlaylog(item);
                                  setPreselectedGameForPlaylog(item.game ?? null);
                                  setPlaylogModalOpen(true);
                                }}
                                className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {renderPaginationBar(playlogPage, enrichedPlaylogs.length, setPlaylogPage)}
            </div>
          );
        })()}

        {/* TAB 3: CATALOG & PLATFORMS (MULTI-ENTITY CATALOG EXPLORER) */}
        {activeTab === 'catalog' && (() => {
          const { platMap, compMap, devMap, genreMap, seriesMap, nfcTypeMap } = lookupMaps;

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

          const q = deferredCatalogQuery.trim().toLowerCase();
          const mult = catalogSortDir === 'desc' ? -1 : 1;

          const handleQuickAddCatalogEntity = async (e: React.FormEvent) => {
            e.preventDefault();
            if (catalogSubTab === 'genres') {
              if (!newCatalogCode.trim() && !newCatalogName.trim() && !newCatalogNameEn.trim()) {
                return;
              }
              await fetch('/api/v1/catalog/genres', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  code: newCatalogCode.trim(),
                  nameEs: newCatalogName.trim(),
                  nameEn: newCatalogNameEn.trim(),
                }),
              });
              setNewCatalogCode('');
              setNewCatalogName('');
              setNewCatalogNameEn('');
              await handleSync();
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

            await fetch(endpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                name: newCatalogName.trim(),
                websiteUrl: newCatalogUrl.trim() || null,
                companyId: newCatalogCompanyId ? Number(newCatalogCompanyId) : null,
                developerId: newCatalogDeveloperId ? Number(newCatalogDeveloperId) : null,
                typeId: newCatalogNfcTypeId ? Number(newCatalogNfcTypeId) : null,
              }),
            });
            setNewCatalogName('');
            setNewCatalogUrl('');
            await handleSync();
          };

          const subTabs: Array<{ id: CatalogSubTab; label: string; count: number }> = [
            { id: 'games', label: t('catalogTabs.games'), count: catalogGames.length },
            { id: 'platforms', label: t('catalogTabs.platforms'), count: lookups?.platforms.length ?? 0 },
            { id: 'stores', label: t('catalogTabs.stores'), count: lookups?.stores.length ?? 0 },
            { id: 'nfcTypes', label: t('catalogTabs.nfcTypes'), count: lookups?.nfcFigureTypes.length ?? 0 },
            { id: 'nfcSeries', label: t('catalogTabs.nfcSeries'), count: lookups?.nfcFigureSeries.length ?? 0 },
            { id: 'series', label: t('catalogTabs.series'), count: lookups?.series.length ?? 0 },
            { id: 'companies', label: t('catalogTabs.companies'), count: lookups?.companies.length ?? 0 },
            { id: 'developers', label: t('catalogTabs.developers'), count: lookups?.developers.length ?? 0 },
            { id: 'genres', label: t('catalogTabs.genres'), count: lookups?.genres.length ?? 0 },
          ];

          return (
            <div className="space-y-4">
              {/* Sub-tab Selector Pills */}
              <div className="flex items-center gap-2 overflow-x-auto pb-2">
                {subTabs.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setCatalogSubTab(st.id);
                      setCatalogSortBy('name');
                      setCatalogSortDir('asc');
                    }}
                    className={`flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                      catalogSubTab === st.id
                        ? 'bg-indigo-600 text-white shadow'
                        : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                    }`}
                  >
                    <span>{st.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                        catalogSubTab === st.id
                          ? 'bg-indigo-800 text-indigo-100'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {st.count}
                    </span>
                  </button>
                ))}
              </div>

              {/* Filter & Quick-Add Header */}
              <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-1 flex-col gap-2 sm:flex-row">
                  <SearchInput
                    value={catalogQuery}
                    onChange={setCatalogQuery}
                    placeholder={t('storeMode.searchPlaceholder')}
                  />
                  {catalogSubTab === 'games' && (
                    <select
                      value={catalogPlatformFilter}
                      onChange={(e) =>
                        setCatalogPlatformFilter(e.target.value ? Number(e.target.value) : '')
                      }
                      className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    >
                      <option value="">{t('storeMode.allPlatforms')}</option>
                      {lookups?.platforms.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.abbreviation} — {p.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {catalogSubTab === 'games' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-400">
                      {t('catalogTabs.coversProgress', {
                        withCover: catalogGames.filter((g) => Boolean(g.coverUrl)).length,
                        total: catalogGames.length,
                      })}
                      {batchFetchingCovers && batchScanProgress && (
                        <span className="ml-2 text-amber-400 font-semibold">
                          ({batchScanProgress.scanned}/{batchScanProgress.total})
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={toggleBatchCoverEnrichment}
                      className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                        batchFetchingCovers
                          ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                          : 'border-indigo-500/40 bg-indigo-950/60 text-indigo-300 hover:bg-indigo-900/60'
                      }`}
                    >
                      <ImageIcon className={`h-4 w-4 ${batchFetchingCovers ? 'animate-pulse' : ''}`} />
                      {batchFetchingCovers
                        ? t('catalogTabs.stopFetchCovers')
                        : t('catalogTabs.batchFetchCovers')}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        batchStopRef.current = true;
                        setBatchFetchingCovers(false);
                        await fetch('/api/v1/metadata/covers/clear-all', { method: 'DELETE' });
                        attemptedCoverIdsRef.current.clear();
                        await handleSync();
                      }}
                      className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-900/50"
                    >
                      {t('catalogTabs.clearAllCovers')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedGameForModal(null);
                        setFormMode('catalog-game');
                        setFormModalOpen(true);
                      }}
                      className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                    >
                      <Plus className="h-4 w-4" />
                      {t('forms.addCatalogGame')}
                    </button>
                  </div>
                )}

                {catalogSubTab === 'platforms' && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCatalogEntityType('platforms');
                      setEditingCatalogEntity({
                        id: 0,
                        abbreviation: '',
                        name: '',
                        companyId: null,
                        generation: null,
                        releaseDateJp: '',
                        releaseDateUs: '',
                        releaseDateEu: '',
                      });
                      setCatalogModalOpen(true);
                    }}
                    className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                  >
                    <Plus className="h-4 w-4" />
                    {t('forms.addCatalogPlatform')}
                  </button>
                )}

                {['stores', 'nfcTypes', 'nfcSeries', 'series', 'companies', 'developers'].includes(
                  catalogSubTab
                ) && (
                  <form onSubmit={handleQuickAddCatalogEntity} className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      required
                      value={newCatalogName}
                      onChange={(e) => setNewCatalogName(e.target.value)}
                      placeholder={t('fields.title')}
                      className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                    />
                    {['stores', 'companies', 'developers'].includes(catalogSubTab) && (
                      <input
                        type="url"
                        value={newCatalogUrl}
                        onChange={(e) => setNewCatalogUrl(e.target.value)}
                        placeholder="https://..."
                        className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                      />
                    )}
                    {catalogSubTab === 'nfcSeries' && (
                      <select
                        value={newCatalogNfcTypeId}
                        onChange={(e) =>
                          setNewCatalogNfcTypeId(e.target.value ? Number(e.target.value) : '')
                        }
                        className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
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
                        className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="">-- {t('fields.company')} --</option>
                        {[...(lookups?.companies ?? [])]
                          .sort((a, b) => a.name.localeCompare(b.name, locale, { sensitivity: 'base' }))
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
                        className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="">-- {t('fields.developer')} --</option>
                        {[...(lookups?.developers ?? [])]
                          .sort((a, b) => a.name.localeCompare(b.name, locale, { sensitivity: 'base' }))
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

              {/* 1. GAMES CATALOG TABLE (2,565+ titles) */}
              {catalogSubTab === 'games' && (() => {
                const filtered = catalogFilteredGames;

                const paginatedGames = filtered.slice(
                  (catalogPage - 1) * pageSize,
                  catalogPage * pageSize
                );

                return (
                  <div className="space-y-3">
                    {renderPaginationBar(catalogPage, filtered.length, setCatalogPage)}
                    <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] uppercase text-slate-400 select-none">
                          <tr>
                            <th className="px-4 py-3">
                              <button type="button" onClick={() => toggleCatSort('name')} className="group inline-flex items-center gap-1.5 font-semibold hover:text-white">
                                <span>{t('fields.title')} ({filtered.length})</span>
                                {renderCatSortIcon('name')}
                              </button>
                            </th>
                            <th className="px-4 py-3">
                              <button type="button" onClick={() => toggleCatSort('shortCode')} className="group inline-flex items-center gap-1.5 font-semibold hover:text-white">
                                <span>{t('fields.shortCode')}</span>
                                {renderCatSortIcon('shortCode')}
                              </button>
                            </th>
                            <th className="px-4 py-3">
                              <button type="button" onClick={() => toggleCatSort('platform')} className="group inline-flex items-center gap-1.5 font-semibold hover:text-white">
                                <span>{t('fields.originalPlatform')}</span>
                                {renderCatSortIcon('platform')}
                              </button>
                            </th>
                            <th className="px-4 py-3">
                              <button type="button" onClick={() => toggleCatSort('genre')} className="group inline-flex items-center gap-1.5 font-semibold hover:text-white">
                                <span>{t('fields.genre')}</span>
                                {renderCatSortIcon('genre')}
                              </button>
                            </th>
                            <th className="px-4 py-3">
                              <button type="button" onClick={() => toggleCatSort('series')} className="group inline-flex items-center gap-1.5 font-semibold hover:text-white">
                                <span>{t('fields.series')}</span>
                                {renderCatSortIcon('series')}
                              </button>
                            </th>
                            <th className="px-4 py-3">🇯🇵 JP</th>
                            <th className="px-4 py-3">🇺🇸 USA</th>
                            <th className="px-4 py-3">
                              <button type="button" onClick={() => toggleCatSort('releaseDateEu')} className="group inline-flex items-center gap-1.5 font-semibold hover:text-white">
                                <span>🇪🇺 UE</span>
                                {renderCatSortIcon('releaseDateEu')}
                              </button>
                            </th>
                            <th className="px-4 py-3 text-right">{t('fields.actions')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60">
                          {paginatedGames.map((g) => {
                            const plat = g.originalPlatformId ? platMap.get(g.originalPlatformId) : null;
                            const genre = g.genreId ? genreMap.get(g.genreId) : null;
                            const ser = g.seriesId ? seriesMap.get(g.seriesId) : null;
                            const displayTitle = g.localizedTitles?.[locale] ?? g.title;
                            return (
                              <tr key={g.id} className="hover:bg-slate-800/40">
                                <td className="px-4 py-2 font-medium text-white">
                                  <div className="flex items-center gap-3">
                                    <GameCoverThumbnail
                                      gameId={g.id}
                                      title={displayTitle}
                                      coverUrl={g.coverUrl}
                                      platformAbbreviation={plat?.abbreviation}
                                      size="sm"
                                      onClickZoom={(url, title) => setLightboxCover({ url, title })}
                                    />
                                    <span>{displayTitle}</span>
                                  </div>
                                </td>
                                <td className="px-4 py-2.5 font-mono text-indigo-300">{g.shortCode ?? '—'}</td>
                                <td className="px-4 py-2.5">
                                  {plat ? renderPlatformBadge(plat.abbreviation, plat.name) : '—'}
                                </td>
                                <td className="px-4 py-2.5 text-slate-300">
                                  {genre ? (locale === 'en' ? genre.nameEn : genre.nameEs) : '—'}
                                </td>
                                <td className="px-4 py-2.5 text-slate-300">{ser?.name ?? '—'}</td>
                                <td className="px-4 py-2.5 font-mono text-slate-400">{g.releaseDateJp ?? '—'}</td>
                                <td className="px-4 py-2.5 font-mono text-slate-400">{g.releaseDateUs ?? '—'}</td>
                                <td className="px-4 py-2.5 font-mono text-emerald-300">{g.releaseDateEu ?? '—'}</td>
                                <td className="px-4 py-2.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedGameForModal(g);
                                      setFormMode('game-override');
                                      setFormModalOpen(true);
                                    }}
                                    className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    {renderPaginationBar(catalogPage, filtered.length, setCatalogPage)}
                  </div>
                );
              })()}

              {/* 2. PLATFORMS TABLE (38 platforms) */}
              {catalogSubTab === 'platforms' && (() => {
                const list = [...(lookups?.platforms ?? [])]
                  .filter((p) => !q || p.name.toLowerCase().includes(q) || p.abbreviation.toLowerCase().includes(q))
                  .sort((a, b) => {
                    if (catalogSortBy === 'abbreviation') return a.abbreviation.localeCompare(b.abbreviation) * mult;
                    if (catalogSortBy === 'generation') return ((a.generation ?? 99) - (b.generation ?? 99)) * mult;
                    if (catalogSortBy === 'releaseDateEu') return (a.releaseDateEu ?? '').localeCompare(b.releaseDateEu ?? '') * mult;
                    return a.name.localeCompare(b.name, locale) * mult;
                  });
                return (
                  <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] uppercase text-slate-400 select-none">
                        <tr>
                          <th className="px-4 py-3">
                            <button type="button" onClick={() => toggleCatSort('abbreviation')} className="group inline-flex items-center gap-1.5 font-semibold hover:text-white">
                              <span>{t('catalogTabs.abbreviation')}</span>
                              {renderCatSortIcon('abbreviation')}
                            </button>
                          </th>
                          <th className="px-4 py-3">
                            <button type="button" onClick={() => toggleCatSort('name')} className="group inline-flex items-center gap-1.5 font-semibold hover:text-white">
                              <span>{t('fields.platform')}</span>
                              {renderCatSortIcon('name')}
                            </button>
                          </th>
                          <th className="px-4 py-3">{t('fields.company')}</th>
                          <th className="px-4 py-3">
                            <button type="button" onClick={() => toggleCatSort('generation')} className="group inline-flex items-center gap-1.5 font-semibold hover:text-white">
                              <span>{t('catalogTabs.generation')}</span>
                              {renderCatSortIcon('generation')}
                            </button>
                          </th>
                          <th className="px-4 py-3">🇯🇵 {t('fields.releaseDateJp')}</th>
                          <th className="px-4 py-3">🇺🇸 {t('fields.releaseDateUs')}</th>
                          <th className="px-4 py-3">
                            <button type="button" onClick={() => toggleCatSort('releaseDateEu')} className="group inline-flex items-center gap-1.5 font-semibold hover:text-white">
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
                            <td className="px-4 py-2.5">{renderPlatformBadge(plat.abbreviation, plat.name)}</td>
                            <td className="px-4 py-2.5 font-medium text-white">{plat.name}</td>
                            <td className="px-4 py-2.5 text-slate-300">
                              {plat.companyId ? compMap.get(plat.companyId)?.name ?? '—' : '—'}
                            </td>
                            <td className="px-4 py-2.5 text-slate-400">
                              {plat.generation ? `Gen ${plat.generation}` : '—'}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-slate-300">{plat.releaseDateJp ?? '—'}</td>
                            <td className="px-4 py-2.5 font-mono text-slate-300">{plat.releaseDateUs ?? '—'}</td>
                            <td className="px-4 py-2.5 font-mono text-emerald-300 font-medium">
                              {plat.releaseDateEu ?? '—'}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCatalogEntityType('platforms');
                                  setEditingCatalogEntity(plat);
                                  setCatalogModalOpen(true);
                                }}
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

              {/* 3. STORES CATALOG (53 stores) */}
              {catalogSubTab === 'stores' && (() => {
                const list = [...(lookups?.stores ?? [])]
                  .filter((s) => !q || s.name.toLowerCase().includes(q) || (s.websiteUrl?.toLowerCase().includes(q) ?? false))
                  .sort((a, b) => a.name.localeCompare(b.name, locale, { sensitivity: 'base' }) * mult);
                return (
                  <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] uppercase text-slate-400 select-none">
                        <tr>
                          <th className="px-4 py-3">
                            <button type="button" onClick={() => toggleCatSort('name')} className="group inline-flex items-center gap-1.5 font-semibold hover:text-white">
                              <span>{t('fields.store')}</span>
                              {renderCatSortIcon('name')}
                            </button>
                          </th>
                          <th className="px-4 py-3">{t('catalogTabs.website')}</th>
                          <th className="px-4 py-3 text-right">{t('fields.actions')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {list.map((st) => (
                          <tr key={st.id} className="hover:bg-slate-800/40">
                            <td className="px-4 py-2.5 font-medium text-white">{st.name}</td>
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
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCatalogEntityType('stores');
                                  setEditingCatalogEntity(st);
                                  setCatalogModalOpen(true);
                                }}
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

              {/* 4. NFC FIGURE TYPES (TiposFiguraNFC) */}
              {catalogSubTab === 'nfcTypes' && (() => {
                const list = [...(lookups?.nfcFigureTypes ?? [])]
                  .filter((nt) => !q || nt.name.toLowerCase().includes(q))
                  .sort((a, b) => a.name.localeCompare(b.name, locale, { sensitivity: 'base' }) * mult);
                return (
                  <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] uppercase text-slate-400 select-none">
                        <tr>
                          <th className="px-4 py-3">
                            <button type="button" onClick={() => toggleCatSort('name')} className="group inline-flex items-center gap-1.5 font-semibold hover:text-white">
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
                            </td>
                            <td className="px-4 py-2.5 text-slate-300">
                              {nt.companyId ? compMap.get(nt.companyId)?.name ?? '—' : '—'}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCatalogEntityType('nfcTypes');
                                  setEditingCatalogEntity(nt);
                                  setCatalogModalOpen(true);
                                }}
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

              {/* 5. NFC FIGURE SERIES (SerieFiguraNFC) */}
              {catalogSubTab === 'nfcSeries' && (() => {
                const list = [...(lookups?.nfcFigureSeries ?? [])]
                  .filter((ns) => !q || ns.name.toLowerCase().includes(q))
                  .sort((a, b) => {
                    if (catalogSortBy === 'type') {
                      const ta = a.typeId ? nfcTypeMap.get(a.typeId)?.name ?? '' : '';
                      const tb = b.typeId ? nfcTypeMap.get(b.typeId)?.name ?? '' : '';
                      return ta.localeCompare(tb, locale) * mult;
                    }
                    return a.name.localeCompare(b.name, locale, { sensitivity: 'base' }) * mult;
                  });
                return (
                  <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] uppercase text-slate-400 select-none">
                        <tr>
                          <th className="px-4 py-3">
                            <button type="button" onClick={() => toggleCatSort('name')} className="group inline-flex items-center gap-1.5 font-semibold hover:text-white">
                              <span>{t('fields.nfcSeries')}</span>
                              {renderCatSortIcon('name')}
                            </button>
                          </th>
                          <th className="px-4 py-3">
                            <button type="button" onClick={() => toggleCatSort('type')} className="group inline-flex items-center gap-1.5 font-semibold hover:text-white">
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
                            <td className="px-4 py-2.5 font-medium text-white">{ns.name}</td>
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
                                onClick={() => {
                                  setEditingCatalogEntityType('nfcSeries');
                                  setEditingCatalogEntity(ns);
                                  setCatalogModalOpen(true);
                                }}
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

              {/* 6. SERIES / FRANCHISES (Serie - 337 series) */}
              {catalogSubTab === 'series' && (() => {
                const list = [...(lookups?.series ?? [])]
                  .filter((s) => !q || s.name.toLowerCase().includes(q))
                  .sort((a, b) => a.name.localeCompare(b.name, locale, { sensitivity: 'base' }) * mult);
                const paginated = list.slice(
                  (catalogPage - 1) * pageSize,
                  catalogPage * pageSize
                );
                return (
                  <div className="space-y-3">
                    {renderPaginationBar(catalogPage, list.length, setCatalogPage)}
                    <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] uppercase text-slate-400 select-none">
                          <tr>
                            <th className="px-4 py-3">
                              <button type="button" onClick={() => toggleCatSort('name')} className="group inline-flex items-center gap-1.5 font-semibold hover:text-white">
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
                              <td className="px-4 py-2.5 font-medium text-white">{s.name}</td>
                              <td className="px-4 py-2.5 text-slate-300">
                                {s.companyId ? compMap.get(s.companyId)?.name ?? '—' : '—'}
                              </td>
                              <td className="px-4 py-2.5 text-slate-300">
                                {s.developerId ? devMap.get(s.developerId)?.name ?? '—' : '—'}
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCatalogEntityType('series');
                                    setEditingCatalogEntity(s);
                                    setCatalogModalOpen(true);
                                  }}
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
                    {renderPaginationBar(catalogPage, list.length, setCatalogPage)}
                  </div>
                );
              })()}

              {/* 7. COMPANIES & 8. DEVELOPERS */}
              {(catalogSubTab === 'companies' || catalogSubTab === 'developers') && (() => {
                const rawList =
                  catalogSubTab === 'companies'
                    ? lookups?.companies ?? []
                    : lookups?.developers ?? [];
                const list = [...rawList]
                  .filter((c) => !q || c.name.toLowerCase().includes(q))
                  .sort((a, b) => a.name.localeCompare(b.name, locale, { sensitivity: 'base' }) * mult);
                const paginated = list.slice(
                  (catalogPage - 1) * pageSize,
                  catalogPage * pageSize
                );
                return (
                  <div className="space-y-3">
                    {renderPaginationBar(catalogPage, list.length, setCatalogPage)}
                    <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] uppercase text-slate-400 select-none">
                          <tr>
                            <th className="px-4 py-3">
                              <button type="button" onClick={() => toggleCatSort('name')} className="group inline-flex items-center gap-1.5 font-semibold hover:text-white">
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
                              <td className="px-4 py-2.5 font-medium text-white">{item.name}</td>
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
                                  onClick={() => {
                                    setEditingCatalogEntityType(catalogSubTab);
                                    setEditingCatalogEntity(item);
                                    setCatalogModalOpen(true);
                                  }}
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
                    {renderPaginationBar(catalogPage, list.length, setCatalogPage)}
                  </div>
                );
              })()}

              {/* 9. GENRES (Generos - 75 bilingual genres) */}
              {catalogSubTab === 'genres' && (() => {
                const list = [...(lookups?.genres ?? [])]
                  .filter(
                    (g) =>
                      !q ||
                      g.code.toLowerCase().includes(q) ||
                      g.nameEs.toLowerCase().includes(q) ||
                      g.nameEn.toLowerCase().includes(q)
                  )
                  .sort((a, b) => {
                    const na = locale === 'en' ? a.nameEn : a.nameEs;
                    const nb = locale === 'en' ? b.nameEn : b.nameEs;
                    return na.localeCompare(nb, locale, { sensitivity: 'base' }) * mult;
                  });
                return (
                  <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] uppercase text-slate-400 select-none">
                        <tr>
                          <th className="px-4 py-3">{t('catalogTabs.abbreviation')}</th>
                          <th className="px-4 py-3">
                            <button type="button" onClick={() => toggleCatSort('name')} className="group inline-flex items-center gap-1.5 font-semibold hover:text-white">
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
                            <td className="px-4 py-2.5 font-medium text-white">{g.nameEs}</td>
                            <td className="px-4 py-2.5 text-slate-300">{g.nameEn}</td>
                            <td className="px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCatalogEntityType('genres');
                                  setEditingCatalogEntity(g);
                                  setCatalogModalOpen(true);
                                }}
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
        })()}

        {/* TAB 4: SPENDING & ANALYTICS DASHBOARD */}
        {activeTab === 'analytics' && analytics && (
          <div className="space-y-6">
            {/* KPI Summary Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
                <div className="text-xs font-medium text-slate-400">
                  {t('analytics.totalItems')}
                </div>
                <div className="mt-2 text-3xl font-extrabold text-white">
                  {analytics.totalItems.toLocaleString()}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
                <div className="text-xs font-medium text-slate-400">
                  {t('analytics.totalSpent')}
                </div>
                <div className="mt-2 text-3xl font-extrabold text-emerald-400">
                  {formatPrice(analytics.totalSpent)}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
                <div className="text-xs font-medium text-slate-400">
                  {t('analytics.avgPrice')}
                </div>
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

            {/* Yearly Spending Table (Replaces Consulta: gastado en 2014/2015/2016) */}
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
        )}

        {/* TAB 5: PUBLIC PROFILE SHOWCASE (/u/mmira — Price-Stripped Read-Only View) */}
        {activeTab === 'public' && publicProfileData && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                    /u/{publicProfileData.profile?.username}
                  </span>
                  <h2 className="mt-1 text-xl font-bold text-white">
                    {publicProfileData.profile?.displayName}
                  </h2>
                  <p className="text-xs text-slate-300">
                    {t('analytics.publicViewNotice')}
                  </p>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-9">
                {Object.entries(publicProfileData.counts ?? {}).map(([k, v]) => (
                  <div
                    key={k}
                    className="rounded-xl border border-slate-800 bg-slate-900/80 p-2.5 text-center"
                  >
                    <div className="text-lg font-bold text-white">{String(v)}</div>
                    <div className="text-[10px] text-slate-400">{k}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-slate-800 bg-slate-950/95 px-2 py-2 backdrop-blur-md md:hidden">
        {(
          [
            { id: 'store', label: t('nav.storeMode'), icon: Search },
            { id: 'explorer', label: t('nav.explorer'), icon: Layers },
            { id: 'backlog', label: t('nav.backlog'), icon: Trophy },
            { id: 'catalog', label: t('nav.catalog'), icon: Sparkles },
            { id: 'analytics', label: t('nav.analytics'), icon: BarChart3 },
            { id: 'public', label: t('nav.publicProfile'), icon: Share2 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex flex-col items-center gap-0.5 rounded-xl px-3 py-1 text-[10px] font-medium ${
                active ? 'text-indigo-400' : 'text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Barcode Scanner Modal */}
      <BarcodeScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        catalogGames={catalogGames}
        onBarcodeResolved={(code, matchedGameId) => {
          if (matchedGameId) {
            const found = catalogGames.find((g) => g.id === matchedGameId);
            if (found) {
              setStoreQuery(found.title);
              return;
            }
          }
          setStoreQuery(code);
        }}
      />

      {/* Add / Edit / Override Modal */}
      <CollectionItemFormModal
        isOpen={formModalOpen}
        mode={formMode}
        initialCategory={selectedCategory}
        preselectedGame={selectedGameForModal}
        editingItem={editingCollectionItem}
        lookups={lookups}
        catalogGames={catalogGames}
        onClose={() => {
          setFormModalOpen(false);
          setEditingCollectionItem(null);
        }}
        onSuccess={async () => {
          setEditingCollectionItem(null);
          await loadFromIndexedDb();
          await handleSync();
          if (activeTab === 'explorer') fetchCategoryItems();
        }}
      />

      {/* Create / Edit Modal for Platforms, Stores, NFC Types, NFC Series, Series, Companies, Developers, and Genres */}
      <CatalogEntityEditModal
        isOpen={catalogModalOpen || Boolean(editingCatalogEntityType && editingCatalogEntity)}
        entityType={editingCatalogEntityType}
        entity={editingCatalogEntity}
        lookups={lookups}
        onClose={() => {
          setCatalogModalOpen(false);
          setEditingCatalogEntityType(null);
          setEditingCatalogEntity(null);
        }}
        onSuccess={() => {
          loadFromIndexedDb();
          handleSync();
        }}
      />

      {/* Backlog / Playlog Form Modal */}
      <PlaylogFormModal
        isOpen={playlogModalOpen}
        editingPlaylog={editingPlaylog}
        preselectedGame={preselectedGameForPlaylog}
        catalogGames={catalogGames}
        lookups={lookups}
        onClose={() => {
          setPlaylogModalOpen(false);
          setEditingPlaylog(null);
          setPreselectedGameForPlaylog(null);
        }}
        onSuccess={async () => {
          setEditingPlaylog(null);
          setPreselectedGameForPlaylog(null);
          await handleSync();
        }}
      />

      {/* Full-Size Cover Lightbox Preview Modal */}
      {lightboxCover && (
        <div
          onClick={() => setLightboxCover(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-md overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-4 pb-3">
              <h4 className="truncate text-sm font-bold text-white">{lightboxCover.title}</h4>
              <button
                type="button"
                onClick={() => setLightboxCover(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <img
              src={lightboxCover.url}
              alt={lightboxCover.title}
              className="max-h-[75vh] w-auto mx-auto rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
