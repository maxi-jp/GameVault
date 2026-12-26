import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Plus, Edit3, Trash2, ShoppingBag, Search, Link2Off, CheckCircle2, ExternalLink } from 'lucide-react';
import {
  queueOrExecuteMutation,
  type CachedCatalogGame,
  type CachedLookupBundle,
  type CachedWantedGame,
} from '../db/offline-db.js';
import { useAppData } from '../context/AppDataContext.js';
import { GameCoverThumbnail } from './GameCoverThumbnail.js';

interface WantedGameFormModalProps {
  isOpen: boolean;
  editingWantedGame?: CachedWantedGame | null;
  catalogGames: CachedCatalogGame[];
  lookups: CachedLookupBundle | null;
  onClose: () => void;
  onSuccess: (result?: {
    action: 'upsert' | 'delete';
    wantedGame?: CachedWantedGame;
    deletedId?: number;
  }) => void;
  onPurchased: (wantedGame: CachedWantedGame) => void;
}

export const WantedGameFormModal: React.FC<WantedGameFormModalProps> = ({
  isOpen,
  editingWantedGame,
  catalogGames,
  lookups,
  onClose,
  onSuccess,
  onPurchased,
}) => {
  const { t, i18n } = useTranslation();
  const { gameEntries, lookupMaps, formatPrice, formatDate, openCollectionModal } = useAppData();
  const locale: 'es' | 'en' = i18n.language === 'en' ? 'en' : 'es';
  const isEditing = Boolean(editingWantedGame?.id);

  const [name, setName] = useState('');
  const [platformId, setPlatformId] = useState<number | ''>('');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [addedDate, setAddedDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [gameId, setGameId] = useState<number | null>(null);
  const [purchasedGameEntryId, setPurchasedGameEntryId] = useState<number | null>(null);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [entrySearch, setEntrySearch] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (editingWantedGame) {
      setName(editingWantedGame.name ?? '');
      setPlatformId(editingWantedGame.platformId ?? '');
      setMaxPrice(
        editingWantedGame.maxPrice !== null && editingWantedGame.maxPrice !== undefined
          ? String(editingWantedGame.maxPrice)
          : ''
      );
      setAddedDate(editingWantedGame.addedDate ?? '');
      setGameId(editingWantedGame.gameId ?? null);
      setPurchasedGameEntryId(editingWantedGame.purchasedGameEntryId ?? null);
      setCatalogSearch('');
      setEntrySearch('');
    } else {
      setName('');
      setPlatformId('');
      setMaxPrice('');
      setAddedDate(new Date().toISOString().slice(0, 10));
      setGameId(null);
      setPurchasedGameEntryId(null);
      setCatalogSearch('');
      setEntrySearch('');
    }
  }, [editingWantedGame, isOpen]);

  const sortedPlatforms = useMemo(
    () =>
      [...(lookups?.platforms ?? [])].sort((a, b) =>
        a.name.localeCompare(b.name, locale, { sensitivity: 'base' })
      ),
    [lookups?.platforms, locale]
  );

  const catalogMatches = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return [];
    return catalogGames
      .filter((g) => {
        const displayTitle = g.localizedTitles?.[locale] ?? g.title;
        return (
          displayTitle.toLowerCase().includes(q) ||
          g.title.toLowerCase().includes(q) ||
          (g.shortCode?.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => {
        const titleA = a.localizedTitles?.[locale] ?? a.title;
        const titleB = b.localizedTitles?.[locale] ?? b.title;
        return titleA.localeCompare(titleB, locale, { sensitivity: 'base' });
      })
      .slice(0, 12);
  }, [catalogGames, catalogSearch, locale]);

  const linkedGame = useMemo(
    () => (gameId ? catalogGames.find((g) => g.id === gameId) ?? null : null),
    [catalogGames, gameId]
  );

  const linkedPurchasedEntry = useMemo(
    () =>
      purchasedGameEntryId
        ? gameEntries.find((e) => e.id === purchasedGameEntryId) ?? null
        : null,
    [gameEntries, purchasedGameEntryId]
  );

  const matchingCollectionEntries = useMemo(() => {
    const q = entrySearch.trim().toLowerCase();
    if (!q && !gameId) return [];
    const list = q
      ? gameEntries.filter((e) => {
          const g = lookupMaps.gameMap.get(e.gameId);
          const p = e.platformId ? lookupMaps.platMap.get(e.platformId) : null;
          const title = g?.localizedTitles?.[locale] ?? g?.title ?? '';
          return (
            title.toLowerCase().includes(q) ||
            (g?.title.toLowerCase().includes(q) ?? false) ||
            (p?.abbreviation.toLowerCase().includes(q) ?? false) ||
            (p?.name.toLowerCase().includes(q) ?? false) ||
            String(e.id) === q
          );
        })
      : gameEntries.filter((e) => e.gameId === gameId);
    return list.slice(0, 10);
  }, [entrySearch, gameId, gameEntries, lookupMaps, locale]);

  if (!isOpen) return null;

  const handleSelectCatalogGame = (game: CachedCatalogGame) => {
    const displayTitle = game.localizedTitles?.[locale] ?? game.title;
    setGameId(game.id);
    setName(displayTitle);
    if (!platformId && game.originalPlatformId) {
      setPlatformId(game.originalPlatformId);
    }
    setCatalogSearch('');
  };

  const buildDraftWanted = (): CachedWantedGame => ({
    id: editingWantedGame?.id ?? 0,
    name: name.trim(),
    platformId: platformId ? Number(platformId) : null,
    maxPrice: maxPrice !== '' ? Number(maxPrice) : null,
    gameId,
    purchasedGameEntryId,
    addedDate: addedDate || null,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;
    setSubmitting(true);
    try {
      const payload = {
        name: cleanName,
        platformId: platformId ? Number(platformId) : null,
        maxPrice: maxPrice !== '' ? Number(maxPrice) : null,
        gameId,
        purchasedGameEntryId,
        addedDate: addedDate || null,
      };
      const fullPayload = isEditing ? { id: editingWantedGame!.id, ...payload } : payload;

      if (isEditing && editingWantedGame!.id < 0) {
        const { tempId } = await queueOrExecuteMutation('UPSERT_WANTED_GAME', fullPayload);
        onSuccess({
          action: 'upsert',
          wantedGame: {
            id: editingWantedGame!.id ?? tempId ?? 0,
            ...payload,
          },
        });
        onClose();
        return;
      }

      try {
        const url = isEditing
          ? `/api/v1/wanted-games/${editingWantedGame!.id}`
          : '/api/v1/wanted-games';
        const res = await fetch(url, {
          method: isEditing ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) throw new Error('Failed to save wanted game');
        const saved = (await res.json()) as CachedWantedGame;
        onSuccess({ action: 'upsert', wantedGame: saved });
      } catch {
        const { tempId } = await queueOrExecuteMutation('UPSERT_WANTED_GAME', fullPayload);
        onSuccess({
          action: 'upsert',
          wantedGame: {
            id: editingWantedGame?.id ?? tempId ?? -Math.floor(Math.random() * 1_000_000),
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
    if (!editingWantedGame?.id) return;
    if (!window.confirm(t('wanted.deleteConfirm'))) return;
    setSubmitting(true);
    try {
      if (!navigator.onLine) {
        await queueOrExecuteMutation('DELETE_WANTED_GAME', { id: editingWantedGame.id });
      } else {
        try {
          const res = await fetch(`/api/v1/wanted-games/${editingWantedGame.id}`, {
            method: 'DELETE',
            signal: AbortSignal.timeout(5000),
          });
          if (!res.ok) throw new Error('Failed to delete wanted game');
        } catch {
          await queueOrExecuteMutation('DELETE_WANTED_GAME', { id: editingWantedGame.id });
        }
      }
      onSuccess({ action: 'delete', deletedId: editingWantedGame.id });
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
            {isEditing ? t('wanted.editEntry') : t('wanted.addEntry')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-4 text-sm">
          {/* Optional Catalog Search */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
            <label className="block text-xs font-medium text-slate-400">
              {t('wanted.catalogLink')}
            </label>
            {linkedGame ? (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-indigo-500/30 bg-indigo-950/30 p-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <GameCoverThumbnail
                    coverUrl={linkedGame.coverUrl}
                    title={linkedGame.localizedTitles?.[locale] ?? linkedGame.title}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-indigo-300">
                      {t('wanted.linkedTo')} #{linkedGame.id}
                    </div>
                    <div className="truncate text-xs font-medium text-white">
                      {linkedGame.localizedTitles?.[locale] ?? linkedGame.title}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setGameId(null)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  <Link2Off className="h-3.5 w-3.5" />
                  {t('wanted.unlink')}
                </button>
              </div>
            ) : (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder={t('wanted.catalogSearchPlaceholder')}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            )}

            {catalogMatches.length > 0 && (
              <div className="max-h-44 overflow-y-auto divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-slate-900">
                {catalogMatches.map((g) => {
                  const displayTitle = g.localizedTitles?.[locale] ?? g.title;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => handleSelectCatalogGame(g)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-slate-800"
                    >
                      <span className="truncate font-medium text-white">{displayTitle}</span>
                      {g.shortCode && (
                        <span className="shrink-0 font-mono text-[11px] text-indigo-300">
                          {g.shortCode}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Name */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              {t('wanted.nameLabel')} *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('wanted.nameLabel')}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {/* Platform, Max Price & Added Date */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                {t('fields.platform')}
              </label>
              <select
                value={platformId}
                onChange={(e) => setPlatformId(e.target.value ? Number(e.target.value) : '')}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="">-- {t('fields.platform')} --</option>
                {sortedPlatforms.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.abbreviation})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                {t('wanted.maxPrice')}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                {t('wanted.addedDate')}
              </label>
              <input
                type="date"
                value={addedDate}
                onChange={(e) => setAddedDate(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Link to already-owned collection copy (for restoring wanted history) */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              {t('wanted.purchasedCopyLabel')}
            </label>
            {linkedPurchasedEntry ? (
              (() => {
                const entryGame = lookupMaps.gameMap.get(linkedPurchasedEntry.gameId);
                const entryPlat = linkedPurchasedEntry.platformId
                  ? lookupMaps.platMap.get(linkedPurchasedEntry.platformId)
                  : null;
                const entryStore = linkedPurchasedEntry.storeId
                  ? lookupMaps.stMap.get(linkedPurchasedEntry.storeId)
                  : null;
                return (
                  <div className="flex flex-col gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-start gap-2 text-xs text-emerald-200 sm:items-center">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400 sm:mt-0" />
                      <div className="min-w-0">
                        <div className="truncate font-semibold">
                          {entryGame?.localizedTitles?.[locale] ?? entryGame?.title ?? `#${linkedPurchasedEntry.gameId}`}
                        </div>
                        <div className="font-mono text-[11px] text-emerald-300">
                          #{linkedPurchasedEntry.id}
                          {entryPlat ? ` · ${entryPlat.abbreviation}` : ''}
                          {linkedPurchasedEntry.purchaseDate ? ` · ${formatDate(linkedPurchasedEntry.purchaseDate)}` : ''}
                          {linkedPurchasedEntry.price !== null && linkedPurchasedEntry.price !== undefined
                            ? ` · ${formatPrice(linkedPurchasedEntry.price)}`
                            : ''}
                          {entryStore ? ` · ${entryStore.name}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap shrink-0 items-center gap-1.5 sm:justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          openCollectionModal({
                            mode: 'collection-item',
                            category: 'games',
                            editingItem: linkedPurchasedEntry,
                            preselectedGame: entryGame ?? null,
                          });
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-2 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/30"
                      >
                        <ExternalLink className="h-3 w-3" />
                        {t('wanted.viewInCollection')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPurchasedGameEntryId(null)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                      >
                        <Link2Off className="h-3 w-3" />
                        {t('wanted.unlinkPurchasedCopy')}
                      </button>
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
                  <input
                    type="text"
                    value={entrySearch}
                    onChange={(e) => setEntrySearch(e.target.value)}
                    placeholder={t('wanted.purchasedCopySearchPlaceholder')}
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                {matchingCollectionEntries.length > 0 && (
                  <div className="space-y-1">
                    {!entrySearch.trim() && gameId && (
                      <p className="text-[11px] text-slate-400">{t('wanted.matchingCopiesHint')}</p>
                    )}
                    <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-slate-800 bg-slate-900 p-1">
                      {matchingCollectionEntries.map((entry) => {
                        const g = lookupMaps.gameMap.get(entry.gameId);
                        const p = entry.platformId ? lookupMaps.platMap.get(entry.platformId) : null;
                        const s = entry.storeId ? lookupMaps.stMap.get(entry.storeId) : null;
                        return (
                          <button
                            key={entry.id}
                            type="button"
                            onClick={() => {
                              setPurchasedGameEntryId(entry.id);
                              if (!gameId && entry.gameId) setGameId(entry.gameId);
                              if (!platformId && entry.platformId) setPlatformId(entry.platformId);
                              if (!name.trim() && g) setName(g.localizedTitles?.[locale] ?? g.title);
                              setEntrySearch('');
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-emerald-500/15"
                          >
                            <span className="truncate font-medium">
                              {g?.localizedTitles?.[locale] ?? g?.title ?? `#${entry.gameId}`}
                            </span>
                            <span className="shrink-0 font-mono text-[10px] text-slate-400">
                              #{entry.id}
                              {p ? ` · ${p.abbreviation}` : ''}
                              {entry.purchaseDate ? ` · ${formatDate(entry.purchaseDate)}` : ''}
                              {entry.price !== null && entry.price !== undefined
                                ? ` · ${formatPrice(entry.price)}`
                                : ''}
                              {s ? ` · ${s.name}` : ''}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-4">
            <div className="flex items-center gap-2">
              {isEditing && (
                <>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleDelete}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                  {editingWantedGame?.purchasedGameEntryId == null && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        const draft = buildDraftWanted();
                        onClose();
                        onPurchased(draft);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <ShoppingBag className="h-3.5 w-3.5" />
                      {t('wanted.purchasedBtn')}
                    </button>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
              >
                {t('forms.cancel')}
              </button>
              <button
                type="submit"
                disabled={submitting || !name.trim()}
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
