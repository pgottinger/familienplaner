/**
 * Monatsstände (Issue #114, Stufe 2, US-9/US-10): Stand je Konto und Monat mit Kommentar und
 * optional „davon eingezahlt“ (E-11), dazu der Stichtag im Monat (Issue #224). Ein fehlender Monat hat keine Zeile (Lücke, nicht 0).
 * Gespeichert wird für alle Konten eines Monats in **einer** Transaktion; leere Felder
 * ändern nichts. Konfliktprüfung: Wer ein Formular mit veraltetem Stand abschickt (inzwischen
 * von jemand anderem geändert), bekommt eine Fehlermeldung statt still zu überschreiben.
 */
import { and, asc, count, eq } from 'drizzle-orm';
import { berlinDay } from '../../dates.ts';
import {
	asOfLabel,
	isMonth,
	MIN_YEAR,
	monthEnd,
	monthLabel,
	monthOfDate
} from '../../finance/months.ts';
import { finAccount, finBalance, person } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { writeAudit, type Actor } from './audit.ts';
import { isDate, type BalanceRowFields } from './parse.ts';
import { personOrNull } from './savings-plans.ts';
import { forgetUndo, peekUndo, rememberUndo } from './undo.ts';

export interface Balance {
	accountId: string;
	month: string;
	/** Stichtag; bei Ständen ohne gespeicherten Tag der Monatsletzte. */
	date: string;
	balanceCents: number;
	contributionCents: number | null;
	comment: string;
	updatedBy: string | null;
	/** Name der Person der letzten Änderung (null, wenn gelöscht). */
	updatedByName: string | null;
	updatedAt: Date;
}

function select(db: Db) {
	return db
		.select({
			accountId: finBalance.accountId,
			month: finBalance.month,
			date: finBalance.date,
			balanceCents: finBalance.balanceCents,
			contributionCents: finBalance.contributionCents,
			comment: finBalance.comment,
			updatedBy: finBalance.updatedBy,
			updatedByName: person.name,
			updatedAt: finBalance.updatedAt
		})
		.from(finBalance)
		.leftJoin(person, eq(person.id, finBalance.updatedBy));
}

/** Stichtag einer Zeile: gespeicherter Tag, sonst der Monatsletzte. */
function dateOf(row: { month: string; date: string | null }): string {
	return row.date ?? monthEnd(row.month);
}

/** Stände eines Kontos (oder aller), nach Monat aufsteigend. */
export function listBalances(db: Db, accountId?: string): Balance[] {
	const q = select(db);
	return (accountId ? q.where(eq(finBalance.accountId, accountId)) : q)
		.orderBy(asc(finBalance.month))
		.all()
		.map((b) => ({ ...b, date: dateOf(b) }));
}

/** Alle Stände je Konto (eine Abfrage, T-252). */
export function balancesByAccount(db: Db): Map<string, Balance[]> {
	const map = new Map<string, Balance[]>();
	for (const b of listBalances(db)) map.set(b.accountId, [...(map.get(b.accountId) ?? []), b]);
	return map;
}

export function getBalance(db: Db, accountId: string, month: string): Balance | null {
	const row = select(db)
		.where(and(eq(finBalance.accountId, accountId), eq(finBalance.month, month)))
		.get();
	return row ? { ...row, date: dateOf(row) } : null;
}

export function balanceCount(db: Db, accountId: string): number {
	return (
		db.select({ n: count() }).from(finBalance).where(eq(finBalance.accountId, accountId)).get()
			?.n ?? 0
	);
}

/**
 * Monat für „Stände eintragen“: der gewünschte (`?monat=`), sonst immer der laufende (Berliner
 * Zeit). Künftige und ungültige Monate fallen auf den laufenden zurück.
 */
export function entryMonth(requested: string | null, now: Date): string {
	const current = monthOfDate(now);
	return requested && isMonth(requested) && requested <= current && requested >= `${MIN_YEAR}-01`
		? requested
		: current;
}

/** Fehlertext, wenn sich für den Monat kein Stand eintragen lässt (Zukunft), sonst null. */
export function entryMonthError(month: string, now: Date): string | null {
	return month <= monthOfDate(now)
		? null
		: 'Für künftige Monate lassen sich keine Stände eintragen.';
}

/** Letzter Tag, der sich für den Monat eintragen lässt: heute, sonst der Monatsletzte. */
export function lastEntryDate(month: string, now: Date): string {
	const today = berlinDay(now);
	const end = monthEnd(month);
	return today < end ? today : end;
}

/** Fehlertext zum Stichtag: im Monat und nicht in der Zukunft (Issue #224), sonst null. */
export function entryDateError(month: string, date: string, now: Date): string | null {
	if (!isDate(date)) return 'Bitte einen Stichtag wählen.';
	if (date.slice(0, 7) !== month) return `Der Stichtag muss im ${monthLabel(month)} liegen.`;
	return date <= berlinDay(now) ? null : 'Der Stichtag darf nicht in der Zukunft liegen.';
}

/**
 * Stichtag beim Speichern. `changed` („Stände eintragen“): gilt für neue Stände und geänderte
 * Beträge; wer nur Kommentar oder Einzahlung ändert, behält den Tag. `all`: gilt immer.
 */
export interface EntryDate {
	date: string;
	scope: 'changed' | 'all';
}

export type SaveBalancesResult =
	{ ok: true; saved: number } | { ok: false; error: string; conflicts?: string[] };

const CONFLICT = (name: string) =>
	`Der Stand von „${name}“ wurde inzwischen geändert. Bitte die Seite neu laden und noch einmal eintragen.`;
const CONFLICT_MANY = (names: string[]) =>
	`Inzwischen hat jemand anderes Stände geändert (${names.map((n) => `„${n}“`).join(', ')}). Dort steht jetzt der neue Stand; bitte prüfen und noch einmal speichern.`;

/**
 * Monatsabschluss (US-9): schreibt die ausgefüllten Zeilen eines Monats. Unveränderte Zeilen
 * bleiben unberührt (kein neuer Bearbeiter, kein Protokolleintrag). Ein Monat in der Zukunft
 * oder ein veralteter Stand (`loadedAt` passt nicht) → nichts wird gespeichert. Ohne `entry`
 * behält ein Stand seinen Tag, ein neuer gilt für den Monatsletzten.
 */
export function saveBalances(
	db: Db,
	month: string,
	rows: BalanceRowFields[],
	actor: Actor,
	now = new Date(),
	entry?: EntryDate
): SaveBalancesResult {
	const monthError =
		entryMonthError(month, now) ?? (entry ? entryDateError(month, entry.date, now) : null);
	if (monthError) return { ok: false, error: monthError };
	return db.transaction((tx): SaveBalancesResult => {
		const names = new Map(
			tx
				.select({ id: finAccount.id, name: finAccount.name })
				.from(finAccount)
				.all()
				.map((a) => [a.id, a.name])
		);
		// Erst alles prüfen, dann schreiben: Bei einem Konflikt bleibt der ganze Monat unverändert.
		// Alle Konflikte sammeln, damit die Seite jede betroffene Zeile zeigen kann (Review S-M1).
		const changes = [];
		const conflicts: { id: string; name: string }[] = [];
		for (const row of rows) {
			const name = names.get(row.accountId);
			if (name === undefined) return { ok: false, error: 'Konto nicht gefunden.' };
			const old = tx
				.select()
				.from(finBalance)
				.where(and(eq(finBalance.accountId, row.accountId), eq(finBalance.month, month)))
				.get();
			const keepDate =
				!entry || (entry.scope === 'changed' && old?.balanceCents === row.balanceCents);
			const date = keepDate ? (old?.date ?? null) : entry.date;
			const same =
				old &&
				dateOf(old) === dateOf({ month, date }) &&
				old.balanceCents === row.balanceCents &&
				old.contributionCents === row.contributionCents &&
				old.comment === row.comment;
			if (same) continue;
			const stale = old ? old.updatedAt.getTime() !== row.loadedAt : row.loadedAt !== null;
			if (stale) conflicts.push({ id: row.accountId, name });
			else changes.push({ row, name, date, exists: !!old });
		}
		if (conflicts.length) {
			return {
				ok: false,
				error: CONFLICT_MANY(conflicts.map((c) => c.name)),
				conflicts: conflicts.map((c) => c.id)
			};
		}
		for (const { row, name, date, exists } of changes) {
			const values = {
				date,
				balanceCents: row.balanceCents,
				contributionCents: row.contributionCents,
				comment: row.comment,
				updatedBy: actor.id,
				updatedAt: now
			};
			if (exists) {
				tx.update(finBalance)
					.set(values)
					.where(and(eq(finBalance.accountId, row.accountId), eq(finBalance.month, month)))
					.run();
			} else {
				tx.insert(finBalance)
					.values({ accountId: row.accountId, month, ...values })
					.run();
			}
			writeAudit(tx, {
				actor,
				action: exists ? 'update' : 'create',
				entity: 'balance',
				entityId: row.accountId,
				label: `Stand „${name}“ ${asOfLabel(dateOf({ month, date }))} ${exists ? 'geändert' : 'eingetragen'}`,
				at: now
			});
		}
		return { ok: true, saved: changes.length };
	});
}

type DeletedBalance = Omit<Balance, 'updatedByName' | 'date'> & { date: string | null };

/**
 * Stand sofort löschen (US-21) und für „Rückgängig“ merken. `loadedAt`: Stand beim Laden der
 * Seite (Pflicht, Review S-K3); wurde er inzwischen geändert, wird nicht gelöscht.
 */
export function deleteBalance(
	db: Db,
	accountId: string,
	month: string,
	loadedAt: number | null,
	actor: Actor,
	now = new Date()
): { ok: true; token: string; label: string } | { ok: false; error: string } {
	if (loadedAt === null) return { ok: false, error: 'Bitte die Seite neu laden.' };
	const result = db.transaction(
		(tx): { ok: true; deleted: DeletedBalance; label: string } | { ok: false; error: string } => {
			const old = tx
				.select()
				.from(finBalance)
				.where(and(eq(finBalance.accountId, accountId), eq(finBalance.month, month)))
				.get();
			if (!old) return { ok: false, error: 'Stand nicht gefunden.' };
			const name =
				tx
					.select({ name: finAccount.name })
					.from(finAccount)
					.where(eq(finAccount.id, accountId))
					.get()?.name ?? '';
			if (old.updatedAt.getTime() !== loadedAt) {
				return { ok: false, error: CONFLICT(name) };
			}
			tx.delete(finBalance)
				.where(and(eq(finBalance.accountId, accountId), eq(finBalance.month, month)))
				.run();
			const label = `Stand „${name}“ ${asOfLabel(dateOf(old))}`;
			writeAudit(tx, {
				actor,
				action: 'delete',
				entity: 'balance',
				entityId: accountId,
				label: `${label} gelöscht`,
				at: now
			});
			return { ok: true, deleted: old, label };
		}
	);
	if (!result.ok) return result;
	return {
		ok: true,
		label: result.label,
		token: rememberUndo(db, 'balance', actor.id, result.deleted, now, {
			label: result.label,
			scope: result.deleted.accountId
		})
	};
}

/**
 * „Rückgängig“: Stand mit allen Feldern (auch Bearbeiter und Zeitpunkt) zurückholen. Gibt es
 * für den Monat inzwischen einen neuen Stand, bleibt dieser. Nur für das Konto der Seite
 * (`accountId`) und die Person, die gelöscht hat (Review S-K1); gibt es die Person der
 * letzten Änderung nicht mehr, bleibt der Bearbeiter leer (S-K2).
 */
export function restoreBalance(
	db: Db,
	token: string,
	accountId: string,
	actor: Actor,
	now = new Date()
): { ok: true; accountId: string; month: string } | { ok: false; error: string } {
	const deleted = peekUndo<DeletedBalance>(db, 'balance', actor.id, token, now);
	if (!deleted || deleted.accountId !== accountId) {
		return { ok: false, error: 'Rückgängig ist nicht mehr möglich.' };
	}
	const result = db.transaction((tx): { ok: true } | { ok: false; error: string } => {
		const account = tx
			.select({ name: finAccount.name })
			.from(finAccount)
			.where(eq(finAccount.id, deleted.accountId))
			.get();
		if (!account) return { ok: false, error: 'Das Konto gibt es nicht mehr.' };
		const exists = tx
			.select({ m: finBalance.month })
			.from(finBalance)
			.where(and(eq(finBalance.accountId, deleted.accountId), eq(finBalance.month, deleted.month)))
			.get();
		if (exists) return { ok: false, error: 'Für den Monat gibt es inzwischen einen neuen Stand.' };
		tx.insert(finBalance)
			.values({ ...deleted, updatedBy: personOrNull(tx, deleted.updatedBy) })
			.run();
		writeAudit(tx, {
			actor,
			action: 'restore',
			entity: 'balance',
			entityId: deleted.accountId,
			label: `Stand „${account.name}“ ${asOfLabel(dateOf(deleted))} wiederhergestellt`,
			at: now
		});
		return { ok: true };
	});
	if (!result.ok) return result;
	forgetUndo(db, token);
	return { ok: true, accountId: deleted.accountId, month: deleted.month };
}
