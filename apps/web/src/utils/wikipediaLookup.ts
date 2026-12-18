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
  platformLabel: string | null;
  genreId: number | null;
  genreLabel: string | null;
  seriesId: number | null;
  seriesLabel: string | null;
  developerId: number | null;
  developerLabel: string | null;
  companyId: number | null;
  companyLabel: string | null;
}

const MONTHS: Record<string, string> = {
  january: '01',
  jan: '01',
  enero: '01',
  ene: '01',
  february: '02',
  feb: '02',
  febrero: '02',
  march: '03',
  mar: '03',
  marzo: '03',
  april: '04',
  apr: '04',
  abril: '04',
  abr: '04',
  may: '05',
  mayo: '05',
  june: '06',
  jun: '06',
  junio: '06',
  july: '07',
  jul: '07',
  julio: '07',
  august: '08',
  aug: '08',
  agosto: '08',
  ago: '08',
  september: '09',
  sep: '09',
  sept: '09',
  septiembre: '09',
  setiembre: '09',
  october: '10',
  oct: '10',
  octubre: '10',
  november: '11',
  nov: '11',
  noviembre: '11',
  december: '12',
  dec: '12',
  diciembre: '12',
  dic: '12',
};

function normalizeStr(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function stripWikipediaArticleSuffix(title: string): string {
  return title
    .replace(
      /\s*\((?:video game|videojuego|serie|series|franchise|\d{4}\s+video\s+game|juego|videojuegos)\)\s*$/i,
      ''
    )
    .trim();
}

export function cleanWikipediaText(raw: string): string {
  return raw
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<ref[^/]*\/>/gi, '')
    .replace(/\{\{(?:nihongo|nihongo2|nihongo3|lang\|[^|]+)\|([^|}]+)[^}]*\}\}/gi, '$1')
    .replace(/\{\{(?:small|nowrap|abbr|sup|sub)\|([^|}]+)[^}]*\}\}/gi, '$1')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/<br\s*\/?>/gi, ', ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/''+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Brace- and bracket-depth-aware Infobox parser for English and Spanish Wikipedia
 * (`Infobox video game`, `Infobox VG`, `Ficha de videojuego`) so nested templates
 * (`{{Plainlist|...}}`, `{{ubl|class=nowrap|...}}`, `{{Video game release|...}}`, `<ref>{{cite...}}</ref>`)
 * never split or truncate fields.
 */
export function parseWikipediaInfoboxFields(wikitext: string): Record<string, string> {
  const startMatch = /\{\{\s*(?:Infobox video game|Infobox VG|Ficha de videojuego)\b/i.exec(wikitext);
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

function normalizeMonthToken(rawMonth: string): string | null {
  if (/^\d{1,2}$/.test(rawMonth)) {
    const num = Number(rawMonth);
    return num >= 1 && num <= 12 ? String(num).padStart(2, '0') : null;
  }
  const clean = rawMonth
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\.$/, '');
  return MONTHS[clean] ?? MONTHS[rawMonth.toLowerCase()] ?? null;
}

export function parseFlexibleDateToken(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;

  const iso = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(s);
  if (iso) {
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${iso[1]}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // Day-Month-Year (English "30 November 2001" or Spanish "30 de noviembre de 2001")
  const dmy = /\b(\d{1,2})\s+(?:de\s+)?([A-Za-záéíóúÁÉÍÓÚ.]+),?\s+(?:de\s+|del\s+)?(\d{4})\b/i.exec(s);
  if (dmy) {
    const m = normalizeMonthToken(dmy[2]);
    const day = Number(dmy[1]);
    if (m && day >= 1 && day <= 31) {
      return `${dmy[3]}-${m}-${String(day).padStart(2, '0')}`;
    }
  }

  // Month-Day-Year ("November 13, 2001")
  const mdy = /\b([A-Za-záéíóúÁÉÍÓÚ.]+)\s+(\d{1,2}),?\s+(\d{4})\b/i.exec(s);
  if (mdy) {
    const m = normalizeMonthToken(mdy[1]);
    const day = Number(mdy[2]);
    if (m && day >= 1 && day <= 31) {
      return `${mdy[3]}-${m}-${String(day).padStart(2, '0')}`;
    }
  }

  return null;
}

type CanonicalRegion = 'JP' | 'US' | 'EU' | 'WW' | 'OTHER';

function classifySingleRegionToken(rawToken: string): CanonicalRegion | null {
  const norm = rawToken
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\./g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!norm) return null;

  if (
    norm === 'WW' ||
    norm === 'WORLDWIDE' ||
    norm === 'WORLD' ||
    norm === 'INT' ||
    norm === 'INTL' ||
    norm === 'INTERNATIONAL' ||
    norm === 'GLOBAL' ||
    norm === 'MUNDIAL' ||
    norm === 'MUNDO'
  ) {
    return 'WW';
  }
  if (
    norm === 'NA' ||
    norm === 'US' ||
    norm === 'USA' ||
    norm === 'NORTH AMERICA' ||
    norm === 'NORTEAMERICA' ||
    norm === 'AMERICA DEL NORTE' ||
    norm === 'ESTADOS UNIDOS' ||
    norm === 'EE UU' ||
    norm === 'EEUU'
  ) {
    return 'US';
  }
  if (
    norm === 'EU' ||
    norm === 'EUR' ||
    norm === 'PAL' ||
    norm === 'EUROPE' ||
    norm === 'EUROPA' ||
    norm === 'UNION EUROPEA' ||
    norm === 'UE' ||
    norm === 'ES' ||
    norm === 'ESP' ||
    norm === 'ESPANA' ||
    norm === 'SPAIN' ||
    norm === 'UK'
  ) {
    return 'EU';
  }
  if (norm === 'JP' || norm === 'JPN' || norm === 'JAPAN' || norm === 'JAPON') {
    return 'JP';
  }
  if (
    norm === 'AU' ||
    norm === 'AUS' ||
    norm === 'ANZ' ||
    norm === 'AUSTRALIA' ||
    norm === 'AUSTRALASIA' ||
    norm === 'OCEANIA' ||
    norm === 'KR' ||
    norm === 'KOR' ||
    norm === 'KOREA' ||
    norm === 'SOUTH KOREA' ||
    norm === 'CN' ||
    norm === 'CHN' ||
    norm === 'CHINA' ||
    norm === 'TW' ||
    norm === 'TWN' ||
    norm === 'TAIWAN' ||
    norm === 'HK' ||
    norm === 'HKG' ||
    norm === 'HONG KONG' ||
    norm === 'BR' ||
    norm === 'BRA' ||
    norm === 'BRAZIL' ||
    norm === 'BRASIL' ||
    norm === 'CA' ||
    norm === 'CAN' ||
    norm === 'CANADA' ||
    norm === 'RU' ||
    norm === 'RUS' ||
    norm === 'RUSSIA' ||
    norm === 'SA' ||
    norm === 'LATAM'
  ) {
    return 'OTHER';
  }
  return null;
}

function classifyRegionGroup(rawGroup: string): CanonicalRegion[] {
  const parts = rawGroup
    .split(/\s*(?:\/|,|&|\+|\band\b|\by\b)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return [];

  const regions: CanonicalRegion[] = [];
  for (const p of parts) {
    const c = classifySingleRegionToken(p);
    if (!c) return [];
    regions.push(c);
  }
  return regions;
}

const TEMPLATE_FORMAT_KEYS = new Set([
  'class',
  'style',
  'liststyle',
  'framestyle',
  'title',
  'titlestyle',
  'bullets',
  'para',
  'df',
  'mf',
]);

function expandInnermostReleaseTemplate(tplContent: string): string {
  const parts = tplContent.split('|').map((p) => p.trim());
  const rawName = (parts[0] ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  const args = parts.slice(1);

  // 1. Date templates: {{Start date|YYYY|MM|DD}}, {{dts|YYYY|MM|DD}}, {{Fecha de inicio|YYYY|MM|DD}}
  if (
    rawName === 'start date' ||
    rawName === 'start date and age' ||
    rawName === 'release date' ||
    rawName === 'release date and age' ||
    rawName === 'dts' ||
    rawName === 'fecha de inicio'
  ) {
    const pos = args.filter((a) => !a.includes('='));
    if (pos.length === 1) {
      return parseFlexibleDateToken(pos[0]) ?? pos[0];
    }
    if (pos.length >= 3 && /^\d{4}$/.test(pos[0])) {
      const m = normalizeMonthToken(pos[1]);
      const d = Number(pos[2]);
      if (m && d >= 1 && d <= 31) {
        return `${pos[0]}-${m}-${String(d).padStart(2, '0')}`;
      }
    }
    return pos.join(' ');
  }

  // Spanish {{Fecha|DD|MM|YYYY}} or {{Fecha|DD|mes|YYYY}}
  if (rawName === 'fecha') {
    const pos = args.filter((a) => !a.includes('='));
    if (pos.length >= 3 && /^\d{4}$/.test(pos[2])) {
      const d = Number(pos[0]);
      const m = normalizeMonthToken(pos[1]);
      if (m && d >= 1 && d <= 31) {
        return `${pos[2]}-${m}-${String(d).padStart(2, '0')}`;
      }
    }
    return pos.join(' ');
  }

  // {{vgy|2001}} or {{vgy|2001|November 13}}
  if (rawName === 'vgy') {
    const pos = args.filter((a) => !a.includes('='));
    if (pos.length >= 2) return `${pos[1]}, ${pos[0]}`;
    return pos[0] ?? '';
  }

  // 2. Flag / country templates on EN & ES Wikipedia
  if (rawName === 'bandera' || rawName === 'flag' || rawName === 'flagicon') {
    const target = args[0] ?? '';
    const reg = classifySingleRegionToken(target);
    return reg ? ` ${reg}: ` : ' ';
  }
  const directFlag = classifySingleRegionToken(rawName);
  if (directFlag && args.length === 0) {
    return ` ${directFlag}: `;
  }

  // 3. Inline text wrappers: {{abbr|NA|North America}}, {{nowrap|...}}, {{small|...}}, {{lang|...}}
  if (rawName === 'abbr' || rawName === 'nowrap' || rawName === 'small' || rawName === 'sup' || rawName === 'sub') {
    const pos = args.filter((a) => !a.includes('='));
    return pos[0] ?? '';
  }
  if (rawName === 'nihongo' || rawName === 'nihongo2' || rawName === 'nihongo3' || rawName.startsWith('lang')) {
    const pos = args.filter((a) => !a.includes('='));
    return pos[0] ?? '';
  }

  // 4. {{Video game release|...}} / {{vgrelease|...}} / {{vgr|...}} / {{vgrelease new|...}}
  if (
    rawName === 'vgrelease' ||
    rawName === 'video game release' ||
    rawName === 'vgrelease new' ||
    rawName === 'vgr'
  ) {
    const out: string[] = [];
    const positional: string[] = [];
    for (const arg of args) {
      if (!arg) continue;
      const eqIdx = arg.indexOf('=');
      if (eqIdx > 0) {
        const k = arg.slice(0, eqIdx).trim();
        const v = arg.slice(eqIdx + 1).trim();
        if (TEMPLATE_FORMAT_KEYS.has(k.toLowerCase())) continue;
        if (/^\d+$/.test(k)) {
          positional.push(v);
        } else {
          out.push(`${k}: ${v}`);
        }
      } else {
        positional.push(arg);
      }
    }
    if (positional.length === 1) {
      out.push(positional[0]);
    } else {
      for (let i = 0; i + 1 < positional.length; i += 2) {
        out.push(`${positional[i]}: ${positional[i + 1]}`);
      }
    }
    return `\n${out.join('\n')}\n`;
  }

  // 5. List templates: {{ubl|...}}, {{unbulleted list|...}}, {{plainlist|...}}, {{flatlist|...}}, {{hlist|...}}, {{collapsible list|...}}
  if (
    rawName === 'ubl' ||
    rawName === 'ublist' ||
    rawName === 'unbulleted list' ||
    rawName === 'plainlist' ||
    rawName === 'flatlist' ||
    rawName === 'hlist' ||
    rawName === 'collapsible list' ||
    rawName === 'vgrelease⣯'
  ) {
    const items: string[] = [];
    for (const arg of args) {
      if (!arg) continue;
      const eqIdx = arg.indexOf('=');
      if (eqIdx > 0) {
        const k = arg.slice(0, eqIdx).trim().toLowerCase();
        const v = arg.slice(eqIdx + 1).trim();
        if (TEMPLATE_FORMAT_KEYS.has(k)) continue;
        if (/^\d+$/.test(k)) {
          items.push(v);
          continue;
        }
      }
      items.push(arg);
    }
    return `\n${items.join('\n')}\n`;
  }

  // Any other unknown template: drop or unwrap positional text safely
  const pos = args.filter((a) => !a.includes('='));
  return pos.join(' ');
}

/**
 * Extracts regional launch dates (`jp`, `us`, `eu`) in strict top-to-bottom document order:
 * - Preserves the FIRST date listed for each region across multi-platform releases
 *   (e.g. PS2 -> GameCube -> Xbox on James Bond 007: Agent Under Fire).
 * - Applies `WW` / `Worldwide` / `INT` / `Global` / `Mundial` (and bare MOS:VG worldwide dates)
 *   to all three regions (`jp`, `us`, `eu`) for any region not yet populated.
 * - Does not conflate `AUS`/`KOR`/etc. with `EU` or worldwide dates.
 */
export function parseWikipediaReleaseDates(releasedRaw: string | null | undefined): {
  jp: string | null;
  us: string | null;
  eu: string | null;
} {
  if (!releasedRaw) return { jp: null, us: null, eu: null };

  // 1. Strip comments & <ref>...</ref> blocks before touching templates
  let work = releasedRaw
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<ref[^/]*\/>/gi, '')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1');

  // 2. Iteratively expand innermost {{...}} templates in document order
  for (let pass = 0; pass < 12 && work.includes('{{'); pass++) {
    const next = work.replace(/\{\{([^{}]*)\}\}/g, (_, inner: string) =>
      expandInnermostReleaseTemplate(inner)
    );
    if (next === work) break;
    work = next;
  }

  // 3. Normalize HTML breaks, bullets, quotes, and entities into clean lines
  work = work
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:li|div|p|ul|ol)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/''+/g, '');

  const rawSegments = work
    .split(/\r?\n|\*|•|;/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  let jp: string | null = null;
  let us: string | null = null;
  let eu: string | null = null;
  let pendingRegions: CanonicalRegion[] = [];

  const applyDateForRegions = (regions: CanonicalRegion[], dateStr: string) => {
    for (const r of regions) {
      if (r === 'JP') {
        if (!jp) jp = dateStr;
      } else if (r === 'US') {
        if (!us) us = dateStr;
      } else if (r === 'EU') {
        if (!eu) eu = dateStr;
      } else if (r === 'WW') {
        if (!jp) jp = dateStr;
        if (!us) us = dateStr;
        if (!eu) eu = dateStr;
      }
    }
  };

  const datePatternSrc =
    '(?:\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}\\s+(?:de\\s+)?[A-Za-záéíóúÁÉÍÓÚ.]+,?\\s+(?:de\\s+|del\\s+)?\\d{4}|[A-Za-záéíóúÁÉÍÓÚ.]+\\s+\\d{1,2},?\\s+\\d{4})';

  for (const seg of rawSegments) {
    // Check if the entire segment is just a standalone region label (e.g. "North America:")
    const standalone = seg.replace(/[:–—-]+$/, '').trim();
    if (!parseFlexibleDateToken(seg)) {
      const regOnly = classifyRegionGroup(standalone);
      pendingRegions = regOnly;
      continue;
    }

    let matchedOnLine = false;

    // Pattern A: RegionGroup followed by ":" / "-" (or short code + space) and a Date
    // Supports multiple pairs on one line, e.g. "NA: November 13, 2001 EU: November 30, 2001" or "PS2 - NA/EU: November 13, 2001"
    const prefixRe = new RegExp(
      `([A-Za-záéíóúÁÉÍÓÚñÑ.]+(?:\\s*(?:\\/|&|\\+|,|\\band\\b|\\by\\b|\\s)\\s*[A-Za-záéíóúÁÉÍÓÚñÑ.]+){0,4})\\s*(?:[:–—-]|\\s)\\s*(${datePatternSrc})`,
      'gi'
    );
    for (const m of seg.matchAll(prefixRe)) {
      const rawCandidateRegion = m[1].trim();
      const dateStr = parseFlexibleDateToken(m[2]);
      if (!dateStr) continue;

      // Try full candidate string first, then suffix tokens (in case a platform name preceded the region, e.g. "PlayStation 2 NA")
      let regions = classifyRegionGroup(rawCandidateRegion);
      if (regions.length === 0) {
        const words = rawCandidateRegion.split(/\s+/);
        for (let start = 1; start < words.length; start++) {
          regions = classifyRegionGroup(words.slice(start).join(' '));
          if (regions.length > 0) break;
        }
      }
      if (regions.length > 0) {
        applyDateForRegions(regions, dateStr);
        matchedOnLine = true;
      }
    }

    // Pattern B: Date followed by "(RegionGroup)" e.g. "November 13, 2001 (NA)" or "13 de noviembre de 2001 (Europa)"
    const suffixRe = new RegExp(`(${datePatternSrc})\\s*\\(([^)]+)\\)`, 'gi');
    for (const m of seg.matchAll(suffixRe)) {
      const dateStr = parseFlexibleDateToken(m[1]);
      if (!dateStr) continue;
      const regions = classifyRegionGroup(m[2]);
      if (regions.length > 0) {
        applyDateForRegions(regions, dateStr);
        matchedOnLine = true;
      }
    }

    if (matchedOnLine) {
      pendingRegions = [];
      continue;
    }

    // Pattern C: Unlabeled date line (either preceded by a standalone region line, or a MOS:VG bare worldwide date)
    const bareDate = parseFlexibleDateToken(seg);
    if (bareDate) {
      if (pendingRegions.length > 0) {
        applyDateForRegions(pendingRegions, bareDate);
        pendingRegions = [];
      } else {
        applyDateForRegions(['WW'], bareDate);
      }
    }
  }

  return { jp, us, eu };
}

export function splitWikipediaList(raw: string | null | undefined): string[] {
  if (!raw) return [];
  // Protect pipe inside [[Target|Display]] before unwrapping {{ubl|A|B}} / {{Plainlist|...}}
  const protectedLinks = raw
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<ref[^/]*\/>/gi, '')
    .replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, '[[$2]]');

  const unwrapped = protectedLinks
    .replace(
      /\{\{(?:plainlist|unbulleted list|ubl|ublist|flatlist|hlist|collapsible list)\s*\|?/gi,
      '\n'
    )
    .replace(/\}\}/g, '\n');

  return unwrapped
    .split(/\n|<br\s*\/?>|\*|•|\||,|;/i)
    .filter((s) => !/^\s*(?:title|framestyle|liststyle|titlestyle|bullets|class|style)\s*=/i.test(s))
    .map((s) => cleanWikipediaText(s))
    .map((s) => s.replace(/\s*\([^)]*\)\s*$/, '').trim())
    .filter((s) => s.length > 1 && !/^(?:vgrelease|plainlist|ubl|ublist|hlist|flatlist)$/i.test(s));
}

const JA_SCRIPT_RE = /[\u3040-\u30ff\u3400-\u9fff]/;

function formatNihongoArgs(rawArgs: string[]): string | null {
  const cleaned = rawArgs
    .filter((a) => !a.includes('='))
    .map((a) => cleanWikipediaText(a))
    .filter(Boolean);
  if (cleaned.length === 0) return null;

  const jaPart = cleaned.find((p) => JA_SCRIPT_RE.test(p)) ?? null;
  const latinParts = cleaned.filter((p) => !JA_SCRIPT_RE.test(p));
  // In {{nihongo|English|Kanji|Romaji}}, latinParts[1] is Romaji while latinParts[0] is English;
  // in "known in Japan as {{nihongo|Romaji|Kanji}}", latinParts[0] is Romaji.
  const romaji = latinParts.length >= 2 ? latinParts[1] : latinParts[0] ?? null;
  if (romaji && jaPart) return `${romaji} (${jaPart})`;
  return romaji || jaPart;
}

export function extractWikipediaJapaneseTitle(wikitext: string): string | null {
  const lead = wikitext.split(/\n==/)[0] ?? wikitext;

  // 1. Explicit "known/released in Japan as ..."
  const explicitNihongo =
    /(?:known|released|titled)\s+in\s+Japan\s+as\s+\{\{(?:nihongo\d?|lang-ja|transl)\s*\|([^}]+)\}\}/i.exec(lead) ??
    /(?:known|released|titled)\s+as\s+\{\{(?:nihongo\d?|lang-ja|transl)\s*\|([^}]+)\}\}\s+in\s+Japan/i.exec(lead);
  if (explicitNihongo) {
    const formatted = formatNihongoArgs(explicitNihongo[1].split('|'));
    if (formatted) return formatted;
  }

  const explicitQuoted =
    /(?:known|released|titled)\s+in\s+Japan\s+as\s+(?:''+([^']{2,80})''+|"([^"]{2,80})")/i.exec(lead) ??
    /(?:known|released|titled)\s+as\s+(?:''+([^']{2,80})''+|"([^"]{2,80})")\s+in\s+Japan/i.exec(lead);
  if (explicitQuoted) {
    const val = cleanWikipediaText(explicitQuoted[1] || explicitQuoted[2] || '');
    if (val) return val;
  }

  // 2. Opening lead {{nihongo|...|Kanji|Romaji}}
  const leadNihongo = /\{\{nihongo\d?\s*\|([^}]+)\}\}/i.exec(lead);
  if (leadNihongo) {
    const formatted = formatNihongoArgs(leadNihongo[1].split('|'));
    if (formatted) return formatted;
  }

  return null;
}

const PLATFORM_ALIASES: Record<string, string[]> = {
  multi: ['multi', 'multiplataforma', 'multi platform'],
  psx: ['playstation', 'ps1', 'psx'],
  ps2: ['playstation 2', 'ps2'],
  ps3: ['playstation 3', 'ps3'],
  ps4: ['playstation 4', 'ps4'],
  ps5: ['playstation 5', 'ps5'],
  psp: ['playstation portable', 'psp'],
  'ps vita': ['playstation vita', 'ps vita', 'psv', 'vita'],
  nes: ['nintendo entertainment system', 'nes', 'famicom'],
  snes: ['super nintendo entertainment system', 'super nintendo', 'super nes', 'snes', 'super famicom'],
  n64: ['nintendo 64', 'n64'],
  ngc: ['gamecube', 'nintendo gamecube', 'ngc', 'gc'],
  wii: ['wii', 'nintendo wii'],
  wiiu: ['wii u', 'wiiu', 'nintendo wii u'],
  ns: ['nintendo switch', 'switch', 'ns', 'nsw'],
  ns2: ['nintendo switch 2', 'switch 2', 'ns2'],
  gb: ['game boy'],
  gbc: ['game boy color', 'gbc'],
  gba: ['game boy advance', 'gba'],
  nds: ['nintendo ds', 'nds', 'ds'],
  '3ds': ['nintendo 3ds', '3ds'],
  smd: ['sega genesis', 'mega drive', 'sega mega drive', 'genesis', 'smd'],
  sms: ['master system', 'sega master system', 'sms'],
  ss: ['sega saturn', 'saturn'],
  dc: ['dreamcast', 'sega dreamcast'],
  gg: ['game gear', 'sega game gear'],
  xbox: ['xbox'],
  x360: ['xbox 360'],
  xone: ['xbox one'],
  xs: ['xbox series x', 'xbox series s', 'xbox series x s', 'xbox series x and series s', 'xbox series'],
  pc: ['microsoft windows', 'windows', 'pc', 'ms dos', 'dos', 'macos', 'mac os', 'os x', 'linux'],
  ng: ['neo geo', 'neogeo', 'neo geo aes', 'neo geo cd'],
  aj: ['atari jaguar', 'jaguar'],
  a2600: ['atari 2600'],
  a5200: ['atari 5200'],
  a7800: ['atari 7800'],
  'n-gage': ['n gage', 'nokia n gage'],
};

export function matchWikipediaPlatforms(
  platformNames: string[],
  platforms: CachedLookupBundle['platforms'] | undefined
): { id: number | null; label: string | null } {
  const cleaned = platformNames.map((s) => s.trim()).filter(Boolean);
  if (cleaned.length === 0) return { id: null, label: null };
  const label = cleaned.join(', ');
  if (!platforms || platforms.length === 0) return { id: null, label };

  const matchedIds = new Set<number>();
  for (const raw of cleaned) {
    const target = normalizeStr(raw);
    if (!target) continue;

    let found = platforms.find(
      (p) => normalizeStr(p.name) === target || normalizeStr(p.abbreviation) === target
    );
    if (!found) {
      for (const [abbr, aliases] of Object.entries(PLATFORM_ALIASES)) {
        if (aliases.includes(target)) {
          found = platforms.find((p) => normalizeStr(p.abbreviation) === abbr);
          if (found) break;
        }
      }
    }
    if (!found) {
      for (const [abbr, aliases] of Object.entries(PLATFORM_ALIASES)) {
        if (aliases.some((a) => a.length >= 4 && target.includes(a))) {
          found = platforms.find((p) => normalizeStr(p.abbreviation) === abbr);
          if (found) break;
        }
      }
    }
    if (found) matchedIds.add(found.id);
  }

  if (matchedIds.size > 1) {
    const multi = platforms.find(
      (p) => normalizeStr(p.abbreviation) === 'multi' || normalizeStr(p.name).includes('multi')
    );
    if (multi) return { id: multi.id, label };
  }

  return { id: Array.from(matchedIds)[0] ?? null, label };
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
  [['role playing', 'rpg', 'rol'], ['rpg']],
  [['first person shooter', 'fps', 'disparos en primera persona'], ['fps']],
  [['third person shooter', 'tps', 'disparos en tercera persona'], ['tps']],
  [['tactical shooter'], ['tactical shooter']],
  [['rail shooter'], ['rail shooter']],
  [['shoot em up', 'shmup', 'matamarcianos'], ['shoot em up']],
  [['scrolling shooter'], ['scrolling shooter']],
  [['real time strategy', 'rts', 'estrategia en tiempo real'], ['rts']],
  [['turn based strategy', 'turn based tactics', 'estrategia por turnos'], ['turnos', 'estrategia']],
  [['tower defense'], ['tower defense']],
  [['strategy', 'estrategia'], ['estrategia']],
  [['action adventure', 'accion aventura', 'accion y aventura'], ['action adventure']],
  [['graphic adventure', 'aventura grafica'], ['aventura grafica']],
  [['visual novel', 'novela visual'], ['novela visual']],
  [['interactive drama', 'interactive film'], ['interactive drama']],
  [['puzzle platformer', 'puzzle platform'], ['puzzle platformer']],
  [['action platformer', 'action platform'], ['action platformer']],
  [['platformer', 'platform', 'plataformas'], ['plat', 'plataformas']],
  [['beat em up', 'brawler', 'yo contra el barrio'], ['beat em up']],
  [['hack and slash', 'hack n slash'], ['h s', 'hack and slash']],
  [['fighting', 'lucha', 'pelea'], ['fighting', '1vs1']],
  [['stealth', 'sigilo', 'infiltracion'], ['infiltracion']],
  [['rhythm', 'ritmo'], ['rhythm game', 'musical']],
  [['music', 'musical'], ['musical']],
  [['sim racing', 'racing simulation'], ['conduccion simulacion']],
  [['kart racing', 'arcade racing', 'racing', 'carreras', 'conduccion'], ['arcade racing', 'conduccion simulacion']],
  [['sandbox'], ['sandbox']],
  [['life simulation', 'social simulation', 'simulacion de vida'], ['life simulation', 'social simulation']],
  [['city building', 'construction and management'], ['construccion y simulacion']],
  [['simulation', 'simulacion'], ['sim']],
  [['puzzle', 'rompecabezas', 'puzle'], ['puzzle']],
  [['party'], ['party']],
  [['pinball'], ['pinball']],
  [['dungeon crawler'], ['dungeon crawler']],
  [['adventure', 'aventura', 'aventuras'], ['aventuras']],
  [['action', 'accion'], ['accion']],
  [['arcade'], ['arcade']],
  [['sports', 'sport', 'deportes', 'deporte'], ['dep']],
];

export function matchWikipediaGenre(
  genreNames: string[],
  genres: CachedLookupBundle['genres'] | undefined
): { id: number | null; label: string | null } {
  const cleaned = genreNames.map((s) => s.trim()).filter(Boolean);
  if (cleaned.length === 0) return { id: null, label: null };
  const label = cleaned.join(', ');
  if (!genres || genres.length === 0) return { id: null, label };

  for (const raw of cleaned) {
    const target = normalizeStr(raw);
    if (!target) continue;

    const direct = genres.find(
      (g) =>
        normalizeStr(g.code) === target ||
        normalizeStr(g.nameEn) === target ||
        normalizeStr(g.nameEs) === target
    );
    if (direct) return { id: direct.id, label };

    for (const [wikiTerms, dbTargets] of GENRE_SYNONYMS) {
      if (wikiTerms.some((term) => target === term || target.includes(term))) {
        for (const dbTarget of dbTargets) {
          const found = genres.find(
            (g) =>
              normalizeStr(g.code) === dbTarget ||
              normalizeStr(g.nameEn) === dbTarget ||
              normalizeStr(g.nameEs) === dbTarget
          );
          if (found) return { id: found.id, label };
        }
      }
    }
  }

  for (const raw of cleaned) {
    const target = normalizeStr(raw);
    if (target.length < 3) continue;
    const partial = genres.find((g) => {
      const en = normalizeStr(g.nameEn);
      const es = normalizeStr(g.nameEs);
      return (
        (en.length >= 3 && (en.includes(target) || target.includes(en))) ||
        (es.length >= 3 && (es.includes(target) || target.includes(es)))
      );
    });
    if (partial) return { id: partial.id, label };
  }

  return { id: null, label };
}

export function matchWikipediaEntityByName<T extends { id: number; name: string }>(
  names: string[],
  entities: T[] | undefined
): number | null {
  if (!entities || entities.length === 0 || names.length === 0) return null;
  for (const raw of names) {
    const target = normalizeStr(raw);
    if (!target) continue;
    const exact = entities.find((e) => normalizeStr(e.name) === target);
    if (exact) return exact.id;
  }
  for (const raw of names) {
    const target = normalizeStr(raw);
    if (target.length < 3) continue;
    const partial = entities.find((e) => {
      const en = normalizeStr(e.name);
      return en.length >= 3 && (en.includes(target) || target.includes(en));
    });
    if (partial) return partial.id;
  }
  return null;
}

const SEQUEL_TOKEN_RE = /^(?:\d+|ii|iii|iv|v|vi|vii|viii|ix|x|dx|hd)$/;

export function scoreWikipediaTitle(queryTitle: string, candidateTitle: string): number {
  const normQuery = normalizeStr(queryTitle);
  const normCand = normalizeStr(stripWikipediaArticleSuffix(candidateTitle));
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

export async function fetchWikidataLabelsByQids(
  qids: string[]
): Promise<Record<string, { en?: string; es?: string; ja?: string }>> {
  const unique = Array.from(new Set(qids.filter(Boolean)));
  if (unique.length === 0) return {};
  try {
    const wdUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(
      unique.join('|')
    )}&props=labels&languages=en|es|ja&format=json&origin=*`;
    const wdRes = await fetch(wdUrl, { signal: AbortSignal.timeout(4500) });
    if (!wdRes.ok) return {};
    const wdData = (await wdRes.json()) as {
      entities?: Record<string, { labels?: Record<string, { value?: string }> }>;
    };
    const out: Record<string, { en?: string; es?: string; ja?: string }> = {};
    for (const [qid, ent] of Object.entries(wdData.entities ?? {})) {
      out[qid] = {
        en: ent.labels?.en?.value,
        es: ent.labels?.es?.value,
        ja: ent.labels?.ja?.value,
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function parseWikipediaPageToMetadata(params: {
  lang: 'en' | 'es';
  pageTitle: string;
  wikitext: string;
  otherLangTitle: string | null;
  wikidataLabels?: { en?: string; es?: string; ja?: string };
  lookups: CachedLookupBundle | null;
}): WikipediaGameMetadata {
  const { lang, pageTitle, wikitext, otherLangTitle, wikidataLabels, lookups } = params;
  const fields = parseWikipediaInfoboxFields(wikitext);

  const infoboxTitle = getField(fields, ['title', 'título', 'titulo']);
  const primaryTitle = infoboxTitle
    ? cleanWikipediaText(infoboxTitle)
    : stripWikipediaArticleSuffix(pageTitle);
  const crossTitle = otherLangTitle ? stripWikipediaArticleSuffix(otherLangTitle) : null;

  let titleEn = lang === 'en' ? primaryTitle : crossTitle ?? wikidataLabels?.en ?? null;
  let titleEs = lang === 'es' ? primaryTitle : crossTitle ?? wikidataLabels?.es ?? null;
  let titleJa = extractWikipediaJapaneseTitle(wikitext) ?? wikidataLabels?.ja ?? null;

  if (titleEn) titleEn = stripWikipediaArticleSuffix(titleEn);
  if (titleEs) titleEs = stripWikipediaArticleSuffix(titleEs);
  if (titleJa) titleJa = stripWikipediaArticleSuffix(titleJa);

  const dates = parseWikipediaReleaseDates(
    getField(fields, ['released', 'release', 'lanzamiento'])
  );
  const platformNames = splitWikipediaList(
    getField(fields, ['platforms', 'platform', 'plataforma', 'plataformas'])
  );
  const genreNames = splitWikipediaList(
    getField(fields, ['genre', 'genres', 'género', 'genero', 'géneros', 'generos'])
  );
  const devNames = splitWikipediaList(
    getField(fields, ['developer', 'developers', 'desarrollador', 'desarrolladora'])
  );
  const pubNames = splitWikipediaList(
    getField(fields, ['publisher', 'publishers', 'distribuidor', 'distribuidora', 'editorial'])
  );
  const seriesNames = splitWikipediaList(getField(fields, ['series', 'serie']));

  const platMatch = matchWikipediaPlatforms(platformNames, lookups?.platforms);
  const genreMatch = matchWikipediaGenre(genreNames, lookups?.genres);
  const developerId = matchWikipediaEntityByName(devNames, lookups?.developers);
  const companyId = matchWikipediaEntityByName(pubNames, lookups?.companies);

  const seriesList = lookups?.series ?? [];
  let seriesId = matchWikipediaEntityByName(seriesNames, seriesList);
  const refTitleForSeries = titleEn ?? titleEs ?? primaryTitle;
  if (!seriesId && refTitleForSeries) {
    const normTitle = normalizeStr(refTitleForSeries);
    const prefixMatch = [...seriesList]
      .sort((a, b) => b.name.length - a.name.length)
      .find((s) => {
        const ns = normalizeStr(s.name);
        return ns.length >= 3 && (normTitle === ns || normTitle.startsWith(`${ns} `));
      });
    seriesId = prefixMatch?.id ?? null;
  }

  return {
    sourceTitle: pageTitle,
    titleEn,
    titleEs,
    titleJa,
    releaseDateJp: dates.jp,
    releaseDateUs: dates.us,
    releaseDateEu: dates.eu,
    platformId: platMatch.id,
    platformLabel: platMatch.label,
    genreId: genreMatch.id,
    genreLabel: genreMatch.label,
    seriesId,
    seriesLabel: seriesNames.join(', ') || null,
    developerId,
    developerLabel: devNames.join(', ') || null,
    companyId,
    companyLabel: pubNames.join(', ') || null,
  };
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
      (/\{\{\s*(?:Infobox video game|Infobox VG|Ficha de videojuego)\b/i.test(wikiA) ? 100 : 0) +
      scoreWikipediaTitle(cleanQuery, a.title) -
      (a.index ?? 99) * 2;
    const scoreB =
      (/\{\{\s*(?:Infobox video game|Infobox VG|Ficha de videojuego)\b/i.test(wikiB) ? 100 : 0) +
      scoreWikipediaTitle(cleanQuery, b.title) -
      (b.index ?? 99) * 2;
    return scoreB - scoreA;
  });

  const bestPage = rankedPages[0];
  const wikitext = bestPage.revisions?.[0]?.slots?.main?.['*'] ?? '';
  const qid = bestPage.pageprops?.wikibase_item;
  const wdMap = qid ? await fetchWikidataLabelsByQids([qid]) : {};

  const parsed = parseWikipediaPageToMetadata({
    lang: 'en',
    pageTitle: bestPage.title,
    wikitext,
    otherLangTitle: bestPage.langlinks?.[0]?.['*'] ?? null,
    wikidataLabels: qid ? wdMap[qid] : undefined,
    lookups,
  });

  if (!parsed.titleEs) {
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
        if (bestEs?.title) parsed.titleEs = stripWikipediaArticleSuffix(bestEs.title);
      }
    } catch {
      // ignore ES fallback errors
    }
  }

  return parsed;
}
