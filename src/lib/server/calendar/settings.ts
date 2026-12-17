/**
 * Zugangsdaten des Google-Familienkalenders (Issue #57): Kalender-ID und Schlüssel des
 * Dienstkontos. Admins pflegen sie unter Einstellungen → Google Kalender; gespeichert
 * werden sie in `app_setting` (Datenbank unter /data, also auch im Backup).
 *
 * Der private Schlüssel verlässt dieses Modul nur in Richtung Google-Client: nie loggen,
 * nie in Fehlermeldungen übernehmen, nie an den Browser geben (dafür `readCalendarSettings`).
 */
import { createPrivateKey } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../auth/db-type.ts';
import { appSetting, calendarEvent, calendarSyncState } from '../db/schema.ts';

const CALENDAR_ID = 'google.calendarId';
const SERVICE_ACCOUNT_KEY = 'google.serviceAccountKey';

/** Die Felder der JSON-Schlüsseldatei, die der Client braucht (mehr wird nicht gespeichert). */
export interface ServiceAccountKey {
	client_email: string;
	private_key: string;
	token_uri?: string;
}

export interface CalendarConfig {
	calendarId: string;
	key: ServiceAccountKey;
}

/** Was die Einstellungsseite anzeigen darf – ohne privaten Schlüssel. */
export interface CalendarSettingsView {
	calendarId: string;
	/** E-Mail des Dienstkontos (für die Freigabe des Kalenders); null = kein Schlüssel. */
	serviceAccountEmail: string | null;
}

/** Obergrenze für die hochgeladene Schlüsseldatei (echte Dateien haben ca. 2,4 KB). */
export const MAX_KEY_FILE_BYTES = 16 * 1024;

const KEY_INVALID =
	'Das ist keine gültige Schlüsseldatei eines Google-Dienstkontos (JSON mit client_email und private_key).';

/**
 * Prüft den Inhalt einer JSON-Schlüsseldatei. Die Fehlermeldungen enthalten nichts aus
 * der Datei selbst.
 */
export function parseServiceAccountKey(
	text: string
): { ok: true; key: ServiceAccountKey } | { ok: false; error: string } {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		return { ok: false, error: KEY_INVALID };
	}
	if (typeof parsed !== 'object' || parsed === null) return { ok: false, error: KEY_INVALID };
	const raw = parsed as Record<string, unknown>;
	if (raw.type !== undefined && raw.type !== 'service_account') {
		return {
			ok: false,
			error: 'Die Datei gehört nicht zu einem Dienstkonto (type ist nicht „service_account“).'
		};
	}
	const email = raw.client_email;
	const privateKey = raw.private_key;
	if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+$/.test(email)) {
		return { ok: false, error: KEY_INVALID };
	}
	if (typeof privateKey !== 'string') return { ok: false, error: KEY_INVALID };
	try {
		createPrivateKey(privateKey);
	} catch {
		return { ok: false, error: 'Der private Schlüssel in der Datei ist ungültig.' };
	}
	const key: ServiceAccountKey = { client_email: email, private_key: privateKey };
	if (typeof raw.token_uri === 'string') {
		if (!/^https:\/\/[^\s]+$/.test(raw.token_uri)) return { ok: false, error: KEY_INVALID };
		key.token_uri = raw.token_uri;
	}
	return { ok: true, key };
}

/** Kalender-ID prüfen, z. B. „…@group.calendar.google.com“ oder eine Gmail-Adresse. */
export function parseCalendarId(
	value: string
): { ok: true; id: string } | { ok: false; error: string } {
	const id = value.trim();
	if (!id) return { ok: false, error: 'Bitte die Kalender-ID eingeben.' };
	if (id.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(id)) {
		return {
			ok: false,
			error:
				'Die Kalender-ID sieht so aus: …@group.calendar.google.com (in Google Kalender unter „Kalender integrieren“).'
		};
	}
	return { ok: true, id };
}

function readAll(db: Db): Map<string, string> {
	const rows = db
		.select({ key: appSetting.key, value: appSetting.value })
		.from(appSetting)
		.where(inArray(appSetting.key, [CALENDAR_ID, SERVICE_ACCOUNT_KEY]))
		.all();
	return new Map(rows.map((r) => [r.key, r.value]));
}

function storedKey(values: Map<string, string>): ServiceAccountKey | null {
	const raw = values.get(SERVICE_ACCOUNT_KEY);
	if (!raw) return null;
	const parsed = parseServiceAccountKey(raw);
	if (!parsed.ok) {
		console.error('[kalender] Gespeicherter Dienstkonto-Schlüssel ist ungültig');
		return null;
	}
	return parsed.key;
}

/** Vollständige Zugangsdaten oder null, wenn der Kalender nicht eingerichtet ist. */
export function readCalendarConfig(db: Db): CalendarConfig | null {
	const values = readAll(db);
	const calendarId = values.get(CALENDAR_ID);
	const key = storedKey(values);
	return calendarId && key ? { calendarId, key } : null;
}

export function readCalendarSettings(db: Db): CalendarSettingsView {
	const values = readAll(db);
	return {
		calendarId: values.get(CALENDAR_ID) ?? '',
		serviceAccountEmail: storedKey(values)?.client_email ?? null
	};
}

function put(db: Db, key: string, value: string, personId: string | null) {
	const set = { value, updatedAt: new Date(), updatedBy: personId };
	db.insert(appSetting)
		.values({ key, ...set })
		.onConflictDoUpdate({ target: appSetting.key, set })
		.run();
}

/**
 * Speichert Kalender-ID und – falls angegeben – einen neuen Schlüssel. Ohne `key` bleibt
 * der gespeicherte. Ein Wechsel des Kalenders löst beim nächsten Abgleich einen
 * Voll-Abgleich aus (sync.ts vergleicht die Kalender-ID).
 */
export function writeCalendarSettings(
	db: Db,
	values: { calendarId: string; key: ServiceAccountKey | null },
	personId: string | null
): void {
	db.transaction((tx) => {
		put(tx, CALENDAR_ID, values.calendarId, personId);
		if (values.key) put(tx, SERVICE_ACCOUNT_KEY, JSON.stringify(values.key), personId);
	});
}

/**
 * Entfernt die Anbindung: Zugangsdaten, zwischengespeicherte Termine und Abgleich-Stand.
 * In Google bleibt alles erhalten.
 */
export function deleteCalendarSettings(db: Db): void {
	db.transaction((tx) => {
		tx.delete(appSetting)
			.where(inArray(appSetting.key, [CALENDAR_ID, SERVICE_ACCOUNT_KEY]))
			.run();
		tx.delete(calendarEvent).run();
		tx.delete(calendarSyncState).where(eq(calendarSyncState.id, 'google')).run();
	});
}
