/**
 * Personenzuordnung eines Termins – wird beim Lesen bestimmt (nicht beim Speichern),
 * damit geänderte Kürzel, Namen und E-Mail-Adressen sofort wirken.
 *
 * 1. Titel-Präfix: „A+B: Zahnarzt“, „A: …“, „Anna, Ben: …“, „[Anna, Ben] Zahnarzt“,
 *    „[A+B] …“. Teile werden an „+“ und „,“ getrennt und ohne Groß-/Kleinschreibung
 *    gegen Kürzel und Namen geprüft. Das Präfix wird nur abgetrennt, wenn ALLE Teile
 *    bekannte Personen sind – sonst bleibt der Titel unverändert („Info: Elternabend“).
 * 2. Sonst: Gäste-E-Mails gegen `person.google_email`.
 * 3. Sonst: keine Person = Spalte „Familie“.
 */
import type { PersonRef } from '../auth/persons.ts';

/** Person für die Zuordnung: wie `PersonRef`, statt der Farbe mit Google-E-Mail. */
export type CalendarPerson = Omit<PersonRef, 'farbe'> & { googleEmail: string | null };

export interface Assignment {
	/** Titel ohne Präfix (ggf. „(ohne Titel)“). */
	title: string;
	personIds: string[];
}

export const UNTITLED = '(ohne Titel)';

const BRACKET_RE = /^\s*\[([^\]]*)\]\s*:?\s*([\s\S]*)$/;
const COLON_RE = /^\s*([^:[\]]+):\s*([\s\S]*)$/;

/** Löst die Teile eines Präfixes auf; null, sobald ein Teil keine bekannte Person ist. */
function resolveParts(prefix: string, persons: CalendarPerson[]): string[] | null {
	const ids: string[] = [];
	for (const raw of prefix.split(/[+,]/)) {
		const part = raw.trim().toLowerCase();
		if (!part) return null;
		const p =
			persons.find((x) => x.kuerzel.toLowerCase() === part) ??
			persons.find((x) => x.name.trim().toLowerCase() === part);
		if (!p) return null;
		if (!ids.includes(p.id)) ids.push(p.id);
	}
	return ids.length > 0 ? ids : null;
}

/** Erkennt ein Personen-Präfix im Titel; null, wenn keins (vollständig) erkannt wurde. */
export function parseTitlePrefix(
	rawTitle: string,
	persons: CalendarPerson[]
): { title: string; personIds: string[] } | null {
	const m = BRACKET_RE.exec(rawTitle) ?? COLON_RE.exec(rawTitle);
	if (!m) return null;
	const personIds = resolveParts(m[1], persons);
	if (!personIds) return null;
	return { title: m[2].trim(), personIds };
}

/** Personen, deren Google-Adresse unter den Gästen ist (Reihenfolge wie `persons`). */
export function matchAttendees(attendees: string[], persons: CalendarPerson[]): string[] {
	if (attendees.length === 0) return [];
	const emails = new Set(attendees.map((e) => e.trim().toLowerCase()));
	return persons.filter((p) => p.googleEmail && emails.has(p.googleEmail)).map((p) => p.id);
}

export function assignPersons(
	rawTitle: string,
	attendees: string[],
	persons: CalendarPerson[]
): Assignment {
	const prefixed = parseTitlePrefix(rawTitle, persons);
	if (prefixed) return { title: prefixed.title || UNTITLED, personIds: prefixed.personIds };
	return {
		title: rawTitle.trim() || UNTITLED,
		personIds: matchAttendees(attendees, persons)
	};
}
