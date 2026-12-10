import { integer, sqliteTable, text, uniqueIndex, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const person = sqliteTable(
	'person',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		name: text('name').notNull(),
		/** 1–3 Zeichen, eindeutig (ohne Beachtung der Groß-/Kleinschreibung). */
		kuerzel: text('kuerzel').notNull(),
		/** Hex-Farbe, z. B. "#2563eb". */
		farbe: text('farbe').notNull(),
		/** scrypt-Hash der PIN, Format siehe src/lib/server/auth/pin.ts. */
		pinHash: text('pin_hash').notNull(),
		isAdmin: integer('is_admin', { mode: 'boolean' }).notNull().default(false),
		/** Fehlversuche seit der letzten erfolgreichen Anmeldung bzw. Sperre. */
		failedAttempts: integer('failed_attempts').notNull().default(0),
		/** Gesperrt bis (null = nicht gesperrt). */
		lockedUntil: integer('locked_until', { mode: 'timestamp_ms' }),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.$defaultFn(() => new Date())
	},
	(t) => [uniqueIndex('person_kuerzel_unique').on(sql`lower(${t.kuerzel})`)]
);

export const session = sqliteTable(
	'session',
	{
		/** SHA-256 (hex) des Sitzungs-Tokens; das Token selbst wird nie gespeichert. */
		id: text('id').primaryKey(),
		personId: text('person_id')
			.notNull()
			.references(() => person.id, { onDelete: 'cascade' }),
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [index('session_person_id_idx').on(t.personId)]
);

export type Person = typeof person.$inferSelect;
export type Session = typeof session.$inferSelect;
