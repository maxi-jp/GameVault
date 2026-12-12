import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Crown,
  Plus,
  Edit3,
  ArrowUp,
  ArrowDown,
  ArrowUpToLine,
  Star,
  Sparkles,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext.js';
import { offlineDb, queueOrExecuteMutation } from '../db/offline-db.js';
import { GameCoverThumbnail } from '../components/GameCoverThumbnail.js';

export const HallOfFameTab: React.FC = () => {
  const { t } = useTranslation();
  const {
    locale,
    lookups,
    setLookups,
    lookupMaps,
    gameEntries,
    includeFamily,
    isOnline,
    hidePrices,
    formatPrice,
    formatDate,
    appOptions,
    renderPlatformBadge,
    renderConditionBadge,
    renderMarketBadge,
    openHallOfFameModal,
    setLightboxCover,
  } = useAppData();

  const items = useMemo(() => {
    const raw = lookups?.hallOfFame ?? [];
    const sorted = [...raw].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);

    const playlogByGame = new Map<number, { score: number | null; status: string }>();
    for (const p of lookups?.playlogs ?? []) {
      const prev = playlogByGame.get(p.gameId);
      if (!prev || (p.score ?? -1) > (prev.score ?? -1)) {
        playlogByGame.set(p.gameId, { score: p.score, status: p.status });
      }
    }

    const ownedPlatformsByGame = new Map<number, Set<number>>();
    for (const e of gameEntries) {
      if (!includeFamily && e.isFamilyShared) continue;
      if (!e.platformId) continue;
      const set = ownedPlatformsByGame.get(e.gameId) ?? new Set<number>();
      set.add(e.platformId);
      ownedPlatformsByGame.set(e.gameId, set);
    }

    const entryMap = new Map(gameEntries.map((e) => [e.id, e]));

    return sorted.map((entry, idx) => {
      const gameEntry = entryMap.get(entry.gameEntryId) ?? null;
      const gameId = gameEntry?.gameId ?? 0;
      const game = gameId ? lookupMaps.gameMap.get(gameId) ?? null : null;
      const displayTitle = game
        ? game.localizedTitles?.[locale] ?? game.title
        : `#${entry.gameEntryId}`;
      const preferredPlat = gameEntry?.platformId
        ? lookupMaps.platMap.get(gameEntry.platformId) ?? null
        : game?.originalPlatformId
          ? lookupMaps.platMap.get(game.originalPlatformId) ?? null
          : null;
      const dev = game?.developerId ? lookupMaps.devMap.get(game.developerId) ?? null : null;
      const store = gameEntry?.storeId ? lookupMaps.stMap.get(gameEntry.storeId) ?? null : null;
      const condition = gameEntry?.conditionId
        ? lookupMaps.condMap.get(gameEntry.conditionId) ?? null
        : null;
      const market = gameEntry?.marketId ? lookupMaps.mktMap.get(gameEntry.marketId) ?? null : null;
      const playlog = gameId ? playlogByGame.get(gameId) : undefined;
      const ownedPlatIds = gameId ? Array.from(ownedPlatformsByGame.get(gameId) ?? []) : [];
      const releaseYear =
        game?.releaseDateEu?.slice(0, 4) ??
        game?.releaseDateUs?.slice(0, 4) ??
        game?.releaseDateJp?.slice(0, 4) ??
        null;

      return {
        ...entry,
        rank: idx + 1,
        gameEntry,
        gameId,
        game,
        coverUrl: gameEntry?.imageUrl ?? game?.coverUrl ?? null,
        displayTitle,
        preferredPlat,
        devName: dev?.name ?? null,
        store,
        condition,
        market,
        releaseYear,
        score: playlog?.score ?? null,
        ownedPlatforms: ownedPlatIds
          .map((pid) => lookupMaps.platMap.get(pid))
          .filter(Boolean),
      };
    });
  }, [lookups, lookupMaps, gameEntries, includeFamily, locale]);

  const persistOrder = async (orderedIds: number[]) => {
    if (!lookups) return;
    const orderMap = new Map(orderedIds.map((id, idx) => [id, idx]));
    const updatedList = (lookups.hallOfFame ?? [])
      .map((h) => (orderMap.has(h.id) ? { ...h, sortOrder: orderMap.get(h.id)! } : h))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    const updatedBundle = { ...lookups, hallOfFame: updatedList };
    setLookups(updatedBundle);
    await offlineDb.lookupBundles.put(updatedBundle);

    if (!navigator.onLine) {
      await queueOrExecuteMutation('REORDER_HALL_OF_FAME', { orderedIds });
      return;
    }
    try {
      const res = await fetch('/api/v1/hall-of-fame/reorder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderedIds }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) throw new Error('Reorder failed');
    } catch {
      await queueOrExecuteMutation('REORDER_HALL_OF_FAME', { orderedIds });
    }
  };

  const moveItem = async (index: number, targetIndex: number) => {
    if (targetIndex < 0 || targetIndex >= items.length || index === targetIndex) return;
    const reordered = [...items];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);
    await persistOrder(reordered.map((x) => x.id));
  };

  const podium = items.slice(0, 3);
  const rest = items.slice(3);

  const podiumTheme = (rank: number) => {
    if (rank === 1) {
      return {
        border: 'border-amber-400/50 bg-gradient-to-br from-amber-500/15 via-slate-900 to-slate-950 shadow-lg shadow-amber-500/10',
        badge: 'bg-amber-400 text-slate-950',
        label: '#1',
      };
    }
    if (rank === 2) {
      return {
        border: 'border-slate-400/40 bg-gradient-to-br from-slate-400/10 via-slate-900 to-slate-950',
        badge: 'bg-slate-300 text-slate-950',
        label: '#2',
      };
    }
    return {
      border: 'border-orange-500/40 bg-gradient-to-br from-orange-500/10 via-slate-900 to-slate-950',
      badge: 'bg-orange-400 text-slate-950',
      label: '#3',
    };
  };

  const renderCardBackground = (coverUrl: string | null, gameId: number) => {
    const trimmed = coverUrl?.trim() ?? '';
    if (!trimmed) return null;
    const bgUrl =
      trimmed.startsWith('/api/') || trimmed.startsWith('data:') || !isOnline || gameId <= 0
        ? trimmed
        : `/api/v1/covers/game/${gameId}?u=${encodeURIComponent(trimmed)}`;
    return (
      <>
        <div
          aria-hidden="true"
          style={{
            backgroundImage: `url("${bgUrl}")`,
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
    );
  };

  const renderCopyMetadata = (item: (typeof items)[number]) => {
    const ge = item.gameEntry;
    if (!ge) return null;
    const hasPrice = !hidePrices && ge.price !== null && ge.price !== undefined;
    const hasDetails =
      hasPrice ||
      Boolean(ge.purchaseDate) ||
      Boolean(item.store) ||
      Boolean(item.condition) ||
      Boolean(item.market);
    const notes = ge.notes?.trim() ?? '';

    return (
      <div className="relative z-10 mt-2.5 space-y-1.5 text-[11px] text-slate-300">
        {hasDetails && (
          <div className="flex flex-wrap items-center gap-1.5">
            {hasPrice && (
              <span className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono font-semibold text-emerald-300">
                {formatPrice(ge.price)}
              </span>
            )}
            {item.condition &&
              renderConditionBadge(
                item.condition.id,
                locale === 'en' ? item.condition.nameEn : item.condition.nameEs
              )}
            {item.market &&
              renderMarketBadge(
                item.market.code,
                locale === 'en' ? item.market.nameEn : item.market.nameEs
              )}
            {ge.purchaseDate && (
              <span className="rounded bg-slate-950/70 px-1.5 py-0.5 text-slate-300 ring-1 ring-slate-800">
                {formatDate(ge.purchaseDate)}
              </span>
            )}
            {item.store && (
              <span className="rounded bg-slate-950/70 px-1.5 py-0.5 text-slate-300 ring-1 ring-slate-800">
                {item.store.name}
              </span>
            )}
          </div>
        )}
        {notes && (
          <p className="rounded-lg border border-slate-800/80 bg-slate-950/55 px-2.5 py-1.5 text-[11px] text-slate-300">
            {notes}
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-500/25 bg-gradient-to-r from-amber-500/10 via-slate-900/80 to-slate-900/70 p-5">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-white">
            <Crown className="h-5 w-5 text-amber-400" />
            {t('hallOfFame.title')}
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">{t('hallOfFame.subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={() => openHallOfFameModal({})}
          className="flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 shadow-lg shadow-amber-500/20 hover:bg-amber-400"
        >
          <Plus className="h-4 w-4" />
          {t('hallOfFame.addEntry')}
        </button>
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-10 text-center text-sm text-slate-400">
          {t('hallOfFame.emptyState')}
        </div>
      ) : (
        <>
          {/* Top 3 Podium */}
          <div className="space-y-3">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              {t('hallOfFame.podiumTitle')}
            </h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {podium.map((item, idx) => {
                const theme = podiumTheme(item.rank);
                return (
                  <div
                    key={item.id}
                    className={`relative flex flex-col justify-between overflow-hidden rounded-2xl border p-4 transition ${theme.border}`}
                  >
                    {renderCardBackground(item.coverUrl, item.gameId)}
                    <div className="relative z-10 flex items-start gap-3.5">
                      <div className="relative shrink-0">
                        <GameCoverThumbnail
                          gameId={item.gameId}
                          title={item.displayTitle}
                          coverUrl={item.coverUrl}
                          platformAbbreviation={item.preferredPlat?.abbreviation}
                          size="lg"
                          onClickZoom={(url, title) => setLightboxCover({ url, title })}
                        />
                        <span
                          className={`absolute -top-2 -left-2 flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-extrabold shadow ${theme.badge}`}
                        >
                          {theme.label}
                        </span>
                      </div>

                      <div className="min-w-0 flex-1">
                        <h4 className="text-base font-bold leading-snug text-white">
                          {item.displayTitle}
                          {appOptions.showDbIds && (
                            <span className="ml-1.5 font-mono text-[10px] font-normal text-slate-500">
                              #{item.gameEntryId}
                            </span>
                          )}
                        </h4>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                          {item.preferredPlat &&
                            renderPlatformBadge(
                              item.preferredPlat.abbreviation,
                              item.preferredPlat.name
                            )}
                          {item.gameEntry?.isSpecialEdition && (
                            <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                              CE
                            </span>
                          )}
                          {item.releaseYear && <span>{item.releaseYear}</span>}
                          {item.devName && <span>• {item.devName}</span>}
                        </div>

                        {item.score !== null && (
                          <div className="mt-2 inline-flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
                            <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                            {Number(item.score).toFixed(1)}
                          </div>
                        )}
                      </div>
                    </div>

                    {renderCopyMetadata(item)}

                    {item.reason && (
                      <p className="relative z-10 mt-3 rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-xs italic text-slate-300">
                        “{item.reason}”
                      </p>
                    )}

                    <div className="relative z-10 mt-3 flex items-center justify-between gap-2 border-t border-slate-800/70 pt-2.5">
                      <div className="flex flex-wrap items-center gap-1">
                        {item.ownedPlatforms.slice(0, 4).map((pl) =>
                          pl ? (
                            <span key={pl.id}>
                              {renderPlatformBadge(pl.abbreviation, pl.name)}
                            </span>
                          ) : null
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveItem(idx, 0)}
                          title={t('hallOfFame.moveToTop')}
                          className="rounded-lg border border-slate-700/80 p-1 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-30"
                        >
                          <ArrowUpToLine className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveItem(idx, idx - 1)}
                          title={t('hallOfFame.moveUp')}
                          className="rounded-lg border border-slate-700/80 p-1 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === items.length - 1}
                          onClick={() => moveItem(idx, idx + 1)}
                          title={t('hallOfFame.moveDown')}
                          className="rounded-lg border border-slate-700/80 p-1 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openHallOfFameModal({
                              editingHallOfFame: item,
                              preselectedGameEntry: item.gameEntry,
                            })
                          }
                          className="rounded-lg border border-slate-700/80 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Honor Roll Gallery (#4+) */}
          {rest.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                {t('hallOfFame.galleryTitle')} ({rest.length})
              </h3>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {rest.map((item, offsetIdx) => {
                  const idx = offsetIdx + 3;
                  return (
                    <div
                      key={item.id}
                      className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70 p-4 transition hover:border-amber-500/30"
                    >
                      {renderCardBackground(item.coverUrl, item.gameId)}
                      <div className="relative z-10 flex items-start gap-3">
                        <div className="relative shrink-0">
                          <GameCoverThumbnail
                            gameId={item.gameId}
                            title={item.displayTitle}
                            coverUrl={item.coverUrl}
                            platformAbbreviation={item.preferredPlat?.abbreviation}
                            size="md"
                            onClickZoom={(url, title) => setLightboxCover({ url, title })}
                          />
                          <span className="absolute -top-1.5 -left-1.5 rounded-full bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-200 ring-1 ring-slate-700">
                            #{item.rank}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <h4 className="font-bold leading-snug text-white">
                            {item.displayTitle}
                            {appOptions.showDbIds && (
                              <span className="ml-1.5 font-mono text-[10px] font-normal text-slate-500">
                                #{item.gameEntryId}
                              </span>
                            )}
                          </h4>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                            {item.preferredPlat &&
                              renderPlatformBadge(
                                item.preferredPlat.abbreviation,
                                item.preferredPlat.name
                              )}
                            {item.gameEntry?.isSpecialEdition && (
                              <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                                CE
                              </span>
                            )}
                            {item.releaseYear && <span>{item.releaseYear}</span>}
                          </div>
                          {item.score !== null && (
                            <div className="mt-1.5 inline-flex items-center gap-1 rounded border border-amber-400/30 bg-amber-400/10 px-1.5 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                              {Number(item.score).toFixed(1)}
                            </div>
                          )}
                        </div>
                      </div>

                      {renderCopyMetadata(item)}

                      {item.reason && (
                        <p className="relative z-10 mt-2.5 text-xs italic text-slate-300">“{item.reason}”</p>
                      )}

                      <div className="relative z-10 mt-3 flex items-center justify-end gap-1 border-t border-slate-800/70 pt-2">
                        <button
                          type="button"
                          onClick={() => moveItem(idx, 0)}
                          title={t('hallOfFame.moveToTop')}
                          className="rounded-lg border border-slate-800 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                        >
                          <ArrowUpToLine className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveItem(idx, idx - 1)}
                          title={t('hallOfFame.moveUp')}
                          className="rounded-lg border border-slate-800 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === items.length - 1}
                          onClick={() => moveItem(idx, idx + 1)}
                          title={t('hallOfFame.moveDown')}
                          className="rounded-lg border border-slate-800 p-1 text-slate-400 hover:bg-slate-800 hover:text-white disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openHallOfFameModal({
                              editingHallOfFame: item,
                              preselectedGameEntry: item.gameEntry,
                            })
                          }
                          className="rounded-lg border border-slate-800 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
