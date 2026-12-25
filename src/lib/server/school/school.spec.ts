import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
	person,
	schoolDayChange,
	schoolLesson,
	schoolPeriod,
	schoolSubject
} from '../db/schema.ts';
import { createTestDb } from '../db/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import {
	changesBetween,
	childrenWithPlans,
	createPlan,
	daysFor,
	deleteBlock,
	deleteChange,
	deletePlan,
	deleteSubject,
	getChange,
	LIMITS,
	listChildren,
	listPlans,
	loadPlans,
	overview,
	planDetail,
	planFor,
	restoreChange,
	saveBlock,
	saveChange,
	saveSubject,
	setLesson,
	setPeriods,
	setValidFrom,
	TEMPLATE_PERIODS,
	type ChangeData
} from './index.ts';

let created = 0;

/** Person mit fortlaufendem Anlegezeitpunkt (Reihenfolge wie in der Personenliste). */
function addPerson(db: Db, name: string, role: 'parent' | 'child') {
	const createdAt = new Date(Date.UTC(2026, 0, 1) + ++created * 1000);
	return db
		.insert(person)
		.values({ name, kuerzel: name.slice(0, 2), farbe: '#2563eb', pinHash: 'x', role, createdAt })
		.returning({ id: person.id })
		.get().id;
}

function ok<T>(r: { ok: true; id: T } | { ok: false; error: string }): T {
	if (!r.ok) throw new Error(r.error);
	return r.id;
}

const subject = (name: string, bring = '') => ({ name, kuerzel: '', farbe: '', bring });

describe('Schule – Stundenpläne', () => {
	let db: Db;
	let anna: string;
	let tom: string;
	let mia: string;

	beforeEach(() => {
		db = createTestDb();
		anna = addPerson(db, 'Anna', 'parent');
		tom = addPerson(db, 'Tom', 'child');
		mia = addPerson(db, 'Mia', 'child');
	});

	const newPlan = (personId = tom, validFrom = '2026-09-14', copyFromId = '') =>
		ok(createPlan(db, { personId, validFrom, copyFromId }, anna));

	describe('Kinder mit Plan (U-3)', () => {
		it('nennt nur Kinder, für die es einen Plan gibt, in der Reihenfolge der Personen', () => {
			expect(childrenWithPlans(db)).toEqual([]);
			newPlan(mia);
			newPlan(tom);
			newPlan(tom, '2027-02-01');
			expect(childrenWithPlans(db).map((c) => c.name)).toEqual(['Tom', 'Mia']);
		});
	});

	describe('Plan anlegen', () => {
		it('ein neuer Plan bekommt das Zeitraster der Vorlage', () => {
			const id = newPlan();
			const plan = planDetail(db, id)!;
			expect(plan.periods).toHaveLength(TEMPLATE_PERIODS.length);
			expect(plan.periods[0]).toEqual({ number: 1, start: '07:45', end: '08:30' });
			expect(plan.periods[5].end).toBe('13:05');
		});

		it('Pläne gibt es nur für Kinder (E-7)', () => {
			const r = createPlan(db, { personId: anna, validFrom: '2026-09-14', copyFromId: '' }, anna);
			expect(r).toEqual({ ok: false, error: 'Stundenpläne gibt es nur für Kinder.' });
		});

		it('eine unbekannte Person wird abgelehnt', () => {
			const r = createPlan(
				db,
				{ personId: crypto.randomUUID(), validFrom: '2026-09-14', copyFromId: '' },
				anna
			);
			expect(r.ok).toBe(false);
		});

		it('ein zweiter Plan mit gleichem „gilt ab“ für dasselbe Kind wird abgelehnt (T-33)', () => {
			newPlan();
			const r = createPlan(db, { personId: tom, validFrom: '2026-09-14', copyFromId: '' }, anna);
			expect(r).toEqual({ ok: false, error: 'Für diesen Tag gibt es schon einen Plan.' });
			// Für ein anderes Kind ist derselbe Tag kein Problem.
			expect(newPlan(mia)).toBeTruthy();
		});

		it('mehr als 10 Pläne je Kind werden abgelehnt (T-37)', () => {
			for (let i = 0; i < LIMITS.plansPerPerson; i++) newPlan(tom, `2026-0${1 + (i % 9)}-1${i}`);
			const r = createPlan(db, { personId: tom, validFrom: '2030-01-01', copyFromId: '' }, anna);
			expect(r.ok).toBe(false);
		});

		it('eine Kopie von einem fehlenden Plan wird abgelehnt', () => {
			const r = createPlan(
				db,
				{ personId: tom, validFrom: '2027-02-01', copyFromId: crypto.randomUUID() },
				anna
			);
			expect(r).toEqual({ ok: false, error: 'Der Plan zum Kopieren fehlt.' });
		});
	});

	describe('Kopie zum Halbjahr (US-9)', () => {
		it('übernimmt Zeitraster, Fächer, Stunden und Betreuung mit neuen IDs (T-32)', () => {
			const old = newPlan();
			const ma = ok(saveSubject(db, old, null, subject('Mathe')));
			const sp = ok(saveSubject(db, old, null, subject('Sport', 'Sportbeutel')));
			ok(setLesson(db, old, { weekday: 1, period: 1, subjectId: ma }));
			ok(setLesson(db, old, { weekday: 1, period: 2, subjectId: sp }));
			ok(
				saveBlock(db, old, null, {
					weekday: 1,
					start: '13:05',
					end: '14:00',
					title: 'Kernzeit',
					kind: 'care'
				})
			);
			const copy = newPlan(tom, '2027-02-01', old);

			const a = planDetail(db, old)!;
			const b = planDetail(db, copy)!;
			expect(b.periods).toEqual(a.periods);
			expect(b.subjects.map((s) => [s.name, s.bring])).toEqual(
				a.subjects.map((s) => [s.name, s.bring])
			);
			expect(b.subjects.map((s) => s.id)).not.toContain(ma);
			expect(b.blocks.map((x) => x.title)).toEqual(['Kernzeit']);
			const names = (p: typeof a) =>
				p.lessons.map((l) => p.subjects.find((s) => s.id === l.subjectId)!.name).sort();
			expect(names(b)).toEqual(['Mathe', 'Sport']);
		});

		it('Änderungen an der Kopie lassen das Original unverändert (T-32)', () => {
			const old = newPlan();
			const ma = ok(saveSubject(db, old, null, subject('Mathe')));
			ok(setLesson(db, old, { weekday: 1, period: 1, subjectId: ma }));
			const copy = newPlan(tom, '2027-02-01', old);
			const copyMa = planDetail(db, copy)!.subjects[0].id;
			ok(saveSubject(db, copy, copyMa, subject('Mathematik', 'Zirkel')));
			ok(setLesson(db, copy, { weekday: 1, period: 1, subjectId: null }));
			ok(setPeriods(db, copy, [{ start: '08:00', end: '08:45' }]));

			const a = planDetail(db, old)!;
			expect(a.subjects[0]).toMatchObject({ name: 'Mathe', bring: null });
			expect(a.lessons).toHaveLength(1);
			expect(a.periods).toHaveLength(TEMPLATE_PERIODS.length);
		});

		it('der alte Plan gilt bis zum Vortag, der neue ab seinem Tag (T-30)', () => {
			const old = newPlan();
			const copy = newPlan(tom, '2027-02-01', old);
			expect(planFor(db, tom, '2027-01-31')?.id).toBe(old);
			expect(planFor(db, tom, '2027-02-01')?.id).toBe(copy);
			expect(listPlans(db, tom)).toEqual([
				{ id: old, validFrom: '2026-09-14', validTo: '2027-01-31' },
				{ id: copy, validFrom: '2027-02-01', validTo: null }
			]);
		});

		it('vor dem ersten Plan gibt es keinen (T-31)', () => {
			newPlan();
			expect(planFor(db, tom, '2026-09-13')).toBeNull();
			expect(planFor(db, mia, '2026-12-17')).toBeNull();
		});
	});

	describe('Gültigkeit und Löschen', () => {
		it('„gilt ab“ lässt sich ändern, aber nicht auf den Tag eines anderen Plans', () => {
			const a = newPlan();
			const b = newPlan(tom, '2027-02-01');
			expect(setValidFrom(db, a, '2026-09-15')).toEqual({ ok: true, id: a });
			expect(setValidFrom(db, a, '2027-02-01').ok).toBe(false);
			expect(setValidFrom(db, b, '2027-02-01')).toEqual({ ok: true, id: b });
			expect(setValidFrom(db, crypto.randomUUID(), '2027-02-01').ok).toBe(false);
		});

		it('Plan löschen entfernt Zeitraster, Fächer und Stunden, Änderungen bleiben', () => {
			const id = newPlan();
			const ma = ok(saveSubject(db, id, null, subject('Mathe')));
			ok(setLesson(db, id, { weekday: 1, period: 1, subjectId: ma }));
			ok(saveChange(db, null, change(tom, '2026-12-17'), anna));
			expect(deletePlan(db, id)).toBe(true);
			expect(deletePlan(db, id)).toBe(false);
			expect(db.select().from(schoolSubject).all()).toEqual([]);
			expect(db.select().from(schoolLesson).all()).toEqual([]);
			expect(db.select().from(schoolPeriod).all()).toEqual([]);
			expect(changesBetween(db, [tom], '2026-12-17', '2026-12-17')).toHaveLength(1);
		});

		it('Person löschen entfernt Pläne und Änderungen (T-40)', () => {
			newPlan();
			ok(saveChange(db, null, change(tom, '2026-12-17'), anna));
			db.delete(person).where(eq(person.id, tom)).run();
			expect(loadPlans(db, [tom])).toEqual([]);
			expect(changesBetween(db, [tom], '2026-01-01', '2030-01-01')).toEqual([]);
		});

		it('wer den Plan angelegt hat, darf gelöscht werden (set null)', () => {
			const id = newPlan();
			db.delete(person).where(eq(person.id, anna)).run();
			expect(planDetail(db, id)).not.toBeNull();
		});
	});

	describe('Zeitraster', () => {
		it('kürzeres Raster entfernt Stunden mit höherer Nummer, die übrigen bleiben', () => {
			const id = newPlan();
			const ma = ok(saveSubject(db, id, null, subject('Mathe')));
			ok(setLesson(db, id, { weekday: 1, period: 1, subjectId: ma }));
			ok(setLesson(db, id, { weekday: 1, period: 8, subjectId: ma }));
			ok(setPeriods(db, id, TEMPLATE_PERIODS.slice(0, 6)));
			const plan = planDetail(db, id)!;
			expect(plan.periods).toHaveLength(6);
			expect(plan.lessons.map((l) => l.period)).toEqual([1]);
		});

		it('mehr als 12 Stunden werden abgelehnt (T-37)', () => {
			const id = newPlan();
			const many = Array.from({ length: 13 }, (_, i) => ({
				start: `${String(7 + i).padStart(2, '0')}:00`,
				end: `${String(7 + i).padStart(2, '0')}:45`
			}));
			expect(setPeriods(db, id, many).ok).toBe(false);
			expect(setPeriods(db, crypto.randomUUID(), []).ok).toBe(false);
		});

		it('ein leeres Raster ist erlaubt und leert das Wochenraster', () => {
			const id = newPlan();
			const ma = ok(saveSubject(db, id, null, subject('Mathe')));
			ok(setLesson(db, id, { weekday: 1, period: 1, subjectId: ma }));
			ok(setPeriods(db, id, []));
			expect(planDetail(db, id)!.lessons).toEqual([]);
		});
	});

	describe('Fächer', () => {
		it('der Name genügt: Kürzel und Farbe schlägt die App vor', () => {
			const id = newPlan();
			ok(saveSubject(db, id, null, subject('Mathe')));
			ok(saveSubject(db, id, null, subject('Musik')));
			const [ma, mu] = planDetail(db, id)!.subjects;
			expect([ma.kuerzel, ma.farbe]).toEqual(['M', 'red']);
			expect([mu.kuerzel, mu.farbe]).toEqual(['Mu', 'orange']);
		});

		it('gewählte Kürzel und Farben bleiben, beim Ändern ohne Farbe auch die alte', () => {
			const id = newPlan();
			const s = ok(
				saveSubject(db, id, null, { name: 'Deutsch', kuerzel: 'De', farbe: 'blue', bring: '' })
			);
			ok(saveSubject(db, id, s, { name: 'Deutsch', kuerzel: 'D', farbe: '', bring: 'Lektüre' }));
			expect(planDetail(db, id)!.subjects[0]).toMatchObject({
				kuerzel: 'D',
				farbe: 'blue',
				bring: 'Lektüre'
			});
		});

		it('ohne Buchstaben im Namen wird das erste Zeichen das Kürzel', () => {
			const id = newPlan();
			ok(saveSubject(db, id, null, subject('M')));
			ok(saveSubject(db, id, null, subject('m2')));
			ok(saveSubject(db, id, null, subject('42')));
			expect(planDetail(db, id)!.subjects.map((s) => s.kuerzel)).toEqual(['4', 'M', 'M2']);
		});

		it('gleiche Namen in einem Plan werden abgelehnt (ohne Groß-/Kleinschreibung)', () => {
			const id = newPlan();
			ok(saveSubject(db, id, null, subject('Mathe')));
			expect(saveSubject(db, id, null, subject('MATHE'))).toEqual({
				ok: false,
				error: 'Dieses Fach gibt es schon.'
			});
			const other = newPlan(mia);
			expect(saveSubject(db, other, null, subject('Mathe')).ok).toBe(true);
		});

		it('Umbenennen auf den eigenen Namen geht, ein unbekanntes Fach nicht', () => {
			const id = newPlan();
			const s = ok(saveSubject(db, id, null, subject('Mathe')));
			expect(saveSubject(db, id, s, subject('mathe')).ok).toBe(true);
			expect(saveSubject(db, id, crypto.randomUUID(), subject('Physik')).ok).toBe(false);
			expect(saveSubject(db, crypto.randomUUID(), null, subject('Physik')).ok).toBe(false);
		});

		it('mehr als 30 Fächer werden abgelehnt (T-37)', () => {
			const id = newPlan();
			for (let i = 0; i < LIMITS.subjects; i++) ok(saveSubject(db, id, null, subject(`Fach ${i}`)));
			expect(saveSubject(db, id, null, subject('Fach 31')).ok).toBe(false);
		});

		it('ein Fach löschen entfernt seine Stunden (T-40)', () => {
			const id = newPlan();
			const ma = ok(saveSubject(db, id, null, subject('Mathe')));
			ok(setLesson(db, id, { weekday: 1, period: 1, subjectId: ma }));
			const other = newPlan(mia);
			expect(deleteSubject(db, other, ma)).toBe(false);
			expect(deleteSubject(db, id, ma)).toBe(true);
			expect(planDetail(db, id)!.lessons).toEqual([]);
		});
	});

	describe('Wochenraster', () => {
		it('eine Stunde erneut setzen ersetzt das Fach, nie zwei Zeilen', () => {
			const id = newPlan();
			const ma = ok(saveSubject(db, id, null, subject('Mathe')));
			const de = ok(saveSubject(db, id, null, subject('Deutsch')));
			ok(setLesson(db, id, { weekday: 2, period: 3, subjectId: ma }));
			ok(setLesson(db, id, { weekday: 2, period: 3, subjectId: de }));
			expect(planDetail(db, id)!.lessons).toEqual([{ weekday: 2, period: 3, subjectId: de }]);
		});

		it('ein Fach aus einem anderen Plan wird abgelehnt, nichts gespeichert (T-34)', () => {
			const id = newPlan();
			const foreign = ok(saveSubject(db, newPlan(mia), null, subject('Mathe')));
			expect(setLesson(db, id, { weekday: 1, period: 1, subjectId: foreign })).toEqual({
				ok: false,
				error: 'Das Fach gehört nicht zu diesem Plan.'
			});
			expect(planDetail(db, id)!.lessons).toEqual([]);
		});

		it('eine Stunde außerhalb des Zeitrasters wird abgelehnt', () => {
			const id = newPlan();
			const ma = ok(saveSubject(db, id, null, subject('Mathe')));
			expect(setLesson(db, id, { weekday: 1, period: 9, subjectId: ma }).ok).toBe(false);
			expect(setLesson(db, crypto.randomUUID(), { weekday: 1, period: 1, subjectId: ma }).ok).toBe(
				false
			);
		});

		it('leeren entfernt die Stunde', () => {
			const id = newPlan();
			const ma = ok(saveSubject(db, id, null, subject('Mathe')));
			ok(setLesson(db, id, { weekday: 1, period: 1, subjectId: ma }));
			ok(setLesson(db, id, { weekday: 1, period: 1, subjectId: null }));
			expect(planDetail(db, id)!.lessons).toEqual([]);
		});
	});

	describe('Betreuung und AGs', () => {
		const kernzeit = {
			weekday: 1,
			start: '13:05',
			end: '14:00',
			title: 'Kernzeit',
			kind: 'care' as const
		};

		it('anlegen, ändern und löschen', () => {
			const id = newPlan();
			const b = ok(saveBlock(db, id, null, kernzeit));
			ok(saveBlock(db, id, b, { ...kernzeit, end: '14:30' }));
			expect(planDetail(db, id)!.blocks).toEqual([{ id: b, ...kernzeit, end: '14:30' }]);
			expect(deleteBlock(db, id, b)).toBe(true);
			expect(planDetail(db, id)!.blocks).toEqual([]);
		});

		it('ein Eintrag eines anderen Plans lässt sich weder ändern noch löschen', () => {
			const id = newPlan();
			const b = ok(saveBlock(db, newPlan(mia), null, kernzeit));
			expect(saveBlock(db, id, b, kernzeit).ok).toBe(false);
			expect(deleteBlock(db, id, b)).toBe(false);
			expect(saveBlock(db, crypto.randomUUID(), null, kernzeit).ok).toBe(false);
		});

		it('mehr als 20 Einträge werden abgelehnt', () => {
			const id = newPlan();
			for (let i = 0; i < LIMITS.blocks; i++) ok(saveBlock(db, id, null, kernzeit));
			expect(saveBlock(db, id, null, kernzeit).ok).toBe(false);
		});
	});

	describe('Tage und Übersicht', () => {
		function fullPlan(personId: string) {
			const id = newPlan(personId);
			const sp = ok(saveSubject(db, id, null, subject('Sport', 'Sportbeutel')));
			const ma = ok(saveSubject(db, id, null, subject('Mathe')));
			for (const weekday of [1, 2, 3, 4, 5]) {
				ok(setLesson(db, id, { weekday, period: 1, subjectId: ma }));
				ok(setLesson(db, id, { weekday, period: 2, subjectId: sp }));
			}
			return id;
		}

		it('daysFor rechnet Änderungen und Ferien ein', () => {
			fullPlan(tom);
			ok(
				saveChange(db, null, { ...change(tom, '2026-12-22'), kind: 'cancel', periods: [2] }, anna)
			);
			const [thu, tue, wed] = daysFor(db, tom, ['2026-12-17', '2026-12-22', '2026-12-23']);
			expect(thu.bring.map((b) => b.label)).toEqual(['Sportbeutel']);
			expect(tue.endsAt).toBe('08:30');
			expect(tue.bring.map((b) => b.label)).toEqual(['Schere']);
			expect(wed.status).toBe('school_holiday');
			expect(daysFor(db, tom, [])).toEqual([]);
		});

		it('overview: nur Kinder mit Plan, Reihenfolge wie die Personenliste, je drei Werktage (T-41)', () => {
			const ben = addPerson(db, 'Ben', 'child');
			fullPlan(ben);
			fullPlan(tom);
			const result = overview(db, '2026-12-18', 3);
			expect(result.map((r) => r.child.name)).toEqual(['Tom', 'Ben']);
			expect(result[0].days.map((d) => [d.date, d.status])).toEqual([
				['2026-12-18', 'school'],
				['2026-12-21', 'school'],
				['2026-12-22', 'school']
			]);
		});

		it('overview lässt Kinder ohne gültigen Plan weg, auch bei 0 Kindern (T-31)', () => {
			expect(overview(db, '2026-12-18')).toEqual([]);
			newPlan(tom, '2027-09-13');
			expect(overview(db, '2026-12-18')).toEqual([]);
		});

		it('overview zeigt ein Kind, dessen Plan erst in den nächsten Tagen beginnt', () => {
			newPlan(tom, '2026-12-21');
			const [r] = overview(db, '2026-12-18', 3);
			expect(r.days.map((d) => d.status)).toEqual(['no_plan', 'school', 'school']);
		});

		it('overview nimmt die Änderungen des eigenen Kindes', () => {
			fullPlan(tom);
			fullPlan(mia);
			ok(saveChange(db, null, { ...change(mia, '2026-12-18'), kind: 'off' }, anna));
			const [t, m] = overview(db, '2026-12-18', 1);
			expect(t.days[0].status).toBe('school');
			expect(m.days[0].status).toBe('off');
		});

		it('listChildren liefert nur Personen mit Rolle Kind', () => {
			expect(listChildren(db).map((c) => c.name)).toEqual(['Tom', 'Mia']);
		});
	});

	function change(personId: string, date: string): ChangeData {
		return {
			personId,
			date,
			kind: 'info',
			periods: [],
			endTime: null,
			reason: null,
			bring: 'Schere',
			note: null
		};
	}

	describe('Änderungen für einen Tag (US-7)', () => {
		it('eine zweite Änderung für Kind und Tag ersetzt die erste, nie zwei Zeilen (T-39)', () => {
			const a = ok(saveChange(db, null, change(tom, '2026-12-17'), anna));
			const b = ok(
				saveChange(
					db,
					null,
					{ ...change(tom, '2026-12-17'), kind: 'end_early', endTime: '11:30' },
					null
				)
			);
			expect(b).toBe(a);
			const rows = changesBetween(db, [tom], '2026-12-17', '2026-12-17');
			expect(rows).toHaveLength(1);
			expect(rows[0]).toMatchObject({ kind: 'end_early', endTime: '11:30', createdBy: null });
		});

		it('am Familiengerät eingetragen: created_by ist null (T-42)', () => {
			const id = ok(saveChange(db, null, change(tom, '2026-12-17'), null));
			expect(getChange(db, id)?.createdBy).toBeNull();
		});

		it('Bearbeiten ändert die Zeile; auf einen Tag mit anderer Änderung verschieben geht nicht', () => {
			const a = ok(saveChange(db, null, change(tom, '2026-12-17'), anna));
			ok(saveChange(db, null, change(tom, '2026-12-18'), anna));
			expect(saveChange(db, a, change(tom, '2026-12-18'), anna).ok).toBe(false);
			expect(saveChange(db, a, { ...change(tom, '2026-12-16'), note: 'neu' }, anna)).toEqual({
				ok: true,
				id: a
			});
			expect(getChange(db, a)).toMatchObject({ date: '2026-12-16', note: 'neu' });
			expect(saveChange(db, crypto.randomUUID(), change(tom, '2026-12-01'), anna).ok).toBe(false);
		});

		it('Änderungen gibt es nur für Kinder', () => {
			expect(saveChange(db, null, change(anna, '2026-12-17'), anna).ok).toBe(false);
		});

		it('ausfallende Stunden werden als Liste gespeichert und gelesen', () => {
			ok(
				saveChange(
					db,
					null,
					{ ...change(tom, '2026-12-17'), kind: 'cancel', periods: [5, 6] },
					anna
				)
			);
			newPlan();
			const [day] = daysFor(db, tom, ['2026-12-17']);
			expect(day.change?.periods).toEqual([5, 6]);
		});

		it('löschen und wiederherstellen: alle Felder und created_by bleiben (T-38)', () => {
			const data: ChangeData = {
				personId: tom,
				date: '2026-12-17',
				kind: 'cancel',
				periods: [7, 8],
				endTime: null,
				reason: null,
				bring: 'Schere',
				note: 'Lehrer krank'
			};
			const id = ok(saveChange(db, null, data, anna));
			const before = getChange(db, id)!;
			const deleted = deleteChange(db, id)!;
			expect(getChange(db, id)).toBeUndefined();
			expect(deleteChange(db, id)).toBeUndefined();
			const restored = ok(restoreChange(db, deleted));
			const after = getChange(db, restored)!;
			expect({ ...after, id: before.id }).toEqual(before);
		});

		it('wiederherstellen prüft die Werte erneut und lässt eine neue Änderung am Tag stehen', () => {
			const id = ok(saveChange(db, null, change(tom, '2026-12-17'), anna));
			const deleted = deleteChange(db, id)!;
			expect(restoreChange(db, { ...deleted, kind: 'boese' }).ok).toBe(false);
			ok(saveChange(db, null, { ...change(tom, '2026-12-17'), bring: 'Kleber' }, anna));
			expect(restoreChange(db, deleted).ok).toBe(false);
			expect(changesBetween(db, [tom], '2026-12-17', '2026-12-17')[0].bring).toBe('Kleber');
		});

		it('ein gelöschter Urheber wird beim Wiederherstellen null', () => {
			const ben = addPerson(db, 'Ben', 'parent');
			const id = ok(saveChange(db, null, change(tom, '2026-12-17'), ben));
			const deleted = deleteChange(db, id)!;
			db.delete(person).where(eq(person.id, ben)).run();
			const restored = ok(restoreChange(db, { ...deleted, createdAt: Number.NaN }));
			expect(getChange(db, restored)?.createdBy).toBeNull();
		});

		it('wiederherstellen für ein Kind, das inzwischen Elternteil ist, geht nicht', () => {
			const id = ok(saveChange(db, null, change(tom, '2026-12-17'), anna));
			const deleted = deleteChange(db, id)!;
			db.update(person).set({ role: 'parent' }).where(eq(person.id, tom)).run();
			expect(restoreChange(db, deleted).ok).toBe(false);
		});

		it('mehr als 400 Änderungen je Kind werden abgelehnt', () => {
			// Bestand per Sammel-Insert (schnell); die Grenze prüft die Fachfunktion.
			db.insert(schoolDayChange)
				.values(
					Array.from({ length: LIMITS.changesPerPerson }, (_, i) => ({
						personId: tom,
						date: new Date(Date.UTC(2026, 0, 1) + i * 86_400_000).toISOString().slice(0, 10),
						kind: 'info' as const
					}))
				)
				.run();
			expect(saveChange(db, null, change(tom, '2030-01-01'), anna)).toEqual({
				ok: false,
				error: 'Höchstens 400 Änderungen je Kind.'
			});
			// Ein Tag mit vorhandener Änderung lässt sich weiter ersetzen.
			expect(saveChange(db, null, change(tom, '2026-01-01'), anna).ok).toBe(true);
		});
	});
});
