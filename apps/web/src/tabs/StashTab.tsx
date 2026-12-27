import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Archive,
  ArrowUpRight,
  ChevronDown,
  Edit3,
  Loader2,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext.js';
import { queueOrExecuteMutation, type CachedStashGame } from '../db/offline-db.js';
import { SearchInput } from '../components/SearchInput.js';
import { StashGameFormModal } from '../components/StashGameFormModal.js';
import { promoteStashGameToCollection } from '../utils/stashPromote.js';

export const StashTab: React.FC = () => {
  const { t } = useTranslation();
  const {
    collator,
    catalogGames,
    lookups,
    lookupMaps,
    formatDate,
    loadFromIndexedDb,
    handleSync,
    renderPlatformBadge,
    appOptions,
  } = useAppData();

  const [searchQuery, setSearchQuery] = useState('');
  const [storeFilter, setStoreFilter] = useState<string>('ALL');
  const [platformFilter, setPlatformFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'title' | 'addedDate' | 'store'>('title');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CachedStashGame | null>(null);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkStoreId, setBulkStoreId] = useState<number | ''>('');
  const [bulkPlatformId, setBulkPlatformId] = useState<number | ''>('');
  const [bulkBusy, setBulkBusy] = useState(false);

  const [promotingId, setPromotingId] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const stashGames = useMemo(() => lookups?.stashGames ?? [], [lookups?.stashGames]);

  const defaultPcPlatformId = useMemo(() => {
    const match = (lookups?.platforms ?? []).find(
      (p) => p.abbreviation.trim().toUpperCase() === 'PC' || p.name.trim().toUpperCase() === 'PC'
    );
    return match?.id ?? null;
  }, [lookups?.platforms]);

  const storeCounts = useMemo(() => {
    const counts = new Map<number | null, number>();
    for (const s of stashGames) {
      counts.set(s.storeId ?? null, (counts.get(s.storeId ?? null) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [stashGames]);

  const sortedStores = useMemo(
    () => [...(lookups?.stores ?? [])].sort((a, b) => collator.compare(a.name, b.name)),
    [lookups?.stores, collator]
  );

  const sortedPlatforms = useMemo(
    () => [...(lookups?.platforms ?? [])].sort((a, b) => collator.compare(a.name, b.name)),
    [lookups?.platforms, collator]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stashGames
      .filter((item) => {
        if (storeFilter !== 'ALL') {
          if (storeFilter === 'NONE' && item.storeId !== null) return false;
          if (storeFilter !== 'NONE' && String(item.storeId) !== storeFilter) return false;
        }
        if (platformFilter !== 'ALL') {
          if (platformFilter === 'NONE' && item.platformId !== null) return false;
          if (platformFilter !== 'NONE' && String(item.platformId) !== platformFilter) return false;
        }
        if (!q) return true;
        const storeName = item.storeId ? (lookupMaps.stMap.get(item.storeId)?.name ?? '') : '';
        return (
          item.title.toLowerCase().includes(q) ||
          (item.notes?.toLowerCase().includes(q) ?? false) ||
          storeName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'addedDate') {
          return (b.addedDate ?? '').localeCompare(a.addedDate ?? '') || collator.compare(a.title, b.title);
        }
        if (sortBy === 'store') {
          const sa = a.storeId ? (lookupMaps.stMap.get(a.storeId)?.name ?? '') : 'ZZZ';
          const sb = b.storeId ? (lookupMaps.stMap.get(b.storeId)?.name ?? '') : 'ZZZ';
          return collator.compare(sa, sb) || collator.compare(a.title, b.title);
        }
        return collator.compare(a.title, b.title);
      });
  }, [stashGames, searchQuery, storeFilter, platformFilter, sortBy, lookupMaps.stMap, collator]);

  const handleBulkImport = async () => {
    const titles = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (titles.length === 0) return;

    setBulkBusy(true);
    setStatusMsg(null);
    const today = new Date().toISOString().slice(0, 10);
    const targetPlatformId = bulkPlatformId ? Number(bulkPlatformId) : defaultPcPlatformId;
    const targetStoreId = bulkStoreId ? Number(bulkStoreId) : null;

    try {
      const res = await fetch('/api/v1/stash-games/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: titles.map((title) => ({
            title,
            storeId: targetStoreId,
            platformId: targetPlatformId,
            addedDate: today,
          })),
        }),
      });
      if (!res.ok) throw new Error('Bulk stash import failed');
      const data = (await res.json()) as { createdCount: number; skippedCount: number };
      await handleSync(true);
      await loadFromIndexedDb();
      setBulkText('');
      setBulkOpen(false);
      setStatusMsg(
        t('stash.bulkResult', { created: data.createdCount, skipped: data.skippedCount })
      );
    } catch {
      // Fallback offline: queue individually
      for (const title of titles) {
        await queueOrExecuteMutation('UPSERT_STASH_GAME', {
          title,
          storeId: targetStoreId,
          platformId: targetPlatformId,
          addedDate: today,
        });
      }
      await loadFromIndexedDb();
      setBulkText('');
      setBulkOpen(false);
      setStatusMsg(t('stash.bulkResult', { created: titles.length, skipped: 0 }));
    } finally {
      setBulkBusy(false);
    }
  };

  const handlePromote = async (item: CachedStashGame) => {
    if (!window.confirm(t('stash.promoteConfirm', { title: item.title }))) return;
    setPromotingId(item.id);
    setStatusMsg(null);
    try {
      const result = await promoteStashGameToCollection({
        stashGame: item,
        catalogGames,
        defaultPcPlatformId,
        loadFromIndexedDb,
      });
      setStatusMsg(
        result.createdCatalogGame
          ? t('stash.promotedNew', { title: item.title })
          : t('stash.promotedLinked', { title: item.title })
      );
    } finally {
      setPromotingId(null);
    }
  };

  const handleDelete = async (item: CachedStashGame) => {
    if (!window.confirm(t('stash.deleteConfirm'))) return;
    await queueOrExecuteMutation('DELETE_STASH_GAME', { id: item.id });
    await loadFromIndexedDb();
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-white">
            <Archive className="h-5 w-5 text-indigo-400" />
            {t('stash.title')}
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">{t('stash.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setBulkOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
          >
            <Upload className="h-3.5 w-3.5" />
            {t('stash.bulkAddBtn')}
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${bulkOpen ? 'rotate-180' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingItem(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <Plus className="h-3.5 w-3.5" />
            {t('stash.addEntry')}
          </button>
        </div>
      </div>

      {/* Store count pills */}
      {stashGames.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setStoreFilter('ALL')}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
              storeFilter === 'ALL'
                ? 'border-indigo-500 bg-indigo-600/25 text-white'
                : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
            }`}
          >
            {t('stash.allStores')} ({stashGames.length})
          </button>
          {storeCounts.map(([sid, count]) => {
            const key = sid === null ? 'NONE' : String(sid);
            const label = sid === null ? '—' : (lookupMaps.stMap.get(sid)?.name ?? `#${sid}`);
            return (
              <button
                key={key}
                type="button"
                onClick={() => setStoreFilter(key)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                  storeFilter === key
                    ? 'border-indigo-500 bg-indigo-600/25 text-white'
                    : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                }`}
              >
                {label} ({count})
              </button>
            );
          })}
        </div>
      )}

      {/* Bulk Paste Panel */}
      {bulkOpen && (
        <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-4 text-xs">
          <p className="text-slate-300">{t('stash.bulkHint')}</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-400">{t('fields.store')}</label>
              <select
                value={bulkStoreId}
                onChange={(e) => setBulkStoreId(e.target.value ? Number(e.target.value) : '')}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              >
                <option value="">—</option>
                {sortedStores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-400">{t('fields.platform')}</label>
              <select
                value={bulkPlatformId}
                onChange={(e) => setBulkPlatformId(e.target.value ? Number(e.target.value) : '')}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              >
                <option value="">PC ({t('stash.defaultPc')})</option>
                {sortedPlatforms.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.abbreviation} — {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <textarea
            rows={5}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={t('stash.bulkPlaceholder')}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-[11px] text-slate-200 placeholder-slate-600 focus:border-indigo-500 focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setBulkOpen(false)}
              className="rounded-xl border border-slate-700 px-3.5 py-2 text-slate-300 hover:bg-slate-800"
            >
              {t('forms.cancel')}
            </button>
            <button
              type="button"
              disabled={bulkBusy || !bulkText.trim()}
              onClick={() => void handleBulkImport()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {bulkBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {t('stash.bulkSubmitBtn')}
            </button>
          </div>
        </div>
      )}

      {statusMsg && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-200">
          {statusMsg}
        </div>
      )}

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-[200px] flex-1">
          <SearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder={t('stash.searchPlaceholder')}
          />
        </div>
        <select
          value={platformFilter}
          onChange={(e) => setPlatformFilter(e.target.value)}
          className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
        >
          <option value="ALL">{t('storeMode.allPlatforms')}</option>
          {sortedPlatforms.map((p) => (
            <option key={p.id} value={String(p.id)}>
              {p.abbreviation}
            </option>
          ))}
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'title' | 'addedDate' | 'store')}
          className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
        >
          <option value="title">{t('storeMode.sortByTitle')}</option>
          <option value="addedDate">{t('stash.sortAddedDate')}</option>
          <option value="store">{t('stash.sortStore')}</option>
        </select>
      </div>

      {/* Items List */}
      {filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-10 text-center text-xs text-slate-400">
          {t('stash.emptyState')}
        </div>
      ) : (
        <div className="divide-y divide-slate-800/70 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/60">
          {filteredItems.map((item) => {
            const store = item.storeId ? lookupMaps.stMap.get(item.storeId) : null;
            const platform = item.platformId ? lookupMaps.platMap.get(item.platformId) : null;
            const isPromoting = promotingId === item.id;
            return (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition hover:bg-slate-800/40"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-white">
                      {item.title}
                      {appOptions.showDbIds && (
                        <span className="ml-1.5 font-mono text-[10px] font-normal text-slate-500">
                          #{item.id}
                        </span>
                      )}
                    </span>
                    {store && (
                      <span className="rounded-md border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                        {store.name}
                      </span>
                    )}
                    {platform && renderPlatformBadge(platform.abbreviation, platform.name)}
                    {item.addedDate && (
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {formatDate(item.addedDate)}
                      </span>
                    )}
                  </div>
                  {item.notes && (
                    <p className="truncate text-[11px] text-slate-400">{item.notes}</p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isPromoting}
                    onClick={() => void handlePromote(item)}
                    title={t('stash.promoteBtn')}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-50"
                  >
                    {isPromoting ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <ArrowUpRight className="h-3 w-3" />
                    )}
                    <span>{t('stash.promoteBtn')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingItem(item);
                      setModalOpen(true);
                    }}
                    title={t('forms.editCollectionItem')}
                    className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(item)}
                    title={t('forms.deleteItem')}
                    className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-400 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <StashGameFormModal
        isOpen={modalOpen}
        editingItem={editingItem}
        lookups={lookups}
        onClose={() => {
          setModalOpen(false);
          setEditingItem(null);
        }}
        onSuccess={() => void loadFromIndexedDb()}
      />
    </div>
  );
};
