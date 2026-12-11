import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { person, session } from '../db/schema';
import {
	SESSION_DURATION_MS,
	createSession,
	hashSessionToken,
	invalidatePersonSessions,
	validateSessionToken
} from './session';
import { createTestDb } from './test-db';
import type { Db } from './db-type';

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
			.values({ name: 'Ben', kuerzel: 'B', farbe: '#dc2626', pinHash: 'x', isAdmin: true })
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
});
