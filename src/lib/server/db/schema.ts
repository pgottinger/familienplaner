import {
	integer,
	sqliteTable,
	text,
	uniqueIndex,
	index,
	real,
	primaryKey,
	type AnySQLiteColumn
} from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { ACTIVITY_KINDS, POINTS } from '../../score/points.ts';
import { ASSIGN_MODES, PERIOD_UNITS } from '../../chores/periods.ts';
import { RATINGS } from '../../meals/ratings.ts';
import { BLOCK_KINDS, CHANGE_KINDS } from '../../school/day.ts';
import { ITEM_KINDS } from '../../finance/plan.ts';
import { SPECIAL_KINDS } from '../../finance/loan.ts';
import { ENTRY_KINDS, INTERVALS } from '../../savings/ledger.ts';
import type { SyncStatus } from '../../shopping/ops.ts';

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
		/**
		 * Rolle in der Familie: "parent" (Eltern) oder "child" (Kind), siehe src/lib/roles.ts
		 * (Issue #114). Nur Eltern sehen die Finanzen; Admin setzt Eltern voraus.
		 * Beim Einführen wurden alle Admins Eltern (Migration 0017).
		 */
		role: text('role').notNull().default('child'),
		/** Darstellung: "system", "light" oder "dark" (siehe src/lib/theme.ts). */
		theme: text('theme').notNull().default('system'),
		/** Fehlversuche seit der letzten erfolgreichen Anmeldung bzw. Sperre. */
		failedAttempts: integer('failed_attempts').notNull().default(0),
		/** Gesperrt bis (null = nicht gesperrt). */
		lockedUntil: integer('locked_until', { mode: 'timestamp_ms' }),
		/**
		 * Google-Adresse der Person (getrimmt, klein). Termine, zu denen sie als Gast
		 * eingeladen ist, werden ihr im Kalender zugeordnet (Phase 2).
		 */
		googleEmail: text('google_email'),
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
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
		/**
		 * Persönliche Anmeldung am Familiengerät (Issue #94): Gerät, an dem sie entstand.
		 * Solche Sitzungen laufen nach kurzer Inaktivität ab (`expiresAt`, gleitend) und
		 * spätestens zu `maxExpiresAt`. Wird das Gerät entfernt, endet auch die Sitzung.
		 */
		deviceId: text('device_id').references(() => device.id, { onDelete: 'cascade' }),
		maxExpiresAt: integer('max_expires_at', { mode: 'timestamp_ms' }),
		/**
		 * Freigabe der Finanzen mit der eigenen PIN (Issue #114, E-3): letzte Nutzung des
		 * freigegebenen Bereichs. Gilt 30 Minuten ohne Nutzung, hängt an der Sitzung (nicht an
		 * der Person) und endet mit ihr (Abmelden, PIN ändern).
		 */
		financeUnlockedAt: integer('finance_unlocked_at', { mode: 'timestamp_ms' })
	},
	(t) => [index('session_person_id_idx').on(t.personId)]
);

/**
 * Familiengerät (Kioskmodus, Issue #12): ein zentrales Tablet oder Display, das ohne
 * Person angemeldet ist. Anmeldung über ein eigenes Cookie, dessen Token hier nur als
 * SHA-256-Hash steht. Bei Aktionen fragt die App, welche Person gerade handelt.
 */
export const device = sqliteTable('device', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	name: text('name').notNull(),
	tokenHash: text('token_hash').notNull().unique(),
	/** Darstellung am Gerät: "system", "light" oder "dark" (siehe src/lib/theme.ts). */
	theme: text('theme').notNull().default('system'),
	createdBy: text('created_by').references(() => person.id, { onDelete: 'set null' }),
	createdAt: integer('created_at', { mode: 'timestamp_ms' })
		.notNull()
		.$defaultFn(() => new Date()),
	lastSeenAt: integer('last_seen_at', { mode: 'timestamp_ms' })
		.notNull()
		.$defaultFn(() => new Date())
});

/**
 * Einstellungen der App, die Admins in der Oberfläche pflegen (Schlüssel → Wert).
 * Enthält auch Geheimnisse (Schlüssel des Google-Dienstkontos): Werte nie loggen und
 * nie an den Browser geben – Zugriff nur über die Module, die sie brauchen.
 */
export const appSetting = sqliteTable('app_setting', {
	key: text('key').primaryKey(),
	value: text('value').notNull(),
	updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
		.notNull()
		.$defaultFn(() => new Date()),
	updatedBy: text('updated_by').references(() => person.id, { onDelete: 'set null' })
});

/**
 * Push-Anmeldung eines Geräts (Issue #234). Hängt an der Sitzung: Abmelden, PIN ändern oder
 * „alle abmelden“ beenden auch die Benachrichtigungen. Adresse und Schlüssel vergibt der
 * Browser; wer sie kennt (und den VAPID-Schlüssel hat), kann dem Gerät Nachrichten schicken –
 * nie loggen. Höchstens eine je Sitzung.
 */
export const pushSubscription = sqliteTable('push_subscription', {
	sessionId: text('session_id')
		.primaryKey()
		.references(() => session.id, { onDelete: 'cascade' }),
	/** Adresse beim Push-Dienst von Apple, Google, Mozilla oder Microsoft. */
	endpoint: text('endpoint').notNull().unique(),
	/** Öffentlicher Schlüssel und Geheimnis des Geräts (base64url) zum Verschlüsseln. */
	p256dh: text('p256dh').notNull(),
	auth: text('auth').notNull(),
	/**
	 * Adresse der App (`ORIGIN`) beim Anmelden. Gesendet wird nur, wenn sie noch passt – sonst
	 * bekämen echte Handys Nachrichten aus einer Kopie der Datenbank.
	 */
	origin: text('origin').notNull(),
	createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
	lastSuccessAt: integer('last_success_at', { mode: 'timestamp_ms' }),
	/** Fehler des letzten Versands (ohne Adresse), null = ok. */
	lastError: text('last_error')
});

/** Welche Benachrichtigungen eine Person möchte (Issue #234); ohne Zeile gelten die Standards. */
export const pushSetting = sqliteTable('push_setting', {
	personId: text('person_id')
		.primaryKey()
		.references(() => person.id, { onDelete: 'cascade' }),
	todoAssigned: integer('todo_assigned', { mode: 'boolean' }).notNull().default(true),
	todoDue: integer('todo_due', { mode: 'boolean' }).notNull().default(true),
	/** Betriebswarnungen (Issue #61); wirkt nur bei Admins. */
	statusWarnings: integer('status_warnings', { mode: 'boolean' }).notNull().default(true),
	/** Uhrzeit der täglichen Erinnerung, "HH:MM" (Europe/Berlin). */
	remindAt: text('remind_at').notNull().default('07:00'),
	/** Tag der letzten Erinnerung ("YYYY-MM-DD"), damit sie nur einmal am Tag kommt. */
	lastReminderDate: text('last_reminder_date')
});

export type Person = typeof person.$inferSelect;
export type Device = typeof device.$inferSelect;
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
		 * Geschäft des Artikels. Normale Artikel: Liste, auf die er zuletzt
		 * eingetragen wurde (Vorauswahl bei „Zutaten einkaufen“). Stammartikel:
		 * von Hand gesetztes Stammgeschäft, Vorschläge erscheinen nur dort;
		 * null = auf allen Listen.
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

// ---------------------------------------------------------------------------
// Phase 1b: Offline-Einkauf
// ---------------------------------------------------------------------------

/**
 * Bereits verarbeitete Offline-Operationen (Abgleich `POST /api/einkauf/sync`).
 * Doppelt gesendete Operationen liefern das gespeicherte Ergebnis, statt erneut
 * ausgeführt zu werden. Bei „Hinzufügen“ merkt sich die Tabelle außerdem, auf
 * welchen Eintrag die vom Gerät vergebene ID zeigt (`client_item_id` → `item_id`),
 * auch wenn der Server stattdessen einen vorhandenen Eintrag genommen hat.
 * Alte Zeilen werden beim Abgleich aufgeräumt.
 */
/** Ergebnisse des Offline-Abgleichs (`SyncStatus`; `error`/`blocked` werden nie gespeichert). */
const SYNC_STATUSES = [
	'ok',
	'duplicate',
	'stale',
	'gone',
	'list_gone',
	'empty',
	'invalid',
	'error',
	'blocked'
] as const satisfies readonly SyncStatus[];

export const shoppingSyncOp = sqliteTable(
	'shopping_sync_op',
	{
		/** UUID der Operation, vom Gerät vergeben. */
		id: text('id').primaryKey(),
		/** Vom Gerät vergebene Eintrags-ID (nur bei „Hinzufügen“). */
		clientItemId: text('client_item_id'),
		/** Tatsächlich betroffener Eintrag auf dem Server. */
		itemId: text('item_id'),
		/** Ergebnis, z. B. "ok", "duplicate", "gone" (siehe sync.ts). */
		status: text('status', { enum: SYNC_STATUSES }).notNull(),
		processedAt: integer('processed_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [
		index('shopping_sync_op_client_item_idx').on(t.clientItemId),
		index('shopping_sync_op_processed_idx').on(t.processedAt)
	]
);

/**
 * Kaufhistorie: eine Zeile pro gekauftem Eintrag, geschrieben, wenn ein abgehakter
 * Eintrag die Liste verlässt („Einkauf abschließen“, abgehakten Eintrag löschen,
 * Liste löschen). Grundlage für Statistiken und gelernte Kaufintervalle.
 * Name, Menge und Listenname sind Kopien, damit die Historie auch nach dem Löschen
 * von Artikel oder Liste lesbar bleibt.
 */
export const purchase = sqliteTable(
	'purchase',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		articleId: text('article_id').references(() => article.id, { onDelete: 'set null' }),
		name: text('name').notNull(),
		quantity: text('quantity'),
		listId: text('list_id').references(() => shoppingList.id, { onDelete: 'set null' }),
		listName: text('list_name').notNull(),
		/** Person, die abgehakt hat. */
		personId: text('person_id').references(() => person.id, { onDelete: 'set null' }),
		/** Kaufzeitpunkt = Abhak-Zeitpunkt. */
		boughtAt: integer('bought_at', { mode: 'timestamp_ms' }).notNull(),
		source: text('source').notNull().default('manuell')
	},
	(t) => [
		index('purchase_article_idx').on(t.articleId, t.boughtAt),
		index('purchase_bought_at_idx').on(t.boughtAt)
	]
);

// ---------------------------------------------------------------------------
// Phase 2: Familienkalender (Cache des Google-Kalenders)
// ---------------------------------------------------------------------------

/**
 * Zwischenspeicher der Termine aus dem Google-Familienkalender (siehe
 * src/lib/server/calendar/sync.ts). Eine Zeile pro Einzeltermin bzw. Serieninstanz.
 * Die Personenzuordnung wird erst beim Lesen bestimmt, damit Änderungen an Kürzeln
 * und E-Mail-Adressen sofort wirken.
 */
export const calendarEvent = sqliteTable(
	'calendar_event',
	{
		/** Google-Event-ID (bei Serien die ID der Instanz). */
		id: text('id').primaryKey(),
		/** Titel wie in Google Kalender ('' wenn ohne Titel). */
		summary: text('summary').notNull().default(''),
		allDay: integer('all_day', { mode: 'boolean' }).notNull(),
		/** Rohwert von Google: `start.date` bzw. `start.dateTime` (RFC 3339). */
		startRaw: text('start_raw').notNull(),
		/** Rohwert von Google: `end.date` (exklusiv) bzw. `end.dateTime`. */
		endRaw: text('end_raw').notNull(),
		/** Abgeleitet, Europe/Berlin: erster Tag "YYYY-MM-DD". */
		startDate: text('start_date').notNull(),
		/** Abgeleitet, Europe/Berlin: letzter Tag (inklusive). */
		endDate: text('end_date').notNull(),
		/** Abgeleitet, Europe/Berlin "HH:MM"; null bei ganztägigen Terminen. */
		startTime: text('start_time'),
		endTime: text('end_time'),
		location: text('location'),
		description: text('description'),
		htmlLink: text('html_link'),
		/** JSON-Array der Gäste-E-Mails (klein; ohne abgelehnte Gäste und Räume). */
		attendees: text('attendees').notNull().default('[]'),
		/** Google `status` ("confirmed", "tentative"; abgesagte werden gelöscht). */
		status: text('status'),
		/** Google `updated` (RFC 3339). */
		updated: text('updated'),
		recurringEventId: text('recurring_event_id')
	},
	(t) => [index('calendar_event_range_idx').on(t.startDate, t.endDate)]
);

/** Stand des Abgleichs (eine Zeile, id = 'google'). */
export const calendarSyncState = sqliteTable('calendar_sync_state', {
	id: text('id').primaryKey(),
	/** Kalender, zu dem Cache und Token gehören (Wechsel → Voll-Abgleich). */
	calendarId: text('calendar_id'),
	/** `nextSyncToken` von Google für den inkrementellen Abgleich. */
	syncToken: text('sync_token'),
	/** Letzter erfolgreicher Abgleich (inkrementell oder voll). */
	lastSyncAt: integer('last_sync_at', { mode: 'timestamp_ms' }),
	/** Letzter erfolgreicher Voll-Abgleich. */
	lastFullSyncAt: integer('last_full_sync_at', { mode: 'timestamp_ms' }),
	/** Fehlermeldung des letzten Versuchs (deutsch), null = ok. */
	lastError: text('last_error'),
	lastErrorAt: integer('last_error_at', { mode: 'timestamp_ms' })
});

// ---------------------------------------------------------------------------
// Anhänge: Fotos an Todos und Terminen (Issue #67)
// ---------------------------------------------------------------------------

/**
 * Foto an einem Todo **oder** einem Termin (genau eins von `todo_item_id`, `event_id`).
 * Die Datei liegt unter `/data/anhaenge/<id>.<jpg|png|webp>`, nicht in der Datenbank.
 *
 * Termine nur über die Google-ID, ohne Fremdschlüssel: `calendar_event` ist ein Cache, den
 * ein Voll-Abgleich komplett neu schreibt. Todos mit `cascade`; die Datei entfernt dann
 * der tägliche Aufräumjob (verwaiste Dateien). Das Löschdatum wird berechnet
 * (`attachments/retention.ts`), nicht gespeichert.
 */
export const attachment = sqliteTable(
	'attachment',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		todoItemId: text('todo_item_id').references(() => todoItem.id, { onDelete: 'cascade' }),
		/** Google-Event-ID (bei Serien die Instanz). */
		eventId: text('event_id'),
		/** Erkannter Dateityp: image/jpeg, image/png oder image/webp. */
		mime: text('mime').notNull(),
		/** Größe in Byte. */
		size: integer('size').notNull(),
		/** „Behalten“: wird nie automatisch gelöscht. */
		keep: integer('keep', { mode: 'boolean' }).notNull().default(false),
		/** Letzter bekannter letzter Tag des Termins ("YYYY-MM-DD", Europe/Berlin). */
		eventEndDate: text('event_end_date'),
		/** Seit wann der Termin im Cache fehlt (gelöscht oder abgesagt); null = vorhanden. */
		missingSince: integer('missing_since', { mode: 'timestamp_ms' }),
		/** Gelöscht (wartet auf „Rückgängig“); Zeile und Datei entfernt der Aufräumjob. */
		deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
		createdBy: text('created_by').references(() => person.id, { onDelete: 'set null' }),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.$defaultFn(() => new Date())
	},
	(t) => [
		index('attachment_todo_item_idx').on(t.todoItemId),
		index('attachment_event_idx').on(t.eventId)
	]
);

export type Attachment = typeof attachment.$inferSelect;

// ---------------------------------------------------------------------------
// Phase 3: Rezepte und Essensplan
// ---------------------------------------------------------------------------

export const recipe = sqliteTable('recipe', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	title: text('title').notNull(),
	/** Normalisierter Titel (klein, getrimmt) für Sortierung und Suche. */
	titleKey: text('title_key').notNull(),
	/** Optionaler Link auf die Website, von der das Rezept stammt (http/https). */
	sourceUrl: text('source_url'),
	/** Zubereitung als Freitext; Leerzeilen trennen die Schritte. */
	instructions: text('instructions'),
	createdBy: text('created_by').references(() => person.id, { onDelete: 'set null' }),
	createdAt: integer('created_at', { mode: 'timestamp_ms' })
		.notNull()
		.$defaultFn(() => new Date()),
	updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
		.notNull()
		.$defaultFn(() => new Date())
});

/**
 * Zutat eines Rezepts. Verknüpft mit dem Artikelkatalog aus dem Einkauf, damit
 * gleiche Zutaten mehrerer Gerichte zusammengezählt werden können. Der Name ist
 * eine Kopie und bleibt erhalten, wenn der Artikel gelöscht wird.
 */
export const recipeIngredient = sqliteTable(
	'recipe_ingredient',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		recipeId: text('recipe_id')
			.notNull()
			.references(() => recipe.id, { onDelete: 'cascade' }),
		articleId: text('article_id').references(() => article.id, { onDelete: 'set null' }),
		name: text('name').notNull(),
		/** Menge als Zahl (z. B. 500 oder 0.5); null = ohne Mengenangabe („Salz“). */
		amount: real('amount'),
		/** Einheit in Normalform (siehe src/lib/meals/ingredients.ts); null = Stück. */
		unit: text('unit'),
		/** Zusatz, z. B. „gewürfelt“. */
		note: text('note'),
		position: real('position').notNull().default(0)
	},
	(t) => [
		index('recipe_ingredient_recipe_idx').on(t.recipeId),
		index('recipe_ingredient_article_idx').on(t.articleId)
	]
);

export const tag = sqliteTable(
	'tag',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		name: text('name').notNull(),
		/** Normalisierter Name (klein, getrimmt), eindeutig. */
		nameKey: text('name_key').notNull()
	},
	(t) => [uniqueIndex('tag_name_key_unique').on(t.nameKey)]
);

export const recipeTag = sqliteTable(
	'recipe_tag',
	{
		recipeId: text('recipe_id')
			.notNull()
			.references(() => recipe.id, { onDelete: 'cascade' }),
		tagId: text('tag_id')
			.notNull()
			.references(() => tag.id, { onDelete: 'cascade' })
	},
	(t) => [primaryKey({ columns: [t.recipeId, t.tagId] }), index('recipe_tag_tag_idx').on(t.tagId)]
);

/**
 * Bewertung eines Gerichts durch eine Person: "gern" (gern wieder), "geht"
 * (geht so) oder "nicht" (nicht wieder). Grundlage für Zufallsauswahl und die
 * späteren KI-Vorschläge (Phase 6).
 */
export const recipeRating = sqliteTable(
	'recipe_rating',
	{
		recipeId: text('recipe_id')
			.notNull()
			.references(() => recipe.id, { onDelete: 'cascade' }),
		personId: text('person_id')
			.notNull()
			.references(() => person.id, { onDelete: 'cascade' }),
		rating: text('rating', { enum: RATINGS }).notNull(),
		ratedAt: integer('rated_at', { mode: 'timestamp_ms' })
			.notNull()
			.$defaultFn(() => new Date())
	},
	(t) => [primaryKey({ columns: [t.recipeId, t.personId] })]
);

/**
 * Essensplan: eine Mahlzeit pro Tag – ein Rezept oder ein kurzer Freitext
 * („Reste“, „Essen gehen“). Vergangene Tage bleiben als Historie erhalten.
 */
export const mealPlanEntry = sqliteTable(
	'meal_plan_entry',
	{
		/** Tag "YYYY-MM-DD" (Europe/Berlin). */
		date: text('date').primaryKey(),
		recipeId: text('recipe_id').references(() => recipe.id, { onDelete: 'set null' }),
		/** Freitext statt Rezept; beim Löschen eines Rezepts steht hier sein Titel. */
		text: text('text'),
		updatedBy: text('updated_by').references(() => person.id, { onDelete: 'set null' }),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
			.notNull()
			.$defaultFn(() => new Date())
	},
	(t) => [index('meal_plan_entry_recipe_idx').on(t.recipeId, t.date)]
);

// ---------------------------------------------------------------------------
// Phase 4: Wochenaufgaben
// ---------------------------------------------------------------------------

/**
 * Wiederkehrende Haushaltsaufgabe. Sie fällt einmal pro Zeitraum an
 * (`frequencyUnit` × `frequencyCount`, gezählt ab `startDate`).
 *
 * Zuständigkeit (`assignMode`):
 * - "open": niemand fest, wer Zeit hat, übernimmt;
 * - "fixed": die Personen aus `chore_person` (alle gemeinsam);
 * - "rotation": reihum über `chore_person` in deren Reihenfolge. Im Zeitraum, der am
 *   `rotationAnchor` beginnt, ist die Person an Stelle `rotationAnchorIndex` dran;
 *   gewechselt wird alle `rotationCount` × `rotationUnit`.
 * Die Zuständigkeit wird aus dem Datum berechnet; es läuft kein Job im Hintergrund.
 */
export const chore = sqliteTable('chore', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	name: text('name').notNull(),
	note: text('note'),
	/** "day", "week" oder "month". */
	frequencyUnit: text('frequency_unit', { enum: PERIOD_UNITS }).notNull(),
	frequencyCount: integer('frequency_count').notNull().default(1),
	/** Beginn des ersten Zeitraums ("YYYY-MM-DD"; bei Wochen ein Montag, bei Monaten der 1.). */
	startDate: text('start_date').notNull(),
	assignMode: text('assign_mode', { enum: ASSIGN_MODES }).notNull(),
	rotationUnit: text('rotation_unit', { enum: PERIOD_UNITS }),
	rotationCount: integer('rotation_count'),
	rotationAnchor: text('rotation_anchor'),
	rotationAnchorIndex: integer('rotation_anchor_index'),
	/** Punkte für die Familienwertung je Erledigung (Issue #81; Standard wie bisher `POINTS.chore`). */
	points: integer('points').notNull().default(POINTS.chore),
	position: real('position').notNull().default(0),
	createdAt: integer('created_at', { mode: 'timestamp_ms' })
		.notNull()
		.$defaultFn(() => new Date())
});

/** Personen einer Aufgabe (feste Zuständige oder Reihenfolge beim Wechsel). */
export const chorePerson = sqliteTable(
	'chore_person',
	{
		choreId: text('chore_id')
			.notNull()
			.references(() => chore.id, { onDelete: 'cascade' }),
		personId: text('person_id')
			.notNull()
			.references(() => person.id, { onDelete: 'cascade' }),
		position: integer('position').notNull()
	},
	(t) => [primaryKey({ columns: [t.choreId, t.personId] })]
);

/**
 * Ein einzelnes Mal einer Aufgabe (Zeitraum ab `periodStart`). Die Zeile entsteht erst,
 * wenn jemand etwas tut: übernehmen (`takenBy`) oder abhaken (`doneAt`/`doneBy`).
 */
export const choreOccurrence = sqliteTable(
	'chore_occurrence',
	{
		choreId: text('chore_id')
			.notNull()
			.references(() => chore.id, { onDelete: 'cascade' }),
		periodStart: text('period_start').notNull(),
		/** Übernommen von (ersetzt für dieses Mal die berechnete Zuständigkeit). */
		takenBy: text('taken_by').references(() => person.id, { onDelete: 'set null' }),
		doneAt: integer('done_at', { mode: 'timestamp_ms' }),
		doneBy: text('done_by').references(() => person.id, { onDelete: 'set null' })
	},
	(t) => [
		primaryKey({ columns: [t.choreId, t.periodStart] }),
		index('chore_occurrence_period_idx').on(t.periodStart)
	]
);

export type Chore = typeof chore.$inferSelect;
export type TodoList = typeof todoList.$inferSelect;
export type TodoItem = typeof todoItem.$inferSelect;
export type ShoppingList = typeof shoppingList.$inferSelect;
export type Article = typeof article.$inferSelect;
export type ShoppingItem = typeof shoppingItem.$inferSelect;
export type ShoppingSyncOp = typeof shoppingSyncOp.$inferSelect;
export type Purchase = typeof purchase.$inferSelect;
export type CalendarEventRow = typeof calendarEvent.$inferSelect;
export type CalendarSyncState = typeof calendarSyncState.$inferSelect;
export type Recipe = typeof recipe.$inferSelect;
export type RecipeIngredient = typeof recipeIngredient.$inferSelect;
export type Tag = typeof tag.$inferSelect;
export type MealPlanEntry = typeof mealPlanEntry.$inferSelect;

// ---------------------------------------------------------------------------
// Issue #28: Familienwertung und Statistiken
// ---------------------------------------------------------------------------

/**
 * Protokoll erledigter Dinge – Grundlage für Punkte, Wochenwertung und Statistiken.
 * Eine Zeile pro Erledigung; wird sie zurückgenommen (Haken weg), verschwindet die
 * Zeile wieder. Titel sind Kopien, damit der Verlauf auch nach dem Löschen von Todo,
 * Aufgabe, Liste oder Rezept lesbar bleibt (deshalb keine Fremdschlüssel auf diese).
 * Punkte werden nicht gespeichert, sondern beim Lesen aus `kind` berechnet
 * (src/lib/server/score), damit geänderte Regeln auch für alte Wochen gelten.
 * Ausnahme: Wochenaufgaben haben eigene Punkte (Issue #81); deren Wert beim Abhaken
 * steht in `points` (wie der Titel eine Kopie, null = Standard aus `POINTS.chore`).
 *
 * `kind`:
 * - "chore": Wochenaufgabe erledigt; `refId` = Aufgabe, `period` = Beginn des Zeitraums,
 *   `takenOver` = die Person hatte das Mal vorher übernommen, `points` = Punkte der
 *   Aufgabe beim Abhaken (ohne Bonus);
 * - "todo": Todo erledigt; `refId` = Todo, dazu Liste und Fälligkeit;
 * - "shopping": Einkauf abgeschlossen; `refId` = Liste, `count` = Artikel im Wagen,
 *   `amountCents` = ausgegebener Betrag (optional, auch nachträglich);
 * - "rating": Gericht bewertet (erste Bewertung der Person); `refId` = Rezept.
 */
export const activity = sqliteTable(
	'activity',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		kind: text('kind', { enum: ACTIVITY_KINDS }).notNull(),
		personId: text('person_id').references(() => person.id, { onDelete: 'set null' }),
		at: integer('at', { mode: 'timestamp_ms' }).notNull(),
		refId: text('ref_id').notNull(),
		period: text('period'),
		title: text('title').notNull(),
		takenOver: integer('taken_over', { mode: 'boolean' }).notNull().default(false),
		count: integer('count'),
		/** Todo: Liste (Kopie des Namens, bleibt nach dem Löschen lesbar). */
		listId: text('list_id'),
		listName: text('list_name'),
		/** Todo: Fälligkeit beim Abhaken ("YYYY-MM-DD"), für „pünktlich erledigt“. */
		dueDate: text('due_date'),
		/** Einkauf: ausgegebener Betrag in Cent (optional, Issue #30). */
		amountCents: integer('amount_cents'),
		/** Wochenaufgabe: Punkte der Aufgabe beim Abhaken (Issue #81; null = `POINTS.chore`). */
		points: integer('points')
	},
	(t) => [index('activity_at_idx').on(t.at), index('activity_ref_idx').on(t.kind, t.refId)]
);

export type Activity = typeof activity.$inferSelect;

/**
 * Protokoll des Finanzbereichs (Issue #114, US-20): wer wann was getan hat – Rollenwechsel,
 * später auch Export und Änderungen an Finanzdaten. **Ohne Beträge** (E-16), damit das
 * Protokoll selbst keine Finanzdaten verteilt. Der Name der Person wird kopiert und bleibt
 * lesbar, wenn die Person gelöscht wird.
 */
export const finAudit = sqliteTable(
	'fin_audit',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		at: integer('at', { mode: 'timestamp_ms' }).notNull(),
		personId: text('person_id').references(() => person.id, { onDelete: 'set null' }),
		personName: text('person_name').notNull(),
		/** Was geschah, z. B. "role_change" (siehe src/lib/server/finance/audit.ts). */
		action: text('action').notNull(),
		/** Art des betroffenen Objekts, z. B. "person". */
		entity: text('entity').notNull(),
		entityId: text('entity_id'),
		/** Kurzbeschreibung für die Anzeige, ohne Beträge (z. B. „Tom: Kind → Eltern“). */
		label: text('label').notNull()
	},
	(t) => [index('fin_audit_at_idx').on(t.at)]
);

export type FinAudit = typeof finAudit.$inferSelect;

// ---------------------------------------------------------------------------
// Familienfinanzen (Issue #114, Stufe 1: Plan). Beträge immer als ganze Cent (integer),
// Monate als Text "YYYY-MM". Abgeleitetes (Monatsanteile, Kaskade, Konten-Netto,
// Liquiditätsverlauf) wird in src/lib/finance/ berechnet, nie gespeichert.

/**
 * Konto (US-3). **Jedes Konto ist eine Spalte des Plans**; es gibt keine Spaltenliste je
 * Version. Dieselbe Tabelle trägt ab Stufe 2 Monatsstände und Sparpläne. Bewusst ohne
 * IBAN, Kontonummer und Zugangsdaten (E-8).
 */
export const finAccount = sqliteTable('fin_account', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	name: text('name').notNull(),
	/** giro, savings, fixed, depot, building_savings, pension, other (src/lib/finance/accounts.ts). */
	kind: text('kind').notNull().default('giro'),
	bank: text('bank').notNull().default(''),
	/** Inhaber; null = gemeinsam. */
	ownerPersonId: text('owner_person_id').references(() => person.id, { onDelete: 'set null' }),
	/** Wer eine Vollmacht hat, als freier Text (auch Personen außerhalb der App, Issue #185). */
	powerOfAttorney: text('power_of_attorney').notNull().default(''),
	description: text('description').notNull().default(''),
	/** Spaltenreihenfolge im Plan. */
	position: real('position').notNull(),
	/**
	 * Hauptkonto (Gehaltseingang, E-21). Mehrere möglich (z. B. zwei Gehaltskonten);
	 * sobald es Konten gibt, ist mindestens eins Hauptkonto. Welche Konten die Kaskade
	 * einer Version zusammenfasst, steht in `fin_plan_main_account`.
	 */
	isMain: integer('is_main', { mode: 'boolean' }).notNull().default(false),
	/** Liquiditätsverlauf zeigen (US-22; wird beim Markieren als Hauptkonto eingeschaltet). */
	liquidity: integer('liquidity', { mode: 'boolean' }).notNull().default(false),
	/** Tag des Gehaltseingangs, Beginn des Liquiditätszyklus im Vormonat (E-19), 1–31. */
	cycleStartDay: integer('cycle_start_day').notNull().default(1),
	/** Startstand des Zyklus von Hand (auch Ersatz, wenn noch kein Monatsstand da ist). */
	startBalanceCents: integer('start_balance_cents').notNull().default(0),
	/**
	 * Startstand aus dem letzten Monatsstand (Stufe 2, US-22): Der Verlauf wird so
	 * verschoben, dass er am Stichtag des letzten Stands bis zum Zyklusende durch diesen Stand
	 * geht (src/lib/finance/liquidity.ts). Ohne passenden Stand gilt `start_balance_cents`.
	 */
	startFromBalance: integer('start_from_balance', { mode: 'boolean' }).notNull().default(false),
	/** Puffer im Liquiditätsverlauf (U-9). */
	bufferCents: integer('buffer_cents').notNull().default(0),
	/**
	 * Steuern im Diagramm „mit Steuern“ (nur Art Depot): Freistellungsauftrag je Jahr,
	 * Teilfreistellung und Kirchensteuersatz in Hundertstel Prozent (src/lib/finance/savings.ts).
	 */
	taxAllowanceCents: integer('tax_allowance_cents').notNull().default(0),
	partialExemptionBp: integer('partial_exemption_bp').notNull().default(3000),
	churchTaxBp: integer('church_tax_bp').notNull().default(0),
	/**
	 * Vermögenswirksame Leistungen (nur Art `vl`, Issue #175): Monat der ersten Rate (null =
	 * Beginn des Sparplans) und erster Monat der Auszahlung (null = ein Jahr nach der letzten
	 * Rate), je `YYYY-MM` (src/lib/finance/vl.ts).
	 */
	vlStartMonth: text('vl_start_month'),
	vlAvailableFrom: text('vl_available_from'),
	archivedAt: integer('archived_at', { mode: 'timestamp_ms' }),
	createdBy: text('created_by').references(() => person.id, { onDelete: 'set null' }),
	createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
	updatedBy: text('updated_by').references(() => person.id, { onDelete: 'set null' }),
	updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
});

/** Kategorie = Block des Plans mit Kaskadenstufe (AN-4, E-9). */
export const finCategory = sqliteTable('fin_category', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	name: text('name').notNull(),
	/** income, running, saving, other (src/lib/finance/plan.ts). */
	stage: text('stage').notNull().default('other'),
	position: real('position').notNull()
});

/**
 * Version des Plans (US-7): gilt ab `valid_from` bis zum Vormonat der nächsten Version.
 * Gesperrte Versionen sind schreibgeschützt (E-4).
 */
export const finPlan = sqliteTable(
	'fin_plan',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		name: text('name').notNull(),
		validFrom: text('valid_from').notNull(),
		/**
		 * Schreibschutz (E-4): `auto` = gesperrt, sobald eine neuere Version gilt; `locked` =
		 * von Hand gesperrt; `unlocked` = trotz neuerer Version bearbeitbar (Entsperren).
		 */
		lockMode: text('lock_mode').notNull().default('auto'),
		/** Zeitpunkt des Sperrens von Hand (für die Spalten neuer Konten, E-23). */
		lockedAt: integer('locked_at', { mode: 'timestamp_ms' }),
		copiedFromId: text('copied_from_id'),
		/**
		 * **Veraltet** (Migration 0020): Die Hauptkonten einer Version stehen in
		 * `fin_plan_main_account`. Die Spalte wird nur noch mitgeschrieben (erstes Hauptkonto
		 * der Version), damit ein Zurückrollen auf den Stand vor 0020 weiter rechnet; sie fällt
		 * in einem späteren Release weg (docs/betrieb.md, Migrationen in zwei Schritten).
		 */
		mainAccountId: text('main_account_id').references(() => finAccount.id, {
			onDelete: 'set null'
		}),
		createdBy: text('created_by').references(() => person.id, { onDelete: 'set null' }),
		createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [uniqueIndex('fin_plan_valid_from_idx').on(t.validFrom)]
);

/**
 * Hauptkonten einer Version (E-21, mehrere Gehaltskonten): Die Kaskade der Version fasst
 * diese Konten zusammen. Beim Anlegen der Version vorbelegt (Vorlage bzw. aktuelle
 * Hauptkonten), damit spätere Änderungen an den Konten gesperrte Versionen nicht verändern.
 * Konten mit Eintrag lassen sich nicht löschen (`restrict`).
 */
export const finPlanMainAccount = sqliteTable(
	'fin_plan_main_account',
	{
		planId: text('plan_id')
			.notNull()
			.references(() => finPlan.id, { onDelete: 'cascade' }),
		accountId: text('account_id')
			.notNull()
			.references(() => finAccount.id, { onDelete: 'restrict' })
	},
	(t) => [
		primaryKey({ columns: [t.planId, t.accountId] }),
		index('fin_plan_main_account_account_idx').on(t.accountId)
	]
);

/** Posten = eine Zeile der Tabelle (US-4). Der Monatsanteil wird berechnet (T-6). */
export const finPlanItem = sqliteTable(
	'fin_plan_item',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		planId: text('plan_id')
			.notNull()
			.references(() => finPlan.id, { onDelete: 'cascade' }),
		/** income, expense, transfer. */
		kind: text('kind', { enum: ITEM_KINDS }).notNull(),
		name: text('name').notNull(),
		categoryId: text('category_id')
			.notNull()
			.references(() => finCategory.id, { onDelete: 'restrict' }),
		/** Beträge der Buchungen gelten je Monat (`month`) oder je Jahr (`year`, ÷ 12). */
		amountBasis: text('amount_basis').notNull().default('month'),
		/** Fälligkeitsmonate als Bitmaske (Bit 0 = Januar), nur Information; 4095 = jeden Monat. */
		dueMonths: integer('due_months').notNull().default(4095),
		/** Buchungstag 1–30, 31 = letzter, 32 = vorletzter Tag im Monat; null = ohne Tag. */
		bookingDay: integer('booking_day'),
		validFrom: text('valid_from'),
		validTo: text('valid_to'),
		/** Ende ist unsicher (E-22): zählt weiter, wird als Hinweis gezeigt. */
		endUncertain: integer('end_uncertain', { mode: 'boolean' }).notNull().default(false),
		/** Anbieter und Vertrags- oder Mitgliedsnummer (Issue #185), leer = nicht angegeben. */
		provider: text('provider').notNull().default(''),
		contractNumber: text('contract_number').notNull().default(''),
		/** Gehört in die Übersicht für die Einkommensteuer (Issue #219). */
		taxRelevant: integer('tax_relevant', { mode: 'boolean' }).notNull().default(false),
		description: text('description').notNull().default(''),
		position: real('position').notNull(),
		/**
		 * Verweis auf einen Kredit (E-20, Stufe 3): Rate oder Sondertilgung. Die Kreditseite zeigt,
		 * wenn Plan und Kredit voneinander abweichen. Ohne Kredit beide null.
		 */
		loanId: text('loan_id').references((): AnySQLiteColumn => finLoan.id, {
			onDelete: 'set null'
		}),
		/** `payment` (Rate) oder `special` (Sondertilgung), nur mit `loan_id`. */
		loanPart: text('loan_part'),
		updatedBy: text('updated_by').references(() => person.id, { onDelete: 'set null' }),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [
		index('fin_plan_item_plan_idx').on(t.planId),
		index('fin_plan_item_loan_idx').on(t.loanId)
	]
);

/**
 * Buchung eines Postens auf ein Konto = eine Zelle der Tabelle (Betrag mit Vorzeichen auf
 * der Basis des Postens). Regeln (Summe 0 bei Umbuchungen usw.) in src/lib/finance/plan.ts.
 */
export const finPlanLeg = sqliteTable(
	'fin_plan_leg',
	{
		itemId: text('item_id')
			.notNull()
			.references(() => finPlanItem.id, { onDelete: 'cascade' }),
		accountId: text('account_id')
			.notNull()
			.references(() => finAccount.id, { onDelete: 'restrict' }),
		amountCents: integer('amount_cents').notNull(),
		/** Reihenfolge der Zielkonten (für den Restcent, T-120). */
		position: integer('position').notNull().default(0)
	},
	(t) => [
		primaryKey({ columns: [t.itemId, t.accountId] }),
		index('fin_plan_leg_account_idx').on(t.accountId)
	]
);

export type FinAccount = typeof finAccount.$inferSelect;
export type FinCategory = typeof finCategory.$inferSelect;
export type FinPlan = typeof finPlan.$inferSelect;
export type FinPlanItem = typeof finPlanItem.$inferSelect;

// ---------------------------------------------------------------------------
// Familienfinanzen Stufe 2: Sparkonten (Issue #114, US-9 bis US-11).

/**
 * Monatsstand eines Kontos (US-9): höchstens einer je Monat, mit dem Tag, an dem er abgelesen
 * wurde (`date`, Issue #224; null = Monatsletzter). Ein fehlender Monat hat
 * **keine Zeile** (Lücke, nicht 0, US-10). `contribution_cents` = „davon eingezahlt“ (E-11),
 * optional, trennt Einzahlungen von Wertänderungen. Ein Konto mit Ständen lässt sich nicht
 * löschen, nur archivieren (Entscheidung E1, Fremdschlüssel `restrict`).
 */
export const finBalance = sqliteTable(
	'fin_balance',
	{
		accountId: text('account_id')
			.notNull()
			.references(() => finAccount.id, { onDelete: 'restrict' }),
		/** Monat `YYYY-MM`. */
		month: text('month').notNull(),
		/** Stichtag `YYYY-MM-DD` im Monat; null (Stände vor Issue #224) = Monatsletzter. */
		date: text('date'),
		/** Stand in Cent, darf negativ sein (Dispo). */
		balanceCents: integer('balance_cents').notNull(),
		contributionCents: integer('contribution_cents'),
		comment: text('comment').notNull().default(''),
		updatedBy: text('updated_by').references(() => person.id, { onDelete: 'set null' }),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [primaryKey({ columns: [t.accountId, t.month] })]
);

/**
 * Abschnitt eines Sparplans (US-11): gilt ab `from_month` bis zum nächsten Abschnitt
 * desselben Kontos. Das Soll je Monat wird berechnet (src/lib/finance/savings.ts), nie
 * gespeichert. `start_balance_cents` null = das Soll läuft aus dem vorigen Abschnitt weiter
 * (beim ersten Abschnitt: 0).
 */
export const finSavingsPlan = sqliteTable(
	'fin_savings_plan',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		accountId: text('account_id')
			.notNull()
			.references(() => finAccount.id, { onDelete: 'cascade' }),
		fromMonth: text('from_month').notNull(),
		startBalanceCents: integer('start_balance_cents'),
		/** Rate je Fälligkeit (Rate am Monatsanfang). */
		rateCents: integer('rate_cents').notNull().default(0),
		/** Monate mit Rate als Bitmaske (Bit 0 = Januar; 4095 = monatlich). */
		rateMonths: integer('rate_months').notNull().default(4095),
		/** Angenommene Rendite p. a. in Tausendstel Prozent (5 % = 5000), Monatszins = ÷ 12 (T-2). */
		returnMilliPct: integer('return_milli_pct').notNull().default(0),
		targetCents: integer('target_cents'),
		targetMonth: text('target_month'),
		updatedBy: text('updated_by').references(() => person.id, { onDelete: 'set null' }),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [uniqueIndex('fin_savings_plan_account_month_idx').on(t.accountId, t.fromMonth)]
);

/**
 * Einmalzahlung in ein Depot: zusätzlich zur Rate des Sparplans, geht wie sie am Anfang von
 * `month` ein und zählt im Soll mit. Mehrere im selben Monat sind möglich.
 */
export const finSavingsDeposit = sqliteTable(
	'fin_savings_deposit',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		accountId: text('account_id')
			.notNull()
			.references(() => finAccount.id, { onDelete: 'cascade' }),
		/** Monat der (ersten) Zahlung `YYYY-MM`. */
		month: text('month').notNull(),
		/** 0 = einmalig, sonst wiederkehrend alle 3, 6 oder 12 Monate (src/lib/finance/deposits.ts). */
		everyMonths: integer('every_months').notNull().default(0),
		/** Nur wiederkehrend: letzter möglicher Monat `YYYY-MM`; null = ohne Ende. */
		toMonth: text('to_month'),
		amountCents: integer('amount_cents').notNull(),
		comment: text('comment').notNull().default(''),
		updatedBy: text('updated_by').references(() => person.id, { onDelete: 'set null' }),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [index('fin_savings_deposit_account_idx').on(t.accountId)]
);

export type FinBalance = typeof finBalance.$inferSelect;
export type FinSavingsPlan = typeof finSavingsPlan.$inferSelect;
export type FinSavingsDeposit = typeof finSavingsDeposit.$inferSelect;

// ---------------------------------------------------------------------------
// Familienfinanzen Stufe 3: Kredite (Issue #114, US-12 bis US-15). Kredite sind keine Konten
// und keine Spalten des Plans (E-23c). Der Tilgungsplan wird berechnet
// (src/lib/finance/loan.ts), nie gespeichert.

/**
 * Annuitätendarlehen (US-12). Gespeichert wird die Rate; die anfängliche Tilgung aus dem
 * Formular rechnet der Parser um (T-139). `convention` legt die Zinsrechnung fest (E-12,
 * vorerst nur `monthly_30_360`).
 */
export const finLoan = sqliteTable('fin_loan', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	name: text('name').notNull(),
	bank: text('bank').notNull().default(''),
	/** Konto, von dem die Rate abgeht (nur Information). */
	accountId: text('account_id').references(() => finAccount.id, { onDelete: 'set null' }),
	principalCents: integer('principal_cents').notNull(),
	/** Auszahlungsdatum `YYYY-MM-DD` (nur Information; gerechnet wird ab der ersten Rate). */
	disbursedOn: text('disbursed_on'),
	/** Monat der ersten Rate `YYYY-MM`. */
	firstPaymentMonth: text('first_payment_month').notNull(),
	/** Sollzins p. a. in Tausendstel Prozent (3,8 % = 3800). */
	rateMilliPct: integer('rate_milli_pct').notNull(),
	paymentCents: integer('payment_cents').notNull(),
	/** Letzter Monat der Zinsbindung `YYYY-MM`. */
	fixedUntilMonth: text('fixed_until_month'),
	/** Sondertilgungsrecht p. a. in Hundertstel Prozent des Darlehens (5 % = 500). */
	specialLimitBp: integer('special_limit_bp'),
	convention: text('convention').notNull().default('monthly_30_360'),
	description: text('description').notNull().default(''),
	createdBy: text('created_by').references(() => person.id, { onDelete: 'set null' }),
	createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
	updatedBy: text('updated_by').references(() => person.id, { onDelete: 'set null' }),
	updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
});

/** Abschnitt ab Monat mit neuem Satz und neuer Rate (Anschlussfinanzierung, US-15). */
export const finLoanPeriod = sqliteTable(
	'fin_loan_period',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		loanId: text('loan_id')
			.notNull()
			.references(() => finLoan.id, { onDelete: 'cascade' }),
		fromMonth: text('from_month').notNull(),
		rateMilliPct: integer('rate_milli_pct').notNull(),
		paymentCents: integer('payment_cents').notNull(),
		updatedBy: text('updated_by').references(() => person.id, { onDelete: 'set null' }),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [uniqueIndex('fin_loan_period_loan_month_idx').on(t.loanId, t.fromMonth)]
);

/**
 * Sondertilgung (US-14, AN-7): `monthly` jeden Monat ab/bis, `yearly` im Monat `month`
 * (1–12) ab/bis, `once` einmal im Monat `from_month`.
 */
export const finLoanSpecial = sqliteTable(
	'fin_loan_special',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		loanId: text('loan_id')
			.notNull()
			.references(() => finLoan.id, { onDelete: 'cascade' }),
		kind: text('kind', { enum: SPECIAL_KINDS }).notNull(),
		month: integer('month'),
		fromMonth: text('from_month').notNull(),
		toMonth: text('to_month'),
		amountCents: integer('amount_cents').notNull(),
		comment: text('comment').notNull().default(''),
		updatedBy: text('updated_by').references(() => person.id, { onDelete: 'set null' }),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [index('fin_loan_special_loan_idx').on(t.loanId)]
);

/** Restschuld laut Bank an einem Tag (US-15), z. B. vom Jahreskontoauszug. */
export const finLoanActual = sqliteTable(
	'fin_loan_actual',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		loanId: text('loan_id')
			.notNull()
			.references(() => finLoan.id, { onDelete: 'cascade' }),
		/** Kalendertag `YYYY-MM-DD`. */
		date: text('date').notNull(),
		residualCents: integer('residual_cents').notNull(),
		comment: text('comment').notNull().default(''),
		updatedBy: text('updated_by').references(() => person.id, { onDelete: 'set null' }),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [uniqueIndex('fin_loan_actual_loan_date_idx').on(t.loanId, t.date)]
);

export type FinLoan = typeof finLoan.$inferSelect;
export type FinLoanPeriod = typeof finLoanPeriod.$inferSelect;
export type FinLoanSpecial = typeof finLoanSpecial.$inferSelect;
export type FinLoanActual = typeof finLoanActual.$inferSelect;

// ---------------------------------------------------------------------------
// Familienfinanzen Stufe 4: Geförderte Altersvorsorge (Issue #114, US-16 bis US-18). Die
// Förderregeln stehen als Fassungen „ab Beitragsjahr“ in der Datenbank, **nicht im Code**:
// Der Code kennt nur die Rechenbausteine (src/lib/finance/subsidy.ts). Erwartete Zulagen und
// staatliche Einzahlungen werden berechnet, nie gespeichert.

/**
 * Fördermodell (US-16), z. B. „Altersvorsorgedepot“ oder „Frühstart-Rente“. `key` merkt sich,
 * aus welcher Vorlage es stammt (`avd`, `riester_old`, `fruehstart`) oder `custom`.
 */
export const finSubsidyModel = sqliteTable('fin_subsidy_model', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	name: text('name').notNull(),
	key: text('key').notNull().default('custom'),
	description: text('description').notNull().default(''),
	createdBy: text('created_by').references(() => person.id, { onDelete: 'set null' }),
	createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
	updatedBy: text('updated_by').references(() => person.id, { onDelete: 'set null' }),
	updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
});

/**
 * Fassung eines Fördermodells ab einem Beitragsjahr (US-16): gilt bis zum Vorjahr der nächsten
 * Fassung. `params` ist JSON (Typ `SubsidyParams`, geprüft durch `parseSubsidyParams`).
 * Quelle ist Pflicht, damit jede Zahl nachvollziehbar bleibt.
 */
export const finSubsidyRule = sqliteTable(
	'fin_subsidy_rule',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		modelId: text('model_id')
			.notNull()
			.references(() => finSubsidyModel.id, { onDelete: 'cascade' }),
		fromYear: integer('from_year').notNull(),
		params: text('params').notNull(),
		source: text('source').notNull(),
		/** Tag der letzten Prüfung `YYYY-MM-DD`. */
		checkedOn: text('checked_on'),
		note: text('note').notNull().default(''),
		updatedBy: text('updated_by').references(() => person.id, { onDelete: 'set null' }),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [uniqueIndex('fin_subsidy_rule_model_year_idx').on(t.modelId, t.fromYear)]
);

/**
 * Vertrag mit Förderung (US-17, US-18) an einem Konto der Art Altersvorsorge. Das
 * Geburtsdatum der berechtigten Person steht hier und nicht an `person` (T-5): Es wird nur
 * für den Berufseinsteigerbonus und die Frühstart-Rente gebraucht und bleibt so im
 * geschützten Bereich.
 */
export const finPension = sqliteTable('fin_pension', {
	accountId: text('account_id')
		.primaryKey()
		.references(() => finAccount.id, { onDelete: 'cascade' }),
	modelId: text('model_id')
		.notNull()
		.references(() => finSubsidyModel.id, { onDelete: 'restrict' }),
	/** Zulageberechtigte Person (bei der Frühstart-Rente das Kind). */
	beneficiaryPersonId: text('beneficiary_person_id').references(() => person.id, {
		onDelete: 'set null'
	}),
	/** Geburtsdatum `YYYY-MM-DD`, optional. */
	birthDate: text('birth_date'),
	/** Erstes Beitragsjahr des Vertrags. */
	fromYear: integer('from_year').notNull(),
	updatedBy: text('updated_by').references(() => person.id, { onDelete: 'set null' }),
	updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
});

/**
 * Kind mit Kinderzulage (US-17). Der Name wird kopiert und bleibt lesbar, wenn die Person
 * gelöscht wird. Gezählt wird ab dem Geburtsjahr bis `until_year` (letztes Jahr mit
 * Kindergeld, leer = offen).
 */
export const finPensionChild = sqliteTable(
	'fin_pension_child',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		accountId: text('account_id')
			.notNull()
			.references(() => finPension.accountId, { onDelete: 'cascade' }),
		personId: text('person_id').references(() => person.id, { onDelete: 'set null' }),
		name: text('name').notNull(),
		birthYear: integer('birth_year').notNull(),
		untilYear: integer('until_year'),
		position: integer('position').notNull().default(0)
	},
	(t) => [index('fin_pension_child_account_idx').on(t.accountId)]
);

/**
 * Beitragsjahr eines Vertrags (US-17): was von Hand eingetragen wird. Ohne
 * `own_contribution_cents` gilt der Eigenbeitrag aus dem Plan. `min_contribution_cents` ist der
 * Mindesteigenbeitrag laut Anbieter (Riester alt, E-13), `tax_benefit_cents` nur Dokumentation
 * (E-14). Die erwartete Zulage wird berechnet.
 */
export const finPensionYear = sqliteTable(
	'fin_pension_year',
	{
		accountId: text('account_id')
			.notNull()
			.references(() => finPension.accountId, { onDelete: 'cascade' }),
		year: integer('year').notNull(),
		ownContributionCents: integer('own_contribution_cents'),
		minContributionCents: integer('min_contribution_cents'),
		receivedCents: integer('received_cents'),
		/** Tag der Gutschrift `YYYY-MM-DD`. */
		receivedOn: text('received_on'),
		taxBenefitCents: integer('tax_benefit_cents'),
		comment: text('comment').notNull().default(''),
		updatedBy: text('updated_by').references(() => person.id, { onDelete: 'set null' }),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [primaryKey({ columns: [t.accountId, t.year] })]
);

export type FinSubsidyModel = typeof finSubsidyModel.$inferSelect;
export type FinSubsidyRule = typeof finSubsidyRule.$inferSelect;
export type FinPension = typeof finPension.$inferSelect;
export type FinPensionChild = typeof finPensionChild.$inferSelect;
export type FinPensionYear = typeof finPensionYear.$inferSelect;

// ---------------------------------------------------------------------------
// Rente (Issue #153, Stufe 1): Einstellungen, Personen, Einnahmen und Zuordnung der
// Plan-Posten. Bedarf, Vermögen, Entnahme und Saldo werden in src/lib/finance/retirement.ts
// berechnet, nie gespeichert.

/**
 * Gemeinsame Einstellungen (R-2, R-4) und Annahmen, höchstens eine Zeile (`id` = `main`).
 * Prozentwerte im Jahr in Tausendstel Prozent, Abzüge in Basispunkten.
 */
export const finRetirement = sqliteTable('fin_retirement', {
	id: text('id').primaryKey(),
	/** Verzehr (true) oder kein Verzehr: Dann bleibt die Kaufkraft des Vermögens erhalten. */
	consume: integer('consume', { mode: 'boolean' }).notNull().default(true),
	/** Verzehr bis zu diesem Alter der jüngsten Person. */
	consumeUntilAge: integer('consume_until_age').notNull().default(95),
	/** Eigene Einstellung für Altersvorsorgekonten; Alter null = wie `consumeUntilAge`. */
	pensionConsume: integer('pension_consume', { mode: 'boolean' }).notNull().default(true),
	pensionUntilAge: integer('pension_until_age'),
	/** Notgroschen: bleibt vom frei verfügbaren Vermögen übrig, in heutiger Kaufkraft. */
	reserveCents: integer('reserve_cents').notNull().default(0),
	/** owned = Eigenheim abbezahlt, loan = mit laufendem Kredit, rent = Miete. */
	housing: text('housing').notNull().default('owned'),
	maintenanceCents: integer('maintenance_cents').notNull().default(0),
	rentCents: integer('rent_cents').notNull().default(0),
	rentGrowthMilliPct: integer('rent_growth_milli_pct').notNull().default(2000),
	inflationMilliPct: integer('inflation_milli_pct').notNull().default(2000),
	/** Jährliche Anpassung der gesetzlichen Renten. */
	pensionGrowthMilliPct: integer('pension_growth_milli_pct').notNull().default(2000),
	/** Rendite von Depots und Altersvorsorge bis zur Rente und des Vermögens in der Rente. */
	returnBeforeMilliPct: integer('return_before_milli_pct').notNull().default(5000),
	returnAfterMilliPct: integer('return_after_milli_pct').notNull().default(3000),
	/** Szenarien „vorsichtig“ und „optimistisch“ (Stufe 2); null = Vorschlag aus den Werten oben. */
	cautiousInflationMilliPct: integer('cautious_inflation_milli_pct'),
	cautiousPensionGrowthMilliPct: integer('cautious_pension_growth_milli_pct'),
	cautiousReturnBeforeMilliPct: integer('cautious_return_before_milli_pct'),
	cautiousReturnAfterMilliPct: integer('cautious_return_after_milli_pct'),
	optimisticInflationMilliPct: integer('optimistic_inflation_milli_pct'),
	optimisticPensionGrowthMilliPct: integer('optimistic_pension_growth_milli_pct'),
	optimisticReturnBeforeMilliPct: integer('optimistic_return_before_milli_pct'),
	optimisticReturnAfterMilliPct: integer('optimistic_return_after_milli_pct'),
	/** Pauschale Abzüge aus Stufe 1; seit Stufe 3 ungenutzt (bleiben für ein Zurückrollen). */
	deductStatutoryBp: integer('deduct_statutory_bp').notNull().default(2000),
	deductCompanyBp: integer('deduct_company_bp').notNull().default(2500),
	deductPrivateBp: integer('deduct_private_bp').notNull().default(1500),
	deductPensionBp: integer('deduct_pension_bp').notNull().default(1500),
	deductAssetsBp: integer('deduct_assets_bp').notNull().default(1000),
	/** Gemeinsame Steuererklärung (Splittingtarif). */
	jointTax: integer('joint_tax', { mode: 'boolean' }).notNull().default(true),
	/** Entwurf der Rentenreform probeweise mitrechnen. */
	reform: integer('reform', { mode: 'boolean' }).notNull().default(false),
	updatedBy: text('updated_by').references(() => person.id, { onDelete: 'set null' }),
	updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
});

/**
 * Elternteil in der Rentenrechnung (R-1, R-3). Das Geburtsdatum steht wie beim
 * Vorsorgevertrag nur im Finanzbereich, nicht an `person` (T-5).
 */
export const finRetirementPerson = sqliteTable('fin_retirement_person', {
	personId: text('person_id')
		.primaryKey()
		.references(() => person.id, { onDelete: 'cascade' }),
	birthDate: text('birth_date').notNull(),
	/** Alter beim gewünschten Rentenbeginn in Monaten (67 Jahre = 804). */
	retireAgeMonths: integer('retire_age_months').notNull(),
	/** statutory = pflichtversichert (KVdR), voluntary = freiwillig gesetzlich, private = privat. */
	insurance: text('insurance').notNull().default('statutory'),
	/** Nur privat: Monatsbeitrag heute, Zuschuss der Rentenversicherung, Steigerung im Jahr. */
	insuranceCents: integer('insurance_cents').notNull().default(0),
	insuranceSubsidyCents: integer('insurance_subsidy_cents').notNull().default(0),
	insuranceGrowthMilliPct: integer('insurance_growth_milli_pct').notNull().default(4000),
	/** Nettogehalt für die Übergangszeit, in der erst ein Elternteil in Rente ist; leer = unbekannt. */
	salaryCents: integer('salary_cents')
});

/** Rente oder andere Einnahme einer Person; Depots und Konten kommen aus `fin_account`. */
export const finRetirementIncome = sqliteTable(
	'fin_retirement_income',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		personId: text('person_id')
			.notNull()
			.references(() => person.id, { onDelete: 'cascade' }),
		/** statutory (höchstens eine je Person), company, private, other. */
		kind: text('kind').notNull(),
		name: text('name').notNull(),
		/** Betrag im Monat; gesetzliche Rente: bei weiteren Beiträgen bis zur Regelaltersgrenze. */
		amountCents: integer('amount_cents').notNull(),
		/** Nur gesetzliche Rente: bisher erreichte Anwartschaft. */
		reachedCents: integer('reached_cents'),
		/** Tag der Renteninformation bzw. Standmitteilung `YYYY-MM-DD`. */
		statedOn: text('stated_on'),
		/** today = in heutiger Kaufkraft, start = in Euro des Jahres, in dem die Zahlung beginnt. */
		valueBasis: text('value_basis').notNull().default('today'),
		/** monthly = Rente, once = einmalige Auszahlung (geht ins Vermögen). */
		payout: text('payout').notNull().default('monthly'),
		/** Erster Monat `YYYY-MM`; leer = mit dem Rentenbeginn der Person. */
		fromMonth: text('from_month'),
		/** Steigerung im Jahr nach Beginn. */
		growthMilliPct: integer('growth_milli_pct').notNull().default(0),
		/** Besteuerung (cohort, yield, full, free); null = üblich für die Art. */
		tax: text('tax'),
		note: text('note').notNull().default(''),
		updatedBy: text('updated_by').references(() => person.id, { onDelete: 'set null' }),
		updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [index('fin_retirement_income_person_idx').on(t.personId)]
);

/**
 * Zuordnung eines Plan-Postens. Schlüssel ist der Name in Kleinbuchstaben: So übersteht die
 * Zuordnung neue Versionen des Plans. Ohne Zeile gilt ein Posten als „noch nicht zugeordnet“.
 */
export const finRetirementItem = sqliteTable('fin_retirement_item', {
	key: text('key').primaryKey(),
	/** auto = Vorschlag der App, keep = bleibt, amount = anderer Betrag, drop = entfällt. */
	mode: text('mode').notNull(),
	amountCents: integer('amount_cents'),
	updatedBy: text('updated_by').references(() => person.id, { onDelete: 'set null' }),
	updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
});

/** Zusätzlicher Bedarf, den es im Plan nicht gibt (z. B. Reisen, Gesundheit). */
export const finRetirementExtra = sqliteTable('fin_retirement_extra', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	name: text('name').notNull(),
	amountCents: integer('amount_cents').notNull(),
	position: real('position').notNull(),
	updatedBy: text('updated_by').references(() => person.id, { onDelete: 'set null' }),
	updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
});

/**
 * Eigene oder geprüfte Fassung der Regelwerte ab einem Jahr (Stufe 3). Ohne Zeile gilt die
 * mitgelieferte Fassung aus `src/lib/finance/retirement-rules.ts`. `params` ist JSON (Typ
 * `RetirementRules`, geprüft durch `readRules`).
 */
export const finRetirementRule = sqliteTable('fin_retirement_rule', {
	fromYear: integer('from_year').primaryKey(),
	params: text('params').notNull(),
	sourcePension: text('source_pension').notNull().default(''),
	sourceHealth: text('source_health').notNull().default(''),
	sourceTax: text('source_tax').notNull().default(''),
	note: text('note').notNull().default(''),
	/** Tag der letzten Prüfung `YYYY-MM-DD`. */
	checkedOn: text('checked_on'),
	updatedBy: text('updated_by').references(() => person.id, { onDelete: 'set null' }),
	updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
});

/** Ausnahme von der Regel, welche Konten für die Rente zählen (Schalter auf „Einnahmen“). */
export const finRetirementAccount = sqliteTable('fin_retirement_account', {
	accountId: text('account_id')
		.primaryKey()
		.references(() => finAccount.id, { onDelete: 'cascade' }),
	included: integer('included', { mode: 'boolean' }).notNull()
});

// ---------------------------------------------------------------------------
// Issue #66: Schule (Stundenplan und Noten)
// ---------------------------------------------------------------------------

/**
 * Stundenplan eines Kindes (Rolle „Kind“, E-7). Gilt ab `valid_from` bis zum Vortag des
 * nächsten Plans derselben Person (kein `valid_to`, so gibt es weder Lücken noch
 * Überschneidungen). Zum Halbjahr entsteht ein neuer Plan als Kopie (US-9).
 * Was davon abhängt (Ferien, „aus um“, Mitnehmen), wird berechnet: `src/lib/school/day.ts`.
 */
export const schoolPlan = sqliteTable(
	'school_plan',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		personId: text('person_id')
			.notNull()
			.references(() => person.id, { onDelete: 'cascade' }),
		/** Erster Tag, an dem der Plan gilt ("YYYY-MM-DD"). */
		validFrom: text('valid_from').notNull(),
		createdBy: text('created_by').references(() => person.id, { onDelete: 'set null' }),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.$defaultFn(() => new Date())
	},
	(t) => [uniqueIndex('school_plan_person_valid_from_idx').on(t.personId, t.validFrom)]
);

/** Zeitraster eines Plans: Stunde `number` von `start` bis `end` ("HH:MM", Wandzeit Berlin). */
export const schoolPeriod = sqliteTable(
	'school_period',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		planId: text('plan_id')
			.notNull()
			.references(() => schoolPlan.id, { onDelete: 'cascade' }),
		number: integer('number').notNull(),
		start: text('start').notNull(),
		end: text('end').notNull()
	},
	(t) => [uniqueIndex('school_period_plan_number_idx').on(t.planId, t.number)]
);

/**
 * Fach eines Plans (je Plan, damit die Kopie zum Halbjahr unabhängig ist). `farbe` ist ein
 * Schlüssel aus der festen Palette (`src/lib/school/colors.ts`), nie freier CSS-Text.
 * `bring` = was an Tagen mit diesem Fach mit muss, mehrere Dinge durch Komma getrennt.
 */
export const schoolSubject = sqliteTable(
	'school_subject',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		planId: text('plan_id')
			.notNull()
			.references(() => schoolPlan.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		kuerzel: text('kuerzel').notNull(),
		farbe: text('farbe').notNull(),
		bring: text('bring')
	},
	(t) => [uniqueIndex('school_subject_plan_name_idx').on(t.planId, sql`lower(${t.name})`)]
);

/** Eintrag im Wochenraster: am `weekday` (1 = Montag … 5 = Freitag) in Stunde `period` das Fach. */
export const schoolLesson = sqliteTable(
	'school_lesson',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		planId: text('plan_id')
			.notNull()
			.references(() => schoolPlan.id, { onDelete: 'cascade' }),
		weekday: integer('weekday').notNull(),
		period: integer('period').notNull(),
		subjectId: text('subject_id')
			.notNull()
			.references(() => schoolSubject.id, { onDelete: 'cascade' })
	},
	(t) => [
		uniqueIndex('school_lesson_plan_slot_idx').on(t.planId, t.weekday, t.period),
		index('school_lesson_subject_idx').on(t.subjectId)
	]
);

/**
 * Betreuung oder AG mit eigener Uhrzeit statt Stundennummer (US-8), z. B. Kernzeit bis 14:00.
 * `kind`: "care" (Betreuung) oder "club" (AG). Zählt für „aus um“.
 */
export const schoolBlock = sqliteTable(
	'school_block',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		planId: text('plan_id')
			.notNull()
			.references(() => schoolPlan.id, { onDelete: 'cascade' }),
		weekday: integer('weekday').notNull(),
		start: text('start').notNull(),
		end: text('end').notNull(),
		title: text('title').notNull(),
		kind: text('kind', { enum: BLOCK_KINDS }).notNull()
	},
	(t) => [index('school_block_plan_idx').on(t.planId)]
);

/**
 * Änderung für einen Tag und ein Kind (US-7). Hängt an der Person, nicht am Plan, damit sie
 * einen Planwechsel übersteht; höchstens eine je Person und Tag.
 * `kind`: "cancel" (Stunden in `periods` fallen aus, z. B. "5,6"), "end_early" (Schluss um
 * `end_time`), "off" (schulfrei, Grund in `reason`) oder "info" (nur Hinweis bzw. Mitnehmen).
 * `bring` = zusätzlich mitnehmen, `note` = Notiz.
 */
export const schoolDayChange = sqliteTable(
	'school_day_change',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		personId: text('person_id')
			.notNull()
			.references(() => person.id, { onDelete: 'cascade' }),
		date: text('date').notNull(),
		kind: text('kind', { enum: CHANGE_KINDS }).notNull(),
		periods: text('periods'),
		endTime: text('end_time'),
		reason: text('reason'),
		bring: text('bring'),
		note: text('note'),
		createdBy: text('created_by').references(() => person.id, { onDelete: 'set null' }),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.$defaultFn(() => new Date())
	},
	(t) => [uniqueIndex('school_day_change_person_date_idx').on(t.personId, t.date)]
);

/**
 * Note eines Kindes (Issue #66, Nachtrag): einfache Liste mit Datum, Fach, Note und Notiz,
 * ohne Gewichtung und Schnitt. Das Fach ist ein **Name als Kopie**, kein Fremdschlüssel,
 * damit Noten einen neuen Plan zum Halbjahr und das Löschen eines Plans überstehen.
 * `grade` ist normiert (`src/lib/school/grades.ts`), z. B. "2-" oder "2,5".
 */
export const schoolGrade = sqliteTable(
	'school_grade',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		personId: text('person_id')
			.notNull()
			.references(() => person.id, { onDelete: 'cascade' }),
		date: text('date').notNull(),
		subject: text('subject').notNull(),
		grade: text('grade').notNull(),
		note: text('note'),
		createdBy: text('created_by').references(() => person.id, { onDelete: 'set null' }),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.$defaultFn(() => new Date())
	},
	(t) => [index('school_grade_person_date_idx').on(t.personId, t.date)]
);

export type SchoolPlan = typeof schoolPlan.$inferSelect;
export type SchoolPeriod = typeof schoolPeriod.$inferSelect;
export type SchoolSubject = typeof schoolSubject.$inferSelect;
export type SchoolLesson = typeof schoolLesson.$inferSelect;
export type SchoolBlock = typeof schoolBlock.$inferSelect;
export type SchoolDayChange = typeof schoolDayChange.$inferSelect;
export type SchoolGrade = typeof schoolGrade.$inferSelect;

/**
 * Kindersparplan (Issue #157): ein virtuelles Sparkonto je Kind bei den Eltern. Gespeichert
 * werden nur der Sparplan (Versionen ab Monat) und die Buchungen der Eltern; Sparraten und
 * Zinsen rechnet `#lib/savings/ledger.ts` daraus. Alle sehen alle Konten, ändern dürfen nur
 * Eltern (nicht am Familiengerät).
 */
export const kidSavingsAccount = sqliteTable('kid_savings_account', {
	id: text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID()),
	personId: text('person_id')
		.notNull()
		.unique()
		.references(() => person.id, { onDelete: 'cascade' }),
	createdAt: integer('created_at', { mode: 'timestamp_ms' })
		.notNull()
		.$defaultFn(() => new Date())
});

/**
 * Version des Sparplans ab `fromMonth` (`YYYY-MM`): Sparrate je Monat in Cent, Zinssatz in
 * Basispunkten (3 % = 300) und Rhythmus der Gutschrift. Je Konto und Monat eine Version.
 */
export const kidSavingsRule = sqliteTable(
	'kid_savings_rule',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		accountId: text('account_id')
			.notNull()
			.references(() => kidSavingsAccount.id, { onDelete: 'cascade' }),
		fromMonth: text('from_month').notNull(),
		rateCents: integer('rate_cents').notNull(),
		interestBp: integer('interest_bp').notNull(),
		interval: text('interval', { enum: INTERVALS }).notNull(),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.$defaultFn(() => new Date())
	},
	(t) => [uniqueIndex('kid_savings_rule_account_month_idx').on(t.accountId, t.fromMonth)]
);

/**
 * Buchung der Eltern: Einzahlung oder Entnahme (Betrag in Cent, immer positiv) oder
 * „Sparrate aussetzen“ für den Monat von `date` (Betrag 0). `note` sieht das Kind im
 * Kontoauszug.
 */
export const kidSavingsEntry = sqliteTable(
	'kid_savings_entry',
	{
		id: text('id')
			.primaryKey()
			.$defaultFn(() => crypto.randomUUID()),
		accountId: text('account_id')
			.notNull()
			.references(() => kidSavingsAccount.id, { onDelete: 'cascade' }),
		date: text('date').notNull(),
		kind: text('kind', { enum: ENTRY_KINDS }).notNull(),
		cents: integer('cents').notNull(),
		note: text('note').notNull().default(''),
		createdBy: text('created_by').references(() => person.id, { onDelete: 'set null' }),
		createdAt: integer('created_at', { mode: 'timestamp_ms' })
			.notNull()
			.$defaultFn(() => new Date())
	},
	(t) => [index('kid_savings_entry_account_date_idx').on(t.accountId, t.date)]
);

export type KidSavingsAccount = typeof kidSavingsAccount.$inferSelect;
export type KidSavingsRule = typeof kidSavingsRule.$inferSelect;
export type KidSavingsEntry = typeof kidSavingsEntry.$inferSelect;
