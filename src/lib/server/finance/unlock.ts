/**
 * Freigabe der Finanzen mit der eigenen PIN (Issue #114, E-3, T-3): Zeitstempel an der
 * Sitzung (`session.finance_unlocked_at`), nicht an der Person und nicht im Cookie. Die
 * Freigabe gilt 30 Minuten ohne Nutzung des Bereichs; jede Nutzung verlängert sie
 * (höchstens einmal pro Minute geschrieben). Abmelden und PIN ändern beenden sie mit der
 * Sitzung. Die PIN prüft `checkPersonPin` mit derselben Sperre wie die Anmeldung.
 */
import { eq } from 'drizzle-orm';
import { session } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { checkPersonPin } from '../auth/login.ts';
import { writeAudit, type Actor } from './audit.ts';

import { FINANCE_TOUCH_MS as TOUCH_MS, FINANCE_UNLOCK_MS } from '../../finance/unlock.ts';

export { FINANCE_UNLOCK_MS };

/**
 * Ist die Sitzung freigegeben? Verlängert die Freigabe bei Nutzung (`touch`). Abgelaufene
 * oder fehlende Freigabe: false.
 */
export function checkFinanceUnlock(
	db: Db,
	sessionId: string,
	now = new Date(),
	touch = true
): boolean {
	const row = db
		.select({ at: session.financeUnlockedAt })
		.from(session)
		.where(eq(session.id, sessionId))
		.get();
	const at = row?.at?.getTime();
	if (
		at === undefined ||
		now.getTime() - at >= FINANCE_UNLOCK_MS ||
		at > now.getTime() + TOUCH_MS
	) {
		return false;
	}
	if (touch && now.getTime() - at >= TOUCH_MS) {
		db.update(session).set({ financeUnlockedAt: now }).where(eq(session.id, sessionId)).run();
	}
	return true;
}

export type UnlockResult = { ok: true } | { ok: false; locked: boolean; message: string };

/** PIN prüfen und die Sitzung freigeben (zählt zur normalen Sperre). */
export async function unlockFinance(
	db: Db,
	actor: Actor,
	sessionId: string,
	pin: string,
	now = new Date()
): Promise<UnlockResult> {
	if (!pin) return { ok: false, locked: false, message: 'Bitte die PIN eingeben.' };
	const result = await checkPersonPin(db, actor.id, pin, now);
	if (!result.ok) {
		// Fehlversuch protokollieren (Review S-K8) – natürlich ohne die eingegebene PIN.
		writeAudit(db, {
			actor,
			action: 'finance_unlock_failed',
			entity: 'session',
			entityId: null,
			label:
				result.reason === 'locked'
					? 'Freigabe der Finanzen abgelehnt (PIN gesperrt)'
					: 'Freigabe der Finanzen mit falscher PIN',
			at: now
		});
		return { ok: false, locked: result.reason === 'locked', message: result.message };
	}
	db.transaction((tx) => {
		tx.update(session).set({ financeUnlockedAt: now }).where(eq(session.id, sessionId)).run();
		writeAudit(tx, {
			actor,
			action: 'finance_unlock',
			entity: 'session',
			entityId: null,
			label: 'Finanzen mit PIN entsperrt',
			at: now
		});
	});
	return { ok: true };
}

/** Freigabe sofort beenden („Sperren“). */
export function lockFinance(db: Db, sessionId: string): void {
	db.update(session).set({ financeUnlockedAt: null }).where(eq(session.id, sessionId)).run();
}
