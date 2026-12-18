import { beforeEach, describe, expect, it } from 'vitest';
import { person } from '../db/schema.ts';
import { createTestDb } from '../auth/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import { auditPersonDeleted, auditRights, listAudit, writeAudit } from './audit.ts';

describe('Protokoll der Finanzen (#114, US-20)', () => {
	let db: Db;
	let anna: { id: string; name: string };

	beforeEach(() => {
		db = createTestDb();
		anna = db
			.insert(person)
			.values({ name: 'Anna', kuerzel: 'A', farbe: '#2563eb', pinHash: 'x', role: 'parent' })
			.returning({ id: person.id, name: person.name })
			.get();
	});

	it('protokolliert einen Rollenwechsel mit Person, Zeitpunkt und Objekt', () => {
		const at = new Date('2026-12-18T20:00:00Z');
		const kind = { role: 'child', isAdmin: false } as const;
		const eltern = { role: 'parent', isAdmin: false } as const;
		expect(auditRights(db, anna, { id: 't1', name: 'Tom' }, kind, eltern, at)).toBe(1);
		expect(listAudit(db)).toEqual([
			expect.objectContaining({
				at,
				personId: anna.id,
				personName: 'Anna',
				action: 'role_change',
				entity: 'person',
				entityId: 't1',
				label: 'Tom: Kind → Eltern'
			})
		]);
	});

	it('schreibt nichts, wenn die Rolle gleich bleibt, und protokolliert neue Personen', () => {
		const kind = { role: 'child', isAdmin: false } as const;
		expect(auditRights(db, anna, { id: 't1', name: 'Tom' }, kind, kind)).toBe(0);
		expect(auditRights(db, anna, { id: 'm1', name: 'Mia' }, null, kind)).toBe(1);
		expect(listAudit(db).map((e) => [e.action, e.label])).toEqual([
			['role_set', 'Mia angelegt als Kind']
		]);
	});

	it('bleibt lesbar, wenn die handelnde Person gelöscht wird; ohne Person steht „–“', () => {
		auditRights(
			db,
			anna,
			{ id: 't1', name: 'Tom' },
			{ role: 'child', isAdmin: false },
			{ role: 'parent', isAdmin: false },
			new Date(1000)
		);
		writeAudit(db, {
			actor: null,
			action: 'role_set',
			entity: 'person',
			entityId: null,
			label: 'x',
			at: new Date(2000)
		});
		db.delete(person).run();
		const [newest, oldest] = listAudit(db);
		expect(newest).toMatchObject({ personId: null, personName: '–' });
		expect(oldest).toMatchObject({ personId: null, personName: 'Anna' });
	});

	it('protokolliert vergebenes und entzogenes Admin-Recht, auch beim Anlegen', () => {
		const t = { id: 'b1', name: 'Ben' };
		const eltern = { role: 'parent', isAdmin: false } as const;
		const admin = { role: 'parent', isAdmin: true } as const;
		expect(auditRights(db, anna, t, null, admin, new Date(1000))).toBe(2);
		expect(auditRights(db, anna, t, admin, eltern, new Date(2000))).toBe(1);
		expect(auditRights(db, anna, t, eltern, admin, new Date(3000))).toBe(1);
		// Neueste zuerst; die beiden Einträge beim Anlegen haben denselben Zeitpunkt.
		const entries = listAudit(db).map((e) => [e.action, e.label]);
		expect(entries.slice(0, 2)).toEqual([
			['admin_grant', 'Ben: Admin-Recht vergeben'],
			['admin_revoke', 'Ben: Admin-Recht entzogen']
		]);
		expect(entries.slice(2).sort()).toEqual([
			['admin_grant', 'Ben: Admin-Recht vergeben'],
			['role_set', 'Ben angelegt als Eltern']
		]);
	});

	it('protokolliert das Löschen eines Elternteils, nicht das eines Kindes', () => {
		expect(auditPersonDeleted(db, anna, { id: 't1', name: 'Tom', role: 'child' })).toBe(false);
		expect(auditPersonDeleted(db, anna, { id: 'b1', name: 'Ben', role: 'parent' })).toBe(true);
		expect(listAudit(db).map((e) => [e.action, e.label])).toEqual([
			['person_delete', 'Ben (Eltern) gelöscht']
		]);
	});

	it('enthält keine Ziffern aus Beträgen, nur Namen und Rollen', () => {
		auditRights(db, anna, { id: 'b1', name: 'Ben' }, null, { role: 'parent', isAdmin: true });
		for (const e of listAudit(db)) expect(e.label).not.toMatch(/\d/);
	});
});
