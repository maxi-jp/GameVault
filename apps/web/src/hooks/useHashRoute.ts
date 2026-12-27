import { useState, useEffect, useCallback } from 'react';

export type ActiveTab =
  | 'store'
  | 'explorer'
  | 'backlog'
  | 'hallOfFame'
  | 'wanted'
  | 'stash'
  | 'catalog'
  | 'analytics'
  | 'public';

const TAB_TO_SLUG: Record<ActiveTab, string> = {
  store: 'quick-check',
  explorer: 'collection',
  backlog: 'backlog',
  hallOfFame: 'hall-of-fame',
  wanted: 'wanted',
  stash: 'stash',
  catalog: 'db',
  analytics: 'analytics',
  public: 'public',
};

const SLUG_TO_TAB: Record<string, ActiveTab> = {
  'quick-check': 'store',
  store: 'store',
  collection: 'explorer',
  explorer: 'explorer',
  backlog: 'backlog',
  'hall-of-fame': 'hallOfFame',
  hallOfFame: 'hallOfFame',
  wanted: 'wanted',
  stash: 'stash',
  db: 'catalog',
  catalog: 'catalog',
  analytics: 'analytics',
  public: 'public',
};

export interface HashRouteState {
  tab: ActiveTab;
  params: URLSearchParams;
}

function parseHash(): HashRouteState {
  const raw = (typeof window !== 'undefined' ? window.location.hash : '').replace(/^#\/?/, '');
  if (!raw) {
    return { tab: 'store', params: new URLSearchParams() };
  }
  const [slug, queryStr] = raw.split('?');
  const tab = SLUG_TO_TAB[slug] ?? 'store';
  return { tab, params: new URLSearchParams(queryStr ?? '') };
}

function formatHash(tab: ActiveTab, params?: Record<string, string | null | undefined>): string {
  const slug = TAB_TO_SLUG[tab];
  const sp = new URLSearchParams();
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v) sp.set(k, v);
    }
  }
  const qs = sp.toString();
  return qs ? `#/${slug}?${qs}` : `#/${slug}`;
}

export function useHashRoute() {
  const [route, setRoute] = useState<HashRouteState>(() => parseHash());

  useEffect(() => {
    const onHashChange = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback(
    (tab: ActiveTab, params?: Record<string, string | null | undefined>) => {
      const nextHash = formatHash(tab, params);
      if (window.location.hash !== nextHash) {
        window.location.hash = nextHash;
      } else {
        setRoute(parseHash());
      }
    },
    []
  );

  const setQueryParam = useCallback((key: string, value: string | null | undefined) => {
    const current = parseHash();
    if (value) {
      current.params.set(key, value);
    } else {
      current.params.delete(key);
    }
    const nextObj: Record<string, string> = {};
    current.params.forEach((v, k) => {
      nextObj[k] = v;
    });
    const nextHash = formatHash(current.tab, nextObj);
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash);
      setRoute(parseHash());
    }
  }, []);

  return {
    activeTab: route.tab,
    routeParams: route.params,
    navigate,
    setQueryParam,
  };
}
