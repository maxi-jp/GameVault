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
  notes?: string | null;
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
  proposedNotes: string | null;
  needsDate: boolean;
  needsPrice: boolean;
  needsCover: boolean;
  needsHours: boolean;
  needsNotes: boolean;
}

export function normalizeSteamTitle(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[™®©]/g, '')
    .replace(/[:\-–—_.,!?'‘’´`ʼ′"“”()[\]]/g, ' ')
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

function extractAllPrices(line: string): number[] {
  const prices: number[] = [];
  const regex =
    /(?:€|\$|£|eur|usd|gbp)\s*(\d{1,4}(?:[.,]\d{2})?)|(\d{1,4}(?:[.,]\d{2})?)\s*(?:€|\$|£|eur|usd|gbp)/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(line)) !== null) {
    const raw = m[1] ?? m[2];
    if (!raw) continue;
    const parsed = Number(raw.replace(',', '.'));
    if (Number.isFinite(parsed) && parsed >= 0) {
      prices.push(parsed);
    }
  }
  return prices;
}

function isDiscountOnlyLine(line: string): boolean {
  return /^-\s*\d{1,3}\s*%$/.test(line.trim());
}

function isTransactionMetaLine(line: string): boolean {
  return /^(compra|purchase|in-game purchase|compra en el juego|regalo|gift|paypal|visa|mastercard|american express|cartera de steam|steam wallet|paysafecard|reembolso|refund|clave|key|retail|complimentary|gratis|free|crédito|credit|subtotal|total|tax|iva|descuento|discount)$/i.test(
    line.trim()
  );
}

function isLikelyDlcForBase(candidate: string, base: string): boolean {
  const cLower = candidate.trim().toLowerCase();
  const bLower = base.trim().toLowerCase();
  if (!cLower || !bLower || cLower === bLower) return false;
  if (!cLower.startsWith(bLower)) return false;

  const rest = cLower.slice(bLower.length).trim();
  // Pure sequel numbers (II, III, IV, 2, 3, 4...) are separate games, NOT DLC
  if (/^(ii|iii|iv|v|vi|vii|viii|ix|x|[2-9]|\d{2})(\b|\s|:|-|$)/i.test(rest)) {
    return false;
  }

  // Starts with dash/colon separator (e.g. "Tony Hawk's Pro Skater HD - Revert Pack")
  if (/^[-–—:]\s+/.test(rest)) return true;

  // Contains common DLC / add-on keywords
  return /\b(dlc|pack|pass|soundtrack|ost|expansion|add-on|addon|upgrade|skin|costume|map|content|bonus|character|bundle|kit|set|epilogue|chapter)\b/i.test(
    rest
  );
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function expandTransactionBlock(
  date: string | null,
  rawItems: string[],
  paidPrice: number | null,
  isRefund: boolean
): SteamPurchaseEntry[] {
  if (isRefund || rawItems.length === 0) return [];

  // Single item: check for N-Pack (e.g. "Age of Empires II 4-Pack")
  if (rawItems.length === 1) {
    const rawTitle = rawItems[0].trim();
    const packMatch = /\b(\d{1,2})\s*[- ]?\s*pack\b/i.exec(rawTitle);
    const packCount = packMatch ? Number(packMatch[1]) : 1;
    const isMultiPack = packCount >= 2 && packCount <= 12;
    const cleanTitle = isMultiPack
      ? rawTitle.replace(/\b\d{1,2}\s*[- ]?\s*pack\b/i, '').replace(/\s+/g, ' ').trim()
      : rawTitle;
    const unitPrice =
      paidPrice !== null && isMultiPack ? round2(paidPrice / packCount) : paidPrice;
    const notes = isMultiPack ? `${packCount}-Pack (${paidPrice?.toFixed(2)}€)` : null;

    return [
      {
        title: cleanTitle,
        normalizedTitle: normalizeSteamTitle(cleanTitle),
        purchaseDate: date,
        price: unitPrice,
        notes,
      },
    ];
  }

  // Multi-item transaction: separate base games from DLC/add-ons belonging to a base game in the same block
  const baseGames: Array<{ title: string; dlcs: string[] }> = [];
  for (const item of rawItems) {
    const trimmedItem = item.trim();
    if (!trimmedItem) continue;
    const matchingBase = baseGames.find((bg) => isLikelyDlcForBase(trimmedItem, bg.title));
    if (matchingBase) {
      matchingBase.dlcs.push(trimmedItem);
    } else {
      baseGames.push({ title: trimmedItem, dlcs: [] });
    }
  }

  if (baseGames.length === 0) return [];

  const splitPrice =
    paidPrice !== null ? round2(paidPrice / baseGames.length) : null;

  return baseGames.map((bg) => ({
    title: bg.title,
    normalizedTitle: normalizeSteamTitle(bg.title),
    purchaseDate: date,
    price: splitPrice,
    notes: bg.dlcs.length > 0 ? `includes ${bg.dlcs.join(', ')}` : null,
  }));
}

/**
 * Parses Steam Purchase History from:
 * 1. JSON array ([{ title/name, date/purchaseDate, price/total }])
 * 2. Copy-pasted plain text or CSV/TSV from store.steampowered.com/account/history/ (ES or EN)
 *    Handles N-Packs (price / N), DLC bundles (keeps full price + "includes ..." note),
 *    and multi-game bundles (divides paid price across base games).
 */
export function parseSteamPurchaseHistory(rawInput: string): SteamPurchaseEntry[] {
  const trimmed = rawInput.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[')) {
    try {
      const arr = JSON.parse(trimmed) as Array<Record<string, unknown>>;
      if (Array.isArray(arr)) {
        return arr
          .map((item): SteamPurchaseEntry | null => {
            const title = String(item.title ?? item.name ?? item.game ?? '').trim();
            if (!title) return null;
            const dateRaw = item.purchaseDate ?? item.date ?? '';
            const purchaseDate = dateRaw
              ? parseSteamDate(String(dateRaw)) ?? String(dateRaw).slice(0, 10)
              : null;
            const priceVal =
              item.price !== undefined && item.price !== null && item.price !== ''
                ? Number(String(item.price).replace(',', '.').replace(/[^\d.]/g, ''))
                : item.total !== undefined && item.total !== null && item.total !== ''
                  ? Number(String(item.total).replace(',', '.').replace(/[^\d.]/g, ''))
                  : null;
            return {
              title,
              normalizedTitle: normalizeSteamTitle(title),
              purchaseDate:
                purchaseDate && /^\d{4}-\d{2}-\d{2}$/.test(purchaseDate) ? purchaseDate : null,
              price: priceVal !== null && Number.isFinite(priceVal) ? priceVal : null,
              notes: item.notes ? String(item.notes).trim() : null,
            };
          })
          .filter((x): x is SteamPurchaseEntry => Boolean(x && x.normalizedTitle));
      }
    } catch {
      // Fall through to block parser
    }
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const results: SteamPurchaseEntry[] = [];

  let blockDate: string | null = null;
  let blockItems: string[] = [];
  let blockPaidPrice: number | null = null;
  let blockIsRefund = false;
  let seenMetaInBlock = false;

  const flushBlock = () => {
    if (blockDate || blockItems.length > 0) {
      results.push(
        ...expandTransactionBlock(blockDate, blockItems, blockPaidPrice, blockIsRefund)
      );
    }
    blockDate = null;
    blockItems = [];
    blockPaidPrice = null;
    blockIsRefund = false;
    seenMetaInBlock = false;
  };

  for (const line of lines) {
    if (/^(date|fecha)\s+.*(items|artículos|total)/i.test(line)) continue;

    const lineDate = parseSteamDate(line);
    const linePrices = extractAllPrices(line);
    const cleanedTitle = stripPurchaseNoise(line);

    // Single-line TSV/CSV row: date \t title \t type \t price
    if (lineDate && linePrices.length > 0 && cleanedTitle.length >= 2) {
      flushBlock();
      const isRefundLine = /\b(refund|reembolso)\b/i.test(line);
      results.push(
        ...expandTransactionBlock(
          lineDate,
          [cleanedTitle],
          linePrices[linePrices.length - 1],
          isRefundLine
        )
      );
      continue;
    }

    // New transaction block starts on a date line
    if (lineDate) {
      flushBlock();
      blockDate = lineDate;
      if (cleanedTitle.length >= 2) blockItems.push(cleanedTitle);
      if (linePrices.length > 0) blockPaidPrice = linePrices[linePrices.length - 1];
      continue;
    }

    if (/\b(refund|reembolso)\b/i.test(line)) {
      blockIsRefund = true;
      seenMetaInBlock = true;
      continue;
    }

    if (isDiscountOnlyLine(line)) {
      seenMetaInBlock = true;
      continue;
    }

    if (isTransactionMetaLine(line)) {
      seenMetaInBlock = true;
      if (/^(gratis|free|complimentary)$/i.test(line)) {
        blockPaidPrice = 0;
      }
      continue;
    }

    if (linePrices.length > 0) {
      // Last price on the line/block is always the actual amount paid (skips crossed-out original)
      blockPaidPrice = linePrices[linePrices.length - 1];
      seenMetaInBlock = true;
      continue;
    }

    // Before Compra/Purchase/price lines, any non-numeric line is a purchased game/DLC title
    if (!seenMetaInBlock && line.length >= 2 && !/^[\d\s.,\-+/€$£%]+$/.test(line)) {
      blockItems.push(line);
    }
  }

  flushBlock();
  return results.filter((r) => r.normalizedTitle.length >= 2);
}

function stripReleaseYear(norm: string): string {
  return norm.replace(/\b(19|20)\d{2}\b/g, ' ').replace(/\s+/g, ' ').trim();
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

  // Build purchase history maps (exact normalized title & year-stripped fallback)
  const purchaseByNorm = new Map<string, SteamPurchaseEntry>();
  const purchaseByNormNoYear = new Map<string, SteamPurchaseEntry>();
  const mergePurchase = (prev: SteamPurchaseEntry | undefined, next: SteamPurchaseEntry): SteamPurchaseEntry =>
    prev
      ? {
          ...prev,
          purchaseDate: prev.purchaseDate ?? next.purchaseDate,
          price: prev.price ?? next.price,
          notes: prev.notes ?? next.notes ?? null,
        }
      : next;

  for (const ph of purchaseHistory) {
    purchaseByNorm.set(ph.normalizedTitle, mergePurchase(purchaseByNorm.get(ph.normalizedTitle), ph));
    const noYear = stripReleaseYear(ph.normalizedTitle);
    if (noYear && noYear.length >= 2) {
      purchaseByNormNoYear.set(noYear, mergePurchase(purchaseByNormNoYear.get(noYear), ph));
    }
  }

  return steamGames.map((steamGame) => {
    const norm = normalizeSteamTitle(steamGame.name);
    const normNoYear = stripReleaseYear(norm);
    const manualOverride = manualMatchOverrides[steamGame.appId];
    const matchedCatalogGame =
      manualOverride === 'new'
        ? null
        : typeof manualOverride === 'number'
          ? (catalogById.get(manualOverride) ?? null)
          : (catalogByExactNorm.get(norm) ?? null);
    let matchedPurchase =
      purchaseByNorm.get(norm) ??
      (normNoYear ? purchaseByNormNoYear.get(normNoYear) : undefined) ??
      null;
    // Fallback: if Steam title didn't match purchase history (e.g. odd punctuation/alias),
    // also check the matched (or manually linked) catalog game's titles
    if (!matchedPurchase && matchedCatalogGame) {
      const catTitles = [
        matchedCatalogGame.title,
        matchedCatalogGame.canonicalTitle,
        matchedCatalogGame.localizedTitles?.en,
        matchedCatalogGame.localizedTitles?.es,
      ].filter((k): k is string => Boolean(k));
      for (const ct of catTitles) {
        const cn = normalizeSteamTitle(ct);
        const cnNoYear = stripReleaseYear(cn);
        const found =
          purchaseByNorm.get(cn) ??
          (cnNoYear ? purchaseByNormNoYear.get(cnNoYear) : undefined) ??
          null;
        if (found) {
          matchedPurchase = found;
          break;
        }
      }
    }

    const existingEntries = matchedCatalogGame ? entriesByGameId.get(matchedCatalogGame.id) ?? [] : [];
    const existingSteamEntry =
      existingEntries.find((e) => {
        if (steamStoreId) {
          if (e.storeId === steamStoreId) return true;
          // Only match a PC digital copy with NO store set; never treat Epic/GOG/etc. as Steam
          return (
            !e.storeId &&
            Boolean(pcPlatformId) &&
            e.platformId === pcPlatformId &&
            (e.ownershipType === 'digital' || e.ownershipType === 'subscription')
          );
        }
        return (
          Boolean(pcPlatformId) &&
          e.platformId === pcPlatformId &&
          (e.ownershipType === 'digital' || e.ownershipType === 'subscription')
        );
      }) ?? null;

    const existingPlaylog = matchedCatalogGame
      ? playlogByGameId.get(matchedCatalogGame.id) ?? null
      : null;

    const proposedDate = matchedPurchase?.purchaseDate ?? null;
    const proposedPrice = matchedPurchase?.price ?? null;
    const proposedNotes = matchedPurchase?.notes ?? null;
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
        proposedNotes,
        needsDate: Boolean(proposedDate),
        needsPrice: proposedPrice !== null,
        needsCover: true,
        needsHours: proposedHours !== null,
        needsNotes: Boolean(proposedNotes),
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
        proposedNotes,
        needsDate: Boolean(proposedDate),
        needsPrice: proposedPrice !== null,
        needsCover,
        needsHours,
        needsNotes: Boolean(proposedNotes),
      };
    }

    const needsDate = !existingSteamEntry.purchaseDate && Boolean(proposedDate);
    const needsPrice =
      (existingSteamEntry.price === null || existingSteamEntry.price === undefined) &&
      proposedPrice !== null;
    const needsNotes =
      Boolean(proposedNotes) &&
      !(existingSteamEntry.notes ?? '').toLowerCase().includes(proposedNotes!.toLowerCase());

    const bucket: SteamMatchBucket =
      needsDate || needsPrice || needsCover || needsHours || needsNotes ? 'update' : 'complete';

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
      proposedNotes,
      needsDate,
      needsPrice,
      needsCover,
      needsHours,
      needsNotes,
    };
  });
}
