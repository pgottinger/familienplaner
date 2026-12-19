/**
 * Hauptkonten (Issue #114, E-21, mehrere Gehaltskonten): am Konto das Kennzeichen
 * `is_main`, je Version die Menge `fin_plan_main_account`, über die ihre Kaskade rechnet.
 * Gemeinsame Bausteine für Konten (`accounts.ts`) und Versionen (`plans.ts`).
 */
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { finAccount, finPlan, finPlanMainAccount } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';

/** Aktuelle Hauptkonten (nicht archiviert) in Spaltenreihenfolge. */
export function currentMainIds(db: Db): string[] {
	return db
		.select({ id: finAccount.id })
		.from(finAccount)
		.where(and(eq(finAccount.isMain, true), isNull(finAccount.archivedAt)))
		.orderBy(asc(finAccount.position), asc(finAccount.createdAt))
		.all()
		.map((r) => r.id);
}

/** Hauptkonten je Version (Plan-ID → Konto-IDs in Spaltenreihenfolge). */
export function versionMainIds(db: Db): Map<string, string[]> {
	const rows = db
		.select({ planId: finPlanMainAccount.planId, accountId: finPlanMainAccount.accountId })
		.from(finPlanMainAccount)
		.innerJoin(finAccount, eq(finAccount.id, finPlanMainAccount.accountId))
		.orderBy(asc(finAccount.position), asc(finAccount.createdAt))
		.all();
	const map = new Map<string, string[]>();
	for (const r of rows) map.set(r.planId, [...(map.get(r.planId) ?? []), r.accountId]);
	return map;
}

/**
 * Setzt die Hauptkonten einer Version. Schreibt die veraltete Spalte
 * `fin_plan.main_account_id` (erstes Hauptkonto) mit, damit ein Zurückrollen auf den Stand
 * vor Migration 0020 weiter rechnet. Prüfungen (Sperre, archivierte Konten) macht der Aufrufer.
 */
export function setVersionMains(db: Db, planId: string, accountIds: string[]): void {
	db.delete(finPlanMainAccount).where(eq(finPlanMainAccount.planId, planId)).run();
	for (const accountId of new Set(accountIds)) {
		db.insert(finPlanMainAccount).values({ planId, accountId }).run();
	}
	const first = versionMainIds(db).get(planId)?.[0] ?? null;
	db.update(finPlan).set({ mainAccountId: first }).where(eq(finPlan.id, planId)).run();
}

/** Ist das Konto Hauptkonto irgendeiner Version (gesperrt oder nicht)? */
export function isMainOfAnyVersion(db: Db, accountId: string): boolean {
	return !!db
		.select({ planId: finPlanMainAccount.planId })
		.from(finPlanMainAccount)
		.where(eq(finPlanMainAccount.accountId, accountId))
		.get();
}

/** Kontonamen für Protokolltexte („A“, „B“), in der übergebenen Reihenfolge. */
export function accountNames(db: Db, ids: string[]): string {
	const names = new Map(
		db
			.select({ id: finAccount.id, name: finAccount.name })
			.from(finAccount)
			.all()
			.map((r) => [r.id, r.name])
	);
	return ids.map((id) => `„${names.get(id) ?? ''}“`).join(', ');
}

/**
 * Reparatur nach Zurückrollen und erneutem Update (Review Sicherheit): Der Code vor
 * Migration 0020 kennt nur `fin_plan.main_account_id`. Legt er in dieser Zeit eine Version
 * an, fehlt sie in `fin_plan_main_account`. Beim Start bekommt jede Version **ohne**
 * Eintrag das Konto aus `main_account_id` (falls es das noch gibt). Idempotent; Versionen,
 * deren Hauptkonten bewusst leer sind, haben `main_account_id` null und bleiben leer.
 * Gibt die Zahl der ergänzten Versionen zurück.
 */
export function repairVersionMains(db: Db): number {
	return db.run(sql`
		INSERT INTO fin_plan_main_account (plan_id, account_id)
		SELECT p.id, p.main_account_id FROM fin_plan p
		WHERE p.main_account_id IS NOT NULL
			AND NOT EXISTS (SELECT 1 FROM fin_plan_main_account m WHERE m.plan_id = p.id)
			AND EXISTS (SELECT 1 FROM fin_account a WHERE a.id = p.main_account_id)
	`).changes;
}
