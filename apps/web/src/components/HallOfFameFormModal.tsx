import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Crown, Trash2 } from 'lucide-react';
import {
  queueOrExecuteMutation,
  type CachedCatalogGame,
  type CachedGameEntry,
  type CachedLookupBundle,
  type CachedHallOfFameItem,
} from '../db/offline-db.js';
import { GameCoverThumbnail } from './GameCoverThumbnail.js';

interface HallOfFameFormModalProps {
  isOpen: boolean;
  editingHallOfFame?: CachedHallOfFameItem | null;
  preselectedGameEntry?: CachedGameEntry | null;
  preselectedGame?: CachedCatalogGame | null;
  catalogGames: CachedCatalogGame[];
  gameEntries: CachedGameEntry[];
  lookups: CachedLookupBundle | null;
  onClose: () => void;
  onSuccess: (result?: {
    action: 'upsert' | 'delete';
    item?: CachedHallOfFameItem;
    deletedId?: number;
  }) => void;
}

export const HallOfFameFormModal: React.FC<HallOfFameFormModalProps> = ({
  isOpen,
  editingHallOfFame,
  preselectedGameEntry,
  preselectedGame,
  catalogGames,
  gameEntries,
  lookups,
  onClose,
  onSuccess,
}) => {
  const { t, i18n } = useTranslation();
  const locale: 'es' | 'en' = i18n.language === 'en' ? 'en' : 'es';
  const isEditing = Boolean(editingHallOfFame?.id);

  const [entryFilterText, setEntryFilterText] = useState('');
  const [gameEntryId, setGameEntryId] = useState<number | ''>('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const collator = useMemo(
    () => new Intl.Collator(locale, { sensitivity: 'base' }),
    [locale]
  );

  const gameMap = useMemo(
    () => new Map(catalogGames.map((g) => [g.id, g])),
    [catalogGames]
  );

  const platMap = useMemo(
    () => new Map((lookups?.platforms ?? []).map((p) => [p.id, p])),
    [lookups?.platforms]
  );

  const sortedEntries = useMemo(() => {
    return [...gameEntries]
      .map((entry) => {
        const game = gameMap.get(entry.gameId) ?? null;
        const plat = entry.platformId ? platMap.get(entry.platformId) ?? null : null;
        const title = game ? game.localizedTitles?.[locale] ?? game.title : `#${entry.gameId}`;
        return { entry, game, plat, title };
      })
      .sort((a, b) => collator.compare(a.title, b.title) || a.entry.id - b.entry.id);
  }, [gameEntries, gameMap, platMap, locale, collator]);

  useEffect(() => {
    if (!isOpen) return;
    setEntryFilterText('');
    if (editingHallOfFame) {
      setGameEntryId(editingHallOfFame.gameEntryId);
      setReason(editingHallOfFame.reason ?? '');
    } else if (preselectedGameEntry) {
      setGameEntryId(preselectedGameEntry.id);
      setReason('');
    } else if (preselectedGame) {
      const match = sortedEntries.find((x) => x.entry.gameId === preselectedGame.id);
      setGameEntryId(match?.entry.id ?? sortedEntries[0]?.entry.id ?? '');
      setReason('');
    } else {
      setGameEntryId(sortedEntries[0]?.entry.id ?? '');
      setReason('');
    }
  }, [isOpen, editingHallOfFame, preselectedGameEntry, preselectedGame, sortedEntries]);

  const visibleEntryOptions = useMemo(() => {
    const q = entryFilterText.trim().toLowerCase();
    const matched = q
      ? sortedEntries.filter(
          (x) =>
            x.title.toLowerCase().includes(q) ||
            (x.game?.title.toLowerCase().includes(q) ?? false) ||
            (x.game?.shortCode?.toLowerCase().includes(q) ?? false) ||
            (x.plat?.abbreviation.toLowerCase().includes(q) ?? false) ||
            (x.entry.notes?.toLowerCase().includes(q) ?? false)
        )
      : sortedEntries;
    const sliced = matched.slice(0, 150);
    if (!q && gameEntryId && !sliced.some((x) => x.entry.id === Number(gameEntryId))) {
      const selected = sortedEntries.find((x) => x.entry.id === Number(gameEntryId));
      if (selected) return [selected, ...sliced];
    }
    return sliced;
  }, [sortedEntries, entryFilterText, gameEntryId]);

  useEffect(() => {
    const q = entryFilterText.trim().toLowerCase();
    if (!q) return;
    if (
      visibleEntryOptions.length > 0 &&
      !visibleEntryOptions.some((x) => x.entry.id === Number(gameEntryId))
    ) {
      setGameEntryId(visibleEntryOptions[0].entry.id);
    }
  }, [entryFilterText, visibleEntryOptions, gameEntryId]);

  const selectedItem = useMemo(
    () => sortedEntries.find((x) => x.entry.id === Number(gameEntryId)) ?? null,
    [sortedEntries, gameEntryId]
  );

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gameEntryId) return;
    setSubmitting(true);
    try {
      const payload = {
        gameEntryId: Number(gameEntryId),
        reason: reason.trim() || null,
      };
      const fullPayload = isEditing ? { id: editingHallOfFame!.id, ...payload } : payload;

      if (isEditing && editingHallOfFame!.id < 0) {
        const { tempId } = await queueOrExecuteMutation('UPSERT_HALL_OF_FAME', fullPayload);
        onSuccess({
          action: 'upsert',
          item: {
            id: editingHallOfFame!.id ?? tempId ?? 0,
            sortOrder: editingHallOfFame?.sortOrder ?? (lookups?.hallOfFame?.length ?? 0),
            ...payload,
          },
        });
        onClose();
        return;
      }

      try {
        const url = isEditing
          ? `/api/v1/hall-of-fame/${editingHallOfFame!.id}`
          : '/api/v1/hall-of-fame';
        const res = await fetch(url, {
          method: isEditing ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) throw new Error('Failed to save Hall of Fame entry');
        const saved = (await res.json()) as CachedHallOfFameItem;
        onSuccess({ action: 'upsert', item: saved });
      } catch {
        const { tempId } = await queueOrExecuteMutation('UPSERT_HALL_OF_FAME', fullPayload);
        onSuccess({
          action: 'upsert',
          item: {
            id: editingHallOfFame?.id ?? tempId ?? -Math.floor(Math.random() * 1_000_000),
            sortOrder: editingHallOfFame?.sortOrder ?? (lookups?.hallOfFame?.length ?? 0),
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
    if (!editingHallOfFame?.id) return;
    if (!window.confirm(t('hallOfFame.removeConfirm'))) return;
    const hofId = Number(editingHallOfFame.id);
    setSubmitting(true);
    try {
      if (!navigator.onLine || hofId < 0) {
        if (hofId > 0) {
          await queueOrExecuteMutation('DELETE_HALL_OF_FAME', { id: hofId });
        }
      } else {
        try {
          const res = await fetch(`/api/v1/hall-of-fame/${hofId}`, {
            method: 'DELETE',
            signal: AbortSignal.timeout(5000),
          });
          if (!res.ok) throw new Error('Failed to delete Hall of Fame entry');
        } catch {
          await queueOrExecuteMutation('DELETE_HALL_OF_FAME', { id: hofId });
        }
      }
      onSuccess({ action: 'delete', deletedId: hofId });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4 backdrop-blur-sm overscroll-contain">
      <div className="flex max-h-[calc(100dvh-1rem)] sm:max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-amber-500/30 bg-slate-900 shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-5 pt-4 pb-3">
          <h3 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Crown className="h-5 w-5 text-amber-400" />
            {isEditing ? t('hallOfFame.editEntry') : t('hallOfFame.addEntry')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-3.5 overflow-y-auto overscroll-contain px-5 py-4 text-sm">
          {/* Selected Collection Copy Preview & Selector */}
          <div className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            {selectedItem && (
              <GameCoverThumbnail
                gameId={selectedItem.entry.gameId}
                title={selectedItem.title}
                coverUrl={selectedItem.entry.imageUrl ?? selectedItem.game?.coverUrl ?? null}
                platformAbbreviation={selectedItem.plat?.abbreviation}
                size="md"
              />
            )}
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-medium text-slate-400">
                  {t('hallOfFame.collectionCopy')}
                </label>
                {!isEditing && (
                  <input
                    type="text"
                    value={entryFilterText}
                    onChange={(e) => setEntryFilterText(e.target.value)}
                    placeholder="🔍 ..."
                    className="w-40 rounded-lg border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-white"
                  />
                )}
              </div>
              <select
                value={gameEntryId}
                disabled={isEditing || sortedEntries.length === 0}
                onChange={(e) => setGameEntryId(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white disabled:opacity-70"
              >
                {sortedEntries.length === 0 ? (
                  <option value="">{t('hallOfFame.noCollectionCopies')}</option>
                ) : (
                  visibleEntryOptions.map(({ entry, plat, title }) => {
                    const tags = [
                      plat?.abbreviation,
                      entry.isSpecialEdition ? 'CE' : null,
                      entry.ownershipType !== 'physical' ? entry.ownershipType : null,
                      entry.purchaseDate || null,
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <option key={entry.id} value={entry.id}>
                        {title}
                        {tags ? ` (${tags})` : ''}
                      </option>
                    );
                  })
                )}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">
              {t('hallOfFame.reasonLabel')}
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t('hallOfFame.reasonPlaceholder')}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            />
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-slate-800 pt-4">
            {isEditing ? (
              <button
                type="button"
                disabled={submitting}
                onClick={handleDelete}
                className="flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t('forms.deleteItem')}
              </button>
            ) : (
              <span />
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
                className="rounded-xl bg-amber-500 px-5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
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
