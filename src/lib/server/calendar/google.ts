/**
 * Schlanker Google-Calendar-Client ohne `googleapis`-Paket:
 * Service-Account-JWT (RS256, node:crypto) → Access-Token (gecacht) → REST per fetch.
 * Der Inhalt der Schlüsseldatei wird nie geloggt oder in Fehlermeldungen übernommen.
 */
import { createSign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { GoogleTime } from './time.ts';

/**
 * Termine lesen, anlegen, ändern und löschen. Der Kalender muss für das
 * Dienstkonto mit „Änderungen an Terminen vornehmen“ freigegeben sein; Lesen
 * funktioniert auch mit „Alle Termindetails sehen“.
 */
export const SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/calendar/v3';

/** Termin, wie ihn `events.list` liefert (nur die genutzten Felder). */
export interface GoogleEvent {
	id: string;
	status?: string;
	summary?: string;
	description?: string;
	location?: string;
	htmlLink?: string;
	updated?: string;
	recurringEventId?: string;
	start?: GoogleTime;
	end?: GoogleTime;
	attendees?: { email?: string; responseStatus?: string; resource?: boolean }[];
	/** Nur bei Serien (Master): RRULE/EXDATE/RDATE-Zeilen. */
	recurrence?: string[];
}

export interface EventsPage {
	items?: GoogleEvent[];
	nextPageToken?: string;
	nextSyncToken?: string;
}

/** Fehler mit deutscher, anzeigefertiger Meldung. `status` = HTTP-Status (0 = Netzwerk). */
export class CalendarApiError extends Error {
	readonly status: number;
	constructor(message: string, status: number) {
		super(message);
		this.name = 'CalendarApiError';
		this.status = status;
	}
}

export type ListEvents = (params: Record<string, string>) => Promise<EventsPage>;

/** Body für `events.insert` (nur die genutzten Felder). */
export interface GoogleEventInput {
	summary: string;
	location?: string;
	description?: string;
	start: GoogleTime;
	end: GoogleTime;
	recurrence?: string[];
	extendedProperties?: { private?: Record<string, string>; shared?: Record<string, string> };
}

/** Zeitangabe im PATCH: null löscht das jeweils andere Feld (date ↔ dateTime). */
export interface GoogleTimePatch {
	date?: string | null;
	dateTime?: string | null;
	timeZone?: string | null;
}

/** Body für `events.patch`: nur gesetzte Felder ändern sich; null löscht ein Feld. */
export interface GoogleEventPatch {
	summary?: string;
	location?: string | null;
	description?: string | null;
	start?: GoogleTimePatch;
	end?: GoogleTimePatch;
	recurrence?: string[];
}

export type InsertEvent = (event: GoogleEventInput) => Promise<GoogleEvent>;

export interface GoogleClient {
	listEvents: ListEvents;
	insertEvent: InsertEvent;
	/** Einzelner Termin (auch Serien-Master oder Instanz); abgesagte kommen mit status "cancelled". */
	getEvent: (id: string) => Promise<GoogleEvent>;
	patchEvent: (id: string, patch: GoogleEventPatch) => Promise<GoogleEvent>;
	/** Löscht; ein schon gelöschter Termin (404/410) gilt als Erfolg. */
	deleteEvent: (id: string) => Promise<void>;
}

export type WriteAction = 'create' | 'read' | 'update' | 'delete';

export interface GoogleClientOptions {
	calendarId: string;
	keyFile: string;
	fetch?: typeof globalThis.fetch;
	/** Zeitlimit je HTTP-Anfrage. */
	timeoutMs?: number;
	now?: () => number;
}

interface ServiceAccountKey {
	client_email: string;
	private_key: string;
	token_uri?: string;
}

const b64url = (value: string | object) =>
	Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');

/** Signiertes JWT für den Token-Tausch (RFC 7523). */
export function createJwt(key: ServiceAccountKey, nowSec: number): string {
	const unsigned =
		b64url({ alg: 'RS256', typ: 'JWT' }) +
		'.' +
		b64url({
			iss: key.client_email,
			scope: SCOPE,
			aud: key.token_uri || DEFAULT_TOKEN_URI,
			iat: nowSec,
			exp: nowSec + 3600
		});
	const signature = createSign('RSA-SHA256').update(unsigned).sign(key.private_key, 'base64url');
	return `${unsigned}.${signature}`;
}

const ACCESS_DENIED = 'Kein Zugriff auf den Kalender – ist er für das Dienstkonto freigegeben?';

const NO_WRITE_ACCESS =
	'Keine Schreibrechte – bitte den Kalender für das Dienstkonto mit „Änderungen an Terminen vornehmen“ freigeben.';

/** Fehlergrund aus der JSON-Antwort von Google (z. B. "requiredAccessLevel"). */
async function errorReason(res: Response): Promise<string | null> {
	try {
		const body = (await res.json()) as {
			error?: { errors?: { reason?: string }[]; status?: string };
		};
		return body.error?.errors?.[0]?.reason ?? body.error?.status ?? null;
	} catch {
		return null;
	}
}

export const EVENT_GONE = 'Termin nicht mehr vorhanden – er wurde wohl in Google gelöscht.';

const ACTION_TEXT: Record<WriteAction, string> = {
	create: 'Der Termin konnte nicht angelegt werden',
	read: 'Der Termin konnte nicht geladen werden',
	update: 'Der Termin konnte nicht geändert werden',
	delete: 'Der Termin konnte nicht gelöscht werden'
};

/** Deutsche Meldung für einen HTTP-Fehler bei einem einzelnen Termin. */
export function eventErrorMessage(
	status: number,
	reason: string | null,
	action: WriteAction = 'create'
): string {
	if (status === 403 && reason && /rate|quota|usageLimits/i.test(reason))
		return 'Google Kalender lehnt gerade zu viele Anfragen ab. Bitte gleich noch einmal versuchen.';
	if (status === 403) return action === 'read' ? ACCESS_DENIED : NO_WRITE_ACCESS;
	if (status === 401) return ACCESS_DENIED;
	// Beim Anlegen heißt 404: Kalender nicht gefunden; sonst: Termin nicht gefunden.
	if (status === 404) return action === 'create' ? ACCESS_DENIED : EVENT_GONE;
	if (status === 410) return EVENT_GONE;
	if (status === 409 || status === 412)
		return 'Der Termin wurde inzwischen geändert. Bitte neu laden und noch einmal versuchen.';
	if (status === 400)
		return `${ACTION_TEXT[action]}: Google hat die Angaben abgelehnt. Bitte Datum, Uhrzeit und Wiederholung prüfen.`;
	if (status === 429 || status >= 500)
		return `Google Kalender ist gerade nicht verfügbar (HTTP ${status}). Bitte später noch einmal versuchen.`;
	return `${ACTION_TEXT[action]} (HTTP ${status}).`;
}

/** Deutsche Meldung für einen HTTP-Fehler der Kalender-API. */
export function apiErrorMessage(status: number): string {
	if (status === 401 || status === 403 || status === 404) return ACCESS_DENIED;
	if (status === 429 || status >= 500)
		return `Google Kalender ist gerade nicht verfügbar (HTTP ${status}). Neuer Versuch in wenigen Minuten.`;
	return `Fehler beim Abruf des Google Kalenders (HTTP ${status}).`;
}

export function createGoogleClient(options: GoogleClientOptions): GoogleClient {
	const doFetch = options.fetch ?? globalThis.fetch;
	const timeoutMs = options.timeoutMs ?? 15_000;
	const now = options.now ?? Date.now;
	// Token nur im Speicher dieses Clients (Scope steht im JWT; ein Scope-Wechsel
	// wirkt daher mit dem Neustart des Prozesses, ohne alten Token).
	let token: { value: string; expiresAt: number } | null = null;

	async function request(url: string, init: RequestInit = {}): Promise<Response> {
		try {
			return await doFetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
		} catch {
			throw new CalendarApiError(
				'Google Kalender nicht erreichbar (keine Verbindung oder Zeitüberschreitung).',
				0
			);
		}
	}

	async function loadKey(): Promise<ServiceAccountKey> {
		let parsed: Partial<ServiceAccountKey>;
		try {
			parsed = JSON.parse(await readFile(options.keyFile, 'utf8')) as Partial<ServiceAccountKey>;
		} catch {
			throw new CalendarApiError(
				`Die Schlüsseldatei des Dienstkontos ist nicht lesbar (${options.keyFile}).`,
				0
			);
		}
		if (typeof parsed.client_email !== 'string' || typeof parsed.private_key !== 'string') {
			throw new CalendarApiError(
				'Die Schlüsseldatei des Dienstkontos ist unvollständig (client_email/private_key fehlen).',
				0
			);
		}
		return parsed as ServiceAccountKey;
	}

	async function accessToken(): Promise<string> {
		// 60 s Puffer vor Ablauf
		if (token && token.expiresAt - 60_000 > now()) return token.value;
		const key = await loadKey();
		let assertion: string;
		try {
			assertion = createJwt(key, Math.floor(now() / 1000));
		} catch {
			throw new CalendarApiError(
				'Der private Schlüssel des Dienstkontos ist ungültig (Schlüsseldatei prüfen).',
				0
			);
		}
		const res = await request(key.token_uri || DEFAULT_TOKEN_URI, {
			method: 'POST',
			headers: { 'content-type': 'application/x-www-form-urlencoded' },
			body: new URLSearchParams({
				grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
				assertion
			})
		});
		const body = (await res.json().catch(() => ({}))) as {
			access_token?: string;
			expires_in?: number;
		};
		if (!res.ok || !body.access_token) {
			throw new CalendarApiError(
				res.status >= 500
					? apiErrorMessage(res.status)
					: `Anmeldung bei Google fehlgeschlagen (HTTP ${res.status}) – Schlüsseldatei bzw. Dienstkonto prüfen.`,
				res.status
			);
		}
		token = { value: body.access_token, expiresAt: now() + (body.expires_in ?? 3600) * 1000 };
		return token.value;
	}

	async function listEvents(params: Record<string, string>): Promise<EventsPage> {
		const url =
			`${API}/calendars/${encodeURIComponent(options.calendarId)}/events?` +
			new URLSearchParams(params).toString();
		const res = await request(url, {
			headers: { authorization: `Bearer ${await accessToken()}` }
		});
		if (res.status === 401) token = null; // beim nächsten Mal neu anmelden
		if (!res.ok) throw new CalendarApiError(apiErrorMessage(res.status), res.status);
		try {
			return (await res.json()) as EventsPage;
		} catch {
			throw new CalendarApiError('Ungültige Antwort von Google Kalender.', res.status);
		}
	}

	/** Anfrage auf einen einzelnen Termin; liefert die JSON-Antwort (null bei 204). */
	async function eventRequest(
		action: WriteAction,
		method: string,
		path: string,
		body?: unknown
	): Promise<GoogleEvent | null> {
		const url = `${API}/calendars/${encodeURIComponent(options.calendarId)}/events${path}`;
		const headers: Record<string, string> = { authorization: `Bearer ${await accessToken()}` };
		if (body !== undefined) headers['content-type'] = 'application/json';
		const res = await request(url, {
			method,
			headers,
			body: body === undefined ? undefined : JSON.stringify(body)
		});
		if (res.status === 401) token = null;
		if (!res.ok) {
			throw new CalendarApiError(
				eventErrorMessage(res.status, await errorReason(res), action),
				res.status
			);
		}
		if (res.status === 204) return null;
		let event: GoogleEvent;
		try {
			event = (await res.json()) as GoogleEvent;
		} catch {
			throw new CalendarApiError('Ungültige Antwort von Google Kalender.', res.status);
		}
		if (!event?.id)
			throw new CalendarApiError('Ungültige Antwort von Google Kalender.', res.status);
		return event;
	}

	const eventPath = (id: string) => `/${encodeURIComponent(id)}`;

	async function insertEvent(event: GoogleEventInput): Promise<GoogleEvent> {
		return (await eventRequest('create', 'POST', '', event))!;
	}

	async function getEvent(id: string): Promise<GoogleEvent> {
		return (await eventRequest('read', 'GET', eventPath(id)))!;
	}

	async function patchEvent(id: string, patch: GoogleEventPatch): Promise<GoogleEvent> {
		return (await eventRequest('update', 'PATCH', eventPath(id), patch))!;
	}

	async function deleteEvent(id: string): Promise<void> {
		try {
			await eventRequest('delete', 'DELETE', eventPath(id));
		} catch (err) {
			// Schon gelöscht → Ziel erreicht.
			if (err instanceof CalendarApiError && (err.status === 404 || err.status === 410)) return;
			throw err;
		}
	}

	return { listEvents, insertEvent, getEvent, patchEvent, deleteEvent };
}
