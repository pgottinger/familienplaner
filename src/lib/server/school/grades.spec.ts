import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { person, schoolGrade } from '../db/schema.ts';
import { createTestDb } from '../db/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import {
	createPlan,
	deleteGrade,
	deletePlan,
	getGrade,
	gradeSubjectChoices,
	gradesBySubject,
	gradeSubjects,
	LIMITS,
	listGrades,
	restoreGrade,
	saveGrade,
	saveSubject,
	type GradeData
} from './index.ts';

function addPerson(db: Db, name: string, role: 'parent' | 'child') {
	return db
		.insert(person)
		.values({ name, kuerzel: name.slice(0, 2), farbe: '#2563eb', pinHash: 'x', role })
		.returning({ id: person.id })
		.get().id;
}

function ok<T>(r: { ok: true; id: T } | { ok: false; error: string }): T {
	if (!r.ok) throw new Error(r.error);
	return r.id;
}

describe('Schule – Noten', () => {
	let db: Db;
	let anna: string;
	let tom: string;

	const grade = (extra: Partial<GradeData> = {}): GradeData => ({
		personId: tom,
		date: '2026-12-10',
		subject: 'Mathe',
		grade: '2-',
		note: 'Klassenarbeit Bruchrechnung',
		...extra
	});

	beforeEach(() => {
		db = createTestDb();
		anna = addPerson(db, 'Anna', 'parent');
		tom = addPerson(db, 'Tom', 'child');
	});

	it('eintragen und auflisten, die neueste zuerst', () => {
		ok(saveGrade(db, null, grade({ date: '2026-11-03', grade: '3' }), anna));
		ok(saveGrade(db, null, grade(), anna));
		ok(saveGrade(db, null, grade({ date: '2026-12-01', subject: 'Deutsch', grade: '1' }), anna));
		expect(listGrades(db, tom).map((g) => [g.date, g.subject, g.grade])).toEqual([
			['2026-12-10', 'Mathe', '2-'],
			['2026-12-01', 'Deutsch', '1'],
			['2026-11-03', 'Mathe', '3']
		]);
	});

	it('Noten gibt es nur für Kinder', () => {
		expect(saveGrade(db, null, grade({ personId: anna }), anna)).toEqual({
			ok: false,
			error: 'Noten gibt es nur für Kinder.'
		});
	});

	it('das Fach wird an die Schreibweise eines bekannten Fachs angeglichen', () => {
		const plan = ok(
			createPlan(db, { personId: tom, validFrom: '2026-09-14', copyFromId: '' }, anna)
		);
		ok(saveSubject(db, plan, null, { name: 'Englisch', kuerzel: '', farbe: '', bring: '' }));
		const id = ok(saveGrade(db, null, grade({ subject: 'englisch' }), anna));
		expect(getGrade(db, id)?.subject).toBe('Englisch');
		const id2 = ok(saveGrade(db, null, grade({ subject: 'Physik' }), anna));
		const id3 = ok(saveGrade(db, null, grade({ subject: 'PHYSIK' }), anna));
		expect([getGrade(db, id2)?.subject, getGrade(db, id3)?.subject]).toEqual(['Physik', 'Physik']);
	});

	it('Fachvorschläge aus Plänen und Noten, ohne Dopplungen, alphabetisch', () => {
		const plan = ok(
			createPlan(db, { personId: tom, validFrom: '2026-09-14', copyFromId: '' }, anna)
		);
		ok(saveSubject(db, plan, null, { name: 'Mathe', kuerzel: '', farbe: '', bring: '' }));
		ok(saveSubject(db, plan, null, { name: 'Deutsch', kuerzel: '', farbe: '', bring: '' }));
		ok(createPlan(db, { personId: tom, validFrom: '2027-02-01', copyFromId: plan }, anna));
		ok(saveGrade(db, null, grade({ subject: 'Ethik' }), anna));
		expect(gradeSubjects(db, tom)).toEqual(['Deutsch', 'Ethik', 'Mathe']);
	});

	it('Auswahl beim Eintragen: Fächer des heute gültigen Plans mit Kürzel und Farbe', () => {
		const old = ok(
			createPlan(db, { personId: tom, validFrom: '2026-09-14', copyFromId: '' }, anna)
		);
		ok(saveSubject(db, old, null, { name: 'Mathe', kuerzel: 'M', farbe: 'blue', bring: '' }));
		ok(saveSubject(db, old, null, { name: 'Latein', kuerzel: 'L', farbe: 'red', bring: '' }));
		const next = ok(
			createPlan(db, { personId: tom, validFrom: '2027-02-01', copyFromId: '' }, anna)
		);
		ok(saveSubject(db, next, null, { name: 'Physik', kuerzel: 'Ph', farbe: 'teal', bring: '' }));
		expect(gradeSubjectChoices(db, tom, '2026-12-17')).toEqual([
			{ name: 'Latein', kuerzel: 'L', farbe: 'red' },
			{ name: 'Mathe', kuerzel: 'M', farbe: 'blue' }
		]);
		expect(gradeSubjectChoices(db, tom, '2027-02-01').map((c) => c.name)).toEqual(['Physik']);
	});

	it('Auswahl: vor dem ersten Plan der zuletzt angelegte, ohne Plan keine Fächer', () => {
		expect(gradeSubjectChoices(db, tom, '2026-12-17')).toEqual([]);
		const plan = ok(
			createPlan(db, { personId: tom, validFrom: '2027-02-01', copyFromId: '' }, anna)
		);
		ok(saveSubject(db, plan, null, { name: 'Mathe', kuerzel: 'M', farbe: 'blue', bring: '' }));
		expect(gradeSubjectChoices(db, tom, '2026-12-17').map((c) => c.name)).toEqual(['Mathe']);
	});

	it('Auswahl: das Fach einer vorhandenen Note bleibt grau wählbar, auch ohne Plan', () => {
		const plan = ok(
			createPlan(db, { personId: tom, validFrom: '2026-09-14', copyFromId: '' }, anna)
		);
		ok(saveSubject(db, plan, null, { name: 'Mathe', kuerzel: 'M', farbe: 'blue', bring: '' }));
		expect(gradeSubjectChoices(db, tom, '2026-12-17', 'Ethik')).toEqual([
			{ name: 'Ethik', kuerzel: 'Et', farbe: 'slate' },
			{ name: 'Mathe', kuerzel: 'M', farbe: 'blue' }
		]);
		expect(gradeSubjectChoices(db, tom, '2026-12-17', 'mathe')).toHaveLength(1);
	});

	it('Übersicht je Fach: alle Noten eines Fachs zusammen, die neueste zuerst, nur dieses Kind', () => {
		const mia = addPerson(db, 'Mia', 'child');
		const m1 = ok(saveGrade(db, null, grade({ date: '2026-11-03', grade: '3', note: null }), anna));
		const d = ok(saveGrade(db, null, grade({ date: '2026-12-01', subject: 'Deutsch' }), anna));
		const m2 = ok(saveGrade(db, null, grade({ grade: '1' }), anna));
		ok(saveGrade(db, null, grade({ personId: mia }), anna));
		const result = gradesBySubject(db, tom, '2026-12-17');
		expect(result.map((s) => [s.name, s.grades.map((g) => g.id)])).toEqual([
			['Deutsch', [d]],
			['Mathe', [m2, m1]]
		]);
		expect(result[1].grades[1]).toEqual({ id: m1, date: '2026-11-03', grade: '3', note: null });
	});

	it('Übersicht je Fach: Kürzel und Farbe aus dem gültigen, sonst dem jüngsten Plan, sonst grau', () => {
		const add = (validFrom: string, subjects: [string, string, string][]) => {
			const plan = ok(createPlan(db, { personId: tom, validFrom, copyFromId: '' }, anna));
			for (const [name, kuerzel, farbe] of subjects)
				ok(saveSubject(db, plan, null, { name, kuerzel, farbe, bring: '' }));
		};
		add('2025-09-15', [
			['Mathe', 'Ma', 'red'],
			['Latein', 'L', 'red']
		]);
		add('2026-09-14', [['Mathe', 'M', 'blue']]);
		add('2027-02-01', [
			['Mathe', 'Mt', 'teal'],
			['Physik', 'Ph', 'teal']
		]);
		for (const subject of ['Mathe', 'Latein', 'Physik', 'Ethik'])
			ok(saveGrade(db, null, grade({ subject }), anna));
		expect(gradesBySubject(db, tom, '2026-12-17').map((s) => [s.name, s.kuerzel, s.farbe])).toEqual(
			[
				['Ethik', 'Et', 'slate'],
				['Latein', 'L', 'red'],
				['Mathe', 'M', 'blue'],
				['Physik', 'Ph', 'teal']
			]
		);
	});

	it('Noten überstehen das Löschen des Plans', () => {
		const plan = ok(
			createPlan(db, { personId: tom, validFrom: '2026-09-14', copyFromId: '' }, anna)
		);
		ok(saveSubject(db, plan, null, { name: 'Mathe', kuerzel: '', farbe: '', bring: '' }));
		ok(saveGrade(db, null, grade(), anna));
		deletePlan(db, plan);
		expect(listGrades(db, tom)).toHaveLength(1);
	});

	it('ändern, auch das Datum; eine unbekannte Note nicht', () => {
		const id = ok(saveGrade(db, null, grade(), anna));
		ok(saveGrade(db, id, grade({ grade: '2', date: '2026-12-11', note: null }), anna));
		expect(getGrade(db, id)).toMatchObject({ grade: '2', date: '2026-12-11', note: null });
		expect(saveGrade(db, crypto.randomUUID(), grade(), anna).ok).toBe(false);
	});

	it('löschen und wiederherstellen: alle Felder und Urheber bleiben', () => {
		const id = ok(saveGrade(db, null, grade(), anna));
		const before = getGrade(db, id)!;
		const deleted = deleteGrade(db, id)!;
		expect(listGrades(db, tom)).toEqual([]);
		expect(deleteGrade(db, id)).toBeUndefined();
		const restored = ok(restoreGrade(db, deleted));
		expect({ ...getGrade(db, restored)!, id }).toEqual(before);
	});

	it('wiederherstellen prüft die Werte erneut', () => {
		const deleted = deleteGrade(db, ok(saveGrade(db, null, grade(), anna)))!;
		expect(restoreGrade(db, { ...deleted, grade: '7' }).ok).toBe(false);
		expect(restoreGrade(db, { ...deleted, personId: anna }).ok).toBe(false);
	});

	it('ein gelöschter Urheber wird beim Wiederherstellen null', () => {
		const ben = addPerson(db, 'Ben', 'parent');
		const deleted = deleteGrade(db, ok(saveGrade(db, null, grade(), ben)))!;
		db.delete(person).where(eq(person.id, ben)).run();
		const id = ok(restoreGrade(db, { ...deleted, createdAt: Number.NaN }));
		expect(getGrade(db, id)?.createdBy).toBeNull();
	});

	it('Person löschen entfernt ihre Noten', () => {
		ok(saveGrade(db, null, grade(), anna));
		db.delete(person).where(eq(person.id, tom)).run();
		expect(listGrades(db, tom)).toEqual([]);
	});

	it('mehr als 1000 Noten je Kind werden abgelehnt', () => {
		// Bestand per Sammel-Insert (schnell); die Grenze prüft die Fachfunktion.
		ok(saveGrade(db, null, grade(), anna));
		db.insert(schoolGrade)
			.values(Array.from({ length: LIMITS.gradesPerPerson - 1 }, () => grade()))
			.run();
		expect(saveGrade(db, null, grade(), anna)).toEqual({
			ok: false,
			error: 'Höchstens 1000 Noten je Kind.'
		});
	});
});
