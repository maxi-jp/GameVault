import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppData } from '../context/AppDataContext.js';

export const PublicTab: React.FC = () => {
  const { t } = useTranslation();
  const { locale, gameEntries, lookups } = useAppData();
  const [remoteProfile, setRemoteProfile] = useState<{
    username?: string;
    displayName?: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/v1/public/u/mmira?locale=${locale}`, {
      signal: AbortSignal.timeout(4000),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.profile) setRemoteProfile(data.profile);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [locale]);

  const publicProfileData = useMemo(() => {
    if (!lookups && !remoteProfile) return null;
    const other = lookups?.otherCategories ?? {};
    return {
      profile: {
        username: remoteProfile?.username ?? 'mmira',
        displayName: remoteProfile?.displayName ?? 'Coleccionista Principal',
      },
      counts: {
        games: gameEntries.length,
        platforms: (other.platforms ?? []).length,
        controllers: (other.controllers ?? []).length,
        accessories: (other.accessories ?? []).length,
        'emulation-consoles': (other['emulation-consoles'] ?? []).length,
        'nfc-figures': (other['nfc-figures'] ?? []).length,
        steelbooks: (other.steelbooks ?? []).length,
        guides: (other.guides ?? []).length,
        artbooks: (other.artbooks ?? []).length,
      },
    };
  }, [gameEntries.length, lookups, remoteProfile]);

  if (!publicProfileData) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-xs text-slate-400">
        Loading public profile…
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
              /u/{publicProfileData.profile?.username}
            </span>
            <h2 className="mt-1 text-xl font-bold text-white">
              {publicProfileData.profile?.displayName}
            </h2>
            <p className="text-xs text-slate-300">{t('analytics.publicViewNotice')}</p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-9">
          {Object.entries(publicProfileData.counts ?? {}).map(([k, v]) => (
            <div
              key={k}
              className="rounded-xl border border-slate-800 bg-slate-900/80 p-2.5 text-center"
            >
              <div className="text-lg font-bold text-white">{String(v)}</div>
              <div className="text-[10px] text-slate-400">{k}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
