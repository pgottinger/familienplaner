import { beforeEach, describe, expect, it } from 'vitest';
import { device, person } from '../db/schema.ts';
import { createTestDb } from '../db/test-db.ts';
import type { Db } from './db-type.ts';
import { listPersonRefs } from './persons.ts';
import {
	actorPerson,
	createDevice,
	deleteDevice,
	deviceNameError,
	devicePlaceholder,
	listDevices,
	setDeviceTheme,
	validateDeviceToken
} from './devices.ts';

describe('Familiengeräte', () => {
	let db: Db;
	let anna: string;

	beforeEach(() => {
		db = createTestDb();
		anna = db
			.insert(person)
			.values({
				name: 'Anna',
				kuerzel: 'A',
				farbe: '#2563eb',
				pinHash: 'x',
				isAdmin: true,
				role: 'parent'
			})
			.returning({ id: person.id })
			.get().id;
	});

	it('legt ein Gerät an und erkennt es am Token wieder (nur der Hash steht in der DB)', () => {
		const { device: d, token } = createDevice(db, 'Küche', anna);
		expect(validateDeviceToken(db, token)?.device).toEqual({
			id: d.id,
			name: 'Küche',
			theme: 'system'
		});
		expect(validateDeviceToken(db, token + 'x')).toBeNull();
		const row = db.select().from(device).get()!;
		expect(row.tokenHash).not.toContain(token);
		expect(listDevices(db).map((x) => x.name)).toEqual(['Küche']);
	});

	it('frischt „zuletzt aktiv“ höchstens stündlich auf', () => {
		const start = new Date('2026-12-13T10:00:00Z');
		const { token } = createDevice(db, 'Küche', anna, start);
		expect(validateDeviceToken(db, token, new Date('2026-12-13T10:30:00Z'))?.touched).toBe(false);
		expect(validateDeviceToken(db, token, new Date('2026-12-13T11:30:00Z'))?.touched).toBe(true);
		expect(listDevices(db)[0].lastSeenAt.toISOString()).toBe('2026-12-13T11:30:00.000Z');
	});

	it('merkt sich die Darstellung am Gerät', () => {
		const { device: d, token } = createDevice(db, 'Küche', anna);
		setDeviceTheme(db, d.id, 'dark');
		expect(validateDeviceToken(db, token)?.device.theme).toBe('dark');
	});

	it('entfernte Geräte sind sofort abgemeldet', () => {
		const { device: d, token } = createDevice(db, 'Küche', anna);
		expect(deleteDevice(db, d.id)).toBe(true);
		expect(validateDeviceToken(db, token)).toBeNull();
		expect(deleteDevice(db, d.id)).toBe(false);
	});

	it('bleibt erhalten, wenn die einrichtende Person gelöscht wird', () => {
		const { token } = createDevice(db, 'Küche', anna);
		db.delete(person).run();
		expect(validateDeviceToken(db, token)).not.toBeNull();
	});

	it('prüft den Namen', () => {
		expect(deviceNameError('')).toBeTruthy();
		expect(deviceNameError('x'.repeat(41))).toBeTruthy();
		expect(deviceNameError('Küche')).toBeNull();
	});

	it('„Wer bist du?“: nur echte Personen; Platzhalter ist kein Admin', () => {
		expect(actorPerson(db, anna)?.name).toBe('Anna');
		expect(actorPerson(db, 'gibt-es-nicht')).toBeNull();
		expect(listPersonRefs(db).map((p) => p.name)).toEqual(['Anna']);
		const placeholder = devicePlaceholder({ id: 'd1', name: 'Küche', theme: 'dark' });
		expect(placeholder).toMatchObject({ id: 'd1', isAdmin: false, role: 'child', theme: 'system' });
	});

	it('„Wer bist du?“ bringt nie Admin- oder Elternrechte mit, auch nicht für einen Elternteil (#96)', () => {
		// Anna ist Admin und Eltern; gewählt ist nicht angemeldet (TM-04).
		expect(actorPerson(db, anna)).toMatchObject({
			id: anna,
			name: 'Anna',
			isAdmin: false,
			role: 'child'
		});
	});
});
