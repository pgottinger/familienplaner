/**
 * Geförderte Altersvorsorge (Issue #114, Stufe 4): Fördermodelle mit Fassungen „ab
 * Beitragsjahr“ (US-16), Verträge an Konten der Art Altersvorsorge (US-17, US-18) und
 * Beitragsjahre mit erhaltener Zulage. Gerechnet wird in `src/lib/finance/subsidy.ts` bzw.
 * `pension-view.ts`. Jede Änderung schreibt ins Protokoll, **ohne Beträge** (E-16).
 */
import { and, asc, count, eq, ne } from 'drizzle-orm';
import {
	SUBSIDY_TEMPLATES,
	parseSubsidyParams,
	toSubsidyKey,
	type SubsidyKey,
	type SubsidyParams
} from '../../finance/subsidy.ts';
import {
	finAccount,
	finPension,
	finPensionChild,
	finPensionYear,
	finSubsidyModel,
	finSubsidyRule
} from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { writeAudit, type Actor } from './audit.ts';
import {
	PENSION_LIMITS,
	type ModelFields,
	type PensionFields,
	type PensionYearFields,
	type RuleFields
} from './pension-parse.ts';
import { personOrNull } from './savings-plans.ts';
import { forgetUndo, peekUndo, rememberUndo } from './undo.ts';

const STALE = 'Inzwischen geändert. Bitte die Seite neu laden und noch einmal versuchen.';

export type PensionResult = { ok: true; id: string } | { ok: false; error: string; field?: string };

// ---------------------------------------------------------------------------
// Fördermodelle und Fassungen

export interface SubsidyRule {
	id: string;
	modelId: string;
	fromYear: number;
	/** Geprüfte Parameter; null, wenn der gespeicherte Text ungültig ist. */
	params: SubsidyParams | null;
	paramsError: string | null;
	source: string;
	checkedOn: string | null;
	note: string;
	updatedAt: Date;
}

export interface SubsidyModel {
	id: string;
	name: string;
	key: SubsidyKey;
	description: string;
	updatedAt: Date;
	/** Fassungen nach Beginn aufsteigend. */
	rules: SubsidyRule[];
}

function toRule(row: typeof finSubsidyRule.$inferSelect): SubsidyRule {
	const parsed = parseSubsidyParams(row.params);
	return {
		id: row.id,
		modelId: row.modelId,
		fromYear: row.fromYear,
		params: parsed.ok ? parsed.params : null,
		paramsError: parsed.ok ? null : parsed.error,
		source: row.source,
		checkedOn: row.checkedOn,
		note: row.note,
		updatedAt: row.updatedAt
	};
}

/** Alle Fördermodelle mit ihren Fassungen (eine Abfrage je Tabelle). */
export function listSubsidyModels(db: Db): SubsidyModel[] {
	const rules = db
		.select()
		.from(finSubsidyRule)
		.orderBy(asc(finSubsidyRule.fromYear))
		.all()
		.map(toRule);
	return db
		.select()
		.from(finSubsidyModel)
		.orderBy(asc(finSubsidyModel.createdAt), asc(finSubsidyModel.name))
		.all()
		.map((m) => ({
			id: m.id,
			name: m.name,
			key: toSubsidyKey(m.key),
			description: m.description,
			updatedAt: m.updatedAt,
			rules: rules.filter((r) => r.modelId === m.id)
		}));
}

export function getSubsidyModel(db: Db, id: string): SubsidyModel | null {
	return listSubsidyModels(db).find((m) => m.id === id) ?? null;
}

export function getSubsidyRule(db: Db, id: string): SubsidyRule | null {
	const row = db.select().from(finSubsidyRule).where(eq(finSubsidyRule.id, id)).get();
	return row ? toRule(row) : null;
}

function modelCount(db: Db): number {
	return db.select({ n: count() }).from(finSubsidyModel).get()?.n ?? 0;
}

function modelName(db: Db, id: string): string | null {
	return (
		db
			.select({ name: finSubsidyModel.name })
			.from(finSubsidyModel)
			.where(eq(finSubsidyModel.id, id))
			.get()?.name ?? null
	);
}

const TOO_MANY_MODELS = `Höchstens ${PENSION_LIMITS.models} Fördermodelle.`;
const TOO_MANY_RULES = `Höchstens ${PENSION_LIMITS.rulesPerModel} Fassungen je Modell.`;
const DUPLICATE_RULE = 'Ab diesem Jahr gibt es schon eine Fassung.';

/**
 * Vorlage übernehmen (US-16, T-185): legt das Modell an, falls es noch keins aus dieser
 * Vorlage gibt, und die Fassung der Vorlage, falls es für ihr Jahr noch keine gibt. Vorhandene
 * (auch geänderte) Werte bleiben unverändert.
 */
export function applyTemplate(
	db: Db,
	key: string,
	actor: Actor,
	now = new Date()
): PensionResult & { created?: boolean } {
	const template = SUBSIDY_TEMPLATES.find((t) => t.key === key);
	if (!template) return { ok: false, error: 'Vorlage nicht gefunden.' };
	return db.transaction((tx): PensionResult & { created?: boolean } => {
		let model = tx
			.select({ id: finSubsidyModel.id })
			.from(finSubsidyModel)
			.where(eq(finSubsidyModel.key, template.key))
			.get();
		let created = false;
		if (!model) {
			if (modelCount(tx) >= PENSION_LIMITS.models) return { ok: false, error: TOO_MANY_MODELS };
			model = tx
				.insert(finSubsidyModel)
				.values({
					name: template.name,
					key: template.key,
					description: template.description,
					createdBy: actor.id,
					createdAt: now,
					updatedBy: actor.id,
					updatedAt: now
				})
				.returning({ id: finSubsidyModel.id })
				.get();
			created = true;
		}
		const has = tx
			.select({ id: finSubsidyRule.id })
			.from(finSubsidyRule)
			.where(
				and(eq(finSubsidyRule.modelId, model.id), eq(finSubsidyRule.fromYear, template.fromYear))
			)
			.get();
		if (!has) {
			tx.insert(finSubsidyRule)
				.values({
					modelId: model.id,
					fromYear: template.fromYear,
					params: JSON.stringify(template.params),
					source: template.source,
					checkedOn: template.checkedOn,
					note: template.note,
					updatedBy: actor.id,
					updatedAt: now
				})
				.run();
			created = true;
		}
		if (created) {
			writeAudit(tx, {
				actor,
				action: 'create',
				entity: 'subsidy_model',
				entityId: model.id,
				label: `Fördermodell „${template.name}“ aus der Vorlage übernommen`,
				at: now
			});
		}
		return { ok: true, id: model.id, created };
	});
}

/** Eigenes Fördermodell ohne Fassung anlegen. */
export function createSubsidyModel(
	db: Db,
	fields: ModelFields,
	actor: Actor,
	now = new Date()
): PensionResult {
	return db.transaction((tx): PensionResult => {
		if (modelCount(tx) >= PENSION_LIMITS.models) return { ok: false, error: TOO_MANY_MODELS };
		const row = tx
			.insert(finSubsidyModel)
			.values({
				...fields,
				key: 'custom',
				createdBy: actor.id,
				createdAt: now,
				updatedBy: actor.id,
				updatedAt: now
			})
			.returning({ id: finSubsidyModel.id })
			.get();
		writeAudit(tx, {
			actor,
			action: 'create',
			entity: 'subsidy_model',
			entityId: row.id,
			label: `Fördermodell „${fields.name}“ angelegt`,
			at: now
		});
		return { ok: true, id: row.id };
	});
}

export function updateSubsidyModel(
	db: Db,
	id: string,
	fields: ModelFields,
	loadedAt: number | null,
	actor: Actor,
	now = new Date()
): PensionResult {
	return db.transaction((tx): PensionResult => {
		const old = tx.select().from(finSubsidyModel).where(eq(finSubsidyModel.id, id)).get();
		if (!old) return { ok: false, error: 'Fördermodell nicht gefunden.' };
		if (loadedAt === null || old.updatedAt.getTime() !== loadedAt) {
			return { ok: false, field: 'form', error: STALE };
		}
		tx.update(finSubsidyModel)
			.set({ ...fields, updatedBy: actor.id, updatedAt: now })
			.where(eq(finSubsidyModel.id, id))
			.run();
		writeAudit(tx, {
			actor,
			action: 'update',
			entity: 'subsidy_model',
			entityId: id,
			label:
				old.name === fields.name
					? `Fördermodell „${fields.name}“ geändert`
					: `Fördermodell „${old.name}“ geändert (jetzt „${fields.name}“)`,
			at: now
		});
		return { ok: true, id };
	});
}

/** Verträge, die das Modell nutzen (Folgen beim Löschen). */
export function modelUsage(db: Db, id: string): number {
	return db.select({ n: count() }).from(finPension).where(eq(finPension.modelId, id)).get()?.n ?? 0;
}

/** Löschen mit Rückfrage, nur wenn kein Vertrag das Modell nutzt; die Fassungen gehen mit. */
export function deleteSubsidyModel(
	db: Db,
	id: string,
	actor: Actor,
	now = new Date()
): PensionResult {
	return db.transaction((tx): PensionResult => {
		const old = tx.select().from(finSubsidyModel).where(eq(finSubsidyModel.id, id)).get();
		if (!old) return { ok: false, error: 'Fördermodell nicht gefunden.' };
		const used = modelUsage(tx, id);
		if (used > 0) {
			return {
				ok: false,
				error: `Das Fördermodell gehört zu ${used === 1 ? 'einem Vertrag' : `${used} Verträgen`} und lässt sich nicht löschen.`
			};
		}
		tx.delete(finSubsidyModel).where(eq(finSubsidyModel.id, id)).run();
		writeAudit(tx, {
			actor,
			action: 'delete',
			entity: 'subsidy_model',
			entityId: id,
			label: `Fördermodell „${old.name}“ gelöscht`,
			at: now
		});
		return { ok: true, id };
	});
}

function ruleRow(fields: RuleFields) {
	return {
		fromYear: fields.fromYear,
		params: JSON.stringify(fields.params),
		source: fields.source,
		checkedOn: fields.checkedOn,
		note: fields.note
	};
}

function ruleClash(db: Db, modelId: string, fromYear: number, exceptId?: string): boolean {
	const where = and(
		eq(finSubsidyRule.modelId, modelId),
		eq(finSubsidyRule.fromYear, fromYear),
		...(exceptId ? [ne(finSubsidyRule.id, exceptId)] : [])
	);
	return !!db.select({ id: finSubsidyRule.id }).from(finSubsidyRule).where(where).get();
}

function ruleCount(db: Db, modelId: string): number {
	return (
		db.select({ n: count() }).from(finSubsidyRule).where(eq(finSubsidyRule.modelId, modelId)).get()
			?.n ?? 0
	);
}

/** Neue Fassung ab einem Jahr (US-16): vergangene Jahre rechnen mit der alten weiter. */
export function createSubsidyRule(
	db: Db,
	modelId: string,
	fields: RuleFields,
	actor: Actor,
	now = new Date(),
	id: string = crypto.randomUUID()
): PensionResult {
	return db.transaction((tx): PensionResult => {
		const name = modelName(tx, modelId);
		if (name === null) return { ok: false, error: 'Fördermodell nicht gefunden.' };
		if (ruleCount(tx, modelId) >= PENSION_LIMITS.rulesPerModel) {
			return { ok: false, error: TOO_MANY_RULES };
		}
		if (ruleClash(tx, modelId, fields.fromYear)) {
			return { ok: false, field: 'fromYear', error: DUPLICATE_RULE };
		}
		tx.insert(finSubsidyRule)
			.values({ id, modelId, ...ruleRow(fields), updatedBy: actor.id, updatedAt: now })
			.run();
		tx.update(finSubsidyModel)
			.set({ updatedBy: actor.id, updatedAt: now })
			.where(eq(finSubsidyModel.id, modelId))
			.run();
		writeAudit(tx, {
			actor,
			action: 'create',
			entity: 'subsidy_rule',
			entityId: id,
			label: `Fassung ab ${fields.fromYear} von „${name}“ angelegt`,
			at: now
		});
		return { ok: true, id };
	});
}

export function updateSubsidyRule(
	db: Db,
	id: string,
	fields: RuleFields,
	loadedAt: number | null,
	actor: Actor,
	now = new Date()
): PensionResult {
	return db.transaction((tx): PensionResult => {
		const old = tx.select().from(finSubsidyRule).where(eq(finSubsidyRule.id, id)).get();
		if (!old) return { ok: false, error: 'Fassung nicht gefunden.' };
		if (loadedAt === null || old.updatedAt.getTime() !== loadedAt) {
			return { ok: false, field: 'form', error: STALE };
		}
		if (ruleClash(tx, old.modelId, fields.fromYear, id)) {
			return { ok: false, field: 'fromYear', error: DUPLICATE_RULE };
		}
		tx.update(finSubsidyRule)
			.set({ ...ruleRow(fields), updatedBy: actor.id, updatedAt: now })
			.where(eq(finSubsidyRule.id, id))
			.run();
		writeAudit(tx, {
			actor,
			action: 'update',
			entity: 'subsidy_rule',
			entityId: id,
			label: `Fassung ab ${fields.fromYear} von „${modelName(tx, old.modelId) ?? ''}“ geändert`,
			at: now
		});
		return { ok: true, id };
	});
}

type DeletedRule = typeof finSubsidyRule.$inferSelect;

/** Fassung sofort löschen (US-21) und für „Rückgängig“ merken. */
export function deleteSubsidyRule(
	db: Db,
	id: string,
	actor: Actor,
	now = new Date()
): { ok: true; token: string; modelId: string; label: string } | { ok: false; error: string } {
	const result = db.transaction(
		(tx): { ok: true; deleted: DeletedRule } | { ok: false; error: string } => {
			const old = tx.select().from(finSubsidyRule).where(eq(finSubsidyRule.id, id)).get();
			if (!old) return { ok: false, error: 'Fassung nicht gefunden.' };
			tx.delete(finSubsidyRule).where(eq(finSubsidyRule.id, id)).run();
			writeAudit(tx, {
				actor,
				action: 'delete',
				entity: 'subsidy_rule',
				entityId: id,
				label: `Fassung ab ${old.fromYear} von „${modelName(tx, old.modelId) ?? ''}“ gelöscht`,
				at: now
			});
			return { ok: true, deleted: old };
		}
	);
	if (!result.ok) return result;
	const label = `Fassung ab ${result.deleted.fromYear}`;
	return {
		ok: true,
		modelId: result.deleted.modelId,
		label,
		token: rememberUndo(db, 'subsidy_rule', actor.id, result.deleted, now, {
			label,
			scope: result.deleted.modelId
		})
	};
}

/** „Rückgängig“: nur für dasselbe Modell und die Person, die gelöscht hat. */
export function restoreSubsidyRule(
	db: Db,
	token: string,
	modelId: string,
	actor: Actor,
	now = new Date()
): PensionResult {
	const deleted = peekUndo<DeletedRule>(db, 'subsidy_rule', actor.id, token, now);
	if (!deleted || deleted.modelId !== modelId) {
		return { ok: false, error: 'Rückgängig ist nicht mehr möglich.' };
	}
	const result = db.transaction((tx): PensionResult => {
		const name = modelName(tx, deleted.modelId);
		if (name === null) return { ok: false, error: 'Das Fördermodell gibt es nicht mehr.' };
		if (ruleCount(tx, deleted.modelId) >= PENSION_LIMITS.rulesPerModel) {
			return { ok: false, error: TOO_MANY_RULES };
		}
		if (ruleClash(tx, deleted.modelId, deleted.fromYear)) {
			return { ok: false, error: DUPLICATE_RULE };
		}
		tx.insert(finSubsidyRule)
			.values({ ...deleted, updatedBy: personOrNull(tx, deleted.updatedBy) })
			.run();
		writeAudit(tx, {
			actor,
			action: 'restore',
			entity: 'subsidy_rule',
			entityId: deleted.id,
			label: `Fassung ab ${deleted.fromYear} von „${name}“ wiederhergestellt`,
			at: now
		});
		return { ok: true, id: deleted.id };
	});
	if (result.ok) forgetUndo(db, token);
	return result;
}

// ---------------------------------------------------------------------------
// Verträge

export interface PensionChild {
	id: string;
	personId: string | null;
	name: string;
	birthYear: number;
	untilYear: number | null;
}

export interface Pension {
	accountId: string;
	modelId: string;
	beneficiaryPersonId: string | null;
	birthDate: string | null;
	fromYear: number;
	updatedAt: Date;
	children: PensionChild[];
}

export interface PensionYear {
	accountId: string;
	year: number;
	ownContributionCents: number | null;
	minContributionCents: number | null;
	receivedCents: number | null;
	receivedOn: string | null;
	taxBenefitCents: number | null;
	comment: string;
	updatedBy: string | null;
	updatedAt: Date;
}

/** Alle Verträge mit Kindern (eine Abfrage je Tabelle). */
export function listPensions(db: Db): Pension[] {
	const children = db.select().from(finPensionChild).orderBy(asc(finPensionChild.position)).all();
	return db
		.select()
		.from(finPension)
		.all()
		.map((p) => ({
			accountId: p.accountId,
			modelId: p.modelId,
			beneficiaryPersonId: p.beneficiaryPersonId,
			birthDate: p.birthDate,
			fromYear: p.fromYear,
			updatedAt: p.updatedAt,
			children: children
				.filter((c) => c.accountId === p.accountId)
				.map((c) => ({
					id: c.id,
					personId: c.personId,
					name: c.name,
					birthYear: c.birthYear,
					untilYear: c.untilYear
				}))
		}));
}

export function getPension(db: Db, accountId: string): Pension | null {
	return listPensions(db).find((p) => p.accountId === accountId) ?? null;
}

export function listPensionYears(db: Db, accountId?: string): PensionYear[] {
	const q = db.select().from(finPensionYear);
	return (accountId ? q.where(eq(finPensionYear.accountId, accountId)) : q)
		.orderBy(asc(finPensionYear.year))
		.all();
}

export function pensionYearCount(db: Db, accountId: string): number {
	return (
		db
			.select({ n: count() })
			.from(finPensionYear)
			.where(eq(finPensionYear.accountId, accountId))
			.get()?.n ?? 0
	);
}

function accountOf(db: Db, id: string) {
	return db
		.select({ name: finAccount.name, kind: finAccount.kind })
		.from(finAccount)
		.where(eq(finAccount.id, id))
		.get();
}

/**
 * Vertrag einrichten oder ändern (US-17): nur an einem Konto der Art Altersvorsorge. Die
 * Kinder werden als Ganzes ersetzt. `loadedAt` null = neuer Vertrag (gibt es schon einen,
 * ist das Formular veraltet).
 */
export function savePension(
	db: Db,
	accountId: string,
	fields: PensionFields,
	loadedAt: number | null,
	actor: Actor,
	now = new Date()
): PensionResult {
	return db.transaction((tx): PensionResult => {
		const account = accountOf(tx, accountId);
		if (!account) return { ok: false, error: 'Konto nicht gefunden.' };
		if (account.kind !== 'pension') {
			return { ok: false, error: 'Nur Konten der Art Altersvorsorge haben einen Vertrag.' };
		}
		if (!modelName(tx, fields.modelId)) {
			return { ok: false, field: 'modelId', error: 'Bitte ein Fördermodell wählen.' };
		}
		const old = tx.select().from(finPension).where(eq(finPension.accountId, accountId)).get();
		if (old ? loadedAt === null || old.updatedAt.getTime() !== loadedAt : loadedAt !== null) {
			return { ok: false, field: 'form', error: STALE };
		}
		const row = {
			modelId: fields.modelId,
			beneficiaryPersonId: fields.beneficiaryPersonId,
			birthDate: fields.birthDate,
			fromYear: fields.fromYear,
			updatedBy: actor.id,
			updatedAt: now
		};
		if (old) tx.update(finPension).set(row).where(eq(finPension.accountId, accountId)).run();
		else
			tx.insert(finPension)
				.values({ accountId, ...row })
				.run();
		tx.delete(finPensionChild).where(eq(finPensionChild.accountId, accountId)).run();
		fields.children.forEach((c, position) => {
			tx.insert(finPensionChild)
				.values({
					accountId,
					personId: c.personId,
					name: c.name,
					birthYear: c.birthYear,
					untilYear: c.untilYear,
					position
				})
				.run();
		});
		writeAudit(tx, {
			actor,
			action: old ? 'update' : 'create',
			entity: 'pension',
			entityId: accountId,
			label: old
				? `Vorsorgevertrag „${account.name}“ geändert`
				: `Vorsorgevertrag „${account.name}“ eingerichtet`,
			at: now
		});
		return { ok: true, id: accountId };
	});
}

/** Vertrag entfernen (mit Rückfrage); die Beitragsjahre gehen mit. */
export function deletePension(
	db: Db,
	accountId: string,
	actor: Actor,
	now = new Date()
): PensionResult {
	return db.transaction((tx): PensionResult => {
		const old = tx.select().from(finPension).where(eq(finPension.accountId, accountId)).get();
		if (!old) return { ok: false, error: 'Vertrag nicht gefunden.' };
		tx.delete(finPension).where(eq(finPension.accountId, accountId)).run();
		writeAudit(tx, {
			actor,
			action: 'delete',
			entity: 'pension',
			entityId: accountId,
			label: `Vorsorgevertrag „${accountOf(tx, accountId)?.name ?? ''}“ entfernt`,
			at: now
		});
		return { ok: true, id: accountId };
	});
}

/**
 * Beitragsjahr speichern (US-17). `loadedAt` null = neu (gibt es das Jahr schon, ist das
 * Formular veraltet). Ein Jahr ganz ohne Angaben wird gelöscht statt leer gespeichert.
 */
export function savePensionYear(
	db: Db,
	accountId: string,
	year: number,
	fields: PensionYearFields,
	loadedAt: number | null,
	actor: Actor,
	now = new Date()
): PensionResult {
	return db.transaction((tx): PensionResult => {
		const pension = tx
			.select({ fromYear: finPension.fromYear })
			.from(finPension)
			.where(eq(finPension.accountId, accountId))
			.get();
		if (!pension) return { ok: false, error: 'Vertrag nicht gefunden.' };
		const where = and(eq(finPensionYear.accountId, accountId), eq(finPensionYear.year, year));
		const old = tx.select().from(finPensionYear).where(where).get();
		if (old ? loadedAt === null || old.updatedAt.getTime() !== loadedAt : loadedAt !== null) {
			return { ok: false, field: 'form', error: STALE };
		}
		const name = accountOf(tx, accountId)?.name ?? '';
		const empty =
			fields.ownContributionCents === null &&
			fields.minContributionCents === null &&
			fields.receivedCents === null &&
			fields.receivedOn === null &&
			fields.taxBenefitCents === null &&
			!fields.comment;
		if (empty) {
			if (old) {
				tx.delete(finPensionYear).where(where).run();
				writeAudit(tx, {
					actor,
					action: 'delete',
					entity: 'pension_year',
					entityId: accountId,
					label: `Beitragsjahr ${year} von „${name}“ geleert`,
					at: now
				});
			}
			return { ok: true, id: accountId };
		}
		const same =
			old &&
			old.ownContributionCents === fields.ownContributionCents &&
			old.minContributionCents === fields.minContributionCents &&
			old.receivedCents === fields.receivedCents &&
			old.receivedOn === fields.receivedOn &&
			old.taxBenefitCents === fields.taxBenefitCents &&
			old.comment === fields.comment;
		if (same) return { ok: true, id: accountId };
		const row = { ...fields, updatedBy: actor.id, updatedAt: now };
		if (old) tx.update(finPensionYear).set(row).where(where).run();
		else
			tx.insert(finPensionYear)
				.values({ accountId, year, ...row })
				.run();
		writeAudit(tx, {
			actor,
			action: old ? 'update' : 'create',
			entity: 'pension_year',
			entityId: accountId,
			label: `Beitragsjahr ${year} von „${name}“ ${old ? 'geändert' : 'eingetragen'}`,
			at: now
		});
		return { ok: true, id: accountId };
	});
}

type DeletedYear = typeof finPensionYear.$inferSelect;

/** Angaben eines Beitragsjahres sofort löschen, mit „Rückgängig“. */
export function deletePensionYear(
	db: Db,
	accountId: string,
	year: number,
	actor: Actor,
	now = new Date()
): { ok: true; token: string; label: string } | { ok: false; error: string } {
	const result = db.transaction(
		(tx): { ok: true; deleted: DeletedYear } | { ok: false; error: string } => {
			const where = and(eq(finPensionYear.accountId, accountId), eq(finPensionYear.year, year));
			const old = tx.select().from(finPensionYear).where(where).get();
			if (!old) return { ok: false, error: 'Beitragsjahr nicht gefunden.' };
			tx.delete(finPensionYear).where(where).run();
			writeAudit(tx, {
				actor,
				action: 'delete',
				entity: 'pension_year',
				entityId: accountId,
				label: `Beitragsjahr ${year} von „${accountOf(tx, accountId)?.name ?? ''}“ gelöscht`,
				at: now
			});
			return { ok: true, deleted: old };
		}
	);
	if (!result.ok) return result;
	const label = `Angaben ${year}`;
	return {
		ok: true,
		label,
		token: rememberUndo(db, 'pension_year', actor.id, result.deleted, now, {
			label,
			scope: accountId
		})
	};
}

export function restorePensionYear(
	db: Db,
	token: string,
	accountId: string,
	actor: Actor,
	now = new Date()
): PensionResult {
	const deleted = peekUndo<DeletedYear>(db, 'pension_year', actor.id, token, now);
	if (!deleted || deleted.accountId !== accountId) {
		return { ok: false, error: 'Rückgängig ist nicht mehr möglich.' };
	}
	const result = db.transaction((tx): PensionResult => {
		if (!tx.select().from(finPension).where(eq(finPension.accountId, accountId)).get()) {
			return { ok: false, error: 'Den Vertrag gibt es nicht mehr.' };
		}
		const where = and(
			eq(finPensionYear.accountId, accountId),
			eq(finPensionYear.year, deleted.year)
		);
		if (tx.select().from(finPensionYear).where(where).get()) {
			return { ok: false, error: 'Für dieses Jahr gibt es inzwischen neue Angaben.' };
		}
		tx.insert(finPensionYear)
			.values({ ...deleted, updatedBy: personOrNull(tx, deleted.updatedBy) })
			.run();
		writeAudit(tx, {
			actor,
			action: 'restore',
			entity: 'pension_year',
			entityId: accountId,
			label: `Beitragsjahr ${deleted.year} von „${accountOf(tx, accountId)?.name ?? ''}“ wiederhergestellt`,
			at: now
		});
		return { ok: true, id: accountId };
	});
	if (result.ok) forgetUndo(db, token);
	return result;
}
