import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Archive,
  Check,
  CheckSquare,
  ChevronDown,
  Clock,
  Link2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Square,
  Trophy,
  X,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext.js';
import { StoreLogo } from './StoreLogo.js';
import {
  matchSteamLibrary,
  normalizeSteamTitle,
  parseSteamPurchaseHistory,
  type SteamLibraryGame,
  type SteamMatchBucket,
  type SteamMatchedRow,
} from '../utils/steamImport.js';

interface SteamImportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const BUCKET_STYLES: Record<SteamMatchBucket, string> = {
  complete: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  update: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  add_copy: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  new: 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300',
};

interface AchievementInfo {
  earliestDate: string | null;
  latestDate: string | null;
  unlockedCount: number;
  totalCount: number;
  error?: string;
  loading?: boolean;
  checked?: boolean;
}

const isValidSteamDate = (d: string | null | undefined): d is string =>
  Boolean(d && d >= '2000-01-01');

export const SteamImportModal: React.FC<SteamImportModalProps> = ({ isOpen, onClose }) => {
  const { t } = useTranslation();
  const {
    locale,
    collator,
    catalogGames,
    gameEntries,
    lookups,
    formatPrice,
    loadFromIndexedDb,
    handleSync,
  } = useAppData();

  const [apiKey, setApiKey] = useState(() => {
    try {
      return localStorage.getItem('vgdb_steam_api_key') ?? '';
    } catch {
      return '';
    }
  });
  const [steamId, setSteamId] = useState(() => {
    try {
      return localStorage.getItem('vgdb_steam_id') ?? '';
    } catch {
      return '';
    }
  });
  const [purchaseText, setPurchaseText] = useState('');
  const [showPurchaseBox, setShowPurchaseBox] = useState(false);

  const defaultPcPlatformId = useMemo(() => {
    const match = (lookups?.platforms ?? []).find(
      (p) => p.abbreviation.trim().toUpperCase() === 'PC' || p.name.trim().toUpperCase() === 'PC'
    );
    return match?.id ?? null;
  }, [lookups?.platforms]);

  const defaultSteamStoreId = useMemo(() => {
    const match = (lookups?.stores ?? []).find((s) => s.name.trim().toLowerCase().includes('steam'));
    return match?.id ?? null;
  }, [lookups?.stores]);

  const [pcPlatformId, setPcPlatformId] = useState<number | null>(defaultPcPlatformId);
  const [steamStoreId, setSteamStoreId] = useState<number | null>(defaultSteamStoreId);

  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [resolvedSteamId, setResolvedSteamId] = useState<string | null>(null);
  const [steamGames, setSteamGames] = useState<SteamLibraryGame[] | null>(null);

  const [bucketFilter, setBucketFilter] = useState<'all' | SteamMatchBucket>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyPlayed, setOnlyPlayed] = useState(false);
  const [sortBy, setSortBy] = useState<'playtime' | 'title'>('playtime');
  const [syncPlaytime, setSyncPlaytime] = useState(true);
  const [estimateStartedFromAchievements, setEstimateStartedFromAchievements] = useState(false);
  const [selectedAppIds, setSelectedAppIds] = useState<Set<number>>(() => new Set());
  const [stashSelectedAppIds, setStashSelectedAppIds] = useState<Set<number>>(() => new Set());
  const [backlogAppIds, setBacklogAppIds] = useState<Set<number>>(() => new Set());
  const [finishedAppIds, setFinishedAppIds] = useState<Set<number>>(() => new Set());
  const [achievementsByAppId, setAchievementsByAppId] = useState<Record<number, AchievementInfo>>({});
  const [manualMatchOverrides, setManualMatchOverrides] = useState<Record<number, number | 'new'>>({});
  const [editingLinkAppId, setEditingLinkAppId] = useState<number | null>(null);
  const [linkSearchQuery, setLinkSearchQuery] = useState('');

  const [importing, setImporting] = useState(false);
  const [stashing, setStashing] = useState(false);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null);
  const [importSummary, setImportSummary] = useState<string | null>(null);

  const stashAppIds = useMemo(
    () =>
      new Set(
        (lookups?.stashGames ?? [])
          .map((s) => s.externalAppId)
          .filter((id): id is number => typeof id === 'number' && id > 0)
      ),
    [lookups?.stashGames]
  );

  const stashNormTitles = useMemo(
    () => new Set((lookups?.stashGames ?? []).map((s) => normalizeSteamTitle(s.title))),
    [lookups?.stashGames]
  );

  const isRowInStash = (game: SteamLibraryGame) =>
    stashAppIds.has(game.appId) || stashNormTitles.has(normalizeSteamTitle(game.name));

  const purchaseHistory = useMemo(
    () => parseSteamPurchaseHistory(purchaseText),
    [purchaseText]
  );

  const sortedCatalogForPicker = useMemo(
    () =>
      [...catalogGames].sort((a, b) =>
        collator.compare(
          a.localizedTitles?.[locale] ?? a.title,
          b.localizedTitles?.[locale] ?? b.title
        )
      ),
    [catalogGames, locale, collator]
  );

  const linkPickerResults = useMemo(() => {
    if (editingLinkAppId === null) return [];
    const q = linkSearchQuery.trim().toLowerCase();
    const list = q
      ? sortedCatalogForPicker.filter((g) => {
          const disp = (g.localizedTitles?.[locale] ?? g.title).toLowerCase();
          return (
            disp.includes(q) ||
            g.title.toLowerCase().includes(q) ||
            (g.shortCode?.toLowerCase().includes(q) ?? false)
          );
        })
      : sortedCatalogForPicker;
    return list.slice(0, 20);
  }, [editingLinkAppId, linkSearchQuery, sortedCatalogForPicker, locale]);

  const platAbbrById = useMemo(
    () => new Map((lookups?.platforms ?? []).map((p) => [p.id, p.abbreviation])),
    [lookups?.platforms]
  );

  const setRowOverride = (appId: number, override: number | 'new' | undefined) => {
    setManualMatchOverrides((prev) => {
      const next = { ...prev };
      if (override === undefined) delete next[appId];
      else next[appId] = override;
      return next;
    });
    setEditingLinkAppId(null);
    setLinkSearchQuery('');
  };

  const matchedRows = useMemo<SteamMatchedRow[]>(() => {
    if (!steamGames) return [];
    return matchSteamLibrary({
      steamGames,
      catalogGames,
      gameEntries,
      playlogs: lookups?.playlogs ?? [],
      purchaseHistory,
      steamStoreId: steamStoreId ?? defaultSteamStoreId,
      pcPlatformId: pcPlatformId ?? defaultPcPlatformId,
      manualMatchOverrides,
    });
  }, [
    steamGames,
    catalogGames,
    gameEntries,
    lookups?.playlogs,
    purchaseHistory,
    steamStoreId,
    defaultSteamStoreId,
    pcPlatformId,
    defaultPcPlatformId,
    manualMatchOverrides,
  ]);

  const counts = useMemo(() => {
    const c = { all: matchedRows.length, complete: 0, update: 0, add_copy: 0, new: 0 };
    for (const r of matchedRows) c[r.bucket] += 1;
    return c;
  }, [matchedRows]);

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return matchedRows
      .filter((r) => (bucketFilter === 'all' ? true : r.bucket === bucketFilter))
      .filter((r) => (!onlyPlayed ? true : r.steamGame.playtimeHours > 0))
      .filter((r) => (!q ? true : r.steamGame.name.toLowerCase().includes(q)))
      .sort((a, b) =>
        sortBy === 'playtime'
          ? b.steamGame.playtimeHours - a.steamGame.playtimeHours ||
            collator.compare(a.steamGame.name, b.steamGame.name)
          : collator.compare(a.steamGame.name, b.steamGame.name)
      );
  }, [matchedRows, bucketFilter, onlyPlayed, searchQuery, sortBy, collator]);

  if (!isOpen) return null;

  const handleFetchLibrary = async () => {
    if (!apiKey.trim() || !steamId.trim()) {
      setFetchError(t('steamImport.credentialsRequired'));
      return;
    }
    setFetching(true);
    setFetchError(null);
    setImportSummary(null);
    try {
      try {
        localStorage.setItem('vgdb_steam_api_key', apiKey.trim());
        localStorage.setItem('vgdb_steam_id', steamId.trim());
      } catch {
        // ignore storage errors
      }
      const res = await fetch('/api/v1/metadata/steam/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: apiKey.trim(), steamId: steamId.trim() }),
        signal: AbortSignal.timeout(20000),
      });
      const data = (await res.json()) as {
        steamId?: string;
        games?: SteamLibraryGame[];
        error?: string;
        warning?: string;
      };
      if (!res.ok) {
        setFetchError(data.error ?? `HTTP ${res.status}`);
        return;
      }
      const fetched = data.games ?? [];
      setResolvedSteamId(data.steamId ?? null);
      setSteamGames(fetched);
      if (data.warning) setFetchError(data.warning);

      // Default selection: tick ONLY games that already exist in DB and need updates/Steam copy.
      // New games stay UNCHECKED by default so unwanted/filler games never pollute the DB.
      const initialRows = matchSteamLibrary({
        steamGames: fetched,
        catalogGames,
        gameEntries,
        playlogs: lookups?.playlogs ?? [],
        purchaseHistory,
        steamStoreId: steamStoreId ?? defaultSteamStoreId,
        pcPlatformId: pcPlatformId ?? defaultPcPlatformId,
      });
      setSelectedAppIds(
        new Set(
          initialRows
            .filter((r) => r.bucket === 'update' || r.bucket === 'add_copy')
            .map((r) => r.steamGame.appId)
        )
      );
      setStashSelectedAppIds(new Set());
      setBacklogAppIds(new Set());
      setFinishedAppIds(new Set());
      setAchievementsByAppId({});
      setManualMatchOverrides({});
      setEditingLinkAppId(null);
      setLinkSearchQuery('');
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : String(err));
    } finally {
      setFetching(false);
    }
  };

  const fetchAchievementsForApp = async (appId: number): Promise<AchievementInfo | null> => {
    const achSteamId = resolvedSteamId ?? (/^\d{17}$/.test(steamId.trim()) ? steamId.trim() : null);
    if (!apiKey.trim() || !achSteamId) return null;

    setAchievementsByAppId((prev) => ({
      ...prev,
      [appId]: {
        ...(prev[appId] ?? {
          earliestDate: null,
          latestDate: null,
          unlockedCount: 0,
          totalCount: 0,
        }),
        loading: true,
      },
    }));

    try {
      const achRes = await fetch('/api/v1/metadata/steam/achievements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: apiKey.trim(),
          steamId: achSteamId,
          appId,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!achRes.ok) {
        const empty: AchievementInfo = {
          earliestDate: null,
          latestDate: null,
          unlockedCount: 0,
          totalCount: 0,
          error: `HTTP ${achRes.status}`,
          loading: false,
          checked: true,
        };
        setAchievementsByAppId((prev) => ({ ...prev, [appId]: empty }));
        return empty;
      }
      const achData = (await achRes.json()) as {
        earliestDate?: string | null;
        latestDate?: string | null;
        unlockedCount?: number;
        totalCount?: number;
        error?: string;
      };
      const info: AchievementInfo = {
        earliestDate: achData.earliestDate ?? null,
        latestDate: achData.latestDate ?? null,
        unlockedCount: achData.unlockedCount ?? 0,
        totalCount: achData.totalCount ?? 0,
        error: achData.error,
        loading: false,
        checked: true,
      };
      setAchievementsByAppId((prev) => ({ ...prev, [appId]: info }));
      return info;
    } catch (err) {
      const empty: AchievementInfo = {
        earliestDate: null,
        latestDate: null,
        unlockedCount: 0,
        totalCount: 0,
        error: err instanceof Error ? err.message : 'Network error',
        loading: false,
        checked: true,
      };
      setAchievementsByAppId((prev) => ({ ...prev, [appId]: empty }));
      return empty;
    }
  };

  const toggleRow = (appId: number) => {
    setSelectedAppIds((prev) => {
      const next = new Set(prev);
      if (next.has(appId)) {
        next.delete(appId);
      } else {
        next.add(appId);
        // Selecting for main catalog unchecks Stash selection
        setStashSelectedAppIds((st) => {
          if (!st.has(appId)) return st;
          const n = new Set(st);
          n.delete(appId);
          return n;
        });
      }
      return next;
    });
  };

  const toggleStashRow = (appId: number) => {
    setStashSelectedAppIds((prev) => {
      const next = new Set(prev);
      if (next.has(appId)) {
        next.delete(appId);
      } else {
        next.add(appId);
        // Selecting for Stash unchecks main catalog import
        setSelectedAppIds((sel) => {
          if (!sel.has(appId)) return sel;
          const n = new Set(sel);
          n.delete(appId);
          return n;
        });
      }
      return next;
    });
  };

  const toggleBacklog = (appId: number) => {
    setBacklogAppIds((prev) => {
      const next = new Set(prev);
      if (next.has(appId)) {
        next.delete(appId);
        // Unchecking Backlog also clears Finished for this row
        setFinishedAppIds((fin) => {
          if (!fin.has(appId)) return fin;
          const n = new Set(fin);
          n.delete(appId);
          return n;
        });
      } else {
        next.add(appId);
        // Ensure row is selected for import when user enables Backlog for it
        setSelectedAppIds((sel) => {
          if (sel.has(appId)) return sel;
          const n = new Set(sel);
          n.add(appId);
          return n;
        });
      }
      return next;
    });
  };

  const toggleFinished = (appId: number) => {
    setFinishedAppIds((prev) => {
      const next = new Set(prev);
      if (next.has(appId)) {
        next.delete(appId);
      } else {
        next.add(appId);
        // Ensure row is selected for import when user explicitly marks it as finished
        setSelectedAppIds((sel) => {
          if (sel.has(appId)) return sel;
          const n = new Set(sel);
          n.add(appId);
          return n;
        });
      }
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelectedAppIds((prev) => {
      const next = new Set(prev);
      for (const r of visibleRows) {
        if (r.bucket !== 'complete') next.add(r.steamGame.appId);
      }
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedAppIds(new Set());
    setStashSelectedAppIds(new Set());
  };

  const handleMarkUncheckedNewForStash = () => {
    setStashSelectedAppIds((prev) => {
      const next = new Set(prev);
      for (const r of matchedRows) {
        if (
          r.bucket === 'new' &&
          !selectedAppIds.has(r.steamGame.appId) &&
          !isRowInStash(r.steamGame)
        ) {
          next.add(r.steamGame.appId);
        }
      }
      return next;
    });
  };

  const handleMoveSelectedToStash = async () => {
    const candidates = matchedRows.filter(
      (r) => stashSelectedAppIds.has(r.steamGame.appId) && !isRowInStash(r.steamGame)
    );
    if (candidates.length === 0) return;
    if (!window.confirm(t('steamImport.sendToStashConfirm', { count: candidates.length }))) {
      return;
    }
    setStashing(true);
    setImportSummary(null);
    const targetPcId = pcPlatformId ?? defaultPcPlatformId;
    const targetSteamStoreId = steamStoreId ?? defaultSteamStoreId;
    const today = new Date().toISOString().slice(0, 10);
    try {
      const res = await fetch('/api/v1/stash-games/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: candidates.map((r) => ({
            title: r.steamGame.name,
            storeId: targetSteamStoreId,
            platformId: targetPcId,
            externalAppId: r.steamGame.appId,
            addedDate: r.proposedDate ?? today,
            notes: r.proposedNotes ?? null,
          })),
        }),
      });
      if (!res.ok) throw new Error('Bulk stash failed');
      const data = (await res.json()) as { createdCount: number; skippedCount: number };
      await handleSync(true);
      await loadFromIndexedDb();
      setStashSelectedAppIds(new Set());
      setImportSummary(
        t('stash.bulkResult', { created: data.createdCount, skipped: data.skippedCount })
      );
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : String(err));
    } finally {
      setStashing(false);
    }
  };

  const handleImportSelected = async () => {
    const targets = matchedRows.filter((r) => selectedAppIds.has(r.steamGame.appId));
    if (targets.length === 0) return;

    const targetPcId = pcPlatformId ?? defaultPcPlatformId;
    const targetSteamStoreId = steamStoreId ?? defaultSteamStoreId;

    setImporting(true);
    setImportProgress({ done: 0, total: targets.length });
    setImportSummary(null);

    let createdGames = 0;
    let addedCopies = 0;
    let updatedEntries = 0;
    let updatedPlaylogs = 0;
    let failures = 0;

    try {
      for (let i = 0; i < targets.length; i++) {
        const row = targets[i];
        try {
          let gameId = row.matchedCatalogGame?.id ?? null;

          // 1. Create new catalog game if missing
          if (!gameId) {
            const createRes = await fetch('/api/v1/catalog/games', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                title: row.steamGame.name,
                localizedTitles: { es: row.steamGame.name, en: row.steamGame.name },
                originalPlatformId: targetPcId,
                coverUrl: row.steamGame.coverUrl,
              }),
              signal: AbortSignal.timeout(15000),
            });
            if (!createRes.ok) throw new Error('Create game failed');
            const createdGame = (await createRes.json()) as { id: number };
            gameId = createdGame.id;
            createdGames += 1;
          } else if (row.needsCover && row.proposedCoverUrl) {
            const ovRes = await fetch(`/api/v1/catalog/games/${gameId}/override`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ coverUrl: row.proposedCoverUrl }),
              signal: AbortSignal.timeout(15000),
            });
            if (!ovRes.ok) throw new Error('Cover override failed');
          }

          // 2. Add or update Steam digital copy (never overwrite existing non-null values)
          if (!row.existingSteamEntry) {
            const notesParts = [`Steam AppID: ${row.steamGame.appId}`];
            if (row.proposedNotes) notesParts.push(row.proposedNotes);
            const entryRes = await fetch('/api/v1/collection/games', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                gameId,
                platformId: targetPcId,
                storeId: targetSteamStoreId,
                ownershipType: 'digital',
                conditionId: null,
                marketId: null,
                purchaseDate: row.proposedDate ?? null,
                price: row.proposedPrice ?? null,
                notes: notesParts.join(' | '),
              }),
              signal: AbortSignal.timeout(15000),
            });
            if (!entryRes.ok) throw new Error('Create Steam copy failed');
            addedCopies += 1;
          } else if (row.needsDate || row.needsPrice || row.needsNotes) {
            const patchBody: Record<string, unknown> = {};
            if (row.needsDate && row.proposedDate) patchBody.purchaseDate = row.proposedDate;
            if (row.needsPrice && row.proposedPrice !== null) patchBody.price = row.proposedPrice;
            if (row.needsNotes && row.proposedNotes) {
              const existingNotes = (row.existingSteamEntry.notes ?? '').trim();
              patchBody.notes = existingNotes
                ? `${existingNotes} | ${row.proposedNotes}`
                : row.proposedNotes;
            }
            const patchRes = await fetch(`/api/v1/collection/games/${row.existingSteamEntry.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(patchBody),
              signal: AbortSignal.timeout(15000),
            });
            if (!patchRes.ok) throw new Error('Update Steam copy failed');
            updatedEntries += 1;
          }

          // 3. Optionally add/update Backlog entry (only for rows with per-game Backlog checked)
          if (backlogAppIds.has(row.steamGame.appId)) {
            const markFinished = finishedAppIds.has(row.steamGame.appId);
            const needHours = syncPlaytime && row.needsHours && row.proposedHours !== null;
            const validLastPlayed = isValidSteamDate(row.steamGame.lastPlayedDate)
              ? row.steamGame.lastPlayedDate
              : null;
            const cachedAch = achievementsByAppId[row.steamGame.appId]?.checked
              ? achievementsByAppId[row.steamGame.appId]
              : null;
            const needStartDate =
              (!row.existingPlaylog || !row.existingPlaylog.startedDate) &&
              (estimateStartedFromAchievements || Boolean(cachedAch?.earliestDate));
            const needFinishedFallback =
              markFinished &&
              !validLastPlayed &&
              (!row.existingPlaylog || !row.existingPlaylog.finishedDate);

            let achInfo: AchievementInfo | null = cachedAch;
            if ((needStartDate || needFinishedFallback) && !achInfo) {
              achInfo = await fetchAchievementsForApp(row.steamGame.appId);
            }

            const earliestAchievementDate = needStartDate ? (achInfo?.earliestDate ?? null) : null;
            const effectiveFinishedDate = validLastPlayed ?? (achInfo?.latestDate ?? null);

            if (needHours || markFinished || earliestAchievementDate) {
              if (row.existingPlaylog) {
                const playlogPatch: Record<string, unknown> = {};
                if (needHours) playlogPatch.hoursPlayed = row.proposedHours;
                if (markFinished) {
                  if (
                    row.existingPlaylog.status !== 'completed' &&
                    row.existingPlaylog.status !== 'mastered'
                  ) {
                    playlogPatch.status = 'completed';
                  }
                  if (!row.existingPlaylog.finishedDate && effectiveFinishedDate) {
                    playlogPatch.finishedDate = effectiveFinishedDate;
                  }
                }
                if (earliestAchievementDate && !row.existingPlaylog.startedDate) {
                  playlogPatch.startedDate = earliestAchievementDate;
                  if (!markFinished && row.existingPlaylog.status === 'to_play') {
                    playlogPatch.status = 'on_hold';
                  }
                }
                if (Object.keys(playlogPatch).length > 0) {
                  const plRes = await fetch(`/api/v1/playlogs/${row.existingPlaylog.id}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(playlogPatch),
                    signal: AbortSignal.timeout(15000),
                  });
                  if (plRes.ok) updatedPlaylogs += 1;
                }
              } else {
                const plRes = await fetch('/api/v1/playlogs', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    gameId,
                    platformId: targetPcId,
                    status: markFinished
                      ? 'completed'
                      : earliestAchievementDate
                        ? 'on_hold'
                        : 'to_play',
                    hoursPlayed: needHours ? row.proposedHours : null,
                    addedDate: row.proposedDate ?? new Date().toISOString().slice(0, 10),
                    startedDate: earliestAchievementDate ?? null,
                    finishedDate: markFinished ? effectiveFinishedDate : null,
                  }),
                  signal: AbortSignal.timeout(15000),
                });
                if (plRes.ok) updatedPlaylogs += 1;
              }
            }
          }
        } catch (err) {
          console.error('Steam import row failed:', row.steamGame.name, err);
          failures += 1;
        }
        setImportProgress({ done: i + 1, total: targets.length });
      }

      await handleSync(true);
      await loadFromIndexedDb();
      setSelectedAppIds(new Set());
      setBacklogAppIds(new Set());
      setFinishedAppIds(new Set());
      setImportSummary(
        t('steamImport.summary', {
          createdGames,
          addedCopies,
          updatedEntries,
          updatedPlaylogs,
          failures,
        })
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-2 backdrop-blur-sm sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <StoreLogo storeName="Steam" className="h-5 w-5 shrink-0 text-indigo-400" />
            <h3 className="text-base font-bold text-white">{t('steamImport.title')}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
          {/* Step 1: Credentials & Optional Purchase History */}
          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-medium text-slate-400">
                  {t('steamImport.apiKeyLabel')}
                </label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="XXXXXXXXXXXXXXXX"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-400">
                  {t('steamImport.steamIdLabel')}
                </label>
                <input
                  type="text"
                  value={steamId}
                  onChange={(e) => setSteamId(e.target.value)}
                  placeholder="76561198... / profile name"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-medium text-slate-400">
                  {t('fields.platform')} (PC)
                </label>
                <select
                  value={pcPlatformId ?? ''}
                  onChange={(e) => setPcPlatformId(e.target.value ? Number(e.target.value) : null)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                >
                  <option value="">--</option>
                  {[...(lookups?.platforms ?? [])]
                    .sort((a, b) => collator.compare(a.name, b.name))
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.abbreviation} — {p.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-400">
                  {t('fields.store')} (Steam)
                </label>
                <select
                  value={steamStoreId ?? ''}
                  onChange={(e) => setSteamStoreId(e.target.value ? Number(e.target.value) : null)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                >
                  <option value="">--</option>
                  {[...(lookups?.stores ?? [])]
                    .sort((a, b) => collator.compare(a.name, b.name))
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            {/* Optional Purchase History */}
            <div className="border-t border-slate-800/80 pt-3">
              <button
                type="button"
                onClick={() => setShowPurchaseBox((v) => !v)}
                className="flex w-full items-center justify-between text-left text-xs font-medium text-indigo-300 hover:text-indigo-200"
              >
                <span>
                  {t('steamImport.purchaseHistoryToggle')}
                  {purchaseHistory.length > 0 ? ` (${purchaseHistory.length})` : ''}
                </span>
                <ChevronDown
                  className={`h-4 w-4 transition-transform ${showPurchaseBox ? 'rotate-180' : ''}`}
                />
              </button>
              {showPurchaseBox && (
                <div className="mt-2 space-y-1.5">
                  <p className="text-[11px] text-slate-400">
                    {(() => {
                      const hint = t('steamImport.purchaseHistoryHint');
                      const url = 'store.steampowered.com/account/history/';
                      const idx = hint.indexOf(url);
                      if (idx === -1) return hint;
                      return (
                        <>
                          {hint.slice(0, idx)}
                          <a
                            href={`https://${url}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-indigo-400 underline hover:text-indigo-300"
                          >
                            {url}
                          </a>
                          {hint.slice(idx + url.length)}
                        </>
                      );
                    })()}
                  </p>
                  <textarea
                    rows={4}
                    value={purchaseText}
                    onChange={(e) => setPurchaseText(e.target.value)}
                    placeholder={t('steamImport.purchaseHistoryPlaceholder')}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-[11px] text-slate-200 placeholder-slate-600 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <p className="text-[11px] text-slate-500">{t('steamImport.privacyHint')}</p>
              <button
                type="button"
                disabled={fetching || importing}
                onClick={() => void handleFetchLibrary()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {fetching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                {t('steamImport.fetchBtn')}
              </button>
            </div>

            {fetchError && (
              <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                {fetchError}
              </p>
            )}
            {importSummary && (
              <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] font-medium text-emerald-200">
                {importSummary}
              </p>
            )}
          </div>

          {/* Step 2: Preview & Triage Table */}
          {steamGames && (
            <div className="space-y-3">
              {/* Bucket pills */}
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'all', label: t('steamImport.bucketAll'), count: counts.all },
                    { id: 'update', label: t('steamImport.bucketUpdate'), count: counts.update },
                    { id: 'add_copy', label: t('steamImport.bucketAddCopy'), count: counts.add_copy },
                    { id: 'new', label: t('steamImport.bucketNew'), count: counts.new },
                    { id: 'complete', label: t('steamImport.bucketComplete'), count: counts.complete },
                  ] as const
                ).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBucketFilter(b.id)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      bucketFilter === b.id
                        ? 'border-indigo-500 bg-indigo-600/25 text-white'
                        : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                    }`}
                  >
                    {b.label} ({b.count})
                  </button>
                ))}
              </div>

              {/* Filter & Bulk bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative min-w-[200px] flex-1">
                  <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('steamImport.searchPlaceholder')}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 py-1.5 pr-3 pl-8 text-xs text-white placeholder-slate-500"
                  />
                </div>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
                  <input
                    type="checkbox"
                    checked={onlyPlayed}
                    onChange={(e) => setOnlyPlayed(e.target.checked)}
                  />
                  {t('steamImport.onlyPlayed')}
                </label>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
                  <input
                    type="checkbox"
                    checked={syncPlaytime}
                    onChange={(e) => setSyncPlaytime(e.target.checked)}
                  />
                  {t('steamImport.syncPlaytime')}
                </label>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
                  <input
                    type="checkbox"
                    checked={estimateStartedFromAchievements}
                    onChange={(e) => setEstimateStartedFromAchievements(e.target.checked)}
                  />
                  {t('steamImport.estimateStartedDate')}
                </label>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'playtime' | 'title')}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-white"
                >
                  <option value="playtime">{t('steamImport.sortPlaytime')}</option>
                  <option value="title">{t('steamImport.sortTitle')}</option>
                </select>
                <button
                  type="button"
                  onClick={selectAllVisible}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                >
                  <CheckSquare className="h-3 w-3" />
                  {t('steamImport.selectVisible')}
                </button>
                <button
                  type="button"
                  onClick={clearSelection}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                >
                  <Square className="h-3 w-3" />
                  {t('steamImport.clearSelection')}
                </button>
                <button
                  type="button"
                  disabled={stashing || importing}
                  onClick={handleMarkUncheckedNewForStash}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-amber-200/90 hover:border-amber-500/40 hover:bg-amber-500/10 disabled:opacity-50"
                >
                  <Archive className="h-3 w-3" />
                  {t('steamImport.markForStashBtn')}
                </button>
              </div>

              {/* Rows list */}
              <div className="max-h-[42dvh] divide-y divide-slate-800/70 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/60">
                {visibleRows.length === 0 ? (
                  <p className="p-6 text-center text-slate-500">{t('steamImport.noMatches')}</p>
                ) : (
                  visibleRows.map((row) => {
                    const checked = selectedAppIds.has(row.steamGame.appId);
                    const changes: string[] = [];
                    if (row.bucket === 'new') changes.push(`+ ${t('steamImport.changeCatalog')}`);
                    if (row.bucket === 'new' || row.bucket === 'add_copy') {
                      changes.push(`+ ${t('steamImport.changeSteamCopy')}`);
                    }
                    if (row.needsDate && row.proposedDate) changes.push(`+ ${row.proposedDate}`);
                    if (row.needsPrice && row.proposedPrice !== null) {
                      changes.push(`+ ${formatPrice(row.proposedPrice)}`);
                    }
                    if (row.needsNotes && row.proposedNotes) {
                      changes.push(`+ ${row.proposedNotes}`);
                    }
                    if (row.needsCover && row.bucket !== 'new') {
                      changes.push(`+ ${t('steamImport.changeCover')}`);
                    }
                    const isBacklogChecked = backlogAppIds.has(row.steamGame.appId);
                    const achInfo = achievementsByAppId[row.steamGame.appId];
                    const effectiveLastPlayed = isValidSteamDate(row.steamGame.lastPlayedDate)
                      ? row.steamGame.lastPlayedDate
                      : (achInfo?.latestDate ?? null);
                    const isFinishedChecked = isBacklogChecked && finishedAppIds.has(row.steamGame.appId);
                    if (isBacklogChecked) {
                      if (syncPlaytime && row.needsHours && row.proposedHours !== null) {
                        changes.push(`+ ${row.proposedHours}h`);
                      }
                      if (isFinishedChecked) {
                        changes.push(
                          effectiveLastPlayed
                            ? `+ ${t('steamImport.changeFinished')} (${effectiveLastPlayed})`
                            : `+ ${t('steamImport.changeFinished')}`
                        );
                      }
                      if (
                        achInfo?.earliestDate &&
                        (!row.existingPlaylog || !row.existingPlaylog.startedDate)
                      ) {
                        changes.push(`+ start ${achInfo.earliestDate}`);
                      }
                    }

                    const isEditingLink = editingLinkAppId === row.steamGame.appId;
                    const hasManualOverride = manualMatchOverrides[row.steamGame.appId] !== undefined;

                    return (
                      <div key={row.steamGame.appId} className="transition">
                        <div
                          onClick={() =>
                            (row.bucket !== 'complete' || isBacklogChecked) &&
                            toggleRow(row.steamGame.appId)
                          }
                          className={`flex items-center gap-3 px-3 py-2.5 transition ${
                            row.bucket === 'complete' && !isBacklogChecked
                              ? 'opacity-75'
                              : 'cursor-pointer hover:bg-slate-900/80'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={row.bucket === 'complete' && !isBacklogChecked}
                            onChange={() => toggleRow(row.steamGame.appId)}
                            onClick={(e) => e.stopPropagation()}
                            className="h-4 w-4 shrink-0 accent-indigo-500"
                          />
                          <img
                            src={row.steamGame.coverUrl}
                            alt={row.steamGame.name}
                            loading="lazy"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.visibility = 'hidden';
                            }}
                            className="h-12 w-8 shrink-0 rounded bg-slate-800 object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate font-semibold text-white">
                                {row.steamGame.name}
                              </span>
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                                  BUCKET_STYLES[row.bucket]
                                }`}
                              >
                                {t(`steamImport.bucketLabels.${row.bucket}`)}
                              </span>
                              {hasManualOverride && (
                                <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300">
                                  {t('steamImport.manualLinkBadge')}
                                </span>
                              )}
                              {isRowInStash(row.steamGame) && (
                                <span className="inline-flex items-center gap-1 rounded border border-slate-600/60 bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                                  <Archive className="h-2.5 w-2.5" />
                                  {t('steamImport.inStashBadge')}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-400">
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <Clock className="h-3 w-3 text-slate-500" />
                                {row.steamGame.playtimeHours}h
                              </span>
                              {isBacklogChecked && achInfo?.checked && (
                                <span
                                  className={`inline-flex items-center gap-1 tabular-nums ${
                                    achInfo.earliestDate
                                      ? 'text-amber-300/90'
                                      : achInfo.error
                                        ? 'text-rose-400'
                                        : 'text-slate-500'
                                  }`}
                                >
                                  <Trophy className="h-3 w-3 shrink-0" />
                                  {achInfo.earliestDate
                                    ? `${achInfo.earliestDate}${
                                        achInfo.latestDate && achInfo.latestDate !== achInfo.earliestDate
                                          ? ` → ${achInfo.latestDate}`
                                          : ''
                                      } (${achInfo.unlockedCount}/${achInfo.totalCount})`
                                    : achInfo.error
                                      ? achInfo.error
                                      : t('steamImport.noAchievements')}
                                </span>
                              )}
                              {row.matchedCatalogGame && (
                                <span className="truncate text-slate-500">
                                  → {row.matchedCatalogGame.localizedTitles?.[locale] ?? row.matchedCatalogGame.title}
                                </span>
                              )}
                              {changes.length > 0 && (
                                <span className="font-medium text-indigo-300">
                                  {changes.join(' · ')}
                                </span>
                              )}
                            </div>
                          </div>
                          {row.bucket === 'new' && !isRowInStash(row.steamGame) && (
                            <label
                              onClick={(e) => e.stopPropagation()}
                              title={t('steamImport.stashRowTitle')}
                              className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                                stashSelectedAppIds.has(row.steamGame.appId)
                                  ? 'border-amber-500/60 bg-amber-500/20 text-amber-200'
                                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-amber-200'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={stashSelectedAppIds.has(row.steamGame.appId)}
                                onChange={() => toggleStashRow(row.steamGame.appId)}
                                className="h-3.5 w-3.5 accent-amber-500"
                              />
                              <span className="hidden sm:inline">{t('steamImport.stashRowLabel')}</span>
                            </label>
                          )}
                          <label
                            onClick={(e) => e.stopPropagation()}
                            title={t('steamImport.addToBacklog')}
                            className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                              isBacklogChecked
                                ? 'border-indigo-500/60 bg-indigo-500/20 text-indigo-200'
                                : 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isBacklogChecked}
                              onChange={() => toggleBacklog(row.steamGame.appId)}
                              className="h-3.5 w-3.5 accent-indigo-500"
                            />
                            <span className="hidden sm:inline">{t('steamImport.backlogRowLabel')}</span>
                          </label>
                          {isBacklogChecked && (
                            <>
                              <button
                                type="button"
                                disabled={achInfo?.loading}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void fetchAchievementsForApp(row.steamGame.appId);
                                }}
                                title={t('steamImport.checkAchievementsTitle')}
                                className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition disabled:opacity-50 ${
                                  achInfo?.earliestDate
                                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                                }`}
                              >
                                {achInfo?.loading ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Trophy className="h-3 w-3" />
                                )}
                                <span className="hidden md:inline">{t('steamImport.checkAchievementsBtn')}</span>
                              </button>
                              <label
                                onClick={(e) => e.stopPropagation()}
                                title={
                                  effectiveLastPlayed
                                    ? `${t('steamImport.markFinishedLabel')} (${effectiveLastPlayed})`
                                    : t('steamImport.markFinishedLabel')
                                }
                                className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                                  isFinishedChecked
                                    ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isFinishedChecked}
                                  onChange={() => toggleFinished(row.steamGame.appId)}
                                  className="h-3.5 w-3.5 accent-emerald-500"
                                />
                                <span className="hidden sm:inline">{t('steamImport.markFinishedLabel')}</span>
                              </label>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isEditingLink) {
                                setEditingLinkAppId(null);
                                setLinkSearchQuery('');
                              } else {
                                setEditingLinkAppId(row.steamGame.appId);
                                setLinkSearchQuery(row.steamGame.name);
                              }
                            }}
                            title={t('steamImport.changeLinkBtn')}
                            className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                              isEditingLink || hasManualOverride
                                ? 'border-indigo-500/60 bg-indigo-500/20 text-indigo-200'
                                : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
                            }`}
                          >
                            <Link2 className="h-3 w-3" />
                            <span className="hidden sm:inline">{t('steamImport.changeLinkBtn')}</span>
                          </button>
                        </div>

                        {isEditingLink && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="space-y-2 border-t border-slate-800/80 bg-slate-900/90 px-3 py-2.5 pl-10"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                autoFocus
                                value={linkSearchQuery}
                                onChange={(e) => setLinkSearchQuery(e.target.value)}
                                placeholder={t('steamImport.linkSearchPlaceholder')}
                                className="min-w-[180px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => setRowOverride(row.steamGame.appId, 'new')}
                                className="rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-200 hover:bg-indigo-500/25"
                              >
                                {t('steamImport.treatAsNewBtn')}
                              </button>
                              {hasManualOverride && (
                                <button
                                  type="button"
                                  onClick={() => setRowOverride(row.steamGame.appId, undefined)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-slate-800"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  {t('steamImport.resetAutoMatchBtn')}
                                </button>
                              )}
                            </div>
                            <div className="max-h-40 divide-y divide-slate-800/60 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950">
                              {linkPickerResults.length === 0 ? (
                                <p className="px-3 py-2 text-[11px] text-slate-500">
                                  {t('steamImport.noMatches')}
                                </p>
                              ) : (
                                linkPickerResults.map((g) => {
                                  const abbr = g.originalPlatformId
                                    ? platAbbrById.get(g.originalPlatformId)
                                    : null;
                                  const isSelected = row.matchedCatalogGame?.id === g.id;
                                  return (
                                    <button
                                      key={g.id}
                                      type="button"
                                      onClick={() => setRowOverride(row.steamGame.appId, g.id)}
                                      className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-[11px] transition ${
                                        isSelected
                                          ? 'bg-indigo-600/25 text-indigo-100'
                                          : 'text-slate-300 hover:bg-slate-800/70'
                                      }`}
                                    >
                                      <span className="truncate font-medium">
                                        {g.localizedTitles?.[locale] ?? g.title}
                                      </span>
                                      {abbr && (
                                        <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                                          {abbr}
                                        </span>
                                      )}
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-800 px-5 py-3">
          <div className="text-xs text-slate-400">
            {importProgress && importing
              ? t('steamImport.progress', importProgress)
              : stashSelectedAppIds.size > 0
                ? `${t('steamImport.selectedCount', { count: selectedAppIds.size })} · ${t(
                    'steamImport.stashSelectedCount',
                    { count: stashSelectedAppIds.size }
                  )}`
                : t('steamImport.selectedCount', { count: selectedAppIds.size })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              {t('options.close')}
            </button>
            {steamGames && (
              <>
                <button
                  type="button"
                  disabled={stashing || importing || stashSelectedAppIds.size === 0}
                  onClick={() => void handleMoveSelectedToStash()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                >
                  {stashing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Archive className="h-3.5 w-3.5" />
                  )}
                  {t('steamImport.moveSelectedToStashBtn', { count: stashSelectedAppIds.size })}
                </button>
                <button
                  type="button"
                  disabled={importing || stashing || selectedAppIds.size === 0}
                  onClick={() => void handleImportSelected()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {importing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  {t('steamImport.importBtn', { count: selectedAppIds.size })}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
