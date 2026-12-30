/**
 * Übersicht für die Einkommensteuer (Issue #219): die markierten Posten einer Version mit
 * ihrem Betrag im Kalenderjahr. Es zählen nur Monate, in denen Version und Posten gelten;
 * Jahresbeträge zählen anteilig wie sonst im Plan. Rein und ohne Datenbank.
 */
import { formatEuro, roundDiv } from './money.ts';
import { monthRange, monthShort } from './months.ts';
import { itemAmount, sorted, type Basis, type Category, type PlanItem } from './plan.ts';

/** Zeitraum in Monaten, beide einschließlich. */
export interface Period {
	from: string;
	to: string;
}

interface Validity {
	validFrom: string | null;
	validTo: string | null;
}

/** Monate eines Kalenderjahrs, in denen `v` gilt, oder null. */
export function periodInYear(v: Validity, year: number): Period | null {
	const first = `${year}-01`;
	const last = `${year}-12`;
	const from = v.validFrom && v.validFrom > first ? v.validFrom : first;
	const to = v.validTo && v.validTo < last ? v.validTo : last;
	return from <= to ? { from, to } : null;
}

/** Schnittmenge aus Zeitraum der Version und Gültigkeit des Postens, oder null. */
function overlap(period: Period, item: Validity): Period | null {
	const from = item.validFrom && item.validFrom > period.from ? item.validFrom : period.from;
	const to = item.validTo && item.validTo < period.to ? item.validTo : period.to;
	return from <= to ? { from, to } : null;
}

/**
 * Kalenderjahre, die eine Version berührt. Ohne Nachfolger endet sie (für diese Übersicht)
 * mit dem laufenden Jahr.
 */
export function taxYears(
	version: { validFrom: string; validTo: string | null },
	today: string
): number[] {
	const first = Number(version.validFrom.slice(0, 4));
	const last = Math.max(first, Number((version.validTo ?? today).slice(0, 4)));
	return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

/**
 * Vorgewähltes Jahr: das letzte abgeschlossene, denn dafür macht man die Steuererklärung;
 * gibt es noch keins, das erste der Version.
 */
export function defaultTaxYear(years: number[], today: string): number {
	const current = Number(today.slice(0, 4));
	return years.filter((y) => y < current).at(-1) ?? years[0];
}

export interface TaxAmount {
	period: Period;
	months: number;
	/** Betrag auf der Basis des Postens (je Monat oder Jahr). */
	amountCents: number;
	basis: Basis;
	/** Betrag im Zeitraum. */
	cents: number;
}

/** Betrag eines Postens im Zeitraum, null, wenn er dort nie gilt. */
export function taxAmount(item: PlanItem, period: Period): TaxAmount | null {
	const own = overlap(period, item);
	if (!own) return null;
	const months = monthRange(own.from, own.to).length;
	const amountCents = itemAmount(item);
	const cents = item.basis === 'year' ? roundDiv(amountCents * months, 12) : amountCents * months;
	return { period: own, months, amountCents, basis: item.basis, cents };
}

/** „ganzes Jahr“, „05–12/2026“ oder „05/2026“ (Zeitraum innerhalb eines Jahres). */
export function periodLabel({ from, to }: Period): string {
	if (from.endsWith('-01') && to.endsWith('-12')) return 'ganzes Jahr';
	return from === to ? monthShort(from) : `${from.slice(5)}–${monthShort(to)}`;
}

/** Rechenweg: „12 × 518,00“, „310,00 im Jahr“ oder „7/12 von 600,00“. */
export function amountLabel(a: Pick<TaxAmount, 'months' | 'amountCents' | 'basis'>): string {
	const amount = formatEuro(a.amountCents, { symbol: false });
	if (a.basis === 'month') return `${a.months} × ${amount}`;
	return a.months === 12 ? `${amount} im Jahr` : `${a.months}/12 von ${amount}`;
}

export interface TaxGroup<T> {
	key: string;
	name: string;
	rows: { item: T; amount: TaxAmount }[];
	sum: number;
}

/**
 * Markierte Posten je Kategorie in der Reihenfolge des Plans, mit Summe. Stehen in einer
 * Kategorie Einnahmen neben Ausgaben oder Umbuchungen, werden daraus zwei Gruppen – eine
 * gemeinsame Summe wäre falsch. `outside`: markierte Posten, die im Zeitraum nie gelten.
 */
export function taxGroups<T extends PlanItem & { taxRelevant: boolean }>(
	items: T[],
	categories: Category[],
	period: Period
): { groups: TaxGroup<T>[]; outside: T[] } {
	const outside: T[] = [];
	const rows: { item: T; amount: TaxAmount }[] = [];
	for (const item of sorted(items, categories)) {
		if (!item.taxRelevant) continue;
		const amount = taxAmount(item, period);
		if (amount) rows.push({ item, amount });
		else outside.push(item);
	}
	const groups: TaxGroup<T>[] = [];
	for (const category of [...categories].sort((a, b) => a.position - b.position)) {
		const own = rows.filter((r) => r.item.categoryId === category.id);
		const income = own.filter((r) => r.item.kind === 'income');
		const spent = own.filter((r) => r.item.kind !== 'income');
		const mixed = income.length > 0 && spent.length > 0;
		for (const [key, label, part] of [
			['income', 'Einnahmen', income],
			['spent', 'Ausgaben', spent]
		] as const) {
			if (!part.length) continue;
			groups.push({
				key: `${category.id}-${key}`,
				name: mixed ? `${category.name} · ${label}` : category.name,
				rows: part,
				sum: part.reduce((s, r) => s + r.amount.cents, 0)
			});
		}
	}
	return { groups, outside };
}
