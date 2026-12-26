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
