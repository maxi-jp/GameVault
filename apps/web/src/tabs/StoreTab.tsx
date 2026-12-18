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
} from 'lucide-react';
import type {
  CachedGameEntry,
  CachedGamePlaylog,
  CachedHallOfFameItem,
  CachedWantedGame,
} from '../db/offline-db.js';
import {
  useAppData,
  matchesOwnershipFilter,
  type OwnershipFilter,
} from '../context/AppDataContext.js';
import { SearchInput } from '../components/SearchInput.js';
import { GameCoverThumbnail } from '../components/GameCoverThumbnail.js';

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
  } = useAppData();

  const [storeQuery, setStoreQuery] = useState(externalQuery ?? '');
  const [storePlatformId, setStorePlatformId] = useState<number | ''>('');
  const [storeSortBy, setStoreSortBy] = useState<'title' | 'launchDate' | 'lastBought'>('lastBought');
  const BATCH_SIZE = 24;
  const [storeSortDir, setStoreSortDir] = useState<'asc' | 'desc'>('desc');
  const [visibleCount, setVisibleCount] = useState(BATCH_SIZE);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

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
    return candidateGames;
  }, [
    sortedCatalogGames,
    entriesAndDates,
    searchKeyByGameId,
    storeQuery,
    storePlatformId,
    ownershipFilter,
  ]);

  const storeResults = useMemo(() => {
    const { platMap, condMap, mktMap, stMap, seriesMap } = lookupMaps;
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

      return {
        game,
        displayTitle: game.localizedTitles?.[locale] ?? game.title,
        originalPlatform: game.originalPlatformId ? platMap.get(game.originalPlatformId) : null,
        seriesName: game.seriesId ? seriesMap.get(game.seriesId)?.name : null,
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
            {sortedPlatforms.map((p) => (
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
          <select
            value={ownershipFilter}
            onChange={(e) => setOwnershipFilter(e.target.value as OwnershipFilter)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-200 focus:border-indigo-500 focus:outline-none"
          >
            <option value="physical">{t('toggles.ownershipFilter.physical')}</option>
            <option value="owned">{t('toggles.ownershipFilter.owned')}</option>
            <option value="all">{t('toggles.ownershipFilter.all')}</option>
            <option value="digital_and_sub">{t('toggles.ownershipFilter.digital_and_sub')}</option>
            <option value="digital">{t('toggles.ownershipFilter.digital')}</option>
          </select>
        </div>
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
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                copy.ownershipType === 'subscription'
                                  ? 'bg-sky-500/20 text-sky-300'
                                  : 'bg-cyan-500/20 text-cyan-300'
                              }`}
                            >
                              {t(`fields.ownershipTypes.${copy.ownershipType}`)}
                              {copy.store?.name ? ` | ${copy.store.name}` : ''}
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
