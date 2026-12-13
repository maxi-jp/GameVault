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
  genreId: number | null;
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
    .replace(/\{\{(?:small|nowrap|abbr|sup|sub|lang\|[a-z-]+)\|([^|}]+)[^}]*\}\}/gi, '$1')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Brace-depth-aware Infobox video game field parser so nested templates
 * like {{Plainlist|...}}, {{ubl|...}}, or {{vgrelease|...}} are never truncated.
 */
function parseInfoboxFields(wikitext: string): Record<string, string> {
  const startMatch = /\{\{\s*Infobox video game\b/i.exec(wikitext);
  if (!startMatch) return {};

  let i = startMatch.index + 2;
  let braceDepth = 1;
  let bracketDepth = 0;
  let bodyEnd = wikitext.length;

  while (i < wikitext.length && braceDepth > 0) {
    const two = wikitext.slice(i, i + 2);
    if (two === '{{') {
      braceDepth += 1;
      i += 2;
    } else if (two === '}}') {
      braceDepth -= 1;
      if (braceDepth === 0) {
        bodyEnd = i;
        break;
      }
      i += 2;
    } else if (two === '[[') {
      bracketDepth += 1;
      i += 2;
    } else if (two === ']]') {
      bracketDepth = Math.max(0, bracketDepth - 1);
      i += 2;
    } else {
      i += 1;
    }
  }

  const body = wikitext.slice(startMatch.index + startMatch[0].length, bodyEnd);
  const chunks: string[] = [];
  let curStart = 0;
  braceDepth = 0;
  bracketDepth = 0;

  for (let j = 0; j < body.length; j++) {
    const two = body.slice(j, j + 2);
    if (two === '{{') {
      braceDepth += 1;
      j += 1;
    } else if (two === '}}') {
      braceDepth = Math.max(0, braceDepth - 1);
      j += 1;
    } else if (two === '[[') {
      bracketDepth += 1;
      j += 1;
    } else if (two === ']]') {
      bracketDepth = Math.max(0, bracketDepth - 1);
      j += 1;
    } else if (body[j] === '|' && braceDepth === 0 && bracketDepth === 0) {
      chunks.push(body.slice(curStart, j));
      curStart = j + 1;
    }
  }
  chunks.push(body.slice(curStart));

  const fields: Record<string, string> = {};
  for (const chunk of chunks) {
    const eqIdx = chunk.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = chunk.slice(0, eqIdx).trim().toLowerCase();
    const val = chunk.slice(eqIdx + 1).trim();
    if (key && val) {
      fields[key] = val;
    }
  }
  return fields;
}

function getField(fields: Record<string, string>, names: string[]): string | null {
  for (const n of names) {
    const v = fields[n.toLowerCase()];
    if (v) return v;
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
    const tokens = regionToken.split(/[/,;&]+/).map((t) => t.toUpperCase().trim());
    for (const r of tokens) {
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
    }
  };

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
  // Protect pipe inside [[Target|Display]] before splitting on top-level |
  const protectedLinks = raw.replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, '[[$2]]');
  const unwrapped = protectedLinks
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<ref[^/]*\/>/gi, '')
    .replace(
      /\{\{(?:plainlist|unbulleted list|ubl|ublist|flatlist|hlist|collapsible list)\s*\|?/gi,
      '\n'
    )
    .replace(/\}\}/g, '\n');

  return unwrapped
    .split(/\n|<br\s*\/?>|\*|\||,/i)
    .filter((s) => !/^\s*(?:title|framestyle|liststyle|bullets)\s*=/i.test(s))
    .map((s) => cleanWikiText(s))
    .map((s) => s.replace(/\s*\([^)]*\)\s*$/, '').trim())
    .filter((s) => s.length > 1 && !/^(vgrelease|plainlist|ubl|hlist)$/i.test(s));
}

function extractJapaneseTitle(wikitext: string): string | null {
  const lead = wikitext.split(/\n==/)[0] ?? wikitext;
  const knownPatterns = [
    /(?:known|released)\s+in\s+Japan\s+as\s+(?:\{\{(?:nihongo\d?|lang-ja|transl)\s*\|([^|}]+)(?:\|([^|}]+))?[^}]*\}\}|''+([^']+)''+|"([^"]+)")/i,
    /(?:known|released)\s+as\s+(?:\{\{(?:nihongo\d?|lang-ja|transl)\s*\|([^|}]+)(?:\|([^|}]+))?[^}]*\}\}|''+([^']+)''+|"([^"]+)")\s+in\s+Japan/i,
  ];
  for (const pat of knownPatterns) {
    const m = pat.exec(lead);
    if (m) {
      const romaji = cleanWikiText(m[1] || m[3] || m[4] || '');
      const ja = cleanWikiText(m[2] || '');
      if (romaji && ja) return `${romaji} (${ja})`;
      if (romaji || ja) return romaji || ja;
    }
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
  psx: ['playstation', 'ps1', 'psx'],
  ps2: ['playstation 2', 'ps2'],
  ps3: ['playstation 3', 'ps3'],
  ps4: ['playstation 4', 'ps4'],
  ps5: ['playstation 5', 'ps5'],
  psp: ['playstation portable', 'psp'],
  'ps vita': ['playstation vita', 'ps vita', 'psv'],
  nes: ['nintendo entertainment system', 'nes', 'famicom'],
  snes: ['super nintendo entertainment system', 'super nintendo', 'snes', 'super famicom'],
  n64: ['nintendo 64', 'n64'],
  ngc: ['gamecube', 'nintendo gamecube', 'ngc', 'gc'],
  wii: ['wii', 'nintendo wii'],
  wiiu: ['wii u', 'wiiu', 'nintendo wii u'],
  ns: ['nintendo switch', 'switch', 'ns', 'nsw'],
  ns2: ['nintendo switch 2', 'switch 2', 'ns2'],
  gb: ['game boy'],
  gbc: ['game boy color'],
  gba: ['game boy advance', 'gba'],
  nds: ['nintendo ds', 'nds'],
  '3ds': ['nintendo 3ds', '3ds'],
  smd: ['sega genesis', 'mega drive', 'sega mega drive', 'smd'],
  sms: ['master system', 'sega master system', 'sms'],
  ss: ['sega saturn', 'saturn'],
  dc: ['dreamcast', 'sega dreamcast'],
  gg: ['game gear', 'sega game gear'],
  xbox: ['xbox'],
  x360: ['xbox 360'],
  xone: ['xbox one'],
  xs: ['xbox series x', 'xbox series s', 'xbox series x s', 'xbox series x and series s'],
  pc: ['microsoft windows', 'windows', 'pc', 'ms dos', 'dos', 'macos', 'linux'],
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
  for (const [abbr, aliases] of Object.entries(PLATFORM_ALIASES)) {
    if (aliases.includes(target)) {
      const found = platforms.find(
        (p) =>
          normalizeStr(p.abbreviation) === abbr ||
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

const GENRE_SYNONYMS: Array<[string[], string[]]> = [
  [['metroidvania'], ['metroidvania']],
  [['roguelite'], ['roguelite']],
  [['roguelike'], ['roguelike']],
  [['survival horror'], ['survival horror']],
  [['action role playing', 'action rpg'], ['a rpg', 'action rpg']],
  [['tactical role playing', 'tactical rpg'], ['trpg']],
  [['japanese role playing', 'jrpg'], ['jrpg']],
  [['mmorpg', 'massively multiplayer online role playing'], ['mmorpg']],
  [['role playing', 'rpg'], ['rpg']],
  [['first person shooter', 'fps'], ['fps']],
  [['third person shooter', 'tps'], ['tps']],
  [['tactical shooter'], ['tactical shooter']],
  [['rail shooter'], ['rail shooter']],
  [['shoot em up', 'shmup'], ['shoot em up']],
  [['scrolling shooter'], ['scrolling shooter']],
  [['real time strategy', 'rts'], ['rts']],
  [['turn based strategy', 'turn based tactics'], ['turnos', 'estrategia']],
  [['tower defense'], ['tower defense']],
  [['strategy'], ['estrategia']],
  [['action adventure'], ['action adventure']],
  [['graphic adventure'], ['aventura grafica']],
  [['visual novel'], ['novela visual']],
  [['interactive drama', 'interactive film'], ['interactive drama']],
  [['puzzle platformer', 'puzzle platform'], ['puzzle platformer']],
  [['action platformer', 'action platform'], ['action platformer']],
  [['platformer', 'platform'], ['plat']],
  [['beat em up', 'brawler'], ['beat em up']],
  [['hack and slash', 'hack n slash'], ['h s', 'hack and slash']],
  [['fighting'], ['fighting', '1vs1']],
  [['stealth'], ['infiltracion']],
  [['rhythm'], ['rhythm game', 'musical']],
  [['music'], ['musical']],
  [['sim racing', 'racing simulation'], ['conduccion simulacion']],
  [['kart racing', 'arcade racing', 'racing'], ['arcade racing', 'conduccion simulacion']],
  [['sandbox'], ['sandbox']],
  [['life simulation', 'social simulation'], ['life simulation', 'social simulation']],
  [['city building', 'construction and management'], ['construccion y simulacion']],
  [['simulation'], ['sim']],
  [['puzzle'], ['puzzle']],
  [['party'], ['party']],
  [['pinball'], ['pinball']],
  [['dungeon crawler'], ['dungeon crawler']],
  [['adventure'], ['aventuras']],
  [['action'], ['accion']],
  [['arcade'], ['arcade']],
  [['sports', 'sport'], ['dep']],
];

function matchGenreId(
  genreNames: string[],
  genres: CachedLookupBundle['genres']
): number | null {
  for (const raw of genreNames) {
    const target = normalizeStr(raw);
    if (!target) continue;

    // 1. Direct match on code / nameEn / nameEs
    const direct = genres.find(
      (g) =>
        normalizeStr(g.code) === target ||
        normalizeStr(g.nameEn) === target ||
        normalizeStr(g.nameEs) === target
    );
    if (direct) return direct.id;

    // 2. Synonym table match
    for (const [wikiTerms, dbTargets] of GENRE_SYNONYMS) {
      if (wikiTerms.some((term) => target === term || target.includes(term))) {
        for (const dbTarget of dbTargets) {
          const found = genres.find(
            (g) =>
              normalizeStr(g.code) === dbTarget ||
              normalizeStr(g.nameEn) === dbTarget ||
              normalizeStr(g.nameEs) === dbTarget
          );
          if (found) return found.id;
        }
      }
    }
  }
  return null;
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

function normalizeTitleForMatch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SEQUEL_TOKEN_RE = /^(?:\d+|ii|iii|iv|v|vi|vii|viii|ix|x|dx|hd)$/;

function scoreWikipediaTitle(queryTitle: string, candidateTitle: string): number {
  const normQuery = normalizeTitleForMatch(queryTitle);
  const normCand = normalizeTitleForMatch(stripArticleSuffix(candidateTitle));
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

export async function lookupGameFromWikipedia(
  queryTitle: string,
  lookups: CachedLookupBundle | null
): Promise<WikipediaGameMetadata | null> {
  const cleanQuery = queryTitle.trim();
  if (!cleanQuery) return null;

  const enUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
    `${cleanQuery} video game`
  )}&gsrlimit=8&prop=revisions|pageprops|langlinks&rvprop=content&rvslots=main&rvsection=0&ppprop=wikibase_item&lllang=es&format=json&origin=*`;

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

  const pages = Object.values(enData.query?.pages ?? {});
  if (pages.length === 0) return null;

  const rankedPages = [...pages].sort((a, b) => {
    const wikiA = a.revisions?.[0]?.slots?.main?.['*'] ?? '';
    const wikiB = b.revisions?.[0]?.slots?.main?.['*'] ?? '';
    const scoreA =
      (/\{\{\s*Infobox video game/i.test(wikiA) ? 100 : 0) +
      scoreWikipediaTitle(cleanQuery, a.title) -
      (a.index ?? 99) * 2;
    const scoreB =
      (/\{\{\s*Infobox video game/i.test(wikiB) ? 100 : 0) +
      scoreWikipediaTitle(cleanQuery, b.title) -
      (b.index ?? 99) * 2;
    return scoreB - scoreA;
  });

  const bestPage = rankedPages[0];

  const wikitext = bestPage.revisions?.[0]?.slots?.main?.['*'] ?? '';
  const fields = parseInfoboxFields(wikitext);
  const infoboxTitle = getField(fields, ['title']);
  const titleEn = infoboxTitle
    ? cleanWikiText(infoboxTitle)
    : stripArticleSuffix(bestPage.title);

  let titleEs: string | null = bestPage.langlinks?.[0]?.['*']
    ? stripArticleSuffix(bestPage.langlinks[0]['*'])
    : null;
  let titleJa: string | null = extractJapaneseTitle(wikitext);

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

  if (!titleEs) {
    try {
      const esUrl = `https://es.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        `${cleanQuery} videojuego`
      )}&srlimit=5&format=json&origin=*`;
      const esRes = await fetch(esUrl, { signal: AbortSignal.timeout(4500) });
      if (esRes.ok) {
        const esData = (await esRes.json()) as {
          query?: { search?: Array<{ title: string }> };
        };
        const esHits = esData.query?.search ?? [];
        const bestEs = [...esHits].sort(
          (a, b) => scoreWikipediaTitle(cleanQuery, b.title) - scoreWikipediaTitle(cleanQuery, a.title)
        )[0];
        if (bestEs?.title) titleEs = stripArticleSuffix(bestEs.title);
      }
    } catch {
      // ignore ES fallback errors
    }
  }

  const dates = parseReleaseDates(getField(fields, ['released', 'release']));
  const platformNames = splitWikiList(getField(fields, ['platforms', 'platform']));
  const genreNames = splitWikiList(getField(fields, ['genre', 'genres']));
  const devNames = splitWikiList(getField(fields, ['developer', 'developers']));
  const pubNames = splitWikiList(getField(fields, ['publisher', 'publishers']));
  const seriesNames = splitWikiList(getField(fields, ['series']));

  const seriesList = lookups?.series ?? [];
  let seriesId = matchEntityByName(seriesNames, seriesList);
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
    genreId: matchGenreId(genreNames, lookups?.genres ?? []),
    seriesId,
    developerId: matchEntityByName(devNames, lookups?.developers ?? []),
    companyId: matchEntityByName(pubNames, lookups?.companies ?? []),
  };
}
