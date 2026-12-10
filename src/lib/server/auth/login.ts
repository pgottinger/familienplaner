import { eq } from 'drizzle-orm';
import { person } from '../db/schema';
import type { Db } from './db-type';
import { verifyPin } from './pin';

export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_DURATION_MS = 15 * 60 * 1000;

/** Verbleibende Sperrzeit in ms (0 = nicht gesperrt). */
export function remainingLockMs(lockedUntil: Date | null, now: Date): number {
	if (!lockedUntil) return 0;
	return Math.max(0, lockedUntil.getTime() - now.getTime());
}

/** Deutsche Meldung mit Restzeit, auf volle Minuten aufgerundet. */
export function lockMessage(remainingMs: number): string {
	const minutes = Math.max(1, Math.ceil(remainingMs / 60000));
	return `Zu viele Fehlversuche. Bitte in ${minutes} ${minutes === 1 ? 'Minute' : 'Minuten'} erneut versuchen.`;
}

/** Neuer Zustand nach einem Fehlversuch. */
export function nextFailureState(
	failedAttempts: number,
	now: Date
): { failedAttempts: number; lockedUntil: Date | null } {
	const attempts = failedAttempts + 1;
	if (attempts >= MAX_FAILED_ATTEMPTS) {
		return { failedAttempts: 0, lockedUntil: new Date(now.getTime() + LOCK_DURATION_MS) };
	}
	return { failedAttempts: attempts, lockedUntil: null };
}

export type PinCheckResult =
	| { ok: true; person: typeof person.$inferSelect }
	| { ok: false; reason: 'unknown' | 'wrong' | 'locked'; message: string };

/**
 * Prüft die PIN einer Person inkl. Sperre (5 Fehlversuche → 15 Minuten gesperrt).
 * Wird für die Anmeldung und für „PIN ändern“ (alte PIN) verwendet.
 */
export async function checkPersonPin(
	db: Db,
	personId: string,
	pin: string,
	now = new Date()
): Promise<PinCheckResult> {
	const p = db.select().from(person).where(eq(person.id, personId)).get();
	if (!p) return { ok: false, reason: 'unknown', message: 'Person nicht gefunden.' };

	const remaining = remainingLockMs(p.lockedUntil, now);
	if (remaining > 0) return { ok: false, reason: 'locked', message: lockMessage(remaining) };

	if (await verifyPin(pin, p.pinHash)) {
		if (p.failedAttempts !== 0 || p.lockedUntil !== null) {
			db.update(person)
				.set({ failedAttempts: 0, lockedUntil: null })
				.where(eq(person.id, p.id))
				.run();
		}
		return { ok: true, person: p };
	}

	// Zähler frisch lesen, falls parallel ein anderer Versuch lief (scrypt ist asynchron).
	const current = db
		.select({ failedAttempts: person.failedAttempts })
		.from(person)
		.where(eq(person.id, p.id))
		.get();
	const state = nextFailureState(current?.failedAttempts ?? p.failedAttempts, now);
	db.update(person).set(state).where(eq(person.id, p.id)).run();
	if (state.lockedUntil) {
		return {
			ok: false,
			reason: 'locked',
			message: lockMessage(remainingLockMs(state.lockedUntil, now))
		};
	}
	const left = MAX_FAILED_ATTEMPTS - state.failedAttempts;
	return {
		ok: false,
		reason: 'wrong',
		message: `Falsche PIN. Noch ${left} ${left === 1 ? 'Versuch' : 'Versuche'} bis zur Sperre.`
	};
}

/** Nur relative Pfade innerhalb der App erlauben (kein Open Redirect). */
export function safeRedirectTarget(value: string | null | undefined): string {
	if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
		return '/';
	}
	if (/[\r\n]/.test(value)) return '/';
	return value;
}
