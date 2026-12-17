/**
 * Schulferien in Baden-Württemberg (Issue #64).
 *
 * Anders als die Feiertage lassen sich Ferien nicht berechnen: Das Kultusministerium legt sie
 * per Verwaltungsvorschrift fest, die Sommerferien stimmt die KMK langfristig ab. Die Termine
 * stehen deshalb als feste Tabelle im Code – keine Abfrage fremder Server zur Laufzeit.
 *
 * Quellen (abgerufen am 17.12.2026):
 * - KMK, „Ferien im Schuljahr …“, Stand 09.10.2025, Schuljahre 2025/26 bis 2028/29:
 *   https://www.kmk.org/fileadmin/Dateien/pdf/Ferienkalender/FER2025_26.pdf (… FER2028_29.pdf)
 * - Kultusministerium BW, „Ferien und unterrichtsfreie Samstage“, Schuljahre 2026/27 bis 2029/30
 *   und Sommerferien bis 2030: https://km.baden-wuerttemberg.de/de/service/ferien
 *
 * Angegeben ist jeweils der erste und letzte schulfreie Tag. Einzelne zusätzlich schulfreie
 * Tage direkt vor oder nach den Ferien (Gründonnerstag, 31. Oktober) sind eingerechnet und
 * kommentiert. Bewegliche Ferientage legt jede Schule selbst fest; sie fehlen hier.
 *
 * Nachpflegen: einmal im Jahr (siehe docs/betrieb.md, Abschnitt 3) das nächste Schuljahr von
 * der Seite des Kultusministeriums ergänzen, sobald es dort steht.
 */

export interface SchoolHoliday {
	/** z. B. „Sommerferien“ */
	name: string;
	/** Erster schulfreier Tag, "YYYY-MM-DD". */
	from: string;
	/** Letzter schulfreier Tag (einschließlich), "YYYY-MM-DD". */
	to: string;
}

export const SCHOOL_HOLIDAYS: readonly SchoolHoliday[] = [
	// Schuljahr 2025/26 (KMK)
	{ name: 'Herbstferien', from: '2025-10-27', to: '2025-10-31' }, // 31.10. schulfrei
	{ name: 'Weihnachtsferien', from: '2025-12-22', to: '2026-01-05' },
	{ name: 'Osterferien', from: '2026-03-30', to: '2026-04-11' },
	{ name: 'Pfingstferien', from: '2026-05-26', to: '2026-06-05' },
	{ name: 'Sommerferien', from: '2026-07-30', to: '2026-09-12' },
	// Schuljahr 2026/27 (KMK, KM)
	{ name: 'Herbstferien', from: '2026-10-26', to: '2026-10-31' }, // 31.10. schulfrei
	{ name: 'Weihnachtsferien', from: '2026-12-23', to: '2027-01-09' },
	{ name: 'Osterferien', from: '2027-03-25', to: '2027-04-03' }, // Ferien ab 30.03., Gründonnerstag 25.03. schulfrei
	{ name: 'Pfingstferien', from: '2027-05-18', to: '2027-05-29' },
	{ name: 'Sommerferien', from: '2027-07-29', to: '2027-09-11' },
	// Schuljahr 2027/28 (KMK, KM)
	{ name: 'Herbstferien', from: '2027-11-02', to: '2027-11-06' },
	{ name: 'Weihnachtsferien', from: '2027-12-23', to: '2028-01-08' },
	{ name: 'Osterferien', from: '2028-04-13', to: '2028-04-22' }, // Ferien ab 18.04., Gründonnerstag 13.04. schulfrei
	{ name: 'Pfingstferien', from: '2028-06-06', to: '2028-06-17' },
	{ name: 'Sommerferien', from: '2028-07-27', to: '2028-09-09' },
	// Schuljahr 2028/29 (KMK, KM)
	{ name: 'Herbstferien', from: '2028-10-30', to: '2028-11-03' },
	{ name: 'Weihnachtsferien', from: '2028-12-23', to: '2029-01-05' },
	{ name: 'Osterferien', from: '2029-03-26', to: '2029-04-07' },
	{ name: 'Pfingstferien', from: '2029-05-22', to: '2029-06-01' },
	{ name: 'Sommerferien', from: '2029-07-26', to: '2029-09-08' },
	// Schuljahr 2029/30 (KM)
	{ name: 'Herbstferien', from: '2029-10-29', to: '2029-11-02' },
	{ name: 'Weihnachtsferien', from: '2029-12-22', to: '2030-01-05' },
	{ name: 'Osterferien', from: '2030-04-15', to: '2030-04-26' },
	{ name: 'Pfingstferien', from: '2030-06-11', to: '2030-06-21' },
	{ name: 'Sommerferien', from: '2030-07-25', to: '2030-09-07' }
];

/** Ferien, die den Tag `date` ("YYYY-MM-DD") enthalten, sonst null. */
export function schoolHolidayOn(date: string): SchoolHoliday | null {
	return SCHOOL_HOLIDAYS.find((h) => h.from <= date && h.to >= date) ?? null;
}

/**
 * Soll an diesem Tag der Name der Ferien stehen? Am ersten Ferientag und am ersten
 * sichtbaren Tag (`firstVisible`, z. B. Monatsanfang), wenn die Ferien schon vorher begonnen haben.
 */
export function showsSchoolHolidayName(
	date: string,
	holiday: SchoolHoliday | null,
	firstVisible: string
): boolean {
	if (!holiday) return false;
	return date === holiday.from || (date === firstVisible && holiday.from < date);
}

function german(date: string): string {
	return `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}`;
}

/** Name mit Zeitraum, z. B. „Weihnachtsferien 23.12.2026 – 09.01.2027“ (Tooltip, Liste). */
export function schoolHolidayTitle(holiday: SchoolHoliday): string {
	return `${holiday.name} ${german(holiday.from)} – ${german(holiday.to)}`;
}
