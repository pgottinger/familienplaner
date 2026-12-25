import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { device, person } from '../db/schema.ts';
import { createTestDb } from '../db/test-db.ts';
import type { Db } from './db-type.ts';
import { createDevice } from './devices.ts';
import { listDeviceAdmins, logoutDeviceWithAdminPin } from './device-logout.ts';
import { LOCK_DURATION_MS, MAX_FAILED_ATTEMPTS } from './login.ts';
import { hashPin } from './pin.ts';

describe('Familiengerät mit Admin-PIN abmelden (TM-11)', () => {
	const t0 = new Date('2026-12-20T18:00:00Z');
	let db: Db;
	let anna: string;
	let ben: string;
	let mia: string;
	let deviceId: string;

	async function addPerson(name: string, pin: string, isAdmin: boolean, role: 'parent' | 'child') {
		return db
			.insert(person)
			.values({
				name,
				kuerzel: name[0],
				farbe: '#2563eb',
				pinHash: await hashPin(pin),
				isAdmin,
				role
			})
			.returning({ id: person.id })
			.get().id;
	}

	const deviceExists = () =>
		db.select().from(device).where(eq(device.id, deviceId)).get() !== undefined;
	const failedAttempts = (id: string) =>
		db.select({ n: person.failedAttempts }).from(person).where(eq(person.id, id)).get()!.n;

	beforeEach(async () => {
		db = createTestDb();
		anna = await addPerson('Anna', '4711', true, 'parent');
		ben = await addPerson('Ben', '1234', false, 'parent');
		mia = await addPerson('Mia', '2222', false, 'child');
		deviceId = createDevice(db, 'Küche', anna, t0).device.id;
	});

	it('bietet nur Personen mit Admin-Recht zur Auswahl an', () => {
		expect(listDeviceAdmins(db).map((p) => p.name)).toEqual(['Anna']);
		expect(Object.keys(listDeviceAdmins(db)[0]).sort()).toEqual(['farbe', 'id', 'kuerzel', 'name']);
	});

	it('entfernt das Gerät mit der richtigen Admin-PIN', async () => {
		expect(await logoutDeviceWithAdminPin(db, deviceId, anna, '4711', t0)).toEqual({ ok: true });
		expect(deviceExists()).toBe(false);
	});

	it('lässt das Gerät bei falscher PIN stehen und zählt den Fehlversuch', async () => {
		const result = await logoutDeviceWithAdminPin(db, deviceId, anna, '0000', t0);
		expect(result).toMatchObject({ ok: false, reason: 'wrong' });
		expect(result.ok ? '' : result.message).toContain('Noch 4 Versuche');
		expect(failedAttempts(anna)).toBe(1);
		expect(deviceExists()).toBe(true);
	});

	it('weist ein Kind auch mit dessen richtiger PIN ab, ohne die PIN zu prüfen', async () => {
		const result = await logoutDeviceWithAdminPin(db, deviceId, mia, '2222', t0);
		expect(result).toMatchObject({ ok: false, reason: 'not-admin' });
		expect(failedAttempts(mia)).toBe(0);
		expect(deviceExists()).toBe(true);
	});

	it('weist Eltern ohne Admin-Recht ab', async () => {
		const result = await logoutDeviceWithAdminPin(db, deviceId, ben, '1234', t0);
		expect(result).toMatchObject({ ok: false, reason: 'not-admin' });
		expect(deviceExists()).toBe(true);
	});

	it('nimmt die Kind-PIN nicht als Admin-PIN', async () => {
		const result = await logoutDeviceWithAdminPin(db, deviceId, anna, '2222', t0);
		expect(result).toMatchObject({ ok: false, reason: 'wrong' });
		expect(deviceExists()).toBe(true);
	});

	it('weist unbekannte Personen und fehlende Angaben ab', async () => {
		expect(await logoutDeviceWithAdminPin(db, deviceId, 'gibt-es-nicht', '4711', t0)).toMatchObject(
			{ ok: false, reason: 'not-admin' }
		);
		expect(await logoutDeviceWithAdminPin(db, deviceId, '', '4711', t0)).toMatchObject({
			ok: false,
			reason: 'not-admin'
		});
		expect(await logoutDeviceWithAdminPin(db, deviceId, anna, '', t0)).toMatchObject({
			ok: false,
			reason: 'missing'
		});
		expect(deviceExists()).toBe(true);
	});

	it('sperrt nach zu vielen Fehlversuchen – dann hilft auch die richtige PIN nicht', async () => {
		for (let i = 0; i < MAX_FAILED_ATTEMPTS - 1; i++) {
			await logoutDeviceWithAdminPin(db, deviceId, anna, '0000', t0);
		}
		const fifth = await logoutDeviceWithAdminPin(db, deviceId, anna, '0000', t0);
		expect(fifth).toMatchObject({ ok: false, reason: 'locked' });

		const later = new Date(t0.getTime() + 60_000);
		const locked = await logoutDeviceWithAdminPin(db, deviceId, anna, '4711', later);
		expect(locked).toMatchObject({ ok: false, reason: 'locked' });
		expect(deviceExists()).toBe(true);

		const afterLock = new Date(t0.getTime() + LOCK_DURATION_MS + 1000);
		expect(await logoutDeviceWithAdminPin(db, deviceId, anna, '4711', afterLock)).toEqual({
			ok: true
		});
		expect(deviceExists()).toBe(false);
	});

	it('teilt die Sperre mit der Anmeldung: eine beim Login gesperrte Person kann nicht abmelden', async () => {
		db.update(person)
			.set({ lockedUntil: new Date(t0.getTime() + LOCK_DURATION_MS) })
			.where(eq(person.id, anna))
			.run();
		const result = await logoutDeviceWithAdminPin(db, deviceId, anna, '4711', t0);
		expect(result).toMatchObject({ ok: false, reason: 'locked' });
		expect(deviceExists()).toBe(true);
	});

	it('lässt andere Geräte stehen', async () => {
		const other = createDevice(db, 'Flur', anna, t0).device.id;
		await logoutDeviceWithAdminPin(db, deviceId, anna, '4711', t0);
		expect(db.select().from(device).where(eq(device.id, other)).get()?.name).toBe('Flur');
	});
});
