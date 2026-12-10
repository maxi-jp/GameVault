import type { CachedLookupBundle } from '../db/offline-db.js';

export interface WikipediaGameMetadata {
  sourceTitle: string;
  titleEn: string | null;
  titleEs: string | null;
  titleJa: string | null;
  releaseDateJp: string | null;
  releaseDateUs: string | null;
  releaseDateEu: string | null;
  platformId: number | null;
  seriesId: number | null;
  developerId: number | null;
  companyId: number | null;
}

const MONTHS: Record<string, string> = {
  january: '01',
  jan: '01',
  february: '02',
  feb: '02',
  march: '03',
  mar: '03',
  april: '04',
  apr: '04',
  may: '05',
  june: '06',
  jun: '06',
  july: '07',
  jul: '07',
  august: '08',
  aug: '08',
  september: '09',
  sep: '09',
  sept: '09',
  october: '10',
  oct: '10',
  november: '11',
  nov: '11',
  december: '12',
  dec: '12',
};

function normalizeStr(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function stripArticleSuffix(title: string): string {
  return title
    .replace(/\s*\((video game|videojuego|serie|series|franchise|\d{4} video game)\)\s*$/i, '')
    .trim();
}

function cleanWikiText(raw: string): string {
  return raw
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<ref[^/]*\/>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/'''?/g, '')
    .replace(/\{\{(?:small|nowrap|abbr|sup|sub)\|([^|}]+)[^}]*\}\}/gi, '$1')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractInfoboxField(wikitext: string, fieldNames: string[]): string | null {
  for (const field of fieldNames) {
    const regex = new RegExp(
      `^\\|\\s*${field}\\s*=\\s*([\\s\\S]*?)(?=\\n\\|\\s*[a-zA-Z0-9_ ]+\\s*=|\\n\\}\\})`,
      'im'
    );
    const match = regex.exec(wikitext);
    if (match && match[1]?.trim()) {
      return match[1].trim();
    }
  }
  return null;
}

function parseDateToken(raw: string): string | null {
  const cleaned = cleanWikiText(raw);
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(cleaned);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const mdy = /\b([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})\b/.exec(cleaned);
  if (mdy) {
    const m = MONTHS[mdy[1].toLowerCase()];
    if (m) return `${mdy[3]}-${m}-${mdy[2].padStart(2, '0')}`;
  }

  const dmy = /\b(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})\b/.exec(cleaned);
  if (dmy) {
    const m = MONTHS[dmy[2].toLowerCase()];
    if (m) return `${dmy[3]}-${m}-${dmy[1].padStart(2, '0')}`;
  }

  return null;
}

function parseReleaseDates(releasedRaw: string | null): {
  jp: string | null;
  us: string | null;
  eu: string | null;
} {
  if (!releasedRaw) return { jp: null, us: null, eu: null };

  let jp: string | null = null;
  let us: string | null = null;
  let eu: string | null = null;

  const assignRegion = (regionToken: string, dateStr: string) => {
    const r = regionToken.toUpperCase().trim();
    if (r === 'JP' || r === 'JPN' || r === 'JAPAN') {
      if (!jp) jp = dateStr;
    } else if (r === 'NA' || r === 'US' || r === 'USA' || r === 'NORTH AMERICA') {
      if (!us) us = dateStr;
    } else if (r === 'EU' || r === 'EUR' || r === 'EUROPE' || r === 'PAL' || r === 'AUS' || r === 'AU') {
      if (!eu) eu = dateStr;
    } else if (r === 'WW' || r === 'WORLDWIDE' || r === 'INT') {
      if (!jp) jp = dateStr;
      if (!us) us = dateStr;
      if (!eu) eu = dateStr;
    }
  };

  // Match {{vgrelease|...}} or {{video game release|...}}
  const vgReleaseMatches = releasedRaw.matchAll(
    /\{\{(?:vgrelease|video game release|vgr)([^}]+)\}\}/gi
  );
  for (const m of vgReleaseMatches) {
    const parts = m[1].split('|').map((p) => p.trim()).filter(Boolean);
    const positional: string[] = [];
    for (const part of parts) {
      const eqIdx = part.indexOf('=');
      if (eqIdx > 0) {
        const key = part.slice(0, eqIdx).trim();
        const val = part.slice(eqIdx + 1).trim();
        const d = parseDateToken(val);
        if (d) assignRegion(key, d);
      } else {
        positional.push(part);
      }
    }
    for (let i = 0; i + 1 < positional.length; i += 2) {
      const d = parseDateToken(positional[i + 1]);
      if (d) assignRegion(positional[i], d);
    }
  }

  // Fallback: line-by-line region prefixes like "JP: May 12, 2023"
  if (!jp && !us && !eu) {
    const lines = releasedRaw.split(/\n|<br\s*\/?>|\*/i);
    for (const line of lines) {
      const cleaned = cleanWikiText(line);
      if (!cleaned) continue;
      const d = parseDateToken(cleaned);
      if (!d) continue;
      const prefix = /^(JP|JPN|Japan|NA|US|USA|EU|EUR|PAL|WW|Worldwide)\b/i.exec(cleaned);
      if (prefix) {
        assignRegion(prefix[1], d);
      } else {
        if (!jp) jp = d;
        if (!us) us = d;
        if (!eu) eu = d;
      }
    }
  }

  return { jp, us, eu };
}

function splitWikiList(raw: string | null): string[] {
  if (!raw) return [];
  const unwrapped = raw
    .replace(/\{\{(?:plainlist|unbulleted list|ubl|ublist|flatlist|hlist|collapsible list)\s*\|/gi, '\n')
    .replace(/\}\}/g, '\n');
  return unwrapped
    .split(/\n|<br\s*\/?>|\*|,/i)
    .map((s) => cleanWikiText(s))
    .map((s) => s.replace(/\s*\([^)]*\)\s*$/, '').trim())
    .filter((s) => s.length > 1 && !/^(title|released|platforms?|developer|publisher|vgrelease)$/i.test(s));
}

function extractJapaneseTitle(wikitext: string): string | null {
  // Look in lead section (before first == heading ==)
  const lead = wikitext.split(/\n==/)[0] ?? wikitext;
  const knownInJapan = /known in Japan as\s+(?:\{\{(?:nihongo\d?|lang-ja|transl)\s*\|([^|}]+)(?:\|([^|}]+))?[^}]*\}\}|''+([^']+)''+|"([^"]+)")/i.exec(
    lead
  );
  if (knownInJapan) {
    const candidate = (knownInJapan[1] || knownInJapan[3] || knownInJapan[4] || '').trim();
    if (candidate) return cleanWikiText(candidate);
  }

  const nihongo = /\{\{nihongo\d?\s*\|([^|}]+)(?:\|([^|}]+))?/i.exec(lead);
  if (nihongo) {
    const romajiOrEn = cleanWikiText(nihongo[1] ?? '');
    const jaScript = cleanWikiText(nihongo[2] ?? '');
    if (jaScript && romajiOrEn) return `${romajiOrEn} (${jaScript})`;
    if (romajiOrEn || jaScript) return romajiOrEn || jaScript;
  }

  return null;
}

const PLATFORM_ALIASES: Record<string, string[]> = {
  ps1: ['playstation', 'ps1', 'psx'],
  ps2: ['playstation 2', 'ps2'],
  ps3: ['playstation 3', 'ps3'],
  ps4: ['playstation 4', 'ps4'],
  ps5: ['playstation 5', 'ps5'],
  psp: ['playstation portable', 'psp'],
  psv: ['playstation vita', 'ps vita', 'psv'],
  nes: ['nintendo entertainment system', 'nes', 'famicom'],
  snes: ['super nintendo entertainment system', 'super nintendo', 'snes', 'super famicom'],
  n64: ['nintendo 64', 'n64'],
  gc: ['gamecube', 'nintendo gamecube', 'ngc', 'gc'],
  wii: ['wii', 'nintendo wii'],
  wiiu: ['wii u', 'nintendo wii u'],
  nsw: ['nintendo switch', 'switch', 'nsw'],
  gb: ['game boy'],
  gbc: ['game boy color'],
  gba: ['game boy advance', 'gba'],
  nds: ['nintendo ds', 'nds'],
  '3ds': ['nintendo 3ds', '3ds'],
  md: ['sega genesis', 'mega drive', 'sega mega drive'],
  dc: ['dreamcast', 'sega dreamcast'],
  xbox: ['xbox'],
  x360: ['xbox 360'],
  xone: ['xbox one'],
  xsx: ['xbox series x', 'xbox series s', 'xbox series x s'],
  pc: ['microsoft windows', 'windows', 'pc', 'ms dos', 'dos'],
};

function matchPlatformId(
  platformNames: string[],
  platforms: CachedLookupBundle['platforms']
): number | null {
  if (platformNames.length === 0) return null;

  if (platformNames.length > 1) {
    const multi = platforms.find(
      (p) =>
        normalizeStr(p.abbreviation) === 'multi' ||
        normalizeStr(p.name).includes('multi')
    );
    if (multi) return multi.id;
  }

  const target = normalizeStr(platformNames[0]);
  for (const p of platforms) {
    if (normalizeStr(p.name) === target || normalizeStr(p.abbreviation) === target) {
      return p.id;
    }
  }
  for (const [, aliases] of Object.entries(PLATFORM_ALIASES)) {
    if (aliases.includes(target)) {
      const found = platforms.find(
        (p) =>
          aliases.includes(normalizeStr(p.name)) ||
          aliases.includes(normalizeStr(p.abbreviation))
      );
      if (found) return found.id;
    }
  }
  return (
    platforms.find(
      (p) =>
        normalizeStr(p.name).includes(target) || target.includes(normalizeStr(p.name))
    )?.id ?? null
  );
}

function matchEntityByName<T extends { id: number; name: string }>(
  names: string[],
  entities: T[]
): number | null {
  for (const raw of names) {
    const target = normalizeStr(raw);
    if (!target) continue;
    const exact = entities.find((e) => normalizeStr(e.name) === target);
    if (exact) return exact.id;
    const partial = entities.find((e) => {
      const en = normalizeStr(e.name);
      return en.length >= 3 && (en.includes(target) || target.includes(en));
    });
    if (partial) return partial.id;
  }
  return null;
}

export async function lookupGameFromWikipedia(
  queryTitle: string,
  lookups: CachedLookupBundle | null
): Promise<WikipediaGameMetadata | null> {
  const cleanQuery = queryTitle.trim();
  if (!cleanQuery) return null;

  const enUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
    `${cleanQuery} video game`
  )}&gsrlimit=5&prop=revisions|pageprops|langlinks&rvprop=content&rvslots=main&rvsection=0&ppprop=wikibase_item&lllang=es&format=json&origin=*`;

  const enRes = await fetch(enUrl, { signal: AbortSignal.timeout(7000) });
  if (!enRes.ok) return null;

  const enData = (await enRes.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          title: string;
          index?: number;
          revisions?: Array<{ slots?: { main?: { '*': string } } }>;
          pageprops?: { wikibase_item?: string };
          langlinks?: Array<{ '*': string }>;
        }
      >;
    };
  };

  const pages = Object.values(enData.query?.pages ?? {}).sort(
    (a, b) => (a.index ?? 99) - (b.index ?? 99)
  );
  if (pages.length === 0) return null;

  const bestPage =
    pages.find((p) =>
      /\{\{\s*Infobox video game/i.test(p.revisions?.[0]?.slots?.main?.['*'] ?? '')
    ) ?? pages[0];

  const wikitext = bestPage.revisions?.[0]?.slots?.main?.['*'] ?? '';
  const infoboxTitle = extractInfoboxField(wikitext, ['title']);
  const titleEn = infoboxTitle
    ? cleanWikiText(infoboxTitle)
    : stripArticleSuffix(bestPage.title);

  let titleEs: string | null = bestPage.langlinks?.[0]?.['*']
    ? stripArticleSuffix(bestPage.langlinks[0]['*'])
    : null;
  let titleJa: string | null = extractJapaneseTitle(wikitext);

  // Wikidata fallback for ES/JA labels if missing
  const qid = bestPage.pageprops?.wikibase_item;
  if (qid && (!titleEs || !titleJa)) {
    try {
      const wdUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(
        qid
      )}&props=labels&languages=en|es|ja&format=json&origin=*`;
      const wdRes = await fetch(wdUrl, { signal: AbortSignal.timeout(5000) });
      if (wdRes.ok) {
        const wdData = (await wdRes.json()) as {
          entities?: Record<
            string,
            { labels?: Record<string, { value?: string }> }
          >;
        };
        const labels = wdData.entities?.[qid]?.labels;
        if (!titleEs && labels?.es?.value) titleEs = labels.es.value;
        if (!titleJa && labels?.ja?.value) titleJa = labels.ja.value;
      }
    } catch {
      // ignore Wikidata fallback errors
    }
  }

  // Spanish Wikipedia fallback if still no Spanish title
  if (!titleEs) {
    try {
      const esUrl = `https://es.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        `${cleanQuery} videojuego`
      )}&srlimit=1&format=json&origin=*`;
      const esRes = await fetch(esUrl, { signal: AbortSignal.timeout(4500) });
      if (esRes.ok) {
        const esData = (await esRes.json()) as {
          query?: { search?: Array<{ title: string }> };
        };
        const firstEs = esData.query?.search?.[0]?.title;
        if (firstEs) titleEs = stripArticleSuffix(firstEs);
      }
    } catch {
      // ignore ES fallback errors
    }
  }

  const releasedRaw = extractInfoboxField(wikitext, ['released', 'release']);
  const dates = parseReleaseDates(releasedRaw);

  const platformsRaw = extractInfoboxField(wikitext, ['platforms', 'platform']);
  const platformNames = splitWikiList(platformsRaw);

  const devRaw = extractInfoboxField(wikitext, ['developer', 'developers']);
  const pubRaw = extractInfoboxField(wikitext, ['publisher', 'publishers']);
  const seriesRaw = extractInfoboxField(wikitext, ['series']);
  const seriesList = lookups?.series ?? [];
  let seriesId = matchEntityByName(splitWikiList(seriesRaw), seriesList);
  if (!seriesId && titleEn) {
    const normTitle = normalizeStr(titleEn);
    const prefixMatch = [...seriesList]
      .sort((a, b) => b.name.length - a.name.length)
      .find((s) => {
        const ns = normalizeStr(s.name);
        return ns.length >= 3 && (normTitle === ns || normTitle.startsWith(`${ns} `));
      });
    seriesId = prefixMatch?.id ?? null;
  }

  return {
    sourceTitle: bestPage.title,
    titleEn,
    titleEs,
    titleJa,
    releaseDateJp: dates.jp,
    releaseDateUs: dates.us,
    releaseDateEu: dates.eu,
    platformId: matchPlatformId(platformNames, lookups?.platforms ?? []),
    seriesId,
    developerId: matchEntityByName(splitWikiList(devRaw), lookups?.developers ?? []),
    companyId: matchEntityByName(splitWikiList(pubRaw), lookups?.companies ?? []),
  };
}
