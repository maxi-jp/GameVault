import type {
  CachedCatalogGame,
  CachedGameEntry,
  CachedGamePlaylog,
} from '../db/offline-db.js';

export interface SteamLibraryGame {
  appId: number;
  name: string;
  playtimeHours: number;
  lastPlayedDate: string | null;
  coverUrl: string;
}

export interface SteamPurchaseEntry {
  title: string;
  normalizedTitle: string;
  purchaseDate: string | null;
  price: number | null;
}

export type SteamMatchBucket = 'complete' | 'update' | 'add_copy' | 'new';

export interface SteamMatchedRow {
  steamGame: SteamLibraryGame;
  bucket: SteamMatchBucket;
  matchedCatalogGame: CachedCatalogGame | null;
  existingSteamEntry: CachedGameEntry | null;
  existingPlaylog: CachedGamePlaylog | null;
  matchedPurchase: SteamPurchaseEntry | null;
  /** Proposed fields to apply (only missing fields on updates) */
  proposedDate: string | null;
  proposedPrice: number | null;
  proposedCoverUrl: string | null;
  proposedHours: number | null;
  needsDate: boolean;
  needsPrice: boolean;
  needsCover: boolean;
  needsHours: boolean;
}

export function normalizeSteamTitle(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[™®©]/g, '')
    .replace(/[:\-–—_.,!?'’"()[\]]/g, ' ')
    .replace(
      /\b(game of the year|goty|definitive|enhanced|complete|remastered|special|deluxe|ultimate|director s cut|edition|hd)\b/g,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
}

const MONTH_MAP: Record<string, string> = {
  jan: '01', ene: '01', january: '01', enero: '01',
  feb: '02', february: '02', febrero: '02',
  mar: '03', march: '03', marzo: '03',
  apr: '04', abr: '04', april: '04', abril: '04',
  may: '05', mayo: '05',
  jun: '06', june: '06', junio: '06',
  jul: '07', july: '07', julio: '07',
  aug: '08', ago: '08', august: '08', agosto: '08',
  sep: '09', sept: '09', september: '09', septiembre: '09',
  oct: '10', october: '10', octubre: '10',
  nov: '11', november: '11', noviembre: '11',
  dec: '12', dic: '12', december: '12', diciembre: '12',
};

function parseSteamDate(line: string): string | null {
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(line);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  // "14 ene 2024" / "14 Jan, 2024" / "14 de enero de 2024"
  const dmy = /\b(\d{1,2})\s+(?:de\s+)?([a-záéíóú]{3,10})\.?,?\s+(?:de\s+)?(\d{4})\b/i.exec(line);
  if (dmy) {
    const m = MONTH_MAP[dmy[2].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')];
    if (m) return `${dmy[3]}-${m}-${dmy[1].padStart(2, '0')}`;
  }

  // "Jan 14, 2024"
  const mdy = /\b([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\b/i.exec(line);
  if (mdy) {
    const m = MONTH_MAP[mdy[1].toLowerCase()];
    if (m) return `${mdy[3]}-${m}-${mdy[2].padStart(2, '0')}`;
  }

  // "14/01/2024"
  const slash = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(line);
  if (slash) {
    return `${slash[3]}-${slash[2].padStart(2, '0')}-${slash[1].padStart(2, '0')}`;
  }
  return null;
}

function parseSteamPrice(line: string): number | null {
  if (/\b(free|gratis|complimentary|regalo|gift)\b/i.test(line)) return 0;
  // Matches "19,99€", "€19.99", "$19.99", "19.99 EUR", "£9.99"
  const match =
    /(?:€|\$|£|eur|usd|gbp)\s*(\d{1,4}(?:[.,]\d{2})?)|(\d{1,4}(?:[.,]\d{2})?)\s*(?:€|\$|£|eur|usd|gbp)/i.exec(
      line
    );
  const raw = match?.[1] ?? match?.[2];
  if (!raw) return null;
  const parsed = Number(raw.replace(',', '.'));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function stripPurchaseNoise(line: string): string {
  return line
    .replace(/\b(purchase|compra|steam store|retail|clave|key|wallet|cartera|paypal|visa|mastercard|gift|refund|reembolso|credit|crédito|subtotal|total|tax|iva|discount|descuento|complimentary)\b/gi, ' ')
    .replace(/(?:€|\$|£)\s*\d+(?:[.,]\d{2})?|\d+(?:[.,]\d{2})?\s*(?:€|\$|£|eur|usd|gbp)/gi, ' ')
    .replace(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{4}\b/g, ' ')
    .replace(/\b\d{1,2}\s+(?:de\s+)?[a-záéíóú]{3,10}\.?,?\s+(?:de\s+)?\d{4}\b/gi, ' ')
    .replace(/\b[a-z]{3,9}\.?\s+\d{1,2},?\s+\d{4}\b/gi, ' ')
    .replace(/[\t|;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses Steam Purchase History from:
 * 1. JSON array ([{ title/name, date/purchaseDate, price/total }])
 * 2. Copy-pasted text or CSV/TSV from store.steampowered.com/account/history/ (ES or EN)
 */
export function parseSteamPurchaseHistory(rawInput: string): SteamPurchaseEntry[] {
  const trimmed = rawInput.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[')) {
    try {
      const arr = JSON.parse(trimmed) as Array<Record<string, unknown>>;
      if (Array.isArray(arr)) {
        return arr
          .map((item) => {
            const title = String(item.title ?? item.name ?? item.game ?? '').trim();
            if (!title) return null;
            const dateRaw = item.purchaseDate ?? item.date ?? '';
            const purchaseDate = dateRaw ? parseSteamDate(String(dateRaw)) ?? String(dateRaw).slice(0, 10) : null;
            const priceVal =
              item.price !== undefined && item.price !== null && item.price !== ''
                ? Number(String(item.price).replace(',', '.').replace(/[^\d.]/g, ''))
                : item.total !== undefined && item.total !== null && item.total !== ''
                  ? Number(String(item.total).replace(',', '.').replace(/[^\d.]/g, ''))
                  : null;
            return {
              title,
              normalizedTitle: normalizeSteamTitle(title),
              purchaseDate: purchaseDate && /^\d{4}-\d{2}-\d{2}$/.test(purchaseDate) ? purchaseDate : null,
              price: priceVal !== null && Number.isFinite(priceVal) ? priceVal : null,
            };
          })
          .filter((x): x is SteamPurchaseEntry => Boolean(x && x.normalizedTitle));
      }
    } catch {
      // Fall through to line-by-line parser
    }
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const results: SteamPurchaseEntry[] = [];
  let currentDate: string | null = null;
  let currentPrice: number | null = null;

  for (const line of lines) {
    // Skip table header lines
    if (/^(date|fecha)\s+.*(items|artículos|total)/i.test(line)) continue;
    // Skip refund lines to avoid recording negative/refunded prices
    if (/\b(refund|reembolso)\b/i.test(line)) continue;

    const lineDate = parseSteamDate(line);
    const linePrice = parseSteamPrice(line);
    const cleanedTitle = stripPurchaseNoise(line);

    // Tab/CSV single-line format: date \t title \t type \t price
    if (lineDate && linePrice !== null && cleanedTitle.length >= 2) {
      results.push({
        title: cleanedTitle,
        normalizedTitle: normalizeSteamTitle(cleanedTitle),
        purchaseDate: lineDate,
        price: linePrice,
      });
      currentDate = null;
      currentPrice = null;
      continue;
    }

    if (lineDate) currentDate = lineDate;
    if (linePrice !== null) currentPrice = linePrice;

    if (cleanedTitle.length >= 2 && !/^[\d\s.,\-+/€$£]+$/.test(cleanedTitle)) {
      results.push({
        title: cleanedTitle,
        normalizedTitle: normalizeSteamTitle(cleanedTitle),
        purchaseDate: lineDate ?? currentDate,
        price: linePrice ?? currentPrice,
      });
    }
  }

  return results.filter((r) => r.normalizedTitle.length >= 2);
}

export function matchSteamLibrary(opts: {
  steamGames: SteamLibraryGame[];
  catalogGames: CachedCatalogGame[];
  gameEntries: CachedGameEntry[];
  playlogs: CachedGamePlaylog[];
  purchaseHistory: SteamPurchaseEntry[];
  steamStoreId: number | null;
  pcPlatformId: number | null;
  manualMatchOverrides?: Record<number, number | 'new'>;
}): SteamMatchedRow[] {
  const {
    steamGames,
    catalogGames,
    gameEntries,
    playlogs,
    purchaseHistory,
    steamStoreId,
    pcPlatformId,
    manualMatchOverrides = {},
  } = opts;

  const catalogById = new Map(catalogGames.map((g) => [g.id, g]));

  // Build normalized lookup maps for catalog games
  const catalogByExactNorm = new Map<string, CachedCatalogGame>();
  for (const g of catalogGames) {
    const keys = [
      g.title,
      g.canonicalTitle,
      g.localizedTitles?.en,
      g.localizedTitles?.es,
    ].filter((k): k is string => Boolean(k));
    for (const k of keys) {
      const norm = normalizeSteamTitle(k);
      if (norm && !catalogByExactNorm.has(norm)) {
        catalogByExactNorm.set(norm, g);
      }
    }
  }

  // Group entries by gameId
  const entriesByGameId = new Map<number, CachedGameEntry[]>();
  for (const e of gameEntries) {
    const list = entriesByGameId.get(e.gameId) ?? [];
    list.push(e);
    entriesByGameId.set(e.gameId, list);
  }

  // Best playlog per gameId
  const playlogByGameId = new Map<number, CachedGamePlaylog>();
  for (const p of playlogs) {
    const prev = playlogByGameId.get(p.gameId);
    if (!prev || (p.hoursPlayed ?? 0) > (prev.hoursPlayed ?? 0)) {
      playlogByGameId.set(p.gameId, p);
    }
  }

  // Build purchase history map (exact normalized title -> earliest purchase with data)
  const purchaseByNorm = new Map<string, SteamPurchaseEntry>();
  for (const ph of purchaseHistory) {
    const prev = purchaseByNorm.get(ph.normalizedTitle);
    if (!prev) {
      purchaseByNorm.set(ph.normalizedTitle, ph);
    } else {
      purchaseByNorm.set(ph.normalizedTitle, {
        ...prev,
        purchaseDate: prev.purchaseDate ?? ph.purchaseDate,
        price: prev.price ?? ph.price,
      });
    }
  }

  return steamGames.map((steamGame) => {
    const norm = normalizeSteamTitle(steamGame.name);
    const manualOverride = manualMatchOverrides[steamGame.appId];
    const matchedCatalogGame =
      manualOverride === 'new'
        ? null
        : typeof manualOverride === 'number'
          ? (catalogById.get(manualOverride) ?? null)
          : (catalogByExactNorm.get(norm) ?? null);
    const matchedPurchase = purchaseByNorm.get(norm) ?? null;

    const existingEntries = matchedCatalogGame ? entriesByGameId.get(matchedCatalogGame.id) ?? [] : [];
    const existingSteamEntry =
      existingEntries.find(
        (e) =>
          (steamStoreId && e.storeId === steamStoreId) ||
          (pcPlatformId &&
            e.platformId === pcPlatformId &&
            (e.ownershipType === 'digital' || e.ownershipType === 'subscription'))
      ) ?? null;

    const existingPlaylog = matchedCatalogGame
      ? playlogByGameId.get(matchedCatalogGame.id) ?? null
      : null;

    const proposedDate = matchedPurchase?.purchaseDate ?? null;
    const proposedPrice = matchedPurchase?.price ?? null;
    const proposedCoverUrl = steamGame.coverUrl;
    const proposedHours = steamGame.playtimeHours > 0 ? steamGame.playtimeHours : null;

    if (!matchedCatalogGame) {
      return {
        steamGame,
        bucket: 'new',
        matchedCatalogGame: null,
        existingSteamEntry: null,
        existingPlaylog: null,
        matchedPurchase,
        proposedDate,
        proposedPrice,
        proposedCoverUrl,
        proposedHours,
        needsDate: Boolean(proposedDate),
        needsPrice: proposedPrice !== null,
        needsCover: true,
        needsHours: proposedHours !== null,
      };
    }

    const needsCover = !matchedCatalogGame.coverUrl?.trim();
    const needsHours =
      proposedHours !== null &&
      (existingPlaylog === null ||
        existingPlaylog.hoursPlayed === null ||
        proposedHours > existingPlaylog.hoursPlayed);

    if (!existingSteamEntry) {
      return {
        steamGame,
        bucket: 'add_copy',
        matchedCatalogGame,
        existingSteamEntry: null,
        existingPlaylog,
        matchedPurchase,
        proposedDate,
        proposedPrice,
        proposedCoverUrl,
        proposedHours,
        needsDate: Boolean(proposedDate),
        needsPrice: proposedPrice !== null,
        needsCover,
        needsHours,
      };
    }

    const needsDate = !existingSteamEntry.purchaseDate && Boolean(proposedDate);
    const needsPrice =
      (existingSteamEntry.price === null || existingSteamEntry.price === undefined) &&
      proposedPrice !== null;

    const bucket: SteamMatchBucket =
      needsDate || needsPrice || needsCover || needsHours ? 'update' : 'complete';

    return {
      steamGame,
      bucket,
      matchedCatalogGame,
      existingSteamEntry,
      existingPlaylog,
      matchedPurchase,
      proposedDate,
      proposedPrice,
      proposedCoverUrl,
      proposedHours,
      needsDate,
      needsPrice,
      needsCover,
      needsHours,
    };
  });
}
