/**
 * Regelwerte der Rente speichern (Issue #153, Stufe 3): Fassungen je Jahr mit Quellen und
 * Prüfdatum. Mitgelieferte Fassungen stehen im Code; eine Zeile in der Datenbank ersetzt die
 * Fassung ihres Jahres, Löschen stellt die mitgelieferte wieder her.
 */
import { eq, isNotNull } from 'drizzle-orm';
import { parseEuro } from '../../finance/money.ts';
import {
	BUILT_IN_RULES,
	readRules,
	RULE_FIELDS,
	RULE_GROUPS,
	ruleConflict,
	type RetirementRules,
	type RuleKey,
	type RuleSources
} from '../../finance/retirement-rules.ts';
import { finRetirement, finRetirementRule, person } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { berlinDay } from '../../dates.ts';
import { writeAudit, type Actor } from './audit.ts';
import { isDate, parsePct, type FieldErrors } from './parse.ts';
import { loadedAt } from './retirement-parse.ts';
import type { RetirementDeleted, RetirementResult } from './retirement.ts';
import { personOrNull } from './savings-plans.ts';
import { forgetUndo, peekUndo, rememberUndo } from './undo.ts';

const STALE = 'Inzwischen geändert. Bitte die Seite neu laden und noch einmal versuchen.';
const MAX_SOURCE = 500;
const MAX_NOTE = 1000;
const UNDO_KIND = 'retirement_rule';

export interface RuleVersion {
	fromYear: number;
	rules: RetirementRules;
	sources: RuleSources;
	note: string;
	checkedOn: string | null;
	checkedBy: string | null;
	/** Stand der gespeicherten Zeile; null = mitgeliefert und unverändert. */
	updatedAt: Date | null;
	/** Gespeicherte Werte sind beschädigt; gerechnet wird mit der mitgelieferten Fassung. */
	broken: boolean;
	/** Für dieses Jahr gibt es eine mitgelieferte Fassung. */
	builtIn: boolean;
}

/** Alle Fassungen aufsteigend nach Jahr, gespeicherte vor mitgelieferten. */
export function listRuleVersions(db: Db): RuleVersion[] {
	const versions = new Map<number, RuleVersion>(
		BUILT_IN_RULES.map((b) => [
			b.fromYear,
			{ ...b, checkedOn: null, checkedBy: null, updatedAt: null, broken: false, builtIn: true }
		])
	);
	const rows = db
		.select({ r: finRetirementRule, by: person.name })
		.from(finRetirementRule)
		.leftJoin(person, eq(person.id, finRetirementRule.updatedBy))
		.all();
	for (const { r, by } of rows) {
		const builtIn = versions.get(r.fromYear);
		const own = readRules(r.params);
		versions.set(r.fromYear, {
			fromYear: r.fromYear,
			rules: own ?? builtIn?.rules ?? BUILT_IN_RULES.at(-1)!.rules,
			sources: { pension: r.sourcePension, health: r.sourceHealth, tax: r.sourceTax },
			note: r.note,
			checkedOn: r.checkedOn,
			checkedBy: r.checkedOn ? by : null,
			updatedAt: r.updatedAt,
			broken: !own,
			builtIn: !!builtIn
		});
	}
	return [...versions.values()].sort((a, b) => a.fromYear - b.fromYear);
}

/** Fassung, die in einem Jahr gilt: die neueste bis dahin, sonst die älteste. */
export function ruleVersionFor(versions: RuleVersion[], year: number): RuleVersion {
	return versions.findLast((v) => v.fromYear <= year) ?? versions[0];
}

export interface RuleVersionFields {
	rules: RetirementRules;
	sources: RuleSources;
	note: string;
	checkedOn: string | null;
}

function toRow(f: RuleVersionFields) {
	return {
		params: JSON.stringify(f.rules),
		sourcePension: f.sources.pension,
		sourceHealth: f.sources.health,
		sourceTax: f.sources.tax,
		note: f.note,
		checkedOn: f.checkedOn
	};
}

function audit(
	db: Db,
	actor: Actor,
	action: 'create' | 'update' | 'delete' | 'restore',
	year: number,
	what: string,
	at: Date
) {
	const label = `Rente: Regelwerte ab ${year} ${what}`;
	writeAudit(db, { actor, action, entity: 'retirement', entityId: `rules-${year}`, label, at });
}

/** Erlaubt sind vorhandene Fassungen und eine neue im Jahr nach der letzten. */
export function isRuleYear(versions: RuleVersion[], year: number): boolean {
	return versions.some((v) => v.fromYear === year) || year === versions.at(-1)!.fromYear + 1;
}

/** Fassung eines Jahres anlegen oder ändern; `loaded` wie bei den Einstellungen. */
export function saveRuleVersion(
	db: Db,
	fromYear: number,
	fields: RuleVersionFields,
	loaded: number | null,
	actor: Actor,
	now = new Date()
): RetirementResult {
	return db.transaction((tx): RetirementResult => {
		const versions = listRuleVersions(tx);
		if (!isRuleYear(versions, fromYear)) {
			return { ok: false, error: 'Für dieses Jahr gibt es keine Fassung.' };
		}
		const old = versions.find((v) => v.fromYear === fromYear);
		if ((old?.updatedAt?.getTime() ?? null) !== loaded) {
			return { ok: false, field: 'form', error: STALE };
		}
		const row = { ...toRow(fields), updatedBy: actor.id, updatedAt: now };
		tx.insert(finRetirementRule)
			.values({ fromYear, ...row })
			.onConflictDoUpdate({ target: finRetirementRule.fromYear, set: row })
			.run();
		audit(tx, actor, old ? 'update' : 'create', fromYear, old ? 'geändert' : 'angelegt', now);
		return { ok: true, id: String(fromYear) };
	});
}

/** Unveränderte Werte als heute geprüft vermerken. */
export function markRulesChecked(
	db: Db,
	fromYear: number,
	loaded: number | null,
	actor: Actor,
	now = new Date()
): RetirementResult {
	const v = listRuleVersions(db).find((x) => x.fromYear === fromYear);
	if (!v || v.broken) return { ok: false, error: 'Fassung nicht gefunden.' };
	return saveRuleVersion(db, fromYear, { ...v, checkedOn: berlinDay(now) }, loaded, actor, now);
}

type DeletedRule = typeof finRetirementRule.$inferSelect;

/** Eigene Fassung löschen; gibt es eine mitgelieferte, gilt danach wieder diese. */
export function deleteRuleVersion(
	db: Db,
	fromYear: number,
	actor: Actor,
	now = new Date()
): RetirementDeleted {
	const where = eq(finRetirementRule.fromYear, fromYear);
	const old = db.transaction((tx): DeletedRule | null => {
		const row = tx.select().from(finRetirementRule).where(where).get();
		if (!row) return null;
		tx.delete(finRetirementRule).where(where).run();
		audit(tx, actor, 'delete', fromYear, 'gelöscht', now);
		return row;
	});
	if (!old) return { ok: false, error: 'Fassung nicht gefunden.' };
	return {
		ok: true,
		label: `Fassung ${fromYear}`,
		token: rememberUndo(db, UNDO_KIND, actor.id, old, now)
	};
}

export function restoreRuleVersion(
	db: Db,
	token: string,
	actor: Actor,
	now = new Date()
): RetirementResult {
	const old = peekUndo<DeletedRule>(db, UNDO_KIND, actor.id, token, now);
	if (!old) return { ok: false, error: 'Rückgängig ist nicht mehr möglich.' };
	const result = db.transaction((tx): RetirementResult => {
		const where = eq(finRetirementRule.fromYear, old.fromYear);
		if (tx.select().from(finRetirementRule).where(where).get()) {
			return { ok: false, error: 'Für dieses Jahr gibt es schon wieder eine eigene Fassung.' };
		}
		tx.insert(finRetirementRule)
			.values({ ...old, updatedBy: personOrNull(tx, old.updatedBy) })
			.run();
		audit(tx, actor, 'restore', old.fromYear, 'wiederhergestellt', now);
		return { ok: true, id: String(old.fromYear) };
	});
	if (result.ok) forgetUndo(db, token);
	return result;
}

/** Entwurf der Rentenreform mitrechnen oder nicht. */
export function setReform(db: Db, on: boolean, actor: Actor, now = new Date()): RetirementResult {
	return db.transaction((tx): RetirementResult => {
		const changed = tx
			.update(finRetirement)
			.set({ reform: on })
			.where(isNotNull(finRetirement.id))
			.run().changes;
		if (!changed) return { ok: false, error: 'Bitte zuerst die Einstellungen speichern.' };
		writeAudit(tx, {
			actor,
			action: 'update',
			entity: 'retirement',
			entityId: 'main',
			label: `Rente: Entwurf der Rentenreform ${on ? 'mitgerechnet' : 'nicht mehr mitgerechnet'}`,
			at: now
		});
		return { ok: true, id: 'main' };
	});
}

// ---------------------------------------------------------------------------
// Formular

const SOURCE_KEYS = { pension: 'sourcePension', health: 'sourceHealth', tax: 'sourceTax' } as const;
export type RuleFormValues = Record<string, string>;

/** Werte einer Fassung für das Formular. */
export function ruleFormValues(v: RuleVersionFields): RuleFormValues {
	const values: RuleFormValues = { note: v.note, checkedOn: v.checkedOn ?? '' };
	for (const { key, unit } of RULE_FIELDS) {
		const n = v.rules[key];
		const divisor = unit === 'pct' ? 1000 : unit === 'euro' ? 100 : 1;
		values[key] = String(n / divisor).replace('.', ',');
	}
	for (const g of RULE_GROUPS) values[SOURCE_KEYS[g.key]] = v.sources[g.key];
	return values;
}

export function parseRuleVersion(form: FormData) {
	const errors: FieldErrors = {};
	const text = (key: string) => {
		const v = form.get(key);
		return typeof v === 'string' ? v.trim() : '';
	};
	const values: RuleFormValues = { note: text('note'), checkedOn: text('checkedOn') };
	const rules = {} as RetirementRules;
	const number = (key: RuleKey, unit: string, value: string): number | null => {
		if (unit === 'pct' || unit === 'euro') {
			const r =
				unit === 'pct'
					? parsePct(value, 3, 100)
					: (() => {
							const e = parseEuro(value);
							return e.ok ? { ok: true as const, value: e.cents } : e;
						})();
			if (r.ok) return r.value;
			errors[key] = r.error;
			return null;
		}
		if (/^\d{1,4}$/.test(value)) return Number(value);
		errors[key] = 'Bitte eine ganze Zahl eingeben.';
		return null;
	};
	for (const { key, unit, min, max } of RULE_FIELDS) {
		values[key] = text(key);
		const n = number(key, unit, values[key]);
		if (n !== null && (n < min || n > max)) errors[key] = 'Der Wert liegt außerhalb des Bereichs.';
		rules[key] = n ?? 0;
	}
	const conflict = Object.keys(errors).length ? null : ruleConflict(rules);
	if (conflict) errors[conflict.key] = conflict.error;
	const sources = {} as RuleSources;
	for (const g of RULE_GROUPS) {
		const key = SOURCE_KEYS[g.key];
		const value = (values[key] = text(key));
		if (!/^https:\/\/\S+$/.test(value)) errors[key] = 'Bitte eine Adresse mit https:// eintragen.';
		else if (value.length > MAX_SOURCE) errors[key] = `Höchstens ${MAX_SOURCE} Zeichen.`;
		sources[g.key] = value;
	}
	if (values.checkedOn && !isDate(values.checkedOn)) errors.checkedOn = 'Bitte ein Datum wählen.';
	if (values.note.length > MAX_NOTE) errors.note = `Höchstens ${MAX_NOTE} Zeichen.`;
	const loaded = loadedAt(form, errors);
	const fields: RuleVersionFields | null = Object.keys(errors).length
		? null
		: { rules, sources, note: values.note, checkedOn: values.checkedOn || null };
	return { values, errors, loaded, fields };
}
