import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { person } from '../db/schema';
import {
	LOCK_DURATION_MS,
	checkPersonPin,
	lockMessage,
	nextFailureState,
	safeRedirectTarget
} from './login';
import { hashPin } from './pin';
import { createTestDb } from './test-db';
import type { Db } from './db-type';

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

describe('safeRedirectTarget', () => {
	it('erlaubt nur relative Pfade', () => {
		expect(safeRedirectTarget('/listen?x=1')).toBe('/listen?x=1');
		expect(safeRedirectTarget(null)).toBe('/');
		expect(safeRedirectTarget('https://evil.example')).toBe('/');
		expect(safeRedirectTarget('//evil.example')).toBe('/');
		expect(safeRedirectTarget('/\\evil.example')).toBe('/');
		expect(safeRedirectTarget('javascript:alert(1)')).toBe('/');
	});
});
