import {
	integer,
	sqliteTable,
	text,
	uniqueIndex,
	index,
	real,
	primaryKey
} from 'drizzle-orm/sqlite-core';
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

// ---------------------------------------------------------------------------
// Phase 1: Todo-Listen
// ---------------------------------------------------------------------------

export const todoList = sqliteTable('todo_list', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	name: text('name').notNull(),
	/** Sortierung der Listen (aufsteigend). */
	position: real('position').notNull().default(0),
	createdAt: integer('created_at', { mode: 'timestamp_ms' })
		.notNull()
		.$defaultFn(() => new Date())
});

export const todoItem = sqliteTable(
	'todo_item',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		listId: text('list_id')
			.notNull()
			.references(() => todoList.id, { onDelete: 'cascade' }),
		title: text('title').notNull(),
		note: text('note'),
		/** Fälligkeitsdatum als "YYYY-MM-DD" (lokales Datum, ohne Uhrzeit). */
		dueDate: text('due_date'),
		/** Sortierung innerhalb der Liste (aufsteigend); Zwischenwerte für Einfügen. */
		position: real('position').notNull().default(0),
		doneAt: integer('done_at', { mode: 'timestamp_ms' }),
		doneBy: text('done_by').references(() => person.id, { onDelete: 'set null' }),
		createdBy: text('created_by').references(() => person.id, { onDelete: 'set null' }),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.$defaultFn(() => new Date())
	},
	(t) => [index('todo_item_list_id_idx').on(t.listId)]
);

/** Zuständige Personen eines Todos (0..n). */
export const todoItemAssignee = sqliteTable(
	'todo_item_assignee',
	{
		itemId: text('item_id')
			.notNull()
			.references(() => todoItem.id, { onDelete: 'cascade' }),
		personId: text('person_id')
			.notNull()
			.references(() => person.id, { onDelete: 'cascade' })
	},
	(t) => [
		primaryKey({ columns: [t.itemId, t.personId] }),
		index('todo_item_assignee_person_idx').on(t.personId)
	]
);

// ---------------------------------------------------------------------------
// Phase 1: Einkaufslisten und Artikelkatalog
// ---------------------------------------------------------------------------

export const shoppingList = sqliteTable('shopping_list', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	name: text('name').notNull(),
	position: real('position').notNull().default(0),
	createdAt: integer('created_at', { mode: 'timestamp_ms' })
		.notNull()
		.$defaultFn(() => new Date())
});

/**
 * Artikelkatalog: jeder je eingetragene Artikel (für Autovervollständigung).
 * `recurring = true` macht ihn zum Stammartikel mit Kaufintervall.
 */
export const article = sqliteTable(
	'article',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		name: text('name').notNull(),
		/** Normalisierter Name (getrimmt, klein) für Eindeutigkeit und Suche. */
		nameKey: text('name_key').notNull(),
		/** Übliche Menge als Freitext, z. B. "1 l" oder "2 Pck.". */
		defaultQuantity: text('default_quantity'),
		recurring: integer('recurring', { mode: 'boolean' }).notNull().default(false),
		/** Kaufintervall in Tagen (nur für Stammartikel sinnvoll). */
		intervalDays: integer('interval_days'),
		lastBoughtAt: integer('last_bought_at', { mode: 'timestamp_ms' }),
		/**
		 * Stammgeschäft: Liste, auf die der Artikel zuletzt eingetragen wurde.
		 * Vorschläge erscheinen nur dort; null = auf allen Listen.
		 */
		listId: text('list_id').references(() => shoppingList.id, { onDelete: 'set null' }),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.$defaultFn(() => new Date())
	},
	(t) => [uniqueIndex('article_name_key_unique').on(t.nameKey)]
);

export const shoppingItem = sqliteTable(
	'shopping_item',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		listId: text('list_id')
			.notNull()
			.references(() => shoppingList.id, { onDelete: 'cascade' }),
		/** Verknüpfter Katalogartikel; bleibt beim Löschen des Artikels als Text erhalten. */
		articleId: text('article_id').references(() => article.id, { onDelete: 'set null' }),
		/** Anzeigename (Kopie aus dem Artikel zum Zeitpunkt des Eintragens). */
		name: text('name').notNull(),
		quantity: text('quantity'),
		/** Reihenfolge wie im Laden – so, wie die Familie die Liste schreibt. */
		position: real('position').notNull().default(0),
		/** Herkunft: "manuell", "stammartikel" oder (ab Phase 3) "essensplan". */
		source: text('source').notNull().default('manuell'),
		checkedAt: integer('checked_at', { mode: 'timestamp_ms' }),
		checkedBy: text('checked_by').references(() => person.id, { onDelete: 'set null' }),
		addedBy: text('added_by').references(() => person.id, { onDelete: 'set null' }),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.$defaultFn(() => new Date())
	},
	(t) => [
		index('shopping_item_list_id_idx').on(t.listId),
		index('shopping_item_article_id_idx').on(t.articleId)
	]
);

export type TodoList = typeof todoList.$inferSelect;
export type TodoItem = typeof todoItem.$inferSelect;
export type ShoppingList = typeof shoppingList.$inferSelect;
export type Article = typeof article.$inferSelect;
export type ShoppingItem = typeof shoppingItem.$inferSelect;
