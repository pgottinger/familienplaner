/**
 * Kindersparplan (Issue #157): Sparkonten der Kinder, ihr Sparplan (Versionen ab Monat) und
 * die Buchungen der Eltern. Sparraten und Zinsen werden nicht gespeichert, sondern von
 * `#lib/savings/ledger.ts` berechnet. Prüfen und Speichern hier; wer was darf, prüfen die
 * Routen (lesen alle, ändern nur Eltern, nicht am Familiengerät).
 */
import { and, asc, count, desc, eq, isNull } from 'drizzle-orm';
import { kidSavingsAccount, kidSavingsEntry, kidSavingsRule, person } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import type { PersonRef } from '../auth/persons.ts';
import { formString } from '../auth/persons.ts';
import { addDays, isValidDate } from '../../dates.ts';
import { monthField } from '../../month-input.ts';
import { parseEuro } from '../../finance/money.ts';
import { isMonth, monthLabel } from '../../finance/months.ts';
import {
	ENTRY_KINDS,
	INTERVALS,
	lowestBalance,
	simulate,
	type EntryKind,
	type InterestInterval,
	type SavingsEntry,
	type SavingsRule
} from '../../savings/ledger.ts';
import { MAX_NOTE_LENGTH, MAX_RATE_CENTS, parsePercent } from '../../savings/format.ts';

export const LIMITS = {
	/** Höchster Betrag einer Ein- oder Auszahlung: 10.000 €. */
	entryCents: 1_000_000,
	noteLength: MAX_NOTE_LENGTH,
	entriesPerAccount: 5000,
	rulesPerAccount: 120
};

export type Result<T = string> = { ok: true; id: T } | { ok: false; error: string };
const failed = (error: string): { ok: false; error: string } => ({ ok: false, error });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(value: unknown): value is string {
	return typeof value === 'string' && UUID_RE.test(value);
}

export interface SavingsHolder extends PersonRef {
	accountId: string;
}

/** Alle Sparkonten mit Person, in der Reihenfolge der Personenliste. */
export function listAccounts(db: Db): SavingsHolder[] {
	return db
		.select({
			id: person.id,
			name: person.name,
			kuerzel: person.kuerzel,
			farbe: person.farbe,
			accountId: kidSavingsAccount.id
		})
		.from(kidSavingsAccount)
		.innerJoin(person, eq(kidSavingsAccount.personId, person.id))
		.orderBy(asc(person.createdAt), asc(person.name))
		.all();
}

/** Kinder ohne Sparkonto (für „Sparkonto anlegen“). */
export function childrenWithoutAccount(db: Db): PersonRef[] {
	return db
		.select({ id: person.id, name: person.name, kuerzel: person.kuerzel, farbe: person.farbe })
		.from(person)
		.leftJoin(kidSavingsAccount, eq(kidSavingsAccount.personId, person.id))
		.where(and(eq(person.role, 'child'), isNull(kidSavingsAccount.id)))
		.orderBy(asc(person.createdAt), asc(person.name))
		.all();
}

export function accountOf(db: Db, personId: string) {
	return db.select().from(kidSavingsAccount).where(eq(kidSavingsAccount.personId, personId)).get();
}

export interface StoredRule extends SavingsRule {
	id: string;
}

/** Versionen des Sparplans, die neueste zuerst. */
export function listRules(db: Db, accountId: string): StoredRule[] {
	return db
		.select({
			id: kidSavingsRule.id,
			fromMonth: kidSavingsRule.fromMonth,
			rateCents: kidSavingsRule.rateCents,
			interestBp: kidSavingsRule.interestBp,
			interval: kidSavingsRule.interval
		})
		.from(kidSavingsRule)
		.where(eq(kidSavingsRule.accountId, accountId))
		.orderBy(desc(kidSavingsRule.fromMonth))
		.all();
}

/** Buchungen der Eltern in der Reihenfolge, in der sie eingetragen wurden. */
export function listEntries(db: Db, accountId: string): SavingsEntry[] {
	return db
		.select({
			id: kidSavingsEntry.id,
			date: kidSavingsEntry.date,
			kind: kidSavingsEntry.kind,
			cents: kidSavingsEntry.cents,
			note: kidSavingsEntry.note
		})
		.from(kidSavingsEntry)
		.where(eq(kidSavingsEntry.accountId, accountId))
		.orderBy(asc(kidSavingsEntry.date), asc(kidSavingsEntry.createdAt))
		.all();
}

// ── Sparplan ─────────────────────────────────────────────────────────────────

export interface RuleData {
	fromMonth: string;
	rateCents: number;
	interestBp: number;
	interval: InterestInterval;
}

type RuleField = 'fromMonth' | 'rate' | 'interest' | 'interval';

export interface RuleForm {
	values: Record<RuleField, string>;
	data: RuleData | null;
	errors: Partial<Record<RuleField, string>>;
}

export function parseRuleForm(form: FormData): RuleForm {
	const values = {
		fromMonth: monthField(form, 'fromMonth'),
		rate: formString(form, 'rate'),
		interest: formString(form, 'interest'),
		interval: formString(form, 'interval')
	};
	const errors: RuleForm['errors'] = {};
	if (!isMonth(values.fromMonth)) errors.fromMonth = 'Bitte einen Monat wählen.';
	const rate = parseEuro(values.rate, { max: MAX_RATE_CENTS });
	if (!rate.ok) errors.rate = rate.error;
	else if (rate.cents < 0) errors.rate = 'Die Sparrate kann nicht negativ sein.';
	const interest = parsePercent(values.interest);
	if (!interest.ok) errors.interest = interest.error;
	const interval = (INTERVALS as readonly string[]).includes(values.interval)
		? (values.interval as InterestInterval)
		: null;
	if (!interval) errors.interval = 'Bitte wählen, wann die Zinsen kommen.';
	if (Object.keys(errors).length || !rate.ok || !interest.ok || !interval)
		return { values, data: null, errors };
	return {
		values,
		data: { fromMonth: values.fromMonth, rateCents: rate.cents, interestBp: interest.bp, interval },
		errors
	};
}

/**
 * Speichert eine Version ab ihrem Monat (eine vorhandene Version desselben Monats wird
 * ersetzt). Hat das Kind noch kein Sparkonto, wird es angelegt – nur für Kinder.
 */
export function saveRule(db: Db, personId: string, data: RuleData): Result {
	return db.transaction((tx) => {
		const holder = tx
			.select({ role: person.role })
			.from(person)
			.where(eq(person.id, personId))
			.get();
		let account = accountOf(tx, personId);
		if (!account) {
			if (holder?.role !== 'child') return failed('Sparkonten gibt es nur für Kinder.');
			account = tx.insert(kidSavingsAccount).values({ personId }).returning().get();
		}
		const existing = tx
			.select({ id: kidSavingsRule.id })
			.from(kidSavingsRule)
			.where(
				and(eq(kidSavingsRule.accountId, account.id), eq(kidSavingsRule.fromMonth, data.fromMonth))
			)
			.get();
		if (existing) {
			tx.update(kidSavingsRule).set(data).where(eq(kidSavingsRule.id, existing.id)).run();
			return { ok: true, id: existing.id };
		}
		const n = tx
			.select({ n: count() })
			.from(kidSavingsRule)
			.where(eq(kidSavingsRule.accountId, account.id))
			.get()!.n;
		if (n >= LIMITS.rulesPerAccount)
			return failed(`Höchstens ${LIMITS.rulesPerAccount} Versionen je Sparplan.`);
		const id = tx
			.insert(kidSavingsRule)
			.values({ ...data, accountId: account.id })
			.returning({ id: kidSavingsRule.id })
			.get().id;
		return { ok: true, id };
	});
}

/** Löscht eine Version; die letzte bleibt (dafür gibt es „Sparkonto löschen“). */
export function deleteRule(db: Db, personId: string, ruleId: string): Result {
	return db.transaction((tx) => {
		const account = accountOf(tx, personId);
		if (!account) return failed('Das Sparkonto fehlt.');
		const rules = listRules(tx, account.id);
		if (!rules.some((r) => r.id === ruleId)) return failed('Die Version fehlt.');
		if (rules.length === 1)
			return failed('Die letzte Version bleibt. Sonst das Sparkonto löschen.');
		tx.delete(kidSavingsRule).where(eq(kidSavingsRule.id, ruleId)).run();
		return { ok: true, id: ruleId };
	});
}

/** Löscht das Sparkonto mit Sparplan und allen Buchungen. */
export function deleteAccount(db: Db, personId: string): boolean {
	return (
		db.delete(kidSavingsAccount).where(eq(kidSavingsAccount.personId, personId)).run().changes > 0
	);
}

// ── Buchungen ────────────────────────────────────────────────────────────────

export interface EntryData {
	kind: EntryKind;
	date: string;
	cents: number;
	note: string;
}

type EntryField = 'kind' | 'date' | 'amount' | 'note';

export interface EntryForm {
	values: Record<EntryField, string>;
	data: EntryData | null;
	errors: Partial<Record<EntryField, string>>;
}

export function parseEntryForm(form: FormData): EntryForm {
	const values = {
		kind: formString(form, 'kind'),
		date: formString(form, 'date'),
		amount: formString(form, 'amount'),
		note: formString(form, 'note').trim()
	};
	const errors: EntryForm['errors'] = {};
	const kind = (ENTRY_KINDS as readonly string[]).includes(values.kind)
		? (values.kind as EntryKind)
		: null;
	if (!kind) errors.kind = 'Bitte die Art wählen.';
	if (!isValidDate(values.date)) errors.date = 'Bitte ein Datum wählen.';
	let cents = 0;
	if (kind && kind !== 'skip') {
		const amount = parseEuro(values.amount, { max: LIMITS.entryCents });
		if (!amount.ok) errors.amount = amount.error;
		else if (amount.cents <= 0) errors.amount = 'Bitte einen Betrag über 0 eingeben.';
		else cents = amount.cents;
	}
	if ([...values.note].length > LIMITS.noteLength)
		errors.note = `Höchstens ${LIMITS.noteLength} Zeichen.`;
	if (Object.keys(errors).length || !kind) return { values, data: null, errors };
	return {
		values,
		data: { kind, date: values.date, cents, note: kind === 'skip' ? '' : values.note },
		errors
	};
}

/**
 * Trägt eine Buchung ein. Ein- und Auszahlungen höchstens bis heute, eine Entnahme darf den
 * Kontostand nie unter 0 bringen; ausgesetzt wird ein Monat (bis ein Jahr voraus) einmal.
 */
export function addEntry(
	db: Db,
	personId: string,
	data: EntryData,
	actorId: string | null,
	today: string,
	createdAt: Date = new Date()
): Result {
	return db.transaction((tx) => {
		const account = accountOf(tx, personId);
		if (!account) return failed('Das Sparkonto fehlt.');
		const rules = listRules(tx, account.id);
		const entries = listEntries(tx, account.id);
		const start = rules.at(-1)?.fromMonth ?? today.slice(0, 7);
		if (data.date.slice(0, 7) < start)
			return failed(`Buchungen erst ab ${monthLabel(start)}, dem Beginn des Sparplans.`);
		if (data.kind === 'skip') {
			if (data.date > addDays(today, 366)) return failed('Höchstens ein Jahr im Voraus.');
			const month = data.date.slice(0, 7);
			if (entries.some((e) => e.kind === 'skip' && e.date.slice(0, 7) === month))
				return failed(`Die Sparrate für ${monthLabel(month)} ist schon ausgesetzt.`);
		} else if (data.date > today) {
			return failed('Das Datum darf nicht in der Zukunft liegen.');
		}
		if (entries.length >= LIMITS.entriesPerAccount)
			return failed(`Höchstens ${LIMITS.entriesPerAccount} Buchungen je Sparkonto.`);
		if (data.kind === 'withdrawal') {
			const next = [...entries, { ...data, id: 'neu' }];
			const sim = simulate({ rules, entries: next, until: today.slice(0, 7) });
			if (lowestBalance(sim.bookings, today) < 0)
				return failed('So viel ist an diesem Tag nicht auf dem Konto.');
		}
		const id = tx
			.insert(kidSavingsEntry)
			.values({ ...data, accountId: account.id, createdBy: actorId, createdAt })
			.returning({ id: kidSavingsEntry.id })
			.get().id;
		return { ok: true, id };
	});
}

/** Was „Rückgängig“ zum Wiederherstellen braucht. */
export interface DeletedEntry extends EntryData {
	personId: string;
	createdBy: string | null;
	createdAt: number;
}

export function deleteEntry(db: Db, personId: string, id: string): DeletedEntry | undefined {
	const account = accountOf(db, personId);
	if (!account) return undefined;
	const row = db
		.select()
		.from(kidSavingsEntry)
		.where(and(eq(kidSavingsEntry.id, id), eq(kidSavingsEntry.accountId, account.id)))
		.get();
	if (!row) return undefined;
	db.delete(kidSavingsEntry).where(eq(kidSavingsEntry.id, id)).run();
	return {
		personId,
		kind: row.kind,
		date: row.date,
		cents: row.cents,
		note: row.note,
		createdBy: row.createdBy,
		createdAt: row.createdAt.getTime()
	};
}

/**
 * „Rückgängig“: legt eine gelöschte Buchung wieder an. Die Werte kommen aus dem Formular und
 * werden wie beim Anlegen geprüft (eine zurückgeholte Entnahme darf nichts ins Minus bringen).
 */
export function restoreEntry(
	db: Db,
	form: FormData,
	actorId: string | null,
	today: string
): Result {
	const personId = formString(form, 'person');
	if (!isUuid(personId)) return failed('Das Sparkonto fehlt.');
	const parsed = parseEntryForm(form);
	if (!parsed.data) return failed('Die Buchung lässt sich nicht wiederherstellen.');
	const createdAt = Number(formString(form, 'createdAt'));
	const createdBy = formString(form, 'createdBy');
	const author =
		isUuid(createdBy) &&
		db.select({ id: person.id }).from(person).where(eq(person.id, createdBy)).get()
			? createdBy
			: actorId;
	return addEntry(
		db,
		personId,
		parsed.data,
		author,
		today,
		Number.isSafeInteger(createdAt) && createdAt > 0 ? new Date(createdAt) : new Date()
	);
}
