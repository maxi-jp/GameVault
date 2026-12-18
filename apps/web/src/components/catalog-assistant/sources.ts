import type { CachedLookupBundle } from '../../db/offline-db.js';
import {
  fetchWikidataLabelsByQids,
  matchWikipediaEntityByName,
  matchWikipediaGenre,
  matchWikipediaPlatforms,
  parseWikipediaPageToMetadata,
  scoreWikipediaTitle,
  stripWikipediaArticleSuffix,
} from '../../utils/wikipediaLookup.js';

export type EnrichmentSourceId =
  | 'wikipedia-en'
  | 'wikipedia-es'
  | 'wikidata'
  | 'igdb'
  | 'rawg';

export interface EnrichmentCandidate {
  candidateKey: string;
  candidateLabel: string;
  sourceUrl?: string;
  titleEn: string | null;
  titleEs: string | null;
  titleJa: string | null;
  shortCode: string | null;
  platformId: number | null;
  platformLabel: string | null;
  genreId: number | null;
  genreLabel: string | null;
  seriesId: number | null;
  seriesLabel: string | null;
  developerId: number | null;
  developerLabel: string | null;
  companyId: number | null;
  companyLabel: string | null;
  releaseDateEu: string | null;
  releaseDateUs: string | null;
  releaseDateJp: string | null;
  coverUrl: string | null;
}

export interface SourceSearchResult {
  candidates: EnrichmentCandidate[];
  error?: string;
}

const RAWG_KEY_STORAGE = 'gamevault_rawg_api_key';

export function getStoredRawgApiKey(): string {
  try {
    return localStorage.getItem(RAWG_KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

export function setStoredRawgApiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) localStorage.setItem(RAWG_KEY_STORAGE, trimmed);
    else localStorage.removeItem(RAWG_KEY_STORAGE);
  } catch {
    // ignore storage errors
  }
}

async function searchWikipediaLang(
  lang: 'en' | 'es',
  queryTitle: string,
  lookups: CachedLookupBundle | null
): Promise<SourceSearchResult> {
  const cleanQuery = queryTitle.trim();
  if (!cleanQuery) return { candidates: [] };

  try {
    const suffix = lang === 'es' ? 'videojuego' : 'video game';
    const otherLang = lang === 'es' ? 'en' : 'es';
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      `${cleanQuery} ${suffix}`
    )}&gsrlimit=8&prop=revisions|pageprops|langlinks|pageimages&rvprop=content&rvslots=main&rvsection=0&ppprop=wikibase_item&lllang=${otherLang}&piprop=thumbnail&pilicense=any&pithumbsize=600&format=json&origin=*`;

    const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return { candidates: [], error: `Wikipedia ${lang.toUpperCase()} HTTP ${res.status}` };

    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            pageid: number;
            title: string;
            index?: number;
            revisions?: Array<{ slots?: { main?: { '*': string } } }>;
            pageprops?: { wikibase_item?: string };
            langlinks?: Array<{ '*': string }>;
            thumbnail?: { source?: string };
          }
        >;
      };
    };

    const pages = Object.values(data.query?.pages ?? {}).sort((a, b) => {
      const wikiA = a.revisions?.[0]?.slots?.main?.['*'] ?? '';
      const wikiB = b.revisions?.[0]?.slots?.main?.['*'] ?? '';
      const scoreA =
        (/\{\{\s*(?:Infobox video game|Infobox VG|Ficha de videojuego)\b/i.test(wikiA) ? 100 : 0) +
        scoreWikipediaTitle(cleanQuery, a.title) -
        (a.index ?? 99) * 2;
      const scoreB =
        (/\{\{\s*(?:Infobox video game|Infobox VG|Ficha de videojuego)\b/i.test(wikiB) ? 100 : 0) +
        scoreWikipediaTitle(cleanQuery, b.title) -
        (b.index ?? 99) * 2;
      return scoreB - scoreA;
    });

    const topPages = pages.slice(0, 5);
    const qids = topPages
      .map((p) => p.pageprops?.wikibase_item ?? '')
      .filter(Boolean);
    const wdLabelsByQid = await fetchWikidataLabelsByQids(qids);

    const candidates: EnrichmentCandidate[] = topPages.map((page) => {
      const wikitext = page.revisions?.[0]?.slots?.main?.['*'] ?? '';
      const qid = page.pageprops?.wikibase_item;
      const otherLangTitle = page.langlinks?.[0]?.['*']
        ? stripWikipediaArticleSuffix(page.langlinks[0]['*'])
        : null;

      const meta = parseWikipediaPageToMetadata({
        lang,
        pageTitle: page.title,
        wikitext,
        otherLangTitle,
        wikidataLabels: qid ? wdLabelsByQid[qid] : undefined,
        lookups,
      });

      return {
        candidateKey: `${lang}:${page.pageid}`,
        candidateLabel: page.title,
        sourceUrl: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
        titleEn: meta.titleEn,
        titleEs: meta.titleEs,
        titleJa: meta.titleJa,
        shortCode: null,
        platformId: meta.platformId,
        platformLabel: meta.platformLabel,
        genreId: meta.genreId,
        genreLabel: meta.genreLabel,
        seriesId: meta.seriesId,
        seriesLabel: meta.seriesLabel,
        developerId: meta.developerId,
        developerLabel: meta.developerLabel,
        companyId: meta.companyId,
        companyLabel: meta.companyLabel,
        releaseDateEu: meta.releaseDateEu,
        releaseDateUs: meta.releaseDateUs,
        releaseDateJp: meta.releaseDateJp,
        coverUrl: page.thumbnail?.source ?? null,
      };
    });

    return { candidates };
  } catch (err) {
    return { candidates: [], error: err instanceof Error ? err.message : 'Wikipedia lookup failed' };
  }
}

export async function searchWikidata(
  queryTitle: string,
  lookups: CachedLookupBundle | null
): Promise<SourceSearchResult> {
  const cleanQuery = queryTitle.trim();
  if (!cleanQuery) return { candidates: [] };

  try {
    const searchUrl = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
      cleanQuery
    )}&language=en&limit=6&format=json&origin=*`;
    const searchRes = await fetch(searchUrl, { signal: AbortSignal.timeout(7000) });
    if (!searchRes.ok) return { candidates: [], error: `Wikidata HTTP ${searchRes.status}` };

    const searchData = (await searchRes.json()) as {
      search?: Array<{ id: string; label?: string; description?: string }>;
    };
    const hits = searchData.search ?? [];
    if (hits.length === 0) return { candidates: [] };

    const ids = hits.map((h) => h.id).join('|');
    const entUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(
      ids
    )}&props=labels|claims&languages=en|es|ja&format=json&origin=*`;
    const entRes = await fetch(entUrl, { signal: AbortSignal.timeout(7000) });
    if (!entRes.ok) return { candidates: [], error: `Wikidata HTTP ${entRes.status}` };

    const entData = (await entRes.json()) as {
      entities?: Record<
        string,
        {
          id: string;
          labels?: Record<string, { value?: string }>;
          claims?: Record<string, Array<{ mainsnak?: { datavalue?: { value?: unknown } } }>>;
        }
      >;
    };

    const refQids = new Set<string>();
    const extractQids = (
      claims: Record<string, Array<{ mainsnak?: { datavalue?: { value?: unknown } } }>> | undefined,
      prop: string
    ) => {
      const out: string[] = [];
      for (const c of claims?.[prop] ?? []) {
        const val = c.mainsnak?.datavalue?.value as { id?: string } | undefined;
        if (val?.id) {
          out.push(val.id);
          refQids.add(val.id);
        }
      }
      return out;
    };

    for (const h of hits) {
      const ent = entData.entities?.[h.id];
      if (!ent?.claims) continue;
      for (const prop of ['P400', 'P178', 'P123', 'P136', 'P179']) {
        extractQids(ent.claims, prop);
      }
    }

    const refLabels: Record<string, { en?: string; es?: string }> = {};
    if (refQids.size > 0) {
      const qList = Array.from(refQids).slice(0, 50).join('|');
      const refUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(
        qList
      )}&props=labels&languages=en|es&format=json&origin=*`;
      const refRes = await fetch(refUrl, { signal: AbortSignal.timeout(6000) });
      if (refRes.ok) {
        const refData = (await refRes.json()) as {
          entities?: Record<string, { labels?: Record<string, { value?: string }> }>;
        };
        for (const [qid, e] of Object.entries(refData.entities ?? {})) {
          refLabels[qid] = { en: e.labels?.en?.value, es: e.labels?.es?.value };
        }
      }
    }

    const candidates: EnrichmentCandidate[] = hits.map((hit) => {
      const ent = entData.entities?.[hit.id];
      const claims = ent?.claims;
      const platNames = extractQids(claims, 'P400').map((q) => refLabels[q]?.en ?? '').filter(Boolean);
      const devNames = extractQids(claims, 'P178').map((q) => refLabels[q]?.en ?? '').filter(Boolean);
      const pubNames = extractQids(claims, 'P123').map((q) => refLabels[q]?.en ?? '').filter(Boolean);
      const genreNames = extractQids(claims, 'P136').map((q) => refLabels[q]?.en ?? '').filter(Boolean);
      const seriesNames = extractQids(claims, 'P179').map((q) => refLabels[q]?.en ?? '').filter(Boolean);

      const pubDates: string[] = [];
      for (const c of claims?.P577 ?? []) {
        const timeVal = (c.mainsnak?.datavalue?.value as { time?: string } | undefined)?.time;
        const m = timeVal?.match(/\+?(\d{4})-(\d{2})-(\d{2})/);
        if (m && m[2] !== '00' && m[3] !== '00') pubDates.push(`${m[1]}-${m[2]}-${m[3]}`);
      }
      const firstDate = pubDates.sort()[0] ?? null;
      const imgFile = (claims?.P18?.[0]?.mainsnak?.datavalue?.value as string | undefined) ?? null;

      const platMatch = matchWikipediaPlatforms(platNames, lookups?.platforms);
      const genreMatch = matchWikipediaGenre(genreNames, lookups?.genres);

      return {
        candidateKey: `wd:${hit.id}`,
        candidateLabel: `${ent?.labels?.en?.value ?? hit.label ?? hit.id}${hit.description ? ` — ${hit.description}` : ''}`,
        sourceUrl: `https://www.wikidata.org/wiki/${hit.id}`,
        titleEn: ent?.labels?.en?.value ?? hit.label ?? null,
        titleEs: ent?.labels?.es?.value ?? null,
        titleJa: ent?.labels?.ja?.value ?? null,
        shortCode: null,
        platformId: platMatch.id,
        platformLabel: platMatch.label,
        genreId: genreMatch.id,
        genreLabel: genreMatch.label,
        seriesId: matchWikipediaEntityByName(seriesNames, lookups?.series),
        seriesLabel: seriesNames.join(', ') || null,
        developerId: matchWikipediaEntityByName(devNames, lookups?.developers),
        developerLabel: devNames.join(', ') || null,
        companyId: matchWikipediaEntityByName(pubNames, lookups?.companies),
        companyLabel: pubNames.join(', ') || null,
        releaseDateEu: firstDate,
        releaseDateUs: firstDate,
        releaseDateJp: null,
        coverUrl: imgFile
          ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(imgFile)}?width=600`
          : null,
      };
    });

    return { candidates };
  } catch (err) {
    return { candidates: [], error: err instanceof Error ? err.message : 'Wikidata lookup failed' };
  }
}

export async function searchIgdb(queryTitle: string): Promise<SourceSearchResult> {
  const cleanQuery = queryTitle.trim();
  if (!cleanQuery) return { candidates: [] };

  try {
    const res = await fetch(`/api/v1/metadata/igdb/search?q=${encodeURIComponent(cleanQuery)}`, {
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      return { candidates: [], error: `IGDB unavailable (HTTP ${res.status})` };
    }
    const data = (await res.json()) as {
      results?: Array<{
        igdbId: number;
        title: string;
        localizedTitles?: { en?: string; es?: string; ja?: string };
        releaseDateJp?: string | null;
        releaseDateUs?: string | null;
        releaseDateEu?: string | null;
        coverUrl?: string | null;
      }>;
      warning?: string;
    };
    const results = data.results ?? [];
    if (results.length === 0 && data.warning) {
      return { candidates: [], error: data.warning };
    }
    const candidates: EnrichmentCandidate[] = results.map((r) => ({
      candidateKey: `igdb:${r.igdbId}`,
      candidateLabel: r.title,
      titleEn: r.localizedTitles?.en ?? r.title ?? null,
      titleEs: r.localizedTitles?.es ?? null,
      titleJa: r.localizedTitles?.ja ?? null,
      shortCode: null,
      platformId: null,
      platformLabel: null,
      genreId: null,
      genreLabel: null,
      seriesId: null,
      seriesLabel: null,
      developerId: null,
      developerLabel: null,
      companyId: null,
      companyLabel: null,
      releaseDateEu: r.releaseDateEu ?? null,
      releaseDateUs: r.releaseDateUs ?? null,
      releaseDateJp: r.releaseDateJp ?? null,
      coverUrl: r.coverUrl ?? null,
    }));
    return { candidates };
  } catch (err) {
    return { candidates: [], error: err instanceof Error ? err.message : 'IGDB request failed' };
  }
}

export async function searchRawg(
  queryTitle: string,
  apiKey: string,
  lookups: CachedLookupBundle | null
): Promise<SourceSearchResult> {
  const cleanQuery = queryTitle.trim();
  const key = apiKey.trim();
  if (!cleanQuery) return { candidates: [] };
  if (!key) return { candidates: [], error: 'RAWG API key required' };

  try {
    const url = `https://api.rawg.io/api/games?key=${encodeURIComponent(key)}&search=${encodeURIComponent(
      cleanQuery
    )}&page_size=5`;
    const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return { candidates: [], error: `RAWG HTTP ${res.status}` };

    const data = (await res.json()) as {
      results?: Array<{
        id: number;
        slug?: string;
        name: string;
        released?: string | null;
        background_image?: string | null;
        platforms?: Array<{ platform?: { name?: string } }>;
        genres?: Array<{ name?: string }>;
      }>;
    };

    const list = data.results ?? [];
    const candidates: EnrichmentCandidate[] = await Promise.all(
      list.map(async (item, idx) => {
        let devNames: string[] = [];
        let pubNames: string[] = [];
        if (idx === 0) {
          try {
            const detailRes = await fetch(
              `https://api.rawg.io/api/games/${item.id}?key=${encodeURIComponent(key)}`,
              { signal: AbortSignal.timeout(5000) }
            );
            if (detailRes.ok) {
              const detail = (await detailRes.json()) as {
                developers?: Array<{ name?: string }>;
                publishers?: Array<{ name?: string }>;
              };
              devNames = (detail.developers ?? []).map((d) => d.name ?? '').filter(Boolean);
              pubNames = (detail.publishers ?? []).map((p) => p.name ?? '').filter(Boolean);
            }
          } catch {
            // ignore detail fetch failure
          }
        }

        const platNames = (item.platforms ?? []).map((p) => p.platform?.name ?? '').filter(Boolean);
        const genreNames = (item.genres ?? []).map((g) => g.name ?? '').filter(Boolean);
        const platMatch = matchWikipediaPlatforms(platNames, lookups?.platforms);
        const genreMatch = matchWikipediaGenre(genreNames, lookups?.genres);

        return {
          candidateKey: `rawg:${item.id}`,
          candidateLabel: `${item.name}${item.released ? ` (${item.released.slice(0, 4)})` : ''}`,
          sourceUrl: item.slug ? `https://rawg.io/games/${item.slug}` : undefined,
          titleEn: item.name,
          titleEs: null,
          titleJa: null,
          shortCode: null,
          platformId: platMatch.id,
          platformLabel: platMatch.label,
          genreId: genreMatch.id,
          genreLabel: genreMatch.label,
          seriesId: null,
          seriesLabel: null,
          developerId: matchWikipediaEntityByName(devNames, lookups?.developers),
          developerLabel: devNames.join(', ') || null,
          companyId: matchWikipediaEntityByName(pubNames, lookups?.companies),
          companyLabel: pubNames.join(', ') || null,
          releaseDateEu: item.released ?? null,
          releaseDateUs: item.released ?? null,
          releaseDateJp: null,
          coverUrl: item.background_image ?? null,
        };
      })
    );

    return { candidates };
  } catch (err) {
    return { candidates: [], error: err instanceof Error ? err.message : 'RAWG request failed' };
  }
}

export async function runEnrichmentSource(
  source: EnrichmentSourceId,
  queryTitle: string,
  lookups: CachedLookupBundle | null,
  rawgApiKey: string
): Promise<SourceSearchResult> {
  switch (source) {
    case 'wikipedia-en':
      return searchWikipediaLang('en', queryTitle, lookups);
    case 'wikipedia-es':
      return searchWikipediaLang('es', queryTitle, lookups);
    case 'wikidata':
      return searchWikidata(queryTitle, lookups);
    case 'igdb':
      return searchIgdb(queryTitle);
    case 'rawg':
      return searchRawg(queryTitle, rawgApiKey, lookups);
  }
}
