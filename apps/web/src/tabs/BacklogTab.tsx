import React, { useState, useMemo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  Edit3,
  Trophy,
  Crown,
  Star,
  Clock,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  GripVertical,
  ArrowUpToLine,
  Dices,
} from 'lucide-react';
import { PLAYLOG_STATUSES, type PlaylogStatus } from '@videogames-db/shared';
import { offlineDb, queueOrExecuteMutation, type CachedHallOfFameItem } from '../db/offline-db.js';
import { useAppData } from '../context/AppDataContext.js';
import { SearchInput } from '../components/SearchInput.js';
import { GameCoverThumbnail } from '../components/GameCoverThumbnail.js';
import { PaginationBar } from '../components/PaginationBar.js';

type PlaylogSortField =
  | 'manual'
  | 'title'
  | 'status'
  | 'platform'
  | 'addedDate'
  | 'startedDate'
  | 'finishedDate'
  | 'hoursPlayed'
  | 'score';

interface BacklogTabProps {
  initialStatus?: string | null;
  onStatusChange?: (status: string) => void;
}

const STATUS_ORDER: Record<PlaylogStatus, number> = {
  playing: 1,
  to_play: 2,
  on_hold: 3,
  completed: 4,
  mastered: 5,
  dropped: 6,
};

const STATUS_BADGE_STYLES: Record<PlaylogStatus, string> = {
  to_play: 'border-slate-600/60 bg-slate-800/80 text-slate-300',
  playing: 'border-indigo-500/50 bg-indigo-500/20 text-indigo-300',
  completed: 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300',
  mastered:
    'border-amber-400/60 bg-gradient-to-r from-amber-950/90 via-yellow-900/60 to-amber-950/90 text-amber-300',
  on_hold: 'border-orange-500/50 bg-orange-500/20 text-orange-300',
  dropped: 'border-rose-500/50 bg-rose-500/20 text-rose-300',
};

export const BacklogTab: React.FC<BacklogTabProps> = ({ initialStatus, onStatusChange }) => {
  const { t } = useTranslation();
  const {
    locale,
    collator,
    lookups,
    setLookups,
    lookupMaps,
    gameEntries,
    pageSize,
    formatDate,
    appOptions,
    renderPlatformBadge,
    openPlaylogModal,
    openHallOfFameModal,
    setLightboxCover,
  } = useAppData();

  const validStatus = (s?: string | null): PlaylogStatus | 'all' => {
    if (s && PLAYLOG_STATUSES.includes(s as PlaylogStatus)) return s as PlaylogStatus;
    return 'all';
  };

  const [playlogStatusFilter, setPlaylogStatusFilter] = useState<PlaylogStatus | 'all'>(() =>
    validStatus(initialStatus)
  );
  const [playlogQuery, setPlaylogQuery] = useState('');
  const [playlogPlatformId, setPlaylogPlatformId] = useState<number | ''>('');
  const [playlogSortBy, setPlaylogSortBy] = useState<PlaylogSortField>(() =>
    validStatus(initialStatus) === 'all' ? 'startedDate' : 'manual'
  );
  const [playlogSortDir, setPlaylogSortDir] = useState<'asc' | 'desc'>(() =>
    validStatus(initialStatus) === 'all' ? 'desc' : 'asc'
  );
  const [playlogPage, setPlaylogPage] = useState(1);
  const [draggingPlaylogId, setDraggingPlaylogId] = useState<number | null>(null);

  useEffect(() => {
    if (initialStatus) {
      const next = validStatus(initialStatus);
      setPlaylogStatusFilter(next);
      setPlaylogSortBy(next === 'all' ? 'startedDate' : 'manual');
      setPlaylogSortDir(next === 'all' ? 'desc' : 'asc');
    }
  }, [initialStatus]);

  const { countsByStatus, avgScore, totalHoursSum } = useMemo(() => {
    const allPlaylogs = lookups?.playlogs ?? [];
    const counts: Record<string, number> = { all: allPlaylogs.length };
    for (const st of PLAYLOG_STATUSES) counts[st] = 0;
    let scoredCount = 0;
    let scoreSum = 0;
    let hoursSum = 0;

    for (const p of allPlaylogs) {
      counts[p.status] = (counts[p.status] ?? 0) + 1;
      if (p.score !== null && p.score !== undefined) {
        scoredCount += 1;
        scoreSum += Number(p.score);
      }
      if (p.hoursPlayed !== null && p.hoursPlayed !== undefined) {
        hoursSum += Number(p.hoursPlayed);
      }
    }
    return {
      countsByStatus: counts,
      avgScore: scoredCount > 0 ? (scoreSum / scoredCount).toFixed(1) : '—',
      totalHoursSum: hoursSum,
    };
  }, [lookups?.playlogs]);

  const sortedPlatforms = useMemo(() => {
    return [...(lookups?.platforms ?? [])].sort((a, b) =>
      collator.compare(a.abbreviation, b.abbreviation)
    );
  }, [lookups?.platforms, collator]);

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

  // Memoized enrichment, filtering, and sorting — drag events will not re-sort 801 playlogs!
  const enrichedPlaylogs = useMemo(() => {
    const allPlaylogs = lookups?.playlogs ?? [];
    const { gameMap, platMap } = lookupMaps;
    const q = playlogQuery.trim().toLowerCase();
    const mult = playlogSortDir === 'desc' ? -1 : 1;

    return allPlaylogs
      .map((p) => {
        const game = gameMap.get(p.gameId);
        const platform = p.platformId
          ? platMap.get(p.platformId)
          : game?.originalPlatformId
          ? platMap.get(game.originalPlatformId)
          : null;
        const displayTitle = game ? game.localizedTitles?.[locale] ?? game.title : `#${p.gameId}`;
        return { ...p, game, platform, displayTitle };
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
          const diff = (STATUS_ORDER[a.status] - STATUS_ORDER[b.status]) * mult;
          return diff !== 0 ? diff : collator.compare(a.displayTitle, b.displayTitle);
        }
        if (playlogSortBy === 'platform') {
          const pa = a.platform?.abbreviation ?? '';
          const pb = b.platform?.abbreviation ?? '';
          if (!pa && !pb) return 0;
          if (!pa) return 1;
          if (!pb) return -1;
          const cmp = collator.compare(pa, pb) * mult;
          return cmp !== 0 ? cmp : collator.compare(a.displayTitle, b.displayTitle);
        }
        if (playlogSortBy === 'addedDate') {
          const da = a.addedDate ?? '';
          const db = b.addedDate ?? '';
          if (!da && !db) return collator.compare(a.displayTitle, b.displayTitle);
          if (!da) return 1;
          if (!db) return -1;
          const cmp = da.localeCompare(db) * mult;
          return cmp !== 0 ? cmp : collator.compare(a.displayTitle, b.displayTitle);
        }
        if (playlogSortBy === 'startedDate') {
          const da = a.startedDate ?? '';
          const db = b.startedDate ?? '';
          if (!da && !db) return collator.compare(a.displayTitle, b.displayTitle);
          if (!da) return 1;
          if (!db) return -1;
          const cmp = da.localeCompare(db) * mult;
          return cmp !== 0 ? cmp : collator.compare(a.displayTitle, b.displayTitle);
        }
        if (playlogSortBy === 'finishedDate') {
          const da = a.finishedDate ?? '';
          const db = b.finishedDate ?? '';
          if (!da && !db) return collator.compare(a.displayTitle, b.displayTitle);
          if (!da) return 1;
          if (!db) return -1;
          const cmp = da.localeCompare(db) * mult;
          return cmp !== 0 ? cmp : collator.compare(a.displayTitle, b.displayTitle);
        }
        if (playlogSortBy === 'hoursPlayed') {
          const ha = a.hoursPlayed ?? null;
          const hb = b.hoursPlayed ?? null;
          if (ha === null && hb === null) return 0;
          if (ha === null) return 1;
          if (hb === null) return -1;
          const diff = (Number(ha) - Number(hb)) * mult;
          return diff !== 0 ? diff : collator.compare(a.displayTitle, b.displayTitle);
        }
        if (playlogSortBy === 'score') {
          const sa = a.score ?? null;
          const sb = b.score ?? null;
          if (sa === null && sb === null) return 0;
          if (sa === null) return 1;
          if (sb === null) return -1;
          const diff = (Number(sa) - Number(sb)) * mult;
          return diff !== 0 ? diff : collator.compare(a.displayTitle, b.displayTitle);
        }
        return collator.compare(a.displayTitle, b.displayTitle) * mult;
      });
  }, [
    lookups?.playlogs,
    lookupMaps,
    locale,
    collator,
    playlogQuery,
    playlogStatusFilter,
    playlogPlatformId,
    playlogSortBy,
    playlogSortDir,
  ]);

  const paginatedPlaylogs = useMemo(() => {
    const start = (playlogPage - 1) * pageSize;
    return enrichedPlaylogs.slice(start, start + pageSize);
  }, [enrichedPlaylogs, playlogPage, pageSize]);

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
    if (!navigator.onLine) {
      await queueOrExecuteMutation('REORDER_PLAYLOGS', { orderedIds });
    } else {
      try {
        const res = await fetch('/api/v1/playlogs/reorder', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderedIds }),
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) throw new Error('Reorder failed');
      } catch {
        await queueOrExecuteMutation('REORDER_PLAYLOGS', { orderedIds });
      }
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

  const togglePlaylogSort = (field: Exclude<PlaylogSortField, 'manual'>) => {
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
      return <ArrowUpDown className="h-3.5 w-3.5 text-slate-600 group-hover:text-slate-400" />;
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
              disabled={(countsByStatus.to_play ?? 0) === 0}
              onClick={() => {
                const candidates = enrichedPlaylogs.filter(
                  (p) =>
                    p.status === 'to_play' &&
                    (!playlogPlatformId || p.platformId === Number(playlogPlatformId))
                );
                const pool =
                  candidates.length > 0
                    ? candidates
                    : enrichedPlaylogs.filter((p) => p.status === 'to_play');
                if (pool.length === 0) return;
                const picked = pool[Math.floor(Math.random() * pool.length)];
                openPlaylogModal({
                  editingPlaylog: picked,
                  preselectedGame: picked.game ?? null,
                });
              }}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-40"
            >
              <Dices className="h-4 w-4 text-indigo-400" />
              {t('backlog.pickRandom')}
            </button>
            <button
              type="button"
              onClick={() => openPlaylogModal({})}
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
              onStatusChange?.('all');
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
                onStatusChange?.(st);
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
            {sortedPlatforms.map((p) => (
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

      <PaginationBar
        currentPage={playlogPage}
        totalItemsCount={enrichedPlaylogs.length}
        onPageChange={setPlaylogPage}
      />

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
                  onClick={() => togglePlaylogSort('addedDate')}
                  className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                >
                  <span>{t('backlog.addedOn')}</span>
                  {renderPlaylogSortIcon('addedDate')}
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
                          {appOptions.showDbIds && (
                            <span className="font-mono text-[10px] font-normal text-slate-500">
                              #{item.id}
                            </span>
                          )}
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
                    {renderPlatformBadge(item.platform?.abbreviation, item.platform?.name)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-[11px] font-bold ${
                        STATUS_BADGE_STYLES[item.status]
                      }`}
                    >
                      {item.status === 'mastered' && '★ '}
                      {t(`backlog.statuses.${item.status}`)}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-300">
                    {formatDate(item.addedDate)}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-300">
                    {formatDate(item.startedDate)}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-300">
                    {formatDate(item.finishedDate)}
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
                          const existingHallOfFame = hallOfFameByGameId.get(item.gameId);
                          openHallOfFameModal({
                            editingHallOfFame: existingHallOfFame ?? null,
                            preselectedGame: item.game ?? null,
                          });
                        }}
                        title={
                          hallOfFameByGameId.has(item.gameId)
                            ? t('hallOfFame.editEntry')
                            : t('hallOfFame.addEntry')
                        }
                        className={`rounded-lg border p-1 transition ${
                          hallOfFameByGameId.has(item.gameId)
                            ? 'border-amber-500/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                            : 'border-slate-700 text-slate-400 hover:bg-slate-800 hover:text-amber-300'
                        }`}
                      >
                        <Crown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openPlaylogModal({
                            editingPlaylog: item,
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
              ))
            )}
          </tbody>
        </table>
      </div>

      <PaginationBar
        currentPage={playlogPage}
        totalItemsCount={enrichedPlaylogs.length}
        onPageChange={setPlaylogPage}
      />
    </div>
  );
};
