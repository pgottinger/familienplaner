/**
 * Familiengeräte (Kioskmodus, Issue #12). Ein Gerät meldet sich mit einem eigenen,
 * langlebigen Cookie an (unabhängig von Personen-Sitzungen). Ist auf dem Gerät
 * zusätzlich eine Person angemeldet, hat deren Sitzung Vorrang.
 *
 * Wer am Gerät gerade etwas tut, steht im kurzlebigen Cookie `ACTOR_COOKIE`
 * (Personen-ID, ohne PIN – so entschieden in #12). Der Client setzt es nach der
 * Auswahl „Wer bist du?“ direkt vor dem Absenden; der Server nutzt es für genau diese
 * eine Änderung und löscht es sofort. Gespeichert wird die Auswahl bewusst nicht.
 */
import { asc, eq, ne } from 'drizzle-orm';
import type { Cookies } from '@sveltejs/kit';
import { device, person, session } from '../db/schema.ts';
import type { Db } from './db-type.ts';
import { generateSessionToken, hashSessionToken, toCurrentPerson } from './session.ts';
import { ACTOR_COOKIE } from '../../kiosk.ts';
import { toTheme, type Theme } from '../../theme.ts';

export { ACTOR_COOKIE };

export const DEVICE_COOKIE = 'device';
/** Höchstdauer, die Browser für Cookies erlauben; wird bei Nutzung verlängert. */
const DEVICE_COOKIE_DAYS = 400;
/** `lastSeenAt` (und das Cookie) höchstens so oft auffrischen. */
const TOUCH_INTERVAL_MS = 60 * 60 * 1000;

export const DEVICE_NAME_MAX = 40;

export interface CurrentDevice {
	id: string;
	name: string;
	/** Darstellung am Gerät (gilt für alle, die es benutzen). */
	theme: Theme;
}

export interface DeviceInfo extends Omit<CurrentDevice, 'theme'> {
	createdAt: Date;
	lastSeenAt: Date;
}

/** Prüft den Gerätenamen; gibt eine Fehlermeldung oder null zurück. */
export function deviceNameError(name: string): string | null {
	if (!name) return 'Bitte einen Namen eingeben, z. B. „Küche“.';
	if ([...name].length > DEVICE_NAME_MAX)
		return `Der Name darf höchstens ${DEVICE_NAME_MAX} Zeichen haben.`;
	return null;
}

/** Legt ein Gerät an; das Token steht danach nur noch im Cookie. */
export function createDevice(
	db: Db,
	name: string,
	createdBy: string | null,
	now = new Date()
): { device: CurrentDevice; token: string } {
	const token = generateSessionToken();
	const row = db
		.insert(device)
		.values({
			name,
			tokenHash: hashSessionToken(token),
			createdBy,
			createdAt: now,
			lastSeenAt: now
		})
		.returning({ id: device.id, name: device.name, theme: device.theme })
		.get();
	return { device: { ...row, theme: toTheme(row.theme) }, token };
}

/**
 * Prüft ein Geräte-Token. `touched` = true, wenn `lastSeenAt` aufgefrischt wurde
 * (dann auch das Cookie neu setzen, damit es nicht abläuft).
 */
export function validateDeviceToken(
	db: Db,
	token: string,
	now = new Date()
): { device: CurrentDevice; touched: boolean } | null {
	const row = db
		.select()
		.from(device)
		.where(eq(device.tokenHash, hashSessionToken(token)))
		.get();
	if (!row) return null;
	const touched = now.getTime() - row.lastSeenAt.getTime() > TOUCH_INTERVAL_MS;
	if (touched) db.update(device).set({ lastSeenAt: now }).where(eq(device.id, row.id)).run();
	return { device: { id: row.id, name: row.name, theme: toTheme(row.theme) }, touched };
}

export function listDevices(db: Db): DeviceInfo[] {
	return db
		.select({
			id: device.id,
			name: device.name,
			createdAt: device.createdAt,
			lastSeenAt: device.lastSeenAt
		})
		.from(device)
		.orderBy(asc(device.createdAt))
		.all();
}

export function setDeviceTheme(db: Db, id: string, theme: Theme): void {
	db.update(device).set({ theme }).where(eq(device.id, id)).run();
}

export function deleteDevice(db: Db, id: string): boolean {
	return db.delete(device).where(eq(device.id, id)).run().changes > 0;
}

/**
 * Notfall (TM-03, #95): beendet alle Sitzungen außer `exceptSessionId` (der eigenen
 * aktuellen) und entfernt alle Familiengeräte (deren Sitzungen enden per Kaskade mit).
 * Gibt die Zahl der beendeten Sitzungen und entfernten Geräte zurück.
 */
export function signOutEverywhere(
	db: Db,
	exceptSessionId?: string
): { sessions: number; devices: number } {
	return db.transaction((tx) => {
		const devices = tx.delete(device).run().changes;
		const sessions = (
			exceptSessionId
				? tx.delete(session).where(ne(session.id, exceptSessionId))
				: tx.delete(session)
		).run().changes;
		return { sessions, devices };
	});
}

/**
 * Person für das Actor-Cookie (nur echte Personen). Gewählt ist nicht angemeldet: Die
 * Auswahl „Wer bist du?“ bringt **nie** Admin- oder Elternrechte mit (TM-04, #96) –
 * am Familiengerät gilt immer `isAdmin: false` und die Rolle Kind.
 */
export function actorPerson(db: Db, personId: string): CurrentPerson | null {
	const row = db.select().from(person).where(eq(person.id, personId)).get();
	return row ? { ...toCurrentPerson(row), isAdmin: false, role: 'child' } : null;
}

/**
 * Platzhalter für `locals.person`, solange am Gerät niemand ausgewählt ist: Seiten
 * lassen sich anzeigen, nichts ist „meins“. Die ID ist die Geräte-ID und gehört zu
 * keiner Person – Änderungen ohne Auswahl weist hooks.server.ts deshalb ab.
 */
export function devicePlaceholder(d: CurrentDevice): CurrentPerson {
	return {
		id: d.id,
		name: d.name,
		kuerzel: '',
		farbe: '#64748b',
		isAdmin: false,
		role: 'child',
		theme: 'system'
	};
}

/**
 * Person für „angelegt / geändert / abgehakt von“: am Familiengerät ohne Auswahl
 * niemand (`null`) – der Platzhalter trägt die Geräte-ID, die keine Person ist.
 * Änderungen, bei denen die Person zählt, lässt hooks.server.ts dort gar nicht erst zu.
 */
export function actingPersonId(locals: App.Locals): string | null {
	if (!locals.person) return null;
	return locals.device && !locals.actor ? null : locals.person.id;
}

export function setDeviceCookie(cookies: Cookies, token: string, secure: boolean) {
	cookies.set(DEVICE_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure,
		maxAge: DEVICE_COOKIE_DAYS * 24 * 60 * 60
	});
}

export function deleteDeviceCookie(cookies: Cookies, secure: boolean) {
	cookies.delete(DEVICE_COOKIE, { path: '/', httpOnly: true, sameSite: 'lax', secure });
}

export function deleteActorCookie(cookies: Cookies, secure: boolean) {
	cookies.delete(ACTOR_COOKIE, { path: '/', httpOnly: false, sameSite: 'lax', secure });
}

/** Zur Anzeige: Personen ohne PIN-Daten (für „Wer bist du?“). */
export function listActorChoices(db: Db) {
	return db
		.select({ id: person.id, name: person.name, kuerzel: person.kuerzel, farbe: person.farbe })
		.from(person)
		.orderBy(asc(person.createdAt), asc(person.name))
		.all();
}
