/**
 * Kalender-Backend (Phase 2) – öffentliche Schnittstelle.
 * Termine kommen aus einem SQLite-Cache des Google-Familienkalenders; den Abgleich
 * beschreibt sync.ts. Ohne GOOGLE_CALENDAR_ID / GOOGLE_SERVICE_ACCOUNT_FILE ist der
 * Kalender „nicht eingerichtet“: kein Abgleich, keine Fehler.
 */
import { resolve } from 'node:path';
import { GOOGLE_CALENDAR_ID, GOOGLE_SERVICE_ACCOUNT_FILE } from '$app/env/private';
import type { CalendarEvent, CalendarStatus, NewCalendarEvent } from '../../calendar/types.ts';
import type { Db } from '../auth/db-type.ts';
import { publish } from '../events.ts';
import { CalendarApiError, createGoogleClient, type GoogleClient } from './google.ts';
import { loadPersonRefs, queryEvents, queryEventsForPerson } from './store.ts';
import { getSyncState, syncCalendar } from './sync.ts';
import { buildInsertBody } from './write.ts';

export type { CalendarEvent, CalendarStatus };

/** Abstand des regelmäßigen Abgleichs im Server-Prozess. */
export const SYNC_INTERVAL_MS = 5 * 60 * 1000;

const configured = Boolean(GOOGLE_CALENDAR_ID && GOOGLE_SERVICE_ACCOUNT_FILE);

/** Termine, die den Zeitraum [fromDate, toDate] (inklusive) berühren, sortiert nach Beginn. */
export function listEvents(db: Db, fromDate: string, toDate: string): CalendarEvent[] {
	return queryEvents(db, fromDate, toDate);
}

/** Termine, denen die Person zugeordnet ist (ohne reine „Familie“-Termine), ab `fromDate` für `days` Tage. */
export function listEventsForPerson(
	db: Db,
	personId: string,
	fromDate: string,
	days: number
): CalendarEvent[] {
	return queryEventsForPerson(db, personId, fromDate, days);
}

export function getCalendarStatus(db: Db): CalendarStatus {
	const state = getSyncState(db);
	return {
		configured,
		lastSyncAt: state?.lastSyncAt?.getTime() ?? null,
		lastError: configured ? (state?.lastError ?? null) : null
	};
}

// --- Abgleich -----------------------------------------------------------------

let client: GoogleClient | null = null;
let running: Promise<void> | null = null;

function getClient(): GoogleClient {
	client ??= createGoogleClient({
		calendarId: GOOGLE_CALENDAR_ID,
		keyFile: resolve(process.cwd(), GOOGLE_SERVICE_ACCOUNT_FILE)
	});
	return client;
}

/** Ein Abgleich; läuft schon einer, wird auf diesen gewartet (Promise-Sperre). */
function runSync(): Promise<void> {
	if (!configured) return Promise.resolve();
	running ??= (async () => {
		try {
			const { db } = await import('../db/index.ts');
			const result = await syncCalendar(db, GOOGLE_CALENDAR_ID, getClient().listEvents);
			if (result.changed) publish({ topic: 'calendar' });
		} catch (err) {
			// syncCalendar wirft nicht; das hier fängt nur Unvorhergesehenes (z. B. DB-Import).
			console.error('[kalender] Abgleich fehlgeschlagen', err);
		} finally {
			running = null;
		}
	})();
	return running;
}

/**
 * Stößt einen Abgleich an, wenn der letzte älter als `maxAgeMs` ist (z. B. beim Öffnen
 * der Kalenderseite). Wartet höchstens `timeoutMs`, wirft nie.
 */
export async function syncIfStale(maxAgeMs: number, timeoutMs: number): Promise<void> {
	if (!configured) return;
	try {
		if (!running) {
			const { db } = await import('../db/index.ts');
			const state = getSyncState(db);
			// Auch fehlgeschlagene Versuche zählen, damit ein Ausfall nicht jeden Seitenaufruf bremst.
			const last = Math.max(state?.lastSyncAt?.getTime() ?? 0, state?.lastErrorAt?.getTime() ?? 0);
			if (Date.now() - last < maxAgeMs) return;
		}
		let timer: ReturnType<typeof setTimeout> | undefined;
		await Promise.race([
			runSync(),
			new Promise<void>((done) => {
				timer = setTimeout(done, timeoutMs);
			})
		]);
		clearTimeout(timer);
	} catch (err) {
		console.error('[kalender] syncIfStale', err);
	}
}

const SCHEDULER_KEY = Symbol.for('familienplaner.calendarScheduler');

/**
 * Startet den Abgleich alle 5 Minuten im laufenden Server (aus `init` in
 * hooks.server.ts; nicht beim Build/Prerender). Mehrfache Aufrufe (z. B. nach
 * HMR im Dev-Server) starten keinen zweiten Timer.
 */
export function startCalendarScheduler(): void {
	if (!configured) return;
	const g = globalThis as Record<symbol, unknown>;
	if (g[SCHEDULER_KEY]) return;
	const timer = setInterval(() => void runSync(), SYNC_INTERVAL_MS);
	timer.unref();
	g[SCHEDULER_KEY] = timer;
	// Erster Abgleich kurz nach dem Start, ohne den Start zu verzögern.
	setTimeout(() => void runSync(), 1000).unref();
}

/**
 * Legt einen Termin im Google-Familienkalender an (Personen als Titel-Präfix, siehe
 * write.ts), gleicht danach ab und meldet `calendar` live. Wirft nie.
 */
export async function createEvent(
	input: NewCalendarEvent
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
	if (!configured) {
		return {
			ok: false,
			error:
				'Der Google Kalender ist nicht eingerichtet (GOOGLE_CALENDAR_ID und Schlüsseldatei fehlen).'
		};
	}
	try {
		const { db } = await import('../db/index.ts');
		const body = buildInsertBody(input, loadPersonRefs(db));
		if (!body) {
			return {
				ok: false,
				error:
					'Die ausgewählten Personen lassen sich nicht eindeutig im Titel kennzeichnen – bitte die Kürzel prüfen.'
			};
		}
		const created = await getClient().insertEvent(body);
		// Ein schon laufender Abgleich hat den neuen Termin evtl. noch nicht gesehen.
		if (running) await running;
		await runSync();
		publish({ topic: 'calendar' });
		return { ok: true, id: created.id };
	} catch (err) {
		if (err instanceof CalendarApiError) return { ok: false, error: err.message };
		console.error('[kalender] Termin anlegen fehlgeschlagen', err);
		return { ok: false, error: 'Unerwarteter Fehler beim Anlegen des Termins.' };
	}
}
