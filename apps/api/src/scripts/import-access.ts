import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { sql } from 'drizzle-orm';
import {
  CONDITION_TRANSLATIONS,
  MARKET_TRANSLATIONS,
  GENRE_EN_TRANSLATIONS,
} from '@videogames-db/shared';
import { getDb, getPgliteClient, closeDb } from '../db/client.js';
import * as schema from '../db/schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXPORT_DIR = path.resolve(__dirname, '../../data/access-export');

function readExportJson<T>(filename: string): T[] {
  const filePath = path.join(EXPORT_DIR, filename);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing exported JSON file: ${filePath}. Run npm run db:export-access first.`);
  }
  const raw = fs.readFileSync(filePath, 'utf-8');
  return JSON.parse(raw) as T[];
}

function cleanAccessHyperlink(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  // Access stores hyperlinks as "display#address#" or "#http://example.com/#"
  const parts = trimmed.split('#').filter((p) => p.trim().length > 0);
  const urlCandidate = parts.find((p) => p.startsWith('http://') || p.startsWith('https://')) ?? parts[0];
  return urlCandidate ? urlCandidate.trim() : null;
}

function cleanString(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  return s.length > 0 ? s : null;
}

function cleanPrice(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (Number.isNaN(num)) return null;
  return num.toFixed(2);
}

function normalizeLanguageCode(rawIdioma: string | null): string | null {
  if (!rawIdioma) return null;
  const lower = rawIdioma.toLowerCase();
  if (lower.includes('español') || lower.includes('castellano') || lower === 'es') return 'es';
  if (lower.includes('ingl') || lower === 'en') return 'en';
  if (lower.includes('japon') || lower === 'ja' || lower === 'jp') return 'ja';
  if (lower.includes('franc') || lower === 'fr') return 'fr';
  if (lower.includes('alem') || lower === 'de') return 'de';
  return lower.slice(0, 5);
}

async function batchInsert<T extends Record<string, unknown>>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  table: any,
  rows: T[],
  batchSize = 250
) {
  for (let i = 0; i < rows.length; i += batchSize) {
    const chunk = rows.slice(i, i + batchSize);
    if (chunk.length > 0) {
      await db.insert(table).values(chunk).onConflictDoNothing();
    }
  }
}

export async function runAccessImport(customDataDir?: string) {
  const db = await getDb(customDataDir);
  const pglite = await getPgliteClient();

  console.log('1. Seeding primary owner user account...');
  const passwordHash = await bcrypt.hash('collector123', 10);
  await db
    .insert(schema.users)
    .values({
      id: 1,
      email: 'collector@videogames.local',
      username: 'mmira',
      displayName: 'Coleccionista Principal',
      passwordHash,
      preferredLocale: 'es',
      hidePricesByDefault: false,
      isPublicProfile: true,
    })
    .onConflictDoNothing();

  const ownerUserId = 1;

  console.log('2. Importing Companies (Compañia)...');
  const companiesRaw = readExportJson<{ Id: number; Nombre: string; Web: string | null }>('companies.json');
  const companyIds = new Set<number>();
  const companyRows = companiesRaw.map((c) => {
    companyIds.add(c.Id);
    return {
      id: c.Id,
      name: cleanString(c.Nombre) ?? `Company #${c.Id}`,
      websiteUrl: cleanAccessHyperlink(c.Web),
    };
  });
  await batchInsert(db, schema.companies, companyRows);

  console.log('3. Importing Developers (Desarroladora)...');
  const developersRaw = readExportJson<{ Id: number; Nombre: string; Web: string | null }>('developers.json');
  const developerIds = new Set<number>();
  const developerRows = developersRaw.map((d) => {
    developerIds.add(d.Id);
    return {
      id: d.Id,
      name: cleanString(d.Nombre) ?? `Developer #${d.Id}`,
      websiteUrl: cleanAccessHyperlink(d.Web),
    };
  });
  await batchInsert(db, schema.developers, developerRows);

  console.log('4. Importing Platforms (Plataforma) with regional release dates...');
  const platformsRaw = readExportJson<{
    Id: number;
    Abreviatura: string;
    Nombre: string;
    idCompania: number | null;
    Lanzamiento: string | null;
    Generacion: number | null;
  }>('platforms.json');
  const platformIds = new Set<number>();
  const platformRows = platformsRaw.map((p) => {
    platformIds.add(p.Id);
    return {
      id: p.Id,
      abbreviation: cleanString(p.Abreviatura) ?? `P${p.Id}`,
      name: cleanString(p.Nombre) ?? `Platform #${p.Id}`,
      companyId: p.idCompania && companyIds.has(p.idCompania) ? p.idCompania : null,
      releaseDateJp: null,
      releaseDateUs: null,
      releaseDateEu: cleanString(p.Lanzamiento),
      generation: p.Generacion ?? null,
    };
  });
  await batchInsert(db, schema.platforms, platformRows);

  console.log('5. Importing Bilingual Genres (Generos)...');
  const genresRaw = readExportJson<{ Id: number; Abreviatura: string | null; Nombre: string | null }>('genres.json');
  const genreIds = new Set<number>();
  const genreRows = genresRaw.map((g) => {
    genreIds.add(g.Id);
    const code = cleanString(g.Abreviatura) ?? cleanString(g.Nombre) ?? `G${g.Id}`;
    const nameEs = cleanString(g.Nombre) ?? code;
    const nameEn = GENRE_EN_TRANSLATIONS[nameEs] ?? nameEs;
    return {
      id: g.Id,
      code,
      nameEs,
      nameEn,
    };
  });
  await batchInsert(db, schema.genres, genreRows);

  console.log('6. Importing Bilingual Conditions (Estado)...');
  const conditionsRaw = readExportJson<{ Id: number; Estado: string }>('conditions.json');
  const conditionIds = new Set<number>();
  const conditionRows = conditionsRaw.map((c) => {
    conditionIds.add(c.Id);
    const trans = CONDITION_TRANSLATIONS[c.Id];
    return {
      id: c.Id,
      nameEs: trans?.es ?? cleanString(c.Estado) ?? `Estado #${c.Id}`,
      nameEn: trans?.en ?? cleanString(c.Estado) ?? `Condition #${c.Id}`,
      gradeOrder: c.Id,
    };
  });
  await batchInsert(db, schema.conditions, conditionRows);

  console.log('7. Importing Bilingual Markets (Mercado)...');
  const marketsRaw = readExportJson<{ Id: number; Mercado: string }>('markets.json');
  const marketIds = new Set<number>();
  const marketRows = marketsRaw.map((m) => {
    marketIds.add(m.Id);
    const code = cleanString(m.Mercado) ?? `M${m.Id}`;
    const trans = MARKET_TRANSLATIONS[code];
    return {
      id: m.Id,
      code,
      nameEs: trans?.es ?? code,
      nameEn: trans?.en ?? code,
      regionGroup: trans?.regionGroup ?? 'EU',
    };
  });
  await batchInsert(db, schema.markets, marketRows);

  console.log('8. Importing Stores (Tienda)...');
  const storesRaw = readExportJson<{ Id: number; Nombre: string; Web: string | null }>('stores.json');
  const storeIds = new Set<number>();
  const storeRows = storesRaw.map((s) => {
    storeIds.add(s.Id);
    return {
      id: s.Id,
      name: cleanString(s.Nombre) ?? `Tienda #${s.Id}`,
      websiteUrl: cleanAccessHyperlink(s.Web),
    };
  });
  await batchInsert(db, schema.stores, storeRows);

  console.log('9. Importing Series (Serie)...');
  const seriesRaw = readExportJson<{
    Id: number;
    Nombre: string;
    Compania: number | null;
    Desarrolladora: number | null;
  }>('series.json');
  const seriesIds = new Set<number>();
  const seriesRows = seriesRaw.map((s) => {
    seriesIds.add(s.Id);
    const name = cleanString(s.Nombre) ?? `Serie #${s.Id}`;
    return {
      id: s.Id,
      name,
      localizedNames: { es: name, en: name },
      companyId: s.Compania && companyIds.has(s.Compania) ? s.Compania : null,
      developerId: s.Desarrolladora && developerIds.has(s.Desarrolladora) ? s.Desarrolladora : null,
    };
  });
  await batchInsert(db, schema.series, seriesRows);

  console.log('10. Importing Games Catalog (Videojuego)...');
  const gamesRaw = readExportJson<{
    Id: number;
    Nombre: string;
    Diminutivo: string | null;
    PlataformaOrig: number | null;
    Genero: number | null;
    Lanzamiento: string | null;
    Compania: number | null;
    Desarrolladora: number | null;
    Serie: number | null;
  }>('games.json');
  const existingGames = await db
    .select({ id: schema.games.id, title: schema.games.title })
    .from(schema.games);
  const existingGameTitleById = new Map(
    existingGames.map((g) => [g.id, g.title.trim().toLowerCase()])
  );
  const existingGameIdByTitle = new Map(
    existingGames.map((g) => [g.title.trim().toLowerCase(), g.id])
  );
  let nextGameId = existingGames.reduce((max, g) => Math.max(max, g.id), 0) + 1;

  const accessGameIdMap = new Map<number, number>();
  const gameRows: Array<typeof schema.games.$inferInsert> = [];
  for (const g of gamesRaw) {
    const title = cleanString(g.Nombre) ?? `Videojuego #${g.Id}`;
    const titleKey = title.toLowerCase();
    const shortCode = cleanString(g.Diminutivo);

    let targetId = g.Id;
    let shouldInsert = true;
    const existingTitleAtId = existingGameTitleById.get(g.Id);
    if (existingTitleAtId !== undefined) {
      if (existingTitleAtId === titleKey) {
        shouldInsert = false;
      } else if (existingGameIdByTitle.has(titleKey)) {
        targetId = existingGameIdByTitle.get(titleKey)!;
        shouldInsert = false;
      } else {
        targetId = nextGameId++;
      }
    } else if (existingGameIdByTitle.has(titleKey)) {
      targetId = existingGameIdByTitle.get(titleKey)!;
      shouldInsert = false;
    }

    accessGameIdMap.set(g.Id, targetId);
    if (shouldInsert) {
      existingGameTitleById.set(targetId, titleKey);
      existingGameIdByTitle.set(titleKey, targetId);
      gameRows.push({
        id: targetId,
        title,
        localizedTitles: {
          es: title,
          en: title,
          ...(shortCode ? { aliases: [shortCode] } : {}),
        },
        shortCode,
        originalPlatformId: g.PlataformaOrig && platformIds.has(g.PlataformaOrig) ? g.PlataformaOrig : null,
        genreId: g.Genero && genreIds.has(g.Genero) ? g.Genero : null,
        releaseDateJp: null,
        releaseDateUs: null,
        releaseDateEu: cleanString(g.Lanzamiento),
        companyId: g.Compania && companyIds.has(g.Compania) ? g.Compania : null,
        developerId: g.Desarrolladora && developerIds.has(g.Desarrolladora) ? g.Desarrolladora : null,
        seriesId: g.Serie && seriesIds.has(g.Serie) ? g.Serie : null,
        isPrivate: false,
      });
    }
  }
  await batchInsert(db, schema.games, gameRows);

  console.log('11. Importing NFC Figure Types & Series (TiposFiguraNFC, SerieFiguraNFC)...');
  const nfcTypesRaw = readExportJson<{ Id: number; Nombre: string; Compania: number | null }>('nfc_figure_types.json');
  const nfcTypeIds = new Set<number>();
  await batchInsert(
    db,
    schema.nfcFigureTypes,
    nfcTypesRaw.map((t) => {
      nfcTypeIds.add(t.Id);
      return {
        id: t.Id,
        name: cleanString(t.Nombre) ?? `NFC Type #${t.Id}`,
        companyId: t.Compania && companyIds.has(t.Compania) ? t.Compania : null,
      };
    })
  );

  const nfcSeriesRaw = readExportJson<{
    Id: number;
    Nombre: string;
    Tipo: number | null;
    Compania: number | null;
  }>('nfc_figure_series.json');
  const nfcSeriesIds = new Set<number>();
  await batchInsert(
    db,
    schema.nfcFigureSeries,
    nfcSeriesRaw.map((s) => {
      nfcSeriesIds.add(s.Id);
      return {
        id: s.Id,
        name: cleanString(s.Nombre) ?? `NFC Series #${s.Id}`,
        typeId: s.Tipo && nfcTypeIds.has(s.Tipo) ? s.Tipo : null,
        companyId: s.Compania && companyIds.has(s.Compania) ? s.Compania : null,
      };
    })
  );

  console.log('12. Importing Category 1: Game Entries (EntradaVideojuego)...');
  const gameEntriesRaw = readExportJson<{
    Id: number;
    Videojuego: number;
    Plataforma: number | null;
    Fecha: string | null;
    Precio: number | null;
    Tienda: number | null;
    Mercado: number | null;
    EdicionEspecial: boolean | null;
    Familia: boolean | null;
    Descripcion: string | null;
    Estado: number | null;
  }>('game_entries.json');
  const existingEntries = await db
    .select({ id: schema.gameEntries.id, gameId: schema.gameEntries.gameId })
    .from(schema.gameEntries);
  const existingEntryGameById = new Map(existingEntries.map((e) => [e.id, e.gameId]));
  let nextEntryId = existingEntries.reduce((max, e) => Math.max(max, e.id), 0) + 1;

  const entryRows: Array<typeof schema.gameEntries.$inferInsert> = [];
  for (const e of gameEntriesRaw) {
    const mappedGameId = accessGameIdMap.get(e.Videojuego);
    if (!mappedGameId) continue;

    const existingGameAtId = existingEntryGameById.get(e.Id);
    let targetEntryId = e.Id;
    if (existingGameAtId !== undefined) {
      if (existingGameAtId === mappedGameId) {
        continue; // Already imported
      }
      targetEntryId = nextEntryId++;
    }
    existingEntryGameById.set(targetEntryId, mappedGameId);
    entryRows.push({
      id: targetEntryId,
      userId: ownerUserId,
      gameId: mappedGameId,
      platformId: e.Plataforma && platformIds.has(e.Plataforma) ? e.Plataforma : null,
      purchaseDate: cleanString(e.Fecha),
      price: cleanPrice(e.Precio),
      storeId: e.Tienda && storeIds.has(e.Tienda) ? e.Tienda : null,
      marketId: e.Mercado && marketIds.has(e.Mercado) ? e.Mercado : null,
      isSpecialEdition: Boolean(e.EdicionEspecial),
      isFamilyShared: Boolean(e.Familia),
      conditionId: e.Estado && conditionIds.has(e.Estado) ? e.Estado : null,
      notes: cleanString(e.Descripcion),
    });
  }
  await batchInsert(db, schema.gameEntries, entryRows);

  console.log('13. Importing Category 2: Platform Entries (EntradaPlataforma)...');
  const platformEntriesRaw = readExportJson<{
    Id: number;
    Plataforma: number | null;
    Fecha: string | null;
    Precio: number | null;
    Tienda: number | null;
    Descripcion: string | null;
    Estado: number | null;
  }>('platform_entries.json');
  await batchInsert(
    db,
    schema.platformEntries,
    platformEntriesRaw.map((e) => ({
      id: e.Id,
      userId: ownerUserId,
      platformId: e.Plataforma && platformIds.has(e.Plataforma) ? e.Plataforma : null,
      purchaseDate: cleanString(e.Fecha),
      price: cleanPrice(e.Precio),
      storeId: e.Tienda && storeIds.has(e.Tienda) ? e.Tienda : null,
      conditionId: e.Estado && conditionIds.has(e.Estado) ? e.Estado : null,
      notes: cleanString(e.Descripcion),
    }))
  );

  console.log('14. Importing Category 3: Controllers (Mandos)...');
  const controllersRaw = readExportJson<{
    Id: number;
    Plataforma: number | null;
    'Incluido con consola': boolean | null;
    Descripcion: string | null;
    Fecha: string | null;
    Precio: number | null;
    Tienda: number | null;
    Estado: number | null;
  }>('controller_entries.json');
  await batchInsert(
    db,
    schema.controllerEntries,
    controllersRaw.map((e) => ({
      id: e.Id,
      userId: ownerUserId,
      platformId: e.Plataforma && platformIds.has(e.Plataforma) ? e.Plataforma : null,
      includedWithConsole: Boolean(e['Incluido con consola']),
      description: cleanString(e.Descripcion),
      purchaseDate: cleanString(e.Fecha),
      price: cleanPrice(e.Precio),
      storeId: e.Tienda && storeIds.has(e.Tienda) ? e.Tienda : null,
      conditionId: e.Estado && conditionIds.has(e.Estado) ? e.Estado : null,
    }))
  );

  console.log('15. Importing Category 4: Accessories (Accesorios)...');
  const accessoriesRaw = readExportJson<{
    Id: number;
    Descripcion: string | null;
    Plataforma: number | null;
    'Incluido con consola': boolean | null;
    Fecha: string | null;
    Precio: number | null;
    Tienda: number | null;
    Estado: number | null;
    Detalles: string | null;
  }>('accessory_entries.json');
  await batchInsert(
    db,
    schema.accessoryEntries,
    accessoriesRaw.map((e) => ({
      id: e.Id,
      userId: ownerUserId,
      platformId: e.Plataforma && platformIds.has(e.Plataforma) ? e.Plataforma : null,
      includedWithConsole: Boolean(e['Incluido con consola']),
      description: cleanString(e.Descripcion),
      purchaseDate: cleanString(e.Fecha),
      price: cleanPrice(e.Precio),
      storeId: e.Tienda && storeIds.has(e.Tienda) ? e.Tienda : null,
      conditionId: e.Estado && conditionIds.has(e.Estado) ? e.Estado : null,
      details: cleanString(e.Detalles),
    }))
  );

  console.log('16. Importing Category 5: Emulation Consoles (ConsolaEmuladora)...');
  const emuRaw = readExportJson<{
    Id: number;
    Nombre: string;
    'Fecha compra': string | null;
    Precio: number | null;
    Tienda: number | null;
  }>('emulation_console_entries.json');
  await batchInsert(
    db,
    schema.emulationConsoleEntries,
    emuRaw.map((e) => ({
      id: e.Id,
      userId: ownerUserId,
      name: cleanString(e.Nombre) ?? `Consola Emuladora #${e.Id}`,
      purchaseDate: cleanString(e['Fecha compra']),
      price: cleanPrice(e.Precio),
      storeId: e.Tienda && storeIds.has(e.Tienda) ? e.Tienda : null,
    }))
  );

  console.log('17. Importing Category 6: NFC Figures (Figura NFC)...');
  const nfcEntriesRaw = readExportJson<{
    Id: number;
    Tipo: number | null;
    Nombre: string;
    Serie: number | null;
    Juego: number | null;
    Fecha: string | null;
    Precio: number | null;
    Tienda: number | null;
    Familia: boolean | null;
    Detalles: string | null;
  }>('nfc_figure_entries.json');
  await batchInsert(
    db,
    schema.nfcFigureEntries,
    nfcEntriesRaw.map((e) => ({
      id: e.Id,
      userId: ownerUserId,
      typeId: e.Tipo && nfcTypeIds.has(e.Tipo) ? e.Tipo : null,
      name: cleanString(e.Nombre) ?? `Figura NFC #${e.Id}`,
      seriesId: e.Serie && nfcSeriesIds.has(e.Serie) ? e.Serie : null,
      gameId: e.Juego ? accessGameIdMap.get(e.Juego) ?? null : null,
      purchaseDate: cleanString(e.Fecha),
      price: cleanPrice(e.Precio),
      storeId: e.Tienda && storeIds.has(e.Tienda) ? e.Tienda : null,
      isFamilyShared: Boolean(e.Familia),
      details: cleanString(e.Detalles),
    }))
  );

  console.log('18. Importing Category 7: Steelbooks...');
  const steelbooksRaw = readExportJson<{
    Id: number;
    Juego: number | null;
    Plataforma: number | null;
    Fecha: string | null;
    Precio: number | null;
    Tienda: number | null;
    Detalles: string | null;
    ConJuego: boolean | null;
  }>('steelbook_entries.json');
  await batchInsert(
    db,
    schema.steelbookEntries,
    steelbooksRaw.map((e) => ({
      id: e.Id,
      userId: ownerUserId,
      gameId: e.Juego ? accessGameIdMap.get(e.Juego) ?? null : null,
      platformId: e.Plataforma && platformIds.has(e.Plataforma) ? e.Plataforma : null,
      purchaseDate: cleanString(e.Fecha),
      price: cleanPrice(e.Precio),
      storeId: e.Tienda && storeIds.has(e.Tienda) ? e.Tienda : null,
      includedWithGame: Boolean(e.ConJuego),
      details: cleanString(e.Detalles),
    }))
  );

  console.log('19. Importing Category 8: Strategy Guides (Guia)...');
  const guidesRaw = readExportJson<{
    Id: number;
    Juego: number | null;
    Idioma: string | null;
    Fecha: string | null;
    Precio: number | null;
    Tienda: number | null;
    Detalles: string | null;
  }>('guide_entries.json');
  await batchInsert(
    db,
    schema.guideEntries,
    guidesRaw.map((e) => {
      const langRaw = cleanString(e.Idioma);
      return {
        id: e.Id,
        userId: ownerUserId,
        gameId: e.Juego ? accessGameIdMap.get(e.Juego) ?? null : null,
        languageRaw: langRaw,
        languageCode: normalizeLanguageCode(langRaw),
        purchaseDate: cleanString(e.Fecha),
        price: cleanPrice(e.Precio),
        storeId: e.Tienda && storeIds.has(e.Tienda) ? e.Tienda : null,
        details: cleanString(e.Detalles),
      };
    })
  );

  console.log('20. Importing Category 9: Artbooks (Libro de Arte)...');
  const artbooksRaw = readExportJson<{
    Id: number;
    'Título': string;
    Juego: number | null;
    Fecha: string | null;
    Precio: number | null;
    Tienda: number | null;
    Detalles: string | null;
  }>('artbook_entries.json');
  await batchInsert(
    db,
    schema.artbookEntries,
    artbooksRaw.map((e) => ({
      id: e.Id,
      userId: ownerUserId,
      title: cleanString(e['Título']) ?? `Libro de Arte #${e.Id}`,
      gameId: e.Juego ? accessGameIdMap.get(e.Juego) ?? null : null,
      purchaseDate: cleanString(e.Fecha),
      price: cleanPrice(e.Precio),
      storeId: e.Tienda && storeIds.has(e.Tienda) ? e.Tienda : null,
      details: cleanString(e.Detalles),
    }))
  );

  // Sync PostgreSQL SERIAL sequences so future inserts get MAX(id) + 1
  if (pglite) {
    const seqTables = [
      'users',
      'companies',
      'developers',
      'platforms',
      'genres',
      'conditions',
      'markets',
      'stores',
      'series',
      'games',
      'nfc_figure_types',
      'nfc_figure_series',
      'game_entries',
      'platform_entries',
      'controller_entries',
      'accessory_entries',
      'emulation_console_entries',
      'nfc_figure_entries',
      'steelbook_entries',
      'guide_entries',
      'artbook_entries',
    ];
    for (const tbl of seqTables) {
      await pglite.exec(
        `SELECT setval(pg_get_serial_sequence('${tbl}', 'id'), COALESCE((SELECT MAX(id) FROM ${tbl}), 1), true);`
      );
    }
  }

  const [{ count: gamesCount }] = await db.select({ count: sql<number>`count(*)::int` }).from(schema.games);
  const [{ count: gameEntriesCount }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.gameEntries);

  console.log(`Migration Complete: ${gamesCount} catalog games, ${gameEntriesCount} game entries imported.`);
  return {
    gamesCount,
    gameEntriesCount,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runAccessImport()
    .then(async (res) => {
      console.log('Result:', res);
      await closeDb();
    })
    .catch(async (err) => {
      console.error('Migration error:', err);
      await closeDb();
      process.exit(1);
    });
}
