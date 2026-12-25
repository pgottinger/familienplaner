/**
 * Abgleich Google Kalender → SQLite-Cache.
 *
 * Entscheidung (Phase 2): inkrementell mit `syncToken`, ergänzt um einen täglichen
 * Voll-Abgleich.
 * - Laut Google-Doku (events.list, guides/sync) sind `timeMin`/`timeMax` zusammen mit
 *   `syncToken` verboten; die übrigen Parameter (`singleEvents=true`) müssen denen des
 *   Erst-Abgleichs entsprechen. Das Zeitfenster des Erst-Abgleichs bleibt dabei NICHT
 *   erhalten: Inkrementell kommen Änderungen an allen Terminen, auch alten oder weit
 *   entfernten, und gelöschte Termine immer (als `status: "cancelled"`).
 * - Deshalb Voll-Abgleich nur mit `timeMin` = heute − PAST_DAYS (alte Termine bleiben
 *   draußen) und ohne `timeMax` – mit `timeMax` fehlten später angelegte Instanzen, die
 *   nach dem Fenster liegen, für immer, weil der Token sie nie nachliefert.
 * - Endlose Serien: `singleEvents=true` ohne `timeMax` lässt Google Instanzen weit in die
 *   Zukunft liefern. Gespeichert wird nur bis heute + FUTURE_DAYS (Horizont). Damit
 *   neue Tage in den Horizont nachrücken und kleine Unstimmigkeiten (z. B. gekürzte
 *   Serien) verschwinden, wird einmal täglich der Token verworfen und voll abgeglichen
 *   (bei einem Familienkalender wenige hundert Termine, 1–2 Anfragen).
 * - Alle 5 Minuten (und beim Öffnen der Ansicht) daher nur ein billiger inkrementeller
 *   Abruf; ohne Änderungen wird nichts geschrieben (schont die SD-Karte).
 * - 410 Gone → Token verwerfen, Voll-Abgleich. Fehler landen deutsch in `lastError`,
 *   es wird nie geworfen.
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../auth/db-type.ts';
import { calendarEvent, calendarSyncState, type CalendarEventRow } from '../db/schema.ts';
import { todayInBerlin } from '../todos/dates.ts';
import { CalendarApiError, type EventsPage, type GoogleEvent, type ListEvents } from './google.ts';
import { addDays, toLocalSpan, zonedTimeToInstant } from './time.ts';
import { webUrlOrNull } from '../../url.ts';

export const STATE_ID = 'google';
/** Vergangene Tage, die beim Voll-Abgleich geladen werden. */
export const PAST_DAYS = 92;
/** Gespeicherter Horizont in die Zukunft. */
export const FUTURE_DAYS = 550;
/** Abstand zwischen Voll-Abgleichen. */
export const FULL_SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;
/** Schutz gegen endloses Blättern. */
const MAX_PAGES = 50;
const PAGE_SIZE = '2500';

export interface SyncResult {
	ok: boolean;
	full: boolean;
	/** Cache hat sich geändert (→ Live-Meldung). */
	changed: boolean;
	error?: string;
}

class SyncTokenExpired extends Error {}

/** Alle Seiten einer Abfrage; liefert Termine und den neuen Sync-Token. */
async function fetchAll(
	listEvents: ListEvents,
	params: Record<string, string>
): Promise<{ items: GoogleEvent[]; nextSyncToken: string | null }> {
	const items: GoogleEvent[] = [];
	let pageToken: string | undefined;
	for (let i = 0; i < MAX_PAGES; i++) {
		let page: EventsPage;
		try {
			page = await listEvents(pageToken ? { ...params, pageToken } : params);
		} catch (err) {
			if (err instanceof CalendarApiError && err.status === 410 && params.syncToken) {
				throw new SyncTokenExpired();
			}
			throw err;
		}
		items.push(...(page.items ?? []));
		if (page.nextPageToken) {
			pageToken = page.nextPageToken;
			continue;
		}
		return { items, nextSyncToken: page.nextSyncToken ?? null };
	}
	throw new CalendarApiError('Zu viele Termine im Kalender (Abbruch nach 50 Seiten).', 0);
}

/** Gäste-E-Mails für die Zuordnung (klein; ohne abgelehnte Gäste und Räume). */
export function attendeeEmails(e: GoogleEvent): string[] {
	return (e.attendees ?? [])
		.filter((a) => a.email && !a.resource && a.responseStatus !== 'declined')
		.map((a) => a.email!.trim().toLowerCase());
}

/** Google-Termin → Cache-Zeile; null, wenn unbrauchbar oder außerhalb des Horizonts. */
export function toRow(e: GoogleEvent, horizonDate: string): CalendarEventRow | null {
	if (!e.id || !e.start) return null;
	const span = toLocalSpan(e.start, e.end);
	if (!span || span.startDate > horizonDate) return null;
	const attendees = attendeeEmails(e);
	return {
		id: e.id,
		summary: e.summary ?? '',
		allDay: span.allDay,
		startRaw: (e.start.date ?? e.start.dateTime)!,
		endRaw: (e.end?.date ?? e.end?.dateTime) || (e.start.date ?? e.start.dateTime)!,
		startDate: span.startDate,
		endDate: span.endDate,
		startTime: span.startTime,
		endTime: span.endTime,
		location: e.location?.trim() || null,
		description: e.description?.trim() || null,
		htmlLink: webUrlOrNull(e.htmlLink),
		attendees: JSON.stringify(attendees),
		status: e.status ?? null,
		updated: e.updated ?? null,
		recurringEventId: e.recurringEventId ?? null
	};
}

function fingerprint(db: Db): Map<string, string> {
	const rows = db
		.select({ id: calendarEvent.id, updated: calendarEvent.updated, s: calendarEvent.startRaw })
		.from(calendarEvent)
		.all();
	return new Map(rows.map((r) => [r.id, `${r.updated}|${r.s}`]));
}

function saveState(db: Db, values: Partial<typeof calendarSyncState.$inferInsert>) {
	db.insert(calendarSyncState)
		.values({ id: STATE_ID, ...values })
		.onConflictDoUpdate({ target: calendarSyncState.id, set: values })
		.run();
}

export function getSyncState(db: Db) {
	return db.select().from(calendarSyncState).where(eq(calendarSyncState.id, STATE_ID)).get();
}

async function fullSync(
	db: Db,
	calendarId: string,
	listEvents: ListEvents,
	now: Date
): Promise<boolean> {
	const today = todayInBerlin(now);
	const timeMin = zonedTimeToInstant(`${addDays(today, -PAST_DAYS)}T00:00`).toISOString();
	const { items, nextSyncToken } = await fetchAll(listEvents, {
		singleEvents: 'true',
		maxResults: PAGE_SIZE,
		timeMin
	});
	const horizon = addDays(today, FUTURE_DAYS);
	const rows = items
		.filter((e) => e.status !== 'cancelled')
		.map((e) => toRow(e, horizon))
		.filter((r): r is CalendarEventRow => r !== null);

	return db.transaction((tx) => {
		const before = fingerprint(tx);
		tx.delete(calendarEvent).run();
		const seen = new Set<string>();
		for (const row of rows) {
			if (seen.has(row.id)) continue;
			seen.add(row.id);
			tx.insert(calendarEvent).values(row).run();
		}
		saveState(tx, {
			calendarId,
			syncToken: nextSyncToken,
			lastSyncAt: now,
			lastFullSyncAt: now,
			lastError: null,
			lastErrorAt: null
		});
		const after = fingerprint(tx);
		if (before.size !== after.size) return true;
		for (const [id, fp] of after) if (before.get(id) !== fp) return true;
		return false;
	});
}

async function incrementalSync(
	db: Db,
	syncToken: string,
	listEvents: ListEvents,
	now: Date
): Promise<boolean> {
	const { items, nextSyncToken } = await fetchAll(listEvents, {
		singleEvents: 'true',
		maxResults: PAGE_SIZE,
		syncToken
	});
	const horizon = addDays(todayInBerlin(now), FUTURE_DAYS);
	return db.transaction((tx) => {
		for (const e of items) {
			if (!e.id) continue;
			const row = e.status === 'cancelled' ? null : toRow(e, horizon);
			if (row) {
				tx.insert(calendarEvent)
					.values(row)
					.onConflictDoUpdate({ target: calendarEvent.id, set: row })
					.run();
				// Einzeltermin wurde zur Serie: die alte Zeile trägt die ID des Masters
				// (Google meldet sie nicht zuverlässig als gelöscht).
				if (e.recurringEventId) {
					tx.delete(calendarEvent).where(eq(calendarEvent.id, e.recurringEventId)).run();
				} else {
					// Serie wurde zum Einzeltermin: übrige Instanzen entfernen.
					tx.delete(calendarEvent).where(eq(calendarEvent.recurringEventId, e.id)).run();
				}
			} else {
				tx.delete(calendarEvent).where(eq(calendarEvent.id, e.id)).run();
				// Ganze Serie gelöscht: Instanzen hängen über recurringEventId daran.
				if (e.status === 'cancelled' && !e.recurringEventId) {
					tx.delete(calendarEvent).where(eq(calendarEvent.recurringEventId, e.id)).run();
				}
			}
		}
		saveState(tx, {
			// Ohne neuen Token (sollte nicht vorkommen) beim nächsten Mal voll abgleichen.
			syncToken: nextSyncToken,
			lastSyncAt: now,
			lastError: null,
			lastErrorAt: null
		});
		return items.length > 0;
	});
}

/**
 * Ein Abgleich (inkrementell oder voll, siehe oben). Wirft nie; Fehler stehen danach
 * in `calendar_sync_state.last_error`.
 */
export async function syncCalendar(
	db: Db,
	calendarId: string,
	listEvents: ListEvents,
	now: Date = new Date()
): Promise<SyncResult> {
	const state = getSyncState(db);
	const needFull =
		!state?.syncToken ||
		state.calendarId !== calendarId ||
		!state.lastFullSyncAt ||
		now.getTime() - state.lastFullSyncAt.getTime() >= FULL_SYNC_INTERVAL_MS;
	try {
		if (!needFull) {
			try {
				const changed = await incrementalSync(db, state.syncToken!, listEvents, now);
				return { ok: true, full: false, changed };
			} catch (err) {
				if (!(err instanceof SyncTokenExpired)) throw err;
				// 410 Gone: Token ungültig → Voll-Abgleich
			}
		}
		const changed = await fullSync(db, calendarId, listEvents, now);
		return { ok: true, full: true, changed };
	} catch (err) {
		const message =
			err instanceof CalendarApiError
				? err.message
				: 'Unerwarteter Fehler beim Abgleich mit Google Kalender.';
		console.error(
			'[kalender] Abgleich fehlgeschlagen:',
			message,
			err instanceof CalendarApiError ? '' : err
		);
		try {
			saveState(db, { lastError: message, lastErrorAt: now });
		} catch {
			// DB-Fehler nicht weiterreichen
		}
		return { ok: false, full: needFull, changed: false, error: message };
	}
}
