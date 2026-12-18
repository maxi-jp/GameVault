import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Plus, Edit3, Globe, Calendar, Trash2 } from 'lucide-react';
import { GameCoverThumbnail } from '../GameCoverThumbnail.js';
import {
  lookupGameFromWikipedia,
  type WikipediaGameMetadata,
} from '../../utils/wikipediaLookup.js';
import {
  offlineDb,
  type CachedCatalogGame,
  type CachedLookupBundle,
  queueOrExecuteMutation,
} from '../../db/offline-db.js';
import { useAppData } from '../../context/AppDataContext.js';

export interface CatalogGameFormModalProps {
  mode: 'catalog-game' | 'game-override';
  preselectedGame?: CachedCatalogGame | null;
  initialTitle?: string;
  lookups: CachedLookupBundle | null;
  onClose: () => void;
  onSuccess: (result?: { createdCatalogGame?: CachedCatalogGame }) => void;
}

async function searchWikipediaClientFallback(
  searchTitle: string
): Promise<Array<{ source: string; label: string; url: string }>> {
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
}

export const CatalogGameFormModal: React.FC<CatalogGameFormModalProps> = ({
  mode,
  preselectedGame,
  initialTitle,
  lookups,
  onClose,
  onSuccess,
}) => {
  const { t, i18n } = useTranslation();
  const { appOptions, setLightboxCover } = useAppData();
  const locale = i18n.language === 'en' ? 'en' : 'es';
  const collator = useMemo(() => new Intl.Collator(locale, { sensitivity: 'base' }), [locale]);

  const sortedSeries = useMemo(
    () => [...(lookups?.series ?? [])].sort((a, b) => collator.compare(a.name, b.name)),
    [lookups?.series, collator]
  );
  const sortedPlatforms = useMemo(
    () => [...(lookups?.platforms ?? [])].sort((a, b) => collator.compare(a.name, b.name)),
    [lookups?.platforms, collator]
  );
  const sortedGenres = useMemo(
    () =>
      [...(lookups?.genres ?? [])].sort((a, b) =>
        collator.compare(locale === 'en' ? a.nameEn : a.nameEs, locale === 'en' ? b.nameEn : b.nameEs)
      ),
    [lookups?.genres, locale, collator]
  );
  const sortedDevelopers = useMemo(
    () => [...(lookups?.developers ?? [])].sort((a, b) => collator.compare(a.name, b.name)),
    [lookups?.developers, collator]
  );
  const sortedCompanies = useMemo(
    () => [...(lookups?.companies ?? [])].sort((a, b) => collator.compare(a.name, b.name)),
    [lookups?.companies, collator]
  );

  const [title, setTitle] = useState(preselectedGame?.title ?? initialTitle?.trim() ?? '');
  const [titleEs, setTitleEs] = useState(preselectedGame?.localizedTitles?.es ?? '');
  const [titleEn, setTitleEn] = useState(preselectedGame?.localizedTitles?.en ?? '');
  const [titleJa, setTitleJa] = useState(preselectedGame?.localizedTitles?.ja ?? '');
  const [shortCode, setShortCode] = useState(preselectedGame?.shortCode ?? '');
  const [platformId, setPlatformId] = useState<number | ''>(
    preselectedGame?.originalPlatformId ?? ''
  );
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
  const [wikiLoading, setWikiLoading] = useState(false);
  const [wikiStatusMsg, setWikiStatusMsg] = useState<string | null>(null);
  const [pendingWikiData, setPendingWikiData] = useState<WikipediaGameMetadata | null>(null);

  useEffect(() => {
    setWikiStatusMsg(null);
    setPendingWikiData(null);
    setCoverCandidates([]);
    setHasSearchedCovers(false);
    if (preselectedGame) {
      setTitle(preselectedGame.title);
      setTitleEs(preselectedGame.localizedTitles?.es ?? preselectedGame.title);
      setTitleEn(preselectedGame.localizedTitles?.en ?? preselectedGame.title);
      setTitleJa(preselectedGame.localizedTitles?.ja ?? '');
      setShortCode(preselectedGame.shortCode ?? '');
      setPlatformId(preselectedGame.originalPlatformId ?? '');
      setGenreId(preselectedGame.genreId ?? '');
      setSeriesId(preselectedGame.seriesId ?? '');
      setCompanyId(preselectedGame.companyId ?? '');
      setDeveloperId(preselectedGame.developerId ?? '');
      setReleaseDateJp(preselectedGame.releaseDateJp ?? '');
      setReleaseDateUs(preselectedGame.releaseDateUs ?? '');
      setReleaseDateEu(preselectedGame.releaseDateEu ?? '');
      setCoverUrl(preselectedGame.coverUrl ?? '');
    } else {
      setTitle(initialTitle?.trim() ?? '');
      setTitleEs('');
      setTitleEn('');
      setTitleJa('');
      setShortCode('');
      setPlatformId('');
      setGenreId('');
      setSeriesId('');
      setCompanyId('');
      setDeveloperId('');
      setReleaseDateJp('');
      setReleaseDateUs('');
      setReleaseDateEu('');
      setCoverUrl('');
      setIsPrivateCatalog(false);
    }
  }, [preselectedGame, mode, initialTitle]);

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
        // API unreachable — fall back to direct CORS-enabled search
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
      }

      onSuccess(createdCatalogGame ? { createdCatalogGame } : undefined);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (mode !== 'game-override' || !preselectedGame || !appOptions.allowCatalogDelete) return;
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
  };

  const localizedTitleFields =
    locale === 'en'
      ? [
          { key: 'en', label: t('forms.titleEn'), value: titleEn, onChange: setTitleEn },
          { key: 'es', label: t('forms.titleEs'), value: titleEs, onChange: setTitleEs },
          { key: 'ja', label: t('forms.titleJa'), value: titleJa, onChange: setTitleJa },
        ]
      : [
          { key: 'es', label: t('forms.titleEs'), value: titleEs, onChange: setTitleEs },
          { key: 'en', label: t('forms.titleEn'), value: titleEn, onChange: setTitleEn },
          { key: 'ja', label: t('forms.titleJa'), value: titleJa, onChange: setTitleJa },
        ];

  const releaseDateFields =
    locale === 'en'
      ? [
          { key: 'us', label: t('fields.releaseDateUs'), value: releaseDateUs, onChange: setReleaseDateUs },
          { key: 'eu', label: t('fields.releaseDateEu'), value: releaseDateEu, onChange: setReleaseDateEu },
          { key: 'jp', label: t('fields.releaseDateJp'), value: releaseDateJp, onChange: setReleaseDateJp },
        ]
      : [
          { key: 'eu', label: t('fields.releaseDateEu'), value: releaseDateEu, onChange: setReleaseDateEu },
          { key: 'us', label: t('fields.releaseDateUs'), value: releaseDateUs, onChange: setReleaseDateUs },
          { key: 'jp', label: t('fields.releaseDateJp'), value: releaseDateJp, onChange: setReleaseDateJp },
        ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4 backdrop-blur-sm overscroll-contain">
      <div className="flex max-h-[calc(100dvh-1rem)] sm:max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-5 pt-4 pb-3">
          <h3 className="flex items-center gap-2 text-lg font-semibold text-white">
            {mode === 'game-override' ? (
              <Edit3 className="h-5 w-5 text-indigo-400" />
            ) : (
              <Plus className="h-5 w-5 text-indigo-400" />
            )}
            {mode === 'catalog-game' ? t('forms.addCatalogGame') : t('forms.customizeOverride')}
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
            {wikiStatusMsg && <p className="mt-1.5 text-[11px] text-slate-400">{wikiStatusMsg}</p>}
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

          <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3 sm:grid-cols-3">
            {localizedTitleFields.map((field) => (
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

          <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3 sm:grid-cols-3">
            {releaseDateFields.map((field) => (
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
              <label className="block text-xs font-medium text-slate-400">{t('fields.developer')}</label>
              <select
                value={developerId}
                onChange={(e) => setDeveloperId(e.target.value ? Number(e.target.value) : '')}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              >
                <option value="">--</option>
                {sortedDevelopers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400">{t('fields.publisher')}</label>
              <select
                value={companyId}
                onChange={(e) => setCompanyId(e.target.value ? Number(e.target.value) : '')}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              >
                <option value="">--</option>
                {sortedCompanies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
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
                onClickZoom={(url, imgTitle) => setLightboxCover({ url, title: imgTitle })}
              />
              <div className="flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-300">{t('fields.coverUrl')}</label>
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
                      className="rounded-lg border border-indigo-500/40 bg-indigo-600/30 px-2.5 py-1 text-[11px] font-semibold text-indigo-200 hover:bg-indigo-600 hover:text-white disabled:opacity-40"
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
                    <img src={cand.url} alt={cand.label} className="h-16 w-12 object-cover" />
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

          <div className="flex items-center justify-between gap-2 border-t border-slate-800 pt-4">
            {mode === 'game-override' && preselectedGame && appOptions.allowCatalogDelete ? (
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
