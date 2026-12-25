import { generateKeyPairSync } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NewCalendarEvent } from '../../calendar/types.ts';
import { createTestDb } from '../auth/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import { calendarEvent, person } from '../db/schema.ts';
import { subscribe } from '../events.ts';
import { UNSUPPORTED_RECURRENCE } from './edit.ts';
import {
	CalendarApiError,
	EVENT_GONE,
	type GoogleClient,
	type GoogleEvent,
	type GoogleEventInput,
	type GoogleEventPatch
} from './google.ts';
import { createCalendarService, type CalendarService } from './index.ts';
import type { CalendarConfig } from './settings.ts';
import { getSyncState } from './sync.ts';

const CAL = 'familie@group.calendar.google.com';
const NOW = new Date('2026-12-11T10:00:00Z');
const MINUTE = 60_000;
const NOT_CONFIGURED =
	'Der Google Kalender ist nicht eingerichtet (Einstellungen → Google Kalender).';
const PERSONS_UNENCODABLE =
	'Die ausgewählten Personen lassen sich nicht eindeutig im Titel kennzeichnen – bitte die Kürzel prüfen.';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const KEY = {
	client_email: 'sa@projekt.iam.gserviceaccount.com',
	private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string
};

/** Termin mit Uhrzeit (eine Stunde) bzw. ganztägig, wenn `start` nur ein Datum ist. */
function ev(id: string, start: string, extra: Partial<GoogleEvent> = {}): GoogleEvent {
	const allDay = start.length === 10;
	return {
		id,
		status: 'confirmed',
		summary: id,
		updated: '2026-12-01T00:00:00Z',
		htmlLink: `https://calendar.google.com/event?eid=${id}`,
		start: allDay ? { date: start } : { dateTime: start, timeZone: 'Europe/Berlin' },
		end: allDay
			? { date: start }
			: { dateTime: start.replace(/T(\d\d)/, (_, h) => `T${Number(h) + 1}`) },
		...extra
	};
}

/**
 * Gefälschter Google-Client: Termine im Speicher, merkt sich alle Aufrufe. `listEvents`
 * liefert alle Termine ohne Serien-Master (wie singleEvents=true); `hold()` hält den
 * nächsten Abgleich an, bis `release()` aufgerufen wird.
 */
function fakeGoogle(name = 'client') {
	const events = new Map<string, GoogleEvent>();
	const calls: string[] = [];
	const inserted: GoogleEventInput[] = [];
	const patches: { id: string; patch: GoogleEventPatch }[] = [];
	let gate: Promise<void> | null = null;
	let open: (() => void) | null = null;
	const errors: Partial<Record<keyof GoogleClient, Error>> = {};
	/** Wirft einmalig den für `op` hinterlegten Fehler. */
	const fail = (op: keyof GoogleClient): Promise<void> => {
		const err = errors[op];
		if (!err) return Promise.resolve();
		delete errors[op];
		return Promise.reject(err);
	};
	const client: GoogleClient = {
		listEvents: async () => {
			calls.push(`${name}:list`);
			if (gate) await gate;
			await fail('listEvents');
			return {
				items: [...events.values()].filter((e) => !e.recurrence),
				nextSyncToken: 'tok'
			};
		},
		insertEvent: async (body) => {
			calls.push(`${name}:insert`);
			await fail('insertEvent');
			inserted.push(body);
			const created = ev('neu', '2026-12-15T09:00:00', {
				summary: body.summary,
				start: body.start,
				end: body.end
			});
			events.set(created.id, created);
			return created;
		},
		getEvent: async (id) => {
			calls.push(`${name}:get ${id}`);
			await fail('getEvent');
			const e = events.get(id);
			if (!e) throw new CalendarApiError(EVENT_GONE, 404);
			return e;
		},
		patchEvent: async (id, patch) => {
			calls.push(`${name}:patch ${id}`);
			await fail('patchEvent');
			patches.push({ id, patch });
			return events.get(id)!;
		},
		deleteEvent: async (id) => {
			calls.push(`${name}:delete ${id}`);
			await fail('deleteEvent');
			events.delete(id);
		}
	};
	return {
		client,
		events,
		calls,
		inserted,
		patches,
		errors,
		add: (...list: GoogleEvent[]) => list.forEach((e) => events.set(e.id, e)),
		hold: () => {
			gate = new Promise((r) => (open = r));
		},
		release: () => {
			gate = null;
			open?.();
		}
	};
}

const input = (extra: Partial<NewCalendarEvent> = {}): NewCalendarEvent => ({
	title: 'Zahnarzt',
	personIds: [],
	allDay: false,
	startDate: '2026-12-15',
	endDate: '2026-12-15',
	startTime: '09:00',
	endTime: '10:00',
	location: null,
	description: null,
	recurrence: { frequency: 'none', end: { type: 'never' } },
	...extra
});

describe('Kalender-Dienst', () => {
	let db: Db;
	let google: ReturnType<typeof fakeGoogle>;
	let configs: CalendarConfig[];
	let service: CalendarService;
	let published: string[];
	let unsubscribe: () => void;
	let anna: string;

	/** Dienst, der der Reihe nach die übergebenen Clients anlegt (sonst immer `google`). */
	function makeService(...clients: ReturnType<typeof fakeGoogle>[]) {
		configs = [];
		return createCalendarService({
			db,
			now: () => NOW,
			createClient: (cfg) => {
				configs.push(cfg);
				return (clients.shift() ?? google).client;
			}
		});
	}

	async function configure() {
		await service.saveCalendarSettings(db, { calendarId: CAL, key: KEY }, anna);
		google.calls.length = 0;
		published.length = 0;
	}

	const cachedIds = () =>
		db
			.select({ id: calendarEvent.id })
			.from(calendarEvent)
			.all()
			.map((r) => r.id)
			.sort();

	beforeEach(() => {
		db = createTestDb();
		anna = db
			.insert(person)
			.values({ name: 'Anna', kuerzel: 'A', farbe: '#2563eb', pinHash: 'x' })
			.returning({ id: person.id })
			.get().id;
		google = fakeGoogle();
		service = makeService();
		published = [];
		unsubscribe = subscribe((e) => published.push(e.topic));
		vi.spyOn(console, 'info').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});
	});
	afterEach(() => {
		unsubscribe();
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	describe('ohne Zugangsdaten', () => {
		it('meldet „nicht eingerichtet“, gleicht nicht ab und legt keinen Client an', async () => {
			expect(service.getCalendarStatus(db)).toEqual({
				configured: false,
				lastSyncAt: null,
				lastError: null
			});
			await service.runSync();
			await service.syncIfStale(0, 1000);
			expect(configs).toEqual([]);
			expect(published).toEqual([]);
		});

		it('lehnt alle Schreibzugriffe mit dem Hinweis auf die Einstellungen ab', async () => {
			const expected = { ok: false, error: NOT_CONFIGURED };
			expect(await service.createEvent(input())).toEqual(expected);
			expect(await service.getEditableEvent('x', 'instance')).toEqual(expected);
			expect(await service.updateEvent('x', 'instance', input())).toEqual(expected);
			expect(await service.deleteEvent('x', 'series')).toEqual(expected);
			expect(google.calls).toEqual([]);
		});
	});

	describe('Einstellungen', () => {
		it('Speichern legt die Zugangsdaten ab, gleicht ab und meldet live', async () => {
			google.add(ev('e1', '2026-12-12T09:00:00'));
			await service.saveCalendarSettings(db, { calendarId: CAL, key: KEY }, anna);
			expect(configs).toEqual([{ calendarId: CAL, key: KEY }]);
			expect(google.calls).toEqual(['client:list']);
			expect(cachedIds()).toEqual(['e1']);
			expect(service.getCalendarStatus(db)).toEqual({
				configured: true,
				lastSyncAt: NOW.getTime(),
				lastError: null
			});
			// einmal aus dem Abgleich (Änderung), einmal nach dem Speichern
			expect(published).toEqual(['calendar', 'calendar']);
		});

		it('Speichern verwirft den alten Client und legt für die neuen Zugangsdaten einen neuen an', async () => {
			const first = fakeGoogle('alt');
			const second = fakeGoogle('neu');
			service = makeService(first, second);
			await service.saveCalendarSettings(db, { calendarId: CAL, key: KEY }, anna);
			await service.runSync();
			expect(first.calls).toEqual(['alt:list', 'alt:list']);
			await service.saveCalendarSettings(db, { calendarId: 'neu@example.org', key: null }, anna);
			expect(configs.map((c) => c.calendarId)).toEqual([CAL, 'neu@example.org']);
			expect(second.calls).toEqual(['neu:list']);
			expect(first.calls).toHaveLength(2);
		});

		it('Speichern wartet auf einen laufenden Abgleich', async () => {
			await configure();
			google.hold();
			const sync = service.runSync();
			let saved = false;
			const save = service
				.saveCalendarSettings(db, { calendarId: CAL, key: null }, anna)
				.then(() => (saved = true));
			await new Promise((r) => setTimeout(r, 5));
			expect(saved).toBe(false);
			google.release();
			await Promise.all([sync, save]);
			expect(google.calls).toEqual(['client:list', 'client:list']);
		});

		it('Speichern wartet höchstens das Zeitlimit auf den Abgleich', async () => {
			google.hold();
			await service.saveCalendarSettings(db, { calendarId: CAL, key: KEY }, anna, 10);
			expect(google.calls).toEqual(['client:list']);
			expect(service.getCalendarStatus(db).lastSyncAt).toBeNull();
			expect(published).toEqual(['calendar']);
			google.release();
			await service.runSync();
			expect(service.getCalendarStatus(db).lastSyncAt).toBe(NOW.getTime());
		});

		it('Entfernen löscht Zugangsdaten und Cache und verwirft den Client', async () => {
			const first = fakeGoogle('alt');
			const second = fakeGoogle('neu');
			first.add(ev('e1', '2026-12-12T09:00:00'));
			service = makeService(first, second);
			await service.saveCalendarSettings(db, { calendarId: CAL, key: KEY }, anna);
			expect(cachedIds()).toEqual(['e1']);
			published.length = 0;

			await service.removeCalendarSettings(db);
			expect(cachedIds()).toEqual([]);
			expect(getSyncState(db)).toBeUndefined();
			expect(service.getCalendarStatus(db)).toEqual({
				configured: false,
				lastSyncAt: null,
				lastError: null
			});
			expect(published).toEqual(['calendar']);
			expect(await service.deleteEvent('e1', 'instance')).toEqual({
				ok: false,
				error: NOT_CONFIGURED
			});

			await service.saveCalendarSettings(db, { calendarId: CAL, key: KEY }, anna);
			expect(second.calls).toEqual(['neu:list']);
		});

		it('Entfernen wartet auf einen laufenden Abgleich', async () => {
			await configure();
			google.hold();
			const sync = service.runSync();
			const remove = service.removeCalendarSettings(db);
			await new Promise((r) => setTimeout(r, 5));
			expect(service.getCalendarStatus(db).configured).toBe(true);
			google.release();
			await Promise.all([sync, remove]);
			expect(service.getCalendarStatus(db).configured).toBe(false);
		});

		it('zeigt den Fehler des letzten Abgleichs nur, solange der Kalender eingerichtet ist', async () => {
			google.errors.listEvents = new CalendarApiError('Kein Zugriff auf den Kalender.', 403);
			await service.saveCalendarSettings(db, { calendarId: CAL, key: KEY }, anna);
			expect(service.getCalendarStatus(db)).toEqual({
				configured: true,
				lastSyncAt: null,
				lastError: 'Kein Zugriff auf den Kalender.'
			});
		});
	});

	describe('Abgleich', () => {
		beforeEach(configure);

		it('parallele Abgleiche teilen sich einen Lauf', async () => {
			google.hold();
			const a = service.runSync();
			const b = service.runSync();
			expect(b).toBe(a);
			google.release();
			await Promise.all([a, b]);
			expect(google.calls).toEqual(['client:list']);
			// danach startet wieder ein neuer Lauf
			await service.runSync();
			expect(google.calls).toEqual(['client:list', 'client:list']);
		});

		it('meldet live nur, wenn sich der Cache geändert hat', async () => {
			await service.runSync();
			expect(published).toEqual([]);
			google.add(ev('e2', '2026-12-13T09:00:00'));
			await service.runSync();
			expect(published).toEqual(['calendar']);
		});

		it('fängt unerwartete Fehler (z. B. beim Laden der Datenbank) ab', async () => {
			const broken = createCalendarService({
				db: () => Promise.reject(new Error('DB weg')),
				createClient: () => google.client
			});
			await expect(broken.runSync()).resolves.toBeUndefined();
			await expect(broken.syncIfStale(0, 1000)).resolves.toBeUndefined();
			expect(console.error).toHaveBeenCalledWith(
				'[kalender] Abgleich fehlgeschlagen',
				expect.any(Error)
			);
			expect(console.error).toHaveBeenCalledWith('[kalender] syncIfStale', expect.any(Error));
		});

		it('lädt die Datenbank über einen Lader erst beim ersten Zugriff', async () => {
			const loader = vi.fn(() => Promise.resolve(db));
			const lazy = createCalendarService({ db: loader, createClient: () => google.client });
			expect(loader).not.toHaveBeenCalled();
			await lazy.runSync();
			expect(loader).toHaveBeenCalledTimes(1);
			expect(google.calls).toEqual(['client:list']);
		});
	});

	describe('syncIfStale', () => {
		beforeEach(configure);

		it('gleicht nicht ab, solange der letzte Abgleich jünger als maxAge ist', async () => {
			await service.syncIfStale(5 * MINUTE, 1000);
			expect(google.calls).toEqual([]);
		});

		it('gleicht ab, wenn der letzte Abgleich älter als maxAge ist', async () => {
			let now = NOW;
			service = createCalendarService({ db, now: () => now, createClient: () => google.client });
			now = new Date(NOW.getTime() + 5 * MINUTE);
			await service.syncIfStale(5 * MINUTE, 1000);
			expect(google.calls).toEqual(['client:list']);
		});

		it('zählt auch fehlgeschlagene Versuche, damit ein Ausfall nicht jeden Aufruf bremst', async () => {
			let now = new Date(NOW.getTime() + 10 * MINUTE);
			service = createCalendarService({ db, now: () => now, createClient: () => google.client });
			google.errors.listEvents = new CalendarApiError('Google ist nicht erreichbar.', 0);
			await service.syncIfStale(5 * MINUTE, 1000);
			expect(getSyncState(db)?.lastErrorAt?.getTime()).toBe(now.getTime());
			expect(getSyncState(db)?.lastSyncAt?.getTime()).toBe(NOW.getTime());
			now = new Date(now.getTime() + MINUTE);
			await service.syncIfStale(5 * MINUTE, 1000);
			expect(google.calls).toEqual(['client:list']);
		});

		it('wartet auf einen laufenden Abgleich höchstens das Zeitlimit', async () => {
			google.hold();
			const sync = service.runSync();
			await service.syncIfStale(5 * MINUTE, 10);
			expect(google.calls).toEqual(['client:list']);
			google.release();
			await sync;
		});
	});

	describe('Scheduler', () => {
		const KEY_SYMBOL = Symbol.for('familienplaner.calendarScheduler');
		afterEach(() => {
			const g = globalThis as Record<symbol, unknown>;
			clearInterval(g[KEY_SYMBOL] as ReturnType<typeof setInterval>);
			delete g[KEY_SYMBOL];
		});

		it('startet nur einen Timer und gleicht kurz nach dem Start und dann alle 5 Minuten ab', async () => {
			await configure();
			vi.useFakeTimers();
			service.startCalendarScheduler();
			service.startCalendarScheduler();
			await vi.advanceTimersByTimeAsync(1000);
			expect(google.calls).toEqual(['client:list']);
			await vi.advanceTimersByTimeAsync(5 * MINUTE);
			expect(google.calls).toEqual(['client:list', 'client:list']);
		});
	});

	describe('Termin anlegen', () => {
		beforeEach(configure);

		it('legt den Termin mit Personen-Präfix an, gleicht ab und liefert die ID im Cache', async () => {
			const r = await service.createEvent(input({ personIds: [anna] }));
			expect(r).toEqual({ ok: true, id: 'neu', cachedId: 'neu' });
			expect(google.inserted[0].summary).toBe('A: Zahnarzt');
			expect(google.calls).toEqual(['client:insert', 'client:list']);
			expect(published).toContain('calendar');
		});

		it('lehnt Personen ab, die sich nicht im Titel kennzeichnen lassen', async () => {
			const r = await service.createEvent(input({ personIds: ['unbekannt'] }));
			expect(r).toEqual({ ok: false, error: PERSONS_UNENCODABLE });
			expect(google.calls).toEqual([]);
		});

		it('gibt die Meldung eines API-Fehlers weiter', async () => {
			google.errors.insertEvent = new CalendarApiError('Keine Schreibrechte.', 403);
			expect(await service.createEvent(input())).toEqual({
				ok: false,
				error: 'Keine Schreibrechte.'
			});
		});

		it('meldet einen unerwarteten Fehler auf Deutsch, ohne zu werfen', async () => {
			google.errors.insertEvent = new TypeError('kaputt');
			expect(await service.createEvent(input())).toEqual({
				ok: false,
				error: 'Unerwarteter Fehler: Termin anlegen fehlgeschlagen.'
			});
			expect(console.error).toHaveBeenCalledWith(
				'[kalender] Termin anlegen fehlgeschlagen',
				expect.any(TypeError)
			);
		});
	});

	describe('Termin laden', () => {
		const master = ev('s', '2026-12-14T16:00:00', {
			summary: 'A: Training',
			recurrence: ['RRULE:FREQ=WEEKLY']
		});
		const instance = ev('s_1', '2026-12-14T16:00:00', {
			summary: 'A: Training',
			recurringEventId: 's'
		});
		const oddMaster = ev('o', '2026-12-14T16:00:00', {
			recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=MO,WE']
		});
		const oddInstance = ev('o_1', '2026-12-14T16:00:00', { recurringEventId: 'o' });

		beforeEach(async () => {
			await configure();
			google.add(master, instance, oddMaster, oddInstance, ev('single', '2026-12-15T09:00:00'));
		});

		it('lädt einen Einzeltermin', async () => {
			const r = await service.getEditableEvent('single', 'instance');
			expect(r).toMatchObject({
				ok: true,
				event: {
					id: 'single',
					scope: 'instance',
					isRecurring: false,
					seriesEditable: true,
					htmlLink: 'https://calendar.google.com/event?eid=single',
					event: { title: 'single', startDate: '2026-12-15', startTime: '09:00' }
				}
			});
		});

		it('lädt bei „nur dieser“ die Instanz ohne eigene Wiederholung', async () => {
			const r = await service.getEditableEvent('s_1', 'instance');
			expect(r).toMatchObject({
				ok: true,
				event: {
					id: 's_1',
					isRecurring: true,
					seriesEditable: true,
					event: {
						title: 'Training',
						personIds: [anna],
						recurrence: { frequency: 'none', end: { type: 'never' } }
					}
				}
			});
			expect(google.calls).toEqual(['client:get s_1', 'client:get s']);
		});

		it('lädt bei „ganze Serie“ über eine Instanz den Serien-Master', async () => {
			const r = await service.getEditableEvent('s_1', 'series');
			expect(r).toMatchObject({
				ok: true,
				event: {
					id: 's',
					scope: 'series',
					isRecurring: true,
					event: { recurrence: { frequency: 'weekly', end: { type: 'never' } } }
				}
			});
		});

		it('lehnt die ganze Serie bei einer nicht unterstützten Wiederholung ab', async () => {
			expect(await service.getEditableEvent('o_1', 'series')).toEqual({
				ok: false,
				error: UNSUPPORTED_RECURRENCE
			});
		});

		it('erlaubt bei einer nicht unterstützten Wiederholung die einzelne Instanz', async () => {
			const r = await service.getEditableEvent('o_1', 'instance');
			expect(r).toMatchObject({ ok: true, event: { isRecurring: true, seriesEditable: false } });
		});

		it('behandelt abgesagte und gelöschte Termine als nicht mehr vorhanden', async () => {
			google.add(ev('weg', '2026-12-15', { status: 'cancelled' }));
			const gone = { ok: false, error: EVENT_GONE };
			expect(await service.getEditableEvent('weg', 'instance')).toEqual(gone);
			expect(await service.getEditableEvent('fehlt', 'instance')).toEqual(gone);
		});

		it('meldet Termine mit ungültigen Zeitangaben', async () => {
			google.add({ id: 'kaputt', status: 'confirmed' });
			expect(await service.getEditableEvent('kaputt', 'instance')).toEqual({
				ok: false,
				error: 'Der Termin hat ungültige Zeitangaben.'
			});
		});

		it('meldet einen unerwarteten Fehler auf Deutsch, ohne zu werfen', async () => {
			google.errors.getEvent = new Error('Netz');
			expect(await service.getEditableEvent('single', 'instance')).toEqual({
				ok: false,
				error: 'Unerwarteter Fehler: Termin laden fehlgeschlagen.'
			});
		});
	});

	describe('Termin ändern', () => {
		beforeEach(async () => {
			await configure();
			google.add(
				ev('s', '2026-12-14T16:00:00', { recurrence: ['RRULE:FREQ=WEEKLY'] }),
				ev('s_1', '2026-12-14T16:00:00', { recurringEventId: 's' }),
				ev('o', '2026-12-14T16:00:00', { recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=MO,WE'] }),
				ev('single', '2026-12-15T09:00:00')
			);
		});

		it('ändert bei „ganze Serie“ über eine Instanz den Serien-Master samt Wiederholung', async () => {
			const r = await service.updateEvent(
				's_1',
				'series',
				input({ title: 'Training', recurrence: { frequency: 'weekly', end: { type: 'never' } } })
			);
			expect(r).toEqual({ ok: true });
			expect(google.patches).toHaveLength(1);
			expect(google.patches[0].id).toBe('s');
			expect(google.patches[0].patch.recurrence).toEqual(['RRULE:FREQ=WEEKLY']);
			expect(google.calls.slice(-1)).toEqual(['client:list']);
			expect(published).toContain('calendar');
		});

		it('ändert bei „nur dieser“ die Instanz, ohne die Wiederholung anzufassen', async () => {
			const r = await service.updateEvent('s_1', 'instance', input({ title: 'Ausfall' }));
			expect(r).toEqual({ ok: true });
			expect(google.patches[0].id).toBe('s_1');
			expect(google.patches[0].patch).not.toHaveProperty('recurrence');
		});

		it('lehnt Änderungen an einer Serie mit nicht unterstützter Wiederholung ab', async () => {
			expect(await service.updateEvent('o', 'series', input())).toEqual({
				ok: false,
				error: UNSUPPORTED_RECURRENCE
			});
			expect(google.patches).toEqual([]);
		});

		it('lehnt Personen ab, die sich nicht im Titel kennzeichnen lassen', async () => {
			expect(
				await service.updateEvent('single', 'instance', input({ personIds: ['unbekannt'] }))
			).toEqual({ ok: false, error: PERSONS_UNENCODABLE });
			expect(google.patches).toEqual([]);
		});

		it('meldet einen unerwarteten Fehler auf Deutsch, ohne zu werfen', async () => {
			google.errors.patchEvent = new Error('Netz');
			expect(await service.updateEvent('single', 'instance', input())).toEqual({
				ok: false,
				error: 'Unerwarteter Fehler: Termin ändern fehlgeschlagen.'
			});
		});
	});

	describe('Termin löschen', () => {
		beforeEach(async () => {
			await configure();
			google.add(
				ev('s', '2026-12-14T16:00:00', { recurrence: ['RRULE:FREQ=WEEKLY'] }),
				ev('s_1', '2026-12-14T16:00:00', { recurringEventId: 's' }),
				ev('single', '2026-12-15T09:00:00')
			);
		});

		it('löscht bei „ganze Serie“ über eine Instanz den Serien-Master', async () => {
			expect(await service.deleteEvent('s_1', 'series')).toEqual({ ok: true });
			expect(google.calls).toEqual(['client:get s_1', 'client:delete s', 'client:list']);
			expect(published).toContain('calendar');
		});

		it('löscht bei „nur dieser“ nur die Instanz, ohne sie vorher zu lesen', async () => {
			expect(await service.deleteEvent('s_1', 'instance')).toEqual({ ok: true });
			expect(google.calls).toEqual(['client:delete s_1', 'client:list']);
		});

		it.each([404, 410])(
			'behandelt eine schon gelöschte Instanz (%i) bei „ganze Serie“ als Erfolg',
			async (status) => {
				google.errors.getEvent = new CalendarApiError(EVENT_GONE, status);
				expect(await service.deleteEvent('s_1', 'series')).toEqual({ ok: true });
				expect(google.calls).toEqual(['client:get s_1', 'client:delete s_1', 'client:list']);
			}
		);

		it('gibt andere API-Fehler beim Lesen der Instanz weiter', async () => {
			google.errors.getEvent = new CalendarApiError('Google meldet einen Fehler (500).', 500);
			expect(await service.deleteEvent('s_1', 'series')).toEqual({
				ok: false,
				error: 'Google meldet einen Fehler (500).'
			});
			expect(google.calls).toEqual(['client:get s_1']);
		});

		it('meldet einen unerwarteten Fehler auf Deutsch, ohne zu werfen', async () => {
			google.errors.deleteEvent = new Error('Netz');
			expect(await service.deleteEvent('single', 'instance')).toEqual({
				ok: false,
				error: 'Unerwarteter Fehler: Termin löschen fehlgeschlagen.'
			});
			expect(console.error).toHaveBeenCalledWith(
				'[kalender] Termin löschen fehlgeschlagen',
				expect.any(Error)
			);
		});
	});
});
