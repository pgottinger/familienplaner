import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { person } from '../db/schema.ts';
import {
	GLOBAL_LIMIT_MESSAGE,
	GLOBAL_PIN_CHECK_LIMIT,
	GLOBAL_PIN_CHECK_WINDOW_MS,
	LOCK_DURATION_MS,
	MAX_FAILED_ATTEMPTS,
	checkPersonPin,
	lockMessage,
	nextFailureState,
	safeRedirectTarget
} from './login.ts';
import { hashPin } from './pin.ts';
import { createTestDb } from '../db/test-db.ts';
import type { Db } from './db-type.ts';

describe('Sperrlogik (rein)', () => {
	const now = new Date('2026-01-01T12:00:00Z');

	it('sperrt beim 5. Fehlversuch für 15 Minuten', () => {
		expect(nextFailureState(0, now)).toEqual({ failedAttempts: 1, lockedUntil: null });
		expect(nextFailureState(3, now)).toEqual({ failedAttempts: 4, lockedUntil: null });
		const locked = nextFailureState(4, now);
		expect(locked.failedAttempts).toBe(0);
		expect(locked.lockedUntil?.getTime()).toBe(now.getTime() + LOCK_DURATION_MS);
	});

	it('formatiert die Restzeit auf Deutsch', () => {
		expect(lockMessage(15 * 60_000)).toContain('15 Minuten');
		expect(lockMessage(61_000)).toContain('2 Minuten');
		expect(lockMessage(5_000)).toContain('1 Minute ');
	});
});

describe('checkPersonPin', () => {
	let db: Db;
	let id: string;
	const t0 = new Date('2026-01-01T12:00:00Z');
	const at = (ms: number) => new Date(t0.getTime() + ms);

	beforeEach(async () => {
		db = createTestDb();
		id = db
			.insert(person)
			.values({ name: 'Anna', kuerzel: 'A', farbe: '#2563eb', pinHash: await hashPin('1234') })
			.returning({ id: person.id })
			.get().id;
	});

	it('meldet richtige PIN an und setzt Zähler zurück', async () => {
		await checkPersonPin(db, id, '0000', t0);
		const res = await checkPersonPin(db, id, '1234', t0);
		expect(res.ok).toBe(true);
		expect(db.select().from(person).where(eq(person.id, id)).get()?.failedAttempts).toBe(0);
	});

	it('sperrt nach 5 Fehlversuchen, auch für die richtige PIN, bis 15 Minuten vorbei sind', async () => {
		for (let i = 1; i <= 4; i++) {
			const r = await checkPersonPin(db, id, '0000', t0);
			expect(r).toMatchObject({ ok: false, reason: 'wrong' });
		}
		const fifth = await checkPersonPin(db, id, '0000', t0);
		expect(fifth).toMatchObject({ ok: false, reason: 'locked' });
		if (!fifth.ok) expect(fifth.message).toContain('15 Minuten');

		const during = await checkPersonPin(db, id, '1234', at(14 * 60_000));
		expect(during).toMatchObject({ ok: false, reason: 'locked' });
		if (!during.ok) expect(during.message).toContain('1 Minute');

		const after = await checkPersonPin(db, id, '1234', at(LOCK_DURATION_MS + 1));
		expect(after.ok).toBe(true);
	});

	it('zählt nach Ablauf der Sperre wieder von vorn', async () => {
		for (let i = 0; i < 5; i++) await checkPersonPin(db, id, '0000', t0);
		const r = await checkPersonPin(db, id, '0000', at(LOCK_DURATION_MS + 1));
		expect(r).toMatchObject({ ok: false, reason: 'wrong' });
		if (!r.ok) expect(r.message).toContain('Noch 4 Versuche');
	});

	it('meldet unbekannte Person', async () => {
		expect(await checkPersonPin(db, 'gibt-es-nicht', '1234', t0)).toMatchObject({
			ok: false,
			reason: 'unknown'
		});
	});
});

describe('checkPersonPin bei gleichzeitigen Anfragen (TM-01, #93)', () => {
	let db: Db;
	let id: string;
	const t0 = new Date('2026-01-01T12:00:00Z');

	beforeEach(async () => {
		db = createTestDb();
		id = db
			.insert(person)
			.values({ name: 'Anna', kuerzel: 'A', farbe: '#2563eb', pinHash: await hashPin('4711') })
			.returning({ id: person.id })
			.get().id;
	});

	it('prüft von 200 gleichzeitigen Versuchen höchstens 5 und findet die richtige PIN nicht', async () => {
		const pins = Array.from({ length: 200 }, (_, i) => String(4600 + i));
		const results = await Promise.all(pins.map((pin) => checkPersonPin(db, id, pin, t0)));

		expect(results.filter((r) => r.ok)).toHaveLength(0);
		const wrong = results.filter((r) => !r.ok && r.reason === 'wrong');
		const locked = results.filter((r) => !r.ok && r.reason === 'locked');
		// Versuche 1–4 „falsch“, Versuch 5 löst die Sperre aus, alle übrigen prallen daran ab.
		expect(wrong).toHaveLength(MAX_FAILED_ATTEMPTS - 1);
		expect(locked).toHaveLength(200 - (MAX_FAILED_ATTEMPTS - 1));
		const row = db.select().from(person).where(eq(person.id, id)).get();
		expect(row?.lockedUntil?.getTime()).toBe(t0.getTime() + LOCK_DURATION_MS);

		// Auch die richtige PIN bleibt bis zum Ende der Sperre gesperrt.
		expect(await checkPersonPin(db, id, '4711', t0)).toMatchObject({ ok: false, reason: 'locked' });
	});

	it('meldet an, wenn die richtige PIN unter den ersten 5 gleichzeitigen Versuchen ist', async () => {
		const pins = ['0001', '0002', '4711', '0003', '0004', '0005', '0006'];
		const results = await Promise.all(pins.map((pin) => checkPersonPin(db, id, pin, t0)));

		expect(results[2].ok).toBe(true);
		expect(results.slice(5).every((r) => !r.ok && r.reason === 'locked')).toBe(true);
		// Die erfolgreiche Anmeldung hebt Zähler und Sperre auf.
		const row = db.select().from(person).where(eq(person.id, id)).get();
		expect(row?.failedAttempts).toBe(0);
		expect(row?.lockedUntil).toBeNull();
	});

	it('meldet richtige PIN nach 4 Fehlversuchen an; zurückgegebene Person hat den Zähler 0', async () => {
		for (let i = 0; i < MAX_FAILED_ATTEMPTS - 1; i++) await checkPersonPin(db, id, '0000', t0);
		const res = await checkPersonPin(db, id, '4711', t0);
		expect(res.ok).toBe(true);
		if (res.ok) expect(res.person.failedAttempts).toBe(0);
		const row = db.select().from(person).where(eq(person.id, id)).get();
		expect(row).toMatchObject({ failedAttempts: 0, lockedUntil: null });
	});
});

describe('globales Limit für PIN-Prüfungen (TM-01, #93)', () => {
	const t0 = new Date('2026-01-01T12:00:00Z');

	it('lässt höchstens 20 Prüfungen je Minute über alle Personen zu, ohne Personen zu sperren', async () => {
		const db = createTestDb();
		const pinHash = await hashPin('1234');
		const ids = Array.from(
			{ length: 6 },
			(_, i) =>
				db
					.insert(person)
					.values({ name: `P${i}`, kuerzel: `P${i}`, farbe: '#2563eb', pinHash })
					.returning({ id: person.id })
					.get().id
		);

		// 5 Personen × 4 Fehlversuche = 20 Prüfungen, keine Person ist gesperrt.
		const attempts = ids
			.slice(0, 5)
			.flatMap((pid) => Array.from({ length: MAX_FAILED_ATTEMPTS - 1 }, () => pid));
		expect(attempts).toHaveLength(GLOBAL_PIN_CHECK_LIMIT);
		const results = await Promise.all(attempts.map((pid) => checkPersonPin(db, pid, '0000', t0)));
		expect(results.every((r) => !r.ok && r.reason === 'wrong')).toBe(true);

		// Die 21. Prüfung wird abgelehnt, auch mit richtiger PIN, und zählt nicht zur Sperre der Person.
		const blocked = await checkPersonPin(db, ids[5], '1234', t0);
		expect(blocked).toEqual({ ok: false, reason: 'locked', message: GLOBAL_LIMIT_MESSAGE });
		expect(db.select().from(person).where(eq(person.id, ids[5])).get()?.failedAttempts).toBe(0);

		// Nach einer Minute ist wieder Platz.
		const later = new Date(t0.getTime() + GLOBAL_PIN_CHECK_WINDOW_MS + 1);
		expect((await checkPersonPin(db, ids[5], '1234', later)).ok).toBe(true);
	});
});

describe('safeRedirectTarget', () => {
	it('erlaubt nur relative Pfade', () => {
		expect(safeRedirectTarget('/listen?x=1')).toBe('/listen?x=1');
		expect(safeRedirectTarget(null)).toBe('/');
		expect(safeRedirectTarget('https://evil.example')).toBe('/');
		expect(safeRedirectTarget('//evil.example')).toBe('/');
		expect(safeRedirectTarget('/\\evil.example')).toBe('/');
		expect(safeRedirectTarget('javascript:alert(1)')).toBe('/');
	});

	it('verwirft Steuerzeichen, aus denen der Browser eine fremde Adresse machen würde', () => {
		// Browser entfernen Tab und Zeilenumbruch aus URLs: `/\t/evil` würde zu `//evil`.
		expect(safeRedirectTarget('/\t/evil.example')).toBe('/');
		expect(safeRedirectTarget('/\n/evil.example')).toBe('/');
		expect(safeRedirectTarget('/\r/evil.example')).toBe('/');
		expect(safeRedirectTarget('/\u0000/evil.example')).toBe('/');
		expect(safeRedirectTarget('/\u007f')).toBe('/');
		expect(safeRedirectTarget('/finanzen?version=1')).toBe('/finanzen?version=1');
	});

	it('erlaubt nur sichtbare ASCII-Zeichen (K-d): Leerzeichen, Zero-Width-Space, Umlaute → /', () => {
		expect(safeRedirectTarget('/\u200b/evil.example')).toBe('/');
		expect(safeRedirectTarget('/todos ')).toBe('/');
		expect(safeRedirectTarget('/kalender\u00a0')).toBe('/');
		expect(safeRedirectTarget('/einkauf?q=Käse')).toBe('/');
		expect(safeRedirectTarget('/einkauf?q=K%C3%A4se')).toBe('/einkauf?q=K%C3%A4se');
	});
});
