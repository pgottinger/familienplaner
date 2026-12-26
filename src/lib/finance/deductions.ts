/**
 * Abzüge in der Rente (Issue #153, Stufe 3): Kranken- und Pflegeversicherung, Einkommensteuer
 * und Abgeltungsteuer je Einnahme in einem Monat. Rein und deterministisch, eine Schätzung,
 * keine Steuererklärung.
 *
 * Alle Beträge sind Cent im Monat in heutiger Kaufkraft. Dahinter steht die Annahme, dass
 * Freibeträge, Tarifgrenzen und Beitragsgrenzen mit der Inflation steigen. Fest in Euro bleibt
 * nur der steuerfreie Teil der gesetzlichen Rente, er verliert mit der Zeit an Wert.
 *
 * Nicht berücksichtigt: Kirchensteuer, Altersentlastungsbetrag, Günstigerprüfung bei
 * Kapitalerträgen, Beiträge auf einmalige Auszahlungen.
 */
import { formatEuro } from './money.ts';
import type { Insurance } from './retirement.ts';
import type { RetirementRules } from './retirement-rules.ts';

/**
 * Wie eine Einnahme versteuert wird: cohort = Anteil nach dem Jahr des Beginns (gesetzliche und
 * Basisrente), yield = Ertragsanteil, full = ganz, free = gar nicht, capital = nur Gewinne.
 */
export const INCOME_TAXES = ['cohort', 'yield', 'full', 'free'] as const;
export type IncomeTax = (typeof INCOME_TAXES)[number];
export type TaxKind = IncomeTax | 'capital';

export interface DeductPerson {
	id: string;
	insurance: Insurance;
	retired: boolean;
	/** Eigener Beitrag zur privaten Krankenversicherung nach Zuschuss, sonst 0. */
	premiumCents: number;
	/** Nettogehalt, solange die Person noch arbeitet; sonst null. */
	salaryCents: number | null;
}

export interface DeductIncome {
	id: string;
	/** null = gehört allen; der Betrag wird auf die Personen in Rente verteilt. */
	personId: string | null;
	kind: 'statutory' | 'company' | 'other';
	tax: TaxKind;
	grossCents: number;
	/** cohort: steuerfreier Betrag im Monat. */
	freeCents: number;
	/** yield: Ertragsanteil in Tausendstel Prozent. */
	yieldMilliPct: number;
	/** capital: Anteil der Gewinne an der Entnahme (0 bis 1). */
	gainShare: number;
	/** capital: Teilfreistellung in Hundertstel Prozent. */
	exemptionBp: number;
}

export interface Deduction {
	healthCents: number;
	careCents: number;
	taxCents: number;
	capitalTaxCents: number;
}
export const NO_DEDUCTION: Deduction = {
	healthCents: 0,
	careCents: 0,
	taxCents: 0,
	capitalTaxCents: 0
};
export const deductionSum = (d: Deduction): number =>
	d.healthCents + d.careCents + d.taxCents + d.capitalTaxCents;

const share = (cents: number, milliPct: number) => (cents * milliPct) / 100_000;

/**
 * Einkommensteuer nach dem Grundtarif (§ 32a EStG) für ein zu versteuerndes Einkommen in Cent.
 * Die Zahlen der Formeln im Gesetz ergeben sich aus den Grenzen und den Steuersätzen am Anfang
 * jeder Zone; deshalb genügen diese als Regelwerte. Ohne Abrundung auf volle Euro.
 */
export function incomeTax(taxableCents: number, r: RetirementRules): number {
	const zones: [number, number, number][] = [
		[r.basicAllowance, r.zone2End, r.rate2],
		[r.zone2End, r.zone3End, r.rate3],
		[r.zone3End, r.zone4End, r.rate4],
		[r.zone4End, Infinity, r.rate5]
	];
	const nextRate = [r.rate3, r.rate4, r.rate4, r.rate5];
	return zones.reduce((sum, [from, to, rate], i) => {
		const part = Math.min(taxableCents, to) - from;
		if (part <= 0) return sum;
		const rise = i < 2 ? ((nextRate[i] - rate) * part) / (to - from) / 2 : 0;
		return sum + share(part, rate + rise);
	}, 0);
}

/** Einkommensteuer im Jahr mit Solidaritätszuschlag; `joint` = Splittingtarif. */
export function yearlyIncomeTax(taxableCents: number, r: RetirementRules, joint: boolean): number {
	const factor = joint ? 2 : 1;
	const tax = factor * incomeTax(Math.max(0, taxableCents) / factor, r);
	const over = tax - factor * r.soliFree;
	return tax + (over > 0 ? Math.min(tax * 0.055, over * 0.119) : 0);
}

/** Arbeitnehmeranteil zur Renten- und Arbeitslosenversicherung (9,3 % und 1,3 %). */
const WORK_INSURANCE = 10_600;
/** Arbeitnehmer-Pauschbetrag im Jahr. */
const WORK_LUMP = 123_000;

/**
 * Zu versteuerndes Einkommen im Jahr, geschätzt aus dem Nettogehalt im Monat (Tarif ohne
 * Splitting, gesetzlich versichert). Für die Übergangszeit: Das Gehalt der einen Person
 * bestimmt den Steuersatz auf die Rente der anderen.
 */
export function taxableFromSalary(netCents: number, r: RetirementRules): number {
	if (netCents <= 0) return 0;
	const rate = WORK_INSURANCE + (r.health + r.healthExtra + r.care) / 2;
	const taxable = (gross: number) =>
		Math.max(0, gross - share(gross, rate) - WORK_LUMP - r.specialLump);
	const net = (gross: number) =>
		gross - share(gross, rate) - yearlyIncomeTax(taxable(gross), r, false);
	let [low, high] = [netCents * 12, netCents * 12 * 5];
	for (let i = 0; i < 50; i++) {
		const mid = (low + high) / 2;
		if (net(mid) < netCents * 12) low = mid;
		else high = mid;
	}
	return taxable(high);
}

interface Part {
	income: DeductIncome;
	person: DeductPerson;
	cents: number;
	health: number;
	care: number;
}

/** Beiträge einer Person auf ihre Teile der Einnahmen; ändert `parts`. */
function contributions(person: DeductPerson, parts: Part[], r: RetirementRules): void {
	if (person.insurance === 'private' || !parts.length) return;
	const voluntary = person.insurance === 'voluntary';
	const company = parts.filter((p) => p.income.kind === 'company');
	const companyCents = company.reduce((s, p) => s + p.cents, 0);
	let left = r.ceiling;
	const take = (cents: number) => {
		const base = Math.min(left, Math.max(0, cents));
		left -= base;
		return base;
	};
	const each = (kind: DeductIncome['kind'], use: (p: Part) => void) =>
		parts.filter((p) => p.income.kind === kind).forEach(use);
	// Gesetzliche Rente: Die Rentenversicherung trägt die Hälfte der Krankenversicherung, bei
	// freiwillig Versicherten als Zuschuss.
	each('statutory', (p) => {
		const base = take(p.cents);
		p.health = share(base, r.health + r.healthExtra) / 2;
		p.care = share(base, r.care);
	});
	// Betriebsrente: Freibetrag nur für Pflichtversicherte und nur in der Krankenversicherung,
	// in der Pflegeversicherung eine Freigrenze in gleicher Höhe.
	each('company', (p) => {
		if (!voluntary && companyCents <= r.companyAllowance) return;
		const base = take(p.cents);
		const free = voluntary ? 0 : (r.companyAllowance * p.cents) / companyCents;
		p.health = share(Math.max(0, base - free), r.health + r.healthExtra);
		p.care = share(base, r.care);
	});
	if (!voluntary) return;
	const reduced = r.healthReduced + r.healthExtra;
	each('other', (p) => {
		const base = take(p.income.tax === 'capital' ? p.cents * p.income.gainShare : p.cents);
		p.health = share(base, reduced);
		p.care = share(base, r.care);
	});
	// Freiwillig Versicherte zahlen mindestens auf die Mindesteinnahmen.
	const missing = r.minBase - (r.ceiling - left);
	if (person.retired && missing > 0) {
		const largest = parts.reduce((a, b) => (b.cents > a.cents ? b : a));
		largest.health += share(missing, reduced);
		largest.care += share(missing, r.care);
	}
}

/** Steuerpflichtiger Teil im Monat; Gewinne aus Depots zählen hier nicht. */
function taxablePart(p: Part): number {
	const i = p.income;
	const portion = i.grossCents > 0 ? p.cents / i.grossCents : 0;
	if (i.tax === 'cohort') return Math.max(0, p.cents - i.freeCents * portion);
	if (i.tax === 'yield') return share(p.cents, i.yieldMilliPct);
	return i.tax === 'full' ? p.cents : 0;
}

/**
 * Abzüge je Einnahme (Schlüssel = `id`), auf ganze Cent. `joint` = gemeinsame Veranlagung. Die
 * Einkommensteuer verteilt sich nach dem steuerpflichtigen Teil auf die Einnahmen. Arbeitet noch
 * jemand, zählt nur die Steuer, die zum Gehalt hinzukommt.
 */
export function deductions(
	persons: DeductPerson[],
	incomes: DeductIncome[],
	r: RetirementRules,
	joint: boolean
): Map<string, Deduction> {
	const retired = persons.filter((p) => p.retired);
	const owners = retired.length ? retired : persons;
	const parts: Part[] = incomes.flatMap((income) => {
		const own = persons.filter((p) => p.id === income.personId);
		const list = own.length ? own : owners;
		return list.map((person) => ({
			income,
			person,
			cents: income.grossCents / list.length,
			health: 0,
			care: 0
		}));
	});
	const of = (person: DeductPerson) => parts.filter((p) => p.person === person);
	persons.forEach((person) => contributions(person, of(person), r));

	// Einkommensteuer je Steuererklärung
	const tax = new Map<Part, number>();
	for (const group of joint ? [persons] : persons.map((p) => [p])) {
		const mine = group.flatMap(of);
		const base = group.reduce(
			(s, p) => s + (p.salaryCents === null ? 0 : taxableFromSalary(p.salaryCents, r)),
			0
		);
		const added = group.reduce((sum, person) => {
			const own = of(person);
			const income = own.reduce((s, p) => s + taxablePart(p), 0) * 12;
			const paid = own.reduce((s, p) => s + p.health + p.care, 0) * 12;
			const premium = share(person.premiumCents, r.privateDeductible) * 12;
			const lumps =
				Math.min(income, r.pensionLump) + (person.salaryCents === null ? r.specialLump : 0);
			return sum + income - paid - premium - lumps;
		}, 0);
		const due = Math.max(
			0,
			yearlyIncomeTax(base + added, r, joint) - yearlyIncomeTax(base, r, joint)
		);
		const taxable = mine.reduce((s, p) => s + taxablePart(p), 0);
		if (taxable > 0) mine.forEach((p) => tax.set(p, ((due / 12) * taxablePart(p)) / taxable));
	}

	// Abgeltungsteuer auf Gewinne, nach dem Sparer-Pauschbetrag aller Personen
	const gain = (i: DeductIncome) =>
		i.tax === 'capital' ? i.grossCents * i.gainShare * (1 - i.exemptionBp / 10_000) : 0;
	const gains = incomes.reduce((s, i) => s + gain(i), 0);
	const allowance = (r.saverAllowance * persons.length) / 12;
	const liable = gains > 0 ? Math.max(0, gains - allowance) / gains : 0;

	return new Map(
		incomes.map((i) => {
			const own = parts.filter((p) => p.income === i);
			const sum = (value: (p: Part) => number) =>
				Math.round(own.reduce((s, p) => s + value(p), 0)) || 0;
			return [
				i.id,
				{
					healthCents: sum((p) => p.health),
					careCents: sum((p) => p.care),
					taxCents: sum((p) => tax.get(p) ?? 0),
					capitalTaxCents: Math.round(share(gain(i) * liable, r.capitalTax) * 1.055) || 0
				}
			];
		})
	);
}

// ---------------------------------------------------------------------------
// Anzeige

export interface DeductionLine {
	label: string;
	cents: number;
	note: string;
}

/** Eine Einnahme mit ihren Abzügen in Worten (Seite „Abzüge“). */
export function describeDeduction(
	i: {
		group: 'statutory' | 'company' | 'private' | 'other' | 'pension_account' | 'assets';
		tax: TaxKind;
		taxShareMilliPct: number;
		from: string;
		deduction: Deduction;
	},
	/** Krankenversicherung der Person bzw. bei gemeinsamem Vermögen die aller Personen. */
	insurances: Insurance[],
	r: RetirementRules
): { hint: string; lines: DeductionLine[] } {
	const pct = (milli: number) => `${String(milli / 1000).replace('.', ',')} %`;
	const full = pct(r.health + r.healthExtra);
	const has = (x: Insurance) => insurances.includes(x);
	const voluntary = has('voluntary');
	const d = i.deduction;
	const allowance = formatEuro(r.companyAllowance, { whole: r.companyAllowance % 100 === 0 });
	const health = {
		statutory: `halber Beitrag, ${pct((r.health + r.healthExtra) / 2)}`,
		company: voluntary ? `ganzer Beitrag, ${full}` : `${full} auf den Teil über dem Freibetrag`,
		other: `${pct(r.healthReduced + r.healthExtra)}${i.tax === 'capital' ? ' auf Gewinne' : ''}`
	};
	const kind = i.group === 'statutory' || i.group === 'company' ? i.group : 'other';
	const taxNote: Record<TaxKind, string> = {
		cohort: `${pct(i.taxShareMilliPct)} der Rente steuerpflichtig (Beginn ${i.from.slice(0, 4)})`,
		yield: `nur der Ertragsanteil von ${pct(i.taxShareMilliPct)} ist steuerpflichtig`,
		full: 'voll steuerpflichtig',
		free: 'steuerfrei',
		capital: ''
	};
	const lines = [
		{ label: 'Krankenversicherung', cents: d.healthCents, note: health[kind] },
		{
			label: 'Pflegeversicherung',
			cents: d.careCents,
			note: `ganzer Beitrag, ${pct(r.care)}${i.tax === 'capital' ? ' auf Gewinne' : ''}`
		},
		{ label: 'Anteil Einkommensteuer', cents: d.taxCents, note: taxNote[i.tax] },
		{
			label: 'Abgeltungsteuer',
			cents: d.capitalTaxCents,
			note: 'nur auf Gewinne, nach dem Sparer-Pauschbetrag'
		}
	].filter((l) => l.cents > 0);
	const insured = insurances.length === 1;
	let hint: string;
	if (insured && has('private')) hint = 'privat versichert, der Beitrag steht im Bedarf';
	else if (i.group === 'statutory') {
		hint = voluntary ? 'freiwillig gesetzlich versichert' : 'pflichtversichert (KVdR)';
	} else if (i.group === 'company' && !voluntary) {
		hint =
			d.careCents > 0 ? `über dem Freibetrag von ${allowance}` : `bis ${allowance} beitragsfrei`;
	} else hint = voluntary ? 'freiwillig Versicherte zahlen Beiträge' : 'keine Kassenbeiträge';
	return { hint, lines };
}

/**
 * Beitrag im Monat, wenn jemand ohne Einkommen freiwillig gesetzlich versichert ist: ermäßigter
 * Satz (kein Krankengeld) mit Zusatzbeitrag und Pflege auf die Mindesteinnahmen.
 */
export function selfPaidHealth(r: RetirementRules): number {
	return Math.round((r.minBase * (r.healthReduced + r.healthExtra + r.care)) / 100_000);
}

/** Abzüge mehrerer Einnahmen zusammen. */
export function addDeductions(list: Deduction[]): Deduction {
	return list.reduce(
		(a, b) => ({
			healthCents: a.healthCents + b.healthCents,
			careCents: a.careCents + b.careCents,
			taxCents: a.taxCents + b.taxCents,
			capitalTaxCents: a.capitalTaxCents + b.capitalTaxCents
		}),
		NO_DEDUCTION
	);
}
