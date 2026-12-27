/** Kontoarten (US-3) – auch für Stufe 2 (Sparkonten) und Stufe 4 (Altersvorsorge). */
export const ACCOUNT_KINDS = [
	'giro',
	'savings',
	'fixed',
	'depot',
	'building_savings',
	'vl',
	'pension',
	'other'
] as const;

export type AccountKind = (typeof ACCOUNT_KINDS)[number];

export const ACCOUNT_KIND_LABELS: Record<AccountKind, string> = {
	giro: 'Girokonto',
	savings: 'Tagesgeld',
	fixed: 'Festgeld',
	depot: 'Depot',
	building_savings: 'Bausparvertrag',
	vl: 'Vermögenswirksame Leistungen',
	pension: 'Altersvorsorge',
	other: 'Sonstiges'
};

export function toAccountKind(value: string): AccountKind {
	return (ACCOUNT_KINDS as readonly string[]).includes(value) ? (value as AccountKind) : 'other';
}

/** Einzelne Namen aus dem Freitext „Vollmacht“ (getrennt durch Komma, Semikolon oder „und“). */
function attorneyNames(text: string): string[] {
	return text
		.split(/[,;]|\s+und\s+/)
		.map((n) => n.trim())
		.filter(Boolean);
}

const sameName = (a: string, b: string) => a.toLocaleLowerCase('de') === b.toLocaleLowerCase('de');

/** Steht die Person als eigener Name im Freitext „Vollmacht“? */
export function hasAttorney(text: string, name: string): boolean {
	return attorneyNames(text).some((n) => sameName(n, name));
}

/** Chip „Vollmacht“: Name anhängen oder, wenn er schon dasteht, entfernen; der Rest bleibt. */
export function toggleAttorney(text: string, name: string): string {
	if (hasAttorney(text, name)) {
		return attorneyNames(text)
			.filter((n) => !sameName(n, name))
			.join(', ');
	}
	const rest = text.trim().replace(/[,;]$/, '');
	return rest ? `${rest}, ${name}` : name;
}

export type AccountGroupKey = 'giro' | 'saving' | 'depot' | 'pension' | 'other';

/** Gruppen der Kontenübersicht (Issue #184); Konten der Kinder bleiben bei den Girokonten. */
export const ACCOUNT_GROUPS: readonly {
	key: AccountGroupKey;
	label: string;
	kinds: readonly AccountKind[];
}[] = [
	{ key: 'giro', label: 'Girokonten', kinds: ['giro'] },
	{ key: 'saving', label: 'Sparen', kinds: ['savings', 'fixed', 'building_savings'] },
	{ key: 'depot', label: 'Depots', kinds: ['depot', 'vl'] },
	{ key: 'pension', label: 'Altersvorsorge', kinds: ['pension'] },
	{ key: 'other', label: 'Sonstige', kinds: ['other'] }
];

export interface AccountGroup<T> {
	key: AccountGroupKey;
	label: string;
	accounts: T[];
	/** Summe der letzten Stände; null, wenn kein Konto der Gruppe einen hat. */
	sumCents: number | null;
	/** Anteil am Ganzen in Prozent; null, wenn eine Gruppe im Minus ist (Anteile ohne Sinn). */
	share: number | null;
}

/** Konten auf die Gruppen verteilt, in der übergebenen Reihenfolge; leere Gruppen entfallen. */
export function splitAccounts<T extends { kind: AccountKind }>(
	accounts: T[]
): Pick<AccountGroup<T>, 'key' | 'label' | 'accounts'>[] {
	return ACCOUNT_GROUPS.map(({ key, label, kinds }) => ({
		key,
		label,
		accounts: accounts.filter((a) => kinds.includes(a.kind))
	})).filter((g) => g.accounts.length > 0);
}

/** Wie {@link splitAccounts}, dazu Summe der letzten Stände und Anteil je Gruppe. */
export function groupAccounts<T extends { kind: AccountKind; latest: { cents: number } | null }>(
	accounts: T[]
): AccountGroup<T>[] {
	const groups = splitAccounts(accounts).map((g) => {
		const balances = g.accounts.flatMap((a) => (a.latest ? [a.latest.cents] : []));
		const sumCents = balances.length ? balances.reduce((s, c) => s + c, 0) : null;
		return { ...g, sumCents };
	});
	const total = groups.reduce((s, g) => s + (g.sumCents ?? 0), 0);
	const comparable = total > 0 && groups.every((g) => (g.sumCents ?? 0) >= 0);
	return groups.map((g) => ({
		...g,
		share: comparable && g.sumCents !== null ? (g.sumCents / total) * 100 : null
	}));
}
