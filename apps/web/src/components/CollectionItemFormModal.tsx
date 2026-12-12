import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Plus, Edit3, Globe, Calendar, Camera, Trash2 } from 'lucide-react';
import { GameCoverThumbnail } from './GameCoverThumbnail.js';
import {
  lookupGameFromWikipedia,
  type WikipediaGameMetadata,
} from '../utils/wikipediaLookup.js';
import type { CollectionCategory, OwnershipType } from '@videogames-db/shared';
import { OWNERSHIP_TYPES } from '@videogames-db/shared';
import {
  offlineDb,
  type CachedCatalogGame,
  type CachedLookupBundle,
  queueOrExecuteMutation,
} from '../db/offline-db.js';
import { useAppData } from '../context/AppDataContext.js';

interface CollectionItemFormModalProps {
  isOpen: boolean;
  mode: 'collection-item' | 'catalog-game' | 'game-override';
  initialCategory?: CollectionCategory | 'wishlist';
  preselectedGame?: CachedCatalogGame | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  editingItem?: any | null;
  lookups: CachedLookupBundle | null;
  catalogGames: CachedCatalogGame[];
  onClose: () => void;
  onSuccess: (result?: { createdCatalogGame?: CachedCatalogGame }) => void;
}

export const CollectionItemFormModal: React.FC<CollectionItemFormModalProps> = ({
  isOpen,
  mode,
  initialCategory = 'games',
  preselectedGame,
  editingItem,
  lookups,
  catalogGames,
  onClose,
  onSuccess,
}) => {
  const { t, i18n } = useTranslation();
  const { appOptions } = useAppData();
  const locale = i18n.language === 'en' ? 'en' : 'es';
  const isEditingCollectionItem = mode === 'collection-item' && Boolean(editingItem && editingItem.id);
  const collator = useMemo(
    () => new Intl.Collator(locale, { sensitivity: 'base' }),
    [locale]
  );

  const sortedCatalogGames = useMemo(() => {
    return [...catalogGames].sort((a, b) => {
      const titleA = a.localizedTitles?.[locale] ?? a.title;
      const titleB = b.localizedTitles?.[locale] ?? b.title;
      return collator.compare(titleA, titleB);
    });
  }, [catalogGames, locale, collator]);

  const sortedStores = useMemo(() => {
    return [...(lookups?.stores ?? [])].sort((a, b) => collator.compare(a.name, b.name));
  }, [lookups?.stores, collator]);

  const sortedSeries = useMemo(() => {
    return [...(lookups?.series ?? [])].sort((a, b) => collator.compare(a.name, b.name));
  }, [lookups?.series, collator]);

  const sortedPlatforms = useMemo(() => {
    return [...(lookups?.platforms ?? [])].sort((a, b) => collator.compare(a.name, b.name));
  }, [lookups?.platforms, collator]);

  const sortedGenres = useMemo(() => {
    return [...(lookups?.genres ?? [])].sort((a, b) => {
      const nameA = locale === 'en' ? a.nameEn : a.nameEs;
      const nameB = locale === 'en' ? b.nameEn : b.nameEs;
      return nameA.localeCompare(nameB, locale, { sensitivity: 'base' });
    });
  }, [lookups?.genres, locale]);

  const [category, setCategory] = useState<CollectionCategory | 'wishlist'>(initialCategory);
  const [gameId, setGameId] = useState<number>(
    preselectedGame?.id ?? sortedCatalogGames[0]?.id ?? 1
  );
  const [platformId, setPlatformId] = useState<number | ''>(
    preselectedGame?.originalPlatformId ?? lookups?.platforms[0]?.id ?? ''
  );
  const [purchaseDate, setPurchaseDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [price, setPrice] = useState<string>('0');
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

  const isDigitalOwnership =
    category === 'games' &&
    (ownershipType === 'digital' || ownershipType === 'subscription');

  const visibleStores = useMemo(() => {
    if (!isDigitalOwnership) return sortedStores;
    const digitalOnly = sortedStores.filter((s) => Boolean(s.isDigital));
    return digitalOnly.length > 0 ? digitalOnly : sortedStores;
  }, [sortedStores, isDigitalOwnership]);
  const [languageRaw, setLanguageRaw] = useState('español');
  const [nfcTypeId, setNfcTypeId] = useState<number | ''>('');
  const [nfcSeriesId, setNfcSeriesId] = useState<number | ''>('');
  const [itemName, setItemName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [notes, setNotes] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [gameFilterText, setGameFilterText] = useState('');

  // Catalog Game / Override state (including 3 regional release dates: JP, US, EU + Bilingual titles)
  const [title, setTitle] = useState(preselectedGame?.title ?? '');
  const [titleEs, setTitleEs] = useState(preselectedGame?.localizedTitles?.es ?? '');
  const [titleEn, setTitleEn] = useState(preselectedGame?.localizedTitles?.en ?? '');
  const [titleJa, setTitleJa] = useState(preselectedGame?.localizedTitles?.ja ?? '');
  const [shortCode, setShortCode] = useState(preselectedGame?.shortCode ?? '');
  const [genreId, setGenreId] = useState<number | ''>(preselectedGame?.genreId ?? '');
  const [seriesId, setSeriesId] = useState<number | ''>(preselectedGame?.seriesId ?? '');
  const [companyId, setCompanyId] = useState<number | ''>(preselectedGame?.companyId ?? '');
  const [developerId, setDeveloperId] = useState<number | ''>(preselectedGame?.developerId ?? '');
  const [releaseDateJp, setReleaseDateJp] = useState(preselectedGame?.releaseDateJp ?? '');
  const [releaseDateUs, setReleaseDateUs] = useState(preselectedGame?.releaseDateUs ?? '');
  const [releaseDateEu, setReleaseDateEu] = useState(preselectedGame?.releaseDateEu ?? '');
  const [coverUrl, setCoverUrl] = useState(preselectedGame?.coverUrl ?? '');
  const [coverCandidates, setCoverCandidates] = useState<
    Array<{ source: string; label: string; url: string }>
  >([]);
  const [searchingCovers, setSearchingCovers] = useState(false);
  const [hasSearchedCovers, setHasSearchedCovers] = useState(false);
  const [isPrivateCatalog, setIsPrivateCatalog] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [wikiLoading, setWikiLoading] = useState(false);
  const [wikiStatusMsg, setWikiStatusMsg] = useState<string | null>(null);
  const [pendingWikiData, setPendingWikiData] = useState<WikipediaGameMetadata | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setCategory(initialCategory);
    setWikiStatusMsg(null);
    setPendingWikiData(null);
    if (editingItem && (editingItem.id || editingItem.__isDuplicate) && mode === 'collection-item') {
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
      const nextOwnership: OwnershipType = editingItem?.ownershipType ?? appOptions.defaultOwnershipType;
      setOwnershipType(nextOwnership);
      setConditionId(
        nextOwnership === 'digital' || nextOwnership === 'subscription'
          ? ''
          : (editingItem?.conditionId ?? lookups?.conditions[0]?.id ?? '')
      );
      setTitle(preselectedGame.title);
      setTitleEs(preselectedGame.localizedTitles?.es ?? preselectedGame.title);
      setTitleEn(preselectedGame.localizedTitles?.en ?? preselectedGame.title);
      setTitleJa(preselectedGame.localizedTitles?.ja ?? '');
      setShortCode(preselectedGame.shortCode ?? '');
      setGenreId(preselectedGame.genreId ?? '');
      setSeriesId(preselectedGame.seriesId ?? '');
      setCompanyId(preselectedGame.companyId ?? '');
      setDeveloperId(preselectedGame.developerId ?? '');
      setReleaseDateJp(preselectedGame.releaseDateJp ?? '');
      setReleaseDateUs(preselectedGame.releaseDateUs ?? '');
      setReleaseDateEu(preselectedGame.releaseDateEu ?? '');
      setCoverUrl(preselectedGame.coverUrl ?? '');
      setPrice(
        editingItem?.price !== undefined && editingItem?.price !== null
          ? String(editingItem.price)
          : '0'
      );
      setNotes(editingItem?.notes ?? '');
      setBarcode(editingItem?.barcode ?? '');
      setImageUrl(editingItem?.imageUrl ?? '');
      setCoverCandidates([]);
      setHasSearchedCovers(false);
    } else if (sortedCatalogGames.length > 0) {
      setGameId(sortedCatalogGames[0].id);
      setCompanyId('');
      setDeveloperId('');
      setPlatformId(editingItem?.platformId ?? '');
      setStoreId(editingItem?.storeId ?? defaultStoreId);
      setMarketId(editingItem?.marketId ?? defaultMarketId);
      const nextOwnership: OwnershipType = editingItem?.ownershipType ?? appOptions.defaultOwnershipType;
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
      setCoverUrl('');
      setCoverCandidates([]);
      setHasSearchedCovers(false);
    }
  }, [
    initialCategory,
    preselectedGame,
    editingItem,
    mode,
    isOpen,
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

      const res = await fetch('/api/v1/covers/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageData: dataUrl }),
      });
      if (!res.ok) throw new Error('Upload failed');
      const data = (await res.json()) as { url?: string };
      if (data.url) {
        setImageUrl(data.url);
      }
    } finally {
      setUploadingImage(false);
    }
  };

  const applyWikiMetadata = (meta: WikipediaGameMetadata, overwrite: boolean) => {
    const pickStr = (cur: string, next: string | null) =>
      next && (overwrite || !cur.trim()) ? next : cur;
    const pickNum = (cur: number | '', next: number | null) =>
      next && (overwrite || !cur) ? next : cur;

    const officialTitle = meta.titleEn ?? (locale === 'es' ? meta.titleEs : null);
    if (officialTitle && (overwrite || !title.trim())) {
      setTitle(officialTitle);
    }
    setTitleEn(pickStr(titleEn, meta.titleEn));
    setTitleEs(pickStr(titleEs, meta.titleEs));
    setTitleJa(pickStr(titleJa, meta.titleJa));
    setReleaseDateJp(pickStr(releaseDateJp, meta.releaseDateJp));
    setReleaseDateUs(pickStr(releaseDateUs, meta.releaseDateUs));
    setReleaseDateEu(pickStr(releaseDateEu, meta.releaseDateEu));
    setPlatformId(pickNum(platformId, meta.platformId));
    setGenreId(pickNum(genreId, meta.genreId));
    setSeriesId(pickNum(seriesId, meta.seriesId));
    setDeveloperId(pickNum(developerId, meta.developerId));
    setCompanyId(pickNum(companyId, meta.companyId));
    setPendingWikiData(null);
    setWikiStatusMsg(t('fields.wikiFilled', { title: meta.sourceTitle }));
  };

  const handleLookupWikipedia = async () => {
    const query = (title || titleEn || titleEs).trim();
    if (!query) return;
    setWikiLoading(true);
    setWikiStatusMsg(null);
    setPendingWikiData(null);
    try {
      const meta = await lookupGameFromWikipedia(query, lookups);
      if (!meta) {
        setWikiStatusMsg(t('fields.wikiNotFound'));
        return;
      }

      const hasConflict = Boolean(
        (meta.titleEn && titleEn.trim() && titleEn.trim() !== meta.titleEn) ||
          (meta.titleEs && titleEs.trim() && titleEs.trim() !== meta.titleEs) ||
          (meta.titleJa && titleJa.trim() && titleJa.trim() !== meta.titleJa) ||
          (meta.releaseDateJp && releaseDateJp && releaseDateJp !== meta.releaseDateJp) ||
          (meta.releaseDateUs && releaseDateUs && releaseDateUs !== meta.releaseDateUs) ||
          (meta.releaseDateEu && releaseDateEu && releaseDateEu !== meta.releaseDateEu) ||
          (meta.platformId && platformId && Number(platformId) !== meta.platformId) ||
          (meta.genreId && genreId && Number(genreId) !== meta.genreId) ||
          (meta.seriesId && seriesId && Number(seriesId) !== meta.seriesId) ||
          (meta.developerId && developerId && Number(developerId) !== meta.developerId) ||
          (meta.companyId && companyId && Number(companyId) !== meta.companyId)
      );

      if (hasConflict) {
        setPendingWikiData(meta);
      } else {
        applyWikiMetadata(meta, false);
      }
    } catch {
      setWikiStatusMsg(t('fields.wikiNotFound'));
    } finally {
      setWikiLoading(false);
    }
  };

  if (!isOpen) return null;

  const searchWikipediaClientFallback = async (
    searchTitle: string
  ): Promise<Array<{ source: string; label: string; url: string }>> => {
    const langs: Array<'en' | 'es'> = ['en', 'es'];
    const lists = await Promise.all(
      langs.map(async (lang) => {
        try {
          const suffix = lang === 'es' ? 'videojuego' : 'video game';
          const api = `https://${lang}.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
            `${searchTitle} ${suffix}`
          )}&gsrlimit=5&prop=pageimages&piprop=thumbnail&pilicense=any&pithumbsize=800&format=json&origin=*`;
          const res = await fetch(api, { signal: AbortSignal.timeout(4500) });
          if (!res.ok) return [];
          const data = (await res.json()) as {
            query?: {
              pages?: Record<
                string,
                { title: string; index?: number; thumbnail?: { source?: string } }
              >;
            };
          };
          return Object.values(data.query?.pages ?? {})
            .sort((a, b) => (a.index ?? 99) - (b.index ?? 99))
            .filter((p) => Boolean(p.thumbnail?.source))
            .map((p) => ({
              source: `wikipedia-${lang}`,
              label: `Wikipedia ${lang.toUpperCase()} (${p.title})`,
              url: p.thumbnail!.source!,
            }));
        } catch {
          return [];
        }
      })
    );
    return lists.flat();
  };

  const handleFindCoverCandidates = async () => {
    const searchTitle = (title || titleEn || titleEs).trim();
    if (!searchTitle) return;
    setSearchingCovers(true);
    setHasSearchedCovers(true);
    try {
      const selectedPlat = lookups?.platforms.find((p) => p.id === Number(platformId));
      const params = new URLSearchParams({ q: searchTitle });
      if (selectedPlat?.abbreviation) params.set('platform', selectedPlat.abbreviation);
      let cands: Array<{ source: string; label: string; url: string }> = [];
      try {
        const res = await fetch(`/api/v1/metadata/covers/search?${params.toString()}`, {
          signal: AbortSignal.timeout(4500),
        });
        if (res.ok) {
          const data = await res.json();
          cands = data.candidates ?? [];
        }
      } catch {
        // API unreachable (e.g. away from home server) — fall back to direct CORS-enabled search
      }
      if (cands.length === 0) {
        cands = await searchWikipediaClientFallback(searchTitle);
      }
      setCoverCandidates(cands);
      if (cands.length > 0 && !coverUrl) {
        setCoverUrl(cands[0].url);
      }
    } finally {
      setSearchingCovers(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      let createdCatalogGame: CachedCatalogGame | undefined;

      if (mode === 'catalog-game') {
        const catalogPayload = {
          title,
          localizedTitles: {
            es: titleEs || title,
            en: titleEn || title,
            ...(titleJa ? { ja: titleJa } : {}),
          },
          shortCode: shortCode || null,
          originalPlatformId: platformId ? Number(platformId) : null,
          genreId: genreId ? Number(genreId) : null,
          seriesId: seriesId ? Number(seriesId) : null,
          companyId: companyId ? Number(companyId) : null,
          developerId: developerId ? Number(developerId) : null,
          releaseDateJp: releaseDateJp || null,
          releaseDateUs: releaseDateUs || null,
          releaseDateEu: releaseDateEu || null,
          coverUrl: coverUrl.trim() || null,
          isPrivate: isPrivateCatalog,
        };
        const queueOfflineCatalogGame = async () => {
          await queueOrExecuteMutation('CREATE_CATALOG_GAME', catalogPayload);
          const tempId = Number((catalogPayload as { tempId?: number }).tempId ?? -Date.now());
          createdCatalogGame = {
            id: tempId,
            title,
            canonicalTitle: title,
            localizedTitles: catalogPayload.localizedTitles,
            shortCode: catalogPayload.shortCode,
            originalPlatformId: catalogPayload.originalPlatformId,
            genreId: catalogPayload.genreId,
            releaseDateJp: catalogPayload.releaseDateJp,
            releaseDateUs: catalogPayload.releaseDateUs,
            releaseDateEu: catalogPayload.releaseDateEu,
            companyId: catalogPayload.companyId,
            developerId: catalogPayload.developerId,
            seriesId: catalogPayload.seriesId,
            igdbId: null,
            coverUrl: catalogPayload.coverUrl,
          };
        };
        if (!navigator.onLine) {
          await queueOfflineCatalogGame();
        } else {
          try {
            const res = await fetch('/api/v1/catalog/games', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(catalogPayload),
              signal: AbortSignal.timeout(5000),
            });
            if (!res.ok) throw new Error('Create catalog game failed');
            const created = await res.json();
            if (created?.id) {
              createdCatalogGame = {
                ...created,
                canonicalTitle: created.canonicalTitle ?? created.title ?? title,
              };
              await offlineDb.catalogGames.put(createdCatalogGame!);
            }
          } catch {
            await queueOfflineCatalogGame();
          }
        }
      } else if (mode === 'game-override' && preselectedGame) {
        const cleanCover = coverUrl.trim() || null;
        const overridePayload = {
          title: title || null,
          localizedTitles: {
            ...(titleEs ? { es: titleEs } : {}),
            ...(titleEn ? { en: titleEn } : {}),
            ...(titleJa ? { ja: titleJa } : {}),
          },
          shortCode: shortCode || null,
          coverUrl: cleanCover,
          originalPlatformId: platformId ? Number(platformId) : null,
          genreId: genreId ? Number(genreId) : null,
          seriesId: seriesId ? Number(seriesId) : null,
          companyId: companyId ? Number(companyId) : null,
          developerId: developerId ? Number(developerId) : null,
          releaseDateJp: releaseDateJp || null,
          releaseDateUs: releaseDateUs || null,
          releaseDateEu: releaseDateEu || null,
        };
        await offlineDb.catalogGames.update(preselectedGame.id, {
          ...(title ? { title } : {}),
          localizedTitles: {
            ...preselectedGame.localizedTitles,
            ...overridePayload.localizedTitles,
          },
          shortCode: overridePayload.shortCode,
          originalPlatformId: overridePayload.originalPlatformId,
          genreId: overridePayload.genreId,
          seriesId: overridePayload.seriesId,
          companyId: overridePayload.companyId,
          developerId: overridePayload.developerId,
          releaseDateJp: overridePayload.releaseDateJp,
          releaseDateUs: overridePayload.releaseDateUs,
          releaseDateEu: overridePayload.releaseDateEu,
          coverUrl: cleanCover,
          hasUserOverride: true,
        });
        if (!navigator.onLine) {
          await queueOrExecuteMutation('UPDATE_GAME_OVERRIDE', {
            gameId: preselectedGame.id,
            ...overridePayload,
          });
        } else {
          try {
            const res = await fetch(`/api/v1/catalog/games/${preselectedGame.id}/override`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(overridePayload),
              signal: AbortSignal.timeout(5000),
            });
            if (!res.ok) throw new Error('Override failed');
          } catch {
            await queueOrExecuteMutation('UPDATE_GAME_OVERRIDE', {
              gameId: preselectedGame.id,
              ...overridePayload,
            });
          }
        }
      } else if (category === 'games') {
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
          await offlineDb.gameEntries.put({
            id: entryId,
            ...payload,
          });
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
          await queueOrExecuteMutation('CREATE_GAME_ENTRY', payload);
        } else {
          try {
            const res = await fetch('/api/v1/collection/games', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
              signal: AbortSignal.timeout(5000),
            });
            if (!res.ok) throw new Error('POST failed');
          } catch {
            await queueOrExecuteMutation('CREATE_GAME_ENTRY', payload);
          }
        }
      } else {
        const itemId = isEditingCollectionItem && editingItem?.id ? Number(editingItem.id) : null;
        const itemPayload = {
          gameId: gameId ? Number(gameId) : null,
          platformId: platformId ? Number(platformId) : null,
          typeId: nfcTypeId ? Number(nfcTypeId) : null,
          seriesId: nfcSeriesId ? Number(nfcSeriesId) : null,
          ...(category === 'emulation-consoles' || category === 'nfc-figures' || category === 'wishlist'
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

      onSuccess(createdCatalogGame ? { createdCatalogGame } : undefined);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (mode === 'game-override' && preselectedGame && appOptions.allowCatalogDelete) {
      if (!window.confirm(t('forms.deleteCatalogConfirm'))) return;
      const gId = Number(preselectedGame.id);
      setSubmitting(true);
      try {
        if (!navigator.onLine || gId < 0) {
          await offlineDb.catalogGames.delete(gId);
          if (gId > 0) {
            await queueOrExecuteMutation('DELETE_CATALOG_GAME', { id: gId });
          }
        } else {
          try {
            const res = await fetch(`/api/v1/catalog/games/${gId}`, {
              method: 'DELETE',
              signal: AbortSignal.timeout(5000),
            });
            if (res.status === 409) {
              window.alert(t('forms.deleteInUseError'));
              return;
            }
            if (!res.ok) throw new Error('Delete failed');
            await offlineDb.catalogGames.delete(gId);
          } catch {
            await offlineDb.catalogGames.delete(gId);
            await queueOrExecuteMutation('DELETE_CATALOG_GAME', { id: gId });
          }
        }
        onSuccess();
        onClose();
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!isEditingCollectionItem || !editingItem?.id) return;
    if (!window.confirm(t('forms.deleteConfirm'))) return;
    const itemId = Number(editingItem.id);
    setSubmitting(true);
    try {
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

      onSuccess();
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
            {isEditingCollectionItem || mode === 'game-override' ? (
              <Edit3 className="h-5 w-5 text-indigo-400" />
            ) : (
              <Plus className="h-5 w-5 text-indigo-400" />
            )}
            {mode === 'catalog-game'
              ? t('forms.addCatalogGame')
              : mode === 'game-override'
              ? t('forms.customizeOverride')
              : isEditingCollectionItem
              ? t('forms.editCollectionItem')
              : t('forms.addCollectionItem')}
          </h3>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-3.5 text-sm">
          {mode === 'catalog-game' || mode === 'game-override' ? (
            <>
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-400">{t('fields.title')}</label>
                  <button
                    type="button"
                    disabled={wikiLoading || !(title || titleEn || titleEs).trim()}
                    onClick={handleLookupWikipedia}
                    className="rounded-lg border border-indigo-500/40 bg-indigo-600/20 px-2.5 py-1 text-[11px] font-semibold text-indigo-200 hover:bg-indigo-600 hover:text-white disabled:opacity-40"
                  >
                    {wikiLoading ? t('fields.wikiFilling') : t('fields.wikiFillBtn')}
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                />
                {wikiStatusMsg && (
                  <p className="mt-1.5 text-[11px] text-slate-400">{wikiStatusMsg}</p>
                )}
                {pendingWikiData && (
                  <div className="mt-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                    <p className="font-medium">
                      {t('fields.wikiOverwriteWarning', { title: pendingWikiData.sourceTitle })}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => applyWikiMetadata(pendingWikiData, false)}
                        className="rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500"
                      >
                        {t('fields.wikiFillEmptyOnly')}
                      </button>
                      <button
                        type="button"
                        onClick={() => applyWikiMetadata(pendingWikiData, true)}
                        className="rounded-lg bg-amber-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-amber-500"
                      >
                        {t('fields.wikiOverwriteAll')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingWikiData(null)}
                        className="rounded-lg border border-slate-700 px-3 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-800"
                      >
                        {t('forms.cancel')}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                {(locale === 'en'
                  ? [
                      {
                        key: 'en',
                        label: t('forms.titleEn'),
                        value: titleEn,
                        onChange: setTitleEn,
                      },
                      {
                        key: 'es',
                        label: t('forms.titleEs'),
                        value: titleEs,
                        onChange: setTitleEs,
                      },
                      {
                        key: 'ja',
                        label: t('forms.titleJa'),
                        value: titleJa,
                        onChange: setTitleJa,
                      },
                    ]
                  : [
                      {
                        key: 'es',
                        label: t('forms.titleEs'),
                        value: titleEs,
                        onChange: setTitleEs,
                      },
                      {
                        key: 'en',
                        label: t('forms.titleEn'),
                        value: titleEn,
                        onChange: setTitleEn,
                      },
                      {
                        key: 'ja',
                        label: t('forms.titleJa'),
                        value: titleJa,
                        onChange: setTitleJa,
                      },
                    ]
                ).map((field) => (
                  <div key={field.key}>
                    <label className="flex items-center gap-1 text-xs font-medium text-indigo-300">
                      <Globe className="h-3.5 w-3.5" /> {field.label}
                    </label>
                    <input
                      type="text"
                      value={field.value}
                      onChange={(e) => field.onChange(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                {(locale === 'en'
                  ? [
                      {
                        key: 'us',
                        label: t('fields.releaseDateUs'),
                        value: releaseDateUs,
                        onChange: setReleaseDateUs,
                      },
                      {
                        key: 'eu',
                        label: t('fields.releaseDateEu'),
                        value: releaseDateEu,
                        onChange: setReleaseDateEu,
                      },
                      {
                        key: 'jp',
                        label: t('fields.releaseDateJp'),
                        value: releaseDateJp,
                        onChange: setReleaseDateJp,
                      },
                    ]
                  : [
                      {
                        key: 'eu',
                        label: t('fields.releaseDateEu'),
                        value: releaseDateEu,
                        onChange: setReleaseDateEu,
                      },
                      {
                        key: 'us',
                        label: t('fields.releaseDateUs'),
                        value: releaseDateUs,
                        onChange: setReleaseDateUs,
                      },
                      {
                        key: 'jp',
                        label: t('fields.releaseDateJp'),
                        value: releaseDateJp,
                        onChange: setReleaseDateJp,
                      },
                    ]
                ).map((field) => (
                  <div key={field.key}>
                    <label className="flex items-center gap-1 text-xs font-medium text-emerald-300">
                      <Calendar className="h-3.5 w-3.5" /> {field.label}
                    </label>
                    <input
                      type="date"
                      value={field.value}
                      onChange={(e) => field.onChange(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400">{t('fields.shortCode')}</label>
                  <input
                    type="text"
                    value={shortCode}
                    onChange={(e) => setShortCode(e.target.value)}
                    placeholder="D2:LoD, LAN..."
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400">{t('fields.originalPlatform')}</label>
                  <select
                    value={platformId}
                    onChange={(e) => setPlatformId(e.target.value ? Number(e.target.value) : '')}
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
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400">{t('fields.genre')}</label>
                  <select
                    value={genreId}
                    onChange={(e) => setGenreId(e.target.value ? Number(e.target.value) : '')}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  >
                    <option value="">--</option>
                    {sortedGenres.map((g) => (
                      <option key={g.id} value={g.id}>
                        {locale === 'en' ? g.nameEn : g.nameEs} ({g.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400">{t('fields.series')}</label>
                  <select
                    value={seriesId}
                    onChange={(e) => setSeriesId(e.target.value ? Number(e.target.value) : '')}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  >
                    <option value="">--</option>
                    {sortedSeries.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-400">
                    {t('fields.developer')}
                  </label>
                  <select
                    value={developerId}
                    onChange={(e) => setDeveloperId(e.target.value ? Number(e.target.value) : '')}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  >
                    <option value="">--</option>
                    {[...(lookups?.developers ?? [])]
                      .sort((a, b) => a.name.localeCompare(b.name, locale, { sensitivity: 'base' }))
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400">
                    {t('fields.publisher')}
                  </label>
                  <select
                    value={companyId}
                    onChange={(e) => setCompanyId(e.target.value ? Number(e.target.value) : '')}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                  >
                    <option value="">--</option>
                    {[...(lookups?.companies ?? [])]
                      .sort((a, b) => a.name.localeCompare(b.name, locale, { sensitivity: 'base' }))
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {/* Cover Art URL & Multi-Source Automatic Cover Finder */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2.5">
                <div className="flex items-center gap-3">
                  <GameCoverThumbnail
                    gameId={preselectedGame?.id}
                    title={title || 'Game'}
                    coverUrl={coverUrl || null}
                    platformAbbreviation={
                      lookups?.platforms.find((p) => p.id === Number(platformId))?.abbreviation
                    }
                    size="md"
                    directUrl={true}
                  />
                  <div className="flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="block text-xs font-medium text-slate-300">
                        {t('fields.coverUrl')}
                      </label>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(title || titleEn || titleEs).trim() && (
                          <a
                            href={`https://www.google.com/search?tbm=isch&q=${encodeURIComponent(
                              `${(title || titleEn || titleEs).trim()} cover imdb`
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700 hover:text-white"
                          >
                            {t('fields.googleImdbSearchBtn')}
                          </a>
                        )}
                        <button
                          type="button"
                          disabled={searchingCovers || !(title || titleEn || titleEs).trim()}
                          onClick={handleFindCoverCandidates}
                          className="rounded-lg bg-indigo-600/30 border border-indigo-500/40 px-2.5 py-1 text-[11px] font-semibold text-indigo-200 hover:bg-indigo-600 hover:text-white disabled:opacity-40"
                        >
                          {searchingCovers ? t('fields.searchingCovers') : t('fields.findCoverBtn')}
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={coverUrl}
                      onChange={(e) => setCoverUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                </div>

                {coverCandidates.length > 0 && (
                  <div className="flex items-center gap-2 overflow-x-auto pt-1 pb-1">
                    {coverCandidates.map((cand, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setCoverUrl(cand.url)}
                        title={cand.label}
                        className={`shrink-0 overflow-hidden rounded-lg border-2 transition ${
                          coverUrl === cand.url
                            ? 'border-indigo-400 ring-2 ring-indigo-500/40'
                            : 'border-slate-700 opacity-75 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={cand.url}
                          alt={cand.label}
                          className="h-16 w-12 object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}

                {hasSearchedCovers && !searchingCovers && coverCandidates.length === 0 && (
                  <div className="text-[11px] text-amber-300">{t('fields.noCoversFound')}</div>
                )}
              </div>

              {mode === 'catalog-game' && (
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={isPrivateCatalog}
                    onChange={(e) => setIsPrivateCatalog(e.target.checked)}
                    className="rounded border-slate-700"
                  />
                  {t('forms.privateCatalogEntry')}
                </label>
              )}
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-400">
                    {t('fields.category')}
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as CollectionCategory | 'wishlist')}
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
                    <option value="wishlist">{t('categories.wishlist')}</option>
                  </select>
                </div>

                {['games', 'steelbooks', 'guides', 'artbooks', 'nfc-figures', 'wishlist'].includes(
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
                          className="w-40 rounded-lg border border-slate-700 bg-slate-950 pl-2 pr-6 py-0.5 text-[11px] text-white"
                        />
                        {gameFilterText && (
                          <button
                            type="button"
                            onClick={() => setGameFilterText('')}
                            className="absolute right-1.5 top-1 text-slate-400 hover:text-white"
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
                    <label className="block text-xs font-medium text-slate-400">
                      {t('fields.nfcType')}
                    </label>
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
                    <label className="block text-xs font-medium text-slate-400">
                      {t('fields.nfcSeries')}
                    </label>
                    <select
                      value={nfcSeriesId}
                      onChange={(e) => setNfcSeriesId(e.target.value ? Number(e.target.value) : '')}
                      className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                    >
                      <option value="">--</option>
                      {[...(lookups?.nfcFigureSeries ?? [])]
                        .sort((a, b) => a.name.localeCompare(b.name, locale, { sensitivity: 'base' }))
                        .map((ns) => (
                          <option key={ns.id} value={ns.id}>
                            {ns.name}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {['games', 'platforms', 'controllers', 'accessories', 'steelbooks', 'wishlist'].includes(
                  category
                ) && (
                  <div>
                    <label className="block text-xs font-medium text-slate-400">{t('fields.platform')}</label>
                    <select
                      value={platformId}
                      onChange={(e) => setPlatformId(e.target.value ? Number(e.target.value) : '')}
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

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
                {['games', 'wishlist'].includes(category) && (
                  <div>
                    <label className="block text-xs font-medium text-slate-400">{t('fields.market')}</label>
                    <select
                      value={marketId}
                      onChange={(e) => setMarketId(e.target.value ? Number(e.target.value) : '')}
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
                )}
                {['games', 'platforms', 'controllers', 'accessories'].includes(category) && (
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

              {category === 'games' && (
                <div>
                  <label className="block text-xs font-medium text-slate-400">
                    {t('fields.ownershipType')}
                  </label>
                  <select
                    value={ownershipType}
                    onChange={(e) => {
                      const next = e.target.value as OwnershipType;
                      setOwnershipType(next);
                      if (next === 'digital' || next === 'subscription') {
                        setConditionId('');
                        const digitalOnly = sortedStores.filter((s) => Boolean(s.isDigital));
                        if (
                          digitalOnly.length > 0 &&
                          !digitalOnly.some((s) => s.id === Number(storeId))
                        ) {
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
                <label className="block text-xs font-medium text-slate-400">
                  {t('fields.itemImageUrl')}
                </label>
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
                      title={itemName || title || 'Item'}
                      coverUrl={imageUrl.trim()}
                      directUrl={true}
                      size="sm"
                      shape={['games', 'steelbooks', 'guides', 'artbooks'].includes(category) ? 'portrait' : 'square'}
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
            </>
          )}

          <div className="flex items-center justify-between gap-2 border-t border-slate-800 pt-4">
            {(isEditingCollectionItem && editingItem?.id) ||
            (mode === 'game-override' && preselectedGame && appOptions.allowCatalogDelete) ? (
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
