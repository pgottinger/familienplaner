/**
 * Kalender-Backend (Phase 2) – öffentliche Schnittstelle.
 * Termine kommen aus einem SQLite-Cache des Google-Familienkalenders; den Abgleich
 * beschreibt sync.ts. Kalender-ID und Dienstkonto-Schlüssel pflegen Admins unter
 * Einstellungen → Google Kalender (settings.ts); fehlen sie, ist der Kalender
 * „nicht eingerichtet“: kein Abgleich, keine Fehler.
 */
import type {
	CalendarEvent,
	CalendarStatus,
	EditScope,
	EditableCalendarEvent,
	NewCalendarEvent
} from '../../calendar/types.ts';
import type { Db } from '../auth/db-type.ts';
import { publish } from '../events.ts';
import { UNSUPPORTED_RECURRENCE, buildPatch, toEditable } from './edit.ts';
import {
	CalendarApiError,
	EVENT_GONE,
	createGoogleClient,
	type GoogleClient,
	type GoogleEvent
} from './google.ts';
import {
	deleteCalendarSettings,
	readCalendarConfig,
	writeCalendarSettings,
	type CalendarConfig,
	type ServiceAccountKey
} from './settings.ts';
import { findCachedEventId, loadPersonRefs, queryEvents, queryEventsForPerson } from './store.ts';
import { getSyncState, syncCalendar } from './sync.ts';
import { buildInsertBody } from './write.ts';

export type { CalendarEvent, CalendarStatus };

/** Abstand des regelmäßigen Abgleichs im Server-Prozess. */
export const SYNC_INTERVAL_MS = 5 * 60 * 1000;

// --- Zugangsdaten ---------------------------------------------------------------

/** Zwischengespeicherte Zugangsdaten (undefined = noch nicht gelesen) und der Client dazu. */
let config: CalendarConfig | null | undefined;
let cachedClient: GoogleClient | null = null;
/** Laufender Abgleich (Promise-Sperre). */
let running: Promise<void> | null = null;

function currentConfig(db: Db): CalendarConfig | null {
	if (config === undefined) config = readCalendarConfig(db);
	return config;
}

async function loadConfig(): Promise<CalendarConfig | null> {
	const { db } = await import('../db/index.ts');
	return currentConfig(db);
}

/** Nach einer Änderung der Zugangsdaten: neu lesen, Token verwerfen. */
function resetConfig(): void {
	config = undefined;
	cachedClient = null;
}

/**
 * Speichert Kalender-ID und (optional) einen neuen Schlüssel, gleicht danach ab
 * (höchstens `timeoutMs`) und meldet `calendar` live. Das Ergebnis des Abgleichs steht
 * anschließend in `getCalendarStatus`.
 */
export async function saveCalendarSettings(
	db: Db,
	values: { calendarId: string; key: ServiceAccountKey | null },
	personId: string,
	timeoutMs = 10_000
): Promise<void> {
	if (running) await running;
	writeCalendarSettings(db, values, personId);
	resetConfig();
	console.info('[kalender] Zugangsdaten geändert');
	await syncWithin(timeoutMs);
	publish({ topic: 'calendar' });
}

/** Entfernt die Anbindung samt zwischengespeicherter Termine (in Google bleibt alles). */
export async function removeCalendarSettings(db: Db): Promise<void> {
	if (running) await running;
	deleteCalendarSettings(db);
	resetConfig();
	console.info('[kalender] Anbindung entfernt');
	publish({ topic: 'calendar' });
}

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
	const configured = currentConfig(db) !== null;
	const state = getSyncState(db);
	return {
		configured,
		lastSyncAt: state?.lastSyncAt?.getTime() ?? null,
		lastError: configured ? (state?.lastError ?? null) : null
	};
}

// --- Abgleich -----------------------------------------------------------------

function getClient(cfg: CalendarConfig): GoogleClient {
	cachedClient ??= createGoogleClient({ calendarId: cfg.calendarId, key: cfg.key });
	return cachedClient;
}

/** Client für Schreibzugriffe; null = nicht eingerichtet. */
async function writeClient(): Promise<GoogleClient | null> {
	const cfg = await loadConfig();
	return cfg ? getClient(cfg) : null;
}

/** Ein Abgleich; läuft schon einer, wird auf diesen gewartet (Promise-Sperre). */
function runSync(): Promise<void> {
	running ??= (async () => {
		try {
			const { db } = await import('../db/index.ts');
			const cfg = currentConfig(db);
			if (!cfg) return;
			const result = await syncCalendar(db, cfg.calendarId, getClient(cfg).listEvents);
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
	try {
		if (!running) {
			const { db } = await import('../db/index.ts');
			if (!currentConfig(db)) return;
			const state = getSyncState(db);
			// Auch fehlgeschlagene Versuche zählen, damit ein Ausfall nicht jeden Seitenaufruf bremst.
			const last = Math.max(state?.lastSyncAt?.getTime() ?? 0, state?.lastErrorAt?.getTime() ?? 0);
			if (Date.now() - last < maxAgeMs) return;
		}
		await syncWithin(timeoutMs);
	} catch (err) {
		console.error('[kalender] syncIfStale', err);
	}
}

/** Abgleich anstoßen und höchstens `timeoutMs` darauf warten. */
async function syncWithin(timeoutMs: number): Promise<void> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	await Promise.race([
		runSync(),
		new Promise<void>((done) => {
			timer = setTimeout(done, timeoutMs);
		})
	]);
	clearTimeout(timer);
}

const SCHEDULER_KEY = Symbol.for('familienplaner.calendarScheduler');

/**
 * Startet den Abgleich alle 5 Minuten im laufenden Server (aus `init` in
 * hooks.server.ts; nicht beim Build/Prerender). Mehrfache Aufrufe (z. B. nach
 * HMR im Dev-Server) starten keinen zweiten Timer. Läuft auch ohne Zugangsdaten
 * (dann tut der Abgleich nichts), damit eine spätere Einrichtung ohne Neustart greift.
 */
export function startCalendarScheduler(): void {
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
/**
 * Legt einen Termin an und gleicht danach ab. `cachedId` ist die ID im Cache (bei Serien
 * die erste Instanz), an die Fotos gehängt werden können; null, wenn der Abgleich fehlte.
 */
export async function createEvent(
	input: NewCalendarEvent
): Promise<{ ok: true; id: string; cachedId: string | null } | { ok: false; error: string }> {
	try {
		const client = await writeClient();
		if (!client) return NOT_CONFIGURED;
		const { db } = await import('../db/index.ts');
		const body = buildInsertBody(input, loadPersonRefs(db));
		if (!body) return { ok: false, error: PERSONS_UNENCODABLE };
		const created = await client.insertEvent(body);
		await afterWrite();
		return { ok: true, id: created.id, cachedId: findCachedEventId(db, created.id) };
	} catch (err) {
		return failure(err, 'Termin anlegen');
	}
}

const NOT_CONFIGURED = {
	ok: false as const,
	error: 'Der Google Kalender ist nicht eingerichtet (Einstellungen → Google Kalender).'
};
const PERSONS_UNENCODABLE =
	'Die ausgewählten Personen lassen sich nicht eindeutig im Titel kennzeichnen – bitte die Kürzel prüfen.';

/** Nach einer Änderung: abgleichen (auch wenn gerade einer lief) und live melden. */
async function afterWrite(): Promise<void> {
	if (running) await running;
	await runSync();
	publish({ topic: 'calendar' });
}

function failure(err: unknown, what: string): { ok: false; error: string } {
	if (err instanceof CalendarApiError) return { ok: false, error: err.message };
	console.error(`[kalender] ${what} fehlgeschlagen`, err);
	return { ok: false, error: `Unerwarteter Fehler: ${what} fehlgeschlagen.` };
}

/** Liest einen Termin frisch; abgesagte gelten als nicht vorhanden. */
async function fetchLive(client: GoogleClient, id: string): Promise<GoogleEvent> {
	const event = await client.getEvent(id);
	if (event.status === 'cancelled') throw new CalendarApiError(EVENT_GONE, 410);
	return event;
}

/**
 * Ziel einer Änderung: bei scope 'series' und einer Serieninstanz der Serien-Master,
 * sonst der Termin selbst.
 */
async function resolveTarget(
	client: GoogleClient,
	id: string,
	scope: EditScope
): Promise<{ instance: GoogleEvent; target: GoogleEvent }> {
	const instance = await fetchLive(client, id);
	if (scope === 'series' && instance.recurringEventId) {
		return { instance, target: await fetchLive(client, instance.recurringEventId) };
	}
	return { instance, target: instance };
}

/**
 * Liest einen Termin frisch aus Google zum Bearbeiten. `id` ist die ID aus
 * CalendarEvent (bei Serien die Instanz); mit scope 'series' wird die Serie
 * (recurringEventId) geladen. Wirft nie.
 */
export async function getEditableEvent(
	id: string,
	scope: EditScope
): Promise<{ ok: true; event: EditableCalendarEvent } | { ok: false; error: string }> {
	try {
		const client = await writeClient();
		if (!client) return NOT_CONFIGURED;
		const { db } = await import('../db/index.ts');
		const persons = loadPersonRefs(db);
		const { instance, target } = await resolveTarget(client, id, scope);
		const isRecurring = Boolean(instance.recurringEventId || instance.recurrence?.length);
		const master =
			target.recurrence?.length || !instance.recurringEventId
				? target
				: await fetchLive(client, instance.recurringEventId);
		const masterEditable = toEditable(master, persons);
		const seriesEditable = !isRecurring || (masterEditable?.recurrence ?? null) !== null;
		if (scope === 'series' && isRecurring && !seriesEditable) {
			return { ok: false, error: UNSUPPORTED_RECURRENCE };
		}
		const editable = target === master ? masterEditable : toEditable(target, persons);
		if (!editable) return { ok: false, error: 'Der Termin hat ungültige Zeitangaben.' };
		const event = editable.event;
		// Instanz einer Serie: Wiederholung gehört zur Serie.
		if (target.recurringEventId) event.recurrence = { frequency: 'none', end: { type: 'never' } };
		return {
			ok: true,
			event: {
				id: target.id,
				scope,
				isRecurring,
				seriesEditable,
				event,
				htmlLink: target.htmlLink ?? null
			}
		};
	} catch (err) {
		return failure(err, 'Termin laden');
	}
}

/**
 * Ändert einen Termin per PATCH (Gäste, Erinnerungen, Farbe usw. bleiben erhalten),
 * danach Abgleich + Live. Die Wiederholung wird bei der Serie bzw. einem Einzeltermin
 * gesetzt (so wird aus einem Einzeltermin auch eine Serie), bei einer Instanz nie.
 */
export async function updateEvent(
	id: string,
	scope: EditScope,
	input: NewCalendarEvent
): Promise<{ ok: true } | { ok: false; error: string }> {
	try {
		const client = await writeClient();
		if (!client) return NOT_CONFIGURED;
		const { db } = await import('../db/index.ts');
		const persons = loadPersonRefs(db);
		const { target } = await resolveTarget(client, id, scope);
		const withRecurrence = !target.recurringEventId;
		if (withRecurrence && target.recurrence?.length && !toEditable(target, persons)?.recurrence) {
			return { ok: false, error: UNSUPPORTED_RECURRENCE };
		}
		const patch = buildPatch(target, input, persons, withRecurrence);
		if (!patch) return { ok: false, error: PERSONS_UNENCODABLE };
		await client.patchEvent(target.id, patch);
		await afterWrite();
		return { ok: true };
	} catch (err) {
		return failure(err, 'Termin ändern');
	}
}

/** Löscht einen Termin (Instanz oder ganze Serie), danach Abgleich + Live. Schon gelöscht = ok. */
export async function deleteEvent(
	id: string,
	scope: EditScope
): Promise<{ ok: true } | { ok: false; error: string }> {
	try {
		const client = await writeClient();
		if (!client) return NOT_CONFIGURED;
		let targetId = id;
		if (scope === 'series') {
			try {
				const instance = await client.getEvent(id);
				targetId = instance.recurringEventId ?? id;
			} catch (err) {
				// Instanz schon weg: nichts mehr zu tun.
				if (!(err instanceof CalendarApiError && (err.status === 404 || err.status === 410)))
					throw err;
			}
		}
		await client.deleteEvent(targetId);
		await afterWrite();
		return { ok: true };
	} catch (err) {
		return failure(err, 'Termin löschen');
	}
}
