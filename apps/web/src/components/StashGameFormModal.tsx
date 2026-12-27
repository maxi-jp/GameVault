import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Archive, Edit3, Plus, Trash2, X } from 'lucide-react';
import {
  queueOrExecuteMutation,
  type CachedLookupBundle,
  type CachedStashGame,
} from '../db/offline-db.js';

interface StashGameFormModalProps {
  isOpen: boolean;
  editingItem?: CachedStashGame | null;
  lookups: CachedLookupBundle | null;
  onClose: () => void;
  onSuccess: () => void;
}

export const StashGameFormModal: React.FC<StashGameFormModalProps> = ({
  isOpen,
  editingItem,
  lookups,
  onClose,
  onSuccess,
}) => {
  const { t, i18n } = useTranslation();
  const locale: 'es' | 'en' = i18n.language === 'en' ? 'en' : 'es';
  const isEditing = Boolean(editingItem?.id);

  const collator = useMemo(() => new Intl.Collator(locale, { sensitivity: 'base' }), [locale]);

  const defaultPcPlatformId = useMemo(() => {
    const match = (lookups?.platforms ?? []).find(
      (p) => p.abbreviation.trim().toUpperCase() === 'PC' || p.name.trim().toUpperCase() === 'PC'
    );
    return match?.id ?? null;
  }, [lookups?.platforms]);

  const sortedStores = useMemo(
    () =>
      [...(lookups?.stores ?? [])]
        .sort((a, b) => collator.compare(a.name, b.name)),
    [lookups?.stores, collator]
  );

  const sortedPlatforms = useMemo(
    () => [...(lookups?.platforms ?? [])].sort((a, b) => collator.compare(a.name, b.name)),
    [lookups?.platforms, collator]
  );

  const [title, setTitle] = useState('');
  const [storeId, setStoreId] = useState<number | ''>('');
  const [platformId, setPlatformId] = useState<number | ''>('');
  const [addedDate, setAddedDate] = useState('');
  const [notes, setNotes] = useState('');
  const [externalAppId, setExternalAppId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingItem) {
      setTitle(editingItem.title);
      setStoreId(editingItem.storeId ?? '');
      setPlatformId(editingItem.platformId ?? '');
      setAddedDate(editingItem.addedDate ?? '');
      setNotes(editingItem.notes ?? '');
      setExternalAppId(editingItem.externalAppId ? String(editingItem.externalAppId) : '');
    } else {
      setTitle('');
      setStoreId('');
      setPlatformId(defaultPcPlatformId ?? '');
      setAddedDate(new Date().toISOString().slice(0, 10));
      setNotes('');
      setExternalAppId('');
    }
  }, [isOpen, editingItem, defaultPcPlatformId]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      const parsedAppId = externalAppId.trim() ? Number(externalAppId.trim()) : null;
      const payload = {
        ...(isEditing ? { id: editingItem!.id } : {}),
        title: title.trim(),
        storeId: storeId ? Number(storeId) : null,
        platformId: platformId ? Number(platformId) : null,
        externalAppId: parsedAppId && Number.isInteger(parsedAppId) && parsedAppId > 0 ? parsedAppId : null,
        notes: notes.trim() || null,
        addedDate: addedDate || null,
      };
      await queueOrExecuteMutation('UPSERT_STASH_GAME', payload);
      onSuccess();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingItem?.id) return;
    if (!window.confirm(t('stash.deleteConfirm'))) return;
    setSubmitting(true);
    try {
      await queueOrExecuteMutation('DELETE_STASH_GAME', { id: editingItem.id });
      onSuccess();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4 backdrop-blur-sm overscroll-contain"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100dvh-1rem)] sm:max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-5 pt-4 pb-3">
          <h3 className="flex items-center gap-2 text-lg font-semibold text-white">
            {isEditing ? (
              <Edit3 className="h-5 w-5 text-indigo-400" />
            ) : (
              <Plus className="h-5 w-5 text-indigo-400" />
            )}
            {isEditing ? t('stash.editEntry') : t('stash.addEntry')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-3.5 overflow-y-auto px-5 py-4 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">
              {t('fields.title')} *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('stash.titlePlaceholder')}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">
                {t('fields.store')}
              </label>
              <select
                value={storeId}
                onChange={(e) => setStoreId(e.target.value ? Number(e.target.value) : '')}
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
                    {p.abbreviation} — {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">
                {t('stash.addedDate')}
              </label>
              <input
                type="date"
                value={addedDate}
                onChange={(e) => setAddedDate(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">
                {t('stash.externalAppId')}
              </label>
              <input
                type="number"
                min="1"
                value={externalAppId}
                onChange={(e) => setExternalAppId(e.target.value)}
                placeholder="Steam AppID"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">
              {t('fields.notes')}
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t('stash.notesPlaceholder')}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-2">
            {isEditing ? (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleDelete()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t('forms.deleteItem')}
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                <Archive className="h-3.5 w-3.5" />
                {t('nav.stash')}
              </span>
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
                disabled={submitting || !title.trim()}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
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
