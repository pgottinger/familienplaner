/**
 * Löschfristen der Anhänge (Issue #67). Das Löschdatum wird bei jedem Lesen berechnet,
 * nicht gespeichert – so wirkt eine geänderte Frist oder ein verschobener Termin sofort.
 *
 * | Situation                         | Löschtag                                   |
 * | --------------------------------- | ------------------------------------------ |
 * | „Behalten“                        | nie                                        |
 * | Todo offen                        | nie                                        |
 * | Todo erledigt                     | Erledigt-Tag + Frist                       |
 * | Termin                            | letzter Tag des Termins + Frist            |
 * | Termin fehlt im Kalender          | erster Tag ohne Termin + 7 Tage (früher, falls die Frist eher endet) |
 *
 * Alle Tage sind Kalendertage in Europe/Berlin; gelöscht wird, sobald `today >= Löschtag`.
 */
import { addDays } from '../calendar/time.ts';
import { todayInBerlin } from '../todos/dates.ts';

/** Standardfrist in Tagen nach Erledigen bzw. Terminende. */
export const DEFAULT_RETENTION_DAYS = 30;
export const MIN_RETENTION_DAYS = 1;
export const MAX_RETENTION_DAYS = 365;
/**
 * Fehlt ein Termin im Kalender (gelöscht oder abgesagt), bleibt das Foto noch so viele
 * Tage – das fängt einen Neuabgleich oder einen kurzzeitig fehlenden Termin ab.
 */
export const MISSING_GRACE_DAYS = 7;

export interface RetentionInput {
	keep: boolean;
	/** Todo: Zeitpunkt des Erledigens (null = offen). */
	todoDoneAt?: Date | null;
	/** Termin: letzter Tag ("YYYY-MM-DD"). */
	eventEndDate?: string | null;
	/** Termin: seit wann er im Kalender fehlt. */
	missingSince?: Date | null;
}

/** Löschtag ("YYYY-MM-DD") oder null (wird nicht automatisch gelöscht). */
export function deletionDate(input: RetentionInput, retentionDays: number): string | null {
	if (input.keep) return null;
	if (input.todoDoneAt !== undefined) {
		return input.todoDoneAt ? addDays(todayInBerlin(input.todoDoneAt), retentionDays) : null;
	}
	const candidates: string[] = [];
	if (input.eventEndDate) candidates.push(addDays(input.eventEndDate, retentionDays));
	if (input.missingSince) {
		candidates.push(addDays(todayInBerlin(input.missingSince), MISSING_GRACE_DAYS));
	}
	if (candidates.length === 0) return null;
	return candidates.sort()[0];
}

/** Ist der Löschtag erreicht? */
export function isExpired(deleteOn: string | null, today: string): boolean {
	return deleteOn !== null && today >= deleteOn;
}

/** Liest die Frist aus einem Formularwert; null bei ungültiger Eingabe. */
export function parseRetentionDays(value: unknown): number | null {
	if (typeof value !== 'string' || !/^\d{1,3}$/.test(value.trim())) return null;
	const days = Number(value.trim());
	return days >= MIN_RETENTION_DAYS && days <= MAX_RETENTION_DAYS ? days : null;
}
