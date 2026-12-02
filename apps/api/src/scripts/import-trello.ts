import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { eq, sql } from 'drizzle-orm';
import { getDb, closeDb, getPgliteClient } from '../db/client.js';
import * as schema from '../db/schema.js';
import type { PlaylogStatus, OwnershipType } from '@videogames-db/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TRELLO_JSON_PATH = path.resolve(__dirname, '../../../../jueguis-wip.json');

interface TrelloCard {
  id: string;
  name: string;
  desc: string;
  idList: string;
  idLabels: string[];
  closed: boolean;
}

interface TrelloExport {
  name: string;
  lists: Array<{ id: string; name: string }>;
  labels: Array<{ id: string; name: string }>;
  cards: TrelloCard[];
}

// Cards explicitly excluded by user review
const SKIPPED_TITLES = new Set([
  "assassin's creed iv: freedon cry",
  'the way',
  'the hong kong massacre',
  'skyrim vr',
]);

// User-reviewed exact DB mappings (lowercase Trello title -> DB gameId + optional DLC comment + optional extra gameIds)
const EXPLICIT_TITLE_TO_GAME_ID: Record<
  string,
  { gameId: number; extraGameIds?: number[]; dlcComment?: string; addPsnPlus?: boolean }
> = {
  'zone of the enders 2': { gameId: 1061, extraGameIds: [790] },
  'bravely second': { gameId: 473 },
  'lego batman': { gameId: 244 },
  'lego batman 2': { gameId: 101 },
  'lego batman 3': { gameId: 294 },
  'lego vengadores': { gameId: 558 },
  'halo 5': { gameId: 566 },
  'rise of the tomb raider': { gameId: 701 },
  'beyond good and evil': { gameId: 1963 },
  'mario & luigi: superstar saga': { gameId: 695 },
  'pokémon ultra sol/luna': { gameId: 686 },
  'resident evil 0 hd': { gameId: 324 },
  "assassin's creed brotherhood": { gameId: 1194 },
  'lightning returns - final fantasy xiii': { gameId: 435 },
  'lost sphere': { gameId: 715 },
  'team bravo vr': { gameId: 737 },
  'south park: la vara de la verdad': { gameId: 441 },
  'south park: retaguardia en peligro': { gameId: 759 },
  'ni no kuni 2': { gameId: 760 },
  'dragon quest vii: fragmentos de un pasado olvidado': { gameId: 672 },
  'skyrim': { gameId: 714 },
  'red dead redemption undead nightmare': {
    gameId: 104,
    dlcComment: 'DLC Story: Undead Nightmare (included in GOTY edition)',
  },
  'shadow of the tomb raider': { gameId: 839 },
  'another world': { gameId: 1393 },
  'final fantasy viii remaster': { gameId: 999 },
  'max payne 2': { gameId: 1392 },
  'the stanley parable': { gameId: 2105 },
  'final fantasy ix remaster': { gameId: 1457 },
  'jak and daxter: the precursor legacy': { gameId: 1429 },
  'jak ii': { gameId: 1355 },
  "peter jackson's king kong": { gameId: 1022 },
  "bowser's fury (super mario 3d world)": {
    gameId: 148,
    dlcComment: "DLC Chapter: Bowser's Fury (included in Super Mario 3D World + Bowser's Fury)",
  },
  'epic mickey: el retorno de dos héroes': { gameId: 1075 },
  'sonic adventure dx': { gameId: 1174 },
  'james bond 007: nightfire': { gameId: 1142 },
  'rayman 2': { gameId: 1251 },
  'the dark pictures: little hope': { gameId: 1294 },
  'fahrenheit: indigo prophecy': { gameId: 1466 },
  'rainbow six: vegas 2': { gameId: 1416 },
  'devil may cry 3': { gameId: 1439 },
  'tes oblivion': { gameId: 2399 },
  'splatoon 2 - octoexpansión': {
    gameId: 636,
    dlcComment: 'DLC Chapter: Octo Expansion (Splatoon 2)',
  },
  "shadow tactics - aiko's choice": {
    gameId: 731,
    dlcComment: "DLC Chapter: Aiko's Choice (Shadow Tactics: Blades of the Shogun)",
  },
  'outer wilds': { gameId: 2095 },
  'pikmin 1': { gameId: 274 },
  'the walking dead: saints and sinners chapter 2, retribution': { gameId: 2042 },
  'spider-man: miles morales': { gameId: 1010 },
  'blade runner: enhanced edition': { gameId: 1525 },
  'blade of darkness': { gameId: 2447 },
  "mighty morphin power rangers: rita's rewind": { gameId: 2243 },
  'doom: the dark ages premium': { gameId: 2386 },
  'journey': { gameId: 130 },
  'system shock 2: 25th anniversary remaster': { gameId: 2494 },
  "donkey kong country 3": { gameId: 1059 },
  'wario land': { gameId: 964 },
  'perfect dark gbc': { gameId: 238 },
  'metal gear solid 2 hd': { gameId: 167 },
  'leyendas pokémon: arceus': { gameId: 1388 },
  'pokémon diamante brillante/perla reluciente': { gameId: 1330 },
  'crisis core: final fantasy vii': { gameId: 190 },
  'resident evil 7': { gameId: 637 },
  'star fox 64': { gameId: 280 },
  'megal gear solid delta': { gameId: 2288 },
  'death stranding 2': { gameId: 2257 },
  'mighty morphin power rangers (game gear)': { gameId: 1015 },
  'mighty morphin power rangers the movie (game gear)': { gameId: 387 },
  'halo': { gameId: 160 },
  'super mario land 2': { gameId: 455 },
  'gta v': { gameId: 272 },
  'donkey kong country 2': { gameId: 1031 },
  'uncharted 4': { gameId: 496 },
  'pokémon alfa zafiro': { gameId: 297 },
  'uncharted 3: la decepción de drake': { gameId: 64 },
  'alien colonial marines': { gameId: 241 },
  'metal gear solid 3 hd': { gameId: 158 },
  'metal gear solid 3d: snake eater': { gameId: 76 },
  'dragon age: origins - awakening': {
    gameId: 35,
    dlcComment: 'DLC Chapter: Awakening (included in Dragon Age: Origins - Ultimate Edition)',
  },
  'metal gear solid 4': { gameId: 115 },
  'gta iv': { gameId: 43 },
  'resistance': { gameId: 303 },
  'rainbow six: vegas': { gameId: 1423 },
  'star wars ep iii': { gameId: 1383 },
  // New catalog entries with special notes / PS Plus flag:
  'jurassic world evolution 2': { gameId: -1, addPsnPlus: true },
};

// Map Trello label names -> DB Plataforma.Abreviatura
const TRELLO_LABEL_TO_PLATFORM_ABBR: Record<string, string> = {
  PS4: 'PS4',
  PC: 'PC',
  Switch: 'NS',
  PS5: 'PS5',
  PS3: 'PS3',
  XOne: 'XONE',
  X360: 'X360',
  PS2: 'PS2',
  '3DS': '3DS',
  XSX: 'XS',
  'Wii U': 'WIIU',
  PSVita: 'PS VITA',
  Wii: 'WII',
  XBOX: 'XBOX',
  GameCube: 'NGC',
  'Switch 2': 'NS2',
  psx: 'PSX',
  GB: 'GB',
  N64: 'N64',
  PSP: 'PSP',
  'Game Boy Advance': 'GBA',
  NDS: 'NDS',
  Dreamcast: 'DC',
  'Game Gear': 'GG',
};

const SPECIAL_TRELLO_LABELS = new Set(['Plus', 'PSN', 'VR', 'Gamepass']);

function romanToArabic(str: string): string {
  return str
    .replace(/\bviii\b/gi, '8')
    .replace(/\bvii\b/gi, '7')
    .replace(/\bvi\b/gi, '6')
    .replace(/\biv\b/gi, '4')
    .replace(/\biii\b/gi, '3')
    .replace(/\bii\b/gi, '2')
    .replace(/\bv\b/gi, '5');
}

function norm(s: string): string {
  return romanToArabic(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^(the\s+legend\s+of\s+|the\s+|el\s+|la\s+)/i, '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/[:\-–—_.,!¡?¿'’"&+]/g, ' ')
    .replace(
      /\b(the|el|la|los|las|a|an|of|de|del|hd|remastered|remake|definitive|edition|goty|special|complete|collection|director'?s\s+cut)\b/g,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
}

function compact(s: string): string {
  return norm(s).replace(/\s+/g, '');
}

const SPANISH_MONTHS: Record<string, string> = {
  enero: '01',
  febrero: '02',
  marzo: '03',
  abril: '04',
  mayo: '05',
  junio: '06',
  julio: '07',
  agosto: '08',
  septiembre: '09',
  setiembre: '09',
  octubre: '10',
  noviembre: '11',
  diciembre: '12',
};

function parseSpanishOrNumericDate(text: string): string | null {
  const numMatch = text.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (numMatch) {
    const day = numMatch[1].padStart(2, '0');
    const month = numMatch[2].padStart(2, '0');
    let year = numMatch[3];
    if (year.length === 2) {
      year = Number(year) >= 80 ? `19${year}` : `20${year}`;
    }
    return `${year}-${month}-${day}`;
  }
  const monthMatch = text
    .toLowerCase()
    .match(
      /\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\s+(?:de\s+)?(\d{4})\b/
    );
  if (monthMatch) {
    const mm = SPANISH_MONTHS[monthMatch[1]];
    return `${monthMatch[2]}-${mm}-01`;
  }
  return null;
}

function detectPlatformAbbrInLine(line: string): string | null {
  const checks: Array<[RegExp, string]> = [
    [/\b(ps5)\b/i, 'PS5'],
    [/\b(ps4)\b/i, 'PS4'],
    [/\b(ps3)\b/i, 'PS3'],
    [/\b(ps2)\b/i, 'PS2'],
    [/\b(psx|ps1)\b/i, 'PSX'],
    [/\b(psvita|vita)\b/i, 'PS VITA'],
    [/\b(psp)\b/i, 'PSP'],
    [/\b(switch\s*2)\b/i, 'NS2'],
    [/\b(switch)\b/i, 'NS'],
    [/\b(wii\s*u)\b/i, 'WIIU'],
    [/\b(wii)\b/i, 'WII'],
    [/\b(3ds)\b/i, '3DS'],
    [/\b(nds)\b/i, 'NDS'],
    [/\b(xsx|series\s*x)\b/i, 'XS'],
    [/\b(xone|xbox\s*one)\b/i, 'XONE'],
    [/\b(x360|xbox\s*360)\b/i, 'X360'],
    [/\b(pc|deck|steam\s*deck)\b/i, 'PC'],
    [/\b(oculus|vr)\b/i, 'PS4'],
  ];
  for (const [re, abbr] of checks) {
    if (re.test(line)) return abbr;
  }
  return null;
}

interface ParsedRun {
  platformAbbr: string | null;
  status: PlaylogStatus;
  startedDate: string | null;
  finishedDate: string | null;
}

function parsePlaylogRuns(
  listName: string,
  desc: string,
  defaultPlatAbbr: string | null
): ParsedRun[] {
  const baseStatus: PlaylogStatus =
    listName === 'Done'
      ? /platino|platineado|100%/i.test(desc)
        ? 'mastered'
        : 'completed'
      : listName === 'In progress'
      ? 'playing'
      : listName === 'Abandoned'
      ? 'dropped'
      : 'to_play';

  const lines = desc
    .split(/\r?\n/)
    .map((l) => l.replace(/\*\*/g, '').trim())
    .filter(Boolean);

  // Extract structured events from description lines
  const events: Array<{
    kind: 'start' | 'finish' | 'platino';
    platformAbbr: string | null;
    date: string | null;
    isDlc: boolean;
  }> = [];

  for (const line of lines) {
    const plat = detectPlatformAbbrInLine(line);
    const date = parseSpanishOrNumericDate(line);
    const isDlc = /\b(dlc|integrade|separate ways|balada)\b/i.test(line);

    if (/empezado/i.test(line)) {
      events.push({ kind: 'start', platformAbbr: plat, date, isDlc });
    } else if (/platino|platineado/i.test(line)) {
      events.push({ kind: 'platino', platformAbbr: plat, date, isDlc });
    } else if (/terminado|completado/i.test(line)) {
      events.push({ kind: 'finish', platformAbbr: plat, date, isDlc });
    }
  }

  if (events.length === 0) {
    return [
      {
        platformAbbr: defaultPlatAbbr,
        status: baseStatus,
        startedDate: null,
        finishedDate: null,
      },
    ];
  }

  // Group events into runs by platform (or keep unified if platform isn't specified per-line)
  const distinctPlatforms = new Set(events.map((e) => e.platformAbbr).filter(Boolean));
  if (distinctPlatforms.size <= 1) {
    const plat = Array.from(distinctPlatforms)[0] ?? defaultPlatAbbr;
    const starts = events.filter((e) => e.kind === 'start' && e.date).map((e) => e.date!);
    const finishes = events
      .filter((e) => (e.kind === 'finish' || e.kind === 'platino') && e.date)
      .map((e) => e.date!);
    starts.sort();
    finishes.sort();
    return [
      {
        platformAbbr: plat,
        status: baseStatus,
        startedDate: starts[0] ?? null,
        finishedDate: finishes[finishes.length - 1] ?? null,
      },
    ];
  }

  // Multiple distinct platforms mentioned in description -> split into separate playthrough rows!
  const runsByPlat = new Map<string, ParsedRun>();
  for (const ev of events) {
    const plat = ev.platformAbbr ?? defaultPlatAbbr ?? 'UNKNOWN';
    if (!runsByPlat.has(plat)) {
      runsByPlat.set(plat, {
        platformAbbr: plat === 'UNKNOWN' ? null : plat,
        status: baseStatus,
        startedDate: null,
        finishedDate: null,
      });
    }
    const run = runsByPlat.get(plat)!;
    if (ev.kind === 'start' && ev.date) {
      if (!run.startedDate || ev.date < run.startedDate) run.startedDate = ev.date;
    } else if (ev.kind === 'platino') {
      run.status = 'mastered';
      if (ev.date && (!run.finishedDate || ev.date > run.finishedDate)) {
        run.finishedDate = ev.date;
      }
    } else if (ev.kind === 'finish') {
      if (run.status !== 'mastered') run.status = 'completed';
      if (ev.date && (!run.finishedDate || ev.date > run.finishedDate)) {
        run.finishedDate = ev.date;
      }
    }
  }

  // If a platform only had a start event in an In progress / Done card without finish, keep its status accurate
  for (const run of runsByPlat.values()) {
    if (!run.finishedDate && run.startedDate && listName === 'In progress') {
      run.status = 'playing';
    }
  }

  return Array.from(runsByPlat.values());
}

function detectPcStoreNames(desc: string): string[] {
  const found: string[] = [];
  const low = desc.toLowerCase();
  if (/\bsteam\b/i.test(low)) found.push('Steam');
  if (/\bepic\b/i.test(low)) found.push('Epic Games Store');
  if (/\bgog\b/i.test(low)) found.push('GOG');
  if (/\bubisoft\b|\buplay\b/i.test(low)) found.push('Ubisoft Connect');
  if (/\borigin\b|\bea app\b/i.test(low)) found.push('EA App / Origin');
  if (/\bprime\b/i.test(low)) found.push('Prime Gaming');
  if (/\bms store\b|\bmicrosoft\b/i.test(low)) found.push('Xbox / MS Store');
  if (/\bitch\b/i.test(low)) found.push('itch.io');
  return found;
}

async function run() {
  if (!fs.existsSync(TRELLO_JSON_PATH)) {
    throw new Error(`Trello export not found at ${TRELLO_JSON_PATH}`);
  }

  const trello = JSON.parse(fs.readFileSync(TRELLO_JSON_PATH, 'utf8')) as TrelloExport;
  const listById = Object.fromEntries(trello.lists.map((l) => [l.id, l.name]));
  const labelById = Object.fromEntries(trello.labels.map((l) => [l.id, l.name]));

  const db = await getDb();
  const [owner] = await db.select().from(schema.users).where(eq(schema.users.id, 1));
  const userId = owner?.id ?? 1;

  // 1. Ensure digital & PC storefronts exist in stores table
  const digitalStores = [
    { name: 'Steam', websiteUrl: 'https://store.steampowered.com/' },
    { name: 'Epic Games Store', websiteUrl: 'https://store.epicgames.com/' },
    { name: 'GOG', websiteUrl: 'https://www.gog.com/' },
    { name: 'Ubisoft Connect', websiteUrl: 'https://ubisoftconnect.com/' },
    { name: 'Prime Gaming', websiteUrl: 'https://gaming.amazon.com/' },
    { name: 'EA App / Origin', websiteUrl: 'https://www.ea.com/ea-app' },
    { name: 'itch.io', websiteUrl: 'https://itch.io/' },
    { name: 'PlayStation Store (PSN)', websiteUrl: 'https://store.playstation.com/' },
    { name: 'Nintendo eShop', websiteUrl: 'https://www.nintendo.com/' },
    { name: 'Xbox / MS Store', websiteUrl: 'https://www.xbox.com/' },
  ];

  let existingStores = await db.select().from(schema.stores);
  const storeByLower = new Map(existingStores.map((s) => [s.name.toLowerCase(), s]));
  for (const ds of digitalStores) {
    if (!storeByLower.has(ds.name.toLowerCase())) {
      const [inserted] = await db
        .insert(schema.stores)
        .values({ name: ds.name, websiteUrl: ds.websiteUrl })
        .returning();
      storeByLower.set(ds.name.toLowerCase(), inserted);
    }
  }

  // 2. Load platforms & games
  const [allPlatforms, allGames, existingEntries, existingPlaylogs] = await Promise.all([
    db.select().from(schema.platforms),
    db.select().from(schema.games),
    db.select().from(schema.gameEntries).where(eq(schema.gameEntries.userId, userId)),
    db.select().from(schema.gamePlaylogs).where(eq(schema.gamePlaylogs.userId, userId)),
  ]);

  const platByAbbr = new Map(allPlatforms.map((p) => [p.abbreviation.toUpperCase(), p]));
  const gameById = new Map(allGames.map((g) => [g.id, g]));
  const exactGameMap = new Map<string, typeof schema.games.$inferSelect>();
  const normGameMap = new Map<string, typeof schema.games.$inferSelect>();
  const compactGameMap = new Map<string, typeof schema.games.$inferSelect>();

  for (const g of allGames) {
    exactGameMap.set(g.title.trim().toLowerCase(), g);
    const n = norm(g.title);
    const c = compact(g.title);
    if (!normGameMap.has(n)) normGameMap.set(n, g);
    if (!compactGameMap.has(c)) compactGameMap.set(c, g);
  }

  // Track existing entries & playlogs to guarantee idempotency
  const entryKeySet = new Set(
    existingEntries.map(
      (e) =>
        `${e.gameId}|${e.platformId ?? ''}|${e.ownershipType ?? 'physical'}|${e.storeId ?? ''}`
    )
  );
  const playlogKeySet = new Set(
    existingPlaylogs.map(
      (p) =>
        `${p.gameId}|${p.platformId ?? ''}|${p.status}|${p.startedDate ?? ''}|${p.finishedDate ?? ''}`
    )
  );

  let createdCatalogGames = 0;
  let createdDigitalCopies = 0;
  let createdPlaylogs = 0;
  let skippedCards = 0;

  for (const card of trello.cards) {
    const rawName = card.name.trim();
    const lowName = rawName.toLowerCase();
    if (SKIPPED_TITLES.has(lowName)) {
      skippedCards++;
      continue;
    }

    const listName = listById[card.idList] ?? 'Backlog';
    const labels = (card.idLabels ?? []).map((id) => labelById[id] ?? id);
    const platformAbbrs = labels
      .filter((l) => !SPECIAL_TRELLO_LABELS.has(l))
      .map((l) => TRELLO_LABEL_TO_PLATFORM_ABBR[l])
      .filter(Boolean);
    const primaryPlatAbbr = platformAbbrs[0] ?? null;
    const primaryPlatform = primaryPlatAbbr ? platByAbbr.get(primaryPlatAbbr.toUpperCase()) : null;

    // Resolve game(s)
    const explicit = EXPLICIT_TITLE_TO_GAME_ID[lowName];
    let targetGameIds: number[] = [];
    let dlcComment: string | null = explicit?.dlcComment ?? null;

    if (explicit && explicit.gameId > 0) {
      targetGameIds = [explicit.gameId, ...(explicit.extraGameIds ?? [])];
    } else {
      const cleanName = rawName.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
      const matched =
        exactGameMap.get(lowName) ??
        exactGameMap.get(cleanName.toLowerCase()) ??
        normGameMap.get(norm(rawName)) ??
        compactGameMap.get(compact(rawName));

      if (matched) {
        targetGameIds = [matched.id];
      } else {
        // Create new catalog game entry (with GBA override for Kingdom Hearts: Chain of Memories)
        const origPlatId =
          lowName === 'kingdom hearts: chain of memories'
            ? platByAbbr.get('GBA')?.id ?? primaryPlatform?.id ?? null
            : primaryPlatform?.id ?? null;

        const [created] = await db
          .insert(schema.games)
          .values({
            title: rawName,
            localizedTitles: { es: rawName, en: rawName },
            originalPlatformId: origPlatId,
            isPrivate: false,
          })
          .returning();

        exactGameMap.set(lowName, created);
        normGameMap.set(norm(rawName), created);
        compactGameMap.set(compact(rawName), created);
        gameById.set(created.id, created);
        targetGameIds = [created.id];
        createdCatalogGames++;
      }
    }

    const primaryGameId = targetGameIds[0];
    const desc = (card.desc ?? '').trim();

    // 3. Create DIGITAL / SUBSCRIPTION game_entries ONLY (NEVER physical!)
    const hasPlus =
      labels.includes('Plus') ||
      /playstation\s*plus/i.test(desc) ||
      Boolean(explicit?.addPsnPlus);
    const hasGamepass = labels.includes('Gamepass');
    const hasPsn = labels.includes('PSN');
    const hasPc = labels.includes('PC');

    const insertDigitalEntryIfMissing = async (
      gameId: number,
      platformId: number | null,
      ownershipType: OwnershipType,
      storeId: number | null,
      notes: string | null
    ) => {
      const key = `${gameId}|${platformId ?? ''}|${ownershipType}|${storeId ?? ''}`;
      if (entryKeySet.has(key)) return;
      entryKeySet.add(key);
      await db.insert(schema.gameEntries).values({
        userId,
        gameId,
        platformId,
        ownershipType,
        storeId,
        notes,
        isSpecialEdition: false,
        isFamilyShared: false,
      });
      createdDigitalCopies++;
    };

    if (hasPlus) {
      const psPlat =
        platformAbbrs.find((a) => ['PS5', 'PS4', 'PS3', 'PS VITA'].includes(a)) ?? 'PS4';
      const platObj = platByAbbr.get(psPlat) ?? primaryPlatform;
      const psnStore = storeByLower.get('playstation store (psn)') ?? null;
      await insertDigitalEntryIfMissing(
        primaryGameId,
        platObj?.id ?? null,
        'subscription',
        psnStore?.id ?? null,
        'PS Plus'
      );
    }

    if (hasGamepass) {
      const xboxPlat =
        platformAbbrs.find((a) => ['XS', 'XONE', 'PC'].includes(a)) ?? 'XONE';
      const platObj = platByAbbr.get(xboxPlat) ?? primaryPlatform;
      const msStore = storeByLower.get('xbox / ms store') ?? null;
      await insertDigitalEntryIfMissing(
        primaryGameId,
        platObj?.id ?? null,
        'subscription',
        msStore?.id ?? null,
        'Game Pass'
      );
    }

    if (hasPsn) {
      const psPlat =
        platformAbbrs.find((a) => ['PS5', 'PS4', 'PS3', 'PS VITA', 'PSP'].includes(a)) ?? 'PS4';
      const platObj = platByAbbr.get(psPlat) ?? primaryPlatform;
      const psnStore = storeByLower.get('playstation store (psn)') ?? null;
      await insertDigitalEntryIfMissing(
        primaryGameId,
        platObj?.id ?? null,
        'digital',
        psnStore?.id ?? null,
        'PSN Digital'
      );
    }

    if (hasPc) {
      const pcPlat = platByAbbr.get('PC') ?? null;
      const pcStoreNames = detectPcStoreNames(desc);
      if (pcStoreNames.length > 0) {
        for (const sName of pcStoreNames) {
          const stObj = storeByLower.get(sName.toLowerCase()) ?? null;
          await insertDigitalEntryIfMissing(
            primaryGameId,
            pcPlat?.id ?? null,
            'digital',
            stObj?.id ?? null,
            `PC (${sName})`
          );
        }
      } else {
        await insertDigitalEntryIfMissing(
          primaryGameId,
          pcPlat?.id ?? null,
          'digital',
          null,
          'PC Digital'
        );
      }
    }

    // 4. Create game_playlogs (splitting multi-platform runs when desc has multiple runs)
    const runs = parsePlaylogRuns(listName, desc, primaryPlatAbbr);
    const fullComments = [dlcComment, desc].filter(Boolean).join('\n\n') || null;

    for (const gid of targetGameIds) {
      for (const r of runs) {
        const platId = r.platformAbbr
          ? platByAbbr.get(r.platformAbbr.toUpperCase())?.id ?? primaryPlatform?.id ?? null
          : primaryPlatform?.id ?? null;

        const key = `${gid}|${platId ?? ''}|${r.status}|${r.startedDate ?? ''}|${r.finishedDate ?? ''}`;
        if (playlogKeySet.has(key)) continue;
        playlogKeySet.add(key);

        await db.insert(schema.gamePlaylogs).values({
          userId,
          gameId: gid,
          platformId: platId,
          status: r.status,
          startedDate: r.startedDate,
          finishedDate: r.finishedDate,
          comments: fullComments,
        });
        createdPlaylogs++;
      }
    }
  }

  // Reset PostgreSQL sequences
  const pglite = await getPgliteClient();
  if (pglite) {
    for (const t of ['games', 'stores', 'game_entries', 'game_playlogs']) {
      await pglite.exec(
        `SELECT setval(pg_get_serial_sequence('${t}', 'id'), COALESCE((SELECT MAX(id) FROM ${t}), 1), true);`
      );
    }
  }

  console.log('Trello Import Complete:', {
    totalCardsProcessed: trello.cards.length,
    skippedCards,
    createdCatalogGames,
    createdDigitalOrSubscriptionCopies: createdDigitalCopies,
    createdPlaylogs,
  });

  await closeDb();
}

run().catch((err) => {
  console.error('Trello import failed:', err);
  process.exit(1);
});
