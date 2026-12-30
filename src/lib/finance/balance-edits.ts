/**
 * Eingaben auf der Seite „Monatsstände“ (Review S-M1): Eigene Eingaben gehen vor die Werte
 * vom Server. Eine Live-Meldung ersetzt nichts, was schon getippt ist; die Zeile sagt dann,
 * dass sich der Stand inzwischen geändert hat. Reine Funktionen (Issue #72).
 */

export type BalanceField = 'balance' | 'contribution' | 'comment';

/** Felder einer Zeile, wie Server und Formular sie liefern. */
export interface BalanceValues {
	balance: string;
	contribution: string;
	comment: string;
	/** Zeitpunkt des Stands, auf dem die Eingabe aufbaut ('' = noch kein Stand). */
	loaded: string;
}

/** Eigene Eingaben einer Zeile samt dem Stand, auf dem sie aufbauen. */
export type BalanceEdit = Partial<Record<BalanceField, string>> & { loaded: string };

/**
 * Angezeigte Werte einer Zeile: Eingabe, sonst Formular (nach einem Fehler ohne JavaScript),
 * sonst Server. `loaded` kommt aus derselben Quelle wie die Werte.
 */
export function shownBalance<T extends BalanceValues>(
	server: T,
	kept: T | undefined,
	edit: BalanceEdit | undefined
): T {
	const from = kept ?? server;
	return {
		...from,
		balance: edit?.balance ?? from.balance,
		contribution: edit?.contribution ?? from.contribution,
		comment: edit?.comment ?? from.comment,
		loaded: edit?.loaded ?? from.loaded
	};
}

/** Eingabe in ein Feld übernehmen; die erste Eingabe merkt sich den angezeigten Stand. */
export function applyBalanceEdit(
	edit: BalanceEdit | undefined,
	shown: BalanceValues,
	field: BalanceField,
	value: string
): BalanceEdit {
	return { ...(edit ?? { loaded: shown.loaded }), [field]: value };
}

/** Der Stand auf dem Server ist neuer als der, auf dem die eigene Eingabe aufbaut. */
export function balanceChangedMeanwhile(
	shown: BalanceValues,
	server: BalanceValues,
	ownInput: boolean
): boolean {
	return ownInput && shown.loaded !== server.loaded;
}

/** Ein gespeicherter Stand wurde geleert (wird beim Speichern gelöscht). */
export function balanceCleared(shown: BalanceValues): boolean {
	return !!shown.loaded && shown.balance.trim() === '';
}

/**
 * Tag, mit dem eine Zeile gespeichert wird (Issue #224): Ein gespeicherter Stand behält seinen
 * Tag, solange sein Betrag gleich bleibt; neue und geänderte Beträge bekommen den Stichtag,
 * mit `all` (Haken „auch für unveränderte Beträge“) alle.
 */
export function balanceDate(
	shown: BalanceValues,
	server: BalanceValues,
	savedDate: string | null,
	entryDate: string,
	all = false
): string {
	if (all && !balanceCleared(shown)) return entryDate;
	const same = shown.balance.trim() === server.balance || balanceCleared(shown);
	return savedDate && same ? savedDate : entryDate;
}

/** Meldung nach dem Speichern. */
export function savedBalancesMessage(saved: number): string {
	if (saved === 0)
		return 'Nichts geändert. Der Stichtag gilt ohne Haken nur für geänderte Beträge.';
	if (saved === 1) return '1 Stand gespeichert.';
	return `${saved} Stände gespeichert.`;
}
