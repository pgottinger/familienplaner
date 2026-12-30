import { eq } from 'drizzle-orm';
import { person } from '../db/schema.ts';
import type { Db } from './db-type.ts';
import { verifyPin } from './pin.ts';
import { actualDb } from '../db/context.ts';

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

/** Globales Limit für PIN-Prüfungen über alle Personen zusammen (TM-01, #93). */
export const GLOBAL_PIN_CHECK_LIMIT = 20;
export const GLOBAL_PIN_CHECK_WINDOW_MS = 60 * 1000;
export const GLOBAL_LIMIT_MESSAGE =
	'Zu viele Anmeldeversuche. Bitte in einer Minute erneut versuchen.';

/**
 * Zeitpunkte der letzten PIN-Prüfungen, je Datenbank (echte Daten und Demo getrennt; in
 * Tests bekommt jede Test-DB ihr eigenes Fenster). Liegt nur im Speicher: Nach
 * einem Neustart beginnt das Fenster leer, die Sperre je Person steht in der DB.
 */
const recentChecks = new WeakMap<Db, number[]>();

/** Reserviert synchron einen Platz im globalen Fenster; false = Limit erreicht. */
function reserveGlobalSlot(db: Db, now: Date): boolean {
	const key = actualDb(db);
	const since = now.getTime() - GLOBAL_PIN_CHECK_WINDOW_MS;
	const times = (recentChecks.get(key) ?? []).filter((t) => t > since);
	recentChecks.set(key, times);
	if (times.length >= GLOBAL_PIN_CHECK_LIMIT) return false;
	times.push(now.getTime());
	return true;
}

export type PinCheckResult =
	| { ok: true; person: typeof person.$inferSelect }
	| { ok: false; reason: 'unknown' | 'wrong' | 'locked'; message: string };

type Reservation =
	| { ok: true; person: typeof person.$inferSelect; state: ReturnType<typeof nextFailureState> }
	| { ok: false; result: PinCheckResult & { ok: false } };

/**
 * Sperre prüfen und den Versuch **vor** dem scrypt-Vergleich als Fehlversuch verbuchen
 * (TM-01, #93). Läuft synchron in einer Transaktion; da `better-sqlite3` synchron ist,
 * kann keine parallele Anfrage dazwischenkommen. So werden je Sperrfenster höchstens
 * `MAX_FAILED_ATTEMPTS` PINs geprüft, egal wie viele Anfragen gleichzeitig eintreffen.
 */
function reserveAttempt(db: Db, personId: string, now: Date): Reservation {
	return db.transaction((tx) => {
		const p = tx.select().from(person).where(eq(person.id, personId)).get();
		if (!p) {
			return {
				ok: false,
				result: { ok: false, reason: 'unknown', message: 'Person nicht gefunden.' }
			} as const;
		}
		const remaining = remainingLockMs(p.lockedUntil, now);
		if (remaining > 0) {
			return {
				ok: false,
				result: { ok: false, reason: 'locked', message: lockMessage(remaining) }
			} as const;
		}
		if (!reserveGlobalSlot(db, now)) {
			return {
				ok: false,
				result: { ok: false, reason: 'locked', message: GLOBAL_LIMIT_MESSAGE }
			} as const;
		}
		const state = nextFailureState(p.failedAttempts, now);
		tx.update(person).set(state).where(eq(person.id, p.id)).run();
		return { ok: true, person: p, state } as const;
	});
}

/**
 * Prüft die PIN einer Person inkl. Sperre (5 Fehlversuche → 15 Minuten gesperrt) und
 * globalem Limit (20 Prüfungen je Minute für alle Personen zusammen).
 * Wird für die Anmeldung und für „PIN ändern“ (alte PIN) verwendet.
 */
export async function checkPersonPin(
	db: Db,
	personId: string,
	pin: string,
	now = new Date()
): Promise<PinCheckResult> {
	const reservation = reserveAttempt(db, personId, now);
	if (!reservation.ok) return reservation.result;
	const { person: p, state } = reservation;

	if (await verifyPin(pin, p.pinHash)) {
		// Richtige PIN: reservierten Fehlversuch (und ggf. die dadurch gesetzte Sperre) zurücknehmen.
		// Das Zurücksetzen ist absolut, wie bisher: Ein Angreifer bekommt höchstens so viele
		// neue Runden, wie es echte Anmeldungen gibt.
		db.update(person)
			.set({ failedAttempts: 0, lockedUntil: null })
			.where(eq(person.id, p.id))
			.run();
		return { ok: true, person: { ...p, failedAttempts: 0, lockedUntil: null } };
	}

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
	// Nur sichtbare ASCII-Zeichen (0x21–0x7E): Browser entfernen Steuerzeichen wie Tab aus
	// URLs (aus `/\t/evil` würde `//evil`, eine fremde Seite), und Zeichen wie ein
	// Zero-Width-Space im Location-Header führten zu einem Serverfehler (Review K-d).
	if (/[^\x21-\x7e]/.test(value)) return '/';
	return value;
}
