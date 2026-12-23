import React from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useAppData } from '../context/AppDataContext.js';

interface PaginationBarProps {
  currentPage: number;
  totalItemsCount: number;
  onPageChange: (page: number) => void;
}

export const PaginationBar: React.FC<PaginationBarProps> = ({
  currentPage,
  totalItemsCount,
  onPageChange,
}) => {
  const { t, i18n } = useTranslation();
  const { pageSize, setPageSize } = useAppData();

  const totalPages = Math.max(1, Math.ceil(totalItemsCount / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const from = totalItemsCount === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const to = Math.min(safePage * pageSize, totalItemsCount);
  const perPageShort = i18n.language.startsWith('en') ? '/ page' : '/ pág.';

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-slate-800/90 bg-slate-900/70 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-4">
      <div className="flex w-full items-center justify-between gap-3 text-slate-400 sm:w-auto sm:justify-start">
        <span className="tabular-nums">
          {t('pagination.showing', {
            from,
            to,
            total: totalItemsCount,
          })}
        </span>
        <div className="flex items-center gap-1.5">
          <span className="hidden sm:inline">{t('pagination.rowsPerPage')}</span>
          <select
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            aria-label={t('pagination.rowsPerPage')}
            className="h-7 rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs font-medium text-white tabular-nums focus:border-indigo-500 focus:outline-none"
          >
            <option value={25}>25</option>
            <option value={50}>50</option>
            <option value={100}>100</option>
          </select>
          <span className="text-[11px] text-slate-500 sm:hidden">{perPageShort}</span>
        </div>
      </div>

      {totalPages > 1 && (
        <div className="flex w-full items-center justify-between gap-1.5 border-t border-slate-800/70 pt-2.5 sm:w-auto sm:justify-center sm:border-t-0 sm:pt-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => onPageChange(1)}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-slate-300 transition hover:bg-slate-800 disabled:opacity-40 sm:h-7 sm:w-7"
            >
              <ChevronsLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => onPageChange(safePage - 1)}
              className="flex h-8 w-8 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-950 text-slate-300 transition hover:bg-slate-800 disabled:opacity-40 sm:h-7 sm:w-auto sm:px-2.5"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t('pagination.prev')}</span>
            </button>
          </div>
          <span className="px-2 font-semibold text-white tabular-nums">
            {t('pagination.pageOf', { page: safePage, totalPages })}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => onPageChange(safePage + 1)}
              className="flex h-8 w-8 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-950 text-slate-300 transition hover:bg-slate-800 disabled:opacity-40 sm:h-7 sm:w-auto sm:px-2.5"
            >
              <span className="hidden sm:inline">{t('pagination.next')}</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => onPageChange(totalPages)}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-slate-300 transition hover:bg-slate-800 disabled:opacity-40 sm:h-7 sm:w-7"
            >
              <ChevronsRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
