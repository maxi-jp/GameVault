import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { z } from 'zod';
import { getDb, bumpDataVersion } from '../db/client.js';
import * as schema from '../db/schema.js';
import { authenticateOrDefault } from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const COVERS_DIR = path.resolve(__dirname, '../../data/covers');

/**
 * Maximum cover download size (5 MB) and standardized thumbnail dimensions (1200x1200 px WebP)
 */
const MAX_DOWNLOAD_BYTES = 5 * 1024 * 1024; // 5 MB max input download stream
const COVER_MAX_WIDTH = 1200;
const COVER_MAX_HEIGHT = 1200;
const COVER_WEBP_QUALITY = 86;

// Ensure local cover cache directory exists
fs.mkdirSync(COVERS_DIR, { recursive: true });

/**
 * Maps legacy Plataforma.Abreviatura codes to Libretro thumbnail repository system folders
 */
const LIBRETRO_SYSTEM_BY_ABBR: Record<string, string> = {
  NES: 'Nintendo - Nintendo Entertainment System',
  SNES: 'Nintendo - Super Nintendo Entertainment System',
  N64: 'Nintendo - Nintendo 64',
  NGC: 'Nintendo - GameCube',
  WII: 'Nintendo - Wii',
  WIIU: 'Nintendo - Wii U',
  NS: 'Nintendo - Nintendo Switch',
  GB: 'Nintendo - Game Boy',
  GBC: 'Nintendo - Game Boy Color',
  GBA: 'Nintendo - Game Boy Advance',
  NDS: 'Nintendo - Nintendo DS',
  '3DS': 'Nintendo - Nintendo 3DS',
  PSX: 'Sony - PlayStation',
  PS2: 'Sony - PlayStation 2',
  PS3: 'Sony - PlayStation 3',
  PS4: 'Sony - PlayStation 4',
  PSP: 'Sony - PlayStation Portable',
  'PS VITA': 'Sony - PlayStation Vita',
  SMS: 'Sega - Master System - Mark III',
  SMD: 'Sega - Mega Drive - Genesis',
  SS: 'Sega - Saturn',
  DC: 'Sega - Dreamcast',
  GG: 'Sega - Game Gear',
  XBOX: 'Microsoft - Xbox',
  X360: 'Microsoft - Xbox 360',
  A2600: 'Atari - 2600',
  A5200: 'Atari - 5200',
  A7800: 'Atari - 7800',
  AJ: 'Atari - Jaguar',
  NG: 'SNK - Neo Geo',
  'N-GAGE': 'Nokia - N-Gage',
};

export interface CoverCandidate {
  source: 'libretro' | 'imdb' | 'steam' | 'wikipedia-es' | 'wikipedia-en' | 'rawg' | 'igdb';
  label: string;
  url: string;
}

function normalizeForComparison(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(the|el|la|los|las|a|an)\b/g, '')
    .replace(/\((video game|videojuego|serie|series|franchise|game|juego|remake|hd|remastered)[^)]*\)/gi, '')
    .replace(/[^a-z0-9]/g, '');
}

function getSignificantTokens(str: string): string[] {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2 && !['the', 'el', 'la', 'los', 'las', 'of', 'de', 'del', 'and', 'for'].includes(w));
}

function titlesMatchStrictly(requestedTitle: string, candidateTitle: string): boolean {
  const req = normalizeForComparison(requestedTitle);
  const cand = normalizeForComparison(candidateTitle);
  if (!req || !cand) return false;
  if (req === cand) return true;
  // Allow candidate if one starts with the other and length difference is reasonable
  if (cand.startsWith(req) && cand.length <= req.length + 16) return true;
  if (req.startsWith(cand) && req.length <= cand.length + 12) return true;

  // Also check significant word overlap (e.g. "Pokemon Edicion Roja" vs "Pokemon Red" or "Zelda: Breath of the Wild")
  const reqTokens = getSignificantTokens(requestedTitle);
  const candTokens = getSignificantTokens(candidateTitle);
  if (reqTokens.length >= 2 && candTokens.length >= 2) {
    const candSet = new Set(candTokens);
    const matched = reqTokens.filter((t) => candSet.has(t)).length;
    if (matched === reqTokens.length && candTokens.length <= reqTokens.length + 2) {
      return true;
    }
  }
  return false;
}

function buildLibretroTitleVariants(title: string): string[] {
  // No-Intro convention replaces ": " or " - " with " - " and often moves leading "The "
  const withDash = title
    .replace(/:\s+/g, ' - ')
    .replace(/\s+-\s+/g, ' - ')
    .replace(/['’]/g, "'");
  const withoutSub = withDash.includes(' - ') ? withDash.split(' - ')[0].trim() : withDash;
  const asciiClean = withDash.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  const variants = new Set<string>([
    title,
    withDash,
    asciiClean,
  ]);
  for (const v of [withDash, asciiClean]) {
    if (/^the\s+/i.test(v)) {
      const withoutThe = v.replace(/^the\s+/i, '');
      if (withoutThe.includes(' - ')) {
        const [first, ...rest] = withoutThe.split(' - ');
        variants.add(`${first}, The - ${rest.join(' - ')}`);
      } else {
        variants.add(`${withoutThe}, The`);
      }
    }
  }
  if (withoutSub.length >= 4) {
    variants.add(withoutSub);
  }

  return Array.from(variants).map((v) =>
    v
      .replace(/[&*/:`<>?\\|"]/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 4500
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': 'GameVaultCollectionManager/1.0 (https://localhost)',
        ...(options.headers ?? {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 1. Search Libretro Boxart CDN for physical console box art (probes top regional variants in parallel)
 */
async function searchLibretroCovers(
  title: string,
  platformAbbr?: string | null
): Promise<CoverCandidate[]> {
  if (!platformAbbr) return [];
  const sysFolder = LIBRETRO_SYSTEM_BY_ABBR[platformAbbr.trim().toUpperCase()];
  if (!sysFolder) return [];

  const baseVariants = buildLibretroTitleVariants(title).slice(0, 3);
  const regionSuffixes = [
    '(Europe)',
    '(USA)',
    '(Spain)',
    '(Europe) (En,Fr,De,Es,It)',
    '(Europe) (En,Fr,De,Es)',
    '(USA, Europe)',
    '(World)',
    '(Japan)',
    '',
  ];

  const candidateRequests: Array<{ nameVariant: string; url: string }> = [];
  for (const base of baseVariants) {
    for (const suffix of regionSuffixes) {
      const nameVariant = suffix ? `${base} ${suffix}` : base;
      const url = `https://thumbnails.libretro.com/${encodeURIComponent(
        sysFolder
      )}/Named_Boxarts/${encodeURIComponent(nameVariant)}.png`;
      candidateRequests.push({ nameVariant, url });
    }
  }

  // Probe all candidate URLs concurrently with a fast 1.5s timeout
  const probeResults = await Promise.all(
    candidateRequests.map(async (req) => {
      try {
        const res = await fetchWithTimeout(req.url, { method: 'HEAD' }, 1500);
        return res.ok ? req : null;
      } catch {
        return null;
      }
    })
  );

  const firstHit = probeResults.find((r) => r !== null);
  if (!firstHit) return [];

  return [
    {
      source: 'libretro',
      label: `Libretro (${platformAbbr} - ${firstHit.nameVariant})`,
      url: firstHit.url,
    },
  ];
}

/**
 * 2. Search Steam Public Store API — ONLY accepts candidates whose title matches!
 */
async function searchSteamCovers(title: string): Promise<CoverCandidate[]> {
  const results: CoverCandidate[] = [];
  try {
    const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(
      title
    )}&l=english&cc=US`;
    const res = await fetchWithTimeout(url, {}, 3500);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      items?: Array<{ id: number; name: string; tiny_image?: string }>;
    };
    for (const item of (data.items ?? []).slice(0, 5)) {
      if (!titlesMatchStrictly(title, item.name)) continue;
      // Add vertical box art primary, plus header capsule fallback if library_600x900 doesn't exist for older games
      results.push({
        source: 'steam',
        label: `Steam (${item.name})`,
        url: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${item.id}/library_600x900.jpg`,
      });
      results.push({
        source: 'steam',
        label: `Steam Header (${item.name})`,
        url: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${item.id}/header.jpg`,
      });
    }
  } catch {
    // Ignore errors
  }
  return results;
}

/**
 * 3. Search Wikipedia (ES & EN) with pilicense=any (required for fair-use video game box art!)
 *    and article title matching so unrelated photos are never returned.
 */
async function searchWikipediaCovers(
  title: string,
  lang: 'es' | 'en'
): Promise<CoverCandidate[]> {
  const results: CoverCandidate[] = [];
  try {
    const suffix = lang === 'es' ? 'videojuego' : 'video game';
    const query = `${title} ${suffix}`;
    // CRITICAL: pilicense=any allows fair-use non-free video game box art infobox images!
    const api = `https://${lang}.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      query
    )}&gsrlimit=5&prop=pageimages&piprop=thumbnail&pilicense=any&pithumbsize=800&format=json&origin=*`;
    const res = await fetchWithTimeout(api, {}, 3500);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          { title: string; index?: number; thumbnail?: { source?: string } }
        >;
      };
    };
    const pages = Object.values(data.query?.pages ?? {}).sort(
      (a, b) => (a.index ?? 99) - (b.index ?? 99)
    );
    for (const p of pages) {
      if (!p.thumbnail?.source) continue;
      // Strip "(video game)" / "(videojuego)" before comparing article title to game title
      const cleanArticleTitle = p.title
        .replace(/\((video game|videojuego|serie|series|franchise|game|juego)[^)]*\)/gi, '')
        .trim();
      if (!titlesMatchStrictly(title, cleanArticleTitle)) continue;

      results.push({
        source: lang === 'es' ? 'wikipedia-es' : 'wikipedia-en',
        label: `Wikipedia ${lang.toUpperCase()} (${p.title})`,
        url: p.thumbnail.source,
      });
    }
  } catch {
    // Ignore errors
  }
  return results;
}

/**
 * 4. Optional RAWG API (when RAWG_API_KEY is configured in .env)
 */
async function searchRawgCovers(title: string): Promise<CoverCandidate[]> {
  const apiKey = process.env.RAWG_API_KEY;
  if (!apiKey) return [];
  const results: CoverCandidate[] = [];
  try {
    const url = `https://api.rawg.io/api/games?key=${encodeURIComponent(
      apiKey
    )}&search=${encodeURIComponent(title)}&page_size=4`;
    const res = await fetchWithTimeout(url, {}, 4000);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      results?: Array<{ name: string; background_image?: string | null }>;
    };
    for (const g of data.results ?? []) {
      if (g.background_image && titlesMatchStrictly(title, g.name)) {
        results.push({
          source: 'rawg',
          label: `RAWG (${g.name})`,
          url: g.background_image,
        });
      }
    }
  } catch {
    // Ignore errors
  }
  return results;
}

/**
 * 5. Search IMDb public suggestion endpoint for video game covers
 */
async function searchImdbCovers(title: string): Promise<CoverCandidate[]> {
  const results: CoverCandidate[] = [];
  try {
    const clean = title.trim();
    if (!clean) return [];
    const url = `https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(clean)}.json`;
    const res = await fetchWithTimeout(
      url,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'application/json',
        },
      },
      3500
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      d?: Array<{
        l?: string;
        q?: string;
        qid?: string;
        i?: { imageUrl?: string };
      }>;
    };
    for (const item of data.d ?? []) {
      const isVideoGame =
        item.qid === 'videoGame' || (item.q?.toLowerCase().includes('video game') ?? false);
      if (!isVideoGame || !item.l || !item.i?.imageUrl) continue;
      if (!titlesMatchStrictly(clean, item.l)) continue;
      results.push({
        source: 'imdb',
        label: `IMDb (${item.l})`,
        url: item.i.imageUrl,
      });
    }
  } catch {
    // Ignore errors
  }
  return results;
}

/**
 * Multi-source cover search aggregator
 */
export async function findCoverCandidates(
  title: string,
  platformAbbr?: string | null
): Promise<CoverCandidate[]> {
  const cleanTitle = title.trim();
  if (!cleanTitle) return [];

  const [libretro, imdb, wikiEn, wikiEs, steam, rawg] = await Promise.all([
    searchLibretroCovers(cleanTitle, platformAbbr),
    searchImdbCovers(cleanTitle),
    searchWikipediaCovers(cleanTitle, 'en'),
    searchWikipediaCovers(cleanTitle, 'es'),
    searchSteamCovers(cleanTitle),
    searchRawgCovers(cleanTitle),
  ]);

  return [...libretro, ...imdb, ...wikiEn, ...wikiEs, ...steam, ...rawg];
}

function getUrlHash(remoteUrl: string): string {
  return crypto.createHash('md5').update(remoteUrl.trim()).digest('hex').slice(0, 10);
}

function getCoverFilePath(gameId: number, remoteUrl?: string | null) {
  if (!remoteUrl) {
    return path.join(COVERS_DIR, `game-${gameId}.webp`);
  }
  const hash = getUrlHash(remoteUrl);
  return path.join(COVERS_DIR, `game-${gameId}-${hash}.webp`);
}

function getItemCoverFilePath(category: string, itemId: number, remoteUrl: string) {
  const hash = getUrlHash(remoteUrl);
  return path.join(COVERS_DIR, `item-${category}-${itemId}-${hash}.webp`);
}

export async function deleteCachedFilesByPrefix(prefix: string): Promise<void> {
  try {
    if (!fs.existsSync(COVERS_DIR)) return;
    for (const f of fs.readdirSync(COVERS_DIR)) {
      if (f === `${prefix}.jpg` || f === `${prefix}.webp` || f === `${prefix}.url` || f.startsWith(`${prefix}-`)) {
        try {
          fs.unlinkSync(path.join(COVERS_DIR, f));
        } catch {
          // Ignore individual unlink error
        }
      }
    }
  } catch {
    // Ignore unlink errors
  }
}

export async function deleteCachedCoverFromDisk(gameId: number): Promise<void> {
  await deleteCachedFilesByPrefix(`game-${gameId}`);
}

/**
 * Reads a fetch Response body up to MAX_DOWNLOAD_BYTES so oversized remote files are rejected early.
 */
async function readResponseWithSizeLimit(
  res: Response,
  maxBytes = MAX_DOWNLOAD_BYTES
): Promise<Buffer | null> {
  const contentLengthHeader = res.headers.get('content-length');
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      return null;
    }
  }

  if (!res.body) {
    const ab = await res.arrayBuffer();
    if (ab.byteLength > maxBytes) return null;
    return Buffer.from(ab);
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  }

  return Buffer.concat(chunks, totalBytes);
}

/**
 * Downscales and compresses an image buffer to max 640x896 px WebP (84% quality, preserving transparency).
 */
async function resizeAndCompressCoverBuffer(inputBuffer: Buffer): Promise<Buffer> {
  return await sharp(inputBuffer, { failOn: 'none' })
    .rotate() // Auto-orient based on EXIF
    .resize(COVER_MAX_WIDTH, COVER_MAX_HEIGHT, {
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: COVER_WEBP_QUALITY })
    .toBuffer();
}

function isPrivateOrReservedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // Carrier-grade NAT (Tailscale uses this!)
    if (a === 169 && b === 254) return true; // Link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
    if (a === 192 && b === 168) return true; // RFC1918
    if (a >= 224) return true; // Multicast / reserved
    return false;
  }
  if (version === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // Unique local
    if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
      return true; // Link-local
    }
    const v4Mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (v4Mapped) return isPrivateOrReservedIp(v4Mapped[1]);
    return false;
  }
  return false;
}

export function isSafeRemoteImageUrl(rawUrl: string): boolean {
  if (!rawUrl || rawUrl.startsWith('/api/') || rawUrl.startsWith('data:')) return false;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.ts.net')
  ) {
    return false;
  }
  if (net.isIP(host) && isPrivateOrReservedIp(host)) return false;
  return true;
}

/**
 * Downloads a remote image URL (max 5 MB), converts it to WebP, and writes it to imgPath.
 */
async function cacheRemoteImageToDisk(
  imgPath: string,
  remoteUrl: string,
  beforeWrite?: () => Promise<void>
): Promise<string | null> {
  if (!remoteUrl || remoteUrl.startsWith('/api/') || remoteUrl.startsWith('data:')) return null;
  const cleanUrl = remoteUrl.trim();
  if (!isSafeRemoteImageUrl(cleanUrl)) return null;

  if (fs.existsSync(imgPath)) {
    return imgPath;
  }

  if (beforeWrite) {
    await beforeWrite();
  }

  try {
    let originHeader: Record<string, string> = {};
    try {
      const parsedOrigin = new URL(cleanUrl).origin;
      originHeader = { Referer: `${parsedOrigin}/` };
    } catch {
      // ignore URL parse error
    }

    const res = await fetchWithTimeout(
      cleanUrl,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
          ...originHeader,
        },
      },
      5000
    );
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.startsWith('image/')) return null;

    const rawBuffer = await readResponseWithSizeLimit(res, MAX_DOWNLOAD_BYTES);
    if (!rawBuffer || rawBuffer.length < 200) return null;

    const optimizedBuffer = await resizeAndCompressCoverBuffer(rawBuffer);
    fs.writeFileSync(imgPath, optimizedBuffer);
    return imgPath;
  } catch {
    return null;
  }
}

/**
 * Downloads a remote game cover URL and caches it on disk as WebP.
 */
export async function cacheCoverImageToDisk(
  gameId: number,
  remoteUrl: string
): Promise<string | null> {
  const cleanUrl = remoteUrl.trim();
  const imgPath = getCoverFilePath(gameId, cleanUrl);
  return cacheRemoteImageToDisk(imgPath, cleanUrl, () => deleteCachedCoverFromDisk(gameId));
}

export async function cacheItemImageToDisk(
  category: string,
  itemId: number,
  remoteUrl: string
): Promise<string | null> {
  const cleanUrl = remoteUrl.trim();
  const imgPath = getItemCoverFilePath(category, itemId, cleanUrl);
  return cacheRemoteImageToDisk(imgPath, cleanUrl, () =>
    deleteCachedFilesByPrefix(`item-${category}-${itemId}`)
  );
}

export async function saveUploadedImageDataUrl(imageData: string): Promise<string | null> {
  const match = /^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/.exec(imageData.trim());
  if (!match) return null;
  const rawBuffer = Buffer.from(match[1], 'base64');
  if (rawBuffer.length < 100 || rawBuffer.length > 8 * 1024 * 1024) return null;

  const optimizedBuffer = await resizeAndCompressCoverBuffer(rawBuffer);
  const hash = crypto
    .createHash('sha256')
    .update(optimizedBuffer)
    .digest('hex')
    .slice(0, 16);
  const filename = `uploaded-${hash}.webp`;
  const destPath = path.join(COVERS_DIR, filename);
  if (!fs.existsSync(destPath)) {
    fs.writeFileSync(destPath, optimizedBuffer);
  }
  return `/api/v1/covers/uploaded/${filename}`;
}

export async function registerMetadataRoutes(app: FastifyInstance) {
  // 1. Serve cached cover image from disk (keyed by gameId + URL hash so any new URL never collides with an old file!)
  app.get('/api/v1/covers/game/:gameId', async (request, reply) => {
    const { gameId } = request.params as { gameId: string };
    const query = request.query as { u?: string };
    const id = Number(gameId);
    if (!Number.isFinite(id) || id <= 0) {
      return reply.status(400).send({ error: 'Invalid game id' });
    }
    const requestedUrl = query.u?.trim() || null;

    const db = await getDb();
    const [gameRows, overrideRows] = await Promise.all([
      db.select({ coverUrl: schema.games.coverUrl }).from(schema.games).where(eq(schema.games.id, id)),
      db
        .select({ coverUrl: schema.userGameOverrides.coverUrl })
        .from(schema.userGameOverrides)
        .where(eq(schema.userGameOverrides.gameId, id)),
    ]);
    const allowedUrls = new Set(
      [...gameRows, ...overrideRows]
        .map((r) => r.coverUrl?.trim())
        .filter((u): u is string => Boolean(u))
    );

    if (requestedUrl && !allowedUrls.has(requestedUrl)) {
      return reply.status(403).send({ error: 'Cover URL does not match stored record' });
    }

    const remoteUrl = requestedUrl ?? (gameRows[0]?.coverUrl?.trim() || overrideRows[0]?.coverUrl?.trim() || null);

    if (remoteUrl) {
      if (!isSafeRemoteImageUrl(remoteUrl)) {
        return reply.status(400).send({ error: 'Disallowed remote cover URL' });
      }
      const urlHash = getUrlHash(remoteUrl);
      const etag = `"cover-${id}-${urlHash}"`;
      if (request.headers['if-none-match'] === etag) {
        return reply.status(304).send();
      }

      const hashedPath = getCoverFilePath(id, remoteUrl);
      if (fs.existsSync(hashedPath)) {
        const buf = fs.readFileSync(hashedPath);
        return reply
          .header('Content-Type', 'image/webp')
          .header('ETag', etag)
          .header('Cache-Control', 'public, max-age=604800, immutable')
          .send(buf);
      }

      const savedPath = await cacheCoverImageToDisk(id, remoteUrl);
      if (savedPath && fs.existsSync(savedPath)) {
        const buf = fs.readFileSync(savedPath);
        return reply
          .header('Content-Type', 'image/webp')
          .header('ETag', etag)
          .header('Cache-Control', 'public, max-age=604800, immutable')
          .send(buf);
      }
      // If the remote server blocked Node.js fetch (e.g. Cloudflare/hotlink rule) but works in the browser, redirect to remoteUrl!
      return reply.redirect(remoteUrl);
    }

    return reply.status(404).send({ error: 'Cover not cached' });
  });

  // 1b. Serve cached collection-item image from disk as WebP
  app.get('/api/v1/covers/item/:category/:id', async (request, reply) => {
    const { category, id } = request.params as { category: string; id: string };
    const query = request.query as { u?: string };
    const itemId = Number(id);
    if (!Number.isFinite(itemId) || itemId <= 0) {
      return reply.status(400).send({ error: 'Invalid item id' });
    }

    const requestedUrl = query.u?.trim() || null;
    const db = await getDb();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tableMap: Record<string, any> = {
      games: schema.gameEntries,
      platforms: schema.platformEntries,
      controllers: schema.controllerEntries,
      accessories: schema.accessoryEntries,
      'emulation-consoles': schema.emulationConsoleEntries,
      'nfc-figures': schema.nfcFigureEntries,
      steelbooks: schema.steelbookEntries,
      guides: schema.guideEntries,
      artbooks: schema.artbookEntries,
    };
    const tbl = tableMap[category];
    if (!tbl) {
      return reply.status(400).send({ error: `Unsupported category: ${category}` });
    }
    const [row] = await db.select({ imageUrl: tbl.imageUrl }).from(tbl).where(eq(tbl.id, itemId));
    const storedUrl = row?.imageUrl?.trim() || null;

    if (requestedUrl && requestedUrl !== storedUrl) {
      return reply.status(403).send({ error: 'Image URL does not match stored record' });
    }

    const remoteUrl = requestedUrl ?? storedUrl;

    if (remoteUrl) {
      if (!isSafeRemoteImageUrl(remoteUrl)) {
        return reply.status(400).send({ error: 'Disallowed remote image URL' });
      }
      const urlHash = getUrlHash(remoteUrl);
      const etag = `"item-${category}-${itemId}-${urlHash}"`;
      if (request.headers['if-none-match'] === etag) {
        return reply.status(304).send();
      }

      const hashedPath = getItemCoverFilePath(category, itemId, remoteUrl);
      if (fs.existsSync(hashedPath)) {
        const buf = fs.readFileSync(hashedPath);
        return reply
          .header('Content-Type', 'image/webp')
          .header('ETag', etag)
          .header('Cache-Control', 'public, max-age=604800, immutable')
          .send(buf);
      }

      const savedPath = await cacheItemImageToDisk(category, itemId, remoteUrl);
      if (savedPath && fs.existsSync(savedPath)) {
        const buf = fs.readFileSync(savedPath);
        return reply
          .header('Content-Type', 'image/webp')
          .header('ETag', etag)
          .header('Cache-Control', 'public, max-age=604800, immutable')
          .send(buf);
      }
      return reply.redirect(remoteUrl);
    }

    return reply.status(404).send({ error: 'Item image not cached' });
  });

  // 1c. Upload a local photo / image file and convert it to WebP on disk
  app.post(
    '/api/v1/covers/upload',
    { bodyLimit: 10 * 1024 * 1024 },
    async (request, reply) => {
      await authenticateOrDefault(request, reply);
      const parsed = z.object({ imageData: z.string().min(1) }).safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: 'imageData is required' });
      }
      const savedUrl = await saveUploadedImageDataUrl(parsed.data.imageData);
      if (!savedUrl) {
        return reply
          .status(400)
          .send({ error: 'Invalid base64 image data URL or size out of range (100 B - 8 MB)' });
      }
      return { url: savedUrl };
    }
  );

  // 1d. Serve uploaded WebP image from disk
  app.get('/api/v1/covers/uploaded/:filename', async (request, reply) => {
    const { filename } = request.params as { filename: string };
    if (!/^uploaded-[a-f0-9]{16}\.webp$/.test(filename)) {
      return reply.status(400).send({ error: 'Invalid filename' });
    }
    const etag = `"${filename}"`;
    if (request.headers['if-none-match'] === etag) {
      return reply.status(304).send();
    }
    const filePath = path.join(COVERS_DIR, filename);
    if (!fs.existsSync(filePath)) {
      return reply.status(404).send({ error: 'Uploaded image not found' });
    }
    const buf = fs.readFileSync(filePath);
    return reply
      .header('Content-Type', 'image/webp')
      .header('ETag', etag)
      .header('Cache-Control', 'public, max-age=604800, immutable')
      .send(buf);
  });

  // 2. Clear all auto-cached covers so fresh searches can run cleanly
  app.delete('/api/v1/metadata/covers/clear-all', async (request, reply) => {
    await authenticateOrDefault(request, reply);
    const db = await getDb();
    await db.update(schema.games).set({ coverUrl: null });
    await db.update(schema.userGameOverrides).set({ coverUrl: null });
    if (fs.existsSync(COVERS_DIR)) {
      for (const f of fs.readdirSync(COVERS_DIR)) {
        if (f.startsWith('game-')) {
          try {
            fs.unlinkSync(path.join(COVERS_DIR, f));
          } catch {
            // ignore
          }
        }
      }
    }
    return { cleared: true };
  });

  // 2b. Refresh only cached remote-mirror files on disk without touching DB URLs or uploaded photos
  app.post('/api/v1/metadata/covers/refresh-disk-cache', async (request, reply) => {
    await authenticateOrDefault(request, reply);
    let clearedFiles = 0;
    if (fs.existsSync(COVERS_DIR)) {
      for (const f of fs.readdirSync(COVERS_DIR)) {
        if (f.startsWith('game-') || f.startsWith('item-')) {
          try {
            fs.unlinkSync(path.join(COVERS_DIR, f));
            clearedFiles += 1;
          } catch {
            // ignore individual unlink error
          }
        }
      }
    }
    return { clearedFiles };
  });

  // 2c. Clean orphan cover/image files on disk that are no longer referenced by any DB row
  app.post('/api/v1/metadata/covers/clean-orphans', async (request, reply) => {
    await authenticateOrDefault(request, reply);
    const db = await getDb();

    const [
      allGames,
      allOverrides,
      allGameEntries,
      allPlatformEntries,
      allControllers,
      allAccessories,
      allEmulationConsoles,
      allNfcFigures,
      allSteelbooks,
      allGuides,
      allArtbooks,
    ] = await Promise.all([
      db.select({ id: schema.games.id, coverUrl: schema.games.coverUrl }).from(schema.games),
      db
        .select({ gameId: schema.userGameOverrides.gameId, coverUrl: schema.userGameOverrides.coverUrl })
        .from(schema.userGameOverrides),
      db.select({ id: schema.gameEntries.id, imageUrl: schema.gameEntries.imageUrl }).from(schema.gameEntries),
      db.select({ id: schema.platformEntries.id, imageUrl: schema.platformEntries.imageUrl }).from(schema.platformEntries),
      db.select({ id: schema.controllerEntries.id, imageUrl: schema.controllerEntries.imageUrl }).from(schema.controllerEntries),
      db.select({ id: schema.accessoryEntries.id, imageUrl: schema.accessoryEntries.imageUrl }).from(schema.accessoryEntries),
      db.select({ id: schema.emulationConsoleEntries.id, imageUrl: schema.emulationConsoleEntries.imageUrl }).from(schema.emulationConsoleEntries),
      db.select({ id: schema.nfcFigureEntries.id, imageUrl: schema.nfcFigureEntries.imageUrl }).from(schema.nfcFigureEntries),
      db.select({ id: schema.steelbookEntries.id, imageUrl: schema.steelbookEntries.imageUrl }).from(schema.steelbookEntries),
      db.select({ id: schema.guideEntries.id, imageUrl: schema.guideEntries.imageUrl }).from(schema.guideEntries),
      db.select({ id: schema.artbookEntries.id, imageUrl: schema.artbookEntries.imageUrl }).from(schema.artbookEntries),
    ]);

    const referencedUploaded = new Set<string>();
    const referencedGameHashes = new Set<string>();
    const referencedLegacyGameIds = new Set<number>();
    const referencedItemHashes = new Set<string>();

    const recordUploaded = (url?: string | null) => {
      if (!url) return;
      const m = /^\/api\/v1\/covers\/uploaded\/(uploaded-[a-f0-9]{16}\.webp)$/.exec(url.trim());
      if (m) referencedUploaded.add(m[1]);
    };

    for (const g of allGames) {
      const url = g.coverUrl?.trim();
      if (!url) continue;
      recordUploaded(url);
      referencedLegacyGameIds.add(g.id);
      referencedGameHashes.add(`game-${g.id}-${getUrlHash(url)}.webp`);
    }
    for (const ov of allOverrides) {
      const url = ov.coverUrl?.trim();
      if (!url) continue;
      recordUploaded(url);
      referencedLegacyGameIds.add(ov.gameId);
      referencedGameHashes.add(`game-${ov.gameId}-${getUrlHash(url)}.webp`);
    }

    const itemSets: Array<[string, Array<{ id: number; imageUrl: string | null }>]> = [
      ['games', allGameEntries],
      ['platforms', allPlatformEntries],
      ['controllers', allControllers],
      ['accessories', allAccessories],
      ['emulation-consoles', allEmulationConsoles],
      ['nfc-figures', allNfcFigures],
      ['steelbooks', allSteelbooks],
      ['guides', allGuides],
      ['artbooks', allArtbooks],
    ];
    for (const [category, rows] of itemSets) {
      for (const row of rows) {
        const url = row.imageUrl?.trim();
        if (!url) continue;
        recordUploaded(url);
        referencedItemHashes.add(`item-${category}-${row.id}-${getUrlHash(url)}.webp`);
      }
    }

    let scannedFiles = 0;
    let deletedFiles = 0;
    let keptFiles = 0;
    let freedBytes = 0;

    if (fs.existsSync(COVERS_DIR)) {
      for (const f of fs.readdirSync(COVERS_DIR)) {
        if (!f.startsWith('game-') && !f.startsWith('item-') && !f.startsWith('uploaded-')) {
          continue;
        }
        scannedFiles += 1;
        let keep = false;
        if (f.startsWith('uploaded-')) {
          keep = referencedUploaded.has(f);
        } else if (f.startsWith('game-')) {
          const legacyMatch = /^game-(\d+)\.webp$/.exec(f);
          keep = legacyMatch
            ? referencedLegacyGameIds.has(Number(legacyMatch[1]))
            : referencedGameHashes.has(f);
        } else if (f.startsWith('item-')) {
          keep = referencedItemHashes.has(f);
        }

        if (keep) {
          keptFiles += 1;
        } else {
          const fullPath = path.join(COVERS_DIR, f);
          try {
            const stat = fs.statSync(fullPath);
            fs.unlinkSync(fullPath);
            deletedFiles += 1;
            freedBytes += stat.size;
          } catch {
            // ignore individual unlink error
          }
        }
      }
    }

    return { scannedFiles, deletedFiles, keptFiles, freedBytes };
  });

  // 3. Interactive Multi-Source Cover Search (for New Game / Edit Game dialog)
  app.get('/api/v1/metadata/covers/search', async (request) => {
    const query = request.query as { q?: string; platform?: string };
    const q = (query.q ?? '').trim();
    const candidates = await findCoverCandidates(q, query.platform);
    return {
      query: q,
      total: candidates.length,
      candidates,
    };
  });

  // 4. Batch Auto-Resolver for existing games in the database (runs concurrently across all games in the batch!)
  app.post('/api/v1/metadata/covers/resolve-batch', async (request, reply) => {
    await authenticateOrDefault(request, reply);
    const bodySchema = z.object({
      gameIds: z.array(z.number().int()).max(25),
    });
    const parsed = bodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid gameIds batch' });
    }

    const db = await getDb();
    const [allGames, allPlatforms] = await Promise.all([
      db.select().from(schema.games),
      db.select().from(schema.platforms),
    ]);
    const gameMap = new Map(allGames.map((g) => [g.id, g]));
    const platMap = new Map(allPlatforms.map((p) => [p.id, p]));

    const batchResults = await Promise.all(
      parsed.data.gameIds.map(async (gid) => {
        const game = gameMap.get(gid);
        if (!game) return null;
        if (game.coverUrl) {
          return { gameId: gid, coverUrl: game.coverUrl, source: 'existing' };
        }

        const platAbbr = game.originalPlatformId
          ? platMap.get(game.originalPlatformId)?.abbreviation ?? null
          : null;

        const candidates = await findCoverCandidates(game.title, platAbbr);
        for (const candidate of candidates) {
          const cachedFile = await cacheCoverImageToDisk(gid, candidate.url);
          if (cachedFile) {
            await db
              .update(schema.games)
              .set({ coverUrl: candidate.url })
              .where(eq(schema.games.id, gid));
            return {
              gameId: gid,
              coverUrl: candidate.url,
              source: candidate.source,
            };
          }
        }
        return null;
      })
    );

    const resolved = batchResults.filter(
      (r): r is { gameId: number; coverUrl: string; source: string } => r !== null
    );
    if (resolved.length > 0) {
      bumpDataVersion();
    }

    return {
      processed: parsed.data.gameIds.length,
      resolvedCount: resolved.length,
      resolved,
    };
  });

  // 4b. Fetch owned Steam games library via Steam Web API (API key is never persisted)
  app.post('/api/v1/metadata/steam/library', async (request, reply) => {
    await authenticateOrDefault(request, reply);
    const parsed = z
      .object({
        apiKey: z.string().trim().min(1),
        steamId: z.string().trim().min(1),
      })
      .safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Steam API key and SteamID64/vanity name are required' });
    }

    const { apiKey } = parsed.data;
    let resolvedSteamId = parsed.data.steamId;

    // Resolve profile URL or vanity name if not already a 17-digit SteamID64
    const urlMatch = /steamcommunity\.com\/(?:profiles\/(\d{17})|id\/([^/?#]+))/i.exec(resolvedSteamId);
    if (urlMatch) {
      resolvedSteamId = urlMatch[1] ?? urlMatch[2];
    }

    if (!/^\d{17}$/.test(resolvedSteamId)) {
      const vanityRes = await fetchWithTimeout(
        `https://api.steampowered.com/ISteamUser/ResolveVanityURL/v0001/?key=${encodeURIComponent(
          apiKey
        )}&vanityurl=${encodeURIComponent(resolvedSteamId)}`,
        {},
        10000
      );
      if (!vanityRes.ok) {
        return reply.status(502).send({ error: `Steam Vanity URL lookup failed (HTTP ${vanityRes.status})` });
      }
      const vanityData = (await vanityRes.json()) as {
        response?: { success?: number; steamid?: string; message?: string };
      };
      if (vanityData.response?.success !== 1 || !vanityData.response.steamid) {
        return reply.status(404).send({
          error: vanityData.response?.message ?? 'Could not resolve Steam profile name to SteamID64',
        });
      }
      resolvedSteamId = vanityData.response.steamid;
    }

    const ownedUrl = `https://api.steampowered.com/IPlayerService/GetOwnedGames/v0001/?key=${encodeURIComponent(
      apiKey
    )}&steamid=${encodeURIComponent(resolvedSteamId)}&include_appinfo=1&include_played_free_games=1&format=json`;
    const steamRes = await fetchWithTimeout(ownedUrl, {}, 15000);
    if (!steamRes.ok) {
      return reply.status(502).send({
        error:
          steamRes.status === 401 || steamRes.status === 403
            ? 'Invalid Steam API key or unauthorized request'
            : `Steam API error (HTTP ${steamRes.status})`,
      });
    }

    const steamData = (await steamRes.json()) as {
      response?: {
        game_count?: number;
        games?: Array<{
          appid: number;
          name?: string;
          playtime_forever?: number;
          rtime_last_played?: number;
        }>;
      };
    };

    const rawGames = steamData.response?.games ?? [];
    if (rawGames.length === 0) {
      return {
        steamId: resolvedSteamId,
        gameCount: 0,
        games: [],
        warning: 'Steam returned 0 games. Ensure your Steam profile Game details privacy is set to Public.',
      };
    }

    // Ignore bogus epoch timestamps (e.g. 1970-01-02 / 86400) before 2000-01-01 UTC
    const MIN_VALID_STEAM_RTIME = 946684800;
    const games = rawGames
      .filter((g) => Boolean(g.appid && g.name?.trim()))
      .map((g) => ({
        appId: g.appid,
        name: g.name!.trim(),
        playtimeHours: Math.round(((g.playtime_forever ?? 0) / 60) * 10) / 10,
        lastPlayedDate:
          g.rtime_last_played && g.rtime_last_played >= MIN_VALID_STEAM_RTIME
            ? new Date(g.rtime_last_played * 1000).toISOString().slice(0, 10)
            : null,
        coverUrl: `https://cdn.cloudflare.steamstatic.com/steam/apps/${g.appid}/library_600x900_2x.jpg`,
      }))
      .sort((a, b) => b.playtimeHours - a.playtimeHours || a.name.localeCompare(b.name));

    return {
      steamId: resolvedSteamId,
      gameCount: games.length,
      games,
    };
  });

  // 4c. Fetch earliest & latest unlocked achievement dates for a Steam game (stateless; API key never persisted)
  app.post('/api/v1/metadata/steam/achievements', async (request, reply) => {
    await authenticateOrDefault(request, reply);
    const parsed = z
      .object({
        apiKey: z.string().trim().min(1),
        steamId: z.string().trim().regex(/^\d{17}$/),
        appId: z.number().int().positive(),
      })
      .safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Valid apiKey, 17-digit steamId, and appId are required' });
    }

    const { apiKey, steamId, appId } = parsed.data;
    try {
      const url = `https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v0001/?key=${encodeURIComponent(
        apiKey
      )}&steamid=${encodeURIComponent(steamId)}&appid=${appId}&format=json`;
      const res = await fetchWithTimeout(url, {}, 8000);
      const data = (await res.json().catch(() => null)) as {
        playerstats?: {
          success?: boolean;
          error?: string;
          achievements?: Array<{ achieved?: number; unlocktime?: number }>;
        };
      } | null;
      if (!res.ok) {
        return {
          appId,
          earliestDate: null,
          latestDate: null,
          unlockedCount: 0,
          totalCount: 0,
          error: data?.playerstats?.error ?? `Steam HTTP ${res.status}`,
        };
      }
      if (!data?.playerstats?.success || !Array.isArray(data.playerstats.achievements)) {
        return {
          appId,
          earliestDate: null,
          latestDate: null,
          unlockedCount: 0,
          totalCount: 0,
          error: data?.playerstats?.error ?? undefined,
        };
      }
      let minUnlock = Infinity;
      let maxUnlock = -Infinity;
      let unlockedCount = 0;
      const totalCount = data.playerstats.achievements.length;
      for (const a of data.playerstats.achievements) {
        if (a.achieved === 1) {
          unlockedCount += 1;
          if (typeof a.unlocktime === 'number' && a.unlocktime > 0) {
            if (a.unlocktime < minUnlock) minUnlock = a.unlocktime;
            if (a.unlocktime > maxUnlock) maxUnlock = a.unlocktime;
          }
        }
      }
      return {
        appId,
        earliestDate: Number.isFinite(minUnlock)
          ? new Date(minUnlock * 1000).toISOString().slice(0, 10)
          : null,
        latestDate: Number.isFinite(maxUnlock)
          ? new Date(maxUnlock * 1000).toISOString().slice(0, 10)
          : null,
        unlockedCount,
        totalCount,
      };
    } catch (err) {
      return {
        appId,
        earliestDate: null,
        latestDate: null,
        unlockedCount: 0,
        totalCount: 0,
        error: err instanceof Error ? err.message : 'Request failed',
      };
    }
  });

  // 5. Lookup barcode in Shared Barcode Registry + user's game entries
  app.get('/api/v1/metadata/barcode/:code', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const { code } = request.params as { code: string };
    const cleanCode = code.trim();
    const db = await getDb();

    const [registryMatch] = await db
      .select()
      .from(schema.catalogBarcodes)
      .where(eq(schema.catalogBarcodes.barcode, cleanCode));

    if (registryMatch && registryMatch.gameId) {
      const [game] = await db
        .select()
        .from(schema.games)
        .where(eq(schema.games.id, registryMatch.gameId));
      const ownedCopies = await db
        .select()
        .from(schema.gameEntries)
        .where(eq(schema.gameEntries.userId, jwtUser.id));
      const userOwned = ownedCopies.filter((c) => c.gameId === registryMatch.gameId);

      return {
        found: true,
        source: 'shared_registry',
        barcode: cleanCode,
        gameId: registryMatch.gameId,
        platformId: registryMatch.platformId,
        marketId: registryMatch.marketId,
        editionTitle: registryMatch.editionTitle,
        game: game ?? null,
        ownedCopiesCount: userOwned.length,
      };
    }

    return {
      found: false,
      source: 'none',
      barcode: cleanCode,
      message: 'Barcode not yet in registry. Link it to a game in the catalog to save it for future scans.',
    };
  });

  // 6. Associate a scanned EAN/UPC barcode with a game + platform + market in Shared Registry
  app.post('/api/v1/metadata/barcode', async (request, reply) => {
    const jwtUser = await authenticateOrDefault(request, reply);
    const bodySchema = z.object({
      barcode: z.string().min(4).max(64),
      gameId: z.number().int(),
      platformId: z.number().int().nullable().optional(),
      marketId: z.number().int().nullable().optional(),
      editionTitle: z.string().max(127).nullable().optional(),
    });
    const parsed = bodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid barcode mapping', details: parsed.error.flatten() });
    }

    const db = await getDb();
    const cleanCode = parsed.data.barcode.trim();

    const existing = await db
      .select()
      .from(schema.catalogBarcodes)
      .where(eq(schema.catalogBarcodes.barcode, cleanCode));

    if (existing.length > 0) {
      const [updated] = await db
        .update(schema.catalogBarcodes)
        .set({
          gameId: parsed.data.gameId,
          platformId: parsed.data.platformId ?? null,
          marketId: parsed.data.marketId ?? null,
          editionTitle: parsed.data.editionTitle ?? null,
        })
        .where(eq(schema.catalogBarcodes.barcode, cleanCode))
        .returning();
      return updated;
    }

    const [created] = await db
      .insert(schema.catalogBarcodes)
      .values({
        barcode: cleanCode,
        itemType: 'game',
        gameId: parsed.data.gameId,
        platformId: parsed.data.platformId ?? null,
        marketId: parsed.data.marketId ?? null,
        editionTitle: parsed.data.editionTitle ?? null,
        createdByUserId: jwtUser.id,
      })
      .returning();

    return reply.status(201).send(created);
  });

  // 6b. Delete a barcode entry from Shared Registry
  app.delete('/api/v1/metadata/barcode/:code', async (request, reply) => {
    await authenticateOrDefault(request, reply);
    const { code } = request.params as { code: string };
    const cleanCode = decodeURIComponent(code).trim();
    if (!cleanCode) {
      return reply.status(400).send({ error: 'Invalid barcode' });
    }
    const db = await getDb();
    const deleted = await db
      .delete(schema.catalogBarcodes)
      .where(eq(schema.catalogBarcodes.barcode, cleanCode))
      .returning({ barcode: schema.catalogBarcodes.barcode });
    if (deleted.length === 0) {
      return reply.status(404).send({ error: 'Barcode not found' });
    }
    return { deleted: true, barcode: cleanCode };
  });

  // 7. IGDB Metadata & Regional Release Date Enrichment (JP, US, EU + Localized Titles)
  app.get('/api/v1/metadata/igdb/search', async (request) => {
    const query = request.query as { q?: string };
    const q = (query.q ?? '').trim();
    const clientId = process.env.TWITCH_CLIENT_ID;
    const clientSecret = process.env.TWITCH_CLIENT_SECRET;

    if (!clientId || !clientSecret) {
      return {
        configured: false,
        items: [],
        message:
          'IGDB integration is ready. Set TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET in .env to fetch live cover art and regional release dates from IGDB.',
        query: q,
      };
    }

    try {
      const tokenRes = await fetch(
        `https://id.twitch.tv/oauth2/token?client_id=${clientId}&client_secret=${clientSecret}&grant_type=client_credentials`,
        { method: 'POST' }
      );
      const tokenData = (await tokenRes.json()) as { access_token?: string };
      if (!tokenData.access_token) {
        return { configured: true, items: [], error: 'Failed to obtain Twitch OAuth token' };
      }

      const igdbRes = await fetch('https://api.igdb.com/v4/games', {
        method: 'POST',
        headers: {
          'Client-ID': clientId,
          Authorization: `Bearer ${tokenData.access_token}`,
          'Content-Type': 'text/plain',
        },
        body: `search "${q.replace(/"/g, '')}"; fields name,cover.url,release_dates.date,release_dates.region,alternative_names.name,alternative_names.comment; limit 10;`,
      });
      const igdbGames = (await igdbRes.json()) as Array<{
        id: number;
        name: string;
        cover?: { url?: string };
        release_dates?: Array<{ date?: number; region?: number }>;
        alternative_names?: Array<{ name: string; comment?: string }>;
      }>;

      const mapped = igdbGames.map((g) => {
        let releaseDateJp: string | null = null;
        let releaseDateUs: string | null = null;
        let releaseDateEu: string | null = null;

        for (const rd of g.release_dates ?? []) {
          if (!rd.date) continue;
          const iso = new Date(rd.date * 1000).toISOString().slice(0, 10);
          if (rd.region === 5 && !releaseDateJp) releaseDateJp = iso;
          if (rd.region === 2 && !releaseDateUs) releaseDateUs = iso;
          if ((rd.region === 1 || rd.region === 8) && !releaseDateEu) releaseDateEu = iso;
        }

        return {
          igdbId: g.id,
          title: g.name,
          coverUrl: g.cover?.url
            ? `https:${g.cover.url.replace('t_thumb', 't_cover_big')}`
            : null,
          releaseDateJp,
          releaseDateUs,
          releaseDateEu,
          alternativeNames: (g.alternative_names ?? []).map((a) => a.name),
        };
      });

      return { configured: true, items: mapped };
    } catch (err) {
      return { configured: true, items: [], error: String(err) };
    }
  });
}
