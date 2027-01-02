/** Push-Anmeldungen der Geräte, Einstellungen je Person und Schlüssel der App (Issue #234). */
import { and, count, eq, gt, isNotNull, isNull, ne } from 'drizzle-orm';
import type { Db } from '../auth/db-type.ts';
import { formString } from '../auth/persons.ts';
import { appSetting, person, pushSetting, pushSubscription, session } from '../db/schema.ts';
import { berlinDateTime } from '../../dates.ts';
import { createVapidKey, validDeviceKeys, type DeviceKeys, type VapidKey } from './crypto.ts';
import type { Reported } from './warnings.ts';

const VAPID_KEY = 'push.vapidKey';
const REPORTED_KEY = 'push.reportedWarnings';

/** Schlüssel der App; beim ersten Bedarf erzeugt. Geht nie an den Browser (nur der öffentliche). */
export function vapidKey(db: Db): VapidKey {
	const read = () => db.select().from(appSetting).where(eq(appSetting.key, VAPID_KEY)).get()?.value;
	const stored = read();
	if (stored) return JSON.parse(stored) as VapidKey;
	db.insert(appSetting)
		.values({ key: VAPID_KEY, value: JSON.stringify(createVapidKey()) })
		.onConflictDoNothing()
		.run();
	return JSON.parse(read()!) as VapidKey;
}

// --- Geräte -------------------------------------------------------------------------

/** Push-Dienste der Browser: Google (Chrome), Apple, Mozilla, Microsoft (Edge). */
const PUSH_HOSTS = [
	/^fcm\.googleapis\.com$/,
	/^([a-z0-9-]+\.)+push\.apple\.com$/,
	/^([a-z0-9-]+\.)+push\.services\.mozilla\.com$/,
	/^([a-z0-9-]+\.)+notify\.windows\.com$/
];
const MAX_ENDPOINT = 1000;

/**
 * Nur bekannte Push-Dienste: Die Adresse kommt vom Browser, und der Server ruft sie später auf –
 * ohne Prüfung ließe er sich zu Anfragen an andere Geräte im Heimnetz bringen.
 */
export function isPushEndpoint(value: string): boolean {
	if (value.length > MAX_ENDPOINT || !URL.canParse(value)) return false;
	const url = new URL(value);
	return (
		url.protocol === 'https:' &&
		url.port === '' &&
		url.username === '' &&
		url.password === '' &&
		PUSH_HOSTS.some((host) => host.test(url.hostname))
	);
}

export interface DeviceSubscription extends DeviceKeys {
	endpoint: string;
}

/** Prüft, was `PushSubscription.toJSON()` im Browser liefert; null = ungültig. */
export function parseSubscription(data: unknown): DeviceSubscription | null {
	if (typeof data !== 'object' || data === null) return null;
	const { endpoint, keys } = data as { endpoint?: unknown; keys?: unknown };
	if (typeof endpoint !== 'string' || !isPushEndpoint(endpoint)) return null;
	if (typeof keys !== 'object' || keys === null) return null;
	const { p256dh, auth } = keys as Record<string, unknown>;
	if (typeof p256dh !== 'string' || typeof auth !== 'string') return null;
	if (p256dh.length > 100 || auth.length > 40 || !validDeviceKeys({ p256dh, auth })) return null;
	return { endpoint, p256dh, auth };
}

/**
 * Meldet das Gerät dieser Sitzung an bzw. ersetzt seine Anmeldung. War das Gerät vorher mit
 * einer anderen Sitzung angemeldet, gilt ab jetzt diese – nie bekommen zwei Personen Nachrichten
 * auf demselben Gerät. Ist die Uhrzeit der Erinnerung heute schon vorbei, kommt sie beim ersten
 * Gerät ab morgen, nicht gleich nach dem Einschalten.
 */
export function saveSubscription(
	db: Db,
	owner: { sessionId: string; personId: string },
	device: DeviceSubscription,
	origin: string,
	now = new Date()
): void {
	db.transaction((tx) => {
		const first = subscriptionsOf(tx, owner.personId, origin, now).length === 0;
		tx.delete(pushSubscription)
			.where(
				and(
					eq(pushSubscription.endpoint, device.endpoint),
					ne(pushSubscription.sessionId, owner.sessionId)
				)
			)
			.run();
		const set = { ...device, origin, createdAt: now, lastSuccessAt: null, lastError: null };
		tx.insert(pushSubscription)
			.values({ sessionId: owner.sessionId, ...set })
			.onConflictDoUpdate({ target: pushSubscription.sessionId, set })
			.run();
		if (first) skipReminderIfPast(tx, owner.personId, now);
	});
}

export function deleteSubscription(db: Db, sessionId: string): void {
	db.delete(pushSubscription).where(eq(pushSubscription.sessionId, sessionId)).run();
}

export function hasSubscription(db: Db, sessionId: string, origin: string): boolean {
	return !!db
		.select({ id: pushSubscription.sessionId })
		.from(pushSubscription)
		.where(and(eq(pushSubscription.sessionId, sessionId), eq(pushSubscription.origin, origin)))
		.get();
}

export type StoredSubscription = typeof pushSubscription.$inferSelect;

/**
 * Nur Geräte mit gültiger Sitzung, angemeldet unter der Adresse dieser App. Persönliche
 * Anmeldungen am Familiengerät zählen nicht.
 */
const active = (origin: string, now: Date) =>
	and(eq(pushSubscription.origin, origin), gt(session.expiresAt, now), isNull(session.deviceId));

export function subscriptionsOf(
	db: Db,
	personId: string,
	origin: string,
	now: Date
): StoredSubscription[] {
	return db
		.select({ subscription: pushSubscription })
		.from(pushSubscription)
		.innerJoin(session, eq(session.id, pushSubscription.sessionId))
		.where(and(eq(session.personId, personId), active(origin, now)))
		.all()
		.map((row) => row.subscription);
}

/** Anmeldung der laufenden Sitzung (für die Testnachricht). */
export function subscriptionOfSession(
	db: Db,
	sessionId: string,
	origin: string
): StoredSubscription | undefined {
	return db
		.select()
		.from(pushSubscription)
		.where(and(eq(pushSubscription.sessionId, sessionId), eq(pushSubscription.origin, origin)))
		.get();
}

/**
 * Ergebnis eines Versands merken. Nur, wenn die Anmeldung inzwischen nicht ersetzt wurde
 * (`endpoint`): `gone` löscht sie sonst, obwohl sich das Gerät gerade neu angemeldet hat.
 */
export function recordResult(
	db: Db,
	{ sessionId, endpoint }: Pick<StoredSubscription, 'sessionId' | 'endpoint'>,
	result: { kind: 'ok' } | { kind: 'gone' } | { kind: 'failed'; error: string },
	now: Date
): void {
	const where = and(
		eq(pushSubscription.sessionId, sessionId),
		eq(pushSubscription.endpoint, endpoint)
	);
	if (result.kind === 'gone') db.delete(pushSubscription).where(where).run();
	else
		db.update(pushSubscription)
			.set(
				result.kind === 'ok' ? { lastSuccessAt: now, lastError: null } : { lastError: result.error }
			)
			.where(where)
			.run();
}

/** Für die Statusseite: angemeldete Geräte und wie viele davon zuletzt nicht erreichbar waren. */
export function pushUsage(db: Db, now: Date): { devices: number; failing: number } {
	const total = (failing: boolean) =>
		db
			.select({ n: count() })
			.from(pushSubscription)
			.innerJoin(session, eq(session.id, pushSubscription.sessionId))
			.where(
				and(gt(session.expiresAt, now), failing ? isNotNull(pushSubscription.lastError) : undefined)
			)
			.get()!.n;
	return { devices: total(false), failing: total(true) };
}

// --- Einstellungen je Person -----------------------------------------------------------

export interface PushSettings {
	todoAssigned: boolean;
	todoDue: boolean;
	/** Betriebswarnungen; nur für Admins. */
	statusWarnings: boolean;
	/** "HH:MM" */
	remindAt: string;
}

export const DEFAULT_SETTINGS: PushSettings = {
	todoAssigned: true,
	todoDue: true,
	statusWarnings: true,
	remindAt: '07:00'
};

export function pushSettings(db: Db, personId: string): PushSettings {
	const row = db.select().from(pushSetting).where(eq(pushSetting.personId, personId)).get();
	if (!row) return { ...DEFAULT_SETTINGS };
	const { todoAssigned, todoDue, statusWarnings, remindAt } = row;
	return { todoAssigned, todoDue, statusWarnings, remindAt };
}

/** Felder `todoAssigned`, `todoDue`, `statusWarnings` (Haken) und `remindAt`; null = ungültige Uhrzeit. */
export function parseSettings(form: FormData): PushSettings | null {
	// Manche Browser senden Sekunden mit ("07:00:00").
	const remindAt = /^((?:[01]\d|2[0-3]):[0-5]\d)(?::\d\d)?$/.exec(
		formString(form, 'remindAt')
	)?.[1];
	if (!remindAt) return null;
	return {
		todoAssigned: form.has('todoAssigned'),
		todoDue: form.has('todoDue'),
		statusWarnings: form.has('statusWarnings'),
		remindAt
	};
}

function upsertSetting(db: Db, personId: string, set: Partial<typeof pushSetting.$inferInsert>) {
	db.insert(pushSetting)
		.values({ personId, ...set })
		.onConflictDoUpdate({ target: pushSetting.personId, set })
		.run();
}

/**
 * Speichert die Einstellungen. Eine neue Uhrzeit, die heute noch kommt, gilt schon heute; ist
 * sie vorbei, ab morgen.
 */
export function savePushSettings(
	db: Db,
	personId: string,
	settings: PushSettings,
	now = new Date()
): void {
	db.transaction((tx) => {
		const before = pushSettings(tx, personId);
		upsertSetting(tx, personId, { ...settings });
		const newlyWanted = settings.todoDue && !before.todoDue;
		if (settings.remindAt !== before.remindAt) {
			upsertSetting(tx, personId, { lastReminderDate: null });
			skipReminderIfPast(tx, personId, now);
		} else if (newlyWanted) skipReminderIfPast(tx, personId, now);
	});
}

function skipReminderIfPast(db: Db, personId: string, now: Date): void {
	const { date, time } = berlinDateTime(now);
	if (pushSettings(db, personId).remindAt <= time) markReminded(db, personId, date);
}

export function markReminded(db: Db, personId: string, date: string | null): void {
	upsertSetting(db, personId, { lastReminderDate: date });
}

export function lastReminderDate(db: Db, personId: string): string | null {
	return (
		db
			.select({ date: pushSetting.lastReminderDate })
			.from(pushSetting)
			.where(eq(pushSetting.personId, personId))
			.get()?.date ?? null
	);
}

/** Personen mit mindestens einem angemeldeten Gerät. */
export function personsWithDevices(db: Db, origin: string, now: Date): string[] {
	return db
		.selectDistinct({ id: session.personId })
		.from(pushSubscription)
		.innerJoin(session, eq(session.id, pushSubscription.sessionId))
		.where(active(origin, now))
		.all()
		.map((row) => row.id);
}

/** Admins mit angemeldetem Gerät, die Betriebswarnungen möchten. */
export function warningRecipients(db: Db, origin: string, now: Date): string[] {
	return db
		.selectDistinct({ id: person.id })
		.from(pushSubscription)
		.innerJoin(session, eq(session.id, pushSubscription.sessionId))
		.innerJoin(person, eq(person.id, session.personId))
		.where(and(eq(person.isAdmin, true), active(origin, now)))
		.all()
		.map((row) => row.id)
		.filter((id) => pushSettings(db, id).statusWarnings);
}

/** Schon gemeldete Betriebswarnungen (überleben einen Neustart der App). */
export function readReported(db: Db): Reported {
	const row = db.select().from(appSetting).where(eq(appSetting.key, REPORTED_KEY)).get();
	return row ? (JSON.parse(row.value) as Reported) : {};
}

/** Schreibt nur bei einer Änderung (SD-Karte). */
export function writeReported(db: Db, reported: Reported, now: Date): void {
	const value = JSON.stringify(reported);
	if (value === JSON.stringify(readReported(db))) return;
	const set = { value, updatedAt: now };
	db.insert(appSetting)
		.values({ key: REPORTED_KEY, ...set })
		.onConflictDoUpdate({ target: appSetting.key, set })
		.run();
}
