import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Plus, Edit3, Camera, Trash2 } from 'lucide-react';
import { GameCoverThumbnail } from '../GameCoverThumbnail.js';
import type { CollectionCategory, OwnershipType } from '@videogames-db/shared';
import { OWNERSHIP_TYPES } from '@videogames-db/shared';
import {
  offlineDb,
  type CachedCatalogGame,
  type CachedLookupBundle,
  queueOrExecuteMutation,
} from '../../db/offline-db.js';
import { useAppData } from '../../context/AppDataContext.js';

export interface CollectionEntryFormModalProps {
  initialCategory?: CollectionCategory;
  preselectedGame?: CachedCatalogGame | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  editingItem?: any | null;
  lookups: CachedLookupBundle | null;
  catalogGames: CachedCatalogGame[];
  onClose: () => void;
  onSuccess: (result?: { createdEntryId?: number }) => void;
}

export const CollectionEntryFormModal: React.FC<CollectionEntryFormModalProps> = ({
  initialCategory = 'games',
  preselectedGame,
  editingItem,
  lookups,
  catalogGames,
  onClose,
  onSuccess,
}) => {
  const { t, i18n } = useTranslation();
  const { appOptions, setLightboxCover } = useAppData();
  const locale = i18n.language === 'en' ? 'en' : 'es';
  const isEditingCollectionItem = Boolean(editingItem && editingItem.id);
  const collator = useMemo(() => new Intl.Collator(locale, { sensitivity: 'base' }), [locale]);

  const sortedCatalogGames = useMemo(() => {
    return [...catalogGames].sort((a, b) => {
      const titleA = a.localizedTitles?.[locale] ?? a.title;
      const titleB = b.localizedTitles?.[locale] ?? b.title;
      return collator.compare(titleA, titleB);
    });
  }, [catalogGames, locale, collator]);

  const sortedStores = useMemo(
    () => [...(lookups?.stores ?? [])].sort((a, b) => collator.compare(a.name, b.name)),
    [lookups?.stores, collator]
  );

  const sortedPlatforms = useMemo(
    () => [...(lookups?.platforms ?? [])].sort((a, b) => collator.compare(a.name, b.name)),
    [lookups?.platforms, collator]
  );

  const defaultStoreId = useMemo(() => {
    const stores = lookups?.stores ?? [];
    if (appOptions.defaultStoreId && stores.some((s) => s.id === appOptions.defaultStoreId)) {
      return appOptions.defaultStoreId;
    }
    return stores[0]?.id ?? '';
  }, [lookups?.stores, appOptions.defaultStoreId]);

  const defaultMarketId = useMemo(() => {
    const markets = lookups?.markets ?? [];
    if (appOptions.defaultMarketId && markets.some((m) => m.id === appOptions.defaultMarketId)) {
      return appOptions.defaultMarketId;
    }
    return (
      markets.find(
        (m) =>
          m.code.toUpperCase() === 'PAL-ESP' ||
          m.nameEn.toUpperCase() === 'PAL-ESP' ||
          m.nameEs.toUpperCase() === 'PAL-ESP'
      )?.id ??
      markets[0]?.id ??
      ''
    );
  }, [lookups?.markets, appOptions.defaultMarketId]);

  const [category, setCategory] = useState<CollectionCategory>(initialCategory);
  const [gameId, setGameId] = useState<number>(
    preselectedGame?.id ?? sortedCatalogGames[0]?.id ?? 1
  );
  const [platformId, setPlatformId] = useState<number | ''>(
    preselectedGame?.originalPlatformId ?? lookups?.platforms[0]?.id ?? ''
  );
  const [purchaseDate, setPurchaseDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [price, setPrice] = useState<string>('0');
  const [storeId, setStoreId] = useState<number | ''>(defaultStoreId);
  const [marketId, setMarketId] = useState<number | ''>(defaultMarketId);
  const [conditionId, setConditionId] = useState<number | ''>(
    appOptions.defaultOwnershipType === 'digital' ||
      appOptions.defaultOwnershipType === 'subscription'
      ? ''
      : (lookups?.conditions[0]?.id ?? '')
  );
  const [isSpecialEdition, setIsSpecialEdition] = useState(false);
  const [isFamilyShared, setIsFamilyShared] = useState(false);
  const [includedWithConsole, setIncludedWithConsole] = useState(false);
  const [includedWithGame, setIncludedWithGame] = useState(false);
  const [ownershipType, setOwnershipType] = useState<OwnershipType>(appOptions.defaultOwnershipType);
  const [languageRaw, setLanguageRaw] = useState('español');
  const [nfcTypeId, setNfcTypeId] = useState<number | ''>('');
  const [nfcSeriesId, setNfcSeriesId] = useState<number | ''>('');
  const [itemName, setItemName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [notes, setNotes] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [gameFilterText, setGameFilterText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const marketTouchedRef = useRef(false);
  const platformTouchedRef = useRef(false);

  const isPcDigitalStore = (storeName: string): boolean => {
    const n = storeName.trim().toLowerCase();
    return (
      n.includes('ea app') ||
      n.includes('origin') ||
      n.includes('epic games') ||
      n === 'gog' ||
      n.includes('gog.com') ||
      n.includes('gog ') ||
      n.includes('itch.io') ||
      n.includes('prime gaming') ||
      n.includes('steam') ||
      n.includes('ubisoft connect')
    );
  };

  const isDigitalOwnership =
    category === 'games' &&
    (ownershipType === 'digital' || ownershipType === 'subscription');

  const visibleStores = useMemo(() => {
    if (!isDigitalOwnership) return sortedStores;
    const digitalOnly = sortedStores.filter((s) => Boolean(s.isDigital));
    return digitalOnly.length > 0 ? digitalOnly : sortedStores;
  }, [sortedStores, isDigitalOwnership]);

  useEffect(() => {
    setCategory(initialCategory);
    marketTouchedRef.current = false;
    platformTouchedRef.current = false;
    if (editingItem && (editingItem.id || editingItem.__isDuplicate)) {
      setGameId(
        editingItem.gameId ??
          editingItem.game?.id ??
          (initialCategory === 'games' && !editingItem.id ? (sortedCatalogGames[0]?.id ?? 1) : '')
      );
      setPlatformId(editingItem.platformId ?? editingItem.platform?.id ?? '');
      setPurchaseDate(editingItem.purchaseDate ?? '');
      setPrice(
        editingItem.price !== null && editingItem.price !== undefined
          ? String(editingItem.price)
          : editingItem.targetPrice !== null && editingItem.targetPrice !== undefined
            ? String(editingItem.targetPrice)
            : '0'
      );
      setStoreId(editingItem.storeId ?? editingItem.store?.id ?? '');
      setMarketId(editingItem.marketId ?? editingItem.market?.id ?? '');
      const initialOwnership: OwnershipType = editingItem.ownershipType ?? 'physical';
      setOwnershipType(initialOwnership);
      setConditionId(
        initialOwnership === 'digital' || initialOwnership === 'subscription'
          ? ''
          : (editingItem.conditionId ?? editingItem.condition?.id ?? '')
      );
      setIsSpecialEdition(Boolean(editingItem.isSpecialEdition));
      setIsFamilyShared(Boolean(editingItem.isFamilyShared));
      setIncludedWithConsole(Boolean(editingItem.includedWithConsole));
      setIncludedWithGame(Boolean(editingItem.includedWithGame));
      setLanguageRaw(editingItem.languageRaw ?? 'español');
      setNfcTypeId(editingItem.typeId ?? editingItem.nfcType?.id ?? '');
      setNfcSeriesId(editingItem.seriesId ?? editingItem.nfcSeries?.id ?? '');
      setItemName(editingItem.title ?? editingItem.name ?? editingItem.description ?? '');
      setBarcode(editingItem.barcode ?? '');
      setNotes(editingItem.notes ?? editingItem.details ?? editingItem.description ?? '');
      setImageUrl(editingItem.imageUrl ?? '');
      return;
    }

    if (preselectedGame) {
      setGameId(preselectedGame.id);
      setPlatformId(editingItem?.platformId ?? preselectedGame.originalPlatformId ?? '');
      setStoreId(editingItem?.storeId ?? defaultStoreId);
      setMarketId(editingItem?.marketId ?? defaultMarketId);
      const nextOwnership: OwnershipType =
        editingItem?.ownershipType ?? appOptions.defaultOwnershipType;
      setOwnershipType(nextOwnership);
      setConditionId(
        nextOwnership === 'digital' || nextOwnership === 'subscription'
          ? ''
          : (editingItem?.conditionId ?? lookups?.conditions[0]?.id ?? '')
      );
      setPrice(
        editingItem?.price !== undefined && editingItem?.price !== null
          ? String(editingItem.price)
          : '0'
      );
      setNotes(editingItem?.notes ?? '');
      setBarcode(editingItem?.barcode ?? '');
      setImageUrl(editingItem?.imageUrl ?? '');
    } else if (sortedCatalogGames.length > 0) {
      setGameId(sortedCatalogGames[0].id);
      setPlatformId(editingItem?.platformId ?? '');
      setStoreId(editingItem?.storeId ?? defaultStoreId);
      setMarketId(editingItem?.marketId ?? defaultMarketId);
      const nextOwnership: OwnershipType =
        editingItem?.ownershipType ?? appOptions.defaultOwnershipType;
      setOwnershipType(nextOwnership);
      setConditionId(
        nextOwnership === 'digital' || nextOwnership === 'subscription'
          ? ''
          : (editingItem?.conditionId ?? lookups?.conditions[0]?.id ?? '')
      );
      setPrice(
        editingItem?.price !== undefined && editingItem?.price !== null
          ? String(editingItem.price)
          : '0'
      );
      setItemName('');
      setNotes(editingItem?.notes ?? '');
      setBarcode(editingItem?.barcode ?? '');
      setImageUrl(editingItem?.imageUrl ?? '');
    }
  }, [
    initialCategory,
    preselectedGame,
    editingItem,
    sortedCatalogGames,
    defaultStoreId,
    defaultMarketId,
    appOptions.defaultOwnershipType,
    lookups?.conditions,
  ]);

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

  useEffect(() => {
    const q = gameFilterText.trim().toLowerCase();
    if (!q) return;
    if (
      visibleGameOptions.length > 0 &&
      !visibleGameOptions.some((g) => g.id === Number(gameId))
    ) {
      setGameId(visibleGameOptions[0].id);
    }
  }, [gameFilterText, visibleGameOptions, gameId]);

  const handleUploadPhotoFile = async (file: File) => {
    setUploadingImage(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Read failed'));
        reader.onload = () => {
          const rawResult = String(reader.result ?? '');
          const img = new Image();
          img.onload = () => {
            const maxDim = 1200;
            let { width, height } = img;
            if (width > maxDim || height > maxDim) {
              const scale = maxDim / Math.max(width, height);
              width = Math.round(width * scale);
              height = Math.round(height * scale);
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(rawResult);
              return;
            }
            ctx.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL('image/webp', 0.88));
          };
          img.onerror = () => resolve(rawResult);
          img.src = rawResult;
        };
        reader.readAsDataURL(file);
      });

      if (!navigator.onLine) {
        setImageUrl(dataUrl);
        return;
      }

      try {
        const res = await fetch('/api/v1/covers/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageData: dataUrl }),
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) throw new Error('Upload failed');
        const data = (await res.json()) as { url?: string };
        setImageUrl(data.url || dataUrl);
      } catch {
        // API unreachable — store compressed WebP data URL locally; sync converts it to disk WebP on push
        setImageUrl(dataUrl);
      }
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      let createdEntryId: number | undefined;
      if (category === 'games') {
        const payload = {
          gameId: Number(gameId),
          platformId: platformId ? Number(platformId) : null,
          purchaseDate: purchaseDate || null,
          price: price !== '' ? Number(price) : null,
          storeId: storeId ? Number(storeId) : null,
          marketId: marketId ? Number(marketId) : null,
          conditionId:
            ownershipType === 'digital' || ownershipType === 'subscription'
              ? null
              : conditionId
                ? Number(conditionId)
                : null,
          ownershipType,
          isSpecialEdition,
          isFamilyShared,
          barcode: barcode || null,
          notes: notes || null,
          imageUrl: imageUrl.trim() || null,
        };
        if (isEditingCollectionItem && editingItem?.id) {
          if (!(editingItem.gameId || editingItem.game?.id) || !gameId) {
            throw new Error('Refusing to overwrite game entry without a valid gameId');
          }
          const entryId = Number(editingItem.id);
          await offlineDb.gameEntries.put({ id: entryId, ...payload });
          if (!navigator.onLine) {
            await queueOrExecuteMutation('UPDATE_GAME_ENTRY', { id: entryId, ...payload });
          } else {
            try {
              const res = await fetch(`/api/v1/collection/games/${editingItem.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                signal: AbortSignal.timeout(5000),
              });
              if (!res.ok) throw new Error('PATCH failed');
            } catch {
              await queueOrExecuteMutation('UPDATE_GAME_ENTRY', { id: entryId, ...payload });
            }
          }
        } else if (!navigator.onLine) {
          const mutRes = await queueOrExecuteMutation('CREATE_GAME_ENTRY', payload);
          createdEntryId = mutRes.tempId;
        } else {
          try {
            const res = await fetch('/api/v1/collection/games', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
              signal: AbortSignal.timeout(5000),
            });
            if (!res.ok) throw new Error('POST failed');
            const created = (await res.json()) as { id?: number };
            createdEntryId = created?.id;
          } catch {
            const mutRes = await queueOrExecuteMutation('CREATE_GAME_ENTRY', payload);
            createdEntryId = mutRes.tempId;
          }
        }
      } else {
        const itemId = isEditingCollectionItem && editingItem?.id ? Number(editingItem.id) : null;
        const itemPayload = {
          gameId: gameId ? Number(gameId) : null,
          platformId: platformId ? Number(platformId) : null,
          typeId: nfcTypeId ? Number(nfcTypeId) : null,
          seriesId: nfcSeriesId ? Number(nfcSeriesId) : null,
          ...(category === 'emulation-consoles' || category === 'nfc-figures'
            ? { name: itemName || notes || 'Item' }
            : {}),
          ...(category === 'artbooks' ? { title: itemName || 'Artbook' } : {}),
          ...(category === 'controllers' || category === 'accessories'
            ? { description: itemName || notes || null }
            : {}),
          details: notes || null,
          notes: notes || null,
          imageUrl: imageUrl.trim() || null,
          purchaseDate: purchaseDate || null,
          price: price !== '' ? Number(price) : null,
          targetPrice: price !== '' ? Number(price) : null,
          storeId: storeId ? Number(storeId) : null,
          marketId: marketId ? Number(marketId) : null,
          conditionId: conditionId ? Number(conditionId) : null,
          includedWithConsole,
          includedWithGame,
          isFamilyShared,
          languageRaw,
        };
        if (!navigator.onLine) {
          await queueOrExecuteMutation('UPSERT_COLLECTION_ITEM', {
            category,
            id: itemId,
            data: itemPayload,
          });
        } else {
          const url = itemId
            ? `/api/v1/collection/${category}/${itemId}`
            : `/api/v1/collection/${category}`;
          try {
            const res = await fetch(url, {
              method: itemId ? 'PATCH' : 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(itemPayload),
              signal: AbortSignal.timeout(5000),
            });
            if (!res.ok) throw new Error('Collection save failed');
          } catch {
            await queueOrExecuteMutation('UPSERT_COLLECTION_ITEM', {
              category,
              id: itemId,
              data: itemPayload,
            });
          }
        }
      }

      onSuccess(createdEntryId !== undefined ? { createdEntryId } : undefined);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!isEditingCollectionItem || !editingItem?.id) return;
    if (!window.confirm(t('forms.deleteConfirm'))) return;
    const itemId = Number(editingItem.id);
    setSubmitting(true);
    try {
      let createdEntryId: number | undefined;
      if (category === 'games') {
        await offlineDb.gameEntries.delete(itemId);
      } else {
        const bundle = await offlineDb.lookupBundles.get('current');
        if (bundle) {
          const other = { ...(bundle.otherCategories ?? {}) };
          const prevList = (other[category] ?? []) as Array<Record<string, unknown>>;
          other[category] = prevList.filter((x) => Number(x.id) !== itemId);
          await offlineDb.lookupBundles.put({ ...bundle, otherCategories: other });
        }
      }

      if (!navigator.onLine || itemId < 0) {
        if (itemId > 0) {
          await queueOrExecuteMutation('DELETE_COLLECTION_ITEM', { category, id: itemId });
        }
      } else {
        try {
          const res = await fetch(`/api/v1/collection/${category}/${itemId}`, {
            method: 'DELETE',
            signal: AbortSignal.timeout(5000),
          });
          if (!res.ok) throw new Error('Delete failed');
        } catch {
          await queueOrExecuteMutation('DELETE_COLLECTION_ITEM', { category, id: itemId });
        }
      }

      onSuccess(createdEntryId !== undefined ? { createdEntryId } : undefined);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4 backdrop-blur-sm overscroll-contain">
      <div className="flex max-h-[calc(100dvh-1rem)] sm:max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-5 pt-4 pb-3">
          <h3 className="flex items-center gap-2 text-lg font-semibold text-white">
            {isEditingCollectionItem ? (
              <Edit3 className="h-5 w-5 text-indigo-400" />
            ) : (
              <Plus className="h-5 w-5 text-indigo-400" />
            )}
            {isEditingCollectionItem ? t('forms.editCollectionItem') : t('forms.addCollectionItem')}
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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-400">{t('fields.category')}</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as CollectionCategory)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              >
                <option value="games">{t('categories.games')}</option>
                <option value="platforms">{t('categories.platforms')}</option>
                <option value="controllers">{t('categories.controllers')}</option>
                <option value="accessories">{t('categories.accessories')}</option>
                <option value="emulation-consoles">{t('categories.emulation-consoles')}</option>
                <option value="nfc-figures">{t('categories.nfc-figures')}</option>
                <option value="steelbooks">{t('categories.steelbooks')}</option>
                <option value="guides">{t('categories.guides')}</option>
                <option value="artbooks">{t('categories.artbooks')}</option>
              </select>
            </div>

            {['games', 'steelbooks', 'guides', 'artbooks', 'nfc-figures'].includes(
              category
            ) && (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-400">
                    {['artbooks', 'nfc-figures'].includes(category)
                      ? t('fields.linkedGame')
                      : t('fields.title')}
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={gameFilterText}
                      onChange={(e) => setGameFilterText(e.target.value)}
                      placeholder="🔍 Filtrar título..."
                      className="w-40 rounded-lg border border-slate-700 bg-slate-950 py-0.5 pl-2 pr-6 text-[11px] text-white"
                    />
                    {gameFilterText && (
                      <button
                        type="button"
                        onClick={() => setGameFilterText('')}
                        className="absolute top-1 right-1.5 text-slate-400 hover:text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
                <select
                  value={gameId}
                  onChange={(e) => setGameId(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                >
                  {visibleGameOptions.map((g) => {
                    const displayTitle = g.localizedTitles?.[locale] ?? g.title;
                    return (
                      <option key={g.id} value={g.id}>
                        {displayTitle} {g.shortCode ? `(${g.shortCode})` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}
          </div>

          {['emulation-consoles', 'nfc-figures', 'artbooks', 'accessories', 'controllers'].includes(
            category
          ) && (
            <div>
              <label className="block text-xs font-medium text-slate-400">{t('fields.title')}</label>
              <input
                type="text"
                required={['emulation-consoles', 'nfc-figures', 'artbooks'].includes(category)}
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              />
            </div>
          )}

          {category === 'nfc-figures' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-400">{t('fields.nfcType')}</label>
                <select
                  value={nfcTypeId}
                  onChange={(e) => setNfcTypeId(e.target.value ? Number(e.target.value) : '')}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                >
                  <option value="">--</option>
                  {lookups?.nfcFigureTypes.map((nt) => (
                    <option key={nt.id} value={nt.id}>
                      {nt.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400">{t('fields.nfcSeries')}</label>
                <select
                  value={nfcSeriesId}
                  onChange={(e) => setNfcSeriesId(e.target.value ? Number(e.target.value) : '')}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                >
                  <option value="">--</option>
                  {[...(lookups?.nfcFigureSeries ?? [])]
                    .sort((a, b) => collator.compare(a.name, b.name))
                    .map((ns) => (
                      <option key={ns.id} value={ns.id}>
                        {ns.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>
          )}

          {category === 'games' ? (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-400">{t('fields.platform')}</label>
                <select
                  value={platformId}
                  onChange={(e) => {
                    platformTouchedRef.current = true;
                    setPlatformId(e.target.value ? Number(e.target.value) : '');
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                >
                  <option value="">--</option>
                  {sortedPlatforms.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.abbreviation})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400">{t('fields.purchaseDate')}</label>
                  <input
                    type="date"
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400">{t('fields.price')}</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400">{t('fields.ownershipType')}</label>
                  <select
                    value={ownershipType}
                    onChange={(e) => {
                      const next = e.target.value as OwnershipType;
                      setOwnershipType(next);
                      if (next === 'digital' || next === 'subscription') {
                        setConditionId('');
                        if (!marketTouchedRef.current) {
                          setMarketId('');
                        }
                        const digitalOnly = sortedStores.filter((s) => Boolean(s.isDigital));
                        if (digitalOnly.length > 0 && !digitalOnly.some((s) => s.id === Number(storeId))) {
                          setStoreId(digitalOnly[0].id);
                        }
                      } else {
                        if (!conditionId && lookups?.conditions[0]?.id) {
                          setConditionId(lookups.conditions[0].id);
                        }
                        const currentStore = sortedStores.find((s) => s.id === Number(storeId));
                        if (currentStore?.isDigital && defaultStoreId) {
                          setStoreId(defaultStoreId);
                        }
                      }
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  >
                    {OWNERSHIP_TYPES.map((ot) => (
                      <option key={ot} value={ot}>
                        {t(`fields.ownershipTypes.${ot}`)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400">{t('fields.store')}</label>
                  <select
                    value={storeId}
                    onChange={(e) => {
                      const nextStoreId = e.target.value ? Number(e.target.value) : '';
                      setStoreId(nextStoreId);
                      if (nextStoreId && !platformTouchedRef.current) {
                        const selectedStore = sortedStores.find((s) => s.id === nextStoreId);
                        if (selectedStore && isPcDigitalStore(selectedStore.name)) {
                          const pcPlatform = sortedPlatforms.find(
                            (p) =>
                              p.abbreviation.trim().toUpperCase() === 'PC' ||
                              p.name.trim().toUpperCase() === 'PC'
                          );
                          if (pcPlatform) {
                            setPlatformId(pcPlatform.id);
                          }
                        }
                      }
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  >
                    <option value="">--</option>
                    {visibleStores.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400">{t('fields.market')}</label>
                  <select
                    value={marketId}
                    onChange={(e) => {
                      marketTouchedRef.current = true;
                      setMarketId(e.target.value ? Number(e.target.value) : '');
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  >
                    <option value="">--</option>
                    {lookups?.markets.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.code} ({locale === 'en' ? m.nameEn : m.nameEs})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400">{t('fields.condition')}</label>
                  <select
                    value={conditionId}
                    onChange={(e) => setConditionId(e.target.value ? Number(e.target.value) : '')}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  >
                    <option value="">--</option>
                    {lookups?.conditions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {locale === 'en' ? c.nameEn : c.nameEs}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {['platforms', 'controllers', 'accessories', 'steelbooks'].includes(category) && (
                  <div>
                    <label className="block text-xs font-medium text-slate-400">{t('fields.platform')}</label>
                    <select
                      value={platformId}
                      onChange={(e) => {
                        platformTouchedRef.current = true;
                        setPlatformId(e.target.value ? Number(e.target.value) : '');
                      }}
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                    >
                      <option value="">--</option>
                      {sortedPlatforms.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.abbreviation})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-400">{t('fields.purchaseDate')}</label>
                  <input
                    type="date"
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400">{t('fields.price')}</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400">{t('fields.store')}</label>
                  <select
                    value={storeId}
                    onChange={(e) => setStoreId(e.target.value ? Number(e.target.value) : '')}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  >
                    <option value="">--</option>
                    {visibleStores.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                {['platforms', 'controllers', 'accessories'].includes(category) && (
                  <div>
                    <label className="block text-xs font-medium text-slate-400">{t('fields.condition')}</label>
                    <select
                      value={conditionId}
                      onChange={(e) => setConditionId(e.target.value ? Number(e.target.value) : '')}
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                    >
                      <option value="">--</option>
                      {lookups?.conditions.map((c) => (
                        <option key={c.id} value={c.id}>
                          {locale === 'en' ? c.nameEn : c.nameEs}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </>
          )}

          {category === 'guides' && (
            <div>
              <label className="block text-xs font-medium text-slate-400">{t('fields.language')}</label>
              <input
                type="text"
                value={languageRaw}
                onChange={(e) => setLanguageRaw(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              />
            </div>
          )}

          <div className="flex flex-wrap gap-4 pt-1">
            {category === 'games' && (
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={isSpecialEdition}
                  onChange={(e) => setIsSpecialEdition(e.target.checked)}
                />
                {t('fields.specialEdition')}
              </label>
            )}
            {['games', 'nfc-figures'].includes(category) && (
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={isFamilyShared}
                  onChange={(e) => setIsFamilyShared(e.target.checked)}
                />
                {t('fields.familyShared')}
              </label>
            )}
            {['controllers', 'accessories'].includes(category) && (
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={includedWithConsole}
                  onChange={(e) => setIncludedWithConsole(e.target.checked)}
                />
                {t('fields.includedWithConsole')}
              </label>
            )}
            {category === 'steelbooks' && (
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={includedWithGame}
                  onChange={(e) => setIncludedWithGame(e.target.checked)}
                />
                {t('fields.includedWithGame')}
              </label>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400">{t('fields.itemImageUrl')}</label>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="text"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://..."
                className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              />
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) {
                    void handleUploadPhotoFile(f);
                  }
                }}
              />
              <button
                type="button"
                disabled={uploadingImage}
                onClick={() => fileInputRef.current?.click()}
                className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                <Camera className="h-4 w-4 text-indigo-400" />
                <span className="hidden sm:inline">
                  {uploadingImage ? t('fields.uploadingPhoto') : t('fields.uploadPhoto')}
                </span>
              </button>
              {imageUrl.trim() && (
                <GameCoverThumbnail
                  title={itemName || 'Item'}
                  coverUrl={imageUrl.trim()}
                  directUrl={true}
                  size="sm"
                  onClickZoom={(url, imgTitle) => setLightboxCover({ url, title: imgTitle })}
                  shape={
                    ['games', 'steelbooks', 'guides', 'artbooks'].includes(category)
                      ? 'portrait'
                      : 'square'
                  }
                />
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400">{t('fields.notes')}</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            />
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-slate-800 pt-4">
            {isEditingCollectionItem && editingItem?.id ? (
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
