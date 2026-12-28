import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Barcode,
  Plus,
  Edit3,
  CheckCircle2,
  AlertTriangle,
  ArrowUp,
  ArrowDown,
  Trophy,
  Crown,
  Play,
  Check,
  Star,
  Bookmark,
  SlidersHorizontal,
  ChevronDown,
  Cloud,
  Archive,
  ArrowUpRight,
} from 'lucide-react';
import type {
  CachedGameEntry,
  CachedGamePlaylog,
  CachedHallOfFameItem,
  CachedStashGame,
  CachedWantedGame,
} from '../db/offline-db.js';
import { promoteStashGameToCollection } from '../utils/stashPromote.js';
import {
  useAppData,
  matchesOwnershipFilter,
  type OwnershipFilter,
} from '../context/AppDataContext.js';
import { SearchInput } from '../components/SearchInput.js';
import { GameCoverThumbnail } from '../components/GameCoverThumbnail.js';
import { StoreLogo, hasStoreLogo } from '../components/StoreLogo.js';
import { getGenreIcon } from '../utils/genreIcons.js';

interface StoreTabProps {
  externalQuery?: string;
}

export const StoreTab: React.FC<StoreTabProps> = ({ externalQuery }) => {
  const { t } = useTranslation();
  const {
    locale,
    collator,
    catalogGames,
    gameEntries,
    lookups,
    lookupMaps,
    searchKeyByGameId,
    includeFamily,
    ownershipFilter,
    setOwnershipFilter,
    isOnline,
    formatPrice,
    formatDate,
    appOptions,
    renderPlatformBadge,
    renderConditionBadge,
    renderMarketBadge,
    scheduleVisibleCoverResolution,
    openCollectionModal,
    openPlaylogModal,
    openHallOfFameModal,
    openScannerModal,
    setLightboxCover,
    loadFromIndexedDb,
  } = useAppData();

  const [storeQuery, setStoreQuery] = useState(externalQuery ?? '');
  const [storePlatformId, setStorePlatformId] = useState<number | ''>('');
  const [storeGenreId, setStoreGenreId] = useState<number | ''>('');
  const [storeSeriesId, setStoreSeriesId] = useState<number | ''>('');
  const [storeDeveloperId, setStoreDeveloperId] = useState<number | ''>('');
  const [storeCompanyId, setStoreCompanyId] = useState<number | ''>('');
  const [storeMarketId, setStoreMarketId] = useState<number | ''>('');
  const [storeReleaseFilter, setStoreReleaseFilter] = useState('');
  const [storeCollectionStatus, setStoreCollectionStatus] = useState<
    '' | 'owned' | 'not_owned' | 'wanted'
  >('');
  const [storeBacklogStatus, setStoreBacklogStatus] = useState('');
  const [storeExtraFilter, setStoreExtraFilter] = useState<
    '' | 'special' | 'any_extra' | 'steelbook' | 'guide' | 'artbook' | 'nfc'
  >('');
  const [showFilters, setShowFilters] = useState(false);
  const [showOtherFilters, setShowOtherFilters] = useState(false);
  const [storeSortBy, setStoreSortBy] = useState<'title' | 'launchDate' | 'lastBought'>('lastBought');
  const BATCH_SIZE = 24;
  const [storeSortDir, setStoreSortDir] = useState<'asc' | 'desc'>('desc');
  const [visibleCount, setVisibleCount] = useState(BATCH_SIZE);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [promotingStashId, setPromotingStashId] = useState<number | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const stashMatches = useMemo<CachedStashGame[]>(() => {
    const q = storeQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const list = lookups?.stashGames ?? [];
    if (list.length === 0) return [];
    return list
      .filter((s) => s.title.toLowerCase().includes(q) || (s.notes?.toLowerCase().includes(q) ?? false))
      .slice(0, 10);
  }, [storeQuery, lookups?.stashGames]);

  const handlePromoteFromStore = async (item: CachedStashGame) => {
    if (!window.confirm(t('stash.promoteConfirm', { title: item.title }))) return;
    setPromotingStashId(item.id);
    try {
      const pcPlatform = (lookups?.platforms ?? []).find(
        (p) => p.abbreviation.trim().toUpperCase() === 'PC' || p.name.trim().toUpperCase() === 'PC'
      );
      await promoteStashGameToCollection({
        stashGame: item,
        catalogGames,
        defaultPcPlatformId: pcPlatform?.id ?? null,
        loadFromIndexedDb,
      });
    } finally {
      setPromotingStashId(null);
    }
  };

  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 300);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setVisibleCount(BATCH_SIZE);
  }, [
    storeQuery,
    storePlatformId,
    storeGenreId,
    storeSeriesId,
    storeDeveloperId,
    storeCompanyId,
    storeMarketId,
    storeReleaseFilter,
    storeCollectionStatus,
    storeBacklogStatus,
    storeExtraFilter,
    storeSortBy,
    storeSortDir,
    includeFamily,
    ownershipFilter,
  ]);

  useEffect(() => {
    if (externalQuery !== undefined) {
      setStoreQuery(externalQuery);
    }
  }, [externalQuery]);

  const sortedPlatforms = useMemo(() => {
    return [...(lookups?.platforms ?? [])].sort((a, b) =>
      collator.compare(a.abbreviation, b.abbreviation)
    );
  }, [lookups?.platforms, collator]);

  const sortedGenres = useMemo(() => {
    return [...(lookups?.genres ?? [])].sort((a, b) =>
      collator.compare(
        locale === 'en' ? a.nameEn : a.nameEs,
        locale === 'en' ? b.nameEn : b.nameEs
      )
    );
  }, [lookups?.genres, locale, collator]);

  const sortedSeries = useMemo(() => {
    return [...(lookups?.series ?? [])].sort((a, b) => collator.compare(a.name, b.name));
  }, [lookups?.series, collator]);

  const sortedDevelopers = useMemo(() => {
    return [...(lookups?.developers ?? [])].sort((a, b) => collator.compare(a.name, b.name));
  }, [lookups?.developers, collator]);

  const sortedCompanies = useMemo(() => {
    return [...(lookups?.companies ?? [])].sort((a, b) => collator.compare(a.name, b.name));
  }, [lookups?.companies, collator]);

  const sortedMarkets = useMemo(() => {
    return [...(lookups?.markets ?? [])].sort((a, b) =>
      collator.compare(
        locale === 'en' ? a.nameEn : a.nameEs,
        locale === 'en' ? b.nameEn : b.nameEs
      )
    );
  }, [lookups?.markets, locale, collator]);

  const releaseYearOptions = useMemo(() => {
    const years = new Set<number>();
    const decades = new Set<number>();
    for (const g of catalogGames) {
      const raw = g.releaseDateEu || g.releaseDateUs || g.releaseDateJp || '';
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
  }, [catalogGames]);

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

  const activeWantedGameIds = useMemo(() => {
    const set = new Set<number>();
    for (const w of lookups?.wantedGames ?? []) {
      if (w.gameId && !w.purchasedGameEntryId) set.add(w.gameId);
    }
    return set;
  }, [lookups?.wantedGames]);

  const otherFiltersCount =
    (storeGenreId ? 1 : 0) +
    (storeSeriesId ? 1 : 0) +
    (storeDeveloperId ? 1 : 0) +
    (storeCompanyId ? 1 : 0) +
    (storeMarketId ? 1 : 0) +
    (storeReleaseFilter ? 1 : 0) +
    (storeCollectionStatus ? 1 : 0) +
    (storeBacklogStatus ? 1 : 0) +
    (storeExtraFilter ? 1 : 0);

  const activeFiltersCount =
    (storePlatformId ? 1 : 0) +
    (ownershipFilter !== 'physical' ? 1 : 0) +
    otherFiltersCount;

  const clearAllFilters = () => {
    setStorePlatformId('');
    setOwnershipFilter('physical');
    setStoreGenreId('');
    setStoreSeriesId('');
    setStoreDeveloperId('');
    setStoreCompanyId('');
    setStoreMarketId('');
    setStoreReleaseFilter('');
    setStoreCollectionStatus('');
    setStoreBacklogStatus('');
    setStoreExtraFilter('');
  };

  const entriesAndDates = useMemo(() => {
    const entriesByGame = new Map<number, CachedGameEntry[]>();
    const latestPurchaseByGame = new Map<number, string>();
    const earliestPurchaseByGame = new Map<number, string>();
    for (const e of gameEntries) {
      if (!includeFamily && e.isFamilyShared) continue;
      if (!matchesOwnershipFilter(e.ownershipType, ownershipFilter)) continue;
      const list = entriesByGame.get(e.gameId) ?? [];
      list.push(e);
      entriesByGame.set(e.gameId, list);
      if (e.purchaseDate) {
        const prevLatest = latestPurchaseByGame.get(e.gameId) ?? '';
        if (e.purchaseDate > prevLatest) {
          latestPurchaseByGame.set(e.gameId, e.purchaseDate);
        }
        const prevEarliest = earliestPurchaseByGame.get(e.gameId) ?? '';
        if (!prevEarliest || e.purchaseDate < prevEarliest) {
          earliestPurchaseByGame.set(e.gameId, e.purchaseDate);
        }
      }
    }
    return { entriesByGame, latestPurchaseByGame, earliestPurchaseByGame };
  }, [gameEntries, includeFamily, ownershipFilter]);

  const sortedCatalogGames = useMemo(() => {
    const { latestPurchaseByGame, earliestPurchaseByGame } = entriesAndDates;
    const mult = storeSortDir === 'desc' ? -1 : 1;
    return [...catalogGames].sort((a, b) => {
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
        const dateMap = storeSortDir === 'asc' ? earliestPurchaseByGame : latestPurchaseByGame;
        const pa = dateMap.get(a.id) ?? '';
        const pb = dateMap.get(b.id) ?? '';
        if (!pa && !pb) return collator.compare(titleA, titleB);
        if (!pa) return 1;
        if (!pb) return -1;
        const cmp = pa.localeCompare(pb) * mult;
        return cmp !== 0 ? cmp : collator.compare(titleA, titleB);
      }

      return collator.compare(titleA, titleB) * mult;
    });
  }, [catalogGames, entriesAndDates, storeSortBy, storeSortDir, locale, collator]);

  const storeFilteredGames = useMemo(() => {
    const q = storeQuery
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const { entriesByGame } = entriesAndDates;

    let candidateGames = sortedCatalogGames;
    if (ownershipFilter === 'digital_and_sub' || ownershipFilter === 'digital') {
      candidateGames = candidateGames.filter((g) => (entriesByGame.get(g.id)?.length ?? 0) > 0);
    }
    if (q) {
      candidateGames = candidateGames.filter((g) => {
        const key = searchKeyByGameId.get(g.id) ?? '';
        return key.includes(q);
      });
    }
    if (storePlatformId) {
      const targetId = Number(storePlatformId);
      candidateGames = candidateGames.filter((g) => {
        const copies = entriesByGame.get(g.id) ?? [];
        return g.originalPlatformId === targetId || copies.some((c) => c.platformId === targetId);
      });
    }
    if (storeGenreId) {
      const targetGenreId = Number(storeGenreId);
      candidateGames = candidateGames.filter((g) => g.genreId === targetGenreId);
    }
    if (storeSeriesId) {
      const targetSeriesId = Number(storeSeriesId);
      candidateGames = candidateGames.filter((g) => g.seriesId === targetSeriesId);
    }
    if (storeDeveloperId) {
      const targetDevId = Number(storeDeveloperId);
      candidateGames = candidateGames.filter((g) => g.developerId === targetDevId);
    }
    if (storeCompanyId) {
      const targetCompId = Number(storeCompanyId);
      candidateGames = candidateGames.filter((g) => g.companyId === targetCompId);
    }
    if (storeMarketId) {
      const targetMarketId = Number(storeMarketId);
      candidateGames = candidateGames.filter((g) =>
        (entriesByGame.get(g.id) ?? []).some((c) => c.marketId === targetMarketId)
      );
    }
    if (storeReleaseFilter) {
      if (storeReleaseFilter.startsWith('decade:')) {
        const dec = Number(storeReleaseFilter.slice(7));
        candidateGames = candidateGames.filter((g) => {
          const raw = g.releaseDateEu || g.releaseDateUs || g.releaseDateJp || '';
          const m = /^(\d{4})/.exec(raw);
          if (!m) return false;
          const yr = Number(m[1]);
          return yr >= dec && yr < dec + 10;
        });
      } else if (storeReleaseFilter.startsWith('year:')) {
        const yrPrefix = storeReleaseFilter.slice(5);
        candidateGames = candidateGames.filter((g) => {
          const raw = g.releaseDateEu || g.releaseDateUs || g.releaseDateJp || '';
          return raw.startsWith(yrPrefix);
        });
      }
    }
    if (storeCollectionStatus === 'owned') {
      candidateGames = candidateGames.filter((g) => (entriesByGame.get(g.id)?.length ?? 0) > 0);
    } else if (storeCollectionStatus === 'not_owned') {
      candidateGames = candidateGames.filter((g) => (entriesByGame.get(g.id)?.length ?? 0) === 0);
    } else if (storeCollectionStatus === 'wanted') {
      candidateGames = candidateGames.filter((g) => activeWantedGameIds.has(g.id));
    }
    if (storeBacklogStatus) {
      if (storeBacklogStatus === 'none') {
        candidateGames = candidateGames.filter((g) => !playlogByGameId.has(g.id));
      } else {
        candidateGames = candidateGames.filter(
          (g) => playlogByGameId.get(g.id)?.status === storeBacklogStatus
        );
      }
    }
    if (storeExtraFilter) {
      candidateGames = candidateGames.filter((g) => {
        if (storeExtraFilter === 'special') {
          return (entriesByGame.get(g.id) ?? []).some((c) => c.isSpecialEdition);
        }
        const anc = lookups?.ancillaryCountsByGame?.[g.id];
        if (!anc) return false;
        if (storeExtraFilter === 'steelbook') return anc.steelbooks > 0;
        if (storeExtraFilter === 'guide') return anc.guides > 0;
        if (storeExtraFilter === 'artbook') return anc.artbooks > 0;
        if (storeExtraFilter === 'nfc') return anc.nfcFigures > 0;
        return anc.steelbooks + anc.guides + anc.artbooks + anc.nfcFigures > 0;
      });
    }
    return candidateGames;
  }, [
    sortedCatalogGames,
    entriesAndDates,
    searchKeyByGameId,
    storeQuery,
    storePlatformId,
    storeGenreId,
    storeSeriesId,
    storeDeveloperId,
    storeCompanyId,
    storeMarketId,
    storeReleaseFilter,
    storeCollectionStatus,
    storeBacklogStatus,
    storeExtraFilter,
    activeWantedGameIds,
    playlogByGameId,
    lookups?.ancillaryCountsByGame,
    ownershipFilter,
  ]);

  const storeResults = useMemo(() => {
    const { platMap, condMap, mktMap, stMap, seriesMap, genreMap } = lookupMaps;
    const { entriesByGame } = entriesAndDates;

    return storeFilteredGames
      .slice(0, visibleCount)
      .map((game) => {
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

      let status:
        | 'OWNED'
        | 'OWNED_ON_PLATFORM'
        | 'OWNED_OTHER_PLATFORM'
        | 'FAMILY_ONLY'
        | 'NOT_OWNED' = 'NOT_OWNED';

      if (ownedOnTarget) status = targetPlat ? 'OWNED_ON_PLATFORM' : 'OWNED';
      else if (ownedOtherPlat) status = 'OWNED_OTHER_PLATFORM';
      else if (hasFamilyCopy) status = 'FAMILY_ONLY';

      const ancillary = lookups?.ancillaryCountsByGame?.[game.id] ?? {
        steelbooks: 0,
        guides: 0,
        artbooks: 0,
        nfcFigures: 0,
      };

      const activeWanted = (lookups?.wantedGames ?? []).filter(
        (w) => w.gameId === game.id && !w.purchasedGameEntryId
      );
      const wantedMatch: CachedWantedGame | null =
        (targetPlat
          ? activeWanted.find((w) => w.platformId === targetPlat) ??
            activeWanted.find((w) => w.platformId == null) ??
            activeWanted[0]
          : activeWanted[0]) ?? null;
      const wantedPlatform = wantedMatch?.platformId
        ? platMap.get(wantedMatch.platformId) ?? null
        : null;

      const genre = game.genreId ? genreMap.get(game.genreId) : null;
      return {
        game,
        displayTitle: game.localizedTitles?.[locale] ?? game.title,
        originalPlatform: game.originalPlatformId ? platMap.get(game.originalPlatformId) : null,
        seriesName: game.seriesId ? seriesMap.get(game.seriesId)?.name : null,
        genreCode: genre?.code ?? null,
        genreName: genre ? (locale === 'en' ? genre.nameEn : genre.nameEs) : null,
        genreIcon: genre ? getGenreIcon(genre.code, genre.nameEn, genre.nameEs) : null,
        status,
        ancillary,
        wantedMatch,
        wantedPlatform,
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
    storeFilteredGames,
    visibleCount,
    entriesAndDates,
    lookups,
    lookupMaps,
    storePlatformId,
    includeFamily,
    locale,
  ]);

  const hallOfFameByGameId = useMemo(() => {
    const entryToGame = new Map(gameEntries.map((e) => [e.id, e.gameId]));
    const map = new Map<number, CachedHallOfFameItem>();
    for (const h of lookups?.hallOfFame ?? []) {
      const gid = entryToGame.get(h.gameEntryId);
      if (gid && !map.has(gid)) {
        map.set(gid, h);
      }
    }
    return map;
  }, [lookups?.hallOfFame, gameEntries]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || visibleCount >= storeFilteredGames.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => Math.min(prev + BATCH_SIZE, storeFilteredGames.length));
        }
      },
      { rootMargin: '400px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visibleCount, storeFilteredGames.length]);

  useEffect(() => {
    const missingIds = storeResults.filter((r) => !r.game.coverUrl).map((r) => r.game.id);
    scheduleVisibleCoverResolution(missingIds);
  }, [storeResults, scheduleVisibleCoverResolution]);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950/70 p-4 sm:p-5 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-white">{t('storeMode.title')}</h2>
            <p className="text-xs text-slate-300 mt-0.5">{t('storeMode.subtitle')}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openScannerModal}
              className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-600/30 hover:bg-indigo-500"
            >
              <Barcode className="h-4 w-4" />
              {t('storeMode.scanBarcode')}
            </button>
            <button
              type="button"
              onClick={() => openCollectionModal({ mode: 'collection-item', category: 'games' })}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-slate-700"
            >
              <Plus className="h-4 w-4" />
              {t('storeMode.quickAdd')}
            </button>
          </div>
        </div>

        {/* Search, Sort & Filters Toggle Bar */}
        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <SearchInput
            value={storeQuery}
            onChange={setStoreQuery}
            placeholder={t('storeMode.searchPlaceholder')}
            inputClassName="w-full rounded-xl border border-slate-700 bg-slate-950/90 pl-10 pr-9 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
          />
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
          <button
            type="button"
            aria-expanded={showFilters}
            onClick={() => setShowFilters((prev) => !prev)}
            className={`flex shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition ${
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
        </div>

        {/* Collapsible Filter Panel */}
        {showFilters && (
          <div className="mt-2.5 space-y-2.5 rounded-xl border border-slate-800/90 bg-slate-950/60 p-3">
            {/* Level 1: Primary Filters */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <select
                value={storePlatformId}
                onChange={(e) => setStorePlatformId(e.target.value ? Number(e.target.value) : '')}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="">{t('storeMode.allPlatforms')}</option>
                {sortedPlatforms.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.abbreviation} — {p.name}
                  </option>
                ))}
              </select>
              <select
                value={ownershipFilter}
                onChange={(e) => setOwnershipFilter(e.target.value as OwnershipFilter)}
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="physical">{t('toggles.ownershipFilter.physical')}</option>
                <option value="owned">{t('toggles.ownershipFilter.owned')}</option>
                <option value="all">{t('toggles.ownershipFilter.all')}</option>
                <option value="digital_and_sub">{t('toggles.ownershipFilter.digital_and_sub')}</option>
                <option value="digital">{t('toggles.ownershipFilter.digital')}</option>
              </select>
              <button
                type="button"
                aria-expanded={showOtherFilters}
                onClick={() => setShowOtherFilters((prev) => !prev)}
                className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-sm font-semibold shadow-sm transition ${
                  showOtherFilters || otherFiltersCount > 0
                    ? 'border-indigo-500/60 bg-indigo-500/20 text-indigo-100 hover:bg-indigo-500/30'
                    : 'border-indigo-500/30 bg-slate-800/80 text-slate-100 hover:border-indigo-500/50 hover:bg-slate-800'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                <span>{t('storeMode.otherFiltersBtn')}</span>
                {otherFiltersCount > 0 && (
                  <span className="rounded-full bg-indigo-500 px-1.5 py-0.2 text-[10px] font-bold text-white">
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
              <div className="grid grid-cols-1 gap-2.5 border-t border-slate-800/80 pt-2.5 sm:grid-cols-2 lg:grid-cols-3">
                <select
                  value={storeGenreId}
                  onChange={(e) => setStoreGenreId(e.target.value ? Number(e.target.value) : '')}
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
                  value={storeSeriesId}
                  onChange={(e) => setStoreSeriesId(e.target.value ? Number(e.target.value) : '')}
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
                  value={storeCollectionStatus}
                  onChange={(e) =>
                    setStoreCollectionStatus(
                      e.target.value as '' | 'owned' | 'not_owned' | 'wanted'
                    )
                  }
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">{t('storeMode.collectionStatusAll')}</option>
                  <option value="owned">{t('storeMode.collectionStatusOwned')}</option>
                  <option value="not_owned">{t('storeMode.collectionStatusNotOwned')}</option>
                  <option value="wanted">{t('storeMode.collectionStatusWanted')}</option>
                </select>
                <select
                  value={storeBacklogStatus}
                  onChange={(e) => setStoreBacklogStatus(e.target.value)}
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
                  value={storeDeveloperId}
                  onChange={(e) => setStoreDeveloperId(e.target.value ? Number(e.target.value) : '')}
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
                  value={storeCompanyId}
                  onChange={(e) => setStoreCompanyId(e.target.value ? Number(e.target.value) : '')}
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
                  value={storeReleaseFilter}
                  onChange={(e) => setStoreReleaseFilter(e.target.value)}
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
                  value={storeMarketId}
                  onChange={(e) => setStoreMarketId(e.target.value ? Number(e.target.value) : '')}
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
                  value={storeExtraFilter}
                  onChange={(e) =>
                    setStoreExtraFilter(
                      e.target.value as
                        | ''
                        | 'special'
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
                  <option value="special">{t('storeMode.extrasSpecial')}</option>
                  <option value="any_extra">{t('storeMode.extrasAny')}</option>
                  <option value="steelbook">{t('storeMode.extrasSteelbook')}</option>
                  <option value="guide">{t('storeMode.extrasGuide')}</option>
                  <option value="artbook">{t('storeMode.extrasArtbook')}</option>
                  <option value="nfc">{t('storeMode.extrasNfc')}</option>
                </select>
              </div>
            )}

            {activeFiltersCount > 0 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="text-xs font-medium text-indigo-300 hover:text-indigo-200 hover:underline"
                >
                  {t('storeMode.clearFilters')}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between px-1 text-xs text-slate-400">
        <span>
          {t('pagination.showing', {
            from: storeResults.length > 0 ? 1 : 0,
            to: storeResults.length,
            total: storeFilteredGames.length,
          })}
        </span>
      </div>

      {/* Instant Ownership Cards Grid */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
        {storeResults.map((item) => {
          const badgeStyles: Record<string, string> = {
            OWNED: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
            OWNED_ON_PLATFORM: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
            OWNED_OTHER_PLATFORM: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
            FAMILY_ONLY: 'border-blue-500/40 bg-blue-500/15 text-blue-300',
            NOT_OWNED: 'border-slate-700 bg-slate-800/80 text-slate-400',
          };

          const existingPlaylog = playlogByGameId.get(item.game.id);
          const playStatus = existingPlaylog?.status;
          const existingHallOfFame = hallOfFameByGameId.get(item.game.id);

          const totalAncillary =
            item.ancillary.steelbooks +
            item.ancillary.guides +
            item.ancillary.artbooks +
            item.ancillary.nfcFigures;

          const trimmedCover = item.game.coverUrl?.trim() ?? '';
          const cardBgUrl = trimmedCover
            ? trimmedCover.startsWith('/api/') || !isOnline || item.game.id < 0
              ? trimmedCover
              : `/api/v1/covers/game/${item.game.id}?u=${encodeURIComponent(trimmedCover)}`
            : null;

          return (
            <div
              key={item.game.id}
              className={`group relative flex flex-col justify-between overflow-hidden rounded-2xl border bg-slate-900/75 p-4 transition ${
                item.wantedMatch
                  ? 'border-amber-400/70 ring-1 ring-amber-400/25 hover:border-amber-300'
                  : 'border-slate-800/90 hover:border-slate-700'
              }`}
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
                    {item.status === 'OWNED' || item.status === 'OWNED_ON_PLATFORM' ? (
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
                      {appOptions.showDbIds && (
                        <span className="ml-1.5 font-mono text-[10px] font-normal text-slate-500">
                          #{item.game.id}
                        </span>
                      )}
                    </h3>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                      {item.originalPlatform &&
                        renderPlatformBadge(
                          item.originalPlatform.abbreviation,
                          item.originalPlatform.name
                        )}
                      {item.genreCode && (() => {
                        const GenreIcon = item.genreIcon;
                        return (
                          <span
                            title={item.genreName ?? item.genreCode}
                            className="inline-flex max-w-full items-center gap-1 truncate rounded-md border border-slate-700/80 bg-slate-950/60 px-1.5 py-0.5 text-[11px] font-medium text-slate-300"
                          >
                            {GenreIcon && <GenreIcon className="h-3 w-3 shrink-0 text-indigo-300" />}
                            <span className="truncate">{item.genreCode}</span>
                          </span>
                        );
                      })()}
                      {item.seriesName && (
                        <span className="max-w-full truncate">• {item.seriesName}</span>
                      )}
                    </div>

                    {/* 3 Regional Release Dates (EU -> USA -> JP) */}
                    <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-slate-400">
                      <span className="rounded bg-slate-950/70 px-1.5 py-0.5">
                        🇪🇺 {locale === 'en' ? 'EU' : 'UE'}:{' '}
                        <strong className="text-slate-200">{formatDate(item.game.releaseDateEu)}</strong>
                      </span>
                      <span className="rounded bg-slate-950/70 px-1.5 py-0.5">
                        🇺🇸 USA:{' '}
                        <strong className="text-slate-200">{formatDate(item.game.releaseDateUs)}</strong>
                      </span>
                      <span className="rounded bg-slate-950/70 px-1.5 py-0.5">
                        🇯🇵 JP:{' '}
                        <strong className="text-slate-200">{formatDate(item.game.releaseDateJp)}</strong>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Wanted Alert Banner */}
                {item.wantedMatch && (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-xs">
                    <div className="flex items-center gap-1.5 font-bold text-amber-200">
                      <Bookmark className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                      <span>{t('storeMode.wantedAlert')}</span>
                      {item.wantedPlatform && (
                        <span className="rounded bg-amber-500/25 px-1.5 py-0.5 font-mono text-[10px] text-amber-100">
                          {item.wantedPlatform.abbreviation}
                        </span>
                      )}
                    </div>
                    <span className="font-mono font-semibold text-amber-100">
                      {item.wantedMatch.maxPrice !== null && item.wantedMatch.maxPrice !== undefined
                        ? t('storeMode.wantedMaxPrice', {
                            price: formatPrice(item.wantedMatch.maxPrice),
                          })
                        : t('storeMode.wantedNoBudget')}
                    </span>
                  </div>
                )}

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
                          {appOptions.showDbIds && (
                            <span className="font-mono text-[10px] text-slate-500">
                              #{copy.id}
                            </span>
                          )}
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
                              locale === 'en' ? copy.condition.nameEn : copy.condition.nameEs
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
                              title={
                                copy.store?.name
                                  ? `${t(`fields.ownershipTypes.${copy.ownershipType}`)} | ${copy.store.name}`
                                  : t(`fields.ownershipTypes.${copy.ownershipType}`)
                              }
                              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                copy.ownershipType === 'subscription'
                                  ? 'bg-sky-500/20 text-sky-300'
                                  : 'bg-cyan-500/20 text-cyan-300'
                              }`}
                            >
                              {copy.ownershipType === 'digital' && (
                                <Cloud className="h-3 w-3 shrink-0" />
                              )}
                              <span>{t(`fields.ownershipTypes.${copy.ownershipType}`)}</span>
                              {copy.store?.name && (
                                <>
                                  <span className="opacity-60">|</span>
                                  {hasStoreLogo(copy.store.name) ? (
                                    <StoreLogo storeName={copy.store.name} className="h-3.5 w-3.5 shrink-0" />
                                  ) : (
                                    <span>{copy.store.name}</span>
                                  )}
                                </>
                              )}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-semibold text-emerald-400">
                            {formatPrice(copy.price)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              openCollectionModal({
                                mode: 'collection-item',
                                category: 'games',
                                editingItem: copy,
                                preselectedGame: item.game,
                              })
                            }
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
                  onClick={() =>
                    openCollectionModal({
                      mode: 'collection-item',
                      category: 'games',
                      preselectedGame: item.game,
                      purchasingWantedId: item.wantedMatch?.id ?? null,
                      ...(item.wantedMatch
                        ? {
                            editingItem: {
                              ...(item.wantedMatch.platformId
                                ? { platformId: item.wantedMatch.platformId }
                                : {}),
                              ...(item.wantedMatch.maxPrice !== null &&
                              item.wantedMatch.maxPrice !== undefined
                                ? { price: item.wantedMatch.maxPrice }
                                : {}),
                            },
                          }
                        : {}),
                    })
                  }
                  className="flex-1 rounded-xl bg-indigo-600/20 px-3 py-1.5 text-xs font-semibold text-indigo-300 hover:bg-indigo-600 hover:text-white transition"
                >
                  {t('storeMode.quickAdd')}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openPlaylogModal({
                      editingPlaylog: existingPlaylog ?? null,
                      preselectedGame: item.game,
                    })
                  }
                  title={
                    existingPlaylog
                      ? `${t('backlog.editEntry')} (${t(`backlog.statuses.${existingPlaylog.status}`)})`
                      : t('backlog.addEntry')
                  }
                  className="relative rounded-xl border border-slate-700 p-1.5 text-amber-400 hover:bg-slate-800 hover:text-amber-300"
                >
                  <Trophy className="h-4 w-4" />
                  {playStatus === 'playing' && (
                    <span className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-sky-500 text-white shadow-sm ring-2 ring-slate-900">
                      <Play className="h-2.5 w-2.5 fill-current" />
                    </span>
                  )}
                  {playStatus === 'completed' && (
                    <span className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm ring-2 ring-slate-900">
                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                    </span>
                  )}
                  {playStatus === 'mastered' && (
                    <span className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow-sm ring-2 ring-slate-900">
                      <Star className="h-2.5 w-2.5 fill-current" />
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openHallOfFameModal({
                      editingHallOfFame: existingHallOfFame ?? null,
                      preselectedGame: item.game,
                    })
                  }
                  title={
                    existingHallOfFame ? t('hallOfFame.editEntry') : t('hallOfFame.addEntry')
                  }
                  className={`rounded-xl border p-1.5 transition ${
                    existingHallOfFame
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                      : 'border-slate-700 text-slate-400 hover:bg-slate-800 hover:text-amber-300'
                  }`}
                >
                  <Crown className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openCollectionModal({
                      mode: 'game-override',
                      preselectedGame: item.game,
                    })
                  }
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

      {/* Discreet Digital Stash Match Banner (only when actively searching) */}
      {stashMatches.length > 0 && (
        <div className="rounded-2xl border border-slate-700/70 bg-slate-900/60 p-3 text-xs">
          <div className="mb-2 flex items-center gap-1.5 font-semibold text-slate-300">
            <Archive className="h-3.5 w-3.5 text-indigo-400" />
            <span>{t('stash.quickCheckMatches', { count: stashMatches.length })}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {stashMatches.map((sm) => {
              const stName = sm.storeId ? lookupMaps.stMap.get(sm.storeId)?.name : null;
              return (
                <div
                  key={sm.id}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-950/70 px-2.5 py-1.5"
                >
                  <span className="font-medium text-slate-200">{sm.title}</span>
                  {stName && (
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                      {stName}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={promotingStashId === sm.id}
                    onClick={() => void handlePromoteFromStore(sm)}
                    className="inline-flex items-center gap-0.5 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-50"
                  >
                    <ArrowUpRight className="h-3 w-3" />
                    {t('stash.promoteShort')}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div ref={sentinelRef} className="flex items-center justify-center py-4">
        {visibleCount < storeFilteredGames.length ? (
          <span className="text-xs text-slate-500">
            {t('pagination.showing', {
              from: 1,
              to: storeResults.length,
              total: storeFilteredGames.length,
            })}
          </span>
        ) : (
          visibleCount > BATCH_SIZE && (
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <ArrowUp className="h-3.5 w-3.5" />
              Top
            </button>
          )
        )}
      </div>

      {showScrollTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Scroll to top"
          className="fixed bottom-20 right-4 md:bottom-6 md:right-6 z-20 flex h-11 w-11 items-center justify-center rounded-full border border-indigo-500/40 bg-indigo-600/90 text-white shadow-lg shadow-indigo-950/60 backdrop-blur-md transition hover:bg-indigo-500"
        >
          <ArrowUp className="h-5 w-5" />
        </button>
      )}
    </div>
  );
};
