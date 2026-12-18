/**
 * Kategorien = Blöcke des Plans mit Kaskadenstufe (Issue #114, E-9, AN-4). Startliste aus
 * Migration 0018; Eltern benennen um, ergänzen, sortieren und löschen unbenutzte.
 */
import { asc, count, eq, max } from 'drizzle-orm';
import { finCategory, finPlanItem } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { STAGES, type Category, type Stage } from '../../finance/plan.ts';
import { writeAudit, type Actor } from './audit.ts';
import { reorderPositions } from './order.ts';
import { LIMITS } from './parse.ts';

function toStage(value: string): Stage {
	return (STAGES as readonly string[]).includes(value) ? (value as Stage) : 'other';
}

export function listCategories(db: Db): Category[] {
	return db
		.select()
		.from(finCategory)
		.orderBy(asc(finCategory.position))
		.all()
		.map((c) => ({ id: c.id, name: c.name, stage: toStage(c.stage), position: c.position }));
}

/** Zahl der Posten je Kategorie (über alle Versionen). */
export function categoryUsage(db: Db): Map<string, number> {
	return new Map(
		db
			.select({ id: finPlanItem.categoryId, n: count() })
			.from(finPlanItem)
			.groupBy(finPlanItem.categoryId)
			.all()
			.map((r) => [r.id, r.n])
	);
}

export type CategoryResult = { ok: true; id: string } | { ok: false; error: string };

export function createCategory(
	db: Db,
	fields: { name: string; stage: Stage },
	actor: Actor,
	now = new Date()
): CategoryResult {
	return db.transaction((tx) => {
		const n = tx.select({ n: count() }).from(finCategory).get()?.n ?? 0;
		if (n >= LIMITS.categories)
			return { ok: false, error: `Höchstens ${LIMITS.categories} Kategorien.` };
		const last =
			tx
				.select({ p: max(finCategory.position) })
				.from(finCategory)
				.get()?.p ?? 0;
		const id = crypto.randomUUID();
		tx.insert(finCategory)
			.values({ id, ...fields, position: last + 1 })
			.run();
		writeAudit(tx, {
			actor,
			action: 'create',
			entity: 'category',
			entityId: id,
			label: `Kategorie „${fields.name}“ angelegt`,
			at: now
		});
		return { ok: true, id };
	});
}

export function updateCategory(
	db: Db,
	id: string,
	fields: { name: string; stage: Stage },
	actor: Actor,
	now = new Date()
): CategoryResult {
	return db.transaction((tx) => {
		const old = tx.select().from(finCategory).where(eq(finCategory.id, id)).get();
		if (!old) return { ok: false, error: 'Kategorie nicht gefunden.' };
		tx.update(finCategory).set(fields).where(eq(finCategory.id, id)).run();
		writeAudit(tx, {
			actor,
			action: 'update',
			entity: 'category',
			entityId: id,
			label: `Kategorie „${fields.name}“ geändert`,
			at: now
		});
		return { ok: true, id };
	});
}

/** Löschen nur ohne Posten (Fremdschlüssel `restrict`). */
export function deleteCategory(db: Db, id: string, actor: Actor, now = new Date()): CategoryResult {
	return db.transaction((tx) => {
		const old = tx.select().from(finCategory).where(eq(finCategory.id, id)).get();
		if (!old) return { ok: false, error: 'Kategorie nicht gefunden.' };
		const used =
			tx.select({ n: count() }).from(finPlanItem).where(eq(finPlanItem.categoryId, id)).get()?.n ??
			0;
		if (used > 0) return { ok: false, error: 'Die Kategorie hat noch Posten.' };
		tx.delete(finCategory).where(eq(finCategory.id, id)).run();
		writeAudit(tx, {
			actor,
			action: 'delete',
			entity: 'category',
			entityId: id,
			label: `Kategorie „${old.name}“ gelöscht`,
			at: now
		});
		return { ok: true, id };
	});
}

export function reorderCategory(
	db: Db,
	id: string,
	beforeId: string | null,
	afterId: string | null,
	actor: Actor,
	now = new Date()
): boolean {
	return db.transaction((tx) => {
		const rows = tx
			.select({ id: finCategory.id, position: finCategory.position, name: finCategory.name })
			.from(finCategory)
			.all();
		const updates = reorderPositions(rows, id, beforeId, afterId);
		if (!updates) return false;
		for (const u of updates) {
			tx.update(finCategory).set({ position: u.position }).where(eq(finCategory.id, u.id)).run();
		}
		if (updates.length) {
			const name = rows.find((r) => r.id === id)?.name ?? '';
			writeAudit(tx, {
				actor,
				action: 'reorder',
				entity: 'category',
				entityId: id,
				label: `Kategorie „${name}“ verschoben`,
				at: now
			});
		}
		return true;
	});
}
