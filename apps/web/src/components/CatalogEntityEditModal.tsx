import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Edit3, Plus, Calendar, Globe, Trash2 } from 'lucide-react';
import { offlineDb, queueOrExecuteMutation, type CachedLookupBundle } from '../db/offline-db.js';
import { useAppData } from '../context/AppDataContext.js';

export type EditableCatalogEntityType =
  | 'platforms'
  | 'stores'
  | 'nfcTypes'
  | 'nfcSeries'
  | 'series'
  | 'companies'
  | 'developers'
  | 'genres';

interface CatalogEntityEditModalProps {
  isOpen: boolean;
  entityType: EditableCatalogEntityType | null;
  // When entity.id is 0 or falsy, the modal operates in CREATE (POST) mode; otherwise EDIT (PATCH) mode
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  entity: any | null;
  lookups: CachedLookupBundle | null;
  onClose: () => void;
  onSuccess: () => void;
}

export const CatalogEntityEditModal: React.FC<CatalogEntityEditModalProps> = ({
  isOpen,
  entityType,
  entity,
  lookups,
  onClose,
  onSuccess,
}) => {
  const { t, i18n } = useTranslation();
  const { appOptions } = useAppData();
  const locale = i18n.language === 'en' ? 'en' : 'es';
  const isCreateMode = !entity || !entity.id;

  const [name, setName] = useState('');
  const [abbreviation, setAbbreviation] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [isDigital, setIsDigital] = useState(false);
  const [companyId, setCompanyId] = useState<number | ''>('');
  const [developerId, setDeveloperId] = useState<number | ''>('');
  const [nfcTypeId, setNfcTypeId] = useState<number | ''>('');
  const [generation, setGeneration] = useState<string>('');
  const [releaseDateJp, setReleaseDateJp] = useState('');
  const [releaseDateUs, setReleaseDateUs] = useState('');
  const [releaseDateEu, setReleaseDateEu] = useState('');
  const [nameEs, setNameEs] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setErrorMsg(null);
    if (!entity || !entity.id) {
      setName('');
      setAbbreviation('');
      setWebsiteUrl('');
      setIsDigital(false);
      setCompanyId('');
      setDeveloperId('');
      setNfcTypeId('');
      setGeneration('');
      setReleaseDateJp('');
      setReleaseDateUs('');
      setReleaseDateEu('');
      setNameEs('');
      setNameEn('');
      return;
    }
    setName(entity.name ?? '');
    setAbbreviation(entity.abbreviation ?? entity.code ?? '');
    setWebsiteUrl(entity.websiteUrl ?? '');
    setIsDigital(Boolean(entity.isDigital));
    setCompanyId(entity.companyId ?? '');
    setDeveloperId(entity.developerId ?? '');
    setNfcTypeId(entity.typeId ?? '');
    setGeneration(
      entity.generation !== null && entity.generation !== undefined ? String(entity.generation) : ''
    );
    setReleaseDateJp(entity.releaseDateJp ?? '');
    setReleaseDateUs(entity.releaseDateUs ?? '');
    setReleaseDateEu(entity.releaseDateEu ?? '');
    setNameEs(entity.nameEs ?? '');
    setNameEn(entity.nameEn ?? '');
  }, [entity, isOpen]);

  if (!isOpen || !entityType) return null;

  const baseEndpoints: Record<EditableCatalogEntityType, string> = {
    platforms: '/api/v1/catalog/platforms',
    stores: '/api/v1/catalog/stores',
    nfcTypes: '/api/v1/catalog/nfc-types',
    nfcSeries: '/api/v1/catalog/nfc-series',
    series: '/api/v1/catalog/series',
    companies: '/api/v1/catalog/companies',
    developers: '/api/v1/catalog/developers',
    genres: '/api/v1/catalog/genres',
  };

  const applyOptimisticLocalUpdate = async (
    type: EditableCatalogEntityType,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    payload: Record<string, any>,
    existingId?: number
  ): Promise<number> => {
    const hasExistingId = existingId !== undefined && existingId !== 0;
    const nextId = hasExistingId
      ? existingId
      : -Math.floor(Math.random() * 1_000_000);
    const bundle = await offlineDb.lookupBundles.get('current');
    if (!bundle) return nextId;

    const upsertById = <T extends { id: number }>(
      list: T[],
      buildItem: (id: number) => T
    ): T[] => {
      const item = buildItem(nextId);
      return hasExistingId
        ? list.map((x) => (x.id === existingId ? item : x))
        : [...list, item];
    };

    if (type === 'platforms') {
      bundle.platforms = upsertById(bundle.platforms, (id) => ({
        id,
        abbreviation: payload.abbreviation,
        name: payload.name,
        companyId: payload.companyId ?? null,
        generation: payload.generation ?? null,
        releaseDateJp: payload.releaseDateJp ?? null,
        releaseDateUs: payload.releaseDateUs ?? null,
        releaseDateEu: payload.releaseDateEu ?? null,
      }));
    } else if (type === 'stores') {
      bundle.stores = upsertById(bundle.stores, (id) => ({
        id,
        name: payload.name,
        websiteUrl: payload.websiteUrl ?? null,
        isDigital: Boolean(payload.isDigital),
      }));
    } else if (type === 'companies') {
      bundle.companies = upsertById(bundle.companies, (id) => ({
        id,
        name: payload.name,
        websiteUrl: payload.websiteUrl ?? null,
      }));
    } else if (type === 'developers') {
      bundle.developers = upsertById(bundle.developers, (id) => ({
        id,
        name: payload.name,
        websiteUrl: payload.websiteUrl ?? null,
      }));
    } else if (type === 'nfcTypes') {
      bundle.nfcFigureTypes = upsertById(bundle.nfcFigureTypes, (id) => ({
        id,
        name: payload.name,
        companyId: payload.companyId ?? null,
      }));
    } else if (type === 'nfcSeries') {
      bundle.nfcFigureSeries = upsertById(bundle.nfcFigureSeries, (id) => ({
        id,
        name: payload.name,
        typeId: payload.typeId ?? null,
        companyId: payload.companyId ?? null,
      }));
    } else if (type === 'series') {
      bundle.series = upsertById(bundle.series, (id) => ({
        id,
        name: payload.name,
        companyId: payload.companyId ?? null,
        developerId: payload.developerId ?? null,
      }));
    } else if (type === 'genres') {
      bundle.genres = upsertById(bundle.genres, (id) => ({
        id,
        code: payload.code,
        nameEs: payload.nameEs,
        nameEn: payload.nameEn,
      }));
    }
    await offlineDb.lookupBundles.put(bundle);
    return nextId;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const payload: Record<string, any> = {};

      if (entityType === 'platforms') {
        payload.abbreviation = abbreviation.trim();
        payload.name = name.trim();
        payload.companyId = companyId ? Number(companyId) : null;
        payload.generation = generation !== '' ? Number(generation) : null;
        payload.releaseDateJp = releaseDateJp || null;
        payload.releaseDateUs = releaseDateUs || null;
        payload.releaseDateEu = releaseDateEu || null;
      } else if (
        entityType === 'stores' ||
        entityType === 'companies' ||
        entityType === 'developers'
      ) {
        payload.name = name.trim();
        payload.websiteUrl = websiteUrl.trim() || null;
        if (entityType === 'stores') {
          payload.isDigital = isDigital;
        }
      } else if (entityType === 'nfcTypes') {
        payload.name = name.trim();
        payload.companyId = companyId ? Number(companyId) : null;
      } else if (entityType === 'nfcSeries') {
        payload.name = name.trim();
        payload.typeId = nfcTypeId ? Number(nfcTypeId) : null;
        payload.companyId = companyId ? Number(companyId) : null;
      } else if (entityType === 'series') {
        payload.name = name.trim();
        payload.companyId = companyId ? Number(companyId) : null;
        payload.developerId = developerId ? Number(developerId) : null;
      } else if (entityType === 'genres') {
        payload.code = abbreviation.trim();
        payload.nameEs = nameEs.trim();
        payload.nameEn = nameEn.trim();
      }

      const localId = await applyOptimisticLocalUpdate(entityType, payload, entity?.id);

      const url = isCreateMode
        ? baseEndpoints[entityType]
        : `${baseEndpoints[entityType]}/${entity.id}`;

      if (!isCreateMode && entity.id < 0) {
        // Offline-created entity not yet on the server — queue update with its original temp ID
        await queueOrExecuteMutation('UPSERT_CATALOG_ENTITY', {
          entityType,
          id: entity.id,
          data: payload,
        });
      } else {
        try {
          const res = await fetch(url, {
            method: isCreateMode ? 'POST' : 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(15000),
          });
          if (!res.ok) throw new Error('Catalog entity save failed');
        } catch {
          await queueOrExecuteMutation('UPSERT_CATALOG_ENTITY', {
            entityType,
            id: isCreateMode ? null : entity.id,
            ...(isCreateMode ? { tempId: localId } : {}),
            data: payload,
          });
        }
      }

      onSuccess();
      onClose();
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const sortedCompanies = [...(lookups?.companies ?? [])].sort((a, b) =>
    a.name.localeCompare(b.name, locale, { sensitivity: 'base' })
  );
  const sortedDevelopers = [...(lookups?.developers ?? [])].sort((a, b) =>
    a.name.localeCompare(b.name, locale, { sensitivity: 'base' })
  );

  const handleDelete = async () => {
    if (isCreateMode || !entity?.id || !entityType || !appOptions.allowCatalogDelete) return;
    if (!window.confirm(t('forms.deleteCatalogConfirm'))) return;
    const entityId = Number(entity.id);
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const removeFromLocalBundle = async () => {
        const bundle = await offlineDb.lookupBundles.get('current');
        if (!bundle) return;
        const next = { ...bundle };
        if (entityType === 'platforms') next.platforms = bundle.platforms.filter((x) => x.id !== entityId);
        else if (entityType === 'stores') next.stores = bundle.stores.filter((x) => x.id !== entityId);
        else if (entityType === 'nfcTypes')
          next.nfcFigureTypes = bundle.nfcFigureTypes.filter((x) => x.id !== entityId);
        else if (entityType === 'nfcSeries')
          next.nfcFigureSeries = bundle.nfcFigureSeries.filter((x) => x.id !== entityId);
        else if (entityType === 'series') next.series = bundle.series.filter((x) => x.id !== entityId);
        else if (entityType === 'companies')
          next.companies = bundle.companies.filter((x) => x.id !== entityId);
        else if (entityType === 'developers')
          next.developers = bundle.developers.filter((x) => x.id !== entityId);
        else if (entityType === 'genres') next.genres = bundle.genres.filter((x) => x.id !== entityId);
        await offlineDb.lookupBundles.put(next);
      };

      if (!navigator.onLine || entityId < 0) {
        await removeFromLocalBundle();
        if (entityId > 0) {
          await queueOrExecuteMutation('DELETE_CATALOG_ENTITY', { entityType, id: entityId });
        }
      } else {
        try {
          const res = await fetch(`${baseEndpoints[entityType]}/${entityId}`, {
            method: 'DELETE',
            signal: AbortSignal.timeout(5000),
          });
          if (res.status === 409) {
            setErrorMsg(t('forms.deleteInUseError'));
            return;
          }
          if (!res.ok) throw new Error('Delete failed');
          await removeFromLocalBundle();
        } catch {
          await removeFromLocalBundle();
          await queueOrExecuteMutation('DELETE_CATALOG_ENTITY', { entityType, id: entityId });
        }
      }
      onSuccess();
      onClose();
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4 backdrop-blur-sm overscroll-contain">
      <div className="flex max-h-[calc(100dvh-1rem)] sm:max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-5 pt-4 pb-3">
          <h3 className="text-lg font-semibold text-white flex items-center gap-2">
            {isCreateMode ? (
              <Plus className="h-5 w-5 text-indigo-400" />
            ) : (
              <Edit3 className="h-5 w-5 text-indigo-400" />
            )}
            <span>
              {isCreateMode ? t('catalogTabs.createEntity') : t('catalogTabs.editEntity')} —{' '}
              {t(`catalogTabs.${entityType}`)}
            </span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-3.5 text-sm">
          {errorMsg && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
              {errorMsg}
            </div>
          )}

          {/* Abbreviation / Code for Platforms and Genres */}
          {(entityType === 'platforms' || entityType === 'genres') && (
            <div>
              <label className="block text-xs font-medium text-slate-400">
                {t('catalogTabs.abbreviation')}
              </label>
              <input
                type="text"
                required
                value={abbreviation}
                onChange={(e) => setAbbreviation(e.target.value)}
                placeholder="PS5, NS2, DC..."
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              />
            </div>
          )}

          {/* Primary Name for all except Genres (which has ES and EN names) */}
          {entityType !== 'genres' && (
            <div>
              <label className="block text-xs font-medium text-slate-400">{t('fields.title')}</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              />
            </div>
          )}

          {/* Bilingual Genre Names ordered by active locale */}
          {entityType === 'genres' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              {(locale === 'en'
                ? [
                    { key: 'en', label: t('catalogTabs.codeEn'), value: nameEn, onChange: setNameEn },
                    { key: 'es', label: t('catalogTabs.codeEs'), value: nameEs, onChange: setNameEs },
                  ]
                : [
                    { key: 'es', label: t('catalogTabs.codeEs'), value: nameEs, onChange: setNameEs },
                    { key: 'en', label: t('catalogTabs.codeEn'), value: nameEn, onChange: setNameEn },
                  ]
              ).map((f) => (
                <div key={f.key}>
                  <label className="flex items-center gap-1 text-xs font-medium text-indigo-300">
                    <Globe className="h-3.5 w-3.5" /> {f.label}
                  </label>
                  <input
                    type="text"
                    required
                    value={f.value}
                    onChange={(e) => f.onChange(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
              ))}
            </div>
          )}

          {/* Website URL for Stores, Companies, Developers */}
          {(entityType === 'stores' ||
            entityType === 'companies' ||
            entityType === 'developers') && (
            <div>
              <label className="block text-xs font-medium text-slate-400">
                {t('catalogTabs.website')}
              </label>
              <input
                type="url"
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="https://..."
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
              />
              {entityType === 'stores' && (
                <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={isDigital}
                    onChange={(e) => setIsDigital(e.target.checked)}
                  />
                  {t('fields.isDigitalStore')}
                </label>
              )}
            </div>
          )}

          {/* NFC Type selector for NFC Series */}
          {entityType === 'nfcSeries' && (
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
          )}

          {/* Company selector for Platforms, NFC Types, NFC Series, and Series */}
          {(entityType === 'platforms' ||
            entityType === 'nfcTypes' ||
            entityType === 'nfcSeries' ||
            entityType === 'series') && (
            <div>
              <label className="block text-xs font-medium text-slate-400">
                {t('fields.company')}
              </label>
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
          )}

          {/* Developer selector for Series */}
          {entityType === 'series' && (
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
                {sortedDevelopers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Platform Generation & 3 Regional Launch Dates (ordered by locale: ES -> EU/US/JP, EN -> US/EU/JP) */}
          {entityType === 'platforms' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-400">
                  {t('catalogTabs.generation')}
                </label>
                <input
                  type="number"
                  min="1"
                  max="12"
                  value={generation}
                  onChange={(e) => setGeneration(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                />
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
            </>
          )}

          <div className="flex items-center justify-between gap-2 border-t border-slate-800 pt-4">
            {!isCreateMode && entity?.id && appOptions.allowCatalogDelete ? (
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
