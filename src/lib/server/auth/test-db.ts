import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from '../db/schema';
import type { Db } from './db-type';

/** Frische In-Memory-DB mit allen Migrationen (nur für Tests). */
export function createTestDb(): Db {
	const client = new Database(':memory:');
	client.pragma('foreign_keys = ON');
	const db = drizzle(client, { schema });
	migrate(db, { migrationsFolder: 'drizzle' });
	return db;
}
