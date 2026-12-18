import { beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { person } from '../db/schema';
import {
	OWN_RIGHTS_MESSAGE,
	countParents,
	createPerson,
	deletePerson,
	deletePersonError,
	listPersons,
	parseNewPin,
	parsePersonFields,
	parsePersonRights,
	personRightsError,
	updatePerson
} from './persons';
import { listAudit } from '../finance/audit.ts';
import { createTestDb } from './test-db';
import type { Db } from './db-type';

function fd(values: Record<string, string>) {
	const form = new FormData();
	for (const [k, v] of Object.entries(values)) form.set(k, v);
	return form;
}

describe('Personen-Validierung', () => {
	let db: Db;
	let annaId: string;

	beforeEach(() => {
		db = createTestDb();
		annaId = db
			.insert(person)
			.values({ name: 'Anna', kuerzel: 'A', farbe: '#2563eb', pinHash: 'x' })
			.returning({ id: person.id })
			.get().id;
	});

	it('prüft Name, Kürzel und Farbe', () => {
		const { errors } = parsePersonFields(db, fd({ name: ' ', kuerzel: 'ABCD', farbe: 'blau' }));
		expect(Object.keys(errors).sort()).toEqual(['farbe', 'kuerzel', 'name']);
		const ok = parsePersonFields(db, fd({ name: ' Ben ', kuerzel: 'B', farbe: '#DC2626' }));
		expect(ok.errors).toEqual({});
		expect(ok.values).toEqual({ name: 'Ben', kuerzel: 'B', farbe: '#dc2626' });
	});

	it('Kürzel ist eindeutig ohne Groß-/Kleinschreibung, außer für die Person selbst', () => {
		const form = fd({ name: 'Anton', kuerzel: 'a', farbe: '#2563eb' });
		expect(parsePersonFields(db, form).errors.kuerzel).toContain('vergeben');
		expect(parsePersonFields(db, form, annaId).errors).toEqual({});
	});

	it('Google-E-Mail: getrimmt, klein, leer → null, geprüft und eindeutig', () => {
		const base = { name: 'Ben', kuerzel: 'B', farbe: '#dc2626' };
		expect(parsePersonFields(db, fd(base)).values).not.toHaveProperty('googleEmail');
		expect(parsePersonFields(db, fd({ ...base, googleEmail: '  ' })).values.googleEmail).toBeNull();
		const ok = parsePersonFields(db, fd({ ...base, googleEmail: ' Ben.X@Gmail.com ' }));
		expect(ok.errors).toEqual({});
		expect(ok.values.googleEmail).toBe('ben.x@gmail.com');
		for (const bad of ['ben', 'ben@', 'ben@gmail', 'b en@gmail.com']) {
			expect(parsePersonFields(db, fd({ ...base, googleEmail: bad })).errors.googleEmail).toBe(
				'Bitte eine gültige E-Mail-Adresse eingeben.'
			);
		}
		db.update(person).set({ googleEmail: 'anna@gmail.com' }).run();
		const dup = fd({ ...base, googleEmail: 'ANNA@gmail.com' });
		expect(parsePersonFields(db, dup).errors.googleEmail).toContain('anderen Person');
		expect(parsePersonFields(db, dup, annaId).errors).toEqual({});
	});

	it('prüft neue PIN und Wiederholung', () => {
		expect(parseNewPin(fd({ pin: '12', pinRepeat: '12' })).errors.pin).toBeDefined();
		expect(parseNewPin(fd({ pin: '1234', pinRepeat: '1235' })).errors.pinRepeat).toBeDefined();
		expect(parseNewPin(fd({ pin: '1234', pinRepeat: '1234' })).errors).toEqual({});
	});
});

describe('Rollen Eltern/Kind (#114, US-1)', () => {
	let db: Db;
	const add = (name: string, kuerzel: string, role: 'parent' | 'child', isAdmin = false) =>
		db
			.insert(person)
			.values({ name, kuerzel, farbe: '#2563eb', pinHash: 'x', role, isAdmin })
			.returning({ id: person.id })
			.get().id;

	beforeEach(() => {
		db = createTestDb();
	});

	it('neue Personen sind standardmäßig Kind', () => {
		const id = db
			.insert(person)
			.values({ name: 'Tom', kuerzel: 'T', farbe: '#2563eb', pinHash: 'x' })
			.returning({ role: person.role, id: person.id })
			.get();
		expect(id.role).toBe('child');
		expect(listPersons(db)[0]).toMatchObject({ name: 'Tom', role: 'child', isAdmin: false });
	});

	it('liest Rolle und Admin-Recht nur, wenn das Formular sie anbietet', () => {
		const kind = { role: 'child', isAdmin: false } as const;
		const admin = { role: 'parent', isAdmin: true } as const;
		expect(parsePersonRights(fd({ rights: '1', role: 'parent', isAdmin: 'on' }), kind)).toEqual(
			admin
		);
		expect(parsePersonRights(fd({ rights: '1', role: 'parent' }), admin)).toEqual({
			role: 'parent',
			isAdmin: false
		});
		// Gesperrte (eigene) Felder schickt der Browser nicht: alles bleibt.
		expect(parsePersonRights(fd({ role: 'child' }), admin)).toEqual(admin);
		expect(parsePersonRights(fd({ rights: '1', role: 'chef' }), kind).role).toBe('child');
	});

	it('Admin setzt die Rolle Eltern voraus (E-1)', () => {
		add('Anna', 'A', 'parent', true);
		expect(personRightsError(db, null, { role: 'child', isAdmin: true })).toBe(
			'Admin geht nur mit der Rolle Eltern.'
		);
		expect(
			personRightsError(db, { role: 'parent', isAdmin: true }, { role: 'child', isAdmin: true })
		).toBe('Admin geht nur mit der Rolle Eltern.');
		expect(personRightsError(db, null, { role: 'parent', isAdmin: true })).toBeNull();
		expect(personRightsError(db, null, { role: 'child', isAdmin: false })).toBeNull();
	});

	it('der letzte Admin bleibt Admin', () => {
		add('Anna', 'A', 'parent', true);
		add('Ben', 'B', 'parent');
		expect(
			personRightsError(db, { role: 'parent', isAdmin: true }, { role: 'parent', isAdmin: false })
		).toBe('Es muss mindestens ein Admin bleiben.');
		add('Carla', 'C', 'parent', true);
		expect(
			personRightsError(db, { role: 'parent', isAdmin: true }, { role: 'parent', isAdmin: false })
		).toBeNull();
	});

	it('mindestens eine Person mit Rolle Eltern bleibt', () => {
		add('Anna', 'A', 'parent');
		add('Tom', 'T', 'child');
		expect(countParents(db)).toBe(1);
		expect(
			personRightsError(db, { role: 'parent', isAdmin: false }, { role: 'child', isAdmin: false })
		).toBe('Es muss mindestens eine Person mit der Rolle Eltern bleiben.');
		add('Ben', 'B', 'parent');
		expect(
			personRightsError(db, { role: 'parent', isAdmin: false }, { role: 'child', isAdmin: false })
		).toBeNull();
		// Kind zu Eltern geht immer.
		expect(
			personRightsError(db, { role: 'child', isAdmin: false }, { role: 'parent', isAdmin: false })
		).toBeNull();
	});

	it('Löschen: weder den letzten Admin noch die letzte Person mit Rolle Eltern', () => {
		add('Anna', 'A', 'parent', true);
		add('Tom', 'T', 'child');
		expect(deletePersonError(db, { role: 'parent', isAdmin: true })).toBe(
			'Der letzte Admin kann nicht gelöscht werden.'
		);
		expect(deletePersonError(db, { role: 'child', isAdmin: false })).toBeNull();
		add('Ben', 'B', 'parent');
		expect(deletePersonError(db, { role: 'parent', isAdmin: false })).toBeNull();
		db.delete(person).where(eq(person.kuerzel, 'A')).run();
		expect(deletePersonError(db, { role: 'parent', isAdmin: false })).toBe(
			'Die letzte Person mit der Rolle Eltern kann nicht gelöscht werden.'
		);
	});
});

describe('Personen speichern, anlegen und löschen mit Protokoll (#114, K6)', () => {
	let db: Db;
	let anna: { id: string; name: string };
	let tom: string;
	const tomFields = { name: 'Tom', kuerzel: 'T', farbe: '#ea580c' };

	beforeEach(() => {
		db = createTestDb();
		anna = db
			.insert(person)
			.values({
				name: 'Anna',
				kuerzel: 'A',
				farbe: '#2563eb',
				pinHash: 'x',
				role: 'parent',
				isAdmin: true
			})
			.returning({ id: person.id, name: person.name })
			.get();
		tom = createPerson(db, anna, tomFields, { role: 'child', isAdmin: false }, 'hash');
	});

	const roleOf = (id: string) =>
		db
			.select({ role: person.role, isAdmin: person.isAdmin })
			.from(person)
			.where(eq(person.id, id))
			.get();

	it('legt eine Person an und protokolliert ihre Rolle', () => {
		expect(roleOf(tom)).toEqual({ role: 'child', isAdmin: false });
		expect(listAudit(db).map((e) => e.label)).toEqual(['Tom angelegt als Kind']);
	});

	it('Admin macht ein Kind zu Eltern: gespeichert und protokolliert', () => {
		const at = new Date('2026-12-18T20:00:00Z');
		expect(
			updatePerson(db, anna, tom, tomFields, { role: 'parent', isAdmin: true }, at)
		).toBeNull();
		expect(roleOf(tom)).toEqual({ role: 'parent', isAdmin: true });
		const entries = listAudit(db).filter((e) => e.at.getTime() === at.getTime());
		expect(entries.map((e) => [e.personName, e.label]).sort()).toEqual([
			['Anna', 'Tom: Admin-Recht vergeben'],
			['Anna', 'Tom: Kind → Eltern']
		]);
	});

	it('weist ungültige Rechte ab und speichert dann nichts', () => {
		const renamed = { ...tomFields, name: 'Thomas' };
		expect(updatePerson(db, anna, tom, renamed, { role: 'child', isAdmin: true })).toBe(
			'Admin geht nur mit der Rolle Eltern.'
		);
		expect(
			db.select({ name: person.name }).from(person).where(eq(person.id, tom)).get()?.name
		).toBe('Tom');
		expect(
			updatePerson(db, anna, 'gibt-es-nicht', tomFields, { role: 'child', isAdmin: false })
		).toBe('Person nicht gefunden.');
	});

	it('die eigenen Rechte kann nur ein anderer Admin ändern, Name und Farbe schon', () => {
		const annaFields = { name: 'Anna B.', kuerzel: 'A', farbe: '#2563eb' };
		expect(updatePerson(db, anna, anna.id, annaFields, { role: 'parent', isAdmin: false })).toBe(
			OWN_RIGHTS_MESSAGE
		);
		expect(updatePerson(db, anna, anna.id, annaFields, { role: 'child', isAdmin: false })).toBe(
			OWN_RIGHTS_MESSAGE
		);
		expect(roleOf(anna.id)).toEqual({ role: 'parent', isAdmin: true });
		expect(
			updatePerson(db, anna, anna.id, annaFields, { role: 'parent', isAdmin: true })
		).toBeNull();
		expect(
			db.select({ name: person.name }).from(person).where(eq(person.id, anna.id)).get()?.name
		).toBe('Anna B.');
	});

	it('Speichern und Protokoll in einer Transaktion: scheitert das Protokoll, bleibt alles beim Alten', () => {
		db.run(sql`DROP TABLE fin_audit`);
		expect(() =>
			updatePerson(db, anna, tom, tomFields, { role: 'parent', isAdmin: false })
		).toThrow();
		expect(roleOf(tom)).toEqual({ role: 'child', isAdmin: false });
	});

	it('Löschen: nicht sich selbst; ein Elternteil wird protokolliert', () => {
		expect(deletePerson(db, anna, anna.id)).toBe('Du kannst dich nicht selbst löschen.');
		const ben = createPerson(
			db,
			anna,
			{ name: 'Ben', kuerzel: 'B', farbe: '#16a34a' },
			{ role: 'parent', isAdmin: false },
			'hash'
		);
		expect(deletePerson(db, anna, ben)).toBeNull();
		expect(deletePerson(db, anna, tom)).toBeNull();
		expect(deletePerson(db, anna, tom)).toBe('Person nicht gefunden.');
		expect(listAudit(db)[0]).toMatchObject({
			action: 'person_delete',
			label: 'Ben (Eltern) gelöscht'
		});
		expect(listAudit(db).filter((e) => e.action === 'person_delete')).toHaveLength(1);
	});

	it('Löschen: der letzte Admin bleibt', () => {
		const other = createPerson(
			db,
			anna,
			{ name: 'Carla', kuerzel: 'C', farbe: '#16a34a' },
			{ role: 'parent', isAdmin: true },
			'hash'
		);
		expect(deletePerson(db, { id: other, name: 'Carla' }, anna.id)).toBeNull();
		expect(deletePerson(db, anna, other)).toBe('Der letzte Admin kann nicht gelöscht werden.');
	});
});
