/**
 * Eingaben des Finanzbereichs prüfen (Issue #114, Kommentar 3 „Validierung“): Beträge
 * über `parseEuro` (±10 Mio. €), Monate `YYYY-MM` zwischen 1990 und 2100, Textlängen,
 * feste Werte und IDs als UUID. Fehler werden je Feld gesammelt; nichts wird gespeichert,
 * solange ein Feld falsch ist.
 */
import { isBookingDay } from '#lib/finance/booking-day.ts';
import { parseEuro } from '../../finance/money.ts';
import { monthField } from '../../month-input.ts';
import { addMonths, isMonth, maskOf, ALL_MONTHS } from '../../finance/months.ts';
import {
	CHURCH_TAX_RATES,
	PARTIAL_EXEMPTIONS,
	RHYTHMS,
	rhythmMask,
	type Rhythm
} from '../../finance/savings.ts';
import {
	ITEM_KINDS,
	STAGES,
	legsError,
	type Basis,
	type ItemKind,
	type Leg,
	type Stage
} from '../../finance/plan.ts';
import { DEPOSIT_INTERVALS } from '../../finance/deposits.ts';
import { ACCOUNT_KINDS, type AccountKind } from '../../finance/accounts.ts';
import { VL_SAVING_MONTHS } from '../../finance/vl.ts';
import {
	LOAN_CONVENTIONS,
	LOAN_PARTS,
	NOT_COVERED,
	SPECIAL_KINDS,
	monthlyInterest,
	paymentFromInitialRepayment,
	type LoanConvention,
	type LoanPart,
	type SpecialKind
} from '../../finance/loan.ts';

export type FieldErrors = Record<string, string>;

export const LIMITS = {
	accounts: 50,
	categories: 30,
	versions: 30,
	itemsPerVersion: 300,
	targetsPerTransfer: 10,
	accountName: 40,
	bank: 40,
	powerOfAttorney: 100,
	categoryName: 40,
	versionName: 40,
	itemName: 60,
	provider: 60,
	contractNumber: 60,
	description: 1000,
	comment: 500,
	savingsSections: 20,
	depositsPerAccount: 100,
	loans: 20,
	loanName: 40,
	specialsPerLoan: 100,
	periodsPerLoan: 20,
	actualsPerLoan: 100,
	/** Rendite p. a. höchstens ±20 % (in Tausendstel Prozent). */
	returnMilliPct: 20_000
} as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
	return typeof value === 'string' && UUID_RE.test(value);
}

function text(form: FormData, key: string): string {
	const v = form.get(key);
	return typeof v === 'string' ? v.trim() : '';
}

function texts(form: FormData, key: string): string[] {
	return form.getAll(key).map((v) => (typeof v === 'string' ? v.trim() : ''));
}

function checkText(
	errors: FieldErrors,
	key: string,
	value: string,
	max: number,
	required = false
): void {
	if (required && !value) errors[key] = 'Bitte ausfüllen.';
	else if (value.length > max) errors[key] = `Höchstens ${max} Zeichen.`;
}

function day(errors: FieldErrors, key: string, value: string): number | null {
	const n = Number(value);
	if (!Number.isInteger(n) || n < 1 || n > 31) {
		errors[key] = 'Tag 1 bis 31.';
		return null;
	}
	return n;
}

// ---------------------------------------------------------------------------
// Konto

export interface AccountValues {
	name: string;
	kind: string;
	bank: string;
	ownerPersonId: string;
	powerOfAttorney: string;
	description: string;
	isMain: boolean;
	liquidity: boolean;
	cycleStartDay: string;
	startBalance: string;
	startFromBalance: boolean;
	buffer: string;
	taxAllowance: string;
	partialExemption: string;
	churchTax: string;
	vlStart: string;
	vlAvailable: string;
}

export interface AccountFields {
	name: string;
	kind: AccountKind;
	bank: string;
	ownerPersonId: string | null;
	/** Fehlt das Feld, bleibt der bisherige Wert (Tests, Beispieldaten). */
	powerOfAttorney?: string;
	description: string;
	isMain: boolean;
	liquidity: boolean;
	cycleStartDay: number;
	startBalanceCents: number;
	startFromBalance: boolean;
	bufferCents: number;
	/** Steuern (nur Depot); fehlt das Feld, bleibt der bisherige Wert (Tests, Beispieldaten). */
	taxAllowanceCents?: number;
	partialExemptionBp?: number;
	churchTaxBp?: number;
	/** Vermögenswirksame Leistungen (nur Art `vl`), sonst wie bei den Steuern. */
	vlStartMonth?: string | null;
	vlAvailableFrom?: string | null;
}

/** Auswahl aus festen Werten: leer = nicht gesendet (null), unbekannt = false. */
function choice(value: string, options: { bp: number }[]): number | null | false {
	if (!value) return null;
	const n = Number(value);
	return options.some((o) => o.bp === n) ? n : false;
}

/** Konto-Formular (US-3); `personIds` = erlaubte Inhaber. */
export function parseAccountForm(
	form: FormData,
	personIds: string[]
): { values: AccountValues; fields: AccountFields | null; errors: FieldErrors } {
	const values: AccountValues = {
		name: text(form, 'name'),
		kind: text(form, 'kind'),
		bank: text(form, 'bank'),
		ownerPersonId: text(form, 'ownerPersonId'),
		powerOfAttorney: text(form, 'powerOfAttorney'),
		description: text(form, 'description'),
		isMain: form.get('isMain') === 'on',
		liquidity: form.get('liquidity') === 'on',
		cycleStartDay: text(form, 'cycleStartDay'),
		startBalance: text(form, 'startBalance'),
		startFromBalance: form.get('startFromBalance') === 'on',
		buffer: text(form, 'buffer'),
		taxAllowance: text(form, 'taxAllowance'),
		partialExemption: text(form, 'partialExemption'),
		churchTax: text(form, 'churchTax'),
		vlStart: monthField(form, 'vlStart'),
		vlAvailable: monthField(form, 'vlAvailable')
	};
	const errors: FieldErrors = {};
	checkText(errors, 'name', values.name, LIMITS.accountName, true);
	checkText(errors, 'bank', values.bank, LIMITS.bank);
	checkText(errors, 'powerOfAttorney', values.powerOfAttorney, LIMITS.powerOfAttorney);
	checkText(errors, 'description', values.description, LIMITS.description);
	if (!(ACCOUNT_KINDS as readonly string[]).includes(values.kind))
		errors.kind = 'Bitte eine Art wählen.';
	if (values.ownerPersonId && !personIds.includes(values.ownerPersonId)) {
		errors.ownerPersonId = 'Bitte einen Inhaber wählen.';
	}
	const cycleStartDay = day(errors, 'cycleStartDay', values.cycleStartDay || '1') ?? 1;
	const start = values.startBalance
		? parseEuro(values.startBalance)
		: { ok: true as const, cents: 0 };
	if (!start.ok) errors.startBalance = start.error;
	const buffer = values.buffer ? parseEuro(values.buffer) : { ok: true as const, cents: 0 };
	if (!buffer.ok) errors.buffer = buffer.error;
	else if (buffer.cents < 0) errors.buffer = 'Der Puffer kann nicht negativ sein.';
	// Steuern: Felder gibt es nur bei der Art Depot; fehlen sie, bleibt der bisherige Wert.
	const allowance = values.taxAllowance ? parseEuro(values.taxAllowance) : null;
	if (allowance && !allowance.ok) errors.taxAllowance = allowance.error;
	else if (allowance && allowance.cents < 0) {
		errors.taxAllowance = 'Der Freistellungsauftrag kann nicht negativ sein.';
	}
	const exemption = choice(values.partialExemption, PARTIAL_EXEMPTIONS);
	if (exemption === false) errors.partialExemption = 'Bitte eine Teilfreistellung wählen.';
	const church = choice(values.churchTax, CHURCH_TAX_RATES);
	if (church === false) errors.churchTax = 'Bitte einen Kirchensteuersatz wählen.';
	// Vermögenswirksame Leistungen: Felder nur bei dieser Art; leer = aus dem Sparplan gerechnet.
	if (values.vlStart && !isMonth(values.vlStart)) errors.vlStart = 'Bitte einen Monat wählen.';
	if (values.vlAvailable && !isMonth(values.vlAvailable)) {
		errors.vlAvailable = 'Bitte einen Monat wählen.';
	} else if (
		values.vlAvailable &&
		isMonth(values.vlStart) &&
		values.vlAvailable < addMonths(values.vlStart, VL_SAVING_MONTHS)
	) {
		errors.vlAvailable = 'Frühestens sechs Jahre nach Vertragsbeginn.';
	}
	if (Object.keys(errors).length > 0 || !start.ok || !buffer.ok) {
		return { values, fields: null, errors };
	}
	return {
		values,
		errors,
		fields: {
			name: values.name,
			kind: values.kind as AccountKind,
			bank: values.bank,
			ownerPersonId: values.ownerPersonId || null,
			description: values.description,
			isMain: values.isMain,
			liquidity: values.liquidity,
			cycleStartDay,
			startBalanceCents: start.cents,
			startFromBalance: values.startFromBalance,
			bufferCents: buffer.cents,
			...(form.has('powerOfAttorney') && { powerOfAttorney: values.powerOfAttorney }),
			...(form.has('taxAllowance') && {
				taxAllowanceCents: allowance?.ok ? allowance.cents : 0
			}),
			...(typeof exemption === 'number' && { partialExemptionBp: exemption }),
			...(typeof church === 'number' && { churchTaxBp: church }),
			...(form.has('vlStart') && { vlStartMonth: values.vlStart || null }),
			...(form.has('vlAvailable') && { vlAvailableFrom: values.vlAvailable || null })
		}
	};
}

// ---------------------------------------------------------------------------
// Kategorie

export function parseCategoryForm(form: FormData): {
	values: { name: string; stage: string };
	fields: { name: string; stage: Stage } | null;
	errors: FieldErrors;
} {
	const values = { name: text(form, 'name'), stage: text(form, 'stage') || 'other' };
	const errors: FieldErrors = {};
	checkText(errors, 'name', values.name, LIMITS.categoryName, true);
	if (!(STAGES as readonly string[]).includes(values.stage))
		errors.stage = 'Bitte eine Stufe wählen.';
	return {
		values,
		errors,
		fields: Object.keys(errors).length ? null : { name: values.name, stage: values.stage as Stage }
	};
}

// ---------------------------------------------------------------------------
// Version

export function parseVersionForm(form: FormData): {
	values: { name: string; validFrom: string; copyFrom: string };
	fields: { name: string; validFrom: string; copyFrom: string | null } | null;
	errors: FieldErrors;
} {
	const values = {
		name: text(form, 'name'),
		validFrom: monthField(form, 'validFrom'),
		copyFrom: text(form, 'copyFrom')
	};
	const errors: FieldErrors = {};
	checkText(errors, 'name', values.name, LIMITS.versionName, true);
	if (!isMonth(values.validFrom)) errors.validFrom = 'Bitte einen Monat wählen.';
	if (values.copyFrom && !isUuid(values.copyFrom)) errors.copyFrom = 'Bitte eine Version wählen.';
	return {
		values,
		errors,
		fields: Object.keys(errors).length
			? null
			: { name: values.name, validFrom: values.validFrom, copyFrom: values.copyFrom || null }
	};
}

// ---------------------------------------------------------------------------
// Posten

/** Formularwerte eines Postens – auch die versteckten Felder für „Rückgängig“. */
export interface ItemValues {
	kind: string;
	name: string;
	categoryId: string;
	amount: string;
	basis: string;
	account: string;
	to: string[];
	toAmount: string[];
	bookingDay: string;
	/** Fälligkeitsmonate 1–12 (Mehrfachauswahl, leer = jeden Monat). */
	dueMonths: string[];
	validFrom: string;
	validTo: string;
	endUncertain: boolean;
	provider: string;
	/** Vertrags- oder Mitgliedsnummer. */
	contractNumber: string;
	/** Relevant für die Einkommensteuer (Issue #219). */
	taxRelevant: boolean;
	description: string;
	/** Verweis auf einen Kredit (E-20), leer = keiner. */
	loan: string;
	/** `payment` oder `special`. */
	loanPart: string;
}

export interface ItemFields {
	kind: ItemKind;
	name: string;
	categoryId: string;
	basis: Basis;
	legs: Leg[];
	bookingDay: number | null;
	dueMonths: number;
	validFrom: string | null;
	validTo: string | null;
	endUncertain: boolean;
	provider: string;
	contractNumber: string;
	taxRelevant: boolean;
	description: string;
	loanId: string | null;
	loanPart: LoanPart | null;
}

export function readItemValues(form: FormData): ItemValues {
	return {
		kind: text(form, 'kind'),
		name: text(form, 'name'),
		categoryId: text(form, 'categoryId'),
		amount: text(form, 'amount'),
		basis: text(form, 'basis') || 'month',
		account: text(form, 'account'),
		to: texts(form, 'to'),
		toAmount: texts(form, 'toAmount'),
		bookingDay: text(form, 'bookingDay'),
		dueMonths: texts(form, 'dueMonths').filter(Boolean),
		validFrom: monthField(form, 'validFrom'),
		validTo: monthField(form, 'validTo'),
		endUncertain: form.get('endUncertain') === 'on',
		provider: text(form, 'provider'),
		contractNumber: text(form, 'contractNumber'),
		taxRelevant: form.get('taxRelevant') === 'on',
		description: text(form, 'description'),
		loan: text(form, 'loan'),
		loanPart: text(form, 'loanPart') || 'payment'
	};
}

/**
 * Posten-Formular (US-4). `account` ist das Konto der Einnahme bzw. Ausgabe oder das
 * Quellkonto einer Umbuchung; `to`/`toAmount` sind die Zielkonten mit Betrag (bei einem
 * Ziel darf der Betrag fehlen, dann gilt der ganze Betrag). `accountIds` sind die Konten,
 * auf die gebucht werden darf (nicht archiviert oder schon im Posten).
 */
export function parseItemForm(
	values: ItemValues,
	categoryIds: string[],
	accountIds: string[],
	loanIds: string[] = []
): { fields: ItemFields | null; errors: FieldErrors } {
	const errors: FieldErrors = {};
	if (!(ITEM_KINDS as readonly string[]).includes(values.kind))
		errors.kind = 'Bitte eine Art wählen.';
	const kind = values.kind as ItemKind;
	checkText(errors, 'name', values.name, LIMITS.itemName, true);
	checkText(errors, 'provider', values.provider, LIMITS.provider);
	checkText(errors, 'contractNumber', values.contractNumber, LIMITS.contractNumber);
	checkText(errors, 'description', values.description, LIMITS.description);
	if (!categoryIds.includes(values.categoryId)) errors.categoryId = 'Bitte eine Kategorie wählen.';
	if (values.basis !== 'month' && values.basis !== 'year') errors.basis = 'Monat oder Jahr wählen.';

	const amount = parseEuro(values.amount);
	let cents = 0;
	if (!amount.ok) errors.amount = amount.error;
	else if (amount.cents <= 0) errors.amount = 'Bitte einen Betrag über 0 eingeben.';
	else cents = amount.cents;

	const known = (id: string) => accountIds.includes(id);
	if (!known(values.account)) errors.account = 'Bitte ein Konto wählen.';

	const legs: Leg[] = [];
	if (kind === 'income') legs.push({ accountId: values.account, amountCents: cents });
	else legs.push({ accountId: values.account, amountCents: -cents });
	if (kind === 'transfer') {
		const targets = values.to
			.map((id, i) => ({ id, amount: values.toAmount[i] ?? '' }))
			.filter((t) => t.id);
		if (targets.length === 0) errors.to = 'Bitte ein Zielkonto wählen.';
		else if (targets.length > LIMITS.targetsPerTransfer) {
			errors.to = `Höchstens ${LIMITS.targetsPerTransfer} Zielkonten.`;
		} else if (targets.some((t) => !known(t.id))) errors.to = 'Bitte ein Zielkonto wählen.';
		else if (targets.length === 1 && !targets[0].amount) {
			legs.push({ accountId: targets[0].id, amountCents: cents });
		} else {
			for (const t of targets) {
				const a = parseEuro(t.amount);
				if (!a.ok || a.cents <= 0) {
					errors.to = 'Bitte für jedes Zielkonto einen Betrag über 0 eingeben.';
					break;
				}
				legs.push({ accountId: t.id, amountCents: a.cents });
			}
		}
	}
	if (!errors.account && !errors.to && !errors.amount && !errors.kind) {
		const problem = legsError(kind, legs);
		if (problem) errors[kind === 'transfer' ? 'to' : 'account'] = problem;
	}

	const bookingDay = values.bookingDay ? Number(values.bookingDay) : null;
	if (bookingDay !== null && !isBookingDay(bookingDay)) {
		errors.bookingDay = 'Bitte einen Tag aus der Liste wählen.';
	}
	let dueMonths = ALL_MONTHS;
	if (values.dueMonths.length) {
		const months = values.dueMonths.map(Number);
		if (months.some((m) => !Number.isInteger(m) || m < 1 || m > 12)) {
			errors.dueMonths = 'Bitte Monate wählen.';
		} else {
			dueMonths = maskOf(months);
		}
	}
	if (values.validFrom && !isMonth(values.validFrom))
		errors.validFrom = 'Bitte einen Monat wählen.';
	if (values.validTo && !isMonth(values.validTo)) errors.validTo = 'Bitte einen Monat wählen.';
	if (!errors.validFrom && !errors.validTo && values.validFrom && values.validTo) {
		if (values.validTo < values.validFrom) errors.validTo = 'Das Ende liegt vor dem Beginn.';
	}
	if (values.endUncertain && !values.validTo)
		errors.validTo = 'Für „Ende unsicher“ bitte ein Ende angeben.';
	if (values.loan && !loanIds.includes(values.loan)) errors.loan = 'Bitte einen Kredit wählen.';
	if (values.loan && !(LOAN_PARTS as readonly string[]).includes(values.loanPart)) {
		errors.loanPart = 'Bitte Rate oder Sondertilgung wählen.';
	}

	if (Object.keys(errors).length > 0) return { fields: null, errors };
	return {
		errors,
		fields: {
			kind,
			name: values.name,
			categoryId: values.categoryId,
			basis: values.basis as Basis,
			legs,
			bookingDay,
			dueMonths: values.basis === 'year' ? dueMonths : ALL_MONTHS,
			validFrom: values.validFrom || null,
			validTo: values.validTo || null,
			endUncertain: values.endUncertain,
			provider: values.provider,
			contractNumber: values.contractNumber,
			taxRelevant: values.taxRelevant,
			description: values.description,
			loanId: values.loan || null,
			loanPart: values.loan ? (values.loanPart as LoanPart) : null
		}
	};
}

// ---------------------------------------------------------------------------
// Monatsstände (Stufe 2, US-9)

/** Eingabe eines Kontos auf „Stände eintragen“ bzw. der Seite eines Monats. */
export interface BalanceRowValues {
	accountId: string;
	balance: string;
	contribution: string;
	comment: string;
	/** `updated_at` (ms) des Stands beim Laden des Formulars, leer = es gab keinen. */
	loaded: string;
	/** Vorbelegung von „davon eingezahlt“ (fällige Rate); zählt allein nicht als Eingabe. */
	suggested: string;
}

export interface BalanceRowFields {
	accountId: string;
	balanceCents: number;
	contributionCents: number | null;
	comment: string;
	loadedAt: number | null;
}

/**
 * Formular mit einer Zeile je Konto (parallele Felder `account`, `balance`, `contribution`,
 * `comment`, `loaded`, `suggested`). **Leerer Stand = keine Änderung** (keine falsche Null,
 * Bild 7). Fehler je Feld als `balance-<id>`, `contribution-<id>`, `comment-<id>`; ist ein
 * Feld falsch, wird nichts gespeichert. Ebenso abgewiesen: Kommentar oder Einzahlung ohne
 * Stand (Review F-M1, die Vorbelegung der Einzahlung zählt nicht) und ein geleertes Feld, in
 * dem schon ein Stand stand – gelöscht wird nur auf der Seite des Monats (Annahme 1).
 */
/** Fehler am geleerten Feld; die Seite zeigt dazu den Link zum Monat. */
export const BALANCE_CLEARED =
	'Ein leeres Feld löscht nicht. Löschen geht auf der Seite des Monats.';

export function parseBalanceForm(
	form: FormData,
	accountIds: string[]
): {
	month: string;
	values: BalanceRowValues[];
	rows: BalanceRowFields[] | null;
	errors: FieldErrors;
} {
	const month = text(form, 'month');
	const ids = texts(form, 'account');
	const balance = texts(form, 'balance');
	const contribution = texts(form, 'contribution');
	const comment = texts(form, 'comment');
	const loaded = texts(form, 'loaded');
	const suggested = texts(form, 'suggested');
	const values: BalanceRowValues[] = ids.map((accountId, i) => ({
		accountId,
		balance: balance[i] ?? '',
		contribution: contribution[i] ?? '',
		comment: comment[i] ?? '',
		loaded: loaded[i] ?? '',
		suggested: suggested[i] ?? ''
	}));
	const errors: FieldErrors = {};
	if (!isMonth(month)) errors.month = 'Bitte einen Monat wählen.';
	const rows: BalanceRowFields[] = [];
	const seen = new Set<string>();
	for (const v of values) {
		if (!accountIds.includes(v.accountId) || seen.has(v.accountId)) {
			errors.form = 'Unbekanntes Konto. Bitte die Seite neu laden.';
			continue;
		}
		seen.add(v.accountId);
		checkText(errors, `comment-${v.accountId}`, v.comment, LIMITS.comment);
		let contributionCents: number | null = null;
		if (v.contribution) {
			const c = parseEuro(v.contribution);
			if (!c.ok) errors[`contribution-${v.accountId}`] = c.error;
			else contributionCents = c.cents;
		}
		if (!v.balance) {
			if (v.loaded) {
				errors[`balance-${v.accountId}`] = BALANCE_CLEARED;
			} else if (v.comment || (v.contribution && v.contribution !== v.suggested)) {
				errors[`balance-${v.accountId}`] = 'Bitte auch den Stand eintragen.';
			}
			continue;
		}
		const b = parseEuro(v.balance);
		if (!b.ok) {
			errors[`balance-${v.accountId}`] = b.error;
			continue;
		}
		const loadedAt = v.loaded ? Number(v.loaded) : null;
		if (loadedAt !== null && !Number.isSafeInteger(loadedAt)) {
			errors.form = 'Bitte die Seite neu laden.';
			continue;
		}
		rows.push({
			accountId: v.accountId,
			balanceCents: b.cents,
			contributionCents,
			comment: v.comment,
			loadedAt
		});
	}
	return { month, values, rows: Object.keys(errors).length ? null : rows, errors };
}

// ---------------------------------------------------------------------------
// Sparplan (Stufe 2, US-11)

/** „5“, „2,75“, „-1,5“ → Tausendstel Prozent; leer = 0. */
export function parseMilliPct(
	input: string
): { ok: true; milli: number } | { ok: false; error: string } {
	const t = input.replace(/\s|%/g, '').replace('−', '-').replace('.', ',');
	if (!t) return { ok: true, milli: 0 };
	const m = /^(-?)(\d{1,2})(?:,(\d{1,3}))?$/.exec(t);
	if (!m) return { ok: false, error: 'Bitte wie 5 oder 2,75 eingeben.' };
	const milli = (Number(m[2]) * 1000 + Number((m[3] ?? '').padEnd(3, '0'))) * (m[1] ? -1 : 1);
	if (Math.abs(milli) > LIMITS.returnMilliPct) {
		return { ok: false, error: 'Höchstens 20 % im Jahr.' };
	}
	return { ok: true, milli: milli || 0 };
}

export interface SectionValues {
	fromMonth: string;
	start: string;
	rate: string;
	/** Rhythmus oder `keep` = Ratenmonate aus `mask` übernehmen (Review F-K7). */
	rhythm: string;
	/** Bisherige Ratenmonate (Bitmaske) für `keep`. */
	mask: string;
	returnPct: string;
	target: string;
	targetMonth: string;
	loaded: string;
}

export interface SectionFields {
	fromMonth: string;
	startBalanceCents: number | null;
	rateCents: number;
	rateMonths: number;
	returnMilliPct: number;
	targetCents: number | null;
	targetMonth: string | null;
}

/** Abschnitt eines Sparplans. Startstand leer = das Soll läuft weiter. */
export function parseSectionForm(form: FormData): {
	values: SectionValues;
	fields: SectionFields | null;
	loadedAt: number | null;
	errors: FieldErrors;
} {
	const values: SectionValues = {
		fromMonth: monthField(form, 'fromMonth'),
		start: text(form, 'start'),
		rate: text(form, 'rate'),
		rhythm: text(form, 'rhythm') || 'monthly',
		mask: text(form, 'mask'),
		returnPct: text(form, 'returnPct'),
		target: text(form, 'target'),
		targetMonth: monthField(form, 'targetMonth'),
		loaded: text(form, 'loaded')
	};
	const errors: FieldErrors = {};
	if (!isMonth(values.fromMonth)) errors.fromMonth = 'Bitte einen Monat wählen.';
	let start: number | null = null;
	if (values.start) {
		const s = parseEuro(values.start);
		if (!s.ok) errors.start = s.error;
		else start = s.cents;
	}
	let rate = 0;
	if (values.rate) {
		const r = parseEuro(values.rate);
		if (!r.ok) errors.rate = r.error;
		else if (r.cents < 0) errors.rate = 'Die Rate kann nicht negativ sein.';
		else rate = r.cents;
	}
	// „wie bisher“: dieselben Monate wie im vorigen Abschnitt, auch wenn der neue in einem
	// anderen Monat beginnt (sonst verschöbe ein vierteljährlicher Rhythmus still die Monate).
	const keptMask = /^\d{1,4}$/.test(values.mask) ? Number(values.mask) : 0;
	if (values.rhythm === 'keep') {
		if (keptMask < 1 || keptMask > ALL_MONTHS) errors.rhythm = 'Bitte einen Rhythmus wählen.';
	} else if (!(RHYTHMS as readonly string[]).includes(values.rhythm)) {
		errors.rhythm = 'Bitte einen Rhythmus wählen.';
	}
	const ret = parseMilliPct(values.returnPct);
	if (!ret.ok) errors.returnPct = ret.error;
	let target: number | null = null;
	if (values.target) {
		const t = parseEuro(values.target);
		if (!t.ok) errors.target = t.error;
		else if (t.cents <= 0) errors.target = 'Bitte ein Ziel über 0 eingeben.';
		else target = t.cents;
	}
	if (values.targetMonth) {
		if (!isMonth(values.targetMonth)) errors.targetMonth = 'Bitte einen Monat wählen.';
		else if (isMonth(values.fromMonth) && values.targetMonth < values.fromMonth) {
			errors.targetMonth = 'Der Zielmonat liegt vor dem Beginn.';
		}
	}
	const loadedAt = values.loaded ? Number(values.loaded) : null;
	if (loadedAt !== null && !Number.isSafeInteger(loadedAt)) errors.form = 'Bitte neu laden.';
	if (Object.keys(errors).length || !ret.ok) return { values, fields: null, loadedAt, errors };
	return {
		values,
		loadedAt,
		errors,
		fields: {
			fromMonth: values.fromMonth,
			startBalanceCents: start,
			rateCents: rate,
			rateMonths:
				values.rhythm === 'keep' ? keptMask : rhythmMask(values.rhythm as Rhythm, values.fromMonth),
			returnMilliPct: ret.milli,
			targetCents: target,
			targetMonth: values.targetMonth || null
		}
	};
}

export interface DepositValues {
	month: string;
	every: string;
	toMonth: string;
	amount: string;
	comment: string;
	loaded: string;
}

export interface DepositFields {
	month: string;
	/** 0 = einmalig, sonst alle so viele Monate. */
	everyMonths: number;
	toMonth: string | null;
	amountCents: number;
	comment: string;
}

/** Einmalzahlung in ein Depot, einmalig oder wiederkehrend (dann optional „bis“). */
export function parseDepositForm(form: FormData): {
	values: DepositValues;
	fields: DepositFields | null;
	loadedAt: number | null;
	errors: FieldErrors;
} {
	const values: DepositValues = {
		month: monthField(form, 'month'),
		every: text(form, 'every') || '0',
		toMonth: monthField(form, 'toMonth'),
		amount: text(form, 'amount'),
		comment: text(form, 'comment'),
		loaded: text(form, 'loaded')
	};
	const errors: FieldErrors = {};
	if (!isMonth(values.month)) errors.month = 'Bitte Monat und Jahr wählen.';
	const every = DEPOSIT_INTERVALS.find((n) => String(n) === values.every);
	if (every === undefined) errors.every = 'Bitte wählen, wie oft.';
	// „Bis“ ist bei einmaligen Zahlungen ausgeblendet und zählt dann nicht.
	if (every && values.toMonth) {
		if (!isMonth(values.toMonth)) errors.toMonth = 'Bitte Monat und Jahr wählen.';
		else if (isMonth(values.month) && values.toMonth < values.month) {
			errors.toMonth = 'Das Ende liegt vor dem Beginn.';
		}
	}
	const a = parseEuro(values.amount);
	if (!values.amount) errors.amount = 'Bitte einen Betrag eingeben.';
	else if (!a.ok) errors.amount = a.error;
	else if (a.cents <= 0) errors.amount = 'Bitte einen Betrag über 0 eingeben.';
	checkText(errors, 'comment', values.comment, LIMITS.comment);
	const loadedAt = loaded(errors, values.loaded);
	if (Object.keys(errors).length || !a.ok) return { values, fields: null, loadedAt, errors };
	return {
		values,
		loadedAt,
		errors,
		fields: {
			month: values.month,
			everyMonths: every ?? 0,
			toMonth: every ? values.toMonth || null : null,
			amountCents: a.cents,
			comment: values.comment
		}
	};
}

// ---------------------------------------------------------------------------
// Kredite (Stufe 3, US-12 bis US-15)

/**
 * Prozentwert mit höchstens `decimals` Nachkommastellen in ganzen Einheiten der letzten Stelle
 * („3,8“ mit 3 Stellen → 3800; „5“ mit 2 Stellen → 500). Nicht negativ, höchstens `maxPct`.
 */
export function parsePct(
	input: string,
	decimals: number,
	maxPct: number
): { ok: true; value: number } | { ok: false; error: string } {
	const t = input.replace(/\s|%/g, '').replace('.', ',');
	const m = new RegExp(`^(\\d{1,3})(?:,(\\d{1,${decimals}}))?$`).exec(t);
	if (!m) {
		return {
			ok: false,
			error:
				decimals === 3 ? 'Bitte wie 3,8 oder 3,875 eingeben.' : 'Bitte wie 5 oder 2,5 eingeben.'
		};
	}
	const value = Number(m[1]) * 10 ** decimals + Number((m[2] ?? '').padEnd(decimals, '0'));
	if (value > maxPct * 10 ** decimals) return { ok: false, error: `Höchstens ${maxPct} %.` };
	return { ok: true, value };
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Gültiger Kalendertag `YYYY-MM-DD` zwischen 1990 und 2100? */
export function isDate(value: string): boolean {
	const m = DATE_RE.exec(value);
	if (!m || !isMonth(`${m[1]}-${m[2]}`)) return false;
	const day = Number(m[3]);
	const last = new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate();
	return day >= 1 && day <= last;
}

function loaded(errors: FieldErrors, value: string): number | null {
	if (!value) return null;
	const n = Number(value);
	if (!Number.isSafeInteger(n)) {
		errors.form = 'Bitte die Seite neu laden.';
		return null;
	}
	return n;
}

export interface LoanValues {
	name: string;
	bank: string;
	accountId: string;
	principal: string;
	disbursedOn: string;
	firstPaymentMonth: string;
	ratePct: string;
	/** `rate` = Rate eingegeben, `repayment` = anfängliche Tilgung in %. */
	paymentMode: string;
	payment: string;
	repaymentPct: string;
	fixedUntil: string;
	specialLimitPct: string;
	convention: string;
	description: string;
	loaded: string;
}

export interface LoanFields {
	name: string;
	bank: string;
	accountId: string | null;
	principalCents: number;
	disbursedOn: string | null;
	firstPaymentMonth: string;
	rateMilliPct: number;
	paymentCents: number;
	fixedUntilMonth: string | null;
	specialLimitBp: number | null;
	convention: LoanConvention;
	description: string;
}

/**
 * Kredit-Formular (US-12): Rate **oder** anfängliche Tilgung in Prozent (dann rechnet der
 * Parser die Rate aus, T-139). Sollzins mit bis zu drei Nachkommastellen (0–20 %),
 * Sondertilgungsrecht in Prozent des Darlehens pro Jahr. Deckt die Rate den Zins des ersten
 * Monats nicht, ist das ein Fehler am Feld (T-137).
 */
export function parseLoanForm(
	form: FormData,
	accountIds: string[]
): { values: LoanValues; fields: LoanFields | null; loadedAt: number | null; errors: FieldErrors } {
	const values: LoanValues = {
		name: text(form, 'name'),
		bank: text(form, 'bank'),
		accountId: text(form, 'accountId'),
		principal: text(form, 'principal'),
		disbursedOn: text(form, 'disbursedOn'),
		firstPaymentMonth: monthField(form, 'firstPaymentMonth'),
		ratePct: text(form, 'ratePct'),
		paymentMode: text(form, 'paymentMode') || 'rate',
		payment: text(form, 'payment'),
		repaymentPct: text(form, 'repaymentPct'),
		fixedUntil: monthField(form, 'fixedUntil'),
		specialLimitPct: text(form, 'specialLimitPct'),
		convention: text(form, 'convention') || 'monthly_30_360',
		description: text(form, 'description'),
		loaded: text(form, 'loaded')
	};
	const errors: FieldErrors = {};
	checkText(errors, 'name', values.name, LIMITS.loanName, true);
	checkText(errors, 'bank', values.bank, LIMITS.bank);
	checkText(errors, 'description', values.description, LIMITS.description);
	if (values.accountId && !accountIds.includes(values.accountId)) {
		errors.accountId = 'Bitte ein Konto wählen.';
	}
	let principal = 0;
	const p = parseEuro(values.principal);
	if (!values.principal) errors.principal = 'Bitte den Darlehensbetrag eingeben.';
	else if (!p.ok) errors.principal = p.error;
	else if (p.cents <= 0) errors.principal = 'Bitte einen Betrag über 0 eingeben.';
	else principal = p.cents;
	if (!isMonth(values.firstPaymentMonth)) errors.firstPaymentMonth = 'Bitte einen Monat wählen.';
	if (values.disbursedOn && !isDate(values.disbursedOn)) {
		errors.disbursedOn = 'Bitte ein Datum wählen.';
	} else if (
		values.disbursedOn &&
		isMonth(values.firstPaymentMonth) &&
		values.disbursedOn.slice(0, 7) > values.firstPaymentMonth
	) {
		errors.disbursedOn = 'Die Auszahlung liegt nach der ersten Rate.';
	}
	let rate = 0;
	if (!values.ratePct) errors.ratePct = 'Bitte den Sollzins eingeben.';
	else {
		const r = parsePct(values.ratePct, 3, 20);
		if (!r.ok) errors.ratePct = r.error;
		else rate = r.value;
	}
	let payment = 0;
	if (values.paymentMode === 'repayment') {
		const t = values.repaymentPct ? parsePct(values.repaymentPct, 3, 20) : null;
		if (!t) errors.repaymentPct = 'Bitte die anfängliche Tilgung eingeben.';
		else if (!t.ok) errors.repaymentPct = t.error;
		else if (t.value <= 0) errors.repaymentPct = 'Bitte eine Tilgung über 0 eingeben.';
		else if (principal && !errors.ratePct) {
			payment = paymentFromInitialRepayment(principal, rate, t.value);
		}
	} else if (values.paymentMode === 'rate') {
		const r = parseEuro(values.payment);
		if (!values.payment) errors.payment = 'Bitte die monatliche Rate eingeben.';
		else if (!r.ok) errors.payment = r.error;
		else if (r.cents <= 0) errors.payment = 'Bitte eine Rate über 0 eingeben.';
		else payment = r.cents;
	} else {
		errors.paymentMode = 'Bitte Rate oder anfängliche Tilgung wählen.';
	}
	// Rate 0 (z. B. 0,001 % Tilgung bei 0 % Zins) ist nie gültig; die Prüfung hängt nicht davon
	// ab, dass schon eine Rate da ist (Review S1).
	const paymentField = values.paymentMode === 'repayment' ? 'repaymentPct' : 'payment';
	if (principal && !errors.ratePct && !errors.paymentMode && !errors[paymentField]) {
		if (payment <= 0) errors[paymentField] = 'Die Rate wäre 0 €. Bitte mehr Tilgung eingeben.';
		else if (payment <= monthlyInterest(principal, rate)) errors[paymentField] = NOT_COVERED;
	}
	if (values.fixedUntil) {
		if (!isMonth(values.fixedUntil)) errors.fixedUntil = 'Bitte einen Monat wählen.';
		else if (isMonth(values.firstPaymentMonth) && values.fixedUntil < values.firstPaymentMonth) {
			errors.fixedUntil = 'Die Zinsbindung endet vor der ersten Rate.';
		}
	}
	let limit: number | null = null;
	if (values.specialLimitPct) {
		const l = parsePct(values.specialLimitPct, 2, 100);
		if (!l.ok) errors.specialLimitPct = l.error;
		else limit = l.value;
	}
	if (!(LOAN_CONVENTIONS as readonly string[]).includes(values.convention)) {
		errors.convention = 'Bitte eine Rechenweise wählen.';
	}
	const loadedAt = loaded(errors, values.loaded);
	if (Object.keys(errors).length) return { values, fields: null, loadedAt, errors };
	return {
		values,
		loadedAt,
		errors,
		fields: {
			name: values.name,
			bank: values.bank,
			accountId: values.accountId || null,
			principalCents: principal,
			disbursedOn: values.disbursedOn || null,
			firstPaymentMonth: values.firstPaymentMonth,
			rateMilliPct: rate,
			paymentCents: payment,
			fixedUntilMonth: values.fixedUntil || null,
			specialLimitBp: limit,
			convention: values.convention as LoanConvention,
			description: values.description
		}
	};
}

export interface SpecialValues {
	kind: string;
	amount: string;
	fromMonth: string;
	toMonth: string;
	/** Monat 1–12 der jährlichen Sondertilgung. */
	month: string;
	comment: string;
	loaded: string;
}

export interface SpecialFields {
	kind: SpecialKind;
	amountCents: number;
	fromMonth: string;
	toMonth: string | null;
	month: number | null;
	comment: string;
}

/** Sondertilgung (US-14): monatlich oder jährlich ab/bis, einmalig im Monat. */
export function parseSpecialForm(form: FormData): {
	values: SpecialValues;
	fields: SpecialFields | null;
	loadedAt: number | null;
	errors: FieldErrors;
} {
	const values: SpecialValues = {
		kind: text(form, 'kind') || 'monthly',
		amount: text(form, 'amount'),
		fromMonth: monthField(form, 'fromMonth'),
		toMonth: monthField(form, 'toMonth'),
		month: text(form, 'month'),
		comment: text(form, 'comment'),
		loaded: text(form, 'loaded')
	};
	const errors: FieldErrors = {};
	if (!(SPECIAL_KINDS as readonly string[]).includes(values.kind)) {
		errors.kind = 'Bitte wählen, wie oft.';
	}
	const a = parseEuro(values.amount);
	if (!values.amount) errors.amount = 'Bitte einen Betrag eingeben.';
	else if (!a.ok) errors.amount = a.error;
	else if (a.cents <= 0) errors.amount = 'Bitte einen Betrag über 0 eingeben.';
	if (!isMonth(values.fromMonth)) errors.fromMonth = 'Bitte einen Monat wählen.';
	const once = values.kind === 'once';
	if (!once && values.toMonth) {
		if (!isMonth(values.toMonth)) errors.toMonth = 'Bitte einen Monat wählen.';
		else if (isMonth(values.fromMonth) && values.toMonth < values.fromMonth) {
			errors.toMonth = 'Das Ende liegt vor dem Beginn.';
		}
	}
	let month: number | null = null;
	if (values.kind === 'yearly') {
		month = Number(values.month || (isMonth(values.fromMonth) ? values.fromMonth.slice(5, 7) : ''));
		if (!Number.isInteger(month) || month < 1 || month > 12) {
			errors.month = 'Bitte einen Monat wählen.';
		}
	}
	checkText(errors, 'comment', values.comment, LIMITS.comment);
	const loadedAt = loaded(errors, values.loaded);
	if (Object.keys(errors).length || !a.ok) return { values, fields: null, loadedAt, errors };
	return {
		values,
		loadedAt,
		errors,
		fields: {
			kind: values.kind as SpecialKind,
			amountCents: a.cents,
			fromMonth: values.fromMonth,
			toMonth: once ? null : values.toMonth || null,
			month,
			comment: values.comment
		}
	};
}

export interface PeriodValues {
	fromMonth: string;
	ratePct: string;
	payment: string;
	loaded: string;
}

export interface PeriodFields {
	fromMonth: string;
	rateMilliPct: number;
	paymentCents: number;
}

/** Abschnitt ab Monat (Anschlussfinanzierung, US-15): neuer Sollzins und neue Rate. */
export function parsePeriodForm(form: FormData): {
	values: PeriodValues;
	fields: PeriodFields | null;
	loadedAt: number | null;
	errors: FieldErrors;
} {
	const values: PeriodValues = {
		fromMonth: monthField(form, 'fromMonth'),
		ratePct: text(form, 'ratePct'),
		payment: text(form, 'payment'),
		loaded: text(form, 'loaded')
	};
	const errors: FieldErrors = {};
	if (!isMonth(values.fromMonth)) errors.fromMonth = 'Bitte einen Monat wählen.';
	const r = values.ratePct ? parsePct(values.ratePct, 3, 20) : null;
	if (!r) errors.ratePct = 'Bitte den Sollzins eingeben.';
	else if (!r.ok) errors.ratePct = r.error;
	const p = parseEuro(values.payment);
	if (!values.payment) errors.payment = 'Bitte die monatliche Rate eingeben.';
	else if (!p.ok) errors.payment = p.error;
	else if (p.cents <= 0) errors.payment = 'Bitte eine Rate über 0 eingeben.';
	const loadedAt = loaded(errors, values.loaded);
	if (Object.keys(errors).length || !r?.ok || !p.ok) {
		return { values, fields: null, loadedAt, errors };
	}
	return {
		values,
		loadedAt,
		errors,
		fields: { fromMonth: values.fromMonth, rateMilliPct: r.value, paymentCents: p.cents }
	};
}

export interface ActualValues {
	date: string;
	residual: string;
	comment: string;
	loaded: string;
}

export interface ActualFields {
	date: string;
	residualCents: number;
	comment: string;
}

/** Restschuld laut Bank an einem Tag (US-15). */
export function parseActualForm(form: FormData): {
	values: ActualValues;
	fields: ActualFields | null;
	loadedAt: number | null;
	errors: FieldErrors;
} {
	const values: ActualValues = {
		date: text(form, 'date'),
		residual: text(form, 'residual'),
		comment: text(form, 'comment'),
		loaded: text(form, 'loaded')
	};
	const errors: FieldErrors = {};
	if (!isDate(values.date)) errors.date = 'Bitte ein Datum wählen.';
	const r = parseEuro(values.residual);
	if (!values.residual) errors.residual = 'Bitte die Restschuld eingeben.';
	else if (!r.ok) errors.residual = r.error;
	else if (r.cents < 0) errors.residual = 'Die Restschuld kann nicht negativ sein.';
	checkText(errors, 'comment', values.comment, LIMITS.comment);
	const loadedAt = loaded(errors, values.loaded);
	if (Object.keys(errors).length || !r.ok) return { values, fields: null, loadedAt, errors };
	return {
		values,
		loadedAt,
		errors,
		fields: { date: values.date, residualCents: r.cents, comment: values.comment }
	};
}
