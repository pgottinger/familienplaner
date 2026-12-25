/**
 * Query-Teile der Kalender-Links: Monat, Ansicht, geöffneter Termin und Foto bleiben beim
 * Navigieren erhalten, Standardwerte fehlen in der URL. Die Pfade selbst setzen die Seiten
 * mit `resolve()` davor (Issue #72).
 */

/** Ansicht ohne Parameter in der URL. */
export const DEFAULT_VIEW = 'raster';

/** Was die Kalenderseite gerade zeigt. */
export interface CalendarLinkState {
	/** Angezeigter Monat "YYYY-MM". */
	month: string;
	/** Monat von heute – fehlt in der URL. */
	currentMonth: string;
	view: string;
}

export interface CalendarQuery {
	monat?: string;
	ansicht?: string;
	termin?: string;
	anhang?: string;
}

function query(params: string[]): string {
	return params.length ? `?${params.join('&')}` : '';
}

/** Query der Kalenderseite; nicht angegebene Werte kommen aus dem aktuellen Zustand. */
export function calendarQuery(state: CalendarLinkState, q: CalendarQuery = {}): string {
	const params: string[] = [];
	const monat = q.monat ?? state.month;
	if (monat !== state.currentMonth) params.push(`monat=${monat}`);
	const ansicht = q.ansicht ?? state.view;
	if (ansicht !== DEFAULT_VIEW) params.push(`ansicht=${ansicht}`);
	if (q.termin) params.push(`termin=${encodeURIComponent(q.termin)}`);
	if (q.anhang) params.push(`anhang=${encodeURIComponent(q.anhang)}`);
	return query(params);
}

/** „Neuer Termin“, optional mit Tag und Person; die Ansicht kommt mit zurück. */
export function newEventQuery(view: string, date?: string, personId?: string | null): string {
	const params: string[] = [];
	if (date) params.push(`datum=${date}`);
	if (personId) params.push(`person=${encodeURIComponent(personId)}`);
	if (view !== DEFAULT_VIEW) params.push(`ansicht=${view}`);
	return query(params);
}

/** Bearbeiten (Einzeltermin oder ganze Serie) bzw. Löschen; die Ansicht kommt mit zurück. */
export function editEventQuery(view: string, series: boolean, remove = false): string {
	const params: string[] = [];
	if (series) params.push('serie=1');
	if (view !== DEFAULT_VIEW) params.push(`ansicht=${view}`);
	if (remove) params.push('loeschen=1');
	return query(params);
}

/** Query als Anhang an eine Action-URL (`?/name&…`). */
export function actionSuffix(query: string): string {
	return query.replace(/^\?/, '&');
}

/** Meldung nach dem Anlegen, Ändern oder Löschen (Parameter der Weiterleitung). */
export function calendarNotice(params: Pick<URLSearchParams, 'has'>): string | null {
	if (params.has('angelegt')) return 'Termin angelegt.';
	if (params.has('geaendert')) return 'Termin geändert.';
	if (params.has('geloescht')) return 'Termin gelöscht.';
	return null;
}
