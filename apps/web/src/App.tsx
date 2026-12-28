import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Search,
  Layers,
  Database,
  BarChart3,
  Share2,
  Gamepad2,
  Wifi,
  WifiOff,
  AlertTriangle,
  RefreshCw,
  Eye,
  EyeOff,
  Users,
  Globe,
  Trophy,
  Crown,
  Bookmark,
  Archive,
  Settings,
  X,
} from 'lucide-react';
import { APP_VERSION } from '@videogames-db/shared';
import { AppDataProvider, useAppData } from './context/AppDataContext.js';
import { useHashRoute, type ActiveTab } from './hooks/useHashRoute.js';
import { CollectionItemFormModal } from './components/CollectionItemFormModal.js';
import { CatalogEntityEditModal } from './components/CatalogEntityEditModal.js';
import { PlaylogFormModal } from './components/PlaylogFormModal.js';
import { WantedGameFormModal } from './components/WantedGameFormModal.js';
import { HallOfFameFormModal } from './components/HallOfFameFormModal.js';
import { OptionsModal } from './components/OptionsModal.js';
import {
  offlineDb,
  queueOrExecuteMutation,
  type CachedWantedGame,
} from './db/offline-db.js';

const StoreTab = lazy(() => import('./tabs/StoreTab.js').then((m) => ({ default: m.StoreTab })));
const ExplorerTab = lazy(() =>
  import('./tabs/ExplorerTab.js').then((m) => ({ default: m.ExplorerTab }))
);
const BacklogTab = lazy(() =>
  import('./tabs/BacklogTab.js').then((m) => ({ default: m.BacklogTab }))
);
const HallOfFameTab = lazy(() =>
  import('./tabs/HallOfFameTab.js').then((m) => ({ default: m.HallOfFameTab }))
);
const WantedTab = lazy(() =>
  import('./tabs/WantedTab.js').then((m) => ({ default: m.WantedTab }))
);
const StashTab = lazy(() =>
  import('./tabs/StashTab.js').then((m) => ({ default: m.StashTab }))
);
const CatalogTab = lazy(() =>
  import('./tabs/CatalogTab.js').then((m) => ({ default: m.CatalogTab }))
);
const AnalyticsTab = lazy(() =>
  import('./tabs/AnalyticsTab.js').then((m) => ({ default: m.AnalyticsTab }))
);
const PublicTab = lazy(() => import('./tabs/PublicTab.js').then((m) => ({ default: m.PublicTab })));
const BarcodeScannerModal = lazy(() =>
  import('./components/BarcodeScannerModal.js').then((m) => ({ default: m.BarcodeScannerModal }))
);

const TabFallback: React.FC = () => (
  <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-10 text-center text-xs text-slate-400">
    Loading…
  </div>
);

interface AppShellProps {
  modalProps: Parameters<React.ComponentProps<typeof AppDataProvider>['children']>[0];
}

const AppShell: React.FC<AppShellProps> = ({ modalProps }) => {
  const { t, i18n } = useTranslation();
  const { activeTab, routeParams, navigate, setQueryParam } = useHashRoute();
  const {
    locale,
    isOnline,
    syncing,
    syncError,
    hidePrices,
    setHidePrices,
    includeFamily,
    setIncludeFamily,
    catalogGames,
    gameEntries,
    lookups,
    setLookups,
    pendingMutationsCount,
    failedMutations,
    handleSync,
    loadFromIndexedDb,
    openCollectionModal,
    appOptions,
  } = useAppData();

  const [optionsOpen, setOptionsOpen] = useState(false);

  const toggleLanguage = () => {
    const next = locale === 'es' ? 'en' : 'es';
    i18n.changeLanguage(next);
    localStorage.setItem('vgdb_locale', next);
  };

  const allNavTabs: ReadonlyArray<{
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'store', label: t('nav.storeMode'), icon: Search },
    { id: 'explorer', label: t('nav.explorer'), icon: Layers },
    { id: 'backlog', label: t('nav.backlog'), icon: Trophy },
    { id: 'hallOfFame', label: t('nav.hallOfFame'), icon: Crown },
    { id: 'wanted', label: t('nav.wanted'), icon: Bookmark },
    { id: 'stash', label: t('nav.stash'), icon: Archive },
    { id: 'catalog', label: t('nav.catalog'), icon: Database },
    { id: 'analytics', label: t('nav.analytics'), icon: BarChart3 },
    { id: 'public', label: t('nav.publicProfile'), icon: Share2 },
  ];

  const navTabs = allNavTabs.filter((item) => {
    if (item.id === 'store' || item.id === 'explorer') return true;
    return appOptions.visibleTabs[item.id];
  });

  useEffect(() => {
    if (!window.location.hash && appOptions.defaultTab !== 'store') {
      const target = navTabs.some((item) => item.id === appOptions.defaultTab)
        ? appOptions.defaultTab
        : 'store';
      if (target !== 'store') {
        navigate(target);
      }
    }
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!navTabs.some((item) => item.id === activeTab)) {
      const fallback = navTabs.some((item) => item.id === appOptions.defaultTab)
        ? appOptions.defaultTab
        : 'store';
      navigate(fallback);
    }
  }, [activeTab, navTabs, appOptions.defaultTab, navigate]);

  const {
    scannerOpen,
    setScannerOpen,
    formModalOpen,
    setFormModalOpen,
    formMode,
    modalCategory,
    selectedGameForModal,
    editingCollectionItem,
    setEditingCollectionItem,
    bumpExplorerRefresh,
    editingCatalogEntityType,
    setEditingCatalogEntityType,
    editingCatalogEntity,
    setEditingCatalogEntity,
    catalogModalOpen,
    setCatalogModalOpen,
    playlogModalOpen,
    setPlaylogModalOpen,
    editingPlaylog,
    setEditingPlaylog,
    preselectedGameForPlaylog,
    setPreselectedGameForPlaylog,
    wantedModalOpen,
    setWantedModalOpen,
    editingWantedGame,
    setEditingWantedGame,
    purchasingWantedId,
    setPurchasingWantedId,
    hallOfFameModalOpen,
    setHallOfFameModalOpen,
    editingHallOfFame,
    setEditingHallOfFame,
    preselectedGameEntryForHallOfFame,
    setPreselectedGameEntryForHallOfFame,
    preselectedGameForHallOfFame,
    setPreselectedGameForHallOfFame,
    lightboxCover,
    setLightboxCover,
  } = modalProps;

  const [pendingBarcodeAfterCatalog, setPendingBarcodeAfterCatalog] = useState<{
    code: string;
    platformId: number | null;
    marketId: number | null;
  } | null>(null);

  const anyModalOpen =
    scannerOpen ||
    formModalOpen ||
    catalogModalOpen ||
    playlogModalOpen ||
    wantedModalOpen ||
    hallOfFameModalOpen ||
    optionsOpen ||
    Boolean(lightboxCover);

  const modalHistoryPushedRef = useRef(false);

  useEffect(() => {
    if (anyModalOpen) {
      if (!modalHistoryPushedRef.current) {
        window.history.pushState({ ...(window.history.state ?? {}), __modalOpen: true }, '');
        modalHistoryPushedRef.current = true;
      }
    } else if (modalHistoryPushedRef.current) {
      modalHistoryPushedRef.current = false;
      window.history.back();
    }
  }, [anyModalOpen]);

  useEffect(() => {
    const onPopState = () => {
      if (!anyModalOpen || !modalHistoryPushedRef.current) return;
      modalHistoryPushedRef.current = false;

      if (lightboxCover) {
        setLightboxCover(null);
      } else if (scannerOpen) {
        setScannerOpen(false);
      } else if (formModalOpen) {
        setFormModalOpen(false);
        setEditingCollectionItem(null);
        setPurchasingWantedId(null);
        setPendingBarcodeAfterCatalog(null);
      } else if (catalogModalOpen) {
        setCatalogModalOpen(false);
        setEditingCatalogEntityType(null);
        setEditingCatalogEntity(null);
      } else if (playlogModalOpen) {
        setPlaylogModalOpen(false);
        setEditingPlaylog(null);
        setPreselectedGameForPlaylog(null);
      } else if (wantedModalOpen) {
        setWantedModalOpen(false);
        setEditingWantedGame(null);
      } else if (hallOfFameModalOpen) {
        setHallOfFameModalOpen(false);
        setEditingHallOfFame(null);
        setPreselectedGameEntryForHallOfFame(null);
        setPreselectedGameForHallOfFame(null);
      } else if (optionsOpen) {
        setOptionsOpen(false);
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [
    anyModalOpen,
    lightboxCover,
    scannerOpen,
    formModalOpen,
    catalogModalOpen,
    playlogModalOpen,
    wantedModalOpen,
    hallOfFameModalOpen,
    optionsOpen,
    setLightboxCover,
    setScannerOpen,
    setFormModalOpen,
    setEditingCollectionItem,
    setPurchasingWantedId,
    setCatalogModalOpen,
    setEditingCatalogEntityType,
    setEditingCatalogEntity,
    setPlaylogModalOpen,
    setEditingPlaylog,
    setPreselectedGameForPlaylog,
    setWantedModalOpen,
    setEditingWantedGame,
    setHallOfFameModalOpen,
    setEditingHallOfFame,
    setPreselectedGameEntryForHallOfFame,
    setPreselectedGameForHallOfFame,
  ]);

  useEffect(() => {
    if (!anyModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [anyModalOpen]);

  const handlePurchasedFromWanted = (wanted: CachedWantedGame) => {
    setPurchasingWantedId(wanted.id);
    const matched = wanted.gameId
      ? catalogGames.find((g) => g.id === wanted.gameId) ?? null
      : null;
    openCollectionModal({
      mode: 'collection-item',
      category: 'games',
      preselectedGame: matched,
      editingItem: {
        platformId: wanted.platformId,
        price: wanted.maxPrice,
        notes: matched ? '' : wanted.name,
      },
    });
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-20 md:pb-8">
      {/* Top Header Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-500/40 bg-indigo-500/15 shadow-lg shadow-indigo-500/10">
              <Gamepad2 className="h-6 w-6 text-indigo-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold leading-tight tracking-tight text-white">
                  {t('appTitle')}
                </h1>
                <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-[11px] font-semibold text-indigo-300">
                  {t('headerStats', { games: catalogGames.length, copies: gameEntries.length })}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <p className="hidden text-xs text-slate-400 sm:block">{t('appSubtitle')}</p>
                <span className="rounded-full border border-slate-700/70 bg-slate-900/80 px-1.5 py-0.2 font-mono text-[9px] font-medium text-slate-400">
                  v{APP_VERSION}
                </span>
              </div>
            </div>
          </div>

          {/* Global Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleSync(true)}
              title={isOnline && syncError ? syncError : undefined}
              className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-60 ${
                !isOnline
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  : syncError
                    ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                    : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              }`}
            >
              {!isOnline ? (
                <WifiOff className="h-3.5 w-3.5" />
              ) : syncError ? (
                <AlertTriangle className="h-3.5 w-3.5" />
              ) : (
                <Wifi className="h-3.5 w-3.5" />
              )}
              <span className="hidden md:inline">
                {!isOnline
                  ? t('toggles.offline')
                  : syncError
                    ? t('toggles.syncError')
                    : t('toggles.online')}
              </span>
              <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} />
              {pendingMutationsCount > 0 && (
                <span className="ml-1 rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-bold text-slate-950">
                  {pendingMutationsCount}
                </span>
              )}
            </button>

            {appOptions.showIncludeFamilyButton && (
              <button
                type="button"
                onClick={() => setIncludeFamily((v) => !v)}
                className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
                  includeFamily
                    ? 'border-blue-500/40 bg-blue-500/15 text-blue-300'
                    : 'border-slate-800 bg-slate-900 text-slate-400'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>{includeFamily ? t('toggles.includeFamily') : t('toggles.personalOnly')}</span>
              </button>
            )}

            {appOptions.showHidePricesButton && (
              <button
                type="button"
                onClick={() => setHidePrices((v) => !v)}
                className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
                  hidePrices
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                    : 'border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {hidePrices ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                <span>{hidePrices ? t('toggles.showPrices') : t('toggles.hidePrices')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setOptionsOpen(true)}
              title={t('options.title')}
              className="relative flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <Settings className="h-3.5 w-3.5 text-indigo-400" />
              <span className="hidden sm:inline">{t('options.button')}</span>
              {failedMutations.length > 0 && (
                <span className="ml-0.5 rounded-full bg-rose-500 px-1.5 py-0.2 text-[10px] font-bold text-white">
                  {failedMutations.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={toggleLanguage}
              className="flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Globe className="h-3.5 w-3.5 text-indigo-400" />
              <span>{locale.toUpperCase()}</span>
            </button>
          </div>
        </div>

        {/* Desktop Navigation Bar */}
        <nav className="mx-auto hidden max-w-7xl gap-1 px-4 pb-2 md:flex">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigate(tab.id)}
                className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto max-w-7xl px-4 py-5">
        <Suspense fallback={<TabFallback />}>
          {activeTab === 'store' && <StoreTab />}
          {activeTab === 'explorer' && (
            <ExplorerTab
              initialCategory={routeParams.get('cat')}
              onCategoryChange={(cat) => setQueryParam('cat', cat === 'games' ? null : cat)}
            />
          )}
          {activeTab === 'backlog' && (
            <BacklogTab
              initialStatus={routeParams.get('status')}
              onStatusChange={(status) =>
                setQueryParam('status', status === 'ALL' ? null : status)
              }
            />
          )}
          {activeTab === 'wanted' && <WantedTab onPurchased={handlePurchasedFromWanted} />}
          {activeTab === 'stash' && <StashTab />}
          {activeTab === 'catalog' && (
            <CatalogTab
              initialSubTab={routeParams.get('sub')}
              onSubTabChange={(sub) => setQueryParam('sub', sub === 'games' ? null : sub)}
            />
          )}
          {activeTab === 'analytics' && <AnalyticsTab />}
          {activeTab === 'hallOfFame' && <HallOfFameTab />}
          {activeTab === 'public' && <PublicTab />}
        </Suspense>
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-slate-800 bg-slate-950/95 px-1 py-2 backdrop-blur-md md:hidden">
        {navTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigate(tab.id)}
              className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl px-1 py-1 text-[8px] leading-tight font-medium ${
                active ? 'text-indigo-400' : 'text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span className="truncate max-w-full">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Barcode Scanner Modal (lazy-loaded & mounted only when open) */}
      {scannerOpen && (
        <Suspense fallback={null}>
          <BarcodeScannerModal
            isOpen={scannerOpen}
            onClose={() => setScannerOpen(false)}
            catalogGames={catalogGames}
            lookups={lookups}
            gameEntries={gameEntries}
            onBarcodeResolved={(
              code,
              matchedGameId,
              matchedPlatformId,
              matchedMarketId,
              matchedWantedId
            ) => {
              setScannerOpen(false);
              const matched = matchedGameId
                ? catalogGames.find((g) => g.id === matchedGameId) ?? null
                : null;
              openCollectionModal({
                mode: 'collection-item',
                category: 'games',
                preselectedGame: matched,
                purchasingWantedId: matchedWantedId ?? null,
                editingItem: {
                  barcode: code,
                  ...(matchedPlatformId ? { platformId: matchedPlatformId } : {}),
                  ...(matchedMarketId ? { marketId: matchedMarketId } : {}),
                },
              });
            }}
            onCreateCatalogGame={(code, platformId, marketId) => {
              setScannerOpen(false);
              setPendingBarcodeAfterCatalog({
                code,
                platformId: platformId ?? null,
                marketId: marketId ?? null,
              });
              openCollectionModal({
                mode: 'catalog-game',
                preselectedGame: null,
                editingItem: {
                  ...(platformId ? { platformId } : {}),
                  ...(marketId ? { marketId } : {}),
                },
              });
            }}
          />
        </Suspense>
      )}

      {/* Collection Item / Catalog Game Modal (mounted only when open) */}
      {formModalOpen && (
        <CollectionItemFormModal
          isOpen={formModalOpen}
          mode={formMode}
          initialCategory={modalCategory}
          preselectedGame={selectedGameForModal}
          editingItem={editingCollectionItem}
          lookups={lookups}
          catalogGames={catalogGames}
          onClose={() => {
            setFormModalOpen(false);
            setEditingCollectionItem(null);
            setPurchasingWantedId(null);
            setPendingBarcodeAfterCatalog(null);
          }}
          onSuccess={async (result) => {
            setFormModalOpen(false);
            setEditingCollectionItem(null);
            if (pendingBarcodeAfterCatalog && result?.createdCatalogGame) {
              const pendingBarcode = pendingBarcodeAfterCatalog;
              const createdGame = result.createdCatalogGame;
              setPendingBarcodeAfterCatalog(null);

              const resolvedPlatformId =
                pendingBarcode.platformId ?? createdGame.originalPlatformId ?? null;
              const linkPayload = {
                barcode: pendingBarcode.code,
                gameId: createdGame.id,
                platformId: resolvedPlatformId,
                marketId: pendingBarcode.marketId,
              };
              if (!navigator.onLine || createdGame.id < 0) {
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
                } catch {
                  await queueOrExecuteMutation('LINK_BARCODE', linkPayload);
                }
              }
              await loadFromIndexedDb();
              openCollectionModal({
                mode: 'collection-item',
                category: 'games',
                preselectedGame: createdGame,
                editingItem: {
                  barcode: pendingBarcode.code,
                  ...(resolvedPlatformId ? { platformId: resolvedPlatformId } : {}),
                  ...(pendingBarcode.marketId ? { marketId: pendingBarcode.marketId } : {}),
                },
              });
              return;
            }
            if (purchasingWantedId !== null) {
              const targetWantedId = purchasingWantedId;
              setPurchasingWantedId(null);
              const purchasedEntryId = result?.createdEntryId ?? null;
              const targetWanted = (lookups?.wantedGames ?? []).find(
                (w) => w.id === targetWantedId
              );
              const upsertPayload = {
                id: targetWantedId,
                name: targetWanted?.name ?? 'Game',
                platformId: targetWanted?.platformId ?? null,
                maxPrice: targetWanted?.maxPrice ?? null,
                gameId: targetWanted?.gameId ?? null,
                addedDate: targetWanted?.addedDate ?? null,
                purchasedGameEntryId: purchasedEntryId,
              };
              if (
                targetWantedId > 0 &&
                (!purchasedEntryId || purchasedEntryId > 0) &&
                navigator.onLine
              ) {
                try {
                  const res = await fetch(`/api/v1/wanted-games/${targetWantedId}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ purchasedGameEntryId: purchasedEntryId }),
                    signal: AbortSignal.timeout(5000),
                  });
                  if (!res.ok) throw new Error('Update wanted failed');
                } catch {
                  await queueOrExecuteMutation('UPSERT_WANTED_GAME', upsertPayload);
                }
              } else {
                await queueOrExecuteMutation('UPSERT_WANTED_GAME', upsertPayload);
              }
              if (lookups) {
                const updatedBundle = {
                  ...lookups,
                  wantedGames: (lookups.wantedGames ?? []).map((w) =>
                    w.id === targetWantedId ? { ...w, purchasedGameEntryId: purchasedEntryId } : w
                  ),
                };
                setLookups(updatedBundle);
                await offlineDb.lookupBundles.put(updatedBundle);
              }
            }
            await loadFromIndexedDb();
            bumpExplorerRefresh();
            if (isOnline) {
              await handleSync();
              bumpExplorerRefresh();
            }
          }}
        />
      )}

      {/* Catalog Entity Edit/Create Modal (mounted only when open) */}
      {catalogModalOpen && (
        <CatalogEntityEditModal
          isOpen={catalogModalOpen}
          entityType={editingCatalogEntityType}
          entity={editingCatalogEntity}
          lookups={lookups}
          onClose={() => {
            setCatalogModalOpen(false);
            setEditingCatalogEntityType(null);
            setEditingCatalogEntity(null);
          }}
          onSuccess={async () => {
            setCatalogModalOpen(false);
            setEditingCatalogEntityType(null);
            setEditingCatalogEntity(null);
            await loadFromIndexedDb();
            if (isOnline) {
              await handleSync();
            }
          }}
        />
      )}

      {/* Backlog Playlog Modal (mounted only when open) */}
      {playlogModalOpen && (
        <PlaylogFormModal
          isOpen={playlogModalOpen}
          editingPlaylog={editingPlaylog}
          preselectedGame={preselectedGameForPlaylog}
          catalogGames={catalogGames}
          lookups={lookups}
          onClose={() => {
            setPlaylogModalOpen(false);
            setEditingPlaylog(null);
            setPreselectedGameForPlaylog(null);
          }}
          onSuccess={async (result) => {
            if (result && lookups) {
              const prevPlaylogs = lookups.playlogs ?? [];
              const nextPlaylogs =
                result.action === 'delete' && result.deletedId
                  ? prevPlaylogs.filter((p) => p.id !== result.deletedId)
                  : result.action === 'upsert' && result.playlog
                    ? [result.playlog, ...prevPlaylogs.filter((p) => p.id !== result.playlog!.id)]
                    : prevPlaylogs;
              const updatedBundle = { ...lookups, playlogs: nextPlaylogs };
              setLookups(updatedBundle);
              await offlineDb.lookupBundles.put(updatedBundle);
            }
            setPlaylogModalOpen(false);
            setEditingPlaylog(null);
            setPreselectedGameForPlaylog(null);
            bumpExplorerRefresh();
            if (isOnline) {
              await handleSync();
              bumpExplorerRefresh();
            }
          }}
        />
      )}

      {/* Wanted Game Modal (mounted only when open) */}
      {wantedModalOpen && (
        <WantedGameFormModal
          isOpen={wantedModalOpen}
          editingWantedGame={editingWantedGame}
          catalogGames={catalogGames}
          lookups={lookups}
          onClose={() => {
            setWantedModalOpen(false);
            setEditingWantedGame(null);
          }}
          onSuccess={async (result) => {
            if (result && lookups) {
              const prevWanted = lookups.wantedGames ?? [];
              const nextWanted =
                result.action === 'delete' && result.deletedId
                  ? prevWanted.filter((w) => w.id !== result.deletedId)
                  : result.action === 'upsert' && result.wantedGame
                    ? [
                        result.wantedGame,
                        ...prevWanted.filter((w) => w.id !== result.wantedGame!.id),
                      ]
                    : prevWanted;
              const updatedBundle = { ...lookups, wantedGames: nextWanted };
              setLookups(updatedBundle);
              await offlineDb.lookupBundles.put(updatedBundle);
            }
            setWantedModalOpen(false);
            setEditingWantedGame(null);
            if (isOnline) {
              await handleSync();
            }
          }}
          onPurchased={handlePurchasedFromWanted}
        />
      )}

      {/* Hall of Fame Modal (mounted only when open) */}
      {hallOfFameModalOpen && (
        <HallOfFameFormModal
          isOpen={hallOfFameModalOpen}
          editingHallOfFame={editingHallOfFame}
          preselectedGameEntry={preselectedGameEntryForHallOfFame}
          preselectedGame={preselectedGameForHallOfFame}
          catalogGames={catalogGames}
          gameEntries={gameEntries}
          lookups={lookups}
          onClose={() => {
            setHallOfFameModalOpen(false);
            setEditingHallOfFame(null);
            setPreselectedGameEntryForHallOfFame(null);
            setPreselectedGameForHallOfFame(null);
          }}
          onSuccess={async (result) => {
            if (result && lookups) {
              const prevList = lookups.hallOfFame ?? [];
              const nextList =
                result.action === 'delete' && result.deletedId
                  ? prevList.filter((h) => h.id !== result.deletedId)
                  : result.action === 'upsert' && result.item
                    ? [
                        ...prevList.filter(
                          (h) =>
                            h.id !== result.item!.id &&
                            h.gameEntryId !== result.item!.gameEntryId
                        ),
                        result.item,
                      ]
                    : prevList;
              const updatedBundle = { ...lookups, hallOfFame: nextList };
              setLookups(updatedBundle);
              await offlineDb.lookupBundles.put(updatedBundle);
            }
            setHallOfFameModalOpen(false);
            setEditingHallOfFame(null);
            setPreselectedGameEntryForHallOfFame(null);
            setPreselectedGameForHallOfFame(null);
            if (isOnline) {
              await handleSync();
            }
          }}
        />
      )}

      {/* Options Modal (mounted only when open) */}
      {optionsOpen && (
        <OptionsModal isOpen={optionsOpen} onClose={() => setOptionsOpen(false)} />
      )}

      {/* Full-Size Cover Lightbox Preview Modal */}
      {lightboxCover && (
        <div
          onClick={() => setLightboxCover(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-md overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-4 pb-3">
              <h4 className="truncate text-sm font-bold text-white">{lightboxCover.title}</h4>
              <button
                type="button"
                onClick={() => setLightboxCover(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <img
              src={lightboxCover.url}
              alt={lightboxCover.title}
              className="max-h-[75vh] w-auto mx-auto rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <AppDataProvider>{(modalProps) => <AppShell modalProps={modalProps} />}</AppDataProvider>
  );
};
