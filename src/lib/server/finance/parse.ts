/**
 * Eingaben des Finanzbereichs prüfen (Issue #114, Kommentar 3 „Validierung“): Beträge
 * über `parseEuro` (±10 Mio. €), Monate `YYYY-MM` zwischen 1990 und 2100, Textlängen,
 * feste Werte und IDs als UUID. Fehler werden je Feld gesammelt; nichts wird gespeichert,
 * solange ein Feld falsch ist.
 */
import { parseEuro } from '../../finance/money.ts';
import { isMonth, maskOf, ALL_MONTHS } from '../../finance/months.ts';
import {
	ITEM_KINDS,
	STAGES,
	legsError,
	type Basis,
	type ItemKind,
	type Leg,
	type Stage
} from '../../finance/plan.ts';
import { ACCOUNT_KINDS, type AccountKind } from '../../finance/accounts.ts';

export type FieldErrors = Record<string, string>;

export const LIMITS = {
	accounts: 50,
	categories: 30,
	versions: 30,
	itemsPerVersion: 300,
	targetsPerTransfer: 10,
	accountName: 40,
	bank: 40,
	categoryName: 40,
	versionName: 40,
	itemName: 60,
	description: 1000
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

function day(errors: FieldErrors, key: string, value: string, required: boolean): number | null {
	if (!value) {
		if (required) errors[key] = 'Bitte einen Tag wählen.';
		return null;
	}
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
	description: string;
	isMain: boolean;
	liquidity: boolean;
	cycleStartDay: string;
	startBalance: string;
	buffer: string;
}

export interface AccountFields {
	name: string;
	kind: AccountKind;
	bank: string;
	ownerPersonId: string | null;
	description: string;
	isMain: boolean;
	liquidity: boolean;
	cycleStartDay: number;
	startBalanceCents: number;
	bufferCents: number;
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
		description: text(form, 'description'),
		isMain: form.get('isMain') === 'on',
		liquidity: form.get('liquidity') === 'on',
		cycleStartDay: text(form, 'cycleStartDay'),
		startBalance: text(form, 'startBalance'),
		buffer: text(form, 'buffer')
	};
	const errors: FieldErrors = {};
	checkText(errors, 'name', values.name, LIMITS.accountName, true);
	checkText(errors, 'bank', values.bank, LIMITS.bank);
	checkText(errors, 'description', values.description, LIMITS.description);
	if (!(ACCOUNT_KINDS as readonly string[]).includes(values.kind))
		errors.kind = 'Bitte eine Art wählen.';
	if (values.ownerPersonId && !personIds.includes(values.ownerPersonId)) {
		errors.ownerPersonId = 'Bitte einen Inhaber wählen.';
	}
	const cycleStartDay = day(errors, 'cycleStartDay', values.cycleStartDay || '1', true) ?? 1;
	const start = values.startBalance
		? parseEuro(values.startBalance)
		: { ok: true as const, cents: 0 };
	if (!start.ok) errors.startBalance = start.error;
	const buffer = values.buffer ? parseEuro(values.buffer) : { ok: true as const, cents: 0 };
	if (!buffer.ok) errors.buffer = buffer.error;
	else if (buffer.cents < 0) errors.buffer = 'Der Puffer kann nicht negativ sein.';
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
			bufferCents: buffer.cents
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
		validFrom: text(form, 'validFrom'),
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
	description: string;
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
	description: string;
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
		validFrom: text(form, 'validFrom'),
		validTo: text(form, 'validTo'),
		endUncertain: form.get('endUncertain') === 'on',
		description: text(form, 'description')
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
	accountIds: string[]
): { fields: ItemFields | null; errors: FieldErrors } {
	const errors: FieldErrors = {};
	if (!(ITEM_KINDS as readonly string[]).includes(values.kind))
		errors.kind = 'Bitte eine Art wählen.';
	const kind = values.kind as ItemKind;
	checkText(errors, 'name', values.name, LIMITS.itemName, true);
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

	const bookingDay = day(errors, 'bookingDay', values.bookingDay, false);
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
			description: values.description
		}
	};
}
