/**
 * Protokoll des Finanzbereichs (Issue #114, US-20): wer wann was getan hat. Einträge
 * enthalten **nie Beträge** (E-16) – nur Person, Zeitpunkt, Aktion und Objekt.
 * Rollenwechsel (Stufe 0), Konten, Kategorien, Versionen, Posten, Export und Freigabe
 * (Stufe 1), Monatsstände und Sparpläne (Stufe 2), Kredite (Stufe 3), Fördermodelle, Verträge
 * und Beitragsjahre der Altersvorsorge (Stufe 4), Rentenrechnung (Issue #153).
 */
import { desc } from 'drizzle-orm';
import { finAudit } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { ROLE_LABELS, type Role } from '../../roles.ts';

export type AuditAction =
	| 'role_set'
	| 'role_change'
	| 'admin_grant'
	| 'admin_revoke'
	| 'person_delete'
	| 'create'
	| 'update'
	| 'delete'
	| 'restore'
	| 'archive'
	| 'unarchive'
	| 'reorder'
	| 'lock'
	| 'unlock'
	| 'export'
	| 'finance_unlock'
	| 'finance_unlock_failed';

export type AuditEntity =
	| 'person'
	| 'account'
	| 'category'
	| 'plan'
	| 'item'
	| 'balance'
	| 'savings_plan'
	| 'savings_deposit'
	| 'loan'
	| 'loan_period'
	| 'loan_special'
	| 'loan_actual'
	| 'subsidy_model'
	| 'subsidy_rule'
	| 'pension'
	| 'pension_year'
	| 'retirement'
	| 'export'
	| 'session';

/** Wer handelt: Person mit Namen (der Name wird ins Protokoll kopiert). */
export type Actor = { id: string; name: string };

export interface AuditEntry {
	/** Wer gehandelt hat; null, wenn niemand angemeldet war. */
	actor: { id: string; name: string } | null;
	action: AuditAction;
	entity: AuditEntity;
	entityId: string | null;
	/** Kurzbeschreibung für die Anzeige, ohne Beträge. */
	label: string;
	at?: Date;
}

export function writeAudit(db: Db, entry: AuditEntry): void {
	db.insert(finAudit)
		.values({
			at: entry.at ?? new Date(),
			personId: entry.actor?.id ?? null,
			personName: entry.actor?.name ?? '–',
			action: entry.action,
			entity: entry.entity,
			entityId: entry.entityId,
			label: entry.label
		})
		.run();
}

/**
 * Protokolliert Rolle und Admin-Recht einer Person: beim Anlegen (`from` = null) die Rolle
 * und ein vergebenes Admin-Recht, sonst jeden Wechsel. Gibt die Zahl der Einträge zurück.
 */
export function auditRights(
	db: Db,
	actor: AuditEntry['actor'],
	target: { id: string; name: string },
	from: { role: Role; isAdmin: boolean } | null,
	to: { role: Role; isAdmin: boolean },
	at = new Date()
): number {
	const base = { actor, entity: 'person' as const, entityId: target.id, at };
	let written = 0;
	if (from?.role !== to.role) {
		writeAudit(db, {
			...base,
			action: from ? 'role_change' : 'role_set',
			label: from
				? `${target.name}: ${ROLE_LABELS[from.role]} → ${ROLE_LABELS[to.role]}`
				: `${target.name} angelegt als ${ROLE_LABELS[to.role]}`
		});
		written++;
	}
	if ((from?.isAdmin ?? false) !== to.isAdmin) {
		writeAudit(db, {
			...base,
			action: to.isAdmin ? 'admin_grant' : 'admin_revoke',
			label: `${target.name}: Admin-Recht ${to.isAdmin ? 'vergeben' : 'entzogen'}`
		});
		written++;
	}
	return written;
}

/** Protokolliert das Löschen einer Person mit Rolle Eltern (Kinder: kein Eintrag). */
export function auditPersonDeleted(
	db: Db,
	actor: AuditEntry['actor'],
	target: { id: string; name: string; role: Role },
	at = new Date()
): boolean {
	if (target.role !== 'parent') return false;
	writeAudit(db, {
		actor,
		action: 'person_delete',
		entity: 'person',
		entityId: target.id,
		label: `${target.name} (${ROLE_LABELS.parent}) gelöscht`,
		at
	});
	return true;
}

/** Neueste Einträge zuerst. */
export function listAudit(db: Db, limit = 100) {
	return db
		.select({
			id: finAudit.id,
			at: finAudit.at,
			personId: finAudit.personId,
			personName: finAudit.personName,
			action: finAudit.action,
			entity: finAudit.entity,
			entityId: finAudit.entityId,
			label: finAudit.label
		})
		.from(finAudit)
		.orderBy(desc(finAudit.at))
		.limit(limit)
		.all();
}
