import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Barcode, Edit3, Save, Trash2, X } from 'lucide-react';
import { useAppData } from '../context/AppDataContext.js';
import { offlineDb, queueOrExecuteMutation } from '../db/offline-db.js';
import { SearchInput } from './SearchInput.js';
import { GameCoverThumbnail } from './GameCoverThumbnail.js';

export interface BarcodeRecord {
  barcode: string;
  gameId: number | null;
  platformId: number | null;
  marketId: number | null;
}

interface BarcodeEditModalProps {
  entry: BarcodeRecord | null;
  onClose: () => void;
}

export const BarcodeEditModal: React.FC<BarcodeEditModalProps> = ({ entry, onClose }) => {
  const { t } = useTranslation();
  const { locale, collator, catalogGames, lookups, lookupMaps, loadFromIndexedDb } = useAppData();

  const [gameId, setGameId] = useState<number | null>(entry?.gameId ?? null);
  const [gameSearch, setGameSearch] = useState('');
  const [platformId, setPlatformId] = useState<number | ''>(entry?.platformId ?? '');
  const [marketId, setMarketId] = useState<number | ''>(entry?.marketId ?? '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!entry) return;
    setGameId(entry.gameId ?? null);
    setGameSearch('');
    setPlatformId(entry.platformId ?? '');
    setMarketId(entry.marketId ?? '');
  }, [entry]);

  const sortedPlatforms = useMemo(
    () => [...(lookups?.platforms ?? [])].sort((a, b) => collator.compare(a.name, b.name)),
    [lookups?.platforms, collator]
  );

  const sortedMarkets = useMemo(
    () =>
      [...(lookups?.markets ?? [])].sort((a, b) =>
        collator.compare(
          locale === 'en' ? a.nameEn : a.nameEs,
          locale === 'en' ? b.nameEn : b.nameEs
        )
      ),
    [lookups?.markets, locale, collator]
  );

  const gameMatches = useMemo(() => {
    const q = gameSearch.trim().toLowerCase();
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
        const ta = a.localizedTitles?.[locale] ?? a.title;
        const tb = b.localizedTitles?.[locale] ?? b.title;
        return collator.compare(ta, tb);
      })
      .slice(0, 12);
  }, [catalogGames, gameSearch, locale, collator]);

  const selectedGame = gameId ? lookupMaps.gameMap.get(gameId) ?? null : null;

  if (!entry) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gameId) return;
    setSaving(true);
    try {
      const payload = {
        barcode: entry.barcode,
        gameId: Number(gameId),
        platformId: platformId ? Number(platformId) : null,
        marketId: marketId ? Number(marketId) : null,
      };
      if (!navigator.onLine || gameId < 0) {
        await queueOrExecuteMutation('LINK_BARCODE', payload);
      } else {
        try {
          const res = await fetch('/api/v1/metadata/barcode', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(5000),
          });
          if (!res.ok) throw new Error('Barcode update failed');
          const bundle = await offlineDb.lookupBundles.get('current');
          if (bundle) {
            const prev = bundle.barcodes ?? [];
            const exists = prev.some((b) => b.barcode === entry.barcode);
            const nextBarcodes = exists
              ? prev.map((b) => (b.barcode === entry.barcode ? { ...b, ...payload } : b))
              : [...prev, payload];
            await offlineDb.lookupBundles.put({ ...bundle, barcodes: nextBarcodes });
          }
        } catch {
          await queueOrExecuteMutation('LINK_BARCODE', payload);
        }
      }
      await loadFromIndexedDb();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-2 sm:p-4 backdrop-blur-sm overscroll-contain">
      <div className="flex max-h-[calc(100dvh-1rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <h3 className="flex items-center gap-2 text-base font-semibold text-white">
            <Barcode className="h-4 w-4 text-indigo-400" />
            <span>{t('catalogTabs.editBarcode')}</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm">
          <div>
            <label className="block text-xs font-medium text-slate-400">
              {t('catalogTabs.barcode')}
            </label>
            <div className="mt-1 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 font-mono text-sm font-semibold text-indigo-300">
              {entry.barcode}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-400">
              {t('fields.linkedGame')} *
            </label>
            {selectedGame && (
              <div className="flex items-center gap-2.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-2">
                <GameCoverThumbnail
                  gameId={selectedGame.id}
                  title={selectedGame.localizedTitles?.[locale] ?? selectedGame.title}
                  coverUrl={selectedGame.coverUrl}
                  platformAbbreviation={
                    selectedGame.originalPlatformId
                      ? lookupMaps.platMap.get(selectedGame.originalPlatformId)?.abbreviation
                      : undefined
                  }
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-white">
                    {selectedGame.localizedTitles?.[locale] ?? selectedGame.title}
                  </p>
                  <p className="font-mono text-[10px] text-indigo-300">#{selectedGame.id}</p>
                </div>
              </div>
            )}
            <SearchInput
              value={gameSearch}
              onChange={setGameSearch}
              placeholder={t('catalogTabs.searchGamePlaceholder')}
              className="relative"
            />
            {gameMatches.length > 0 && (
              <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 p-1">
                {gameMatches.map((g) => {
                  const displayTitle = g.localizedTitles?.[locale] ?? g.title;
                  const p = g.originalPlatformId
                    ? lookupMaps.platMap.get(g.originalPlatformId)
                    : null;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        setGameId(g.id);
                        setGameSearch('');
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-indigo-600/25 hover:text-white"
                    >
                      <span className="truncate">{displayTitle}</span>
                      {p && (
                        <span className="shrink-0 font-mono text-[10px] text-slate-400">
                          {p.abbreviation}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400">
              {t('fields.platform')}
            </label>
            <select
              value={platformId}
              onChange={(e) => setPlatformId(e.target.value ? Number(e.target.value) : '')}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            >
              <option value="">--</option>
              {sortedPlatforms.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.abbreviation})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400">
              {t('fields.market')}
            </label>
            <select
              value={marketId}
              onChange={(e) => setMarketId(e.target.value ? Number(e.target.value) : '')}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            >
              <option value="">--</option>
              {sortedMarkets.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} ({locale === 'en' ? m.nameEn : m.nameEs})
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              {t('forms.cancel')}
            </button>
            <button
              type="submit"
              disabled={saving || !gameId}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {t('forms.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface GameBarcodesDialogProps {
  gameId: number | null;
  onClose: () => void;
}

export const GameBarcodesDialog: React.FC<GameBarcodesDialogProps> = ({ gameId, onClose }) => {
  const { t } = useTranslation();
  const {
    locale,
    lookups,
    lookupMaps,
    renderPlatformBadge,
    renderMarketBadge,
    loadFromIndexedDb,
  } = useAppData();
  const [editingEntry, setEditingEntry] = useState<BarcodeRecord | null>(null);

  if (gameId === null) return null;

  const game = lookupMaps.gameMap.get(gameId) ?? null;
  const gameTitle = game?.localizedTitles?.[locale] ?? game?.title ?? `#${gameId}`;
  const entries = (lookups?.barcodes ?? []).filter((b) => b.gameId === gameId);

  const handleDelete = async (code: string) => {
    if (!window.confirm(t('catalogTabs.deleteBarcodeConfirm', { code }))) return;
    if (!navigator.onLine) {
      await queueOrExecuteMutation('DELETE_BARCODE', { barcode: code });
    } else {
      try {
        const res = await fetch(`/api/v1/metadata/barcode/${encodeURIComponent(code)}`, {
          method: 'DELETE',
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) throw new Error('Delete barcode failed');
        const bundle = await offlineDb.lookupBundles.get('current');
        if (bundle) {
          await offlineDb.lookupBundles.put({
            ...bundle,
            barcodes: (bundle.barcodes ?? []).filter((b) => b.barcode !== code),
          });
        }
      } catch {
        await queueOrExecuteMutation('DELETE_BARCODE', { barcode: code });
      }
    }
    await loadFromIndexedDb();
  };

  return (
    <>
      <div
        onClick={onClose}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4 backdrop-blur-sm overscroll-contain"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-[calc(100dvh-1rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl"
        >
          <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-5 py-3.5">
            <h3 className="flex min-w-0 items-center gap-2 text-base font-semibold text-white">
              <Barcode className="h-4 w-4 shrink-0 text-amber-400" />
              <span className="truncate">
                {t('catalogTabs.gameBarcodesTitle')} — {gameTitle}
              </span>
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto px-5 py-4">
            {entries.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                {t('catalogTabs.noBarcodes')}
              </p>
            ) : (
              entries.map((b) => {
                const plat = b.platformId ? lookupMaps.platMap.get(b.platformId) : null;
                const mkt = b.marketId ? lookupMaps.mktMap.get(b.marketId) : null;
                return (
                  <div
                    key={b.barcode}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-indigo-300">{b.barcode}</span>
                      {plat && renderPlatformBadge(plat.abbreviation, plat.name)}
                      {mkt && renderMarketBadge(mkt.code, locale === 'en' ? mkt.nameEn : mkt.nameEs)}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingEntry(b)}
                        title={t('catalogTabs.editBarcode')}
                        className="rounded-lg border border-slate-700 p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(b.barcode)}
                        title={t('forms.delete')}
                        className="rounded-lg border border-rose-500/30 p-1 text-rose-400 hover:bg-rose-500/15 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex justify-end border-t border-slate-800 px-5 py-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              {t('options.close')}
            </button>
          </div>
        </div>
      </div>

      {editingEntry && (
        <BarcodeEditModal entry={editingEntry} onClose={() => setEditingEntry(null)} />
      )}
    </>
  );
};
