import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  KeyRound,
  Loader2,
  Save,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { GameCoverThumbnail } from '../GameCoverThumbnail.js';
import { useAppData } from '../../context/AppDataContext.js';
import {
  offlineDb,
  queueOrExecuteMutation,
  type CachedCatalogGame,
} from '../../db/offline-db.js';
import {
  getStoredRawgApiKey,
  runEnrichmentSource,
  setStoredRawgApiKey,
  type EnrichmentCandidate,
  type EnrichmentSourceId,
} from './sources.js';

interface CatalogEnrichmentModalProps {
  games: CachedCatalogGame[];
  initialGameId: number;
  onClose: () => void;
}

const SOURCE_BUTTONS: Array<{ id: EnrichmentSourceId; label: string }> = [
  { id: 'wikipedia-en', label: 'Wikipedia EN' },
  { id: 'wikipedia-es', label: 'Wikipedia ES' },
  { id: 'wikidata', label: 'Wikidata' },
  { id: 'igdb', label: 'IGDB' },
  { id: 'rawg', label: 'RAWG' },
];

export const CatalogEnrichmentModal: React.FC<CatalogEnrichmentModalProps> = ({
  games,
  initialGameId,
  onClose,
}) => {
  const { t, i18n } = useTranslation();
  const { catalogGames, lookups, formatDate, loadFromIndexedDb } = useAppData();
  const locale = i18n.language === 'en' ? 'en' : 'es';
  const collator = useMemo(() => new Intl.Collator(locale, { sensitivity: 'base' }), [locale]);

  // Snapshot the game list on mount so editing fields (e.g. assigning a genre while
  // filtered by missing genre) never shifts indices or skips items on Save & Next.
  const [sessionGames] = useState<CachedCatalogGame[]>(() => games);
  const liveGameById = useMemo(
    () => new Map(catalogGames.map((g) => [g.id, g])),
    [catalogGames]
  );
  const modalGames = useMemo(
    () => sessionGames.map((g) => liveGameById.get(g.id) ?? g),
    [sessionGames, liveGameById]
  );

  const [currentIndex, setCurrentIndex] = useState(() => {
    const idx = sessionGames.findIndex((g) => g.id === initialGameId);
    return idx >= 0 ? idx : 0;
  });
  const currentGame = modalGames[currentIndex] ?? null;

  // Column 1 (DB editable state)
  const [title, setTitle] = useState('');
  const [titleEs, setTitleEs] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [titleJa, setTitleJa] = useState('');
  const [shortCode, setShortCode] = useState('');
  const [platformId, setPlatformId] = useState<number | ''>('');
  const [genreId, setGenreId] = useState<number | ''>('');
  const [seriesId, setSeriesId] = useState<number | ''>('');
  const [developerId, setDeveloperId] = useState<number | ''>('');
  const [companyId, setCompanyId] = useState<number | ''>('');
  const [releaseDateEu, setReleaseDateEu] = useState('');
  const [releaseDateUs, setReleaseDateUs] = useState('');
  const [releaseDateJp, setReleaseDateJp] = useState('');
  const [coverUrl, setCoverUrl] = useState('');

  // Column 2 (Fetched source state — cleared on game switch)
  const [sourceQuery, setSourceQuery] = useState('');
  const [activeSource, setActiveSource] = useState<EnrichmentSourceId | null>(null);
  const [loadingSource, setLoadingSource] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<EnrichmentCandidate[]>([]);
  const [selectedCandidateIdx, setSelectedCandidateIdx] = useState(0);
  const [rawgApiKey, setRawgApiKey] = useState(() => getStoredRawgApiKey());
  const [showRawgKeyInput, setShowRawgKeyInput] = useState(false);

  // Bottom cover search & save state
  const [coverCandidates, setCoverCandidates] = useState<
    Array<{ source: string; label: string; url: string }>
  >([]);
  const [searchingCovers, setSearchingCovers] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [previewCover, setPreviewCover] = useState<{ url: string; title: string } | null>(null);

  // Mobile hardware/browser Back button handling (closes cover preview first, then this modal, without leaving #/db)
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const modalPushedRef = useRef(false);
  const previewPushedRef = useRef(false);
  const ignoreNextPopRef = useRef(0);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    if (!modalPushedRef.current) {
      window.history.pushState(
        { ...(window.history.state ?? {}), __catalogAssistantModal: true },
        ''
      );
      modalPushedRef.current = true;
    }

    const onPopState = () => {
      if (ignoreNextPopRef.current > 0) {
        ignoreNextPopRef.current -= 1;
        return;
      }
      if (previewPushedRef.current) {
        previewPushedRef.current = false;
        setPreviewCover(null);
        return;
      }
      if (modalPushedRef.current) {
        modalPushedRef.current = false;
        onCloseRef.current();
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('popstate', onPopState);
      const stepsBack =
        (previewPushedRef.current ? 1 : 0) + (modalPushedRef.current ? 1 : 0);
      previewPushedRef.current = false;
      modalPushedRef.current = false;
      if (stepsBack > 0) {
        window.history.go(-stepsBack);
      }
    };
  }, []);

  useEffect(() => {
    if (previewCover) {
      if (!previewPushedRef.current) {
        window.history.pushState(
          { ...(window.history.state ?? {}), __catalogAssistantPreview: true },
          ''
        );
        previewPushedRef.current = true;
      }
    } else if (previewPushedRef.current) {
      previewPushedRef.current = false;
      ignoreNextPopRef.current += 1;
      window.history.back();
    }
  }, [previewCover]);

  const fetched = candidates[selectedCandidateIdx] ?? null;

  // Sorted lookup lists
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
  const sortedSeries = useMemo(
    () => [...(lookups?.series ?? [])].sort((a, b) => collator.compare(a.name, b.name)),
    [lookups?.series, collator]
  );
  const sortedDevelopers = useMemo(
    () => [...(lookups?.developers ?? [])].sort((a, b) => collator.compare(a.name, b.name)),
    [lookups?.developers, collator]
  );
  const sortedCompanies = useMemo(
    () => [...(lookups?.companies ?? [])].sort((a, b) => collator.compare(a.name, b.name)),
    [lookups?.companies, collator]
  );

  // Reset Column 1 when currentGame updates
  useEffect(() => {
    if (!currentGame) return;
    setTitle(currentGame.title ?? '');
    setTitleEs(currentGame.localizedTitles?.es ?? currentGame.title ?? '');
    setTitleEn(currentGame.localizedTitles?.en ?? currentGame.title ?? '');
    setTitleJa(currentGame.localizedTitles?.ja ?? '');
    setShortCode(currentGame.shortCode ?? '');
    setPlatformId(currentGame.originalPlatformId ?? '');
    setGenreId(currentGame.genreId ?? '');
    setSeriesId(currentGame.seriesId ?? '');
    setDeveloperId(currentGame.developerId ?? '');
    setCompanyId(currentGame.companyId ?? '');
    setReleaseDateEu(normalizeDateIso(currentGame.releaseDateEu));
    setReleaseDateUs(normalizeDateIso(currentGame.releaseDateUs));
    setReleaseDateJp(normalizeDateIso(currentGame.releaseDateJp));
    setCoverUrl(currentGame.coverUrl ?? '');
  }, [currentGame]);

  // Clear Column 2 only when switching to a different game ID
  useEffect(() => {
    if (!currentGame) return;
    setSourceQuery(currentGame.localizedTitles?.en ?? currentGame.title ?? '');
    setActiveSource(null);
    setSourceError(null);
    setCandidates([]);
    setSelectedCandidateIdx(0);
    setCoverCandidates([]);
    setStatusMessage(null);
    setPreviewCover(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentGame?.id]);

  if (!currentGame) return null;

  const handleFetchSource = async (source: EnrichmentSourceId) => {
    if (source === 'rawg' && !rawgApiKey.trim()) {
      setShowRawgKeyInput(true);
      setActiveSource('rawg');
      setCandidates([]);
      setSourceError(t('catalogAssistant.rawgKeyMissing'));
      return;
    }
    const q = (sourceQuery || titleEn || titleEs || title).trim();
    if (!q) return;

    setActiveSource(source);
    setLoadingSource(true);
    setSourceError(null);
    setCandidates([]);
    setSelectedCandidateIdx(0);

    const result = await runEnrichmentSource(source, q, lookups, rawgApiKey);
    setLoadingSource(false);
    setCandidates(result.candidates);
    if (result.error) {
      setSourceError(result.error);
    } else if (result.candidates.length === 0) {
      setSourceError(t('catalogAssistant.noResults'));
    }
  };

  const handleSearchCovers = async () => {
    const q = (title || titleEn || titleEs).trim();
    if (!q) return;
    setSearchingCovers(true);
    try {
      const platAbbr =
        lookups?.platforms.find((p) => p.id === Number(platformId))?.abbreviation ?? '';
      let found: Array<{ source: string; label: string; url: string }> = [];
      try {
        const res = await fetch(
          `/api/v1/metadata/covers/search?q=${encodeURIComponent(q)}&platform=${encodeURIComponent(
            platAbbr
          )}`,
          { signal: AbortSignal.timeout(7000) }
        );
        if (res.ok) {
          const data = (await res.json()) as {
            candidates?: Array<{ source: string; label: string; url: string }>;
            results?: Array<{ source: string; label: string; url: string }>;
          };
          found = data.candidates ?? data.results ?? [];
        }
      } catch {
        // API unreachable — fall back to direct Wikipedia thumbnail search
      }
      if (found.length === 0) {
        const wikiLists = await Promise.all(
          (['en', 'es'] as const).map(async (lang) => {
            try {
              const suffix = lang === 'es' ? 'videojuego' : 'video game';
              const api = `https://${lang}.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
                `${q} ${suffix}`
              )}&gsrlimit=5&prop=pageimages&piprop=thumbnail&pilicense=any&pithumbsize=800&format=json&origin=*`;
              const r = await fetch(api, { signal: AbortSignal.timeout(4500) });
              if (!r.ok) return [];
              const d = (await r.json()) as {
                query?: {
                  pages?: Record<
                    string,
                    { title: string; index?: number; thumbnail?: { source?: string } }
                  >;
                };
              };
              return Object.values(d.query?.pages ?? {})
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
        found = wikiLists.flat();
      }
      setCoverCandidates(found);
    } catch {
      setCoverCandidates([]);
    } finally {
      setSearchingCovers(false);
    }
  };

  const saveCurrentGame = async (): Promise<boolean> => {
    setSaving(true);
    setStatusMessage(null);
    try {
      const primaryTitle = (locale === 'es' ? titleEs : titleEn) || title || titleEn || titleEs;
      const cleanCover = coverUrl.trim() || null;
      const overridePayload = {
        title: primaryTitle || null,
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

      await offlineDb.catalogGames.update(currentGame.id, {
        ...(primaryTitle ? { title: primaryTitle } : {}),
        localizedTitles: {
          ...currentGame.localizedTitles,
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

      try {
        const res = await fetch(`/api/v1/catalog/games/${currentGame.id}/override`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(overridePayload),
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          console.warn(
            `Override PUT failed (HTTP ${res.status}) for game #${currentGame.id}:`,
            errText
          );
          throw new Error(`HTTP ${res.status}`);
        }
      } catch (err) {
        console.warn(`Falling back to offline queue for game #${currentGame.id}:`, err);
        await queueOrExecuteMutation('UPDATE_GAME_OVERRIDE', {
          gameId: currentGame.id,
          ...overridePayload,
        });
      }

      await loadFromIndexedDb();
      setStatusMessage(t('catalogAssistant.saved'));
      return true;
    } catch {
      setStatusMessage(t('catalogAssistant.saveError'));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const normalizeDateIso = (val: string | null | undefined): string => {
    const s = (val ?? '').trim();
    if (!s) return '';
    const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
    const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    return s;
  };

  const sameDate = (a: string, b: string | null | undefined) => {
    const na = normalizeDateIso(a);
    const nb = normalizeDateIso(b);
    return Boolean(na && nb && na === nb);
  };

  const sameText = (a: string, b: string | null | undefined) =>
    Boolean(b && a.trim() && a.trim().toLowerCase() === b.trim().toLowerCase());

  const sameId = (a: number | '', b: number | null | undefined) =>
    Boolean(b && a !== '' && Number(a) === b);

  const renderCopyRow = (
    label: string,
    leftControl: React.ReactNode,
    fetchedDisplay: string | null | undefined,
    canCopy: boolean,
    onCopy: () => void,
    options?: { unmatchedHint?: boolean; isSameValue?: boolean; isLeftEmpty?: boolean }
  ) => (
    <div className="space-y-1 border-b border-slate-800/60 pb-2.5">
      <label className="block text-[11px] font-medium text-slate-400">{label}</label>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 sm:gap-2">
        <div className="min-w-0">{leftControl}</div>
        <button
          type="button"
          disabled={!canCopy}
          onClick={onCopy}
          title={t('catalogAssistant.copyField')}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-indigo-500/40 bg-indigo-500/15 text-indigo-300 transition hover:bg-indigo-600 hover:text-white disabled:cursor-not-allowed disabled:border-slate-800 disabled:bg-slate-900 disabled:text-slate-600 sm:h-8 sm:w-8"
        >
          <ArrowLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        </button>
        <div
          className={`min-h-[34px] min-w-0 break-words rounded-lg border px-2 py-1.5 text-xs sm:px-2.5 ${
            fetchedDisplay
              ? options?.isSameValue
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : options?.unmatchedHint
                  ? 'border-amber-500/30 bg-amber-500/5 text-amber-200'
                  : options?.isLeftEmpty && canCopy
                    ? 'border-sky-500/40 bg-sky-500/10 text-sky-200'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              : 'border-slate-800/70 bg-slate-950/60 text-slate-600'
          }`}
        >
          {fetchedDisplay || '—'}
        </div>
      </div>
    </div>
  );

  const matchedPlatformName = fetched?.platformId
    ? lookups?.platforms.find((p) => p.id === fetched.platformId)?.name
    : null;
  const matchedGenreName = fetched?.genreId
    ? (() => {
        const g = lookups?.genres.find((x) => x.id === fetched.genreId);
        return g ? (locale === 'en' ? g.nameEn : g.nameEs) : null;
      })()
    : null;
  const matchedSeriesName = fetched?.seriesId
    ? lookups?.series.find((s) => s.id === fetched.seriesId)?.name
    : null;
  const matchedDevName = fetched?.developerId
    ? lookups?.developers.find((d) => d.id === fetched.developerId)?.name
    : null;
  const matchedCompName = fetched?.companyId
    ? lookups?.companies.find((c) => c.id === fetched.companyId)?.name
    : null;

  const inputCls =
    'w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm">
      <div className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-800 px-3 py-3 sm:px-5 sm:py-3.5">
          <div className="order-1 flex min-w-0 flex-1 items-center gap-2.5">
            <Sparkles className="h-4 w-4 shrink-0 text-indigo-400" />
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold text-white">
                {t('catalogAssistant.title')} — {currentGame.localizedTitles?.[locale] ?? currentGame.title}
              </h3>
              <p className="text-[11px] text-slate-400">
                #{currentGame.id} · {currentIndex + 1} / {modalGames.length}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="order-2 shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white sm:order-3"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="order-3 flex w-full items-center gap-2 sm:order-2 sm:w-auto">
            <button
              type="button"
              disabled={currentIndex <= 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              {t('catalogAssistant.previous')}
            </button>
            <button
              type="button"
              disabled={currentIndex >= modalGames.length - 1}
              onClick={() => setCurrentIndex((i) => Math.min(modalGames.length - 1, i + 1))}
              className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            >
              {t('catalogAssistant.next')}
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-3 py-4 sm:px-5">
          {/* Column headers + Source bar */}
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3 lg:grid-cols-[1fr_auto_1fr]">
            <div className="hidden flex-col justify-center lg:flex">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                {t('catalogAssistant.dbColumn')}
              </h4>
              <p className="text-[11px] text-slate-400">{t('catalogAssistant.dbColumnHint')}</p>
            </div>

            <div className="hidden lg:block lg:w-8" />

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                  {t('catalogAssistant.sourceColumn')}
                </h4>
                {fetched?.sourceUrl && (
                  <a
                    href={fetched.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-indigo-400 hover:underline"
                  >
                    <span>{t('catalogAssistant.openSource')}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
                  <input
                    type="text"
                    value={sourceQuery}
                    onChange={(e) => setSourceQuery(e.target.value)}
                    placeholder={t('catalogAssistant.searchPlaceholder')}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 py-1.5 pl-8 pr-2.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowRawgKeyInput((v) => !v)}
                  title="RAWG API Key"
                  className={`rounded-lg border p-1.5 ${
                    rawgApiKey
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                      : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                </button>
              </div>

              {showRawgKeyInput && (
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    value={rawgApiKey}
                    onChange={(e) => {
                      setRawgApiKey(e.target.value);
                      setStoredRawgApiKey(e.target.value);
                    }}
                    placeholder="RAWG API Key (api.rawg.io)"
                    className={inputCls}
                  />
                </div>
              )}

              <div className="flex flex-wrap gap-1.5">
                {SOURCE_BUTTONS.map((btn) => (
                  <button
                    key={btn.id}
                    type="button"
                    disabled={loadingSource}
                    onClick={() => void handleFetchSource(btn.id)}
                    className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      activeSource === btn.id
                        ? 'border-indigo-400 bg-indigo-600 text-white'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-indigo-500/50 hover:text-white'
                    }`}
                  >
                    {loadingSource && activeSource === btn.id && (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    )}
                    {btn.label}
                  </button>
                ))}
              </div>

              {candidates.length > 1 && (
                <select
                  value={selectedCandidateIdx}
                  onChange={(e) => setSelectedCandidateIdx(Number(e.target.value))}
                  className={inputCls}
                >
                  {candidates.map((c, idx) => (
                    <option key={c.candidateKey} value={idx}>
                      {idx + 1}. {c.candidateLabel}
                    </option>
                  ))}
                </select>
              )}

              {sourceError && (
                <p className="text-[11px] text-amber-300">{sourceError}</p>
              )}
            </div>
          </div>

          {/* Two-column comparison fields */}
          <div className="space-y-2.5">
            {locale === 'es' ? (
              <>
                {renderCopyRow(
                  t('forms.titleEs'),
                  <input type="text" value={titleEs} onChange={(e) => setTitleEs(e.target.value)} className={inputCls} />,
                  fetched?.titleEs,
                  Boolean(fetched?.titleEs),
                  () => fetched?.titleEs && setTitleEs(fetched.titleEs),
                  { isSameValue: sameText(titleEs, fetched?.titleEs), isLeftEmpty: !titleEs.trim() }
                )}
                {renderCopyRow(
                  t('forms.titleEn'),
                  <input type="text" value={titleEn} onChange={(e) => setTitleEn(e.target.value)} className={inputCls} />,
                  fetched?.titleEn,
                  Boolean(fetched?.titleEn),
                  () => fetched?.titleEn && setTitleEn(fetched.titleEn),
                  { isSameValue: sameText(titleEn, fetched?.titleEn), isLeftEmpty: !titleEn.trim() }
                )}
              </>
            ) : (
              <>
                {renderCopyRow(
                  t('forms.titleEn'),
                  <input type="text" value={titleEn} onChange={(e) => setTitleEn(e.target.value)} className={inputCls} />,
                  fetched?.titleEn,
                  Boolean(fetched?.titleEn),
                  () => fetched?.titleEn && setTitleEn(fetched.titleEn),
                  { isSameValue: sameText(titleEn, fetched?.titleEn), isLeftEmpty: !titleEn.trim() }
                )}
                {renderCopyRow(
                  t('forms.titleEs'),
                  <input type="text" value={titleEs} onChange={(e) => setTitleEs(e.target.value)} className={inputCls} />,
                  fetched?.titleEs,
                  Boolean(fetched?.titleEs),
                  () => fetched?.titleEs && setTitleEs(fetched.titleEs),
                  { isSameValue: sameText(titleEs, fetched?.titleEs), isLeftEmpty: !titleEs.trim() }
                )}
              </>
            )}

            {renderCopyRow(
              t('forms.titleJa'),
              <input type="text" value={titleJa} onChange={(e) => setTitleJa(e.target.value)} className={inputCls} />,
              fetched?.titleJa,
              Boolean(fetched?.titleJa),
              () => fetched?.titleJa && setTitleJa(fetched.titleJa),
              { isSameValue: sameText(titleJa, fetched?.titleJa), isLeftEmpty: !titleJa.trim() }
            )}

            {renderCopyRow(
              t('fields.shortCode'),
              <input type="text" value={shortCode} onChange={(e) => setShortCode(e.target.value)} className={inputCls} />,
              fetched?.shortCode,
              Boolean(fetched?.shortCode),
              () => fetched?.shortCode && setShortCode(fetched.shortCode),
              { isSameValue: sameText(shortCode, fetched?.shortCode), isLeftEmpty: !shortCode.trim() }
            )}

            {renderCopyRow(
              t('fields.platform'),
              <select value={platformId} onChange={(e) => setPlatformId(e.target.value ? Number(e.target.value) : '')} className={inputCls}>
                <option value="">—</option>
                {sortedPlatforms.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.abbreviation})</option>
                ))}
              </select>,
              matchedPlatformName
                ? `${matchedPlatformName}${fetched?.platformLabel ? ` (${fetched.platformLabel})` : ''}`
                : fetched?.platformLabel,
              Boolean(fetched?.platformId),
              () => fetched?.platformId && setPlatformId(fetched.platformId),
              {
                unmatchedHint: Boolean(fetched?.platformLabel && !fetched?.platformId),
                isSameValue: sameId(platformId, fetched?.platformId),
                isLeftEmpty: platformId === '',
              }
            )}

            {renderCopyRow(
              t('fields.genre'),
              <select value={genreId} onChange={(e) => setGenreId(e.target.value ? Number(e.target.value) : '')} className={inputCls}>
                <option value="">—</option>
                {sortedGenres.map((g) => (
                  <option key={g.id} value={g.id}>{locale === 'en' ? g.nameEn : g.nameEs}</option>
                ))}
              </select>,
              matchedGenreName
                ? `${matchedGenreName}${fetched?.genreLabel ? ` (${fetched.genreLabel})` : ''}`
                : fetched?.genreLabel,
              Boolean(fetched?.genreId),
              () => fetched?.genreId && setGenreId(fetched.genreId),
              {
                unmatchedHint: Boolean(fetched?.genreLabel && !fetched?.genreId),
                isSameValue: sameId(genreId, fetched?.genreId),
                isLeftEmpty: genreId === '',
              }
            )}

            {renderCopyRow(
              t('fields.series'),
              <select value={seriesId} onChange={(e) => setSeriesId(e.target.value ? Number(e.target.value) : '')} className={inputCls}>
                <option value="">—</option>
                {sortedSeries.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>,
              matchedSeriesName
                ? `${matchedSeriesName}${fetched?.seriesLabel ? ` (${fetched.seriesLabel})` : ''}`
                : fetched?.seriesLabel,
              Boolean(fetched?.seriesId),
              () => fetched?.seriesId && setSeriesId(fetched.seriesId),
              {
                unmatchedHint: Boolean(fetched?.seriesLabel && !fetched?.seriesId),
                isSameValue: sameId(seriesId, fetched?.seriesId),
                isLeftEmpty: seriesId === '',
              }
            )}

            {renderCopyRow(
              t('fields.developer'),
              <select value={developerId} onChange={(e) => setDeveloperId(e.target.value ? Number(e.target.value) : '')} className={inputCls}>
                <option value="">—</option>
                {sortedDevelopers.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>,
              matchedDevName
                ? `${matchedDevName}${fetched?.developerLabel ? ` (${fetched.developerLabel})` : ''}`
                : fetched?.developerLabel,
              Boolean(fetched?.developerId),
              () => fetched?.developerId && setDeveloperId(fetched.developerId),
              {
                unmatchedHint: Boolean(fetched?.developerLabel && !fetched?.developerId),
                isSameValue: sameId(developerId, fetched?.developerId),
                isLeftEmpty: developerId === '',
              }
            )}

            {renderCopyRow(
              t('fields.publisher'),
              <select value={companyId} onChange={(e) => setCompanyId(e.target.value ? Number(e.target.value) : '')} className={inputCls}>
                <option value="">—</option>
                {sortedCompanies.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>,
              matchedCompName
                ? `${matchedCompName}${fetched?.companyLabel ? ` (${fetched.companyLabel})` : ''}`
                : fetched?.companyLabel,
              Boolean(fetched?.companyId),
              () => fetched?.companyId && setCompanyId(fetched.companyId),
              {
                unmatchedHint: Boolean(fetched?.companyLabel && !fetched?.companyId),
                isSameValue: sameId(companyId, fetched?.companyId),
                isLeftEmpty: companyId === '',
              }
            )}

            {locale === 'es' ? (
              <>
                {renderCopyRow(
                  t('fields.releaseDateEu'),
                  <input type="date" value={releaseDateEu} onChange={(e) => setReleaseDateEu(e.target.value)} className={inputCls} />,
                  fetched?.releaseDateEu ? formatDate(fetched.releaseDateEu) : null,
                  Boolean(fetched?.releaseDateEu),
                  () => fetched?.releaseDateEu && setReleaseDateEu(normalizeDateIso(fetched.releaseDateEu)),
                  { isSameValue: sameDate(releaseDateEu, fetched?.releaseDateEu), isLeftEmpty: !releaseDateEu.trim() }
                )}
                {renderCopyRow(
                  t('fields.releaseDateUs'),
                  <input type="date" value={releaseDateUs} onChange={(e) => setReleaseDateUs(e.target.value)} className={inputCls} />,
                  fetched?.releaseDateUs ? formatDate(fetched.releaseDateUs) : null,
                  Boolean(fetched?.releaseDateUs),
                  () => fetched?.releaseDateUs && setReleaseDateUs(normalizeDateIso(fetched.releaseDateUs)),
                  { isSameValue: sameDate(releaseDateUs, fetched?.releaseDateUs), isLeftEmpty: !releaseDateUs.trim() }
                )}
              </>
            ) : (
              <>
                {renderCopyRow(
                  t('fields.releaseDateUs'),
                  <input type="date" value={releaseDateUs} onChange={(e) => setReleaseDateUs(e.target.value)} className={inputCls} />,
                  fetched?.releaseDateUs ? formatDate(fetched.releaseDateUs) : null,
                  Boolean(fetched?.releaseDateUs),
                  () => fetched?.releaseDateUs && setReleaseDateUs(normalizeDateIso(fetched.releaseDateUs)),
                  { isSameValue: sameDate(releaseDateUs, fetched?.releaseDateUs), isLeftEmpty: !releaseDateUs.trim() }
                )}
                {renderCopyRow(
                  t('fields.releaseDateEu'),
                  <input type="date" value={releaseDateEu} onChange={(e) => setReleaseDateEu(e.target.value)} className={inputCls} />,
                  fetched?.releaseDateEu ? formatDate(fetched.releaseDateEu) : null,
                  Boolean(fetched?.releaseDateEu),
                  () => fetched?.releaseDateEu && setReleaseDateEu(normalizeDateIso(fetched.releaseDateEu)),
                  { isSameValue: sameDate(releaseDateEu, fetched?.releaseDateEu), isLeftEmpty: !releaseDateEu.trim() }
                )}
              </>
            )}

            {renderCopyRow(
              t('fields.releaseDateJp'),
              <input type="date" value={releaseDateJp} onChange={(e) => setReleaseDateJp(e.target.value)} className={inputCls} />,
              fetched?.releaseDateJp ? formatDate(fetched.releaseDateJp) : null,
              Boolean(fetched?.releaseDateJp),
              () => fetched?.releaseDateJp && setReleaseDateJp(normalizeDateIso(fetched.releaseDateJp)),
              { isSameValue: sameDate(releaseDateJp, fetched?.releaseDateJp), isLeftEmpty: !releaseDateJp.trim() }
            )}
          </div>

          {/* Single-column Cover Art section at the bottom */}
          <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex items-center gap-3">
              <GameCoverThumbnail
                gameId={currentGame.id}
                title={title || titleEn || titleEs || 'Game'}
                coverUrl={coverUrl || null}
                platformAbbreviation={
                  lookups?.platforms.find((p) => p.id === Number(platformId))?.abbreviation
                }
                size="md"
                directUrl={true}
                onClickZoom={(url, imgTitle) => setPreviewCover({ url, title: imgTitle })}
              />
              <div className="flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-300">
                    {t('fields.coverUrl')}
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {fetched?.coverUrl && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewCover({
                              url: fetched.coverUrl!,
                              title:
                                fetched.titleEn ||
                                fetched.titleEs ||
                                fetched.candidateLabel ||
                                title ||
                                'Cover',
                            })
                          }
                          title={fetched.candidateLabel}
                          className="overflow-hidden rounded-md border border-indigo-500/40 bg-slate-900 transition hover:scale-105 hover:border-indigo-400"
                        >
                          <img
                            src={fetched.coverUrl}
                            alt={fetched.candidateLabel}
                            className="h-7 w-5 object-cover"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => setCoverUrl(fetched.coverUrl!)}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-semibold text-indigo-300 hover:bg-indigo-600 hover:text-white"
                        >
                          <ArrowLeft className="h-3 w-3" />
                          {t('catalogAssistant.useSourceCover')}
                        </button>
                      </>
                    )}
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
                      disabled={searchingCovers}
                      onClick={() => void handleSearchCovers()}
                      className="rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-semibold text-indigo-300 hover:bg-indigo-600 hover:text-white disabled:opacity-50"
                    >
                      {searchingCovers ? t('fields.searchingCovers') : t('fields.findCoverBtn')}
                    </button>
                  </div>
                </div>
                <input
                  type="url"
                  value={coverUrl}
                  onChange={(e) => setCoverUrl(e.target.value)}
                  placeholder="https://..."
                  className={inputCls}
                />
              </div>
            </div>

            {coverCandidates.length > 0 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {coverCandidates.map((cand) => (
                  <button
                    key={cand.url}
                    type="button"
                    onClick={() => setCoverUrl(cand.url)}
                    className="shrink-0 overflow-hidden rounded-lg border border-slate-700 bg-slate-900 p-1 hover:border-indigo-400"
                  >
                    <img src={cand.url} alt={cand.label} className="h-16 w-12 rounded object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 px-5 py-3">
          <div className="text-xs text-emerald-300">{statusMessage}</div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              {t('options.close')}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void saveCurrentGame()}
              className="flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-4 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-600 hover:text-white disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {t('forms.save')}
            </button>
            <button
              type="button"
              disabled={saving || currentIndex >= modalGames.length - 1}
              onClick={async () => {
                const ok = await saveCurrentGame();
                if (ok && currentIndex < modalGames.length - 1) {
                  setCurrentIndex((i) => i + 1);
                }
              }}
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {t('catalogAssistant.saveAndNext')}
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {previewCover && (
        <div
          onClick={() => setPreviewCover(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-md overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-4 pb-3">
              <h4 className="truncate text-sm font-bold text-white">{previewCover.title}</h4>
              <button
                type="button"
                onClick={() => setPreviewCover(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <img
              src={previewCover.url}
              alt={previewCover.title}
              className="mx-auto max-h-[75vh] w-auto rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
