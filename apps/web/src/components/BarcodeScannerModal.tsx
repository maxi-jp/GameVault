import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { useTranslation } from 'react-i18next';
import { Camera, X, Barcode, CheckCircle2, AlertTriangle, Plus, RotateCcw, Edit3, Bookmark } from 'lucide-react';
import {
  offlineDb,
  queueOrExecuteMutation,
  type CachedCatalogGame,
  type CachedGameEntry,
  type CachedLookupBundle,
} from '../db/offline-db.js';
import { useAppData } from '../context/AppDataContext.js';
import { GameCoverThumbnail } from './GameCoverThumbnail.js';
import { getPlatformBadgeStyle, getMarketBadgeStyle } from '../utils/badges.js';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBarcodeResolved: (
    code: string,
    matchedGameId?: number | null,
    matchedPlatformId?: number | null,
    matchedMarketId?: number | null,
    matchedWantedId?: number | null
  ) => void;
  onCreateCatalogGame: (
    code: string,
    platformId?: number | null,
    marketId?: number | null
  ) => void;
  catalogGames: CachedCatalogGame[];
  lookups: CachedLookupBundle | null;
  gameEntries: CachedGameEntry[];
}

interface ResolvedMatch {
  barcode: string;
  gameId: number;
  platformId: number | null;
  marketId: number | null;
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  onClose,
  onBarcodeResolved,
  onCreateCatalogGame,
  catalogGames,
  lookups,
  gameEntries,
}) => {
  const { t, i18n } = useTranslation();
  const { loadFromIndexedDb, formatPrice } = useAppData();
  const locale: 'es' | 'en' = i18n.language === 'en' ? 'en' : 'es';

  const [manualCode, setManualCode] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scannedCode, setScannedCode] = useState<string | null>(null);
  const [resolvedMatch, setResolvedMatch] = useState<ResolvedMatch | null>(null);

  const [selectedLinkGameId, setSelectedLinkGameId] = useState<number | ''>('');
  const [selectedLinkPlatformId, setSelectedLinkPlatformId] = useState<number | ''>('');
  const [selectedLinkMarketId, setSelectedLinkMarketId] = useState<number | ''>('');
  const [linkSearch, setLinkSearch] = useState('');
  const scannerRef = useRef<Html5Qrcode | null>(null);

  useEffect(() => {
    return () => {
      if (scannerRef.current && scannerRef.current.isScanning) {
        scannerRef.current.stop().catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setManualCode('');
    setScannedCode(null);
    setResolvedMatch(null);
    setSelectedLinkGameId('');
    setSelectedLinkPlatformId('');
    setSelectedLinkMarketId('');
    setLinkSearch('');
  }, [isOpen]);

  const startCamera = async () => {
    setCameraError(null);
    try {
      const scanner = new Html5Qrcode('barcode-reader');
      scannerRef.current = scanner;
      setCameraActive(true);
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 250, height: 150 } },
        async (decodedText) => {
          await stopCamera();
          handleLookupCode(decodedText);
        },
        () => {}
      );
    } catch (err) {
      setCameraActive(false);
      setCameraError(String(err));
    }
  };

  const stopCamera = async () => {
    if (scannerRef.current && scannerRef.current.isScanning) {
      await scannerRef.current.stop().catch(() => {});
    }
    setCameraActive(false);
  };

  const handleLookupCode = async (code: string) => {
    const clean = code.trim();
    if (!clean) return;
    setScannedCode(clean);
    setResolvedMatch(null);

    const localMatch = lookups?.barcodes?.find((b) => b.barcode === clean);
    if (localMatch && localMatch.gameId) {
      setResolvedMatch({
        barcode: clean,
        gameId: localMatch.gameId,
        platformId: localMatch.platformId ?? null,
        marketId: localMatch.marketId ?? null,
      });
      return;
    }

    if (navigator.onLine) {
      try {
        const res = await fetch(`/api/v1/metadata/barcode/${encodeURIComponent(clean)}`, {
          signal: AbortSignal.timeout(4000),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.found && data.gameId) {
            setResolvedMatch({
              barcode: clean,
              gameId: Number(data.gameId),
              platformId: data.platformId ? Number(data.platformId) : null,
              marketId: data.marketId ? Number(data.marketId) : null,
            });
            return;
          }
        }
      } catch {
        // Offline or unreachable: stay on link form
      }
    }
  };

  const handleSelectGameForLink = (gid: number | '') => {
    setSelectedLinkGameId(gid);
    if (gid && !selectedLinkPlatformId) {
      const g = catalogGames.find((x) => x.id === gid);
      if (g?.originalPlatformId) {
        setSelectedLinkPlatformId(g.originalPlatformId);
      }
    }
  };

  const handleLinkBarcodeToGame = async () => {
    if (!scannedCode || !selectedLinkGameId) return;
    const linkPayload = {
      barcode: scannedCode,
      gameId: Number(selectedLinkGameId),
      platformId: selectedLinkPlatformId ? Number(selectedLinkPlatformId) : null,
      marketId: selectedLinkMarketId ? Number(selectedLinkMarketId) : null,
    };
    if (!navigator.onLine) {
      await queueOrExecuteMutation('LINK_BARCODE', linkPayload);
    } else {
      try {
        const res = await fetch('/api/v1/metadata/barcode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(linkPayload),
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) throw new Error('Barcode link failed');
        const bundle = await offlineDb.lookupBundles.get('current');
        if (bundle) {
          const prevBarcodes = bundle.barcodes ?? [];
          await offlineDb.lookupBundles.put({
            ...bundle,
            barcodes: [
              ...prevBarcodes.filter((b) => b.barcode !== scannedCode),
              {
                barcode: scannedCode,
                gameId: linkPayload.gameId,
                platformId: linkPayload.platformId,
                marketId: linkPayload.marketId,
              },
            ],
          });
        }
      } catch {
        await queueOrExecuteMutation('LINK_BARCODE', linkPayload);
      }
    }
    await loadFromIndexedDb();
    setResolvedMatch({
      barcode: scannedCode,
      gameId: linkPayload.gameId,
      platformId: linkPayload.platformId,
      marketId: linkPayload.marketId,
    });
  };

  const handleReconfigureMatchedCode = () => {
    if (!matchedDetails) return;
    setSelectedLinkGameId(matchedDetails.game.id);
    setSelectedLinkPlatformId(matchedDetails.platform?.id ?? '');
    setSelectedLinkMarketId(matchedDetails.market?.id ?? '');
    setLinkSearch('');
    setResolvedMatch(null);
  };

  const handleResetScan = () => {
    setScannedCode(null);
    setResolvedMatch(null);
    setManualCode('');
    setSelectedLinkGameId('');
    setSelectedLinkPlatformId('');
    setSelectedLinkMarketId('');
  };

  const sortedGames = useMemo(
    () =>
      [...catalogGames].sort((a, b) =>
        (a.localizedTitles?.[locale] ?? a.title).localeCompare(
          b.localizedTitles?.[locale] ?? b.title,
          locale,
          { sensitivity: 'base' }
        )
      ),
    [catalogGames, locale]
  );

  const filteredGames = useMemo(() => {
    const q = linkSearch.trim().toLowerCase();
    return q
      ? sortedGames
          .filter(
            (g) =>
              (g.localizedTitles?.[locale] ?? g.title).toLowerCase().includes(q) ||
              g.title.toLowerCase().includes(q) ||
              (g.shortCode?.toLowerCase().includes(q) ?? false)
          )
          .slice(0, 50)
      : sortedGames.slice(0, 50);
  }, [sortedGames, linkSearch, locale]);

  const sortedPlatforms = useMemo(
    () =>
      [...(lookups?.platforms ?? [])].sort((a, b) =>
        a.name.localeCompare(b.name, locale, { sensitivity: 'base' })
      ),
    [lookups?.platforms, locale]
  );

  const matchedDetails = useMemo(() => {
    if (!resolvedMatch) return null;
    const game = catalogGames.find((g) => g.id === resolvedMatch.gameId) ?? null;
    if (!game) return null;
    const platform = resolvedMatch.platformId
      ? lookups?.platforms.find((p) => p.id === resolvedMatch.platformId) ?? null
      : null;
    const market = resolvedMatch.marketId
      ? lookups?.markets.find((m) => m.id === resolvedMatch.marketId) ?? null
      : null;

    const allCopies = gameEntries.filter((e) => e.gameId === game.id);
    const personalCopies = allCopies.filter((e) => !e.isFamilyShared);
    const ownedOnTarget = resolvedMatch.platformId
      ? personalCopies.some((e) => e.platformId === resolvedMatch.platformId)
      : personalCopies.length > 0;
    const ownedOther = resolvedMatch.platformId
      ? personalCopies.some((e) => e.platformId !== resolvedMatch.platformId)
      : false;
    const familyOnly = !ownedOnTarget && !ownedOther && allCopies.some((e) => e.isFamilyShared);

    let statusKey:
      | 'OWNED'
      | 'OWNED_ON_PLATFORM'
      | 'OWNED_OTHER_PLATFORM'
      | 'FAMILY_ONLY'
      | 'NOT_OWNED' = 'NOT_OWNED';
    if (ownedOnTarget) statusKey = resolvedMatch.platformId ? 'OWNED_ON_PLATFORM' : 'OWNED';
    else if (ownedOther) statusKey = 'OWNED_OTHER_PLATFORM';
    else if (familyOnly) statusKey = 'FAMILY_ONLY';

    const activeWanted = (lookups?.wantedGames ?? []).filter(
      (w) => w.gameId === game.id && !w.purchasedGameEntryId
    );
    const wantedMatch =
      (resolvedMatch.platformId
        ? activeWanted.find((w) => w.platformId === resolvedMatch.platformId) ??
          activeWanted.find((w) => w.platformId == null) ??
          activeWanted[0]
        : activeWanted[0]) ?? null;
    const wantedPlatform = wantedMatch?.platformId
      ? lookups?.platforms.find((p) => p.id === wantedMatch.platformId) ?? null
      : null;

    return {
      game,
      displayTitle: game.localizedTitles?.[locale] ?? game.title,
      platform,
      market,
      copiesCount: allCopies.length,
      statusKey,
      wantedMatch,
      wantedPlatform,
    };
  }, [resolvedMatch, catalogGames, lookups, gameEntries, locale]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4 backdrop-blur-sm overscroll-contain">
      <div className="flex max-h-[calc(100dvh-1rem)] sm:max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-5 pt-4 pb-3">
          <div className="flex items-center gap-2 text-lg font-semibold text-white">
            <Barcode className="h-5 w-5 text-indigo-400" />
            <span>{t('barcodeModal.title')}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-4">
          <div
            id="barcode-reader"
            className={`overflow-hidden rounded-xl bg-slate-950 ${cameraActive ? 'min-h-[220px]' : 'h-0'}`}
          />
          {cameraError && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-300">
              {cameraError}
            </div>
          )}

          <div className="flex gap-2">
            {!cameraActive ? (
              <button
                type="button"
                onClick={startCamera}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-500"
              >
                <Camera className="h-4 w-4" />
                {t('barcodeModal.startCamera')}
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-rose-500"
              >
                {t('barcodeModal.stopCamera')}
              </button>
            )}
          </div>

          <div className="border-t border-slate-800 pt-3">
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              {t('barcodeModal.manualPrompt')}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleLookupCode(manualCode);
                  }
                }}
                placeholder="e.g. 0045496420482"
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleLookupCode(manualCode)}
                className="rounded-xl bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700"
              >
                {t('barcodeModal.lookupBtn')}
              </button>
            </div>
          </div>

          {/* MATCHED GAME RESULT CARD */}
          {scannedCode && matchedDetails && (
            <div
              className={`rounded-xl border bg-slate-950/80 p-4 space-y-3 ${
                matchedDetails.wantedMatch
                  ? 'border-amber-400/70 ring-1 ring-amber-400/25'
                  : 'border-emerald-500/30'
              }`}
            >
              <div className="flex items-start gap-3">
                <GameCoverThumbnail
                  gameId={matchedDetails.game.id}
                  title={matchedDetails.displayTitle}
                  coverUrl={matchedDetails.game.coverUrl}
                  platformAbbreviation={matchedDetails.platform?.abbreviation}
                  size="md"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                        matchedDetails.statusKey === 'OWNED' ||
                        matchedDetails.statusKey === 'OWNED_ON_PLATFORM'
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : matchedDetails.statusKey === 'OWNED_OTHER_PLATFORM'
                          ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                          : matchedDetails.statusKey === 'FAMILY_ONLY'
                          ? 'border-blue-500/40 bg-blue-500/15 text-blue-300'
                          : 'border-slate-700 bg-slate-800 text-slate-300'
                      }`}
                    >
                      {(matchedDetails.statusKey === 'OWNED' ||
                        matchedDetails.statusKey === 'OWNED_ON_PLATFORM') && (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      {matchedDetails.statusKey === 'OWNED_OTHER_PLATFORM' && (
                        <AlertTriangle className="h-3.5 w-3.5" />
                      )}
                      {t(`storeMode.status.${matchedDetails.statusKey}`)}
                    </span>
                    {matchedDetails.platform && (
                      <span
                        style={getPlatformBadgeStyle(matchedDetails.platform.abbreviation)}
                        className="rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold"
                      >
                        {matchedDetails.platform.abbreviation}
                      </span>
                    )}
                    {matchedDetails.market && (
                      <span
                        style={getMarketBadgeStyle(matchedDetails.market.code)}
                        className="rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold"
                      >
                        {matchedDetails.market.code}
                      </span>
                    )}
                  </div>
                  <h4 className="font-bold text-white leading-snug">
                    {matchedDetails.displayTitle}
                  </h4>
                  <div className="text-[11px] text-slate-400">
                    EAN: <span className="font-mono text-slate-300">{scannedCode}</span>
                    {' • '}
                    {t('storeMode.copiesOwned', { count: matchedDetails.copiesCount })}
                  </div>
                </div>
              </div>

              {matchedDetails.wantedMatch && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-amber-200">
                    <Bookmark className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                    <span>{t('storeMode.wantedAlert')}</span>
                    {matchedDetails.wantedPlatform && (
                      <span className="rounded bg-amber-500/25 px-1.5 py-0.5 font-mono text-[10px] text-amber-100">
                        {matchedDetails.wantedPlatform.abbreviation}
                      </span>
                    )}
                  </div>
                  <span className="font-mono font-semibold text-amber-100">
                    {matchedDetails.wantedMatch.maxPrice !== null &&
                    matchedDetails.wantedMatch.maxPrice !== undefined
                      ? t('storeMode.wantedMaxPrice', {
                          price: formatPrice(matchedDetails.wantedMatch.maxPrice),
                        })
                      : t('storeMode.wantedNoBudget')}
                  </span>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onBarcodeResolved(
                      scannedCode,
                      matchedDetails.game.id,
                      matchedDetails.platform?.id ?? null,
                      matchedDetails.market?.id ?? null,
                      matchedDetails.wantedMatch?.id ?? null
                    );
                    onClose();
                  }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  <Plus className="h-4 w-4" />
                  {t('forms.addCollectionItem')}
                </button>
                <button
                  type="button"
                  onClick={handleReconfigureMatchedCode}
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  {t('barcodeModal.resetCode')}
                </button>
                <button
                  type="button"
                  onClick={handleResetScan}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {t('barcodeModal.scanAnother')}
                </button>
              </div>
            </div>
          )}

          {/* UNMATCHED BARCODE -> LINK TO GAME + PLATFORM (+ OPTIONAL MARKET) */}
          {scannedCode && !matchedDetails && (
            <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/30 p-3.5 space-y-2.5">
              <div className="text-xs font-medium text-indigo-200">
                {t('barcodeModal.notInRegistry')}{' '}
                <span className="font-mono text-white">{scannedCode}</span>
              </div>
              <div className="relative">
                <input
                  type="text"
                  value={linkSearch}
                  onChange={(e) => setLinkSearch(e.target.value)}
                  placeholder={t('storeMode.searchPlaceholder')}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 pl-3 pr-8 py-1.5 text-xs text-white"
                />
                {linkSearch && (
                  <button
                    type="button"
                    onClick={() => setLinkSearch('')}
                    className="absolute right-2 top-1.5 text-slate-400 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              <select
                value={selectedLinkGameId}
                onChange={(e) =>
                  handleSelectGameForLink(e.target.value ? Number(e.target.value) : '')
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              >
                <option value="">-- {t('fields.title')} --</option>
                {filteredGames.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.localizedTitles?.[locale] ?? g.title} {g.shortCode ? `(${g.shortCode})` : ''}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select
                  value={selectedLinkPlatformId}
                  onChange={(e) =>
                    setSelectedLinkPlatformId(e.target.value ? Number(e.target.value) : '')
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                >
                  <option value="">-- {t('fields.platform')} --</option>
                  {sortedPlatforms.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.abbreviation} — {p.name}
                    </option>
                  ))}
                </select>
                <select
                  value={selectedLinkMarketId}
                  onChange={(e) =>
                    setSelectedLinkMarketId(e.target.value ? Number(e.target.value) : '')
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                >
                  <option value="">-- {t('fields.market')} --</option>
                  {(lookups?.markets ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.code} — {locale === 'en' ? m.nameEn : m.nameEs}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  disabled={!selectedLinkGameId || !selectedLinkPlatformId}
                  onClick={handleLinkBarcodeToGame}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {t('barcodeModal.linkToGame')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onCreateCatalogGame(
                      scannedCode,
                      selectedLinkPlatformId ? Number(selectedLinkPlatformId) : null,
                      selectedLinkMarketId ? Number(selectedLinkMarketId) : null
                    );
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-600/20 px-3 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-600 hover:text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t('forms.addCatalogGame')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
