/**
 * Änderungen für einen Tag (Issue #66, US-7): Ausfall, früher Schluss, schulfrei oder nur
 * ein Hinweis. Höchstens eine je Kind und Tag; eine neue für denselben Tag ersetzt die alte.
 * Löschen gibt zurück, was „Rückgängig“ braucht.
 */
import { and, count, eq, gte, inArray, lte } from 'drizzle-orm';
import { person, schoolDayChange, type SchoolDayChange } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import type { DayChange } from '../../school/day.ts';
import { isChild, type Result } from './plans.ts';
import { checkChange, LIMITS, type ChangeData } from './parse.ts';

/** Zeile → Änderung für die Tagesberechnung. */
export function toDayChange(row: SchoolDayChange): DayChange {
	return {
		id: row.id,
		date: row.date,
		kind: row.kind as DayChange['kind'],
		periods: row.periods ? row.periods.split(',').map(Number).filter(Number.isInteger) : [],
		endTime: row.endTime,
		reason: row.reason,
		bring: row.bring,
		note: row.note
	};
}

function columns(data: ChangeData) {
	return {
		personId: data.personId,
		date: data.date,
		kind: data.kind,
		periods: data.periods.length > 0 ? data.periods.join(',') : null,
		endTime: data.endTime,
		reason: data.reason,
		bring: data.bring,
		note: data.note
	};
}

export function getChange(db: Db, id: string): SchoolDayChange | undefined {
	return db.select().from(schoolDayChange).where(eq(schoolDayChange.id, id)).get();
}

/** Änderungen der Personen von `from` bis `to` (einschließlich). */
export function changesBetween(
	db: Db,
	personIds: readonly string[],
	from: string,
	to: string
): SchoolDayChange[] {
	if (personIds.length === 0) return [];
	return db
		.select()
		.from(schoolDayChange)
		.where(
			and(
				inArray(schoolDayChange.personId, [...personIds]),
				gte(schoolDayChange.date, from),
				lte(schoolDayChange.date, to)
			)
		)
		.all();
}

/**
 * Speichert eine Änderung. Ohne `id` neu – gibt es für Kind und Tag schon eine, wird sie
 * ersetzt (nie zwei Zeilen). Mit `id` wird diese geändert; liegt am neuen Tag schon eine
 * andere, gibt es einen Fehler. `actorId` = wer eingetragen hat (am Familiengerät null).
 */
export function saveChange(
	db: Db,
	id: string | null,
	data: ChangeData,
	actorId: string | null
): Result {
	return db.transaction((tx) => {
		if (!isChild(tx, data.personId))
			return { ok: false, error: 'Änderungen gibt es nur für Kinder.' };
		const sameDay = tx
			.select({ id: schoolDayChange.id })
			.from(schoolDayChange)
			.where(and(eq(schoolDayChange.personId, data.personId), eq(schoolDayChange.date, data.date)))
			.get();
		if (id) {
			if (!getChange(tx, id)) return { ok: false, error: 'Die Änderung fehlt.' };
			if (sameDay && sameDay.id !== id)
				return { ok: false, error: 'Für diesen Tag gibt es schon eine Änderung.' };
			tx.update(schoolDayChange).set(columns(data)).where(eq(schoolDayChange.id, id)).run();
			return { ok: true, id };
		}
		if (sameDay) {
			tx.update(schoolDayChange)
				.set({ ...columns(data), createdBy: actorId, createdAt: new Date() })
				.where(eq(schoolDayChange.id, sameDay.id))
				.run();
			return { ok: true, id: sameDay.id };
		}
		const n = tx
			.select({ n: count() })
			.from(schoolDayChange)
			.where(eq(schoolDayChange.personId, data.personId))
			.get()!.n;
		if (n >= LIMITS.changesPerPerson)
			return { ok: false, error: `Höchstens ${LIMITS.changesPerPerson} Änderungen je Kind.` };
		const newId = tx
			.insert(schoolDayChange)
			.values({ ...columns(data), createdBy: actorId })
			.returning({ id: schoolDayChange.id })
			.get().id;
		return { ok: true, id: newId };
	});
}

/** Was „Rückgängig“ zum Wiederherstellen braucht (wird an die Seite gegeben). */
export interface DeletedChange {
	personId: string;
	date: string;
	kind: string;
	periods: string[];
	endTime: string;
	reason: string;
	bring: string;
	note: string;
	createdBy: string | null;
	createdAt: number;
}

/** Löscht eine Änderung; gibt zurück, was „Rückgängig“ braucht (oder undefined). */
export function deleteChange(db: Db, id: string): DeletedChange | undefined {
	const row = getChange(db, id);
	if (!row) return undefined;
	db.delete(schoolDayChange).where(eq(schoolDayChange.id, id)).run();
	return {
		personId: row.personId,
		date: row.date,
		kind: row.kind,
		periods: row.periods ? row.periods.split(',') : [],
		endTime: row.endTime ?? '',
		reason: row.reason ?? '',
		bring: row.bring ?? '',
		note: row.note ?? '',
		createdBy: row.createdBy,
		createdAt: row.createdAt.getTime()
	};
}

/**
 * „Rückgängig“: legt eine gelöschte Änderung wieder an, mit Urheber und Zeitpunkt. Die Werte
 * kommen vom Browser zurück und werden deshalb erneut geprüft; ein unbekannter Urheber wird
 * null. Gibt es inzwischen eine andere Änderung für den Tag, bleibt diese.
 */
export function restoreChange(db: Db, deleted: DeletedChange): Result {
	const { data, errors } = checkChange(deleted);
	if (!data) return { ok: false, error: Object.values(errors)[0] ?? 'Ungültige Änderung.' };
	return db.transaction((tx) => {
		if (!isChild(tx, data.personId))
			return { ok: false, error: 'Änderungen gibt es nur für Kinder.' };
		const sameDay = tx
			.select({ id: schoolDayChange.id })
			.from(schoolDayChange)
			.where(and(eq(schoolDayChange.personId, data.personId), eq(schoolDayChange.date, data.date)))
			.get();
		if (sameDay)
			return { ok: false, error: 'Für diesen Tag gibt es inzwischen eine andere Änderung.' };
		const createdBy =
			deleted.createdBy &&
			tx.select({ id: person.id }).from(person).where(eq(person.id, deleted.createdBy)).get()
				? deleted.createdBy
				: null;
		const createdAt = Number.isFinite(deleted.createdAt) ? new Date(deleted.createdAt) : new Date();
		const id = tx
			.insert(schoolDayChange)
			.values({ ...columns(data), createdBy, createdAt })
			.returning({ id: schoolDayChange.id })
			.get().id;
		return { ok: true, id };
	});
}
