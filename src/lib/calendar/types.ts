/**
 * Schnittstelle zwischen Kalender-Backend (src/lib/server/calendar/) und Oberfläche.
 * Alle Datumsangaben sind lokale Kalendertage in Europe/Berlin ("YYYY-MM-DD"),
 * Uhrzeiten "HH:MM" in Europe/Berlin.
 */

/** Ein Termin aus dem Google-Familienkalender, fertig für die Anzeige. */
export interface CalendarEvent {
	/** Google-Event-ID (bei Serien die ID der einzelnen Instanz). */
	id: string;
	/** Titel ohne Personen-Präfix, z. B. "Zahnarzt" für "A+B: Zahnarzt". */
	title: string;
	/** Titel wie in Google Kalender. */
	rawTitle: string;
	allDay: boolean;
	/** Erster Tag. */
	startDate: string;
	/** Letzter Tag (inklusive). Bei eintägigen Terminen = startDate. */
	endDate: string;
	/** Beginn, null bei ganztägigen Terminen. */
	startTime: string | null;
	/** Ende, null bei ganztägigen Terminen. */
	endTime: string | null;
	location: string | null;
	description: string | null;
	/** Link zum Termin in Google Kalender (zum Bearbeiten). */
	htmlLink: string | null;
	/** Zugeordnete Personen (IDs aus `person`); leer = Spalte „Familie“. */
	personIds: string[];
}

export interface CalendarStatus {
	/** GOOGLE_CALENDAR_ID und Schlüsseldatei sind gesetzt. */
	configured: boolean;
	/** Letzter erfolgreicher Abgleich (ms seit Epoche), null = noch nie. */
	lastSyncAt: number | null;
	/** Fehlermeldung des letzten Abgleichs (deutsch, für die Anzeige), null = ok. */
	lastError: string | null;
}

/** Wiederholung eines neuen Termins (wird als RRULE an Google übergeben). */
export type RecurrenceFrequency = 'none' | 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'yearly';

export interface NewEventRecurrence {
	frequency: RecurrenceFrequency;
	/** Ende der Wiederholung: nie, an einem Datum (inklusive) oder nach n Terminen. */
	end: { type: 'never' } | { type: 'until'; date: string } | { type: 'count'; count: number };
}

/** Eingaben für einen neuen Termin aus der App (geprüft, Datum/Zeit in Europe/Berlin). */
export interface NewCalendarEvent {
	/** Titel ohne Personen-Präfix; das Präfix setzt das Backend aus `personIds`. */
	title: string;
	/** Zugeordnete Personen; leer = „Familie“ (kein Präfix). */
	personIds: string[];
	allDay: boolean;
	startDate: string;
	/** Letzter Tag (inklusive); bei Terminen mit Uhrzeit der Tag des Endes. */
	endDate: string;
	/** "HH:MM", null bei ganztägig. */
	startTime: string | null;
	endTime: string | null;
	location: string | null;
	description: string | null;
	recurrence: NewEventRecurrence;
}
