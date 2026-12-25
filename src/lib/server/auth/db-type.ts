import type { RunResult } from 'better-sqlite3';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import type * as schema from '../db/schema.ts';

/**
 * Datenbank oder Transaktion. Die Auth-Funktionen bekommen die DB als Parameter,
 * damit Tests eine In-Memory-DB nutzen können.
 */
export type Db = BaseSQLiteDatabase<'sync', RunResult, typeof schema>;
