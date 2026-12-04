import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { getDb, closeDb } from '../db/client.js';
import * as schema from '../db/schema.js';
import { resolveEffectiveGame } from '../routes/catalog.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../../data/access-sync-out');

function writeJson(filename: string, data: unknown) {
  fs.writeFileSync(path.join(OUT_DIR, filename), JSON.stringify(data, null, 2), 'utf-8');
}

export async function runExportToAccess(options?: {
  customDataDir?: string;
  includeDigital?: boolean;
}) {
  const includeDigital = options?.includeDigital ?? process.argv.includes('--include-digital');
  const db = await getDb(options?.customDataDir);

  fs.mkdirSync(OUT_DIR, { recursive: true });

  console.log('Exporting PostgreSQL/PGlite state for Access reverse-sync...');

  const [
    companies,
    developers,
    platforms,
    genres,
    stores,
    series,
    games,
    userOverrides,
    nfcTypes,
    nfcSeries,
    gameEntries,
    platformEntries,
    controllerEntries,
    accessoryEntries,
    emulationEntries,
    nfcEntries,
    steelbooks,
    guides,
    artbooks,
  ] = await Promise.all([
    db.select().from(schema.companies),
    db.select().from(schema.developers),
    db.select().from(schema.platforms),
    db.select().from(schema.genres),
    db.select().from(schema.stores),
    db.select().from(schema.series),
    db.select().from(schema.games),
    db.select().from(schema.userGameOverrides).where(eq(schema.userGameOverrides.userId, 1)),
    db.select().from(schema.nfcFigureTypes),
    db.select().from(schema.nfcFigureSeries),
    db.select().from(schema.gameEntries),
    db.select().from(schema.platformEntries),
    db.select().from(schema.controllerEntries),
    db.select().from(schema.accessoryEntries),
    db.select().from(schema.emulationConsoleEntries),
    db.select().from(schema.nfcFigureEntries),
    db.select().from(schema.steelbookEntries),
    db.select().from(schema.guideEntries),
    db.select().from(schema.artbookEntries),
  ]);

  writeJson(
    'companies.json',
    companies.map((c) => ({
      Id: c.id,
      Nombre: c.name,
      Web: c.websiteUrl ?? null,
    }))
  );

  writeJson(
    'developers.json',
    developers.map((d) => ({
      Id: d.id,
      Nombre: d.name,
      Web: d.websiteUrl ?? null,
    }))
  );

  writeJson(
    'platforms.json',
    platforms.map((p) => ({
      Id: p.id,
      Abreviatura: p.abbreviation,
      Nombre: p.name,
      idCompania: p.companyId ?? null,
      Lanzamiento: p.releaseDateEu ?? p.releaseDateUs ?? p.releaseDateJp ?? null,
      Generacion: p.generation ?? null,
    }))
  );

  writeJson(
    'genres.json',
    genres.map((g) => ({
      Id: g.id,
      Abreviatura: g.code,
      Nombre: g.nameEs,
    }))
  );

  writeJson(
    'stores.json',
    stores.map((s) => ({
      Id: s.id,
      Nombre: s.name,
      Web: s.websiteUrl ?? null,
    }))
  );

  writeJson(
    'series.json',
    series.map((s) => ({
      Id: s.id,
      Nombre: s.name,
      Compania: s.companyId ?? null,
      Desarrolladora: s.developerId ?? null,
    }))
  );

  const overrideByGameId = new Map(userOverrides.map((o) => [o.gameId, o]));
  const effectiveGames = games.map((g) =>
    resolveEffectiveGame(g, overrideByGameId.get(g.id), 'es')
  );

  writeJson(
    'games.json',
    effectiveGames.map((g) => ({
      Id: g.id,
      Nombre: g.localizedTitles?.es ?? g.title,
      Diminutivo: g.shortCode ?? null,
      PlataformaOrig: g.originalPlatformId ?? null,
      Genero: g.genreId ?? null,
      Lanzamiento: g.releaseDateEu ?? g.releaseDateUs ?? g.releaseDateJp ?? null,
      Compania: g.companyId ?? null,
      Desarrolladora: g.developerId ?? null,
      Serie: g.seriesId ?? null,
    }))
  );

  writeJson(
    'nfc_figure_types.json',
    nfcTypes.map((nt) => ({
      Id: nt.id,
      Nombre: nt.name,
      Compania: nt.companyId ?? null,
    }))
  );

  writeJson(
    'nfc_figure_series.json',
    nfcSeries.map((ns) => ({
      Id: ns.id,
      Nombre: ns.name,
      Tipo: ns.typeId ?? null,
      Compania: ns.companyId ?? null,
    }))
  );

  const filteredGameEntries = includeDigital
    ? gameEntries
    : gameEntries.filter((e) => (e.ownershipType ?? 'physical') === 'physical');
  const skippedNonPhysicalCount = gameEntries.length - filteredGameEntries.length;

  writeJson(
    'game_entries.json',
    filteredGameEntries.map((e) => ({
      Id: e.id,
      Videojuego: e.gameId,
      Plataforma: e.platformId ?? null,
      Fecha: e.purchaseDate ?? null,
      Precio: e.price !== null ? Number(e.price) : null,
      Tienda: e.storeId ?? null,
      Mercado: e.marketId ?? null,
      EdicionEspecial: Boolean(e.isSpecialEdition),
      Familia: Boolean(e.isFamilyShared),
      Descripcion: e.notes ?? null,
      Estado: e.conditionId ?? null,
    }))
  );

  writeJson(
    'platform_entries.json',
    platformEntries.map((e) => ({
      Id: e.id,
      Plataforma: e.platformId ?? null,
      Fecha: e.purchaseDate ?? null,
      Precio: e.price !== null ? Number(e.price) : null,
      Tienda: e.storeId ?? null,
      Descripcion: e.notes ?? null,
      Estado: e.conditionId ?? null,
    }))
  );

  writeJson(
    'controller_entries.json',
    controllerEntries.map((e) => ({
      Id: e.id,
      Plataforma: e.platformId ?? null,
      'Incluido con consola': Boolean(e.includedWithConsole),
      Descripcion: e.description ?? null,
      Fecha: e.purchaseDate ?? null,
      Precio: e.price !== null ? Number(e.price) : null,
      Tienda: e.storeId ?? null,
      Estado: e.conditionId ?? null,
    }))
  );

  writeJson(
    'accessory_entries.json',
    accessoryEntries.map((e) => ({
      Id: e.id,
      Descripcion: e.description ?? null,
      Plataforma: e.platformId ?? null,
      'Incluido con consola': Boolean(e.includedWithConsole),
      Fecha: e.purchaseDate ?? null,
      Precio: e.price !== null ? Number(e.price) : null,
      Tienda: e.storeId ?? null,
      Estado: e.conditionId ?? null,
      Detalles: e.details ?? null,
    }))
  );

  writeJson(
    'emulation_console_entries.json',
    emulationEntries.map((e) => ({
      Id: e.id,
      Nombre: e.name,
      'Fecha compra': e.purchaseDate ?? null,
      Precio: e.price !== null ? Number(e.price) : null,
      Tienda: e.storeId ?? null,
    }))
  );

  writeJson(
    'nfc_figure_entries.json',
    nfcEntries.map((e) => ({
      Id: e.id,
      Tipo: e.typeId ?? null,
      Nombre: e.name,
      Serie: e.seriesId ?? null,
      Juego: e.gameId ?? null,
      Fecha: e.purchaseDate ?? null,
      Precio: e.price !== null ? Number(e.price) : null,
      Tienda: e.storeId ?? null,
      Familia: Boolean(e.isFamilyShared),
      Detalles: e.details ?? null,
    }))
  );

  writeJson(
    'steelbook_entries.json',
    steelbooks.map((e) => ({
      Id: e.id,
      Juego: e.gameId ?? null,
      Plataforma: e.platformId ?? null,
      Fecha: e.purchaseDate ?? null,
      Precio: e.price !== null ? Number(e.price) : null,
      Tienda: e.storeId ?? null,
      Detalles: e.details ?? null,
      ConJuego: Boolean(e.includedWithGame),
    }))
  );

  writeJson(
    'guide_entries.json',
    guides.map((e) => ({
      Id: e.id,
      Juego: e.gameId ?? null,
      Idioma: e.languageRaw ?? null,
      Fecha: e.purchaseDate ?? null,
      Precio: e.price !== null ? Number(e.price) : null,
      Tienda: e.storeId ?? null,
      Detalles: e.details ?? null,
    }))
  );

  writeJson(
    'artbook_entries.json',
    artbooks.map((e) => ({
      Id: e.id,
      'Título': e.title,
      Juego: e.gameId ?? null,
      Fecha: e.purchaseDate ?? null,
      Precio: e.price !== null ? Number(e.price) : null,
      Tienda: e.storeId ?? null,
      Detalles: e.details ?? null,
    }))
  );

  writeJson('manifest.json', {
    exportedAt: new Date().toISOString(),
    includeDigital,
    skippedNonPhysicalGameEntries: skippedNonPhysicalCount,
    counts: {
      games: games.length,
      gameEntries: filteredGameEntries.length,
      platforms: platforms.length,
      platformEntries: platformEntries.length,
      controllerEntries: controllerEntries.length,
      accessoryEntries: accessoryEntries.length,
      emulationConsoleEntries: emulationEntries.length,
      nfcFigureEntries: nfcEntries.length,
      steelbookEntries: steelbooks.length,
      guideEntries: guides.length,
      artbookEntries: artbooks.length,
    },
  });

  console.log(`Export complete -> ${OUT_DIR}`);
  console.log(
    `Games: ${games.length}, Physical game entries: ${filteredGameEntries.length} (skipped non-physical: ${skippedNonPhysicalCount})`
  );
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  runExportToAccess()
    .then(() => closeDb())
    .catch(async (err) => {
      console.error('Export to Access failed:', err);
      await closeDb();
      process.exit(1);
    });
}
