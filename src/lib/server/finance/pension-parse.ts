/**
 * Formulare der geförderten Altersvorsorge prüfen (Issue #114, Stufe 4): Fördermodell,
 * Fassung mit Parametern (US-16), Vertrag (US-17, US-18) und Beitragsjahr. Wie in `parse.ts`
 * werden Fehler je Feld gesammelt; gespeichert wird nur, wenn alles stimmt.
 */
import { parseEuro } from '../../finance/money.ts';
import { MAX_YEAR, MIN_YEAR } from '../../finance/months.ts';
import { MAX_TIERS, parseSubsidyParams, type SubsidyParams } from '../../finance/subsidy.ts';
import { LIMITS, isDate, parsePct, type FieldErrors } from './parse.ts';

export const PENSION_LIMITS = {
	models: 20,
	rulesPerModel: 20,
	modelName: 60,
	source: 500,
	children: 10
} as const;

function text(form: FormData, key: string): string {
	const v = form.get(key);
	return typeof v === 'string' ? v.trim() : '';
}

function texts(form: FormData, key: string): string[] {
	return form.getAll(key).map((v) => (typeof v === 'string' ? v.trim() : ''));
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

/** Jahr `YYYY` im erlaubten Bereich, sonst Fehler am Feld. */
function yearOf(
	errors: FieldErrors,
	key: string,
	value: string,
	{ required = false, min = MIN_YEAR, max = MAX_YEAR } = {}
): number | null {
	if (!value) {
		if (required) errors[key] = 'Bitte ein Jahr eingeben.';
		return null;
	}
	const n = Number(value);
	if (!/^\d{4}$/.test(value) || n < min || n > max) {
		errors[key] = `Bitte ein Jahr von ${min} bis ${max}.`;
		return null;
	}
	return n;
}

/** Betrag ≥ 0 oder null bei leerem Feld. */
function euroOrNull(errors: FieldErrors, key: string, value: string): number | null {
	if (!value) return null;
	const r = parseEuro(value);
	if (!r.ok) {
		errors[key] = r.error;
		return null;
	}
	if (r.cents < 0) {
		errors[key] = 'Bitte keinen negativen Betrag.';
		return null;
	}
	return r.cents;
}

/** Anteil in Prozent (bis zwei Nachkommastellen) als Hundertstel Prozent, 0–100 %. */
function shareOrNull(errors: FieldErrors, key: string, value: string): number | null {
	if (!value) return null;
	const r = parsePct(value, 2, 100);
	if (!r.ok) {
		errors[key] = r.error;
		return null;
	}
	return r.value;
}

function ageOrNull(errors: FieldErrors, key: string, value: string): number | null {
	if (!value) return null;
	const n = Number(value);
	if (!/^\d{1,3}$/.test(value) || n > 120) {
		errors[key] = 'Bitte ein Alter von 0 bis 120.';
		return null;
	}
	return n;
}

// ---------------------------------------------------------------------------
// Fördermodell

export interface ModelFields {
	name: string;
	description: string;
}

export function parseModelForm(form: FormData): {
	values: { name: string; description: string; loaded: string };
	fields: ModelFields | null;
	loadedAt: number | null;
	errors: FieldErrors;
} {
	const values = {
		name: text(form, 'name'),
		description: text(form, 'description'),
		loaded: text(form, 'loaded')
	};
	const errors: FieldErrors = {};
	if (!values.name) errors.name = 'Bitte ausfüllen.';
	else if (values.name.length > PENSION_LIMITS.modelName) {
		errors.name = `Höchstens ${PENSION_LIMITS.modelName} Zeichen.`;
	}
	if (values.description.length > LIMITS.description) {
		errors.description = `Höchstens ${LIMITS.description} Zeichen.`;
	}
	const loadedAt = loaded(errors, values.loaded);
	return {
		values,
		loadedAt,
		errors,
		fields: Object.keys(errors).length
			? null
			: { name: values.name, description: values.description }
	};
}

// ---------------------------------------------------------------------------
// Fassung (US-16, Bild 9)

export interface RuleValues {
	fromYear: string;
	source: string;
	checkedOn: string;
	note: string;
	/** Stufen der Grundzulage: „bis Betrag“ und „Anteil in %“, leere Zeilen zählen nicht. */
	tierUpto: string[];
	tierShare: string[];
	baseFixed: string;
	baseMax: string;
	/** `none`, `share` oder `fixed`. */
	childMode: string;
	childShare: string;
	childFixed: string;
	childBeforeYear: string;
	childBeforeCents: string;
	childMax: string;
	/** `none`, `fixed` oder `income`. */
	minMode: string;
	minFixed: string;
	minIncomeShare: string;
	minCap: string;
	minFloor: string;
	minProportional: boolean;
	starterCents: string;
	starterAge: string;
	eligibleMax: string;
	stateCents: string;
	stateFromAge: string;
	stateBelowAge: string;
	stateFromBirthYear: string;
	loaded: string;
}

export interface RuleFields {
	fromYear: number;
	params: SubsidyParams;
	source: string;
	checkedOn: string | null;
	note: string;
}

const pctText = (bp: number) => {
	const whole = Math.floor(bp / 100);
	const rest = bp % 100;
	return rest ? `${whole},${String(rest).padStart(2, '0').replace(/0$/, '')}` : String(whole);
};
const euroText = (cents: number | undefined) =>
	cents === undefined
		? ''
		: `${Math.floor(cents / 100)}${cents % 100 ? `,${String(cents % 100).padStart(2, '0')}` : ''}`;
const num = (n: number | undefined) => (n === undefined ? '' : String(n));

/** Formularwerte aus einer gespeicherten Fassung (Bearbeiten, neue Fassung als Kopie). */
export function ruleValues(
	rule: {
		fromYear: number;
		params: SubsidyParams;
		source: string;
		checkedOn: string | null;
		note: string;
	},
	loadedAt: number | null = null
): RuleValues {
	const p = rule.params;
	const tiers = p.base?.tiers ?? [];
	const c = p.child;
	const m = p.minOwn;
	return {
		fromYear: String(rule.fromYear),
		source: rule.source,
		checkedOn: rule.checkedOn ?? '',
		note: rule.note,
		tierUpto: tiers.map((t) => euroText(t.uptoCents)),
		tierShare: tiers.map((t) => pctText(t.shareBp)),
		baseFixed: euroText(p.base?.fixedCents),
		baseMax: euroText(p.base?.maxCents),
		childMode: !c ? 'none' : c.fixedCents !== undefined ? 'fixed' : 'share',
		childShare: c?.shareBp === undefined ? '' : pctText(c.shareBp),
		childFixed: euroText(c?.fixedCents),
		childBeforeYear: num(c?.fixedBefore?.year),
		childBeforeCents: euroText(c?.fixedBefore?.cents),
		childMax: euroText(c?.maxCents),
		minMode: !m
			? 'none'
			: m.incomeShareBp !== undefined
				? 'income'
				: m.fixedCents !== undefined
					? 'fixed'
					: 'none',
		minFixed: euroText(m?.fixedCents),
		minIncomeShare: m?.incomeShareBp === undefined ? '' : pctText(m.incomeShareBp),
		minCap: euroText(m?.capInclSubsidyCents),
		minFloor: euroText(m?.floorCents),
		minProportional: !!m?.proportional,
		starterCents: euroText(p.starterBonus?.cents),
		starterAge: num(p.starterBonus?.ageBelow),
		eligibleMax: euroText(p.eligibleMaxCents),
		stateCents: euroText(p.monthlyState?.cents),
		stateFromAge: num(p.monthlyState?.fromAge),
		stateBelowAge: num(p.monthlyState?.belowAge),
		stateFromBirthYear: num(p.monthlyState?.fromBirthYear),
		loaded: loadedAt === null ? '' : String(loadedAt)
	};
}

export function emptyRuleValues(fromYear: number): RuleValues {
	return ruleValues({ fromYear, params: {}, source: '', checkedOn: null, note: '' });
}

export function readRuleValues(form: FormData): RuleValues {
	return {
		fromYear: text(form, 'fromYear'),
		source: text(form, 'source'),
		checkedOn: text(form, 'checkedOn'),
		note: text(form, 'note'),
		tierUpto: texts(form, 'tierUpto'),
		tierShare: texts(form, 'tierShare'),
		baseFixed: text(form, 'baseFixed'),
		baseMax: text(form, 'baseMax'),
		childMode: text(form, 'childMode') || 'none',
		childShare: text(form, 'childShare'),
		childFixed: text(form, 'childFixed'),
		childBeforeYear: text(form, 'childBeforeYear'),
		childBeforeCents: text(form, 'childBeforeCents'),
		childMax: text(form, 'childMax'),
		minMode: text(form, 'minMode') || 'none',
		minFixed: text(form, 'minFixed'),
		minIncomeShare: text(form, 'minIncomeShare'),
		minCap: text(form, 'minCap'),
		minFloor: text(form, 'minFloor'),
		minProportional: form.get('minProportional') === 'on',
		starterCents: text(form, 'starterCents'),
		starterAge: text(form, 'starterAge'),
		eligibleMax: text(form, 'eligibleMax'),
		stateCents: text(form, 'stateCents'),
		stateFromAge: text(form, 'stateFromAge'),
		stateBelowAge: text(form, 'stateBelowAge'),
		stateFromBirthYear: text(form, 'stateFromBirthYear'),
		loaded: text(form, 'loaded')
	};
}

/** Fassung aus dem Formular; die Parameter laufen am Ende durch `parseSubsidyParams`. */
export function parseRuleForm(form: FormData): {
	values: RuleValues;
	fields: RuleFields | null;
	loadedAt: number | null;
	errors: FieldErrors;
} {
	const v = readRuleValues(form);
	const errors: FieldErrors = {};
	const fromYear = yearOf(errors, 'fromYear', v.fromYear, { required: true });
	if (!v.source)
		errors.source = 'Bitte die Quelle angeben, damit jede Zahl nachvollziehbar bleibt.';
	else if (v.source.length > PENSION_LIMITS.source) {
		errors.source = `Höchstens ${PENSION_LIMITS.source} Zeichen.`;
	}
	if (v.checkedOn && !isDate(v.checkedOn)) errors.checkedOn = 'Bitte ein Datum wählen.';
	if (v.note.length > LIMITS.description) errors.note = `Höchstens ${LIMITS.description} Zeichen.`;

	const params: SubsidyParams = {};

	// Grundzulage
	const rows = v.tierUpto
		.map((upto, i) => ({ upto, share: v.tierShare[i] ?? '' }))
		.filter((r) => r.upto || r.share);
	if (rows.length > MAX_TIERS) errors.tiers = `Höchstens ${MAX_TIERS} Stufen.`;
	const tiers = rows.map((r) => {
		const upto = euroOrNull(errors, 'tiers', r.upto);
		const share = shareOrNull(errors, 'tiers', r.share);
		if ((upto === null || share === null) && !errors.tiers) {
			errors.tiers = 'Je Stufe bitte Betrag und Anteil eingeben.';
		}
		return { uptoCents: upto ?? 0, shareBp: share ?? 0 };
	});
	if (!errors.tiers && tiers.some((t) => t.uptoCents <= 0)) {
		errors.tiers = 'Bitte Beträge über 0 eingeben.';
	}
	if (!errors.tiers && tiers.some((t, i) => i > 0 && t.uptoCents <= tiers[i - 1].uptoCents)) {
		errors.tiers = 'Stufen bitte mit steigenden Beträgen.';
	}
	const baseFixed = euroOrNull(errors, 'baseFixed', v.baseFixed);
	const baseMax = euroOrNull(errors, 'baseMax', v.baseMax);
	if (tiers.length || baseFixed !== null || baseMax !== null) {
		params.base = {
			...(tiers.length ? { tiers } : {}),
			...(baseFixed !== null ? { fixedCents: baseFixed } : {}),
			...(baseMax !== null ? { maxCents: baseMax } : {})
		};
	}

	// Kinderzulage
	if (v.childMode === 'share' || v.childMode === 'fixed') {
		const max = euroOrNull(errors, 'childMax', v.childMax);
		if (v.childMode === 'share') {
			const share = shareOrNull(errors, 'childShare', v.childShare);
			if (share === null && !errors.childShare) errors.childShare = 'Bitte den Anteil eingeben.';
			params.child = { shareBp: share ?? 0, ...(max !== null ? { maxCents: max } : {}) };
		} else {
			const fixed = euroOrNull(errors, 'childFixed', v.childFixed);
			if (fixed === null && !errors.childFixed) errors.childFixed = 'Bitte den Betrag eingeben.';
			const beforeYear = yearOf(errors, 'childBeforeYear', v.childBeforeYear, { min: 1900 });
			const beforeCents = euroOrNull(errors, 'childBeforeCents', v.childBeforeCents);
			if ((beforeYear === null) !== (beforeCents === null) && !errors.childBeforeYear) {
				errors.childBeforeYear = 'Bitte Jahrgang und Betrag angeben (oder beides leer lassen).';
			}
			params.child = {
				fixedCents: fixed ?? 0,
				...(beforeYear !== null && beforeCents !== null
					? { fixedBefore: { year: beforeYear, cents: beforeCents } }
					: {}),
				...(max !== null ? { maxCents: max } : {})
			};
		}
	} else if (v.childMode !== 'none') {
		errors.childMode = 'Bitte wählen.';
	}

	// Mindesteigenbeitrag
	if (v.minMode === 'fixed') {
		const fixed = euroOrNull(errors, 'minFixed', v.minFixed);
		if (fixed === null && !errors.minFixed) errors.minFixed = 'Bitte den Betrag eingeben.';
		params.minOwn = {
			fixedCents: fixed ?? 0,
			...(v.minProportional ? { proportional: true } : {})
		};
	} else if (v.minMode === 'income') {
		const share = shareOrNull(errors, 'minIncomeShare', v.minIncomeShare);
		if (share === null && !errors.minIncomeShare) {
			errors.minIncomeShare = 'Bitte den Anteil eingeben.';
		}
		const cap = euroOrNull(errors, 'minCap', v.minCap);
		const floor = euroOrNull(errors, 'minFloor', v.minFloor);
		params.minOwn = {
			incomeShareBp: share ?? 0,
			...(cap !== null ? { capInclSubsidyCents: cap } : {}),
			...(floor !== null ? { floorCents: floor } : {}),
			...(v.minProportional ? { proportional: true } : {})
		};
	} else if (v.minMode !== 'none') {
		errors.minMode = 'Bitte wählen.';
	}

	// Einmalbonus
	const starter = euroOrNull(errors, 'starterCents', v.starterCents);
	const starterAge = ageOrNull(errors, 'starterAge', v.starterAge);
	if (starter !== null || starterAge !== null) {
		if (starter === null || starterAge === null) {
			errors.starterCents ??= 'Bitte Betrag und Alter angeben (oder beides leer lassen).';
		} else params.starterBonus = { cents: starter, ageBelow: starterAge };
	}

	const eligibleMax = euroOrNull(errors, 'eligibleMax', v.eligibleMax);
	if (eligibleMax !== null) params.eligibleMaxCents = eligibleMax;

	// Staatliche Einzahlung (Frühstart-Rente)
	const anyState = [v.stateCents, v.stateFromAge, v.stateBelowAge, v.stateFromBirthYear].some(
		Boolean
	);
	if (anyState) {
		const cents = euroOrNull(errors, 'stateCents', v.stateCents);
		const fromAge = ageOrNull(errors, 'stateFromAge', v.stateFromAge);
		const belowAge = ageOrNull(errors, 'stateBelowAge', v.stateBelowAge);
		const birthYear = yearOf(errors, 'stateFromBirthYear', v.stateFromBirthYear, { min: 1900 });
		if (cents === null || fromAge === null || belowAge === null || birthYear === null) {
			errors.stateCents ??= 'Bitte Betrag, Alter von/bis und Jahrgang angeben.';
		} else if (belowAge <= fromAge) {
			errors.stateBelowAge = 'Das Ende liegt vor dem Beginn.';
		} else {
			params.monthlyState = { cents, fromAge, belowAge, fromBirthYear: birthYear };
		}
	}

	const loadedAt = loaded(errors, v.loaded);
	if (Object.keys(errors).length || fromYear === null) {
		return { values: v, fields: null, loadedAt, errors };
	}
	// Zweite Prüfung wie beim Lesen aus der Datenbank (gleiche Regeln an einer Stelle).
	const checked = parseSubsidyParams(params);
	if (!checked.ok) return { values: v, fields: null, loadedAt, errors: { form: checked.error } };
	return {
		values: v,
		loadedAt,
		errors,
		fields: {
			fromYear,
			params: checked.params,
			source: v.source,
			checkedOn: v.checkedOn || null,
			note: v.note
		}
	};
}

// ---------------------------------------------------------------------------
// Vertrag (US-17, US-18)

export interface PensionValues {
	modelId: string;
	beneficiaryPersonId: string;
	birthDate: string;
	fromYear: string;
	childPerson: string[];
	childBirthYear: string[];
	childUntil: string[];
	loaded: string;
}

export interface PensionChildFields {
	personId: string;
	name: string;
	birthYear: number;
	untilYear: number | null;
}

export interface PensionFields {
	modelId: string;
	beneficiaryPersonId: string | null;
	birthDate: string | null;
	fromYear: number;
	children: PensionChildFields[];
}

const BIRTH_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Geburtsdatum `YYYY-MM-DD` zwischen 1900 und 2100 (auch vor 1990, anders als `isDate`). */
export function isBirthDate(value: string): boolean {
	const m = BIRTH_RE.exec(value);
	if (!m) return false;
	const y = Number(m[1]);
	const mo = Number(m[2]);
	const d = Number(m[3]);
	if (y < 1900 || y > MAX_YEAR || mo < 1 || mo > 12) return false;
	return d >= 1 && d <= new Date(Date.UTC(y, mo, 0)).getUTCDate();
}

/**
 * Vertrag aus dem Formular. `modelIds` sind die vorhandenen Fördermodelle, `persons` die
 * Personen der App (Name wird beim Kind kopiert).
 */
export function parsePensionForm(
	form: FormData,
	modelIds: string[],
	persons: { id: string; name: string }[]
): {
	values: PensionValues;
	fields: PensionFields | null;
	loadedAt: number | null;
	errors: FieldErrors;
} {
	const values: PensionValues = {
		modelId: text(form, 'modelId'),
		beneficiaryPersonId: text(form, 'beneficiaryPersonId'),
		birthDate: text(form, 'birthDate'),
		fromYear: text(form, 'fromYear'),
		childPerson: texts(form, 'childPerson'),
		childBirthYear: texts(form, 'childBirthYear'),
		childUntil: texts(form, 'childUntil'),
		loaded: text(form, 'loaded')
	};
	const errors: FieldErrors = {};
	if (!modelIds.includes(values.modelId)) errors.modelId = 'Bitte ein Fördermodell wählen.';
	const byId = new Map(persons.map((p) => [p.id, p.name]));
	if (values.beneficiaryPersonId && !byId.has(values.beneficiaryPersonId)) {
		errors.beneficiaryPersonId = 'Bitte eine Person wählen.';
	}
	if (values.birthDate && !isBirthDate(values.birthDate)) {
		errors.birthDate = 'Bitte ein Datum wählen.';
	}
	const fromYear = yearOf(errors, 'fromYear', values.fromYear, { required: true });

	const children: PensionChildFields[] = [];
	const rows = values.childPerson
		.map((personId, i) => ({
			personId,
			birthYear: values.childBirthYear[i] ?? '',
			until: values.childUntil[i] ?? ''
		}))
		.filter((r) => r.personId || r.birthYear || r.until);
	if (rows.length > PENSION_LIMITS.children) {
		errors.children = `Höchstens ${PENSION_LIMITS.children} Kinder.`;
	}
	for (const r of rows) {
		if (errors.children) break;
		const name = byId.get(r.personId);
		if (!name) {
			errors.children = 'Bitte je Kind eine Person wählen.';
			break;
		}
		if (children.some((c) => c.personId === r.personId)) {
			errors.children = `${name} steht doppelt in der Liste.`;
			break;
		}
		const sub: FieldErrors = {};
		const birthYear = yearOf(sub, 'y', r.birthYear, { required: true, min: 1900 });
		const until = yearOf(sub, 'u', r.until, { min: 1900 });
		if (birthYear === null) {
			errors.children = `${name}: bitte das Geburtsjahr eingeben (1900 bis ${MAX_YEAR}).`;
			break;
		}
		if (sub.u) {
			errors.children = `${name}: ${sub.u}`;
			break;
		}
		if (until !== null && until < birthYear) {
			errors.children = `${name}: Das letzte Jahr liegt vor dem Geburtsjahr.`;
			break;
		}
		children.push({ personId: r.personId, name, birthYear, untilYear: until });
	}
	const loadedAt = loaded(errors, values.loaded);
	if (Object.keys(errors).length || fromYear === null) {
		return { values, fields: null, loadedAt, errors };
	}
	return {
		values,
		loadedAt,
		errors,
		fields: {
			modelId: values.modelId,
			beneficiaryPersonId: values.beneficiaryPersonId || null,
			birthDate: values.birthDate || null,
			fromYear,
			children
		}
	};
}

// ---------------------------------------------------------------------------
// Beitragsjahr (US-17)

export interface PensionYearValues {
	own: string;
	minOwn: string;
	received: string;
	receivedOn: string;
	taxBenefit: string;
	comment: string;
	loaded: string;
}

export interface PensionYearFields {
	ownContributionCents: number | null;
	minContributionCents: number | null;
	receivedCents: number | null;
	receivedOn: string | null;
	taxBenefitCents: number | null;
	comment: string;
}

export function parsePensionYearForm(form: FormData): {
	values: PensionYearValues;
	fields: PensionYearFields | null;
	loadedAt: number | null;
	errors: FieldErrors;
} {
	const values: PensionYearValues = {
		own: text(form, 'own'),
		minOwn: text(form, 'minOwn'),
		received: text(form, 'received'),
		receivedOn: text(form, 'receivedOn'),
		taxBenefit: text(form, 'taxBenefit'),
		comment: text(form, 'comment'),
		loaded: text(form, 'loaded')
	};
	const errors: FieldErrors = {};
	const own = euroOrNull(errors, 'own', values.own);
	const minOwn = euroOrNull(errors, 'minOwn', values.minOwn);
	const received = euroOrNull(errors, 'received', values.received);
	const tax = euroOrNull(errors, 'taxBenefit', values.taxBenefit);
	if (values.receivedOn && !isDate(values.receivedOn))
		errors.receivedOn = 'Bitte ein Datum wählen.';
	if (values.receivedOn && !values.received && !errors.receivedOn) {
		errors.received = 'Zum Datum bitte den Betrag eintragen.';
	}
	if (values.comment.length > LIMITS.comment)
		errors.comment = `Höchstens ${LIMITS.comment} Zeichen.`;
	const loadedAt = loaded(errors, values.loaded);
	if (Object.keys(errors).length) return { values, fields: null, loadedAt, errors };
	return {
		values,
		loadedAt,
		errors,
		fields: {
			ownContributionCents: own,
			minContributionCents: minOwn,
			receivedCents: received,
			receivedOn: values.receivedOn || null,
			taxBenefitCents: tax,
			comment: values.comment
		}
	};
}
