/**
 * Folgen für die Wochenaufgaben, wenn eine Person gelöscht wird (#107): „Einteilung
 * beibehalten“. Läuft in der Transaktion von `deletePerson`, **bevor** die Person gelöscht
 * wird (danach fehlt sie per Kaskade in `chore_person`).
 */
import { asc, eq } from 'drizzle-orm';
import { chore, chorePerson, type Chore } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { periodStart, rotationIndex, type Period } from '../../chores/periods.ts';

function rotationOf(c: Chore): Period | null {
	return c.rotationUnit && c.rotationCount
		? { unit: c.rotationUnit as Period['unit'], count: c.rotationCount }
		: null;
}

const NO_ROTATION = {
	rotationUnit: null,
	rotationCount: null,
	rotationAnchor: null,
	rotationAnchorIndex: null
} as const;

/**
 * Nimmt eine Person aus allen Aufgaben heraus, ohne die Einteilung der anderen zu verschieben:
 *
 * - **Reihum:** Wer am `today` dran ist, bleibt dran (der Anker rückt auf den Beginn des
 *   laufenden Wechsel-Zeitraums, die Stelle auf diese Person). Ist die gelöschte Person
 *   gerade dran, übernimmt die nächste in der Reihenfolge (nach der letzten: die erste).
 *   Bleibt nur eine Person, wird die Aufgabe „fest“ für sie, bleibt keine, „offen“.
 * - **Fest:** Bleibt niemand übrig, wird die Aufgabe „offen“.
 */
export function removePersonFromChores(db: Db, personId: string, today: string): void {
	const affected = db
		.select({ choreId: chorePerson.choreId })
		.from(chorePerson)
		.where(eq(chorePerson.personId, personId))
		.all();
	for (const { choreId } of affected) {
		const c = db.select().from(chore).where(eq(chore.id, choreId)).get();
		if (!c) continue;
		const ids = db
			.select({ id: chorePerson.personId })
			.from(chorePerson)
			.where(eq(chorePerson.choreId, choreId))
			.orderBy(asc(chorePerson.position))
			.all()
			.map((r) => r.id);
		const removedAt = ids.indexOf(personId);
		const remaining = ids.filter((id) => id !== personId);

		db.delete(chorePerson).where(eq(chorePerson.choreId, choreId)).run();
		remaining.forEach((id, position) =>
			db.insert(chorePerson).values({ choreId, personId: id, position }).run()
		);

		if (remaining.length === 0) {
			db.update(chore)
				.set({ assignMode: 'open', ...NO_ROTATION })
				.where(eq(chore.id, choreId))
				.run();
			continue;
		}
		if (c.assignMode !== 'rotation') continue;
		if (remaining.length === 1) {
			db.update(chore)
				.set({ assignMode: 'fixed', ...NO_ROTATION })
				.where(eq(chore.id, choreId))
				.run();
			continue;
		}

		const rotation = rotationOf(c);
		if (!rotation || !c.rotationAnchor) continue;
		const current = rotationIndex(
			rotation,
			c.rotationAnchor,
			c.rotationAnchorIndex ?? 0,
			ids.length,
			today
		);
		// Die gelöschte Person ist dran → die nächste in der Reihenfolge rückt an ihre Stelle.
		const nextId =
			current === removedAt ? ids[(removedAt + 1) % ids.length] : (ids[current] ?? remaining[0]);
		db.update(chore)
			.set({
				rotationAnchor: periodStart(rotation, c.rotationAnchor, today),
				rotationAnchorIndex: remaining.indexOf(nextId)
			})
			.where(eq(chore.id, choreId))
			.run();
	}
}
