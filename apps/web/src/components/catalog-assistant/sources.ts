import type { CachedLookupBundle } from '../../db/offline-db.js';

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

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SEQUEL_TOKEN_RE = /^(?:\d+|ii|iii|iv|v|vi|vii|viii|ix|x|dx|hd)$/;

function stripArticleSuffix(title: string): string {
  return title.replace(/\s*\([^)]*\)\s*$/g, '').trim();
}

function scoreTitleMatch(queryTitle: string, candidateTitle: string): number {
  const normQuery = normalizeText(queryTitle);
  const normCand = normalizeText(stripArticleSuffix(candidateTitle));
  if (!normQuery || !normCand) return 0;

  let score = 0;
  if (normCand === normQuery) score += 120;
  else if (normCand.startsWith(normQuery)) score += 70;
  else if (normCand.includes(normQuery)) score += 25;

  const queryTokens = normQuery.split(' ');
  const candTokens = new Set(normCand.split(' '));
  for (const tok of queryTokens) {
    if (candTokens.has(tok)) score += 15;
  }

  const querySequels = queryTokens.filter((t) => SEQUEL_TOKEN_RE.test(t));
  const candSequels = Array.from(candTokens).filter((t) => SEQUEL_TOKEN_RE.test(t));
  for (const seq of querySequels) {
    score += candTokens.has(seq) ? 55 : -85;
  }
  if (querySequels.length === 0 && candSequels.length > 0) {
    score -= 40;
  }
  if (/\(video game\)|\(videojuego\)/i.test(candidateTitle)) {
    score += 15;
  }
  return score;
}

const MONTHS: Record<string, string> = {
  january: '01', january_es: '01', enero: '01', jan: '01', ene: '01',
  february: '02', febrero: '02', feb: '02',
  march: '03', marzo: '03', mar: '03',
  april: '04', abril: '04', apr: '04', abr: '04',
  may: '05', mayo: '05',
  june: '06', junio: '06', jun: '06',
  july: '07', julio: '07', jul: '07',
  august: '08', agosto: '08', aug: '08', ago: '08',
  september: '09', septiembre: '09', setiembre: '09', sep: '09', sept: '09',
  october: '10', octubre: '10', oct: '10',
  november: '11', noviembre: '11', nov: '11',
  december: '12', diciembre: '12', dec: '12', dic: '12',
};

function parseFlexibleDate(raw: string): string | null {
  const s = raw.trim();
  const iso = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const dmy = s.match(/(\d{1,2})\s+(?:de\s+)?([a-zA-ZáéíóúÁÉÍÓÚ]+)\s+(?:de\s+)?(\d{4})/i);
  if (dmy) {
    const mon = MONTHS[dmy[2].toLowerCase()];
    if (mon) return `${dmy[3]}-${mon}-${dmy[1].padStart(2, '0')}`;
  }

  const mdy = s.match(/([a-zA-Z]+)\s+(\d{1,2}),?\s+(\d{4})/);
  if (mdy) {
    const mon = MONTHS[mdy[1].toLowerCase()];
    if (mon) return `${mdy[3]}-${mon}-${mdy[2].padStart(2, '0')}`;
  }
  return null;
}

function cleanWikiText(raw: string): string {
  return raw
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<ref[^/]*\/>/gi, '')
    .replace(/\{\{(?:nihongo|nihongo2|nihongo3|lang\|[^|]+)\|([^|}]+)[^}]*\}\}/gi, '$1')
    .replace(/\{\{nowrap\|([^}]+)\}\}/gi, '$1')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/<br\s*\/?>/gi, ', ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/''+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitWikiList(raw: string): string[] {
  const unwrapped = raw
    .replace(/\{\{(?:plainlist|ubl|unbulleted list|flatlist|hlist)\s*\|([\s\S]*?)\}\}/gi, '$1')
    .replace(/^\s*\*\s*/gm, ', ');
  return cleanWikiText(unwrapped)
    .split(/[,;\n/|•]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
}

function parseInfoboxFields(wikitext: string): Record<string, string> {
  const startMatch = wikitext.match(/\{\{\s*(?:Infobox video game|Ficha de videojuego)/i);
  if (!startMatch || startMatch.index === undefined) return {};

  let depth = 0;
  let endIdx = wikitext.length;
  for (let i = startMatch.index; i < wikitext.length - 1; i++) {
    if (wikitext[i] === '{' && wikitext[i + 1] === '{') {
      depth++;
      i++;
    } else if (wikitext[i] === '}' && wikitext[i + 1] === '}') {
      depth--;
      i++;
      if (depth <= 0) {
        endIdx = i + 1;
        break;
      }
    }
  }

  const block = wikitext.slice(startMatch.index, endIdx);
  const fields: Record<string, string> = {};
  let currentKey: string | null = null;
  let currentVal: string[] = [];
  let braceDepth = 0;

  for (const line of block.split(/\r?\n/)) {
    if (braceDepth <= 1) {
      const m = line.match(/^\s*\|\s*([a-zA-Z0-9_ áéíóúñ]+?)\s*=\s*(.*)$/);
      if (m) {
        if (currentKey) fields[currentKey] = currentVal.join('\n').trim();
        currentKey = m[1].trim().toLowerCase();
        currentVal = [m[2]];
        braceDepth += (m[2].match(/\{\{/g) ?? []).length - (m[2].match(/\}\}/g) ?? []).length;
        continue;
      }
    }
    if (currentKey) {
      currentVal.push(line);
      braceDepth += (line.match(/\{\{/g) ?? []).length - (line.match(/\}\}/g) ?? []).length;
    }
  }
  if (currentKey) fields[currentKey] = currentVal.join('\n').trim();
  return fields;
}

function extractRegionalDates(rawRelease: string): {
  eu: string | null;
  us: string | null;
  jp: string | null;
} {
  const result = { eu: null as string | null, us: null as string | null, jp: null as string | null };
  if (!rawRelease) return result;

  const tplMatches = rawRelease.matchAll(
    /\{\{\s*(?:vgrelease|video game release)\s*\|([^}]+)\}\}/gi
  );
  for (const m of tplMatches) {
    const parts = m[1].split('|').map((p) => p.trim());
    for (let i = 0; i < parts.length - 1; i += 2) {
      const region = parts[i].toUpperCase();
      const dateStr = parseFlexibleDate(parts[i + 1]);
      if (!dateStr) continue;
      if (/^(EU|PAL|EUR|WW|INT|ES)$/.test(region) && !result.eu) result.eu = dateStr;
      else if (/^(NA|US|USA)$/.test(region) && !result.us) result.us = dateStr;
      else if (/^(JP|JPN)$/.test(region) && !result.jp) result.jp = dateStr;
    }
  }

  for (const line of rawRelease.split(/\r?\n|<br\s*\/?>/i)) {
    const cleaned = cleanWikiText(line);
    const dateStr = parseFlexibleDate(cleaned);
    if (!dateStr) continue;
    const upper = cleaned.toUpperCase();
    if (/\b(EU|PAL|EUR|EUROPE|EUROPA|WW)\b/.test(upper) && !result.eu) result.eu = dateStr;
    else if (/\b(NA|US|USA|NORTH AMERICA)\b/.test(upper) && !result.us) result.us = dateStr;
    else if (/\b(JP|JPN|JAPAN|JAP[ÓO]N)\b/.test(upper) && !result.jp) result.jp = dateStr;
  }

  if (!result.eu && !result.us && !result.jp) {
    const fallback = parseFlexibleDate(cleanWikiText(rawRelease));
    if (fallback) {
      result.eu = fallback;
      result.us = fallback;
    }
  }
  return result;
}

function extractJapaneseTitle(wikitext: string): string | null {
  const m =
    wikitext.match(/known in Japan as[^'"\n]*['"]([^'"\n]{2,80})['"]/i) ??
    wikitext.match(/\{\{\s*nihongo\s*\|\s*([^|{}]+)\s*\|\s*([^|{}]+)/i);
  if (!m) return null;
  return cleanWikiText(m[2] ?? m[1]) || null;
}

function matchByName<T extends { id: number; name: string }>(
  candidates: string[],
  items: T[] | undefined
): number | null {
  if (!items || candidates.length === 0) return null;
  for (const cand of candidates) {
    const target = normalizeText(cand);
    if (!target) continue;
    const exact = items.find((item) => normalizeText(item.name) === target);
    if (exact) return exact.id;
  }
  for (const cand of candidates) {
    const target = normalizeText(cand);
    if (target.length < 3) continue;
    const partial = items.find((item) => {
      const n = normalizeText(item.name);
      return n.length >= 3 && (n.includes(target) || target.includes(n));
    });
    if (partial) return partial.id;
  }
  return null;
}

const PLATFORM_ALIASES: Record<string, string[]> = {
  MULTI: ['multi', 'multiplataforma'],
  NS: ['nintendo switch', 'switch'],
  NS2: ['nintendo switch 2', 'switch 2'],
  PS5: ['playstation 5', 'ps5'],
  PS4: ['playstation 4', 'ps4'],
  PS3: ['playstation 3', 'ps3'],
  PS2: ['playstation 2', 'ps2'],
  PSX: ['playstation', 'ps1', 'psx'],
  PSP: ['playstation portable', 'psp'],
  'PS VITA': ['playstation vita', 'ps vita', 'vita'],
  XS: ['xbox series x', 'xbox series s', 'xbox series x/s', 'xbox series'],
  XONE: ['xbox one'],
  X360: ['xbox 360'],
  XBOX: ['xbox'],
  PC: ['microsoft windows', 'windows', 'pc', 'macos', 'linux'],
  '3DS': ['nintendo 3ds', '3ds'],
  NDS: ['nintendo ds', 'ds'],
  WIIU: ['wii u'],
  WII: ['wii'],
  NGC: ['gamecube', 'nintendo gamecube'],
  N64: ['nintendo 64', 'n64'],
  SNES: ['super nintendo', 'super nes', 'snes', 'super famicom'],
  NES: ['nintendo entertainment system', 'nes', 'famicom'],
  GBA: ['game boy advance', 'gba'],
  GBC: ['game boy color', 'gbc'],
  GB: ['game boy'],
};

function matchPlatforms(
  rawPlatforms: string[],
  lookups: CachedLookupBundle | null
): { id: number | null; label: string | null } {
  const cleaned = rawPlatforms.map((s) => s.trim()).filter(Boolean);
  if (cleaned.length === 0) return { id: null, label: null };
  const label = cleaned.join(', ');
  if (!lookups?.platforms) return { id: null, label };

  const matchedIds = new Set<number>();
  for (const raw of cleaned) {
    const norm = normalizeText(raw);
    if (!norm) continue;
    let found = lookups.platforms.find(
      (p) => normalizeText(p.name) === norm || normalizeText(p.abbreviation) === norm
    );
    if (!found) {
      for (const [abbr, aliases] of Object.entries(PLATFORM_ALIASES)) {
        if (aliases.some((a) => norm === a || norm.includes(a))) {
          found = lookups.platforms.find((p) => p.abbreviation.toUpperCase() === abbr);
          if (found) break;
        }
      }
    }
    if (found) matchedIds.add(found.id);
  }

  if (matchedIds.size > 1) {
    const multi = lookups.platforms.find((p) => p.abbreviation.toUpperCase() === 'MULTI');
    if (multi) return { id: multi.id, label };
  }
  const firstId = Array.from(matchedIds)[0] ?? null;
  return { id: firstId, label };
}

function matchGenre(
  rawGenres: string[],
  lookups: CachedLookupBundle | null
): { id: number | null; label: string | null } {
  const cleaned = rawGenres.map((s) => s.trim()).filter(Boolean);
  if (cleaned.length === 0) return { id: null, label: null };
  const label = cleaned.join(', ');
  if (!lookups?.genres) return { id: null, label };

  for (const cand of cleaned) {
    const target = normalizeText(cand);
    const exact = lookups.genres.find(
      (g) => normalizeText(g.nameEn) === target || normalizeText(g.nameEs) === target
    );
    if (exact) return { id: exact.id, label };
  }
  for (const cand of cleaned) {
    const target = normalizeText(cand);
    if (target.length < 3) continue;
    const partial = lookups.genres.find((g) => {
      const en = normalizeText(g.nameEn);
      const es = normalizeText(g.nameEs);
      return (en.length >= 3 && (en.includes(target) || target.includes(en))) ||
        (es.length >= 3 && (es.includes(target) || target.includes(es)));
    });
    if (partial) return { id: partial.id, label };
  }
  return { id: null, label };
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
    )}&gsrlimit=6&prop=revisions|pageprops|langlinks|pageimages&rvprop=content&rvslots=main&rvsection=0&ppprop=wikibase_item&lllang=${otherLang}&piprop=thumbnail&pilicense=any&pithumbsize=600&format=json&origin=*`;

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
        (/\{\{\s*(?:Infobox video game|Ficha de videojuego)/i.test(wikiA) ? 100 : 0) +
        scoreTitleMatch(cleanQuery, a.title) -
        (a.index ?? 99) * 2;
      const scoreB =
        (/\{\{\s*(?:Infobox video game|Ficha de videojuego)/i.test(wikiB) ? 100 : 0) +
        scoreTitleMatch(cleanQuery, b.title) -
        (b.index ?? 99) * 2;
      return scoreB - scoreA;
    });

    const candidates: EnrichmentCandidate[] = pages.slice(0, 5).map((page) => {
      const wikitext = page.revisions?.[0]?.slots?.main?.['*'] ?? '';
      const fields = parseInfoboxFields(wikitext);
      const rawTitle = fields.title ?? fields['título'] ?? fields.titulo;
      const primaryTitle = rawTitle ? cleanWikiText(rawTitle) : stripArticleSuffix(page.title);
      const otherTitle = page.langlinks?.[0]?.['*'] ? stripArticleSuffix(page.langlinks[0]['*']) : null;

      const platList = splitWikiList(fields.platforms ?? fields.platform ?? fields.plataforma ?? fields.plataformas ?? '');
      const devList = splitWikiList(fields.developer ?? fields.desarrollador ?? fields.desarrolladora ?? '');
      const pubList = splitWikiList(fields.publisher ?? fields.distribuidor ?? fields.distribuidora ?? '');
      const genreList = splitWikiList(fields.genre ?? fields.genres ?? fields['género'] ?? fields.genero ?? '');
      const seriesList = splitWikiList(fields.series ?? fields.serie ?? '');

      const platMatch = matchPlatforms(platList, lookups);
      const genreMatch = matchGenre(genreList, lookups);
      const devId = matchByName(devList, lookups?.developers);
      const compId = matchByName(pubList, lookups?.companies);
      const seriesId = matchByName(seriesList, lookups?.series);
      const dates = extractRegionalDates(fields.released ?? fields.lanzamiento ?? '');

      return {
        candidateKey: `${lang}:${page.pageid}`,
        candidateLabel: page.title,
        sourceUrl: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
        titleEn: lang === 'en' ? primaryTitle : otherTitle,
        titleEs: lang === 'es' ? primaryTitle : otherTitle,
        titleJa: extractJapaneseTitle(wikitext),
        shortCode: null,
        platformId: platMatch.id,
        platformLabel: platMatch.label,
        genreId: genreMatch.id,
        genreLabel: genreMatch.label,
        seriesId,
        seriesLabel: seriesList.join(', ') || null,
        developerId: devId,
        developerLabel: devList.join(', ') || null,
        companyId: compId,
        companyLabel: pubList.join(', ') || null,
        releaseDateEu: dates.eu,
        releaseDateUs: dates.us,
        releaseDateJp: dates.jp,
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
    const extractQids = (claims: Record<string, Array<{ mainsnak?: { datavalue?: { value?: unknown } } }>> | undefined, prop: string) => {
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

      const platMatch = matchPlatforms(platNames, lookups);
      const genreMatch = matchGenre(genreNames, lookups);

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
        seriesId: matchByName(seriesNames, lookups?.series),
        seriesLabel: seriesNames.join(', ') || null,
        developerId: matchByName(devNames, lookups?.developers),
        developerLabel: devNames.join(', ') || null,
        companyId: matchByName(pubNames, lookups?.companies),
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
        const platMatch = matchPlatforms(platNames, lookups);
        const genreMatch = matchGenre(genreNames, lookups);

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
          developerId: matchByName(devNames, lookups?.developers),
          developerLabel: devNames.join(', ') || null,
          companyId: matchByName(pubNames, lookups?.companies),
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
