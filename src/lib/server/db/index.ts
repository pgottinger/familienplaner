import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { DATABASE_URL, MIGRATIONS_DIR } from '$app/env/private';
import { contextDb } from './context.ts';
import * as schema from './schema.ts';
import { repairVersionMains } from '../finance/main-accounts.ts';

const client = new Database(DATABASE_URL);
// WAL: weniger Schreibzugriffe auf die SD-Karte, Lesen blockiert Schreiben nicht.
client.pragma('journal_mode = WAL');
client.pragma('foreign_keys = ON');
client.pragma('busy_timeout = 5000');

/** Die echte Datenbank – nur für den Hook und Hintergrundaufgaben. */
export const realDb = drizzle(client, { schema });

/** Datenbank der laufenden Anfrage: die echte oder die Demo (Issue #222, `context.ts`). */
export const db = contextDb<typeof realDb>();

// Migrationen beim Start anwenden (Ordner wird mit `npm run db:generate` erzeugt).
migrate(realDb, { migrationsFolder: MIGRATIONS_DIR });

// Nach einem Zurückrollen angelegte Finanzplan-Versionen bekommen ihr Hauptkonto (Issue #114).
const repaired = repairVersionMains(realDb);
if (repaired > 0) console.log(`[db] Hauptkonten von ${repaired} Finanzplan-Versionen ergänzt`);
