/**
 * Vermögenswirksame Leistungen (Issue #175): Ein Vertrag wird sechs Jahre bespart, ruht dann
 * ein Jahr und ist danach auszahlbar. Der Sparplan des Kontos bekommt daraus sein Ende: ab der
 * Ruhezeit gehen keine Raten mehr ein, der Stand verzinst sich weiter. Rein und deterministisch.
 */
import { addMonths, ALL_MONTHS, monthShort } from './months.ts';
import { sectionAt, sortSections, type SavingsSection } from './savings.ts';

export const VL_SAVING_MONTHS = 6 * 12;
export const VL_REST_MONTHS = 12;

/** Einstellungen am Konto; beide dürfen fehlen. */
export interface VlContract {
	/** Monat der ersten Rate; null = Beginn des Sparplans. */
	startMonth: string | null;
	/** Erster Monat, in dem ausgezahlt werden kann; null = ein Jahr nach der letzten Rate. */
	availableFrom: string | null;
}

export interface VlDates {
	/** Erster Monat der Sparphase. */
	start: string;
	/** Erster Monat der Ruhezeit (ohne Rate). */
	restFrom: string;
	/** Erster Monat, in dem ausgezahlt werden kann. */
	availableFrom: string;
}

/** Zeiten des Vertrags; null, solange weder Vertragsbeginn noch Sparplan da sind. */
export function vlDates(contract: VlContract, sections: { fromMonth: string }[]): VlDates | null {
	const start = contract.startMonth ?? sortSections(sections)[0]?.fromMonth;
	if (!start) return null;
	const restFrom = addMonths(start, VL_SAVING_MONTHS);
	const availableFrom = contract.availableFrom ?? addMonths(restFrom, VL_REST_MONTHS);
	// Ohne festen Vertragsbeginn kann der Sparplan später beginnen als bei der Eingabe gedacht.
	return { start, restFrom, availableFrom: availableFrom < restFrom ? restFrom : availableFrom };
}

export type VlPhase = 'planned' | 'saving' | 'resting' | 'available';

export function vlPhase(dates: VlDates, month: string): VlPhase {
	if (month >= dates.availableFrom) return 'available';
	if (month >= dates.restFrom) return 'resting';
	return month >= dates.start ? 'saving' : 'planned';
}

/** Stand des Vertrags als Text: „Sparphase bis 12/2029“, „Ruhezeit bis 12/2030“ … */
export function vlPhaseText(dates: VlDates, month: string): string {
	switch (vlPhase(dates, month)) {
		case 'planned':
			return `beginnt ${monthShort(dates.start)}`;
		case 'saving':
			return `Sparphase bis ${monthShort(addMonths(dates.restFrom, -1))}`;
		case 'resting':
			return `Ruhezeit bis ${monthShort(addMonths(dates.availableFrom, -1))}`;
		case 'available':
			return `auszahlbar seit ${monthShort(dates.availableFrom)}`;
	}
}

/**
 * Abschnitte des Sparplans mit dem Ende der Sparphase: Ab der Ruhezeit ist die Rate 0; läuft
 * dort ein früherer Abschnitt weiter, kommt ein Abschnitt ohne Rate mit derselben Rendite dazu.
 * Ohne eigenes Ziel ist der letzte Monat vor der Auszahlung der Zielmonat.
 */
export function vlSections<T extends SavingsSection & { id: string }>(
	sections: T[],
	dates: VlDates
): T[] {
	if (!sections.length) return [];
	const { restFrom } = dates;
	const out = sortSections(sections).map((s) =>
		s.fromMonth >= restFrom ? { ...s, rateCents: 0 } : s
	);
	const running = sectionAt(out, restFrom);
	if (running && running.fromMonth < restFrom) {
		out.push({
			...running,
			id: `${running.id}-ruhezeit`,
			fromMonth: restFrom,
			startCents: null,
			rateCents: 0,
			rateMonths: ALL_MONTHS,
			targetCents: null,
			targetMonth: null
		});
	}
	const sorted = sortSections(out);
	if (sorted.some((s) => s.targetCents !== null || s.targetMonth !== null)) return sorted;
	const last = sorted[sorted.length - 1];
	return [...sorted.slice(0, -1), { ...last, targetMonth: addMonths(dates.availableFrom, -1) }];
}
