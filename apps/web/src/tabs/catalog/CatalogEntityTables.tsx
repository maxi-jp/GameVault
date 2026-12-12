import React from 'react';
import { useTranslation } from 'react-i18next';
import { Edit3 } from 'lucide-react';
import { PaginationBar } from '../../components/PaginationBar.js';
import { useAppData } from '../../context/AppDataContext.js';
import type { CatalogSubTab } from '../CatalogTab.js';

interface CatalogEntityTablesProps {
  catalogSubTab: Exclude<CatalogSubTab, 'games'>;
  qLower: string;
  catalogSortBy: string;
  catalogSortDir: 'asc' | 'desc';
  catalogPage: number;
  onPageChange: (page: number) => void;
  toggleCatSort: (field: string) => void;
  renderCatSortIcon: (field: string) => React.ReactNode;
}

export const CatalogEntityTables: React.FC<CatalogEntityTablesProps> = ({
  catalogSubTab,
  qLower,
  catalogSortBy,
  catalogSortDir,
  catalogPage,
  onPageChange,
  toggleCatSort,
  renderCatSortIcon,
}) => {
  const { t } = useTranslation();
  const {
    locale,
    collator,
    lookups,
    lookupMaps,
    pageSize,
    formatDate,
    appOptions,
    renderPlatformBadge,
    openCatalogEntityModal,
  } = useAppData();

  const { compMap, devMap, nfcTypeMap } = lookupMaps;
  const mult = catalogSortDir === 'desc' ? -1 : 1;

  const renderDbId = (id: number) =>
    appOptions.showDbIds ? (
      <span className="ml-1.5 font-mono text-[10px] font-normal text-slate-500">#{id}</span>
    ) : null;

  if (catalogSubTab === 'platforms') {
    const list = [...(lookups?.platforms ?? [])]
      .filter(
        (p) =>
          !qLower ||
          p.name.toLowerCase().includes(qLower) ||
          p.abbreviation.toLowerCase().includes(qLower)
      )
      .sort((a, b) => {
        if (catalogSortBy === 'abbreviation') {
          return a.abbreviation.localeCompare(b.abbreviation) * mult;
        }
        if (catalogSortBy === 'generation') {
          return ((a.generation ?? 99) - (b.generation ?? 99)) * mult;
        }
        if (catalogSortBy === 'releaseDateEu') {
          return (a.releaseDateEu ?? '9999').localeCompare(b.releaseDateEu ?? '9999') * mult;
        }
        return collator.compare(a.name, b.name) * mult;
      });

    return (
      <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] text-slate-400 select-none">
            <tr>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => toggleCatSort('abbreviation')}
                  className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                >
                  <span>{t('catalogTabs.abbreviation')}</span>
                  {renderCatSortIcon('abbreviation')}
                </button>
              </th>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => toggleCatSort('name')}
                  className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                >
                  <span>{t('fields.platform')}</span>
                  {renderCatSortIcon('name')}
                </button>
              </th>
              <th className="px-4 py-3">{t('fields.company')}</th>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => toggleCatSort('generation')}
                  className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                >
                  <span>{t('catalogTabs.generation')}</span>
                  {renderCatSortIcon('generation')}
                </button>
              </th>
              <th className="px-4 py-3">🇯🇵 {t('fields.releaseDateJp')}</th>
              <th className="px-4 py-3">🇺🇸 {t('fields.releaseDateUs')}</th>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => toggleCatSort('releaseDateEu')}
                  className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                >
                  <span>🇪🇺 {t('fields.releaseDateEu')}</span>
                  {renderCatSortIcon('releaseDateEu')}
                </button>
              </th>
              <th className="px-4 py-3 text-right">{t('fields.actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {list.map((plat) => (
              <tr key={plat.id} className="hover:bg-slate-800/40">
                <td className="px-4 py-2.5">
                  {renderPlatformBadge(plat.abbreviation, plat.name)}
                </td>
                <td className="px-4 py-2.5 font-medium text-white">
                  {plat.name}
                  {renderDbId(plat.id)}
                </td>
                <td className="px-4 py-2.5 text-slate-300">
                  {plat.companyId ? compMap.get(plat.companyId)?.name ?? '—' : '—'}
                </td>
                <td className="px-4 py-2.5 text-slate-400">
                  {plat.generation ? `Gen ${plat.generation}` : '—'}
                </td>
                <td className="px-4 py-2.5 font-mono text-slate-300">
                  {formatDate(plat.releaseDateJp)}
                </td>
                <td className="px-4 py-2.5 font-mono text-slate-300">
                  {formatDate(plat.releaseDateUs)}
                </td>
                <td className="px-4 py-2.5 font-mono font-medium text-emerald-300">
                  {formatDate(plat.releaseDateEu)}
                </td>
                <td className="px-4 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => openCatalogEntityModal('platforms', plat)}
                    className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (catalogSubTab === 'stores') {
    const list = [...(lookups?.stores ?? [])]
      .filter(
        (s) =>
          !qLower ||
          s.name.toLowerCase().includes(qLower) ||
          (s.websiteUrl?.toLowerCase().includes(qLower) ?? false)
      )
      .sort((a, b) => collator.compare(a.name, b.name) * mult);

    return (
      <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] text-slate-400 select-none">
            <tr>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => toggleCatSort('name')}
                  className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                >
                  <span>{t('fields.store')}</span>
                  {renderCatSortIcon('name')}
                </button>
              </th>
              <th className="px-4 py-3">{t('catalogTabs.website')}</th>
              <th className="px-4 py-3">{t('fields.ownershipTypes.digital')}</th>
              <th className="px-4 py-3 text-right">{t('fields.actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {list.map((st) => (
              <tr key={st.id} className="hover:bg-slate-800/40">
                <td className="px-4 py-2.5 font-medium text-white">
                  {st.name}
                  {renderDbId(st.id)}
                </td>
                <td className="px-4 py-2.5">
                  {st.websiteUrl ? (
                    <a
                      href={st.websiteUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-indigo-400 hover:underline"
                    >
                      {st.websiteUrl}
                    </a>
                  ) : (
                    <span className="text-slate-500">—</span>
                  )}
                </td>
                <td className="px-4 py-2.5">
                  {st.isDigital ? (
                    <span className="rounded bg-indigo-500/20 px-2 py-0.5 text-[10px] font-semibold text-indigo-300">
                      {t('fields.yes')}
                    </span>
                  ) : (
                    <span className="text-slate-500">—</span>
                  )}
                </td>
                <td className="px-4 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => openCatalogEntityModal('stores', st)}
                    className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (catalogSubTab === 'nfcTypes') {
    const list = [...(lookups?.nfcFigureTypes ?? [])]
      .filter((nt) => !qLower || nt.name.toLowerCase().includes(qLower))
      .sort((a, b) => collator.compare(a.name, b.name) * mult);

    return (
      <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] text-slate-400 select-none">
            <tr>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => toggleCatSort('name')}
                  className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                >
                  <span>{t('fields.nfcType')}</span>
                  {renderCatSortIcon('name')}
                </button>
              </th>
              <th className="px-4 py-3">{t('fields.company')}</th>
              <th className="px-4 py-3 text-right">{t('fields.actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {list.map((nt) => (
              <tr key={nt.id} className="hover:bg-slate-800/40">
                <td className="px-4 py-2.5 font-medium text-white">
                  <span className="rounded border border-purple-500/30 bg-purple-500/15 px-2.5 py-0.5 font-semibold text-purple-300">
                    {nt.name}
                  </span>
                  {renderDbId(nt.id)}
                </td>
                <td className="px-4 py-2.5 text-slate-300">
                  {nt.companyId ? compMap.get(nt.companyId)?.name ?? '—' : '—'}
                </td>
                <td className="px-4 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => openCatalogEntityModal('nfcTypes', nt)}
                    className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (catalogSubTab === 'nfcSeries') {
    const list = [...(lookups?.nfcFigureSeries ?? [])]
      .filter((ns) => !qLower || ns.name.toLowerCase().includes(qLower))
      .sort((a, b) => {
        if (catalogSortBy === 'type') {
          const ta = a.typeId ? nfcTypeMap.get(a.typeId)?.name ?? '' : '';
          const tb = b.typeId ? nfcTypeMap.get(b.typeId)?.name ?? '' : '';
          return collator.compare(ta, tb) * mult;
        }
        return collator.compare(a.name, b.name) * mult;
      });

    return (
      <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] text-slate-400 select-none">
            <tr>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => toggleCatSort('name')}
                  className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                >
                  <span>{t('fields.nfcSeries')}</span>
                  {renderCatSortIcon('name')}
                </button>
              </th>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => toggleCatSort('type')}
                  className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                >
                  <span>{t('fields.nfcType')}</span>
                  {renderCatSortIcon('type')}
                </button>
              </th>
              <th className="px-4 py-3">{t('fields.company')}</th>
              <th className="px-4 py-3 text-right">{t('fields.actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {list.map((ns) => (
              <tr key={ns.id} className="hover:bg-slate-800/40">
                <td className="px-4 py-2.5 font-medium text-white">
                  {ns.name}
                  {renderDbId(ns.id)}
                </td>
                <td className="px-4 py-2.5">
                  {ns.typeId && nfcTypeMap.get(ns.typeId) ? (
                    <span className="rounded border border-purple-500/30 bg-purple-500/15 px-2 py-0.5 text-[11px] font-semibold text-purple-300">
                      {nfcTypeMap.get(ns.typeId)?.name}
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="px-4 py-2.5 text-slate-300">
                  {ns.companyId ? compMap.get(ns.companyId)?.name ?? '—' : '—'}
                </td>
                <td className="px-4 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => openCatalogEntityModal('nfcSeries', ns)}
                    className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (catalogSubTab === 'series') {
    const list = [...(lookups?.series ?? [])]
      .filter((s) => !qLower || s.name.toLowerCase().includes(qLower))
      .sort((a, b) => collator.compare(a.name, b.name) * mult);
    const paginated = list.slice((catalogPage - 1) * pageSize, catalogPage * pageSize);

    return (
      <div className="space-y-3">
        <PaginationBar
          currentPage={catalogPage}
          totalItemsCount={list.length}
          onPageChange={onPageChange}
        />
        <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] text-slate-400 select-none">
              <tr>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleCatSort('name')}
                    className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                  >
                    <span>{t('fields.series')}</span>
                    {renderCatSortIcon('name')}
                  </button>
                </th>
                <th className="px-4 py-3">{t('fields.company')}</th>
                <th className="px-4 py-3">{t('fields.developer')}</th>
                <th className="px-4 py-3 text-right">{t('fields.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {paginated.map((s) => (
                <tr key={s.id} className="hover:bg-slate-800/40">
                  <td className="px-4 py-2.5 font-medium text-white">
                    {s.name}
                    {renderDbId(s.id)}
                  </td>
                  <td className="px-4 py-2.5 text-slate-300">
                    {s.companyId ? compMap.get(s.companyId)?.name ?? '—' : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-slate-300">
                    {s.developerId ? devMap.get(s.developerId)?.name ?? '—' : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => openCatalogEntityModal('series', s)}
                      className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <PaginationBar
          currentPage={catalogPage}
          totalItemsCount={list.length}
          onPageChange={onPageChange}
        />
      </div>
    );
  }

  if (catalogSubTab === 'companies' || catalogSubTab === 'developers') {
    const rawList =
      catalogSubTab === 'companies' ? lookups?.companies ?? [] : lookups?.developers ?? [];
    const list = [...rawList]
      .filter((c) => !qLower || c.name.toLowerCase().includes(qLower))
      .sort((a, b) => collator.compare(a.name, b.name) * mult);
    const paginated = list.slice((catalogPage - 1) * pageSize, catalogPage * pageSize);

    return (
      <div className="space-y-3">
        <PaginationBar
          currentPage={catalogPage}
          totalItemsCount={list.length}
          onPageChange={onPageChange}
        />
        <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] text-slate-400 select-none">
              <tr>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleCatSort('name')}
                    className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                  >
                    <span>
                      {catalogSubTab === 'companies' ? t('fields.company') : t('fields.developer')}
                    </span>
                    {renderCatSortIcon('name')}
                  </button>
                </th>
                <th className="px-4 py-3">{t('catalogTabs.website')}</th>
                <th className="px-4 py-3 text-right">{t('fields.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {paginated.map((item) => (
                <tr key={item.id} className="hover:bg-slate-800/40">
                  <td className="px-4 py-2.5 font-medium text-white">
                    {item.name}
                    {renderDbId(item.id)}
                  </td>
                  <td className="px-4 py-2.5">
                    {item.websiteUrl ? (
                      <a
                        href={item.websiteUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-indigo-400 hover:underline"
                      >
                        {item.websiteUrl}
                      </a>
                    ) : (
                      <span className="text-slate-500">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => openCatalogEntityModal(catalogSubTab, item)}
                      className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <PaginationBar
          currentPage={catalogPage}
          totalItemsCount={list.length}
          onPageChange={onPageChange}
        />
      </div>
    );
  }

  const genreList = [...(lookups?.genres ?? [])]
    .filter(
      (g) =>
        !qLower ||
        g.code.toLowerCase().includes(qLower) ||
        g.nameEs.toLowerCase().includes(qLower) ||
        g.nameEn.toLowerCase().includes(qLower)
    )
    .sort((a, b) => {
      const na = locale === 'en' ? a.nameEn : a.nameEs;
      const nb = locale === 'en' ? b.nameEn : b.nameEs;
      return collator.compare(na, nb) * mult;
    });

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-slate-800 bg-slate-950/80 text-[11px] text-slate-400 select-none">
          <tr>
            <th className="px-4 py-3">{t('catalogTabs.abbreviation')}</th>
            <th className="px-4 py-3">
              <button
                type="button"
                onClick={() => toggleCatSort('name')}
                className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
              >
                <span>{t('catalogTabs.codeEs')}</span>
                {renderCatSortIcon('name')}
              </button>
            </th>
            <th className="px-4 py-3">{t('catalogTabs.codeEn')}</th>
            <th className="px-4 py-3 text-right">{t('fields.actions')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/60">
          {genreList.map((g) => (
            <tr key={g.id} className="hover:bg-slate-800/40">
              <td className="px-4 py-2.5 font-mono text-indigo-300">{g.code}</td>
              <td className="px-4 py-2.5 font-medium text-white">
                {g.nameEs}
                {renderDbId(g.id)}
              </td>
              <td className="px-4 py-2.5 text-slate-300">{g.nameEn}</td>
              <td className="px-4 py-2.5 text-right">
                <button
                  type="button"
                  onClick={() => openCatalogEntityModal('genres', g)}
                  className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
