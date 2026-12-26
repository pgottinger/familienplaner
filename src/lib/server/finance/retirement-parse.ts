/**
 * Formulare der Rentenrechnung prüfen (Issue #153): Einstellungen mit Personen, Einnahme,
 * zusätzlicher Bedarf, Zuordnung eines Postens und pauschale Abzüge. Wie in `parse.ts` werden
 * Fehler je Feld gesammelt; gespeichert wird nur, wenn alles stimmt.
 */
import { parseEuro } from '../../finance/money.ts';
import { isMonth } from '../../finance/months.ts';
import {
	HOUSINGS,
	INCOME_KIND_LABELS,
	INCOME_KINDS,
	INSURANCES,
	ITEM_MODES,
	isBirthDate,
	itemKey,
	MAX_RATE_MILLI_PCT,
	suggestScenarios,
	type Assumptions,
	type Housing,
	type IncomeKind,
	type Insurance,
	type ItemMode,
	type OuterScenario
} from '../../finance/retirement.ts';
import { isDate, parsePct, type FieldErrors } from './parse.ts';

export const RETIREMENT_LIMITS = { incomes: 30, extras: 50, name: 60, note: 500 } as const;

function text(form: FormData, key: string): string {
	const v = form.get(key);
	return typeof v === 'string' ? v.trim() : '';
}

/** Stand beim Laden des Formulars (Konfliktprüfung); leer = noch nichts gespeichert. */
export function loadedAt(form: FormData, errors: FieldErrors): number | null {
	const value = text(form, 'loaded');
	if (!value) return null;
	const n = Number(value);
	if (!Number.isSafeInteger(n)) {
		errors.form = 'Bitte die Seite neu laden.';
		return null;
	}
	return n;
}

function euro(errors: FieldErrors, key: string, value: string, required = false): number {
	if (!value) {
		if (required) errors[key] = 'Bitte einen Betrag eingeben.';
		return 0;
	}
	const r = parseEuro(value);
	if (!r.ok) errors[key] = r.error;
	else if (r.cents < 0) errors[key] = 'Bitte keinen negativen Betrag.';
	else return r.cents;
	return 0;
}

/** Prozent im Jahr, 0 bis `max`, in Tausendstel Prozent. */
function pct(
	errors: FieldErrors,
	key: string,
	value: string,
	max = MAX_RATE_MILLI_PCT / 1000
): number {
	const r = parsePct(value || '0', 3, max);
	if (!r.ok) {
		errors[key] = r.error;
		return 0;
	}
	return r.value;
}

function whole(errors: FieldErrors, key: string, value: string, min: number, max: number): number {
	const n = Number(value);
	if (!/^\d+$/.test(value) || n < min || n > max) {
		errors[key] = `Bitte eine Zahl von ${min} bis ${max}.`;
		return min;
	}
	return n;
}

function pick<T extends string>(
	errors: FieldErrors,
	key: string,
	options: readonly T[],
	value: string
): T {
	if ((options as readonly string[]).includes(value)) return value as T;
	errors[key] = 'Bitte etwas auswählen.';
	return options[0];
}

// ---------------------------------------------------------------------------
// Einstellungen

export interface RetirementSettingsFields extends Assumptions {
	consume: boolean;
	consumeUntilAge: number;
	pensionConsume: boolean;
	pensionUntilAge: number;
	reserveCents: number;
	housing: Housing;
	maintenanceCents: number;
	rentCents: number;
	rentGrowthMilliPct: number;
	/** Annahmen neben dem mittleren Szenario (das sind die Werte aus {@link Assumptions}). */
	scenarios: Record<OuterScenario, Assumptions>;
}

export interface RetirementPersonFields {
	personId: string;
	birthDate: string;
	retireAgeMonths: number;
	insurance: Insurance;
	insuranceCents: number;
	insuranceSubsidyCents: number;
	insuranceGrowthMilliPct: number;
	salaryCents: number | null;
}

const SETTING_KEYS = [
	'consume',
	'consumeUntilAge',
	'pensionConsume',
	'pensionUntilAge',
	'reserve',
	'housing',
	'maintenance',
	'rent',
	'rentGrowth',
	'inflation',
	'pensionGrowth',
	'returnBefore',
	'returnAfter',
	'inflationCautious',
	'pensionGrowthCautious',
	'returnBeforeCautious',
	'returnAfterCautious',
	'inflationOptimistic',
	'pensionGrowthOptimistic',
	'returnBeforeOptimistic',
	'returnAfterOptimistic'
] as const;
const PERSON_KEYS = [
	'birthDate',
	'retireYears',
	'retireMonths',
	'insurance',
	'insuranceAmount',
	'insuranceSubsidy',
	'insuranceGrowth',
	'salary'
] as const;

export type SettingKey = (typeof SETTING_KEYS)[number];
export type PersonKey = (typeof PERSON_KEYS)[number];
export type PersonValues = Record<PersonKey, string>;

/**
 * Annahmen für „vorsichtig“ und „optimistisch“; ein leeres Feld übernimmt den Vorschlag. Die
 * Renditen müssen zur Reihenfolge der Szenarien passen, sonst wäre die Spanne sinnlos.
 */
function parseScenarios(
	errors: FieldErrors,
	values: Record<SettingKey, string>,
	middle: Assumptions
): Record<OuterScenario, Assumptions> {
	const suggested = suggestScenarios(middle);
	const read = (suffix: 'Cautious' | 'Optimistic', s: Assumptions): Assumptions => {
		const rate = (key: SettingKey, fallback: number) =>
			values[key] ? pct(errors, key, values[key]) : fallback;
		const yearly = (key: SettingKey, fallback: number, mid: number) => {
			const v = rate(key, fallback);
			if (!errors[key] && (suffix === 'Cautious' ? v > mid : v < mid)) {
				errors[key] =
					suffix === 'Cautious'
						? 'Die Rendite „vorsichtig“ darf nicht über „mittel“ liegen.'
						: 'Die Rendite „optimistisch“ darf nicht unter „mittel“ liegen.';
			}
			return v;
		};
		return {
			inflationMilliPct: rate(`inflation${suffix}`, s.inflationMilliPct),
			pensionGrowthMilliPct: rate(`pensionGrowth${suffix}`, s.pensionGrowthMilliPct),
			returnBeforeMilliPct: yearly(
				`returnBefore${suffix}`,
				s.returnBeforeMilliPct,
				middle.returnBeforeMilliPct
			),
			returnAfterMilliPct: yearly(
				`returnAfter${suffix}`,
				s.returnAfterMilliPct,
				middle.returnAfterMilliPct
			)
		};
	};
	return {
		cautious: read('Cautious', suggested.cautious),
		optimistic: read('Optimistic', suggested.optimistic)
	};
}

/**
 * Einstellungen (R-1 bis R-4). Felder je Person heißen `<Feld>-<Personen-ID>`; ohne
 * Geburtsdatum zählt die Person nicht mit. Mindestens eine Person ist nötig.
 */
export function parseRetirementSettings(form: FormData, personIds: string[]) {
	const errors: FieldErrors = {};
	const values = Object.fromEntries(SETTING_KEYS.map((k) => [k, text(form, k)])) as Record<
		SettingKey,
		string
	>;
	const persons: Record<string, PersonValues> = Object.fromEntries(
		personIds.map((id) => [
			id,
			Object.fromEntries(PERSON_KEYS.map((k) => [k, text(form, `${k}-${id}`)])) as PersonValues
		])
	);
	const loaded = loadedAt(form, errors);
	// Ausgeblendete Felder (z. B. Miete beim Eigenheim) blockieren das Speichern nicht.
	const hidden: FieldErrors = {};
	const consume = pick(errors, 'consume', ['yes', 'no'] as const, values.consume) === 'yes';
	const pensionConsume =
		pick(errors, 'pensionConsume', ['yes', 'no'] as const, values.pensionConsume) === 'yes';
	const housing = pick(errors, 'housing', HOUSINGS, values.housing);
	const middle: Assumptions = {
		inflationMilliPct: pct(errors, 'inflation', values.inflation),
		pensionGrowthMilliPct: pct(errors, 'pensionGrowth', values.pensionGrowth),
		returnBeforeMilliPct: pct(errors, 'returnBefore', values.returnBefore),
		returnAfterMilliPct: pct(errors, 'returnAfter', values.returnAfter)
	};
	const settings: RetirementSettingsFields = {
		consume,
		consumeUntilAge: whole(
			consume ? errors : hidden,
			'consumeUntilAge',
			values.consumeUntilAge || '95',
			75,
			110
		),
		pensionConsume,
		pensionUntilAge: whole(
			pensionConsume ? errors : hidden,
			'pensionUntilAge',
			values.pensionUntilAge || '95',
			75,
			110
		),
		reserveCents: euro(errors, 'reserve', values.reserve),
		housing,
		maintenanceCents: euro(housing === 'rent' ? hidden : errors, 'maintenance', values.maintenance),
		rentCents: euro(housing === 'rent' ? errors : hidden, 'rent', values.rent),
		rentGrowthMilliPct: pct(housing === 'rent' ? errors : hidden, 'rentGrowth', values.rentGrowth),
		...middle,
		scenarios: parseScenarios(errors, values, middle)
	};
	const personFields: RetirementPersonFields[] = [];
	for (const id of personIds) {
		const v = persons[id];
		if (!v.birthDate) continue;
		const k = (key: PersonKey) => `${key}-${id}`;
		if (!isBirthDate(v.birthDate)) {
			errors[k('birthDate')] = 'Bitte ein Geburtsdatum von 1930 bis 2004.';
		}
		const years = whole(errors, k('retireYears'), v.retireYears, 55, 75);
		const months = whole(errors, k('retireMonths'), v.retireMonths || '0', 0, 11);
		const insurance = pick(errors, k('insurance'), INSURANCES, v.insurance);
		const isPrivate = insurance === 'private';
		personFields.push({
			personId: id,
			birthDate: v.birthDate,
			retireAgeMonths: years * 12 + months,
			insurance,
			insuranceCents: isPrivate ? euro(errors, k('insuranceAmount'), v.insuranceAmount, true) : 0,
			insuranceSubsidyCents: isPrivate
				? euro(errors, k('insuranceSubsidy'), v.insuranceSubsidy)
				: 0,
			insuranceGrowthMilliPct: isPrivate
				? pct(errors, k('insuranceGrowth'), v.insuranceGrowth)
				: 4000,
			salaryCents: v.salary ? euro(errors, k('salary'), v.salary) : null
		});
	}
	if (!personFields.length) {
		errors.form ??= 'Bitte für mindestens eine Person das Geburtsdatum eintragen.';
	}
	const ok = !Object.keys(errors).length;
	return {
		values,
		persons,
		errors,
		loaded,
		fields: ok ? { settings, persons: personFields } : null
	};
}

// ---------------------------------------------------------------------------
// Einnahmen

export interface RetirementIncomeFields {
	personId: string;
	kind: IncomeKind;
	name: string;
	amountCents: number;
	reachedCents: number | null;
	statedOn: string | null;
	valueBasis: 'today' | 'start';
	payout: 'monthly' | 'once';
	fromMonth: string | null;
	growthMilliPct: number;
	note: string;
}

const INCOME_KEYS = [
	'personId',
	'kind',
	'name',
	'amount',
	'reached',
	'statedOn',
	'valueBasis',
	'payout',
	'fromMonth',
	'growth',
	'note'
] as const;
export type IncomeValues = Record<(typeof INCOME_KEYS)[number], string>;

/** Einnahme prüfen; die gesetzliche Rente hat eigene Felder (Anwartschaft, Tag des Briefs). */
export function parseRetirementIncome(form: FormData, personIds: string[]) {
	const errors: FieldErrors = {};
	const values = Object.fromEntries(INCOME_KEYS.map((k) => [k, text(form, k)])) as IncomeValues;
	const loaded = loadedAt(form, errors);
	const kind = pick(errors, 'kind', INCOME_KINDS, values.kind);
	if (!personIds.includes(values.personId)) errors.personId = 'Bitte eine Person wählen.';
	const statutory = kind === 'statutory';
	const name = statutory ? INCOME_KIND_LABELS.statutory : values.name || INCOME_KIND_LABELS[kind];
	if (name.length > RETIREMENT_LIMITS.name) {
		errors.name = `Höchstens ${RETIREMENT_LIMITS.name} Zeichen.`;
	}
	if (values.note.length > RETIREMENT_LIMITS.note) {
		errors.note = `Höchstens ${RETIREMENT_LIMITS.note} Zeichen.`;
	}
	const amountCents = euro(errors, 'amount', values.amount, true);
	if (!errors.amount && amountCents === 0) errors.amount = 'Bitte einen Betrag über 0 eingeben.';
	const reachedCents = statutory ? euro(errors, 'reached', values.reached, true) : null;
	if (reachedCents !== null && !errors.reached && !errors.amount && reachedCents > amountCents) {
		errors.reached = 'Bisher erreicht ist nie höher als die Rente bei weiteren Beiträgen.';
	}
	if (values.statedOn && !isDate(values.statedOn)) errors.statedOn = 'Bitte ein Datum wählen.';
	else if (statutory && !values.statedOn) errors.statedOn = 'Bitte das Datum des Briefs eintragen.';
	if (!statutory && values.fromMonth && !isMonth(values.fromMonth)) {
		errors.fromMonth = 'Bitte einen Monat wie 2049-04 eingeben.';
	}
	const fields: RetirementIncomeFields = {
		personId: values.personId,
		kind,
		name,
		amountCents,
		reachedCents,
		statedOn: values.statedOn || null,
		valueBasis: statutory
			? 'today'
			: pick(errors, 'valueBasis', ['start', 'today'] as const, values.valueBasis),
		payout: statutory
			? 'monthly'
			: pick(errors, 'payout', ['monthly', 'once'] as const, values.payout),
		fromMonth: statutory ? null : values.fromMonth || null,
		growthMilliPct: statutory ? 0 : pct(errors, 'growth', values.growth),
		note: values.note
	};
	return { values, errors, loaded, fields: Object.keys(errors).length ? null : fields };
}

// ---------------------------------------------------------------------------
// Bedarf

/** Zuordnung eines Postens; der Betrag ist nur bei „anderer Betrag“ nötig. */
export function parseItemRule(form: FormData): {
	key: string;
	fields: { mode: ItemMode; amountCents: number | null } | null;
	error: string;
	amount: string;
} {
	const errors: FieldErrors = {};
	const key = itemKey(text(form, 'key'));
	const amount = text(form, 'amount');
	const mode = pick(errors, 'mode', ITEM_MODES, text(form, 'mode'));
	const amountCents = mode === 'amount' ? euro(errors, 'amount', amount, true) : null;
	const error = errors.mode ?? errors.amount ?? '';
	return { key, amount, error, fields: error || !key ? null : { mode, amountCents } };
}

export function parseRetirementExtra(form: FormData) {
	const errors: FieldErrors = {};
	const values = { name: text(form, 'name'), amount: text(form, 'amount') };
	if (!values.name) errors.name = 'Bitte einen Namen eingeben.';
	else if (values.name.length > RETIREMENT_LIMITS.name) {
		errors.name = `Höchstens ${RETIREMENT_LIMITS.name} Zeichen.`;
	}
	const amountCents = euro(errors, 'amount', values.amount, true);
	return {
		values,
		errors,
		fields: Object.keys(errors).length ? null : { name: values.name, amountCents }
	};
}

// ---------------------------------------------------------------------------
// Pauschale Abzüge

export const DEDUCTION_KEYS = ['statutory', 'company', 'private', 'pension', 'assets'] as const;
export type DeductionKey = (typeof DEDUCTION_KEYS)[number];

export function parseDeductions(form: FormData) {
	const errors: FieldErrors = {};
	const values = {} as Record<DeductionKey, string>;
	const fields = {} as Record<DeductionKey, number>;
	for (const key of DEDUCTION_KEYS) {
		values[key] = text(form, key);
		const r = parsePct(values[key] || '0', 2, 60);
		if (r.ok) fields[key] = r.value;
		else errors[key] = r.error;
	}
	const loaded = loadedAt(form, errors);
	return { values, errors, loaded, fields: Object.keys(errors).length ? null : fields };
}
