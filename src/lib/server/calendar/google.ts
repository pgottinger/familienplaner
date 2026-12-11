/**
 * Schlanker Google-Calendar-Client ohne `googleapis`-Paket:
 * Service-Account-JWT (RS256, node:crypto) → Access-Token (gecacht) → REST per fetch.
 * Der Inhalt der Schlüsseldatei wird nie geloggt oder in Fehlermeldungen übernommen.
 */
import { createSign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { GoogleTime } from './time.ts';

const SCOPE = 'https://www.googleapis.com/auth/calendar.readonly';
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

/** Deutsche Meldung für einen HTTP-Fehler der Kalender-API. */
export function apiErrorMessage(status: number): string {
	if (status === 401 || status === 403 || status === 404) return ACCESS_DENIED;
	if (status === 429 || status >= 500)
		return `Google Kalender ist gerade nicht verfügbar (HTTP ${status}). Neuer Versuch in wenigen Minuten.`;
	return `Fehler beim Abruf des Google Kalenders (HTTP ${status}).`;
}

export function createGoogleClient(options: GoogleClientOptions): { listEvents: ListEvents } {
	const doFetch = options.fetch ?? globalThis.fetch;
	const timeoutMs = options.timeoutMs ?? 15_000;
	const now = options.now ?? Date.now;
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

	return { listEvents };
}
