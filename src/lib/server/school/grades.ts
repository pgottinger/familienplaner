/**
 * Noten der Kinder (Issue #66, Nachtrag): einfache Liste mit Datum, Fach, Note und Notiz,
 * ohne Gewichtung und Schnitt. Das Fach ist ein Name (Kopie), damit Noten Planwechsel und
 * gelöschte Pläne überstehen. Die ganze Familie sieht die Noten, das Familiengerät nicht.
 */
import { asc, count, desc, eq } from 'drizzle-orm';
import { person, schoolGrade, schoolPlan, schoolSubject, type SchoolGrade } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { isChild, type Result } from './plans.ts';
import { checkGrade, LIMITS, type GradeData } from './parse.ts';

const collator = new Intl.Collator('de');

/** Noten eines Kindes, die neueste zuerst (bei gleichem Tag die zuletzt eingetragene). */
export function listGrades(db: Db, personId: string): SchoolGrade[] {
	return db
		.select()
		.from(schoolGrade)
		.where(eq(schoolGrade.personId, personId))
		.orderBy(desc(schoolGrade.date), desc(schoolGrade.createdAt))
		.all();
}

export function getGrade(db: Db, id: string): SchoolGrade | undefined {
	return db.select().from(schoolGrade).where(eq(schoolGrade.id, id)).get();
}

/**
 * Vorschläge für das Feld „Fach“: Fächer aus allen Plänen des Kindes und schon benutzte
 * Fächer seiner Noten, ohne Dopplungen (ohne Groß-/Kleinschreibung), alphabetisch.
 */
export function gradeSubjects(db: Db, personId: string): string[] {
	const names = [
		...db
			.select({ name: schoolSubject.name })
			.from(schoolSubject)
			.innerJoin(schoolPlan, eq(schoolSubject.planId, schoolPlan.id))
			.where(eq(schoolPlan.personId, personId))
			.orderBy(asc(schoolPlan.validFrom))
			.all()
			.map((r) => r.name),
		...db
			.select({ name: schoolGrade.subject })
			.from(schoolGrade)
			.where(eq(schoolGrade.personId, personId))
			.all()
			.map((r) => r.name)
	];
	const byKey = new Map<string, string>();
	for (const n of names)
		if (!byKey.has(n.toLocaleLowerCase('de'))) byKey.set(n.toLocaleLowerCase('de'), n);
	return [...byKey.values()].sort(collator.compare);
}

/**
 * Trägt eine Note ein (`id` = null) oder ändert sie. Das Fach wird an die Schreibweise eines
 * schon bekannten Fachs angeglichen („mathe“ → „Mathe“), damit die Liste einheitlich bleibt.
 */
export function saveGrade(
	db: Db,
	id: string | null,
	data: GradeData,
	actorId: string | null
): Result {
	return db.transaction((tx) => {
		if (!isChild(tx, data.personId)) return { ok: false, error: 'Noten gibt es nur für Kinder.' };
		const known = gradeSubjects(tx, data.personId).find(
			(s) => s.toLocaleLowerCase('de') === data.subject.toLocaleLowerCase('de')
		);
		const row = { ...data, subject: known ?? data.subject };
		if (id) {
			const existing = getGrade(tx, id);
			if (!existing) return { ok: false, error: 'Die Note fehlt.' };
			tx.update(schoolGrade).set(row).where(eq(schoolGrade.id, id)).run();
			return { ok: true, id };
		}
		const n = tx
			.select({ n: count() })
			.from(schoolGrade)
			.where(eq(schoolGrade.personId, data.personId))
			.get()!.n;
		if (n >= LIMITS.gradesPerPerson)
			return { ok: false, error: `Höchstens ${LIMITS.gradesPerPerson} Noten je Kind.` };
		const newId = tx
			.insert(schoolGrade)
			.values({ ...row, createdBy: actorId })
			.returning({ id: schoolGrade.id })
			.get().id;
		return { ok: true, id: newId };
	});
}

/** Was „Rückgängig“ zum Wiederherstellen braucht. */
export interface DeletedGrade {
	personId: string;
	date: string;
	subject: string;
	grade: string;
	note: string;
	createdBy: string | null;
	createdAt: number;
}

export function deleteGrade(db: Db, id: string): DeletedGrade | undefined {
	const row = getGrade(db, id);
	if (!row) return undefined;
	db.delete(schoolGrade).where(eq(schoolGrade.id, id)).run();
	return {
		personId: row.personId,
		date: row.date,
		subject: row.subject,
		grade: row.grade,
		note: row.note ?? '',
		createdBy: row.createdBy,
		createdAt: row.createdAt.getTime()
	};
}

/** „Rückgängig“: legt eine gelöschte Note wieder an (Werte erneut geprüft, siehe Änderungen). */
export function restoreGrade(db: Db, deleted: DeletedGrade): Result {
	const { data, errors } = checkGrade(deleted);
	if (!data) return { ok: false, error: Object.values(errors)[0] ?? 'Ungültige Note.' };
	return db.transaction((tx) => {
		if (!isChild(tx, data.personId)) return { ok: false, error: 'Noten gibt es nur für Kinder.' };
		const createdBy =
			deleted.createdBy &&
			tx.select({ id: person.id }).from(person).where(eq(person.id, deleted.createdBy)).get()
				? deleted.createdBy
				: null;
		const createdAt = Number.isFinite(deleted.createdAt) ? new Date(deleted.createdAt) : new Date();
		const id = tx
			.insert(schoolGrade)
			.values({ ...data, createdBy, createdAt })
			.returning({ id: schoolGrade.id })
			.get().id;
		return { ok: true, id };
	});
}
