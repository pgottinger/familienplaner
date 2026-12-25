import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { device, person, session } from '../db/schema.ts';
import { DEVICE_SESSION_IDLE_MS, DEVICE_SESSION_MAX_MS } from '../../device-session.ts';
import { createDevice } from './devices.ts';
import {
	SESSION_DURATION_MS,
	createSession,
	hashSessionToken,
	invalidatePersonSessions,
	isSessionActivity,
	validateSessionToken
} from './session.ts';
import { createTestDb } from '../db/test-db.ts';
import type { Db } from './db-type.ts';

const DAY = 24 * 60 * 60 * 1000;

describe('Sitzungen', () => {
	let db: Db;
	let personId: string;
	const t0 = new Date('2026-01-01T12:00:00Z');
	const at = (ms: number) => new Date(t0.getTime() + ms);

	beforeEach(() => {
		db = createTestDb();
		personId = db
			.insert(person)
			.values({
				name: 'Ben',
				kuerzel: 'B',
				farbe: '#dc2626',
				pinHash: 'x',
				isAdmin: true,
				role: 'parent'
			})
			.returning({ id: person.id })
			.get().id;
	});

	it('speichert nur den Hash des Tokens', () => {
		const { token, id } = createSession(db, personId, t0);
		expect(Buffer.from(token, 'base64url').length).toBeGreaterThanOrEqual(20);
		expect(id).toBe(hashSessionToken(token));
		const rows = db.select().from(session).all();
		expect(rows).toHaveLength(1);
		expect(rows[0].id).not.toBe(token);
	});

	it('liefert die Person ohne PIN-Hash', () => {
		const { token } = createSession(db, personId, t0);
		const res = validateSessionToken(db, token, at(DAY));
		expect(res.person).toEqual({
			id: personId,
			name: 'Ben',
			kuerzel: 'B',
			farbe: '#dc2626',
			isAdmin: true,
			role: 'parent',
			theme: 'system'
		});
		expect(res.sessionId).toBe(hashSessionToken(token));
	});

	it('lehnt unbekannte Tokens ab', () => {
		expect(validateSessionToken(db, 'unbekannt', t0).person).toBeNull();
	});

	it('verlängert erst, wenn weniger als 15 Tage übrig sind', () => {
		const { token } = createSession(db, personId, t0);
		const early = validateSessionToken(db, token, at(10 * DAY));
		expect(early.sessionId && early.renewed).toBe(false);

		const late = validateSessionToken(db, token, at(16 * DAY));
		expect(late.sessionId && late.renewed).toBe(true);
		const stored = db.select().from(session).get();
		expect(stored?.expiresAt.getTime()).toBe(at(16 * DAY).getTime() + SESSION_DURATION_MS);
	});

	it('löscht abgelaufene Sitzungen', () => {
		const { token } = createSession(db, personId, t0);
		const res = validateSessionToken(db, token, at(SESSION_DURATION_MS));
		expect(res.person).toBeNull();
		expect(db.select().from(session).all()).toHaveLength(0);
	});

	it('räumt beim Anlegen abgelaufene Sitzungen auf', () => {
		createSession(db, personId, t0);
		createSession(db, personId, at(SESSION_DURATION_MS + 1));
		expect(db.select().from(session).all()).toHaveLength(1);
	});

	it('beendet Sitzungen einer Person (außer der aktuellen) und beim Löschen der Person', () => {
		const a = createSession(db, personId, t0);
		createSession(db, personId, t0);
		invalidatePersonSessions(db, personId, a.id);
		expect(
			db
				.select()
				.from(session)
				.all()
				.map((s) => s.id)
		).toEqual([a.id]);

		db.delete(person).where(eq(person.id, personId)).run();
		expect(db.select().from(session).all()).toHaveLength(0);
	});

	describe('persönliche Anmeldung am Familiengerät (Issue #94)', () => {
		const MIN = 60 * 1000;
		let deviceId: string;
		/** Anfrage vom Gerät mit seinem Cookie. */
		const check = (token: string, ms: number, activity = true) =>
			validateSessionToken(db, token, at(ms), { activity, deviceId });

		beforeEach(() => {
			deviceId = createDevice(db, 'Küche', personId, t0).device.id;
		});

		it('gibt dem Cookie höchstens 1 Stunde und liefert das späteste Ende', () => {
			const s = createSession(db, personId, t0, { deviceId });
			expect(s.expiresAt).toEqual(at(DEVICE_SESSION_MAX_MS));
			const res = check(s.token, MIN);
			expect(res.sessionId).toBe(s.id);
			if (!res.sessionId) return;
			expect(res.deviceSessionEndsAt).toEqual(at(60 * MIN));
			expect(res.expiresAt).toEqual(at(60 * MIN));
			expect(res.renewed).toBe(false);
		});

		it('endet nach 15 Minuten ohne Aktivität', () => {
			const { token } = createSession(db, personId, t0, { deviceId });
			expect(check(token, DEVICE_SESSION_IDLE_MS - 1).person).not.toBeNull();
			const { token: other } = createSession(db, personId, t0, { deviceId });
			expect(check(other, DEVICE_SESSION_IDLE_MS).person).toBeNull();
			expect(
				db
					.select()
					.from(session)
					.where(eq(session.id, hashSessionToken(other)))
					.get()
			).toBe(undefined);
		});

		it('verlängert bei Aktivität gleitend um 15 Minuten', () => {
			const { token } = createSession(db, personId, t0, { deviceId });
			check(token, 10 * MIN);
			check(token, 20 * MIN);
			expect(check(token, 34 * MIN).person).not.toBeNull();
			expect(check(token, 49 * MIN + 1).person).toBeNull();
		});

		it('endet trotz Aktivität spätestens nach 1 Stunde', () => {
			const { token } = createSession(db, personId, t0, { deviceId });
			for (let m = 5; m < 60; m += 5) {
				expect(check(token, m * MIN).person).not.toBeNull();
			}
			expect(check(token, 60 * MIN).person).toBeNull();
		});

		it('verlängert nicht bei Anfragen, die nicht als Aktivität zählen', () => {
			const { token } = createSession(db, personId, t0, { deviceId });
			for (let m = 1; m < 15; m++) {
				expect(check(token, m * MIN, false).person).not.toBeNull();
			}
			expect(check(token, 15 * MIN, false).person).toBeNull();
		});

		it('schreibt das gleitende Ende höchstens einmal pro Minute', () => {
			const { token, id } = createSession(db, personId, t0, { deviceId });
			const expiresAt = () => db.select().from(session).where(eq(session.id, id)).get()?.expiresAt;
			check(token, 30 * 1000);
			expect(expiresAt()).toEqual(at(DEVICE_SESSION_IDLE_MS));
			check(token, MIN);
			expect(expiresAt()).toEqual(at(MIN + DEVICE_SESSION_IDLE_MS));
		});

		it('endet, wenn das Gerät entfernt wird', () => {
			const { token } = createSession(db, personId, t0, { deviceId });
			const normal = createSession(db, personId, t0);
			db.delete(device).where(eq(device.id, deviceId)).run();
			expect(check(token, MIN).person).toBeNull();
			expect(validateSessionToken(db, normal.token, at(MIN)).person).not.toBeNull();
		});

		it('gilt nur zusammen mit dem Cookie genau dieses Geräts', () => {
			const otherDevice = createDevice(db, 'Flur', personId, t0).device.id;
			const a = createSession(db, personId, t0, { deviceId });
			expect(
				validateSessionToken(db, a.token, at(MIN), { deviceId: otherDevice }).person
			).toBeNull();
			const b = createSession(db, personId, t0, { deviceId });
			expect(validateSessionToken(db, b.token, at(MIN)).person).toBeNull();
			expect(db.select().from(session).all()).toHaveLength(0);
		});

		it('bindet eine normale Sitzung (z. B. von vor dem Update) an das Gerät', () => {
			const { token } = createSession(db, personId, t0);
			const res = check(token, 10 * 60 * MIN);
			expect(res.sessionId).not.toBeNull();
			if (!res.sessionId) return;
			expect(res.renewed).toBe(true);
			expect(res.expiresAt).toEqual(at(11 * 60 * MIN));
			expect(res.deviceSessionEndsAt).toEqual(at(11 * 60 * MIN));
			const row = db.select().from(session).get();
			expect(row?.deviceId).toBe(deviceId);
			expect(check(token, 10 * 60 * MIN + DEVICE_SESSION_IDLE_MS).person).toBeNull();
		});

		it('lässt normale Sitzungen ohne Geräte-Cookie unverändert lang', () => {
			const { token } = createSession(db, personId, t0);
			const res = validateSessionToken(db, token, at(2 * 60 * MIN));
			expect(res.sessionId).not.toBeNull();
			if (!res.sessionId) return;
			expect(res.deviceSessionEndsAt).toBeNull();
		});
	});

	describe('Aktivität einer Anfrage (Issue #94)', () => {
		it('zählt Änderungen und den Touch als Aktivität', () => {
			expect(
				isSessionActivity({ method: 'POST', isDataRequest: false, routeId: '/api/sitzung' })
			).toBe(true);
			expect(
				isSessionActivity({ method: 'POST', isDataRequest: false, routeId: '/(app)/todos' })
			).toBe(true);
		});

		it('zählt die Verbindungsprüfung /healthz nicht', () => {
			expect(isSessionActivity({ method: 'GET', isDataRequest: false, routeId: '/healthz' })).toBe(
				false
			);
		});

		it('zählt echte Seitenaufrufe als Aktivität', () => {
			expect(isSessionActivity({ method: 'GET', isDataRequest: false, routeId: '/(app)' })).toBe(
				true
			);
		});

		it('zählt Datenabrufe nach Live-Ereignissen und den Live-Abgleich nicht', () => {
			expect(isSessionActivity({ method: 'GET', isDataRequest: true, routeId: '/(app)' })).toBe(
				false
			);
			expect(
				isSessionActivity({ method: 'GET', isDataRequest: false, routeId: '/api/events' })
			).toBe(false);
		});
	});
});
