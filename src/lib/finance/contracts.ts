/**
 * Verträge aus mehreren Versionen des Plans zusammenführen (Issue #185): Eine kopierte Version
 * enthält dieselben Posten noch einmal; auf dem Blatt „Verträge und Vollmachten“ soll jeder
 * Vertrag nur einmal stehen.
 */

export interface ContractItem {
	name: string;
	provider: string;
	contractNumber: string;
	/** Monat `YYYY-MM`, null = ohne Grenze. */
	validFrom: string | null;
	validTo: string | null;
}

export interface Contract<T> {
	/** Der Posten aus der frühesten Version, in der er vorkommt. */
	item: T;
	validFrom: string | null;
	validTo: string | null;
}

/**
 * Posten mit Anbieter oder Vertragsnummer, in der Reihenfolge der Versionen (früheste zuerst).
 * Gleich sind Posten **verschiedener** Versionen mit demselben Namen, Anbieter und derselben
 * Nummer; Posten derselben Version bleiben immer getrennt. Der Beginn kommt aus der ersten, das
 * Ende aus der letzten Version (ein verlängerter Vertrag zeigt sein neues Ende).
 */
export function mergeContracts<T extends ContractItem>(versions: T[][]): Contract<T>[] {
	const contracts = new Map<string, Contract<T>>();
	for (const items of versions) {
		const seen = new Map<string, number>();
		for (const item of items) {
			if (!item.provider && !item.contractNumber) continue;
			const same = JSON.stringify([item.name, item.provider, item.contractNumber]);
			const nth = seen.get(same) ?? 0;
			seen.set(same, nth + 1);
			const key = `${nth} ${same}`;
			const known = contracts.get(key);
			if (known) known.validTo = item.validTo;
			else contracts.set(key, { item, validFrom: item.validFrom, validTo: item.validTo });
		}
	}
	return [...contracts.values()];
}
