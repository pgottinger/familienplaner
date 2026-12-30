/**
 * Schule (Issue #66): Stundenpläne, Änderungen für einen Tag und Noten der Kinder.
 * Gespeichert wird, was sich selten ändert; Ferien, „aus um“ und Mitnehmen rechnet
 * `#lib/school/day.ts` aus den hier geladenen Daten. Daten werden je Anfrage einmal geladen,
 * nie in Schleifen über Tage.
 */
import { asc, eq, inArray } from 'drizzle-orm';
import {
	person,
	schoolBlock,
	schoolLesson,
	schoolPeriod,
	schoolPlan,
	schoolSubject
} from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import type { PersonRef } from '../auth/persons.ts';
import { addDays } from '../../dates.ts';
import { planOn, schoolDay, type PlanData, type SchoolDay } from '../../school/day.ts';
import { weekdaysFrom } from '../../school/focus.ts';
import { groupBySubject, subjectKey } from '../../school/grades.ts';
import { changesBetween, toDayChange } from './changes.ts';
import { listGrades } from './grades.ts';

export * from './parse.ts';
export * from './plans.ts';
export * from './changes.ts';
export * from './grades.ts';

export type SchoolChild = PersonRef;

/** Alle Kinder (Rolle „Kind“) in der Reihenfolge der Personenliste. */
export function listChildren(db: Db): SchoolChild[] {
	return db
		.select({ id: person.id, name: person.name, kuerzel: person.kuerzel, farbe: person.farbe })
		.from(person)
		.where(eq(person.role, 'child'))
		.orderBy(asc(person.createdAt), asc(person.name))
		.all();
}

/** Kinder, für die es mindestens einen Plan gibt (Chips auf /schule, U-3). */
export function childrenWithPlans(db: Db): SchoolChild[] {
	const ids = new Set(
		db
			.selectDistinct({ id: schoolPlan.personId })
			.from(schoolPlan)
			.all()
			.map((r) => r.id)
	);
	return listChildren(db).filter((c) => ids.has(c.id));
}

/** Alle Pläne der Personen mit Zeitraster, Fächern, Stunden und Betreuung (fünf Abfragen). */
export function loadPlans(db: Db, personIds: readonly string[]): PlanData[] {
	if (personIds.length === 0) return [];
	const plans = db
		.select()
		.from(schoolPlan)
		.where(inArray(schoolPlan.personId, [...personIds]))
		.orderBy(asc(schoolPlan.validFrom))
		.all();
	if (plans.length === 0) return [];
	const ids = plans.map((p) => p.id);
	const byPlan = <T extends { planId: string }>(rows: T[]) => {
		const map = new Map<string, T[]>();
		for (const r of rows) map.set(r.planId, [...(map.get(r.planId) ?? []), r]);
		return map;
	};
	const periods = byPlan(
		db
			.select()
			.from(schoolPeriod)
			.where(inArray(schoolPeriod.planId, ids))
			.orderBy(asc(schoolPeriod.number))
			.all()
	);
	const subjects = byPlan(
		db.select().from(schoolSubject).where(inArray(schoolSubject.planId, ids)).all()
	);
	const lessons = byPlan(
		db.select().from(schoolLesson).where(inArray(schoolLesson.planId, ids)).all()
	);
	const blocks = byPlan(
		db.select().from(schoolBlock).where(inArray(schoolBlock.planId, ids)).all()
	);
	const collator = new Intl.Collator('de');
	return plans.map((p) => ({
		id: p.id,
		personId: p.personId,
		validFrom: p.validFrom,
		periods: (periods.get(p.id) ?? []).map(({ number, start, end }) => ({ number, start, end })),
		subjects: (subjects.get(p.id) ?? [])
			.map(({ id, name, kuerzel, farbe, bring }) => ({ id, name, kuerzel, farbe, bring }))
			.sort((a, b) => collator.compare(a.name, b.name)),
		lessons: (lessons.get(p.id) ?? []).map(({ weekday, period, subjectId }) => ({
			weekday,
			period,
			subjectId
		})),
		blocks: (blocks.get(p.id) ?? []).map(({ id, weekday, start, end, title, kind }) => ({
			id,
			weekday,
			start,
			end,
			title,
			kind
		}))
	}));
}

/** Der am `date` gültige Plan der Person oder null. */
export function planFor(db: Db, personId: string, date: string): PlanData | null {
	return planOn(loadPlans(db, [personId]), date);
}

/** Ein Plan mit allem (für die Bearbeiten-Seiten) oder null. */
export function planDetail(db: Db, planId: string): PlanData | null {
	const row = db
		.select({ personId: schoolPlan.personId })
		.from(schoolPlan)
		.where(eq(schoolPlan.id, planId))
		.get();
	if (!row) return null;
	return loadPlans(db, [row.personId]).find((p) => p.id === planId) ?? null;
}

export interface PlanSummary {
	id: string;
	validFrom: string;
	/** Letzter Tag (Vortag des nächsten Plans) oder null, wenn kein späterer folgt. */
	validTo: string | null;
}

/** Pläne einer Person nach „gilt ab“, mit berechnetem Ende. */
export function listPlans(db: Db, personId: string): PlanSummary[] {
	const plans = db
		.select({ id: schoolPlan.id, validFrom: schoolPlan.validFrom })
		.from(schoolPlan)
		.where(eq(schoolPlan.personId, personId))
		.orderBy(asc(schoolPlan.validFrom))
		.all();
	return plans.map((p, i) => ({
		...p,
		validTo: plans[i + 1] ? addDays(plans[i + 1].validFrom, -1) : null
	}));
}

/** Schultage einer Person an den Tagen `dates` (aufsteigend sortiert). */
export function daysFor(db: Db, personId: string, dates: readonly string[]): SchoolDay[] {
	if (dates.length === 0) return [];
	const plans = loadPlans(db, [personId]);
	const changes = new Map(
		changesBetween(db, [personId], dates[0], dates[dates.length - 1]).map((c) => [
			c.date,
			toDayChange(c)
		])
	);
	return dates.map((d) => schoolDay(d, planOn(plans, d), changes.get(d) ?? null));
}

export interface ChildDays {
	child: SchoolChild;
	days: SchoolDay[];
}

/**
 * Übersicht für Startseite und Familiengerät: je Kind mit einem Plan, der an einem der
 * nächsten `n` Werktage gilt, diese Tage samt Datum. Der Browser wählt daraus den gemeinten
 * Tag (`focusDate`), so stimmt die Karte auch nach 15 Uhr und offline aus dem Seiten-Cache.
 */
export function overview(db: Db, today: string, n = 3): ChildDays[] {
	const children = listChildren(db);
	const dates = weekdaysFrom(today, n);
	const plans = loadPlans(
		db,
		children.map((c) => c.id)
	);
	const changes = changesBetween(
		db,
		children.map((c) => c.id),
		dates[0],
		dates[dates.length - 1]
	);
	return children.flatMap((child) => {
		const own = plans.filter((p) => p.personId === child.id);
		if (!dates.some((d) => planOn(own, d))) return [];
		const byDate = new Map(
			changes.filter((c) => c.personId === child.id).map((c) => [c.date, toDayChange(c)])
		);
		return [
			{
				child,
				days: dates.map((d) => schoolDay(d, planOn(own, d), byDate.get(d) ?? null))
			}
		];
	});
}

export interface SubjectChoice {
	name: string;
	kuerzel: string;
	/** Schlüssel der Fachfarbe; „slate“ (grau) für ein Fach, das im Plan nicht mehr steht. */
	farbe: string;
}

/** Ein Fach, das in keinem passenden Plan steht: grau, Kürzel aus dem Namen. */
const unplannedSubject = (name: string): SubjectChoice => ({
	name,
	kuerzel: name.slice(0, 2),
	farbe: 'slate'
});

/**
 * Fächer zur Auswahl beim Eintragen einer Note: die des heute gültigen Plans, sonst des
 * zuletzt angelegten (z. B. Plan ab dem nächsten Halbjahr). `keep` ist das Fach einer
 * vorhandenen Note; steht es nicht im Plan, kommt es grau dazu, damit es wählbar bleibt.
 */
export function gradeSubjectChoices(
	db: Db,
	personId: string,
	today: string,
	keep: string | null = null
): SubjectChoice[] {
	const plans = loadPlans(db, [personId]);
	const plan = planOn(plans, today) ?? plans.at(-1) ?? null;
	const choices = (plan?.subjects ?? []).map(({ name, kuerzel, farbe }) => ({
		name,
		kuerzel,
		farbe
	}));
	if (keep && !choices.some((c) => subjectKey(c.name) === subjectKey(keep))) {
		choices.push(unplannedSubject(keep));
		choices.sort((a, b) => new Intl.Collator('de').compare(a.name, b.name));
	}
	return choices;
}

export interface SubjectGrades extends SubjectChoice {
	grades: { id: string; date: string; grade: string; note: string | null }[];
}

/**
 * Übersicht der Noten je Fach (Issue #230): alle Fächer mit mindestens einer Note, die
 * neueste Note zuerst. Kürzel und Farbe kommen aus dem heute gültigen Plan, sonst aus dem
 * jüngsten Plan mit diesem Fach; steht es in keinem Plan, ist es grau.
 */
export function gradesBySubject(db: Db, personId: string, today: string): SubjectGrades[] {
	const plans = loadPlans(db, [personId]);
	const current = planOn(plans, today);
	const known = new Map<string, SubjectChoice>();
	// Spätere Einträge überschreiben frühere: der gültige Plan kommt deshalb zuletzt.
	for (const plan of current ? [...plans, current] : plans)
		for (const { name, kuerzel, farbe } of plan.subjects)
			known.set(subjectKey(name), { name, kuerzel, farbe });
	return groupBySubject(listGrades(db, personId)).map(({ name, grades }) => ({
		...(known.get(subjectKey(name)) ?? unplannedSubject(name)),
		name,
		grades: grades.map(({ id, date, grade, note }) => ({ id, date, grade, note }))
	}));
}
