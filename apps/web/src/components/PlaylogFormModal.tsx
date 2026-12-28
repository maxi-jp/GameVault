import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Plus, Edit3, Trash2, Star } from 'lucide-react';
import { PLAYLOG_STATUSES, type PlaylogStatus } from '@videogames-db/shared';
import {
  queueOrExecuteMutation,
  type CachedCatalogGame,
  type CachedLookupBundle,
  type CachedGamePlaylog,
} from '../db/offline-db.js';
import { GameCoverThumbnail } from './GameCoverThumbnail.js';

interface PlaylogFormModalProps {
  isOpen: boolean;
  editingPlaylog?: CachedGamePlaylog | null;
  preselectedGame?: CachedCatalogGame | null;
  catalogGames: CachedCatalogGame[];
  lookups: CachedLookupBundle | null;
  onClose: () => void;
  onSuccess: (result?: {
    action: 'upsert' | 'delete';
    playlog?: CachedGamePlaylog;
    deletedId?: number;
  }) => void;
}

export const PlaylogFormModal: React.FC<PlaylogFormModalProps> = ({
  isOpen,
  editingPlaylog,
  preselectedGame,
  catalogGames,
  lookups,
  onClose,
  onSuccess,
}) => {
  const { t, i18n } = useTranslation();
  const locale: 'es' | 'en' = i18n.language === 'en' ? 'en' : 'es';
  const isEditing = Boolean(editingPlaylog?.id);

  const [gameFilterText, setGameFilterText] = useState('');
  const [gameId, setGameId] = useState<number | ''>('');
  const [platformId, setPlatformId] = useState<number | ''>('');
  const [status, setStatus] = useState<PlaylogStatus>('playing');
  const [addedDate, setAddedDate] = useState('');
  const [startedDate, setStartedDate] = useState('');
  const [finishedDate, setFinishedDate] = useState('');
  const [hoursPlayed, setHoursPlayed] = useState('');
  const [score, setScore] = useState('');
  const [comments, setComments] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const collator = useMemo(
    () => new Intl.Collator(locale, { sensitivity: 'base' }),
    [locale]
  );

  const sortedCatalogGames = useMemo(() => {
    return [...catalogGames].sort((a, b) => {
      const ta = a.localizedTitles?.[locale] ?? a.title;
      const tb = b.localizedTitles?.[locale] ?? b.title;
      return collator.compare(ta, tb);
    });
  }, [catalogGames, locale, collator]);

  const sortedPlatforms = useMemo(() => {
    return [...(lookups?.platforms ?? [])].sort((a, b) => collator.compare(a.name, b.name));
  }, [lookups?.platforms, collator]);

  useEffect(() => {
    if (!isOpen) return;
    setGameFilterText('');
    if (editingPlaylog) {
      setGameId(editingPlaylog.gameId);
      setPlatformId(editingPlaylog.platformId ?? '');
      const initialStatus = editingPlaylog.status ?? 'to_play';
      setStatus(initialStatus);
      setAddedDate(editingPlaylog.addedDate ?? '');
      setStartedDate(initialStatus === 'to_play' ? '' : (editingPlaylog.startedDate ?? ''));
      setFinishedDate(initialStatus === 'to_play' ? '' : (editingPlaylog.finishedDate ?? ''));
      setHoursPlayed(
        editingPlaylog.hoursPlayed !== null && editingPlaylog.hoursPlayed !== undefined
          ? String(editingPlaylog.hoursPlayed)
          : ''
      );
      setScore(
        editingPlaylog.score !== null && editingPlaylog.score !== undefined
          ? String(editingPlaylog.score)
          : ''
      );
      setComments(editingPlaylog.comments ?? '');
    } else {
      const initialGame = preselectedGame ?? sortedCatalogGames[0] ?? null;
      setGameId(initialGame?.id ?? '');
      setPlatformId(initialGame?.originalPlatformId ?? '');
      const today = new Date().toISOString().slice(0, 10);
      setStatus('playing');
      setAddedDate(today);
      setStartedDate(today);
      setFinishedDate('');
      setHoursPlayed('');
      setScore('');
      setComments('');
    }
  }, [isOpen, editingPlaylog, preselectedGame, sortedCatalogGames]);

  const visibleGameOptions = useMemo(() => {
    const q = gameFilterText.trim().toLowerCase();
    const matched = q
      ? sortedCatalogGames.filter((g) => {
          const displayTitle = g.localizedTitles?.[locale] ?? g.title;
          return (
            displayTitle.toLowerCase().includes(q) ||
            g.title.toLowerCase().includes(q) ||
            (g.shortCode?.toLowerCase().includes(q) ?? false)
          );
        })
      : sortedCatalogGames;
    const sliced = matched.slice(0, 150);
    if (!q && gameId && !sliced.some((g) => g.id === Number(gameId))) {
      const selected = sortedCatalogGames.find((g) => g.id === Number(gameId));
      if (selected) return [selected, ...sliced];
    }
    return sliced;
  }, [sortedCatalogGames, gameFilterText, gameId, locale]);

  // Only auto-select the first match if the currently selected game is NOT among the search results
  useEffect(() => {
    const q = gameFilterText.trim().toLowerCase();
    if (!q) return;
    if (
      visibleGameOptions.length > 0 &&
      !visibleGameOptions.some((g) => g.id === Number(gameId))
    ) {
      const firstMatch = visibleGameOptions[0];
      setGameId(firstMatch.id);
      if (firstMatch.originalPlatformId) {
        setPlatformId(firstMatch.originalPlatformId);
      }
    }
  }, [gameFilterText, visibleGameOptions, gameId]);

  const selectedGameObj = useMemo(
    () => catalogGames.find((g) => g.id === Number(gameId)) ?? null,
    [catalogGames, gameId]
  );

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gameId) return;
    setSubmitting(true);
    try {
      const payload = {
        gameId: Number(gameId),
        platformId: platformId ? Number(platformId) : null,
        status,
        addedDate: addedDate || null,
        startedDate: status === 'to_play' ? null : startedDate || null,
        finishedDate: status === 'to_play' ? null : finishedDate || null,
        hoursPlayed: hoursPlayed !== '' ? Number(hoursPlayed) : null,
        score: score !== '' ? Number(score) : null,
        comments: comments.trim() || null,
      };

      const fullPayload = isEditing ? { id: editingPlaylog!.id, ...payload } : payload;

      if (isEditing && editingPlaylog!.id < 0) {
        const { tempId } = await queueOrExecuteMutation('UPSERT_PLAYLOG', fullPayload);
        onSuccess({
          action: 'upsert',
          playlog: {
            id: editingPlaylog!.id ?? tempId ?? 0,
            ...payload,
          },
        });
        onClose();
        return;
      }

      try {
        const url = isEditing ? `/api/v1/playlogs/${editingPlaylog!.id}` : '/api/v1/playlogs';
        const res = await fetch(url, {
          method: isEditing ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) throw new Error('Failed to save playlog');
        const saved = (await res.json()) as CachedGamePlaylog;
        onSuccess({ action: 'upsert', playlog: saved });
      } catch {
        const { tempId } = await queueOrExecuteMutation('UPSERT_PLAYLOG', fullPayload);
        onSuccess({
          action: 'upsert',
          playlog: {
            id: editingPlaylog?.id ?? tempId ?? -Math.floor(Math.random() * 1_000_000),
            ...payload,
          },
        });
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingPlaylog?.id) return;
    if (!window.confirm(t('backlog.deleteConfirm'))) return;
    setSubmitting(true);
    try {
      if (!navigator.onLine) {
        await queueOrExecuteMutation('DELETE_PLAYLOG', { id: editingPlaylog.id });
      } else {
        try {
          const res = await fetch(`/api/v1/playlogs/${editingPlaylog.id}`, { method: 'DELETE' });
          if (!res.ok) throw new Error('Failed to delete playlog');
        } catch {
          await queueOrExecuteMutation('DELETE_PLAYLOG', { id: editingPlaylog.id });
        }
      }
      onSuccess({ action: 'delete', deletedId: editingPlaylog.id });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4 backdrop-blur-sm overscroll-contain">
      <div className="flex max-h-[calc(100dvh-1rem)] sm:max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-5 pt-4 pb-3">
          <h3 className="text-lg font-semibold text-white flex items-center gap-2">
            {isEditing ? (
              <Edit3 className="h-5 w-5 text-indigo-400" />
            ) : (
              <Plus className="h-5 w-5 text-indigo-400" />
            )}
            {isEditing ? t('backlog.editEntry') : t('backlog.addEntry')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-3.5 text-sm">
          {/* Selected Game Preview & Selector */}
          <div className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            {selectedGameObj && (
              <GameCoverThumbnail
                gameId={selectedGameObj.id}
                title={selectedGameObj.localizedTitles?.[locale] ?? selectedGameObj.title}
                coverUrl={selectedGameObj.coverUrl}
                platformAbbreviation={
                  lookups?.platforms.find((p) => p.id === selectedGameObj.originalPlatformId)
                    ?.abbreviation
                }
                size="md"
              />
            )}
            <div className="flex-1 space-y-2">
              <label className="block text-xs font-medium text-slate-400">
                {t('fields.title')} *
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={gameFilterText}
                  onChange={(e) => setGameFilterText(e.target.value)}
                  placeholder={t('storeMode.searchPlaceholder')}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 pr-7 text-xs text-white"
                />
                {gameFilterText && (
                  <button
                    type="button"
                    onClick={() => setGameFilterText('')}
                    className="absolute right-2 top-1.5 text-slate-400 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <select
                required
                value={gameId}
                onChange={(e) => {
                  const nextId = Number(e.target.value);
                  setGameId(nextId);
                  const found = catalogGames.find((g) => g.id === nextId);
                  if (found?.originalPlatformId && !platformId) {
                    setPlatformId(found.originalPlatformId);
                  }
                }}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              >
                {visibleGameOptions.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.localizedTitles?.[locale] ?? g.title}
                    {g.shortCode ? ` (${g.shortCode})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Status */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">
              {t('backlog.status')} *
            </label>
            <select
              value={status}
              onChange={(e) => {
                const nextStatus = e.target.value as PlaylogStatus;
                setStatus(nextStatus);
                if (nextStatus === 'to_play') {
                  setStartedDate('');
                  setFinishedDate('');
                } else if (nextStatus === 'playing' && !startedDate) {
                  setStartedDate(new Date().toISOString().slice(0, 10));
                }
                if (
                  (nextStatus === 'completed' || nextStatus === 'mastered') &&
                  !finishedDate
                ) {
                  setFinishedDate(new Date().toISOString().slice(0, 10));
                }
              }}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            >
              {PLAYLOG_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {t(`backlog.statuses.${st}`)}
                </option>
              ))}
            </select>
          </div>

          {/* Platform & Added On */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">
                {t('fields.platform')}
              </label>
              <select
                value={platformId}
                onChange={(e) => setPlatformId(e.target.value ? Number(e.target.value) : '')}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              >
                <option value="">—</option>
                {sortedPlatforms.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.abbreviation})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">
                {t('backlog.addedOn')}
              </label>
              <input
                type="date"
                value={addedDate}
                onChange={(e) => setAddedDate(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              />
            </div>
          </div>

          {/* Started On & Finished On Dates */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">
                {t('backlog.startedOn')}
              </label>
              <input
                type="date"
                value={startedDate}
                disabled={status === 'to_play'}
                onChange={(e) => setStartedDate(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white disabled:cursor-not-allowed disabled:opacity-45"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">
                {t('backlog.finishedOn')}
              </label>
              <input
                type="date"
                value={finishedDate}
                disabled={status === 'to_play'}
                onChange={(e) => setFinishedDate(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white disabled:cursor-not-allowed disabled:opacity-45"
              />
            </div>
          </div>

          {/* Hours Played & Score (0 to 10 with 0.5 step) */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">
                {t('backlog.hoursPlayed')}
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={hoursPlayed}
                onChange={(e) => setHoursPlayed(e.target.value)}
                placeholder="e.g. 42.5"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              />
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1 text-xs font-medium text-amber-300">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                {t('backlog.score')}
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="10"
                value={score}
                onChange={(e) => setScore(e.target.value)}
                placeholder="0.0 – 10.0"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono font-bold text-amber-300"
              />
            </div>
          </div>

          {/* Free Comments / Review Section */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">
              {t('backlog.comments')}
            </label>
            <textarea
              rows={4}
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder={t('backlog.commentsPlaceholder')}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-800">
            {isEditing ? (
              <button
                type="button"
                disabled={submitting}
                onClick={handleDelete}
                className="flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3.5 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-900/50"
              >
                <Trash2 className="h-4 w-4" />
                Eliminar
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                {t('forms.cancel')}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {t('forms.save')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
