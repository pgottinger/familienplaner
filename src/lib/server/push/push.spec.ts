import { createECDH, randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invalidatePersonSessions, invalidateSession, type Db } from '../auth/index.ts';
import { device, person, pushSubscription, session, todoList } from '../db/schema.ts';
import { createTestDb } from '../db/test-db.ts';
import { addItem, deleteItem, setDone, updateItem } from '../todos/index.ts';
import { ASSIGN_DELAY_MS, createPushService } from './service.ts';
import {
	deleteSubscription,
	hasSubscription,
	isPushEndpoint,
	parseSettings,
	parseSubscription,
	pushSettings,
	pushUsage,
	savePushSettings,
	saveSubscription,
	vapidKey
} from './store.ts';

const ORIGIN = 'https://pi.example.ts.net';
const FCM = 'https://fcm.googleapis.com/fcm/send/';
/** Montag, 04.01.2027, in Berlin (Winterzeit, UTC+1). */
const at = (time: string) => new Date(`2027-01-04T${time}:00+01:00`);
const TODAY = '2027-01-04';

function browserKeys() {
	const ecdh = createECDH('prime256v1');
	ecdh.generateKeys();
	return {
		p256dh: ecdh.getPublicKey().toString('base64url'),
		auth: randomBytes(16).toString('base64url')
	};
}

let db: Db;
let anna: string;
let ben: string;
let list: string;
let now: Date;

function addPerson(name: string) {
	return db
		.insert(person)
		.values({ name, kuerzel: name[0], farbe: '#2563eb', pinHash: 'x' })
		.returning({ id: person.id })
		.get().id;
}

/** Sitzung mit angemeldetem Gerät; der Name dient als Sitzung und als Adresse. */
function addDevice(
	personId: string,
	name: string,
	{ origin = ORIGIN, expires = '2027-02-01' } = {}
) {
	db.insert(session)
		.values({ id: name, personId, expiresAt: new Date(expires) })
		.onConflictDoNothing()
		.run();
	const subscription = { endpoint: FCM + name, ...browserKeys() };
	saveSubscription(db, { sessionId: name, personId }, subscription, origin, now);
}

function todo(title: string, assigneeIds: string[], dueDate: string | null = null) {
	return addItem(db, list, { title, note: null, dueDate, assigneeIds }, anna);
}

/** Push-Dienst, der sich die Empfänger merkt; `answer` bestimmt die Antwort. */
function pushServer(
	answer: (name: string) => Response | Error = () => new Response(null, { status: 201 })
) {
	const sent: string[] = [];
	const requests: RequestInit[] = [];
	const fetch = vi.fn((url: string, init: RequestInit) => {
		const name = url.slice(FCM.length);
		sent.push(name);
		requests.push(init);
		const result = answer(name);
		return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
	});
	const service = createPushService({
		db,
		origin: ORIGIN,
		fetch: fetch as unknown as typeof globalThis.fetch,
		now: () => now
	});
	return { sent, requests, service };
}

beforeEach(() => {
	db = createTestDb();
	now = at('06:00');
	anna = addPerson('Anna');
	ben = addPerson('Ben');
	list = db.insert(todoList).values({ name: 'Haus' }).returning({ id: todoList.id }).get().id;
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.useRealTimers();
});

describe('Anmeldung eines Geräts', () => {
	it('nimmt nur die Push-Dienste der Browser an, keine Geräte im Heimnetz', () => {
		for (const ok of [
			`${FCM}abc`,
			'https://web.push.apple.com/abc',
			'https://updates.push.services.mozilla.com/wpush/v2/abc',
			'https://wns2-by3p.notify.windows.com/w/?token=abc'
		])
			expect(isPushEndpoint(ok), ok).toBe(true);
		for (const bad of [
			'http://fcm.googleapis.com/x',
			'https://fcm.googleapis.com:8123/x',
			'https://a:b@fcm.googleapis.com/x',
			'https://192.168.0.3/x',
			'https://fcm.googleapis.com.boese.example/x',
			'https://boesepush.apple.com/x',
			'https://push.apple.com.boese.example/x',
			'kein Link',
			FCM + 'a'.repeat(1000)
		])
			expect(isPushEndpoint(bad), bad).toBe(false);
	});

	it('prüft Aufbau und Schlüssel der Anmeldung', () => {
		const keys = browserKeys();
		const endpoint = `${FCM}abc`;
		expect(parseSubscription({ endpoint, keys, expirationTime: null })).toEqual({
			endpoint,
			...keys
		});
		for (const bad of [
			null,
			'x',
			{},
			{ endpoint },
			{ endpoint, keys: null },
			{ endpoint, keys: { p256dh: 1, auth: 2 } },
			{ endpoint, keys: { ...keys, auth: 'zu-kurz' } },
			{ endpoint: 'https://192.168.0.3/', keys }
		])
			expect(parseSubscription(bad)).toBeNull();
	});

	it('endet mit der Sitzung: Abmelden und PIN ändern beenden die Nachrichten', () => {
		addDevice(ben, 'handy');
		addDevice(ben, 'tablet');
		invalidateSession(db, 'handy');
		expect(hasSubscription(db, 'handy', ORIGIN)).toBe(false);
		expect(hasSubscription(db, 'tablet', ORIGIN)).toBe(true);
		invalidatePersonSessions(db, ben);
		expect(db.select().from(pushSubscription).all()).toEqual([]);
	});

	it('gehört nach einem Personenwechsel am selben Gerät nur noch der neuen Person', () => {
		addDevice(ben, 'handy');
		db.insert(session)
			.values({ id: 'neu', personId: anna, expiresAt: new Date('2027-02-01') })
			.run();
		const again = { endpoint: `${FCM}handy`, ...browserKeys() };
		saveSubscription(db, { sessionId: 'neu', personId: anna }, again, ORIGIN, now);
		expect(hasSubscription(db, 'handy', ORIGIN)).toBe(false);
		expect(hasSubscription(db, 'neu', ORIGIN)).toBe(true);
	});

	it('lässt sich ausschalten', () => {
		addDevice(ben, 'handy');
		deleteSubscription(db, 'handy');
		expect(hasSubscription(db, 'handy', ORIGIN)).toBe(false);
	});

	it('erzeugt den Schlüssel der App einmal und behält ihn', () => {
		const key = vapidKey(db);
		expect(vapidKey(db)).toEqual(key);
		expect(key.d).toBeTruthy();
	});
});

describe('Einstellungen', () => {
	const form = (values: Record<string, string>) => {
		const data = new FormData();
		for (const [k, v] of Object.entries(values)) data.set(k, v);
		return data;
	};

	it('sind ohne Auswahl an, mit Erinnerung um 7 Uhr', () => {
		expect(pushSettings(db, ben)).toEqual({
			todoAssigned: true,
			todoDue: true,
			statusWarnings: true,
			remindAt: '07:00'
		});
	});

	it('liest Haken und Uhrzeit und lehnt ungültige Uhrzeiten ab', () => {
		expect(parseSettings(form({ todoDue: 'on', remindAt: '18:30:00' }))).toEqual({
			todoAssigned: false,
			todoDue: true,
			statusWarnings: false,
			remindAt: '18:30'
		});
		for (const remindAt of ['', '24:00', '7:00', '07:60'])
			expect(parseSettings(form({ remindAt }))).toBeNull();
	});
});

describe('Nachricht „dir zugewiesen“', () => {
	it('geht an alle Geräte der Person, aber nicht an andere', async () => {
		addDevice(ben, 'handy');
		addDevice(ben, 'tablet');
		addDevice(anna, 'anna');
		const { sent, requests, service } = pushServer();
		service.queueAssigned(todo('Müll', [anna, ben]), [anna, ben], anna);
		await service.flushAssigned();
		expect(sent.sort()).toEqual(['handy', 'tablet']);
		expect(requests[0]).toMatchObject({
			method: 'POST',
			redirect: 'manual',
			headers: { 'content-encoding': 'aes128gcm', ttl: '86400' }
		});
	});

	it('wartet eine Minute und fasst mehrere Todos zusammen', async () => {
		addDevice(ben, 'handy');
		vi.useFakeTimers();
		const { sent, service } = pushServer();
		service.queueAssigned(todo('A', [ben]), [ben], anna);
		service.queueAssigned(todo('B', [ben]), [ben], anna);
		await vi.advanceTimersByTimeAsync(ASSIGN_DELAY_MS - 1);
		expect(sent).toEqual([]);
		await vi.advanceTimersByTimeAsync(1);
		expect(sent).toEqual(['handy']);
	});

	it('entfällt, wenn das Todo inzwischen erledigt, gelöscht oder jemand anderem zugewiesen ist', async () => {
		addDevice(ben, 'handy');
		const { sent, service } = pushServer();
		const ids = ['A', 'B', 'C'].map((t) => todo(t, [ben]));
		for (const id of ids) service.queueAssigned(id, [ben], anna);
		setDone(db, ids[0], true, ben);
		deleteItem(db, ids[1]);
		updateItem(db, ids[2], { title: 'C', note: null, dueDate: null, assigneeIds: [anna] });
		await service.flushAssigned();
		expect(sent).toEqual([]);
	});

	it('entfällt, wenn die Person sie ausgeschaltet hat', async () => {
		addDevice(ben, 'handy');
		savePushSettings(
			db,
			ben,
			{ todoAssigned: false, todoDue: true, statusWarnings: true, remindAt: '07:00' },
			now
		);
		const { sent, service } = pushServer();
		service.queueAssigned(todo('A', [ben]), [ben], null);
		await service.flushAssigned();
		expect(sent).toEqual([]);
	});
});

describe('Tägliche Erinnerung', () => {
	it('kommt zur gewählten Uhrzeit genau einmal am Tag', async () => {
		addDevice(ben, 'handy');
		todo('Müll', [ben], TODAY);
		const { sent, service } = pushServer();
		now = at('06:59');
		await service.sendReminders();
		expect(sent).toEqual([]);
		now = at('07:00');
		await service.sendReminders();
		now = at('07:01');
		await service.sendReminders();
		expect(sent).toEqual(['handy']);
	});

	it('rechnet in Berliner Zeit, auch im Sommer', async () => {
		addDevice(ben, 'handy', { expires: '2027-08-01' });
		todo('Müll', [ben], '2027-07-01');
		const { sent, service } = pushServer();
		now = new Date('2027-07-01T04:59:00Z');
		await service.sendReminders();
		expect(sent).toEqual([]);
		now = new Date('2027-07-01T05:00:00Z');
		await service.sendReminders();
		expect(sent).toEqual(['handy']);
	});

	it('wird bis zu drei Stunden später nachgeholt, danach nicht mehr', async () => {
		addDevice(ben, 'ben');
		addDevice(anna, 'anna');
		savePushSettings(
			db,
			anna,
			{ todoAssigned: true, todoDue: true, statusWarnings: true, remindAt: '06:30' },
			now
		);
		todo('Müll', [ben, anna], TODAY);
		const { sent, service } = pushServer();
		now = at('10:00');
		await service.sendReminders();
		expect(sent).toEqual(['ben']);
	});

	it('kommt nicht gleich nach dem Einschalten, wenn die Uhrzeit heute vorbei ist', async () => {
		now = at('08:00');
		addDevice(ben, 'handy');
		todo('Müll', [ben], TODAY);
		const { sent, service } = pushServer();
		await service.sendReminders();
		expect(sent).toEqual([]);
	});

	it('gilt nach einer neuen Uhrzeit schon heute, wenn sie noch kommt', async () => {
		now = at('08:00');
		addDevice(ben, 'handy');
		savePushSettings(
			db,
			ben,
			{ todoAssigned: true, todoDue: true, statusWarnings: true, remindAt: '18:00' },
			now
		);
		todo('Müll', [ben], TODAY);
		const { sent, service } = pushServer();
		now = at('18:00');
		await service.sendReminders();
		expect(sent).toEqual(['handy']);
	});

	it('kommt nicht rückwirkend, wenn man sie erst nach der Uhrzeit einschaltet', async () => {
		const settings = { todoAssigned: true, statusWarnings: true, remindAt: '07:00' };
		addDevice(ben, 'handy');
		savePushSettings(db, ben, { ...settings, todoDue: false }, now);
		todo('Müll', [ben], TODAY);
		const { sent, service } = pushServer();
		now = at('07:30');
		await service.sendReminders();
		savePushSettings(db, ben, { ...settings, todoDue: true }, now);
		await service.sendReminders();
		expect(sent).toEqual([]);
	});

	it('entfällt ohne fällige Todos und für Todos ohne Zuständige', async () => {
		addDevice(ben, 'handy');
		todo('Ohne Person', [], TODAY);
		todo('Später', [ben], '2027-01-05');
		const { sent, service } = pushServer();
		now = at('07:00');
		await service.sendReminders();
		expect(sent).toEqual([]);
	});

	it('wird nach einem Ausfall des Internets nach zehn Minuten erneut versucht', async () => {
		addDevice(ben, 'handy');
		todo('Müll', [ben], TODAY);
		let online = false;
		const { sent, service } = pushServer(() =>
			online ? new Response(null, { status: 201 }) : new TypeError(`fetch failed ${FCM}`)
		);
		now = at('07:00');
		await service.sendReminders();
		expect(pushUsage(db, now)).toEqual({ devices: 1, failing: 1 });
		online = true;
		now = at('07:05');
		await service.sendReminders();
		expect(sent).toHaveLength(1);
		now = at('07:10');
		await service.sendReminders();
		now = at('07:30');
		await service.sendReminders();
		expect(sent).toHaveLength(2);
		expect(pushUsage(db, now)).toEqual({ devices: 1, failing: 0 });
	});
});

describe('Versand', () => {
	beforeEach(() => todo('Müll', [ben], TODAY));

	async function remindAtSeven(answer?: (name: string) => Response | Error) {
		const server = pushServer(answer);
		now = at('07:00');
		await server.service.sendReminders();
		return server;
	}

	it('schickt nichts an abgelaufene Sitzungen, Familiengeräte und Geräte einer anderen App-Adresse', async () => {
		addDevice(ben, 'abgelaufen', { expires: '2027-01-04T05:30:00Z' });
		addDevice(ben, 'kopie', { origin: 'https://andere.example.ts.net' });
		addDevice(ben, 'familiengeraet');
		const tablet = db
			.insert(device)
			.values({ name: 'Küche', tokenHash: 'x' })
			.returning({ id: device.id })
			.get().id;
		db.update(session).set({ deviceId: tablet }).where(eq(session.id, 'familiengeraet')).run();
		const { sent } = await remindAtSeven();
		expect(sent).toEqual([]);
	});

	it.each([404, 410])(
		'meldet ein Gerät ab, das der Push-Dienst nicht mehr kennt (%i)',
		async (status) => {
			addDevice(ben, 'weg');
			addDevice(ben, 'da');
			await remindAtSeven((name) => new Response(null, { status: name === 'weg' ? status : 201 }));
			expect(hasSubscription(db, 'weg', ORIGIN)).toBe(false);
			expect(hasSubscription(db, 'da', ORIGIN)).toBe(true);
		}
	);

	it('merkt sich andere Fehler und loggt weder Adresse noch Titel oder Namen', async () => {
		addDevice(ben, 'handy');
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		await remindAtSeven(() => new TypeError(`fetch failed ${FCM}handy`));
		const timeout = new DOMException('x', 'TimeoutError');
		now = at('07:10');
		await pushServer(() => timeout).service.sendReminders();
		now = at('07:20');
		await pushServer(() => new Response(null, { status: 403 })).service.sendReminders();
		expect(log.mock.calls).toEqual([
			['[push] Versand fehlgeschlagen: Push-Dienst nicht erreichbar'],
			['[push] Versand fehlgeschlagen: Zeitüberschreitung'],
			['[push] Versand fehlgeschlagen: Status 403']
		]);
		expect(db.select().from(pushSubscription).get()?.lastError).toBe('Status 403');
	});

	it('weist sich nicht für jede Nachricht neu aus', async () => {
		addDevice(ben, 'a');
		addDevice(ben, 'b');
		const { requests } = await remindAtSeven();
		const [first, second] = requests.map(
			(r) => (r.headers as Record<string, string>).authorization
		);
		expect(first).toMatch(/^vapid t=/);
		expect(second).toBe(first);
	});

	it('schickt die Testnachricht nur an das Gerät der Sitzung', async () => {
		addDevice(ben, 'a');
		addDevice(ben, 'b');
		const { sent, service } = pushServer();
		expect(await service.sendTest('b')).toBe('ok');
		expect(await service.sendTest('unbekannt')).toBe('none');
		expect(sent).toEqual(['b']);
	});
});

describe('Betriebswarnungen', () => {
	const backup = { label: 'Backup', level: 'warn' as const, text: 'kein Lauf' };
	const settings = { todoAssigned: true, todoDue: true, statusWarnings: true, remindAt: '07:00' };
	let warnings: (typeof backup)[];
	let online: boolean;
	let sent: string[];

	/** Frischer Dienst wie nach einem Neustart der App. */
	function start() {
		return createPushService({
			db,
			origin: ORIGIN,
			warnings: () => warnings,
			fetch: ((url: string) => {
				if (!online) return Promise.reject(new TypeError('fetch failed'));
				sent.push(url.slice(FCM.length));
				return Promise.resolve(new Response(null, { status: 201 }));
			}) as unknown as typeof globalThis.fetch,
			now: () => now
		});
	}
	async function check(service: ReturnType<typeof start>, ...times: string[]) {
		for (const time of times) {
			now = at(time);
			await service.sendWarnings();
		}
	}

	beforeEach(() => {
		warnings = [backup];
		online = true;
		sent = [];
		db.update(person).set({ isAdmin: true, role: 'parent' }).where(eq(person.id, anna)).run();
		addDevice(anna, 'anna');
		addDevice(ben, 'ben');
	});

	it('gehen einmal an Admins, auch nach einem Neustart nicht noch einmal', async () => {
		await check(start(), '09:00', '09:30', '10:00');
		await check(start(), '10:30', '11:00');
		expect(sent).toEqual(['anna']);
	});

	it('warten nachts bis zum Morgen', async () => {
		const service = start();
		await check(service, '03:00', '03:30', '07:30');
		expect(sent).toEqual([]);
		await check(service, '08:00');
		expect(sent).toEqual(['anna']);
	});

	it('kommen erneut, wenn die Störung behoben war und wieder auftritt', async () => {
		const service = start();
		await check(service, '09:00', '09:30');
		warnings = [];
		await check(service, '10:00');
		warnings = [backup];
		await check(service, '10:30', '11:00');
		expect(sent).toEqual(['anna', 'anna']);
	});

	it('werden erneut versucht, wenn kein Gerät erreichbar war', async () => {
		const service = start();
		online = false;
		await check(service, '09:00', '09:30');
		online = true;
		await check(service, '10:00', '10:30');
		expect(sent).toEqual(['anna']);
	});

	it('entfallen, wenn der Admin sie ausgeschaltet hat oder kein Admin mehr ist', async () => {
		savePushSettings(db, anna, { ...settings, statusWarnings: false }, now);
		await check(start(), '09:00', '09:30');
		savePushSettings(db, anna, settings, now);
		db.update(person).set({ isAdmin: false }).where(eq(person.id, anna)).run();
		await check(start(), '10:00', '10:30');
		expect(sent).toEqual([]);
	});

	it('stoppen die App nicht, wenn die Prüfung selbst scheitert', async () => {
		const service = createPushService({
			db,
			origin: ORIGIN,
			warnings: () => {
				throw new Error('Status nicht lesbar');
			},
			now: () => now
		});
		await expect(service.sendWarnings()).resolves.toBeUndefined();
	});
});
