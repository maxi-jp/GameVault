import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Barcode, ChevronDown, ChevronRight, Cloud, Copy, Edit3, Plus, Sparkles } from 'lucide-react';
import { CatalogEnrichmentModal } from '../../components/catalog-assistant/CatalogEnrichmentModal.js';
import { GameBarcodesDialog } from '../../components/BarcodeEditModal.js';
import { GameCoverThumbnail } from '../../components/GameCoverThumbnail.js';
import { PaginationBar } from '../../components/PaginationBar.js';
import { useAppData } from '../../context/AppDataContext.js';
import type { CachedCatalogGame, CachedGameEntry } from '../../db/offline-db.js';

interface CatalogGamesTableProps {
  filteredGames: CachedCatalogGame[];
  catalogPage: number;
  onPageChange: (page: number) => void;
  toggleCatSort: (field: string) => void;
  renderCatSortIcon: (field: string) => React.ReactNode;
}

export const CatalogGamesTable: React.FC<CatalogGamesTableProps> = ({
  filteredGames,
  catalogPage,
  onPageChange,
  toggleCatSort,
  renderCatSortIcon,
}) => {
  const { t } = useTranslation();
  const {
    locale,
    gameEntries,
    lookups,
    includeFamily,
    lookupMaps,
    pageSize,
    formatDate,
    formatPrice,
    appOptions,
    renderPlatformBadge,
    renderConditionBadge,
    renderMarketBadge,
    openCollectionModal,
    setLightboxCover,
  } = useAppData();

  const [expandedGameIds, setExpandedGameIds] = useState<Set<number>>(() => new Set());
  const [enrichGameId, setEnrichGameId] = useState<number | null>(null);
  const [barcodeDialogGameId, setBarcodeDialogGameId] = useState<number | null>(null);
  const { platMap, compMap, devMap, genreMap, seriesMap, mktMap, condMap, stMap } = lookupMaps;

  const barcodeCountByGameId = useMemo(() => {
    const map = new Map<number, number>();
    for (const b of lookups?.barcodes ?? []) {
      if (!b.gameId) continue;
      map.set(b.gameId, (map.get(b.gameId) ?? 0) + 1);
    }
    return map;
  }, [lookups?.barcodes]);

  const entriesByGameId = useMemo(() => {
    const map = new Map<number, CachedGameEntry[]>();
    for (const entry of gameEntries) {
      if (!includeFamily && entry.isFamilyShared) continue;
      const list = map.get(entry.gameId) ?? [];
      list.push(entry);
      map.set(entry.gameId, list);
    }
    return map;
  }, [gameEntries, includeFamily]);

  const toggleExpandGame = (gameId: number) => {
    setExpandedGameIds((prev) => {
      const next = new Set(prev);
      if (next.has(gameId)) {
        next.delete(gameId);
      } else {
        next.add(gameId);
      }
      return next;
    });
  };

  const paginatedGames = filteredGames.slice((catalogPage - 1) * pageSize, catalogPage * pageSize);

  return (
    <div className="space-y-3">
      <PaginationBar
        currentPage={catalogPage}
        totalItemsCount={filteredGames.length}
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
                    {t('fields.title')} ({filteredGames.length})
                  </span>
                  {renderCatSortIcon('name')}
                </button>
              </th>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => toggleCatSort('shortCode')}
                  className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                >
                  <span>{t('fields.shortCode')}</span>
                  {renderCatSortIcon('shortCode')}
                </button>
              </th>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => toggleCatSort('platform')}
                  className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                >
                  <span>{t('fields.originalPlatform')}</span>
                  {renderCatSortIcon('platform')}
                </button>
              </th>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => toggleCatSort('genre')}
                  className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                >
                  <span>{t('fields.genre')}</span>
                  {renderCatSortIcon('genre')}
                </button>
              </th>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => toggleCatSort('series')}
                  className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                >
                  <span>{t('fields.series')}</span>
                  {renderCatSortIcon('series')}
                </button>
              </th>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => toggleCatSort('developer')}
                  className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                >
                  <span>{t('fields.developer')}</span>
                  {renderCatSortIcon('developer')}
                </button>
              </th>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => toggleCatSort('publisher')}
                  className="group inline-flex items-center gap-1.5 font-semibold hover:text-white"
                >
                  <span>{t('fields.publisher')}</span>
                  {renderCatSortIcon('publisher')}
                </button>
              </th>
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
            {paginatedGames.map((g) => {
              const title = g.localizedTitles?.[locale] ?? g.title;
              const origPlat = g.originalPlatformId ? platMap.get(g.originalPlatformId) : null;
              const genre = g.genreId ? genreMap.get(g.genreId) : null;
              const ser = g.seriesId ? seriesMap.get(g.seriesId) : null;
              const dev = g.developerId ? devMap.get(g.developerId) : null;
              const pub = g.companyId ? compMap.get(g.companyId) : null;
              const copies = entriesByGameId.get(g.id) ?? [];
              const isExpanded = copies.length > 0 && expandedGameIds.has(g.id);

              return (
                <React.Fragment key={g.id}>
                  <tr className="hover:bg-slate-800/40">
                    <td className="px-4 py-2 font-medium text-white">
                      <div className="flex items-center gap-2">
                        {copies.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => toggleExpandGame(g.id)}
                            title={t('explorer.categories.games')}
                            className={`inline-flex shrink-0 items-center gap-0.5 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold transition ${
                              isExpanded
                                ? 'border-indigo-500/60 bg-indigo-500/20 text-indigo-200'
                                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-indigo-500/50 hover:text-white'
                            }`}
                          >
                            {isExpanded ? (
                              <ChevronDown className="h-3 w-3" />
                            ) : (
                              <ChevronRight className="h-3 w-3" />
                            )}
                            <span>{copies.length}</span>
                          </button>
                        ) : (
                          <span className="inline-block w-8 shrink-0" />
                        )}
                        <GameCoverThumbnail
                          gameId={g.id}
                          title={title}
                          coverUrl={g.coverUrl}
                          platformAbbreviation={origPlat?.abbreviation}
                          size="sm"
                          onClickZoom={(url, zoomTitle) =>
                            setLightboxCover({ url, title: zoomTitle })
                          }
                        />
                        <span>{title}</span>
                        {appOptions.showDbIds && (
                          <span className="font-mono text-[10px] font-normal text-slate-500">
                            #{g.id}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2 font-mono text-indigo-300">{g.shortCode ?? '—'}</td>
                    <td className="px-4 py-2">
                      {renderPlatformBadge(origPlat?.abbreviation, origPlat?.name)}
                    </td>
                    <td className="px-4 py-2 text-slate-300">
                      {genre ? (locale === 'en' ? genre.nameEn : genre.nameEs) : '—'}
                    </td>
                    <td className="px-4 py-2 text-slate-300">{ser?.name ?? '—'}</td>
                    <td className="px-4 py-2 text-slate-300">{dev?.name ?? '—'}</td>
                    <td className="px-4 py-2 text-slate-300">{pub?.name ?? '—'}</td>
                    <td className="px-4 py-2 font-mono text-slate-400">
                      {formatDate(g.releaseDateEu)}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          title={t('storeMode.quickAdd')}
                          onClick={() =>
                            openCollectionModal({
                              mode: 'collection-item',
                              category: 'games',
                              preselectedGame: g,
                            })
                          }
                          className="rounded-lg border border-indigo-500/40 bg-indigo-500/15 p-1 text-indigo-300 hover:bg-indigo-600 hover:text-white"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openCollectionModal({ mode: 'game-override', preselectedGame: g })
                          }
                          className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        {appOptions.showCatalogEnrichmentTool && (
                          <button
                            type="button"
                            title={t('catalogAssistant.title')}
                            onClick={() => setEnrichGameId(g.id)}
                            className="rounded-lg border border-violet-500/40 bg-violet-500/15 p-1 text-violet-300 hover:bg-violet-600 hover:text-white"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {appOptions.visibleCatalogSubTabs.barcodes &&
                          (barcodeCountByGameId.get(g.id) ?? 0) > 0 && (
                            <button
                              type="button"
                              title={t('catalogTabs.viewBarcodes')}
                              onClick={() => setBarcodeDialogGameId(g.id)}
                              className="rounded-lg border border-amber-500/40 bg-amber-500/15 p-1 text-amber-300 hover:bg-amber-500 hover:text-slate-950"
                            >
                              <Barcode className="h-3.5 w-3.5" />
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                  {isExpanded && (
                    <tr className="bg-slate-950/75">
                      <td colSpan={9} className="px-6 py-3">
                        <div className="space-y-1.5 rounded-xl border border-slate-800/90 bg-slate-900/60 p-2.5">
                          {copies.map((copy) => {
                            const copyPlat = copy.platformId ? platMap.get(copy.platformId) : null;
                            const copyMarket = copy.marketId ? mktMap.get(copy.marketId) : null;
                            const copyCond = copy.conditionId ? condMap.get(copy.conditionId) : null;
                            const copyStore = copy.storeId ? stMap.get(copy.storeId) : null;
                            return (
                              <div
                                key={copy.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/70 bg-slate-950/60 px-3 py-1.5 text-[11px]"
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  {appOptions.showDbIds && (
                                    <span className="font-mono text-[10px] text-slate-500">
                                      #{copy.id}
                                    </span>
                                  )}
                                  {renderPlatformBadge(copyPlat?.abbreviation, copyPlat?.name)}
                                  {copy.ownershipType !== 'physical' && (
                                    <span className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                                      {copy.ownershipType === 'digital' && (
                                        <Cloud className="h-3 w-3 shrink-0" />
                                      )}
                                      {t(`fields.ownershipTypes.${copy.ownershipType}`)}
                                    </span>
                                  )}
                                  {copy.isSpecialEdition && (
                                    <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                                      CE
                                    </span>
                                  )}
                                  {copy.isFamilyShared && (
                                    <span className="rounded border border-blue-500/40 bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-blue-300">
                                      {t('fields.familyShared')}
                                    </span>
                                  )}
                                  {copyMarket &&
                                    renderMarketBadge(
                                      copyMarket.code,
                                      locale === 'en' ? copyMarket.nameEn : copyMarket.nameEs
                                    )}
                                  {copyCond &&
                                    renderConditionBadge(
                                      copyCond.id,
                                      locale === 'en' ? copyCond.nameEn : copyCond.nameEs
                                    )}
                                  {copyStore && (
                                    <span className="text-slate-300">{copyStore.name}</span>
                                  )}
                                  {copy.purchaseDate && (
                                    <span className="font-mono text-slate-400">
                                      {formatDate(copy.purchaseDate)}
                                    </span>
                                  )}
                                  {copy.notes && (
                                    <span className="max-w-xs truncate italic text-slate-400">
                                      “{copy.notes}”
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-semibold text-emerald-400">
                                    {formatPrice(copy.price)}
                                  </span>
                                  <button
                                    type="button"
                                    title={t('fields.duplicate')}
                                    onClick={() =>
                                      openCollectionModal({
                                        mode: 'collection-item',
                                        category: 'games',
                                        editingItem: {
                                          ...copy,
                                          id: undefined,
                                          __isDuplicate: true,
                                        },
                                        preselectedGame: g,
                                      })
                                    }
                                    className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-indigo-300"
                                  >
                                    <Copy className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openCollectionModal({
                                        mode: 'collection-item',
                                        category: 'games',
                                        editingItem: copy,
                                        preselectedGame: g,
                                      })
                                    }
                                    className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <PaginationBar
        currentPage={catalogPage}
        totalItemsCount={filteredGames.length}
        onPageChange={onPageChange}
      />
      {enrichGameId !== null && (
        <CatalogEnrichmentModal
          games={filteredGames}
          initialGameId={enrichGameId}
          onClose={() => setEnrichGameId(null)}
        />
      )}
      {barcodeDialogGameId !== null && (
        <GameBarcodesDialog
          gameId={barcodeDialogGameId}
          onClose={() => setBarcodeDialogGameId(null)}
        />
      )}
    </div>
  );
};
