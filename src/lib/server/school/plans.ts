/**
 * Stundenpläne (Issue #66): anlegen (mit Vorlage oder als Kopie), Gültigkeit ändern, löschen,
 * Zeitraster, Fächer, Wochenraster und Betreuung/AGs. Bezüge werden geprüft: Ein Fach oder
 * eine Stunde muss zum selben Plan gehören, sonst wird nichts gespeichert.
 */
import { and, count, eq, sql } from 'drizzle-orm';
import {
	person,
	schoolBlock,
	schoolLesson,
	schoolPeriod,
	schoolPlan,
	schoolSubject
} from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { toRole } from '../../roles.ts';
import { suggestColor } from '../../school/colors.ts';
import { suggestKuerzel } from '../../school/subjects.ts';
import {
	LIMITS,
	type BlockData,
	type LessonFormValues,
	type PeriodValues,
	type PlanFormValues,
	type SubjectFormValues
} from './parse.ts';

export type Result<T = string> = { ok: true; id: T } | { ok: false; error: string };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

/**
 * Vorlage für ein neues Zeitraster: 45-Minuten-Stunden ab 7:45 mit 5 Minuten Wechsel,
 * großen Pausen nach der 2. und 4. Stunde und Mittagspause nach der 6.
 */
export const TEMPLATE_PERIODS: readonly PeriodValues[] = [
	{ start: '07:45', end: '08:30' },
	{ start: '08:35', end: '09:20' },
	{ start: '09:40', end: '10:25' },
	{ start: '10:30', end: '11:15' },
	{ start: '11:30', end: '12:15' },
	{ start: '12:20', end: '13:05' },
	{ start: '13:50', end: '14:35' },
	{ start: '14:40', end: '15:25' }
];

/** Ist die Person ein Kind? Nur Kinder haben Stundenpläne und Noten (E-7). */
export function isChild(db: Db, personId: string): boolean {
	const row = db.select({ role: person.role }).from(person).where(eq(person.id, personId)).get();
	return !!row && toRole(row.role) === 'child';
}

export function getPlan(db: Db, planId: string) {
	return db.select().from(schoolPlan).where(eq(schoolPlan.id, planId)).get();
}

function validFromTaken(db: Db, personId: string, validFrom: string, exceptId?: string): boolean {
	const row = db
		.select({ id: schoolPlan.id })
		.from(schoolPlan)
		.where(and(eq(schoolPlan.personId, personId), eq(schoolPlan.validFrom, validFrom)))
		.get();
	return !!row && row.id !== exceptId;
}

const VALID_FROM_TAKEN = 'Für diesen Tag gibt es schon einen Plan.';

/**
 * Legt einen Plan an: neu mit dem Zeitraster der Vorlage oder als Kopie eines vorhandenen
 * Plans (Zeitraster, Fächer, Stunden, Betreuung; alles mit neuen IDs, eine Transaktion).
 * Der bisherige Plan gilt damit automatisch bis zum Vortag (US-9).
 */
export function createPlan(db: Db, values: PlanFormValues, actorId: string | null): Result {
	return db.transaction((tx) => {
		if (!isChild(tx, values.personId)) return fail('Stundenpläne gibt es nur für Kinder.');
		const plans = tx
			.select({ n: count() })
			.from(schoolPlan)
			.where(eq(schoolPlan.personId, values.personId))
			.get()!.n;
		if (plans >= LIMITS.plansPerPerson)
			return fail(`Höchstens ${LIMITS.plansPerPerson} Pläne je Kind. Bitte alte Pläne löschen.`);
		if (validFromTaken(tx, values.personId, values.validFrom)) return fail(VALID_FROM_TAKEN);
		const source = values.copyFromId ? getPlan(tx, values.copyFromId) : undefined;
		if (values.copyFromId && !source) return fail('Der Plan zum Kopieren fehlt.');

		const id = tx
			.insert(schoolPlan)
			.values({ personId: values.personId, validFrom: values.validFrom, createdBy: actorId })
			.returning({ id: schoolPlan.id })
			.get().id;

		if (!source) {
			tx.insert(schoolPeriod)
				.values(TEMPLATE_PERIODS.map((p, i) => ({ planId: id, number: i + 1, ...p })))
				.run();
			return { ok: true, id };
		}

		const periods = tx.select().from(schoolPeriod).where(eq(schoolPeriod.planId, source.id)).all();
		if (periods.length > 0) {
			tx.insert(schoolPeriod)
				.values(periods.map((p) => ({ planId: id, number: p.number, start: p.start, end: p.end })))
				.run();
		}
		const subjectIds = new Map<string, string>();
		for (const s of tx
			.select()
			.from(schoolSubject)
			.where(eq(schoolSubject.planId, source.id))
			.all()) {
			const newId = tx
				.insert(schoolSubject)
				.values({ planId: id, name: s.name, kuerzel: s.kuerzel, farbe: s.farbe, bring: s.bring })
				.returning({ id: schoolSubject.id })
				.get().id;
			subjectIds.set(s.id, newId);
		}
		const lessons = tx.select().from(schoolLesson).where(eq(schoolLesson.planId, source.id)).all();
		if (lessons.length > 0) {
			tx.insert(schoolLesson)
				.values(
					lessons.map((l) => ({
						planId: id,
						weekday: l.weekday,
						period: l.period,
						subjectId: subjectIds.get(l.subjectId)!
					}))
				)
				.run();
		}
		const blocks = tx.select().from(schoolBlock).where(eq(schoolBlock.planId, source.id)).all();
		if (blocks.length > 0) {
			tx.insert(schoolBlock)
				.values(
					blocks.map((b) => ({
						planId: id,
						weekday: b.weekday,
						start: b.start,
						end: b.end,
						title: b.title,
						kind: b.kind
					}))
				)
				.run();
		}
		return { ok: true, id };
	});
}

/** Ändert, ab wann ein Plan gilt. */
export function setValidFrom(db: Db, planId: string, validFrom: string): Result {
	const plan = getPlan(db, planId);
	if (!plan) return fail('Der Plan fehlt.');
	if (validFromTaken(db, plan.personId, validFrom, planId)) return fail(VALID_FROM_TAKEN);
	db.update(schoolPlan).set({ validFrom }).where(eq(schoolPlan.id, planId)).run();
	return { ok: true, id: planId };
}

/** Löscht einen Plan mit allem, was dazugehört (Änderungen und Noten hängen am Kind, bleiben). */
export function deletePlan(db: Db, planId: string): boolean {
	return db.delete(schoolPlan).where(eq(schoolPlan.id, planId)).run().changes > 0;
}

/**
 * Ersetzt das Zeitraster. Stunden im Wochenraster, deren Nummer es nicht mehr gibt, fallen
 * weg; die übrigen behalten ihre Nummer (die 3. Stunde bleibt die 3.).
 */
export function setPeriods(db: Db, planId: string, periods: readonly PeriodValues[]): Result {
	if (periods.length > LIMITS.periods) return fail(`Höchstens ${LIMITS.periods} Stunden.`);
	return db.transaction((tx) => {
		if (!getPlan(tx, planId)) return fail('Der Plan fehlt.');
		tx.delete(schoolPeriod).where(eq(schoolPeriod.planId, planId)).run();
		if (periods.length > 0) {
			tx.insert(schoolPeriod)
				.values(periods.map((p, i) => ({ planId, number: i + 1, start: p.start, end: p.end })))
				.run();
		}
		tx.delete(schoolLesson)
			.where(and(eq(schoolLesson.planId, planId), sql`${schoolLesson.period} > ${periods.length}`))
			.run();
		return { ok: true, id: planId };
	});
}

/**
 * Legt ein Fach an (`subjectId` = null) oder ändert es. Fehlen Kürzel oder Farbe, schlägt die
 * App sie vor (US-1: „der Name genügt“). Namen sind je Plan eindeutig (ohne Groß-/Kleinschreibung).
 */
export function saveSubject(
	db: Db,
	planId: string,
	subjectId: string | null,
	values: SubjectFormValues
): Result {
	return db.transaction((tx) => {
		if (!getPlan(tx, planId)) return fail('Der Plan fehlt.');
		const all = tx.select().from(schoolSubject).where(eq(schoolSubject.planId, planId)).all();
		const existing = subjectId ? all.find((s) => s.id === subjectId) : undefined;
		if (subjectId && !existing) return fail('Das Fach fehlt.');
		const others = all.filter((s) => s.id !== subjectId);
		const key = values.name.toLocaleLowerCase('de');
		if (others.some((s) => s.name.toLocaleLowerCase('de') === key))
			return fail('Dieses Fach gibt es schon.');
		if (!existing && all.length >= LIMITS.subjects)
			return fail(`Höchstens ${LIMITS.subjects} Fächer je Plan.`);
		const row = {
			name: values.name,
			kuerzel:
				values.kuerzel ||
				suggestKuerzel(
					values.name,
					others.map((s) => s.kuerzel)
				) ||
				values.name.slice(0, 1).toLocaleUpperCase('de'),
			farbe: values.farbe || existing?.farbe || suggestColor(others.map((s) => s.farbe)),
			bring: values.bring || null
		};
		if (existing) {
			tx.update(schoolSubject).set(row).where(eq(schoolSubject.id, existing.id)).run();
			return { ok: true, id: existing.id };
		}
		const id = tx
			.insert(schoolSubject)
			.values({ planId, ...row })
			.returning({ id: schoolSubject.id })
			.get().id;
		return { ok: true, id };
	});
}

/** Löscht ein Fach samt seinen Stunden im Wochenraster. */
export function deleteSubject(db: Db, planId: string, subjectId: string): boolean {
	return (
		db
			.delete(schoolSubject)
			.where(and(eq(schoolSubject.id, subjectId), eq(schoolSubject.planId, planId)))
			.run().changes > 0
	);
}

/** Setzt (oder leert, `subjectId` = null) eine Stunde im Wochenraster. */
export function setLesson(db: Db, planId: string, lesson: LessonFormValues): Result {
	return db.transaction((tx) => {
		if (!getPlan(tx, planId)) return fail('Der Plan fehlt.');
		const period = tx
			.select({ id: schoolPeriod.id })
			.from(schoolPeriod)
			.where(and(eq(schoolPeriod.planId, planId), eq(schoolPeriod.number, lesson.period)))
			.get();
		if (!period) return fail('Diese Stunde gibt es im Zeitraster nicht.');
		if (lesson.subjectId) {
			const subject = tx
				.select({ id: schoolSubject.id })
				.from(schoolSubject)
				.where(and(eq(schoolSubject.id, lesson.subjectId), eq(schoolSubject.planId, planId)))
				.get();
			if (!subject) return fail('Das Fach gehört nicht zu diesem Plan.');
		}
		const slot = and(
			eq(schoolLesson.planId, planId),
			eq(schoolLesson.weekday, lesson.weekday),
			eq(schoolLesson.period, lesson.period)
		);
		if (!lesson.subjectId) {
			tx.delete(schoolLesson).where(slot).run();
			return { ok: true, id: planId };
		}
		tx.insert(schoolLesson)
			.values({
				planId,
				weekday: lesson.weekday,
				period: lesson.period,
				subjectId: lesson.subjectId
			})
			.onConflictDoUpdate({
				target: [schoolLesson.planId, schoolLesson.weekday, schoolLesson.period],
				set: { subjectId: lesson.subjectId }
			})
			.run();
		return { ok: true, id: planId };
	});
}

/** Legt eine Betreuung/AG an (`blockId` = null) oder ändert sie. */
export function saveBlock(db: Db, planId: string, blockId: string | null, data: BlockData): Result {
	return db.transaction((tx) => {
		if (!getPlan(tx, planId)) return fail('Der Plan fehlt.');
		if (blockId) {
			const changed = tx
				.update(schoolBlock)
				.set(data)
				.where(and(eq(schoolBlock.id, blockId), eq(schoolBlock.planId, planId)))
				.run().changes;
			return changed > 0 ? { ok: true, id: blockId } : fail('Der Eintrag fehlt.');
		}
		const n = tx
			.select({ n: count() })
			.from(schoolBlock)
			.where(eq(schoolBlock.planId, planId))
			.get()!.n;
		if (n >= LIMITS.blocks)
			return fail(`Höchstens ${LIMITS.blocks} Einträge für Betreuung und AGs.`);
		const id = tx
			.insert(schoolBlock)
			.values({ planId, ...data })
			.returning({ id: schoolBlock.id })
			.get().id;
		return { ok: true, id };
	});
}

export function deleteBlock(db: Db, planId: string, blockId: string): boolean {
	return (
		db
			.delete(schoolBlock)
			.where(and(eq(schoolBlock.id, blockId), eq(schoolBlock.planId, planId)))
			.run().changes > 0
	);
}
