import { generateKeyPairSync } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDb } from '../auth/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import { calendarEvent, person } from '../db/schema.ts';
import {
	CalendarApiError,
	createGoogleClient,
	type EventsPage,
	type GoogleEvent,
	type ListEvents
} from './google.ts';
import { queryEvents, queryEventsForPerson } from './store.ts';
import { FUTURE_DAYS, getSyncState, syncCalendar } from './sync.ts';

const CAL = 'familie@group.calendar.google.com';
const NOW = new Date('2026-12-11T10:00:00Z');
const HOUR = 3_600_000;

function ev(id: string, start: string, extra: Partial<GoogleEvent> = {}): GoogleEvent {
	const allDay = start.length === 10;
	return {
		id,
		status: 'confirmed',
		summary: id,
		updated: '2026-12-01T00:00:00Z',
		start: allDay ? { date: start } : { dateTime: start },
		end: allDay
			? { date: start }
			: { dateTime: new Date(new Date(start).getTime() + HOUR).toISOString() },
		...extra
	};
}

/** Fake-API: Antworten der Reihe nach, merkt sich die Parameter. */
function fakeApi(...responses: (EventsPage | CalendarApiError)[]) {
	const calls: Record<string, string>[] = [];
	const listEvents: ListEvents = (params) => {
		calls.push(params);
		const r = responses.shift();
		if (!r) return Promise.reject(new Error('keine Antwort mehr'));
		if (r instanceof CalendarApiError) return Promise.reject(r);
		return Promise.resolve(r);
	};
	return { listEvents, calls };
}

const ids = (db: Db) =>
	db
		.select({ id: calendarEvent.id })
		.from(calendarEvent)
		.all()
		.map((r) => r.id)
		.sort();

describe('Kalender-Abgleich', () => {
	let db: Db;
	beforeEach(() => {
		db = createTestDb();
		vi.spyOn(console, 'error').mockImplementation(() => {});
	});
	afterEach(() => vi.restoreAllMocks());

	it('Voll-Abgleich mit Paginierung, Zeitfenster und Horizont', async () => {
		const api = fakeApi(
			{ items: [ev('e1', '2026-12-12T09:00:00+01:00')], nextPageToken: 'p2' },
			{
				items: [
					ev('e2', '2026-12-24'),
					ev('weit', '2029-01-01'),
					ev('weg', '2026-12-13', { status: 'cancelled' })
				],
				nextSyncToken: 'tok1'
			}
		);
		const r = await syncCalendar(db, CAL, api.listEvents, NOW);
		expect(r).toEqual({ ok: true, full: true, changed: true });
		expect(api.calls).toEqual([
			{ singleEvents: 'true', maxResults: '2500', timeMin: '2026-09-09T22:00:00.000Z' },
			{
				singleEvents: 'true',
				maxResults: '2500',
				timeMin: '2026-09-09T22:00:00.000Z',
				pageToken: 'p2'
			}
		]);
		expect(ids(db)).toEqual(['e1', 'e2']);
		const state = getSyncState(db)!;
		expect(state.syncToken).toBe('tok1');
		expect(state.lastSyncAt?.getTime()).toBe(NOW.getTime());
		expect(state.lastError).toBeNull();
		expect(FUTURE_DAYS).toBeGreaterThan(365);
	});

	it('übernimmt den Google-Link nur als http(s)-Adresse, sonst null (TM-07)', async () => {
		const link = 'https://www.google.com/calendar/event?eid=abc';
		const api = fakeApi({
			items: [
				ev('ok', '2026-12-12', { htmlLink: link }),
				ev('js', '2026-12-12', { htmlLink: 'javascript:alert(1)' }),
				ev('data', '2026-12-12', { htmlLink: 'data:text/html,<b>x</b>' }),
				ev('ohne', '2026-12-12')
			],
			nextSyncToken: 'tok1'
		});
		await syncCalendar(db, CAL, api.listEvents, NOW);
		const links = Object.fromEntries(
			db
				.select({ id: calendarEvent.id, htmlLink: calendarEvent.htmlLink })
				.from(calendarEvent)
				.all()
				.map((r) => [r.id, r.htmlLink])
		);
		expect(links).toEqual({ ok: link, js: null, data: null, ohne: null });
	});

	it('inkrementell: Token, Änderungen, Absagen (auch ganze Serien), Paginierung', async () => {
		await syncCalendar(
			db,
			CAL,
			fakeApi({
				items: [
					ev('e1', '2026-12-12T09:00:00+01:00'),
					ev('s_1', '2026-12-14', { recurringEventId: 's' }),
					ev('s_2', '2026-12-21', { recurringEventId: 's' }),
					ev('x', '2026-12-15')
				],
				nextSyncToken: 'tok1'
			}).listEvents,
			NOW
		);
		const later = new Date(NOW.getTime() + 5 * 60_000);
		const api = fakeApi(
			{
				items: [ev('e1', '2026-12-12T10:00:00+01:00', { summary: 'neu' })],
				nextPageToken: 'p2'
			},
			{
				items: [
					{ id: 's', status: 'cancelled' },
					{ id: 'x', status: 'cancelled' },
					{ id: 'unbekannt', status: 'cancelled' },
					ev('e3', '2026-12-20')
				],
				nextSyncToken: 'tok2'
			}
		);
		const r = await syncCalendar(db, CAL, api.listEvents, later);
		expect(r).toEqual({ ok: true, full: false, changed: true });
		expect(api.calls).toEqual([
			{ singleEvents: 'true', maxResults: '2500', syncToken: 'tok1' },
			{ singleEvents: 'true', maxResults: '2500', syncToken: 'tok1', pageToken: 'p2' }
		]);
		expect(ids(db)).toEqual(['e1', 'e3']);
		const e1 = queryEvents(db, '2026-12-12', '2026-12-12')[0];
		expect(e1).toMatchObject({ title: 'neu', startTime: '10:00', endTime: '11:00' });
		expect(getSyncState(db)?.syncToken).toBe('tok2');
	});

	it('inkrementell: Einzeltermin wird Serie und umgekehrt', async () => {
		await syncCalendar(
			db,
			CAL,
			fakeApi({
				items: [
					ev('x', '2026-12-14'),
					ev('s_1', '2026-12-15', { recurringEventId: 's' }),
					ev('s_2', '2026-12-16', { recurringEventId: 's' })
				],
				nextSyncToken: 't1'
			}).listEvents,
			NOW
		);
		const later = new Date(NOW.getTime() + 60_000);
		await syncCalendar(
			db,
			CAL,
			fakeApi({
				items: [
					ev('x_1', '2026-12-14', { recurringEventId: 'x' }),
					ev('x_2', '2026-12-21', { recurringEventId: 'x' }),
					ev('s', '2026-12-15')
				],
				nextSyncToken: 't2'
			}).listEvents,
			later
		);
		expect(ids(db)).toEqual(['s', 'x_1', 'x_2']);
	});

	it('inkrementell ohne Änderungen: changed = false', async () => {
		await syncCalendar(db, CAL, fakeApi({ items: [], nextSyncToken: 't' }).listEvents, NOW);
		const r = await syncCalendar(
			db,
			CAL,
			fakeApi({ items: [], nextSyncToken: 't2' }).listEvents,
			new Date(NOW.getTime() + 60_000)
		);
		expect(r).toEqual({ ok: true, full: false, changed: false });
	});

	it('410 Gone → Token verwerfen, Voll-Abgleich', async () => {
		await syncCalendar(
			db,
			CAL,
			fakeApi({ items: [ev('alt', '2026-12-12')], nextSyncToken: 'tok1' }).listEvents,
			NOW
		);
		const api = fakeApi(new CalendarApiError('weg', 410), {
			items: [ev('neu', '2026-12-13')],
			nextSyncToken: 'tok9'
		});
		const r = await syncCalendar(db, CAL, api.listEvents, new Date(NOW.getTime() + 60_000));
		expect(r).toMatchObject({ ok: true, full: true, changed: true });
		expect(api.calls[0].syncToken).toBe('tok1');
		expect(api.calls[1].syncToken).toBeUndefined();
		expect(api.calls[1].timeMin).toBeDefined();
		expect(ids(db)).toEqual(['neu']);
		expect(getSyncState(db)?.syncToken).toBe('tok9');
	});

	it('täglicher Voll-Abgleich und Kalenderwechsel', async () => {
		await syncCalendar(db, CAL, fakeApi({ items: [], nextSyncToken: 't' }).listEvents, NOW);
		const nextDay = fakeApi({ items: [], nextSyncToken: 't2' });
		await syncCalendar(db, CAL, nextDay.listEvents, new Date(NOW.getTime() + 24 * HOUR));
		expect(nextDay.calls[0].timeMin).toBeDefined();
		const other = fakeApi({ items: [], nextSyncToken: 't3' });
		await syncCalendar(db, 'anderer', other.listEvents, new Date(NOW.getTime() + 25 * HOUR));
		expect(other.calls[0].syncToken).toBeUndefined();
	});

	it('Fehler: deutsch in lastError, Cache bleibt, wirft nicht', async () => {
		await syncCalendar(
			db,
			CAL,
			fakeApi({ items: [ev('e1', '2026-12-12')], nextSyncToken: 't' }).listEvents,
			NOW
		);
		const later = new Date(NOW.getTime() + 60_000);
		const r = await syncCalendar(
			db,
			CAL,
			fakeApi(new CalendarApiError('Kein Zugriff auf den Kalender', 403)).listEvents,
			later
		);
		expect(r).toMatchObject({ ok: false, error: 'Kein Zugriff auf den Kalender' });
		const state = getSyncState(db)!;
		expect(state.lastError).toBe('Kein Zugriff auf den Kalender');
		expect(state.lastErrorAt?.getTime()).toBe(later.getTime());
		expect(state.lastSyncAt?.getTime()).toBe(NOW.getTime());
		expect(ids(db)).toEqual(['e1']);

		const boom: ListEvents = () => Promise.reject(new TypeError('kaputt'));
		expect((await syncCalendar(db, CAL, boom, later)).error).toContain('Unerwarteter Fehler');

		// Nächster Erfolg löscht den Fehler
		await syncCalendar(db, CAL, fakeApi({ items: [], nextSyncToken: 't2' }).listEvents, later);
		expect(getSyncState(db)?.lastError).toBeNull();
	});
});

describe('Lesen aus dem Cache', () => {
	let db: Db;
	beforeEach(async () => {
		db = createTestDb();
		db.insert(person)
			.values({
				name: 'Anna',
				kuerzel: 'A',
				farbe: '#2563eb',
				pinHash: 'x',
				googleEmail: 'anna@gmail.com'
			})
			.run();
		db.insert(person).values({ name: 'Ben', kuerzel: 'B', farbe: '#dc2626', pinHash: 'x' }).run();
		const items: GoogleEvent[] = [
			ev('urlaub', '2026-12-20', { summary: 'B: Urlaub', end: { date: '2026-12-28' } }),
			ev('zahnarzt', '2026-12-22T09:00:00+01:00', { summary: 'A+B: Zahnarzt' }),
			ev('gast', '2026-12-22T08:00:00+01:00', {
				summary: 'Elternabend',
				attendees: [
					{ email: 'Anna@gmail.com', responseStatus: 'accepted' },
					{ email: 'ben@gmail.com', responseStatus: 'declined' }
				]
			}),
			ev('abgelehnt', '2026-12-23', {
				summary: 'Feier',
				attendees: [{ email: 'anna@gmail.com', responseStatus: 'declined' }]
			}),
			ev('familie', '2026-12-22', { summary: 'Info: Weihnachtsmarkt', location: ' Markt ' }),
			ev('nacht', '2026-12-29T22:00:00+01:00', {
				end: { dateTime: '2026-12-30T01:00:00+01:00' }
			})
		];
		await syncCalendar(db, CAL, fakeApi({ items, nextSyncToken: 't' }).listEvents, NOW);
	});

	it('Range-Filter (inklusive Ränder, mehrtägig, über Mitternacht) und Sortierung', () => {
		expect(queryEvents(db, '2026-12-22', '2026-12-22').map((e) => e.id)).toEqual([
			'urlaub',
			'familie',
			'gast',
			'zahnarzt'
		]);
		expect(queryEvents(db, '2026-12-27', '2026-12-27').map((e) => e.id)).toEqual(['urlaub']);
		expect(queryEvents(db, '2026-12-28', '2026-12-28')).toEqual([]);
		expect(queryEvents(db, '2026-12-30', '2026-12-31').map((e) => e.id)).toEqual(['nacht']);
		expect(queryEvents(db, '2026-12-01', '2026-12-19')).toEqual([]);
		expect(queryEvents(db, '2026-12-31', '2026-12-01')).toEqual([]);
	});

	it('liefert anzeigefertige Termine mit Personen', () => {
		const persons = db.select().from(person).all();
		const [a, b] = ['A', 'B'].map((k) => persons.find((p) => p.kuerzel === k)!.id);
		const byId = Object.fromEntries(
			queryEvents(db, '2026-12-01', '2026-12-31').map((e) => [e.id, e])
		);
		expect(byId.zahnarzt).toMatchObject({
			title: 'Zahnarzt',
			rawTitle: 'A+B: Zahnarzt',
			allDay: false,
			startTime: '09:00',
			personIds: [a, b]
		});
		expect(byId.urlaub).toMatchObject({
			title: 'Urlaub',
			allDay: true,
			startDate: '2026-12-20',
			endDate: '2026-12-27',
			startTime: null,
			personIds: [b]
		});
		expect(byId.gast.personIds).toEqual([a]);
		expect(byId.abgelehnt.personIds).toEqual([]);
		expect(byId.familie).toMatchObject({
			title: 'Info: Weihnachtsmarkt',
			personIds: [],
			location: 'Markt',
			description: null
		});
		expect(byId.nacht).toMatchObject({ startDate: '2026-12-29', endDate: '2026-12-30' });
	});

	it('Personenansicht: nur zugeordnete Termine im Zeitraum', () => {
		const b = db
			.select()
			.from(person)
			.all()
			.find((p) => p.kuerzel === 'B')!.id;
		expect(queryEventsForPerson(db, b, '2026-12-22', 1).map((e) => e.id)).toEqual([
			'urlaub',
			'zahnarzt'
		]);
		expect(queryEventsForPerson(db, b, '2026-12-28', 7)).toEqual([]);
		expect(queryEventsForPerson(db, b, '2026-12-22', 0)).toEqual([]);
	});

	it('Zuordnung wirkt sofort nach Änderung der Person', () => {
		db.update(person).set({ kuerzel: 'Z' }).where(eq(person.name, 'Anna')).run();
		db.update(person).set({ googleEmail: null }).run();
		const z = queryEvents(db, '2026-12-22', '2026-12-22').find((e) => e.id === 'zahnarzt')!;
		expect(z).toMatchObject({ title: 'A+B: Zahnarzt', personIds: [] });
		const gast = queryEvents(db, '2026-12-22', '2026-12-22').find((e) => e.id === 'gast')!;
		expect(gast.personIds).toEqual([]);
	});
});

describe('Google-Client (gemocktes fetch)', () => {
	const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
	const key = {
		client_email: 'sa@projekt.iam.gserviceaccount.com',
		private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
		token_uri: 'https://oauth2.googleapis.com/token'
	};

	function mockFetch(handler: (url: string, init?: RequestInit) => Response) {
		const calls: { url: string; init?: RequestInit }[] = [];
		const fn = ((url: string, init?: RequestInit) => {
			calls.push({ url, init });
			return Promise.resolve(handler(url, init));
		}) as typeof fetch;
		return { fn, calls };
	}

	it('holt ein Token (JWT), cacht es und ruft events.list auf', async () => {
		let t = 1_000_000;
		const f = mockFetch((url, init) => {
			if (url.includes('oauth2')) {
				const body = new URLSearchParams(init?.body as string);
				const [, payload] = body.get('assertion')!.split('.');
				const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as {
					scope: string;
				};
				expect(claims.scope).toBe('https://www.googleapis.com/auth/calendar.events');
				return Response.json({ access_token: 'AT', expires_in: 3600 });
			}
			return Response.json({ items: [], nextSyncToken: 's' });
		});
		const client = createGoogleClient({ calendarId: CAL, key, fetch: f.fn, now: () => t });
		await client.listEvents({ singleEvents: 'true' });
		await client.listEvents({ singleEvents: 'true' });
		expect(f.calls.filter((c) => c.url.includes('oauth2'))).toHaveLength(1);
		const api = f.calls[1];
		expect(api.url).toBe(
			`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(CAL)}/events?singleEvents=true`
		);
		expect((api.init?.headers as Record<string, string>).authorization).toBe('Bearer AT');
		expect(api.init?.signal).toBeInstanceOf(AbortSignal);
		// kurz vor Ablauf: neues Token
		t += 3600_000 - 30_000;
		await client.listEvents({});
		expect(f.calls.filter((c) => c.url.includes('oauth2'))).toHaveLength(2);
	});

	it('übersetzt HTTP-Fehler ins Deutsche', async () => {
		for (const [status, text] of [
			[403, 'Kein Zugriff auf den Kalender – ist er für das Dienstkonto freigegeben?'],
			[404, 'Kein Zugriff auf den Kalender'],
			[410, 'HTTP 410'],
			[503, 'nicht verfügbar']
		] as const) {
			const f = mockFetch((url) =>
				url.includes('oauth2')
					? Response.json({ access_token: 'AT', expires_in: 3600 })
					: new Response('{}', { status })
			);
			const client = createGoogleClient({ calendarId: CAL, key, fetch: f.fn });
			const err = await client.listEvents({}).catch((e: unknown) => e);
			expect(err).toBeInstanceOf(CalendarApiError);
			expect((err as CalendarApiError).status).toBe(status);
			expect((err as CalendarApiError).message).toContain(text);
		}
	});

	it('legt Termine per POST an', async () => {
		const f = mockFetch((url) =>
			url.includes('oauth2')
				? Response.json({ access_token: 'AT', expires_in: 3600 })
				: Response.json({ id: 'neu123', status: 'confirmed' })
		);
		const client = createGoogleClient({ calendarId: CAL, key, fetch: f.fn });
		const body = {
			summary: 'PG: Test',
			start: { date: '2026-12-15' },
			end: { date: '2026-12-16' }
		};
		expect((await client.insertEvent(body)).id).toBe('neu123');
		const call = f.calls[1];
		expect(call.url).toBe(
			`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(CAL)}/events`
		);
		expect(call.init?.method).toBe('POST');
		expect(JSON.parse(call.init?.body as string)).toEqual(body);
	});

	it('Fehler beim Anlegen: deutsch, Schreibrechte vs. Ratenlimit', async () => {
		const cases = [
			[403, 'requiredAccessLevel', 'Keine Schreibrechte'],
			[403, 'rateLimitExceeded', 'zu viele Anfragen'],
			[404, 'notFound', 'Kein Zugriff auf den Kalender'],
			[400, 'invalid', 'Google hat die Angaben abgelehnt'],
			[503, 'backendError', 'nicht verfügbar']
		] as const;
		for (const [status, reason, text] of cases) {
			const f = mockFetch((url) =>
				url.includes('oauth2')
					? Response.json({ access_token: 'AT', expires_in: 3600 })
					: Response.json({ error: { errors: [{ reason }] } }, { status })
			);
			const client = createGoogleClient({ calendarId: CAL, key, fetch: f.fn });
			await expect(
				client.insertEvent({
					summary: 'x',
					start: { date: '2026-12-15' },
					end: { date: '2026-12-16' }
				})
			).rejects.toThrow(text);
		}
	});

	it('GET, PATCH und DELETE einzelner Termine', async () => {
		const f = mockFetch((url, init) => {
			if (url.includes('oauth2')) return Response.json({ access_token: 'AT', expires_in: 3600 });
			if (init?.method === 'DELETE') return new Response(null, { status: 204 });
			return Response.json({ id: 'a/b', status: 'confirmed' });
		});
		const client = createGoogleClient({ calendarId: CAL, key, fetch: f.fn });
		const base = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(CAL)}/events`;
		expect((await client.getEvent('a/b')).id).toBe('a/b');
		expect(f.calls[1].url).toBe(`${base}/a%2Fb`);
		expect(f.calls[1].init?.method).toBe('GET');
		const patch = { summary: 'x', start: { date: '2027-01-01', dateTime: null } };
		await client.patchEvent('e1', patch);
		expect(f.calls[2].init?.method).toBe('PATCH');
		expect(f.calls[2].url).toBe(`${base}/e1`);
		expect(f.calls[2].init?.body).toBe(JSON.stringify(patch));
		await expect(client.deleteEvent('e1')).resolves.toBeUndefined();
		expect(f.calls[3].init?.method).toBe('DELETE');
	});

	it('Fehler bei Einzelterminen: schon gelöscht, Schreibrechte, Konflikt', async () => {
		const respond = (status: number, reason = 'x') =>
			createGoogleClient({
				calendarId: CAL,
				key,
				fetch: mockFetch((url) =>
					url.includes('oauth2')
						? Response.json({ access_token: 'AT', expires_in: 3600 })
						: Response.json({ error: { errors: [{ reason }] } }, { status })
				).fn
			});
		await expect(respond(404).deleteEvent('e')).resolves.toBeUndefined();
		await expect(respond(410).deleteEvent('e')).resolves.toBeUndefined();
		await expect(respond(403, 'requiredAccessLevel').deleteEvent('e')).rejects.toThrow(
			'Keine Schreibrechte'
		);
		await expect(respond(404).getEvent('e')).rejects.toThrow('nicht mehr vorhanden');
		await expect(respond(404).patchEvent('e', {})).rejects.toThrow('nicht mehr vorhanden');
		await expect(respond(403, 'forbidden').getEvent('e')).rejects.toThrow('Kein Zugriff');
		await expect(respond(403, 'requiredAccessLevel').patchEvent('e', {})).rejects.toThrow(
			'Keine Schreibrechte'
		);
		await expect(respond(412).patchEvent('e', {})).rejects.toThrow('inzwischen geändert');
		await expect(respond(409).patchEvent('e', {})).rejects.toThrow('inzwischen geändert');
		await expect(respond(400).patchEvent('e', {})).rejects.toThrow(
			'Der Termin konnte nicht geändert werden'
		);
		await expect(respond(418).deleteEvent('e')).rejects.toThrow(
			'Der Termin konnte nicht gelöscht werden (HTTP 418).'
		);
	});

	it('Netzwerkfehler, ungültiger Schlüssel, abgelehntes Token', async () => {
		const offline = createGoogleClient({
			calendarId: CAL,
			key,
			fetch: () => Promise.reject(new DOMException('timeout', 'TimeoutError'))
		});
		await expect(offline.listEvents({})).rejects.toThrow('nicht erreichbar');

		const badKey = createGoogleClient({
			calendarId: CAL,
			key: { ...key, private_key: 'kaputt' }
		});
		await expect(badKey.listEvents({})).rejects.toThrow('privat');

		const f = mockFetch(() => Response.json({ error: 'invalid_grant' }, { status: 400 }));
		const denied = createGoogleClient({ calendarId: CAL, key, fetch: f.fn });
		await expect(denied.listEvents({})).rejects.toThrow('Anmeldung bei Google fehlgeschlagen');
	});
});
