import React, {
  createContext,
  useContext,
  useState,
  useMemo,
  useCallback,
  useEffect,
  useRef,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { CollectionCategory, OfflineMutation, OwnershipType } from '@videogames-db/shared';
import type { ActiveTab } from '../hooks/useHashRoute.js';
import {
  offlineDb,
  syncSnapshotFromServer,
  SyncHttpError,
  type CachedCatalogGame,
  type CachedGameEntry,
  type CachedLookupBundle,
  type CachedGamePlaylog,
  type CachedWantedGame,
  type CachedHallOfFameItem,
} from '../db/offline-db.js';
import type { EditableCatalogEntityType } from '../components/CatalogEntityEditModal.js';
import { PlatformLogo } from '../components/PlatformLogo.js';
import { getConditionIcon } from '../utils/conditionIcons.js';
import {
  getPlatformBadgeStyle,
  getPlatformDotColor,
  getConditionBadgeStyle,
  getConditionDotColor,
  getMarketBadgeStyle,
} from '../utils/badges.js';

function normalizeSearchStr(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export type DateFormatOption = 'auto' | 'dmy' | 'mdy' | 'ymd';

export interface AppOptions {
  showIncludeFamilyButton: boolean;
  showHidePricesButton: boolean;
  hidePricesByDefault: boolean;
  visibleTabs: {
    backlog: boolean;
    hallOfFame: boolean;
    wanted: boolean;
    stash: boolean;
    catalog: boolean;
    analytics: boolean;
    public: boolean;
  };
  visibleCatalogSubTabs: {
    games: boolean;
    platforms: boolean;
    stores: boolean;
    nfcTypes: boolean;
    nfcSeries: boolean;
    series: boolean;
    companies: boolean;
    developers: boolean;
    genres: boolean;
    barcodes: boolean;
  };
  visibleCollectionCategories: Record<CollectionCategory, boolean>;
  defaultTab: ActiveTab;
  showDbIds: boolean;
  showCatalogEnrichmentTool: boolean;
  allowCatalogDelete: boolean;
  defaultStoreId: number | null;
  defaultMarketId: number | null;
  defaultOwnershipType: OwnershipType;
  defaultOwnershipFilter: OwnershipFilter;
  dateFormat: DateFormatOption;
}

export const DEFAULT_APP_OPTIONS: AppOptions = {
  showIncludeFamilyButton: true,
  showHidePricesButton: true,
  hidePricesByDefault: false,
  visibleTabs: {
    backlog: true,
    hallOfFame: true,
    wanted: true,
    stash: true,
    catalog: true,
    analytics: true,
    public: true,
  },
  visibleCatalogSubTabs: {
    games: true,
    platforms: true,
    stores: true,
    nfcTypes: true,
    nfcSeries: true,
    series: true,
    companies: true,
    developers: true,
    genres: true,
    barcodes: false,
  },
  visibleCollectionCategories: {
    games: true,
    platforms: true,
    controllers: true,
    accessories: true,
    'emulation-consoles': true,
    'nfc-figures': true,
    steelbooks: true,
    guides: true,
    artbooks: true,
  },
  defaultTab: 'store',
  showDbIds: false,
  showCatalogEnrichmentTool: false,
  allowCatalogDelete: false,
  defaultStoreId: null,
  defaultMarketId: null,
  defaultOwnershipType: 'physical',
  defaultOwnershipFilter: 'physical',
  dateFormat: 'auto',
};

const APP_OPTIONS_STORAGE_KEY = 'vgdb_options_v1';

function loadAppOptions(): AppOptions {
  try {
    const raw = localStorage.getItem(APP_OPTIONS_STORAGE_KEY);
    if (!raw) return DEFAULT_APP_OPTIONS;
    const parsed = JSON.parse(raw) as Partial<AppOptions>;
    return {
      ...DEFAULT_APP_OPTIONS,
      ...parsed,
      visibleTabs: {
        ...DEFAULT_APP_OPTIONS.visibleTabs,
        ...(parsed.visibleTabs ?? {}),
      },
      visibleCatalogSubTabs: {
        ...DEFAULT_APP_OPTIONS.visibleCatalogSubTabs,
        ...(parsed.visibleCatalogSubTabs ?? {}),
      },
      visibleCollectionCategories: {
        ...DEFAULT_APP_OPTIONS.visibleCollectionCategories,
        ...(parsed.visibleCollectionCategories ?? {}),
        games: true,
      },
    };
  } catch {
    return DEFAULT_APP_OPTIONS;
  }
}

export type OwnershipFilter = 'physical' | 'owned' | 'all' | 'digital_and_sub' | 'digital';

export function matchesOwnershipFilter(
  ownershipType: string | null | undefined,
  filter: OwnershipFilter
): boolean {
  const kind = ownershipType ?? 'physical';
  switch (filter) {
    case 'physical':
      return kind === 'physical';
    case 'owned':
      return kind === 'physical' || kind === 'digital';
    case 'all':
      return true;
    case 'digital_and_sub':
      return kind === 'digital' || kind === 'subscription';
    case 'digital':
      return kind === 'digital';
  }
}

export interface LookupMaps {
  gameMap: Map<number, CachedCatalogGame>;
  platMap: Map<number, CachedLookupBundle['platforms'][number]>;
  condMap: Map<number, CachedLookupBundle['conditions'][number]>;
  mktMap: Map<number, CachedLookupBundle['markets'][number]>;
  stMap: Map<number, CachedLookupBundle['stores'][number]>;
  seriesMap: Map<number, CachedLookupBundle['series'][number]>;
  compMap: Map<number, CachedLookupBundle['companies'][number]>;
  devMap: Map<number, CachedLookupBundle['developers'][number]>;
  genreMap: Map<number, CachedLookupBundle['genres'][number]>;
  nfcTypeMap: Map<number, CachedLookupBundle['nfcFigureTypes'][number]>;
  nfcSeriesMap: Map<number, CachedLookupBundle['nfcFigureSeries'][number]>;
}

export interface AppDataContextValue {
  locale: 'es' | 'en';
  collator: Intl.Collator;
  isOnline: boolean;
  syncing: boolean;
  syncError: string | null;
  hidePrices: boolean;
  setHidePrices: React.Dispatch<React.SetStateAction<boolean>>;
  includeFamily: boolean;
  setIncludeFamily: React.Dispatch<React.SetStateAction<boolean>>;
  ownershipFilter: OwnershipFilter;
  setOwnershipFilter: React.Dispatch<React.SetStateAction<OwnershipFilter>>;
  pageSize: number;
  setPageSize: React.Dispatch<React.SetStateAction<number>>;
  catalogGames: CachedCatalogGame[];
  setCatalogGames: React.Dispatch<React.SetStateAction<CachedCatalogGame[]>>;
  gameEntries: CachedGameEntry[];
  setGameEntries: React.Dispatch<React.SetStateAction<CachedGameEntry[]>>;
  lookups: CachedLookupBundle | null;
  setLookups: React.Dispatch<React.SetStateAction<CachedLookupBundle | null>>;
  pendingMutationsCount: number;
  failedMutations: Array<OfflineMutation & { lastError?: string }>;
  retryFailedMutations: () => Promise<void>;
  discardFailedMutation: (clientMutationId: string) => Promise<void>;
  lookupMaps: LookupMaps;
  searchKeyByGameId: Map<number, string>;
  handleSync: (force?: boolean) => Promise<void>;
  loadFromIndexedDb: () => Promise<void>;
  formatPrice: (val: number | null | undefined) => string;
  formatDate: (val: string | null | undefined) => string;
  appOptions: AppOptions;
  updateAppOptions: (patch: Partial<AppOptions>) => void;
  resetAppOptions: () => void;
  renderPlatformBadge: (abbreviation?: string | null, fullName?: string | null) => React.ReactNode;
  renderConditionBadge: (conditionId?: number | null, label?: string | null) => React.ReactNode;
  renderMarketBadge: (marketCode?: string | null, marketName?: string | null) => React.ReactNode;
  applyResolvedCovers: (resolved: Array<{ gameId: number; coverUrl: string }>) => Promise<void>;
  scheduleVisibleCoverResolution: (gameIds: number[]) => void;
  attemptedCoverIdsRef: React.MutableRefObject<Set<number>>;
  // Modal triggers
  openCollectionModal: (opts: {
    mode: 'collection-item' | 'catalog-game' | 'game-override';
    category?: CollectionCategory;
    preselectedGame?: CachedCatalogGame | null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    editingItem?: any | null;
    purchasingWantedId?: number | null;
  }) => void;
  openPlaylogModal: (opts: {
    editingPlaylog?: CachedGamePlaylog | null;
    preselectedGame?: CachedCatalogGame | null;
  }) => void;
  openWantedModal: (opts?: { editingWantedGame?: CachedWantedGame | null }) => void;
  openHallOfFameModal: (opts?: {
    editingHallOfFame?: CachedHallOfFameItem | null;
    preselectedGameEntry?: CachedGameEntry | null;
    preselectedGame?: CachedCatalogGame | null;
  }) => void;
  openCatalogEntityModal: (
    entityType: EditableCatalogEntityType,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    entity: any
  ) => void;
  openScannerModal: () => void;
  setLightboxCover: (cover: { url: string; title: string } | null) => void;
  explorerRefreshTick: number;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

export function useAppData(): AppDataContextValue {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData must be used inside AppDataProvider');
  return ctx;
}

interface AppDataProviderProps {
  children: (modalProps: {
    scannerOpen: boolean;
    setScannerOpen: React.Dispatch<React.SetStateAction<boolean>>;
    formModalOpen: boolean;
    setFormModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
    formMode: 'collection-item' | 'catalog-game' | 'game-override';
    modalCategory: CollectionCategory;
    selectedGameForModal: CachedCatalogGame | null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    editingCollectionItem: any | null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    setEditingCollectionItem: React.Dispatch<React.SetStateAction<any | null>>;
    bumpExplorerRefresh: () => void;
    editingCatalogEntityType: EditableCatalogEntityType | null;
    setEditingCatalogEntityType: React.Dispatch<React.SetStateAction<EditableCatalogEntityType | null>>;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    editingCatalogEntity: any | null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    setEditingCatalogEntity: React.Dispatch<React.SetStateAction<any | null>>;
    catalogModalOpen: boolean;
    setCatalogModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
    playlogModalOpen: boolean;
    setPlaylogModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
    editingPlaylog: CachedGamePlaylog | null;
    setEditingPlaylog: React.Dispatch<React.SetStateAction<CachedGamePlaylog | null>>;
    preselectedGameForPlaylog: CachedCatalogGame | null;
    setPreselectedGameForPlaylog: React.Dispatch<React.SetStateAction<CachedCatalogGame | null>>;
    wantedModalOpen: boolean;
    setWantedModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
    editingWantedGame: CachedWantedGame | null;
    setEditingWantedGame: React.Dispatch<React.SetStateAction<CachedWantedGame | null>>;
    hallOfFameModalOpen: boolean;
    setHallOfFameModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
    editingHallOfFame: CachedHallOfFameItem | null;
    setEditingHallOfFame: React.Dispatch<React.SetStateAction<CachedHallOfFameItem | null>>;
    preselectedGameEntryForHallOfFame: CachedGameEntry | null;
    setPreselectedGameEntryForHallOfFame: React.Dispatch<React.SetStateAction<CachedGameEntry | null>>;
    preselectedGameForHallOfFame: CachedCatalogGame | null;
    setPreselectedGameForHallOfFame: React.Dispatch<React.SetStateAction<CachedCatalogGame | null>>;
    purchasingWantedId: number | null;
    setPurchasingWantedId: React.Dispatch<React.SetStateAction<number | null>>;
    lightboxCover: { url: string; title: string } | null;
    setLightboxCover: React.Dispatch<React.SetStateAction<{ url: string; title: string } | null>>;
  }) => React.ReactNode;
}

export const AppDataProvider: React.FC<AppDataProviderProps> = ({ children }) => {
  const { i18n } = useTranslation();
  const locale: 'es' | 'en' = i18n.language === 'en' ? 'en' : 'es';
  const collator = useMemo(
    () => new Intl.Collator(locale, { sensitivity: 'base' }),
    [locale]
  );

  const [appOptions, setAppOptions] = useState<AppOptions>(() => loadAppOptions());
  const updateAppOptions = useCallback((patch: Partial<AppOptions>) => {
    setAppOptions((prev) => {
      const next: AppOptions = {
        ...prev,
        ...patch,
        visibleTabs: {
          ...prev.visibleTabs,
          ...(patch.visibleTabs ?? {}),
        },
        visibleCatalogSubTabs: {
          ...prev.visibleCatalogSubTabs,
          ...(patch.visibleCatalogSubTabs ?? {}),
        },
        visibleCollectionCategories: {
          ...prev.visibleCollectionCategories,
          ...(patch.visibleCollectionCategories ?? {}),
          games: true,
        },
      };
      try {
        localStorage.setItem(APP_OPTIONS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, []);
  const resetAppOptions = useCallback(() => {
    setAppOptions(DEFAULT_APP_OPTIONS);
    try {
      localStorage.setItem(APP_OPTIONS_STORAGE_KEY, JSON.stringify(DEFAULT_APP_OPTIONS));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const [hidePrices, setHidePrices] = useState(() => loadAppOptions().hidePricesByDefault);
  const [includeFamily, setIncludeFamily] = useState(true);
  const [ownershipFilter, setOwnershipFilter] = useState<OwnershipFilter>(
    () => loadAppOptions().defaultOwnershipFilter
  );
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState(50);

  const [catalogGames, setCatalogGames] = useState<CachedCatalogGame[]>([]);
  const [gameEntries, setGameEntries] = useState<CachedGameEntry[]>([]);
  const [lookups, setLookups] = useState<CachedLookupBundle | null>(null);
  const [pendingMutationsCount, setPendingMutationsCount] = useState(0);
  const [failedMutations, setFailedMutations] = useState<Array<OfflineMutation & { lastError?: string }>>([]);

  // Modal states
  const [scannerOpen, setScannerOpen] = useState(false);
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [formMode, setFormMode] = useState<'collection-item' | 'catalog-game' | 'game-override'>('collection-item');
  const [modalCategory, setModalCategory] = useState<CollectionCategory>('games');
  const [selectedGameForModal, setSelectedGameForModal] = useState<CachedCatalogGame | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [editingCollectionItem, setEditingCollectionItem] = useState<any | null>(null);

  const [editingCatalogEntityType, setEditingCatalogEntityType] =
    useState<EditableCatalogEntityType | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [editingCatalogEntity, setEditingCatalogEntity] = useState<any | null>(null);
  const [catalogModalOpen, setCatalogModalOpen] = useState(false);

  const [playlogModalOpen, setPlaylogModalOpen] = useState(false);
  const [editingPlaylog, setEditingPlaylog] = useState<CachedGamePlaylog | null>(null);
  const [preselectedGameForPlaylog, setPreselectedGameForPlaylog] =
    useState<CachedCatalogGame | null>(null);
  const [wantedModalOpen, setWantedModalOpen] = useState(false);
  const [editingWantedGame, setEditingWantedGame] = useState<CachedWantedGame | null>(null);
  const [hallOfFameModalOpen, setHallOfFameModalOpen] = useState(false);
  const [editingHallOfFame, setEditingHallOfFame] = useState<CachedHallOfFameItem | null>(null);
  const [preselectedGameEntryForHallOfFame, setPreselectedGameEntryForHallOfFame] =
    useState<CachedGameEntry | null>(null);
  const [preselectedGameForHallOfFame, setPreselectedGameForHallOfFame] =
    useState<CachedCatalogGame | null>(null);
  const [purchasingWantedId, setPurchasingWantedId] = useState<number | null>(null);

  const [lightboxCover, setLightboxCover] = useState<{ url: string; title: string } | null>(null);
  const [explorerRefreshTick, setExplorerRefreshTick] = useState(0);

  const attemptedCoverIdsRef = useRef<Set<number>>(new Set());
  const coverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadFromIndexedDb = useCallback(async () => {
    const [games, entries, bundle, allQueued] = await Promise.all([
      offlineDb.catalogGames.toArray(),
      offlineDb.gameEntries.toArray(),
      offlineDb.lookupBundles.get('current'),
      offlineDb.mutationQueue.toArray(),
    ]);
    setCatalogGames(games);
    setGameEntries(entries);
    if (bundle) setLookups(bundle);
    setPendingMutationsCount(allQueued.length);
    setFailedMutations(allQueued.filter((m) => Boolean(m.lastError)));
  }, []);

  const refreshQueueState = useCallback(async () => {
    const allQueued = await offlineDb.mutationQueue.toArray();
    setPendingMutationsCount(allQueued.length);
    setFailedMutations(allQueued.filter((m) => Boolean(m.lastError)));
  }, []);

  const handleSync = useCallback(async (force = false) => {
    setSyncing(true);
    try {
      const result = await syncSnapshotFromServer(locale, { force });
      setIsOnline(true);
      setSyncError(null);
      if (!result.unchanged) {
        await loadFromIndexedDb();
      } else {
        await refreshQueueState();
      }
    } catch (err) {
      if (err instanceof SyncHttpError) {
        setIsOnline(true);
        setSyncError(err.message);
        console.error('Sync HTTP error:', err);
      } else {
        setIsOnline(false);
        setSyncError(null);
      }
      await loadFromIndexedDb();
    } finally {
      setSyncing(false);
    }
  }, [locale, loadFromIndexedDb, refreshQueueState]);

  const retryFailedMutations = useCallback(async () => {
    const queued = await offlineDb.mutationQueue.toArray();
    for (const m of queued) {
      if (m.lastError) {
        await offlineDb.mutationQueue.update(m.clientMutationId, { lastError: undefined });
      }
    }
    await refreshQueueState();
    await handleSync(true);
  }, [handleSync, refreshQueueState]);

  const discardFailedMutation = useCallback(
    async (clientMutationId: string) => {
      await offlineDb.mutationQueue.delete(clientMutationId);
      await refreshQueueState();
    },
    [refreshQueueState]
  );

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

  const lookupMaps = useMemo<LookupMaps>(() => {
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

  // Precomputed accent-stripped search index per game so typing is <1ms
  const searchKeyByGameId = useMemo(() => {
    const map = new Map<number, string>();
    const seriesMap = lookupMaps.seriesMap;
    for (const g of catalogGames) {
      const seriesName = g.seriesId ? seriesMap.get(g.seriesId)?.name ?? '' : '';
      const raw = [
        g.title,
        g.canonicalTitle,
        g.shortCode ?? '',
        g.localizedTitles?.es ?? '',
        g.localizedTitles?.en ?? '',
        g.localizedTitles?.ja ?? '',
        seriesName,
      ].join(' ');
      map.set(g.id, normalizeSearchStr(raw));
    }
    return map;
  }, [catalogGames, lookupMaps.seriesMap]);

  const applyResolvedCovers = useCallback(
    async (resolved: Array<{ gameId: number; coverUrl: string }>) => {
      if (resolved.length === 0) return;
      const urlByGameId = new Map(resolved.map((r) => [r.gameId, r.coverUrl]));
      setCatalogGames((prev) =>
        prev.map((g) => (urlByGameId.has(g.id) ? { ...g, coverUrl: urlByGameId.get(g.id)! } : g))
      );
      await offlineDb.catalogGames.bulkUpdate(
        resolved.map((r) => ({ key: r.gameId, changes: { coverUrl: r.coverUrl } }))
      );
    },
    []
  );

  const scheduleVisibleCoverResolution = useCallback(
    (gameIds: number[]) => {
      if (!isOnline || gameIds.length === 0) return;
      const batch = Array.from(new Set(gameIds))
        .filter((id) => !attemptedCoverIdsRef.current.has(id))
        .slice(0, 12);
      if (batch.length === 0) return;
      for (const id of batch) attemptedCoverIdsRef.current.add(id);

      if (coverTimerRef.current) clearTimeout(coverTimerRef.current);
      coverTimerRef.current = setTimeout(() => {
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
      }, 220);
    },
    [isOnline, applyResolvedCovers]
  );

  const formatPrice = useCallback(
    (val: number | null | undefined) => {
      if (hidePrices) return '••• €';
      if (val === null || val === undefined) return '—';
      return `${Number(val).toFixed(2)} €`;
    },
    [hidePrices]
  );

  const renderPlatformBadge = useCallback(
    (abbreviation?: string | null, fullName?: string | null) => {
      if (!abbreviation) return <span className="text-slate-500">—</span>;
      return (
        <span
          style={getPlatformBadgeStyle(abbreviation)}
          title={fullName ?? abbreviation}
          className="inline-flex min-h-[21px] items-center gap-1.5 rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-bold tracking-tight shadow-xs"
        >
          <span
            style={{ backgroundColor: getPlatformDotColor(abbreviation) }}
            className="h-1.5 w-1.5 rounded-full"
          />
          <PlatformLogo abbreviation={abbreviation} />
        </span>
      );
    },
    []
  );

  const renderConditionBadge = useCallback(
    (conditionId?: number | null, label?: string | null) => {
      if (!label) return <span className="text-slate-500">—</span>;
      const ConditionIcon = getConditionIcon(conditionId, label);
      return (
        <span
          style={getConditionBadgeStyle(conditionId)}
          className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold shadow-xs"
        >
          {ConditionIcon ? (
            <ConditionIcon
              style={{ color: getConditionDotColor(conditionId) }}
              className="h-3 w-3 shrink-0"
            />
          ) : (
            <span
              style={{ backgroundColor: getConditionDotColor(conditionId) }}
              className="h-1.5 w-1.5 rounded-full"
            />
          )}
          {label}
        </span>
      );
    },
    []
  );

  const renderMarketBadge = useCallback(
    (marketCode?: string | null, marketName?: string | null) => {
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
    },
    []
  );

  const formatDate = useCallback(
    (val: string | null | undefined): string => {
      if (!val) return '—';
      const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(val.trim());
      if (!match) return val;
      const [, y, m, d] = match;
      if (appOptions.dateFormat === 'dmy') return `${d}/${m}/${y}`;
      if (appOptions.dateFormat === 'mdy') return `${m}/${d}/${y}`;
      if (appOptions.dateFormat === 'ymd') return `${y}-${m}-${d}`;
      return new Date(Number(y), Number(m) - 1, Number(d)).toLocaleDateString();
    },
    [appOptions.dateFormat]
  );

  const openCollectionModal: AppDataContextValue['openCollectionModal'] = useCallback((opts) => {
    setFormMode(opts.mode);
    setModalCategory(opts.category ?? 'games');
    setSelectedGameForModal(opts.preselectedGame ?? null);
    setEditingCollectionItem(opts.editingItem ?? null);
    if (opts.purchasingWantedId !== undefined) {
      setPurchasingWantedId(opts.purchasingWantedId ?? null);
    }
    setFormModalOpen(true);
  }, []);

  const openPlaylogModal: AppDataContextValue['openPlaylogModal'] = useCallback((opts) => {
    setEditingPlaylog(opts.editingPlaylog ?? null);
    setPreselectedGameForPlaylog(opts.preselectedGame ?? null);
    setPlaylogModalOpen(true);
  }, []);

  const openWantedModal: AppDataContextValue['openWantedModal'] = useCallback((opts) => {
    setEditingWantedGame(opts?.editingWantedGame ?? null);
    setWantedModalOpen(true);
  }, []);

  const openHallOfFameModal: AppDataContextValue['openHallOfFameModal'] = useCallback((opts) => {
    setEditingHallOfFame(opts?.editingHallOfFame ?? null);
    setPreselectedGameEntryForHallOfFame(opts?.preselectedGameEntry ?? null);
    setPreselectedGameForHallOfFame(opts?.preselectedGame ?? null);
    setHallOfFameModalOpen(true);
  }, []);

  const openCatalogEntityModal: AppDataContextValue['openCatalogEntityModal'] = useCallback(
    (entityType, entity) => {
      setEditingCatalogEntityType(entityType);
      setEditingCatalogEntity(entity);
      setCatalogModalOpen(true);
    },
    []
  );

  const openScannerModal = useCallback(() => setScannerOpen(true), []);

  const value: AppDataContextValue = {
    locale,
    collator,
    isOnline,
    syncing,
    syncError,
    hidePrices,
    setHidePrices,
    includeFamily,
    setIncludeFamily,
    ownershipFilter,
    setOwnershipFilter,
    pageSize,
    setPageSize,
    catalogGames,
    setCatalogGames,
    gameEntries,
    setGameEntries,
    lookups,
    setLookups,
    pendingMutationsCount,
    failedMutations,
    retryFailedMutations,
    discardFailedMutation,
    lookupMaps,
    searchKeyByGameId,
    handleSync,
    loadFromIndexedDb,
    formatPrice,
    formatDate,
    appOptions,
    updateAppOptions,
    resetAppOptions,
    renderPlatformBadge,
    renderConditionBadge,
    renderMarketBadge,
    applyResolvedCovers,
    scheduleVisibleCoverResolution,
    attemptedCoverIdsRef,
    openCollectionModal,
    openPlaylogModal,
    openWantedModal,
    openHallOfFameModal,
    openCatalogEntityModal,
    openScannerModal,
    setLightboxCover,
    explorerRefreshTick,
  };

  return (
    <AppDataContext.Provider value={value}>
      {children({
        scannerOpen,
        setScannerOpen,
        formModalOpen,
        setFormModalOpen,
        formMode,
        modalCategory,
        selectedGameForModal,
        editingCollectionItem,
        setEditingCollectionItem,
        bumpExplorerRefresh: () => setExplorerRefreshTick((n) => n + 1),
        editingCatalogEntityType,
        setEditingCatalogEntityType,
        editingCatalogEntity,
        setEditingCatalogEntity,
        catalogModalOpen,
        setCatalogModalOpen,
        playlogModalOpen,
        setPlaylogModalOpen,
        editingPlaylog,
        setEditingPlaylog,
        preselectedGameForPlaylog,
        setPreselectedGameForPlaylog,
        wantedModalOpen,
        setWantedModalOpen,
        editingWantedGame,
        setEditingWantedGame,
        hallOfFameModalOpen,
        setHallOfFameModalOpen,
        editingHallOfFame,
        setEditingHallOfFame,
        preselectedGameEntryForHallOfFame,
        setPreselectedGameEntryForHallOfFame,
        preselectedGameForHallOfFame,
        setPreselectedGameForHallOfFame,
        purchasingWantedId,
        setPurchasingWantedId,
        lightboxCover,
        setLightboxCover,
      })}
    </AppDataContext.Provider>
  );
};
