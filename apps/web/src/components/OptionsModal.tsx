import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Settings, RefreshCw, RotateCcw, Download, Upload, Image, Trash2, Loader2, ChevronDown, Cloud, AlertTriangle } from 'lucide-react';
import {
  APP_VERSION,
  COLLECTION_CATEGORIES,
  OWNERSHIP_TYPES,
  type OwnershipType,
  type ResolveCoversBatchResponse,
} from '@videogames-db/shared';
import {
  useAppData,
  type DateFormatOption,
  type OwnershipFilter,
} from '../context/AppDataContext.js';
import type { ActiveTab } from '../hooks/useHashRoute.js';
import {
  exportFullJsonBackup,
  exportDatabaseJsonBackup,
  exportAllDataJsonBackup,
  buildAllDataBackupPayload,
  exportFullCsvBackup,
  exportGamesCustomCsv,
} from '../utils/export.js';
import {
  requestGoogleDriveToken,
  uploadBackupToGoogleDrive,
  listGoogleDriveBackups,
  downloadGoogleDriveBackup,
  type DriveBackupFile,
} from '../utils/google-drive.js';
import { SteamImportModal } from './SteamImportModal.js';
import { StoreLogo } from './StoreLogo.js';

interface OptionsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const OptionsModal: React.FC<OptionsModalProps> = ({ isOpen, onClose }) => {
  const { t, i18n } = useTranslation();
  const {
    locale,
    collator,
    catalogGames,
    gameEntries,
    lookups,
    lookupMaps,
    syncing,
    handleSync,
    applyResolvedCovers,
    formatDate,
    failedMutations,
    retryFailedMutations,
    discardFailedMutation,
    appOptions,
    updateAppOptions,
    resetAppOptions,
    setHidePrices,
    setOwnershipFilter,
  } = useAppData();

  const [coverTaskBusy, setCoverTaskBusy] = useState(false);
  const [coverStatusMsg, setCoverStatusMsg] = useState<string | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [showRestoreButtons, setShowRestoreButtons] = useState(false);
  const [steamImportOpen, setSteamImportOpen] = useState(false);
  const [gdriveClientId, setGdriveClientId] = useState<string>(() => {
    try {
      const envClientId = (import.meta as unknown as { env?: Record<string, string | undefined> })
        .env?.VITE_GOOGLE_CLIENT_ID;
      return localStorage.getItem('vgdb_gdrive_client_id') ?? envClientId ?? '';
    } catch {
      return '';
    }
  });
  const [gdriveBusy, setGdriveBusy] = useState(false);
  const [gdriveFiles, setGdriveFiles] = useState<DriveBackupFile[] | null>(null);
  const restoreCollectionInputRef = useRef<HTMLInputElement | null>(null);
  const restoreDatabaseInputRef = useRef<HTMLInputElement | null>(null);
  const restoreAllInputRef = useRef<HTMLInputElement | null>(null);

  const postRestorePayload = async (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    parsed: Record<string, any>,
    kind?: 'collection' | 'database' | 'all'
  ) => {
    const resolvedKind =
      kind ??
      (parsed.database && parsed.collectionData
        ? 'all'
        : parsed.collection
          ? 'collection'
          : 'database');
    const endpoint =
      resolvedKind === 'collection'
        ? '/api/v1/sync/restore-collection'
        : resolvedKind === 'database'
          ? '/api/v1/sync/restore-database'
          : '/api/v1/sync/restore-all';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(parsed),
    });
    if (!res.ok) throw new Error('Restore failed');
    await handleSync(true);
  };

  const handleRestoreJsonFile = async (
    file: File,
    kind: 'collection' | 'database' | 'all'
  ) => {
    const confirmKey =
      kind === 'collection'
        ? 'options.restoreCollectionConfirm'
        : kind === 'database'
          ? 'options.restoreDatabaseConfirm'
          : 'options.restoreAllConfirm';
    if (!window.confirm(t(confirmKey))) return;

    setRestoreBusy(true);
    setCoverStatusMsg(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await postRestorePayload(parsed, kind);
      setCoverStatusMsg(t('options.restoreSuccess'));
    } catch {
      setCoverStatusMsg(t('options.restoreError'));
    } finally {
      setRestoreBusy(false);
    }
  };

  const handleGdriveClientIdChange = (val: string) => {
    setGdriveClientId(val);
    try {
      localStorage.setItem('vgdb_gdrive_client_id', val.trim());
    } catch {
      // Ignore storage errors
    }
  };

  const handleUploadToGoogleDrive = async () => {
    if (!gdriveClientId.trim()) {
      setCoverStatusMsg(t('options.googleDriveClientIdMissing'));
      return;
    }
    setGdriveBusy(true);
    setCoverStatusMsg(t('options.googleDriveUploading'));
    try {
      const token = await requestGoogleDriveToken(gdriveClientId);
      const payload = buildAllDataBackupPayload({ gameEntries, catalogGames, lookups });
      const dateStamp = new Date().toISOString().slice(0, 10);
      const timeStamp = new Date().toISOString().slice(11, 16).replace(':', '');
      const filename = `videogames-all-data-${dateStamp}-${timeStamp}.json`;
      const uploaded = await uploadBackupToGoogleDrive(
        token,
        filename,
        JSON.stringify(payload, null, 2)
      );
      setCoverStatusMsg(t('options.googleDriveUploaded', { name: uploaded.name }));
      if (gdriveFiles !== null) {
        setGdriveFiles((prev) => (prev ? [uploaded, ...prev] : [uploaded]));
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      setCoverStatusMsg(t('options.googleDriveError', { message }));
    } finally {
      setGdriveBusy(false);
    }
  };

  const handleListGoogleDriveBackups = async () => {
    if (!gdriveClientId.trim()) {
      setCoverStatusMsg(t('options.googleDriveClientIdMissing'));
      return;
    }
    setGdriveBusy(true);
    setCoverStatusMsg(t('options.googleDriveLoadingList'));
    try {
      const token = await requestGoogleDriveToken(gdriveClientId);
      const files = await listGoogleDriveBackups(token);
      setGdriveFiles(files);
      setCoverStatusMsg(files.length === 0 ? t('options.googleDriveNoFiles') : null);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      setCoverStatusMsg(t('options.googleDriveError', { message }));
    } finally {
      setGdriveBusy(false);
    }
  };

  const handleRestoreFromGoogleDrive = async (file: DriveBackupFile) => {
    if (!window.confirm(t('options.restoreAllConfirm'))) return;
    setRestoreBusy(true);
    setGdriveBusy(true);
    setCoverStatusMsg(null);
    try {
      const token = await requestGoogleDriveToken(gdriveClientId);
      const parsed = await downloadGoogleDriveBackup(token, file.id);
      await postRestorePayload(parsed);
      setCoverStatusMsg(t('options.restoreSuccess'));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      setCoverStatusMsg(t('options.googleDriveError', { message }));
    } finally {
      setRestoreBusy(false);
      setGdriveBusy(false);
    }
  };

  if (!isOpen) return null;

  const handleSearchMissingCovers = async () => {
    const missingIds = catalogGames.filter((g) => !g.coverUrl).map((g) => g.id);
    if (missingIds.length === 0) {
      setCoverStatusMsg(t('options.noMissingCovers'));
      return;
    }
    setCoverTaskBusy(true);
    let foundTotal = 0;
    try {
      for (let i = 0; i < missingIds.length; i += 25) {
        const batch = missingIds.slice(i, i + 25);
        setCoverStatusMsg(
          t('options.searchingCoversProgress', {
            done: Math.min(i + batch.length, missingIds.length),
            total: missingIds.length,
          })
        );
        const res = await fetch('/api/v1/metadata/covers/resolve-batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ gameIds: batch }),
        });
        if (res.ok) {
          const data = (await res.json()) as ResolveCoversBatchResponse;
          const resolved = (data.resolved ?? [])
            .filter((r): r is { gameId: number; coverUrl: string; source: string } => Boolean(r.coverUrl))
            .map((r) => ({ gameId: r.gameId, coverUrl: r.coverUrl }));
          if (resolved.length > 0) {
            foundTotal += resolved.length;
            await applyResolvedCovers(resolved);
          }
        }
      }
      setCoverStatusMsg(
        t('options.missingCoversResult', { found: foundTotal, total: missingIds.length })
      );
    } finally {
      setCoverTaskBusy(false);
    }
  };

  const handleRefreshDiskCache = async () => {
    setCoverTaskBusy(true);
    try {
      const res = await fetch('/api/v1/metadata/covers/refresh-disk-cache', {
        method: 'POST',
      });
      if (res.ok) {
        const data = (await res.json()) as { clearedFiles?: number };
        setCoverStatusMsg(
          t('options.diskCacheRefreshed', { count: data.clearedFiles ?? 0 })
        );
      }
    } finally {
      setCoverTaskBusy(false);
    }
  };

  const handleCleanOrphanImages = async () => {
    setCoverTaskBusy(true);
    try {
      const res = await fetch('/api/v1/metadata/covers/clean-orphans', {
        method: 'POST',
      });
      if (res.ok) {
        const data = (await res.json()) as {
          deletedFiles?: number;
          keptFiles?: number;
          freedBytes?: number;
        };
        const mb = ((data.freedBytes ?? 0) / (1024 * 1024)).toFixed(2);
        setCoverStatusMsg(
          t('options.orphanImagesCleaned', {
            deleted: data.deletedFiles ?? 0,
            kept: data.keptFiles ?? 0,
            mb,
          })
        );
      }
    } finally {
      setCoverTaskBusy(false);
    }
  };

  const setLanguage = (lang: 'es' | 'en') => {
    i18n.changeLanguage(lang);
    try {
      localStorage.setItem('vgdb_locale', lang);
    } catch {
      // Ignore storage errors
    }
  };

  const sortedStores = [...(lookups?.stores ?? [])].sort((a, b) =>
    collator.compare(a.name, b.name)
  );
  const sortedMarkets = [...(lookups?.markets ?? [])].sort((a, b) =>
    collator.compare(locale === 'en' ? a.nameEn : a.nameEs, locale === 'en' ? b.nameEn : b.nameEs)
  );

  const landingTabOptions: Array<{ id: ActiveTab; label: string; visible: boolean }> = [
    { id: 'store', label: t('nav.storeMode'), visible: true },
    { id: 'explorer', label: t('nav.explorer'), visible: true },
    { id: 'backlog', label: t('nav.backlog'), visible: appOptions.visibleTabs.backlog },
    { id: 'hallOfFame', label: t('nav.hallOfFame'), visible: appOptions.visibleTabs.hallOfFame },
    { id: 'wanted', label: t('nav.wanted'), visible: appOptions.visibleTabs.wanted },
    { id: 'stash', label: t('nav.stash'), visible: appOptions.visibleTabs.stash },
    { id: 'catalog', label: t('nav.catalog'), visible: appOptions.visibleTabs.catalog },
    { id: 'analytics', label: t('nav.analytics'), visible: appOptions.visibleTabs.analytics },
    { id: 'public', label: t('nav.publicProfile'), visible: appOptions.visibleTabs.public },
  ];

  const viewCheckboxes: Array<{
    key: keyof typeof appOptions.visibleTabs;
    label: string;
  }> = [
    { key: 'backlog', label: t('nav.backlog') },
    { key: 'hallOfFame', label: t('nav.hallOfFame') },
    { key: 'wanted', label: t('nav.wanted') },
    { key: 'stash', label: t('nav.stash') },
    { key: 'catalog', label: t('nav.catalog') },
    { key: 'analytics', label: t('nav.analytics') },
    { key: 'public', label: t('nav.publicProfile') },
  ];

  const catalogSubCheckboxes: Array<{
    key: keyof typeof appOptions.visibleCatalogSubTabs;
    label: string;
  }> = [
    { key: 'games', label: t('catalogTabs.games') },
    { key: 'platforms', label: t('catalogTabs.platforms') },
    { key: 'stores', label: t('catalogTabs.stores') },
    { key: 'nfcTypes', label: t('catalogTabs.nfcTypes') },
    { key: 'nfcSeries', label: t('catalogTabs.nfcSeries') },
    { key: 'series', label: t('catalogTabs.series') },
    { key: 'companies', label: t('catalogTabs.companies') },
    { key: 'developers', label: t('catalogTabs.developers') },
    { key: 'genres', label: t('catalogTabs.genres') },
    { key: 'barcodes', label: t('catalogTabs.barcodes') },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4 backdrop-blur-sm overscroll-contain">
      <div className="flex max-h-[calc(100dvh-1rem)] sm:max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-5 pt-4 pb-3">
          <h3 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Settings className="h-5 w-5 text-indigo-400" />
            {t('options.title')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-4 text-sm">
          {/* Sync Conflicts (failed offline mutations) */}
          {failedMutations.length > 0 && (
            <section className="space-y-3 rounded-xl border border-rose-500/40 bg-rose-950/25 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-rose-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{t('options.syncConflictsTitle', { count: failedMutations.length })}</span>
                </h4>
                <button
                  type="button"
                  onClick={() => void retryFailedMutations()}
                  disabled={syncing}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/30 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} />
                  {t('options.syncConflictsRetryAll')}
                </button>
              </div>
              <div className="space-y-2">
                {failedMutations.map((m) => (
                  <div
                    key={m.clientMutationId}
                    className="flex items-start justify-between gap-3 rounded-lg border border-rose-500/25 bg-slate-950/70 p-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-rose-200">{m.action}</span>
                        <span className="text-[10px] text-slate-500">{formatDate(m.createdAt)}</span>
                      </div>
                      <p className="break-words text-[11px] text-rose-300/90">{m.lastError}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(t('options.syncConflictsDiscardConfirm'))) {
                          void discardFailedMutation(m.clientMutationId);
                        }
                      }}
                      className="shrink-0 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-300 hover:border-rose-500/50 hover:text-rose-200"
                    >
                      {t('options.syncConflictsDiscard')}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* General & Language */}
          <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/50 p-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
              {t('options.groups.general')}
            </h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  {t('options.language')}
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setLanguage('es')}
                    className={`flex-1 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      locale === 'es'
                        ? 'border-indigo-500 bg-indigo-600/25 text-white'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {t('options.languageEs')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLanguage('en')}
                    className={`flex-1 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      locale === 'en'
                        ? 'border-indigo-500 bg-indigo-600/25 text-white'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {t('options.languageEn')}
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  {t('options.defaultTab')}
                </label>
                <select
                  value={appOptions.defaultTab}
                  onChange={(e) =>
                    updateAppOptions({ defaultTab: e.target.value as ActiveTab })
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                >
                  {landingTabOptions
                    .filter((opt) => opt.visible)
                    .map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  {t('options.defaultOwnershipFilter')}
                </label>
                <select
                  value={appOptions.defaultOwnershipFilter}
                  onChange={(e) => {
                    const next = e.target.value as OwnershipFilter;
                    updateAppOptions({ defaultOwnershipFilter: next });
                    setOwnershipFilter(next);
                  }}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                >
                  {(['physical', 'owned', 'all', 'digital_and_sub', 'digital'] as const).map(
                    (opt) => (
                      <option key={opt} value={opt}>
                        {t(`toggles.ownershipFilter.${opt}`)}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>
          </section>

          {/* Header & Privacy */}
          <section className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/50 p-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
              {t('options.groups.headerControls')}
            </h4>
            <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={appOptions.showIncludeFamilyButton}
                onChange={(e) =>
                  updateAppOptions({ showIncludeFamilyButton: e.target.checked })
                }
              />
              {t('options.showIncludeFamily')}
            </label>
            <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={appOptions.showHidePricesButton}
                onChange={(e) =>
                  updateAppOptions({ showHidePricesButton: e.target.checked })
                }
              />
              {t('options.showHidePrices')}
            </label>
            <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-200">
              <input
                type="checkbox"
                checked={appOptions.hidePricesByDefault}
                onChange={(e) => {
                  const checked = e.target.checked;
                  updateAppOptions({ hidePricesByDefault: checked });
                  setHidePrices(checked);
                }}
              />
              {t('options.hidePricesByDefault')}
            </label>
          </section>

          {/* Visible Views */}
          <section className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/50 p-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
              {t('options.groups.views')}
            </h4>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {viewCheckboxes.map((v) => (
                <label
                  key={v.key}
                  className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-200"
                >
                  <input
                    type="checkbox"
                    checked={appOptions.visibleTabs[v.key]}
                    onChange={(e) => {
                      const nextVisible = {
                        ...appOptions.visibleTabs,
                        [v.key]: e.target.checked,
                      };
                      const patch: Partial<typeof appOptions> = { visibleTabs: nextVisible };
                      if (!e.target.checked && appOptions.defaultTab === v.key) {
                        patch.defaultTab = 'store';
                      }
                      updateAppOptions(patch);
                    }}
                  />
                  {v.label}
                </label>
              ))}
            </div>

            <div className="mt-2 rounded-lg border border-slate-800/80 bg-slate-900/60 p-3">
              <p className="mb-2 text-[11px] font-medium text-slate-400">
                {t('options.collectionSubViews')}
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {COLLECTION_CATEGORIES.map((cat) => {
                  const isLocked = cat === 'games';
                  return (
                    <label
                      key={cat}
                      className={`flex items-center gap-2 text-xs ${
                        isLocked
                          ? 'cursor-not-allowed text-slate-400 opacity-70'
                          : 'cursor-pointer text-slate-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isLocked ? true : appOptions.visibleCollectionCategories[cat]}
                        disabled={isLocked}
                        onChange={(e) => {
                          if (isLocked) return;
                          updateAppOptions({
                            visibleCollectionCategories: {
                              ...appOptions.visibleCollectionCategories,
                              [cat]: e.target.checked,
                            },
                          });
                        }}
                      />
                      {t(`categories.${cat}`)}
                    </label>
                  );
                })}
              </div>
            </div>

            {appOptions.visibleTabs.catalog && (
              <div className="mt-2 rounded-lg border border-slate-800/80 bg-slate-900/60 p-3">
                <p className="mb-2 text-[11px] font-medium text-slate-400">
                  {t('options.catalogSubViews')}
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {catalogSubCheckboxes.map((sc) => (
                    <label
                      key={sc.key}
                      className="flex cursor-pointer items-center gap-2 text-xs text-slate-300"
                    >
                      <input
                        type="checkbox"
                        checked={appOptions.visibleCatalogSubTabs[sc.key]}
                        onChange={(e) =>
                          updateAppOptions({
                            visibleCatalogSubTabs: {
                              ...appOptions.visibleCatalogSubTabs,
                              [sc.key]: e.target.checked,
                            },
                          })
                        }
                      />
                      {sc.label}
                    </label>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Form Defaults */}
          <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/50 p-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
              {t('options.groups.formDefaults')}
            </h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  {t('options.defaultStore')}
                </label>
                <select
                  value={appOptions.defaultStoreId ?? ''}
                  onChange={(e) =>
                    updateAppOptions({
                      defaultStoreId: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                >
                  <option value="">Auto</option>
                  {sortedStores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  {t('options.defaultRegion')}
                </label>
                <select
                  value={appOptions.defaultMarketId ?? ''}
                  onChange={(e) =>
                    updateAppOptions({
                      defaultMarketId: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                >
                  <option value="">Auto (PAL-ESP)</option>
                  {sortedMarkets.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.code} ({locale === 'en' ? m.nameEn : m.nameEs})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  {t('options.defaultOwnership')}
                </label>
                <select
                  value={appOptions.defaultOwnershipType}
                  onChange={(e) =>
                    updateAppOptions({
                      defaultOwnershipType: e.target.value as OwnershipType,
                    })
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                >
                  {OWNERSHIP_TYPES.map((ot) => (
                    <option key={ot} value={ot}>
                      {t(`fields.ownershipTypes.${ot}`)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* Display & Dates */}
          <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/50 p-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
              {t('options.groups.display')}
            </h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-center">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  {t('options.dateFormat')}
                </label>
                <select
                  value={appOptions.dateFormat}
                  onChange={(e) =>
                    updateAppOptions({ dateFormat: e.target.value as DateFormatOption })
                  }
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                >
                  <option value="auto">{t('options.dateFormats.auto')}</option>
                  <option value="dmy">{t('options.dateFormats.dmy')}</option>
                  <option value="mdy">{t('options.dateFormats.mdy')}</option>
                  <option value="ymd">{t('options.dateFormats.ymd')}</option>
                </select>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 pt-2 text-xs text-slate-200 sm:pt-5">
                <input
                  type="checkbox"
                  checked={appOptions.showDbIds}
                  onChange={(e) => updateAppOptions({ showDbIds: e.target.checked })}
                />
                {t('options.showDbIds')}
              </label>

              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-200 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={appOptions.showCatalogEnrichmentTool}
                  onChange={(e) =>
                    updateAppOptions({ showCatalogEnrichmentTool: e.target.checked })
                  }
                />
                {t('options.showCatalogEnrichmentTool')}
              </label>
            </div>
          </section>

          {/* Maintenance */}
          <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/50 p-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
              {t('options.groups.maintenance')}
            </h4>
            <label className="flex cursor-pointer items-center gap-2.5 text-xs text-rose-300">
              <input
                type="checkbox"
                checked={appOptions.allowCatalogDelete}
                onChange={(e) =>
                  updateAppOptions({ allowCatalogDelete: e.target.checked })
                }
              />
              {t('options.allowCatalogDelete')}
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleSync(true)}
                disabled={syncing}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                {t('options.forceSync')}
              </button>
              <button
                type="button"
                onClick={() => exportFullJsonBackup({ gameEntries, catalogGames, lookups })}
                className="flex items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 text-xs font-medium text-indigo-300 hover:bg-indigo-500/20"
              >
                <Download className="h-3.5 w-3.5" />
                {t('options.exportJson')}
              </button>
              <button
                type="button"
                onClick={() => exportDatabaseJsonBackup({ catalogGames, lookups })}
                className="flex items-center gap-1.5 rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 py-2 text-xs font-medium text-violet-300 hover:bg-violet-500/20"
              >
                <Download className="h-3.5 w-3.5" />
                {t('options.exportDatabaseJson')}
              </button>
              <button
                type="button"
                onClick={() => exportAllDataJsonBackup({ gameEntries, catalogGames, lookups })}
                className="flex items-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-300 hover:bg-sky-500/20"
              >
                <Download className="h-3.5 w-3.5" />
                {t('options.exportAllJson')}
              </button>
              <button
                type="button"
                onClick={() =>
                  exportFullCsvBackup({ gameEntries, lookups, lookupMaps, locale })
                }
                className="flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
              >
                <Download className="h-3.5 w-3.5" />
                {t('options.exportCsv')}
              </button>
              <button
                type="button"
                onClick={() => exportGamesCustomCsv({ gameEntries, lookupMaps, locale })}
                className="flex items-center gap-1.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20"
              >
                <Download className="h-3.5 w-3.5" />
                {t('options.exportCustomCsv')}
              </button>
              <button
                type="button"
                onClick={handleSearchMissingCovers}
                disabled={coverTaskBusy}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                <Image className="h-3.5 w-3.5 text-indigo-400" />
                {t('options.searchMissingCovers')}
              </button>
              <button
                type="button"
                onClick={handleRefreshDiskCache}
                disabled={coverTaskBusy}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5 text-amber-400" />
                {t('options.refreshDiskCache')}
              </button>
              <button
                type="button"
                onClick={handleCleanOrphanImages}
                disabled={coverTaskBusy}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                {t('options.cleanOrphanImages')}
              </button>
              <button
                type="button"
                onClick={() => {
                  resetAppOptions();
                  setHidePrices(false);
                  setOwnershipFilter('physical');
                }}
                className="flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t('options.resetDefaults')}
              </button>
              <button
                type="button"
                onClick={() => setSteamImportOpen(true)}
                className="flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25"
              >
                <StoreLogo storeName="Steam" className="h-3.5 w-3.5 shrink-0" />
                {t('steamImport.openBtn')}
              </button>
              <button
                type="button"
                onClick={() => setShowRestoreButtons((prev) => !prev)}
                aria-expanded={showRestoreButtons}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                <Upload className="h-3.5 w-3.5 text-indigo-400" />
                {t('options.showRestoreOptions')}
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${showRestoreButtons ? 'rotate-180' : ''}`}
                />
              </button>
            </div>
            {showRestoreButtons && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                <input
                  ref={restoreCollectionInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void handleRestoreJsonFile(f, 'collection');
                  }}
                />
                <button
                  type="button"
                  disabled={restoreBusy}
                  onClick={() => restoreCollectionInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-slate-900 px-3 py-2 text-xs font-medium text-indigo-300 hover:bg-indigo-500/15 disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {t('options.restoreCollectionJson')}
                </button>
                <input
                  ref={restoreDatabaseInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void handleRestoreJsonFile(f, 'database');
                  }}
                />
                <button
                  type="button"
                  disabled={restoreBusy}
                  onClick={() => restoreDatabaseInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-xl border border-violet-500/30 bg-slate-900 px-3 py-2 text-xs font-medium text-violet-300 hover:bg-violet-500/15 disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {t('options.restoreDatabaseJson')}
                </button>
                <input
                  ref={restoreAllInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void handleRestoreJsonFile(f, 'all');
                  }}
                />
                <button
                  type="button"
                  disabled={restoreBusy}
                  onClick={() => restoreAllInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-xl border border-sky-500/30 bg-slate-900 px-3 py-2 text-xs font-medium text-sky-300 hover:bg-sky-500/15 disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {t('options.restoreAllJson')}
                </button>
              </div>
            )}
            {restoreBusy && (
              <div className="flex items-center gap-2 text-xs text-indigo-300">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{t('options.restoringInProgress')}</span>
              </div>
            )}
            <div className="space-y-2.5 rounded-lg border border-slate-800 bg-slate-900/60 p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-sky-300">
                <Cloud className="h-4 w-4" />
                <span>{t('options.googleDriveTitle')}</span>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-400">
                  {t('options.googleDriveClientIdLabel')}
                </label>
                <input
                  type="text"
                  value={gdriveClientId}
                  onChange={(e) => handleGdriveClientIdChange(e.target.value)}
                  placeholder="1234567890-abc.apps.googleusercontent.com"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-[11px] text-white placeholder-slate-600"
                />
                <p className="mt-1 text-[10px] text-slate-500">
                  {t('options.googleDriveClientIdHint', {
                    origin: typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3001',
                  })}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={gdriveBusy || restoreBusy}
                  onClick={() => void handleUploadToGoogleDrive()}
                  className="flex items-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-300 hover:bg-sky-500/20 disabled:opacity-50"
                >
                  <Cloud className="h-3.5 w-3.5" />
                  {t('options.googleDriveUpload')}
                </button>
                <button
                  type="button"
                  disabled={gdriveBusy || restoreBusy}
                  onClick={() => void handleListGoogleDriveBackups()}
                  className="flex items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 text-xs font-medium text-indigo-300 hover:bg-indigo-500/20 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t('options.googleDriveList')}
                </button>
              </div>
              {gdriveFiles && gdriveFiles.length > 0 && (
                <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/70 p-2">
                  {gdriveFiles.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-900/70 px-2.5 py-1.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-mono text-[11px] text-slate-200">{f.name}</p>
                        <p className="text-[10px] text-slate-400">
                          {f.modifiedTime ? new Date(f.modifiedTime).toLocaleString() : ''}
                          {f.size ? ` · ${(Number(f.size) / 1024 / 1024).toFixed(2)} MB` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={gdriveBusy || restoreBusy}
                        onClick={() => void handleRestoreFromGoogleDrive(f)}
                        className="shrink-0 rounded-lg border border-sky-500/30 bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-300 hover:bg-sky-500/25 disabled:opacity-50"
                      >
                        {t('options.googleDriveRestoreBtn')}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            {coverStatusMsg && (
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                {gdriveBusy && !restoreBusy && (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-300" />
                )}
                <span>{coverStatusMsg}</span>
              </div>
            )}
          </section>
        </div>

        <div className="flex shrink-0 items-center justify-between border-t border-slate-800 px-5 py-3">
          <span className="font-mono text-xs text-slate-500">
            {t('options.appVersion', { version: APP_VERSION })}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            {t('options.close')}
          </button>
        </div>
      </div>
      <SteamImportModal
        isOpen={steamImportOpen}
        onClose={() => setSteamImportOpen(false)}
      />
    </div>
  );
};
