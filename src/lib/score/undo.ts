/**
 * Wer darf Erledigungen anderer zurücknehmen (TM-06, Issue #98)? Wieder öffnen löscht
 * den Eintrag in der Wertung; deshalb darf eine erledigte Wochenaufgabe bzw. ein
 * erledigtes Todo nur die Person selbst oder ein Elternteil wieder öffnen. Ebenso darf
 * eine Übernahme nur abgeben, wer übernommen hat, oder ein Elternteil. Erledigungen ohne
 * Person (z. B. die Person wurde gelöscht) darf jeder zurücknehmen.
 *
 * Gemeinsam für Server (Prüfung im Fachmodul) und Browser (Knopf sperren).
 */
import type { Role } from '../roles.ts';

/** Wer eine Änderung auslöst. Am Familiengerät liefert `actorPerson` immer die Rolle Kind. */
export interface Actor {
	id: string;
	role: Role;
	isAdmin?: boolean;
}

/** Nur eine Personen-ID: Rechte wie ein Kind (das kleinere Recht). */
export type ActorRef = Actor | string;

export function toActor(actor: ActorRef): Actor {
	return typeof actor === 'string' ? { id: actor, role: 'child' } : actor;
}

/** Ergebnis von Abhaken, Wieder-Öffnen, Übernehmen und Abgeben. */
export type ChangeResult = 'ok' | 'not-found' | 'forbidden';

/**
 * Darf `actor` etwas zurücknehmen, das `ownerId` erledigt bzw. übernommen hat?
 * Ja für die Person selbst, für Eltern (Admin setzt die Rolle Eltern voraus) und wenn
 * niemand eingetragen ist.
 */
export function mayUndoFor(ownerId: string | null, actor: ActorRef): boolean {
	const a = toActor(actor);
	return ownerId === null || ownerId === a.id || a.role === 'parent' || a.isAdmin === true;
}

/**
 * Für die Anzeige: Darf die Seite den Knopf „wieder öffnen“ anbieten? Am Familiengerät
 * steht erst nach „Wer bist du?“ fest, wer tippt – dort entscheidet der Server.
 */
export function mayUndoInPage(
	ownerId: string | null,
	viewer: { person: Actor | null; device: unknown }
): boolean {
	return viewer.device || !viewer.person ? true : mayUndoFor(ownerId, viewer.person);
}

/** Fehlermeldung, wenn jemand anderes erledigt hat. */
export const REOPEN_FORBIDDEN =
	'Das hat jemand anderes erledigt. Wieder öffnen können nur diese Person und Eltern.';

/** Fehlermeldung, wenn jemand anderes übernommen hat. */
export const RELEASE_FORBIDDEN =
	'Das hat jemand anderes übernommen. Abgeben können nur diese Person und Eltern.';

/** Hinweis am gesperrten Knopf (`title`), z. B. „Erledigt von Ben – wieder öffnen können nur Ben und Eltern“. */
export function reopenLockedHint(name: string | null | undefined): string {
	return name
		? `Erledigt von ${name} – wieder öffnen können nur ${name} und Eltern`
		: 'Wieder öffnen können nur die Person selbst und Eltern';
}

/**
 * Für erledigte Einträge auf einer Seite: Hinweis für den gesperrten Knopf „wieder
 * öffnen“ oder null, wenn die betrachtende Person ihn benutzen darf.
 */
export function reopenLock(
	doneBy: { id: string; name: string } | null,
	viewer: { person: Actor | null; device: unknown }
): string | null {
	return mayUndoInPage(doneBy?.id ?? null, viewer) ? null : reopenLockedHint(doneBy?.name);
}

/**
 * Zeitpunkte, die ein Gerät mitschickt (Offline-Abgleich), gelten höchstens so viele
 * Tage zurück (TM-06): Ältere Werte werden auf diese Grenze gesetzt, damit sich
 * Punkte und Ausgaben nicht in alte Zeiträume schieben lassen.
 */
export const MAX_BACKDATE_DAYS = 14;

/** Zeitpunkt vom Gerät: höchstens „jetzt“, frühestens `MAX_BACKDATE_DAYS` vor „jetzt“. */
export function clampClientTime(at: number, now: Date): Date {
	const max = now.getTime();
	const min = max - MAX_BACKDATE_DAYS * 864e5;
	return new Date(Math.min(Math.max(at, min), max));
}
