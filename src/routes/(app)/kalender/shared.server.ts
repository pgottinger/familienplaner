import { db } from '#lib/server/db/index.ts';
import { listPersons } from '#lib/server/auth/index.ts';

/** Ansicht, in die nach dem Speichern zurückgekehrt wird (Plan = Standard, ohne Parameter). */
export function parseView(value: string | null): 'monat' | 'liste' | null {
	return value === 'monat' || value === 'liste' ? value : null;
}

/** Personen für Auswahl und Farben. */
export function loadPersons() {
	return listPersons(db).map(({ id, name, kuerzel, farbe }) => ({ id, name, kuerzel, farbe }));
}

/** Zurück zum Kalender: Monat des Termins, Ansicht beibehalten, Erfolgsmeldung per Parameter. */
export function calendarUrl(
	month: string,
	view: 'monat' | 'liste' | null,
	flag: 'angelegt' | 'geaendert' | 'geloescht'
): string {
	const params = new URLSearchParams({ monat: month });
	if (view) params.set('ansicht', view);
	params.set(flag, '1');
	return `/kalender?${params}`;
}
