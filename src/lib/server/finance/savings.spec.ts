import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { finAccount, finBalance, finSavingsPlan, person } from '../db/schema.ts';
import { createTestDb } from '../db/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import { ALL_MONTHS } from '../../finance/months.ts';
import { rhythmMask } from '../../finance/savings.ts';
import type { WithdrawalBasis } from '../../finance/withdrawal.ts';
import {
	createAccount,
	deleteAccount,
	getAccount,
	setAccountArchived,
	updateAccount
} from './accounts.ts';
import { listAudit } from './audit.ts';
import {
	balanceCount,
	deleteBalance,
	getBalance,
	listBalances,
	restoreBalance,
	entryMonth,
	lastEntryDate,
	saveBalances
} from './balances.ts';
import {
	createDeposit,
	deleteDeposit,
	depositCount,
	getDeposit,
	listDeposits,
	restoreDeposit,
	updateDeposit
} from './deposits.ts';
import { exportSheets, loadExportData } from './export.ts';
import { seedFinanceFixture, seedSavingsFixture } from './fixture.ts';
import {
	BALANCE_CLEARED,
	LIMITS,
	parseAccountForm,
	parseBalanceForm,
	parseDepositForm,
	parseMilliPct,
	parseSectionForm,
	type AccountFields,
	type BalanceRowFields,
	type SectionFields
} from './parse.ts';
import {
	createSection,
	deleteSection,
	getSection,
	listSections,
	restoreSection,
	sectionCount,
	updateSection
} from './savings-plans.ts';
import {
	lastClosedMonth,
	accountWithdrawal,
	withdrawalAssumptions,
	type AccountSavings,
	loadAccountSavings,
	loadSavings,
	savingsOverview,
	taxSettingsOf
} from './savings-view.ts';
import { UNDO_MS, undoLabel } from './undo.ts';
import { loadPlanView } from './view.ts';

/** Issue #114, Stufe 2 (US-9 bis US-11, US-21): Monatsstände und Sparpläne. Nur erfundene Daten. */
const NOW = new Date('2026-12-18T10:00:00Z');
const LATER = new Date('2026-12-18T10:05:00Z');
let db: Db;
let anna: { id: string; name: string };
let ben: { id: string; name: string };

function addPerson(name: string) {
	return db
		.insert(person)
		.values({ name, kuerzel: name.slice(0, 2), farbe: '#2563eb', pinHash: 'x', role: 'parent' })
		.returning({ id: person.id, name: person.name })
		.get();
}

const accountFields = (name: string, extra: Partial<AccountFields> = {}): AccountFields => ({
	name,
	kind: 'savings',
	bank: '',
	ownerPersonId: null,
	description: '',
	isMain: false,
	liquidity: false,
	cycleStartDay: 1,
	startBalanceCents: 0,
	startFromBalance: false,
	bufferCents: 0,
	...extra
});

function account(name: string): string {
	const r = createAccount(db, accountFields(name), anna, NOW);
	if (!r.ok) throw new Error(r.error);
	return r.id;
}

const row = (accountId: string, balanceCents: number, extra: Partial<BalanceRowFields> = {}) => ({
	accountId,
	balanceCents,
	contributionCents: null,
	comment: '',
	loadedAt: null,
	...extra
});

const sectionFields = (extra: Partial<SectionFields> = {}): SectionFields => ({
	fromMonth: '2025-01',
	startBalanceCents: 1200000,
	rateCents: 40000,
	rateMonths: ALL_MONTHS,
	returnMilliPct: 5000,
	targetCents: null,
	targetMonth: null,
	...extra
});

function form(entries: [string, string][]): FormData {
	const f = new FormData();
	for (const [k, v] of entries) f.append(k, v);
	return f;
}

const loadedOf = (accountId: string, month: string) =>
	getBalance(db, accountId, month)!.updatedAt.getTime();

beforeEach(() => {
	db = createTestDb();
	anna = addPerson('Anna');
	ben = addPerson('Ben');
});

describe('Monatsabschluss (US-9, T-179)', () => {
	it('schreibt nur ausgefüllte Konten, in einer Transaktion, mit Bearbeiter und Protokoll', () => {
		const [a, b, c, d] = ['Hauptgiro', 'Tagesgeld', 'ETF', 'Bauspar'].map(account);
		void c;
		void d;
		const result = saveBalances(
			db,
			'2026-11',
			[row(a, 498000), row(b, 1695000, { comment: 'Zinsen gutgeschrieben' })],
			anna,
			NOW
		);
		expect(result).toEqual({ ok: true, saved: 2 });
		expect(listBalances(db).map((x) => [x.month, x.balanceCents, x.updatedByName])).toEqual([
			['2026-11', 498000, 'Anna'],
			['2026-11', 1695000, 'Anna']
		]);
		expect(
			listAudit(db)
				.filter((e) => e.entity === 'balance')
				.map((e) => e.label)
				.sort()
		).toEqual(['Stand „Hauptgiro“ 11/2026 eingetragen', 'Stand „Tagesgeld“ 11/2026 eingetragen']);
	});

	it('erneutes Speichern mit neuem Wert ändert Bearbeiter und Zeitpunkt; unverändert bleibt unberührt', () => {
		const a = account('Tagesgeld');
		saveBalances(db, '2026-11', [row(a, 100000)], anna, NOW);
		const loaded = getBalance(db, a, '2026-11')!.updatedAt.getTime();
		expect(saveBalances(db, '2026-11', [row(a, 100000, { loadedAt: loaded })], ben, LATER)).toEqual(
			{ ok: true, saved: 0 }
		);
		expect(getBalance(db, a, '2026-11')!.updatedByName).toBe('Anna');
		expect(saveBalances(db, '2026-11', [row(a, 110000, { loadedAt: loaded })], ben, LATER)).toEqual(
			{ ok: true, saved: 1 }
		);
		const b = getBalance(db, a, '2026-11')!;
		expect([b.balanceCents, b.updatedByName, b.updatedAt]).toEqual([110000, 'Ben', LATER]);
		expect(listAudit(db)[0].label).toBe('Stand „Tagesgeld“ 11/2026 geändert');
	});

	it('Konflikt: inzwischen geänderter oder neu angelegter Stand → nichts gespeichert', () => {
		const a = account('Tagesgeld');
		const b = account('ETF');
		saveBalances(db, '2026-11', [row(a, 100000)], anna, NOW);
		// Formular wurde vor Annas Eintrag geladen (loadedAt null) und schreibt zwei Konten.
		const result = saveBalances(db, '2026-11', [row(b, 500000), row(a, 90000)], ben, LATER);
		expect(result).toEqual({
			ok: false,
			conflicts: [a],
			error:
				'Inzwischen hat jemand anderes Stände geändert („Tagesgeld“). Dort steht jetzt der neue Stand; bitte prüfen und noch einmal speichern.'
		});
		expect(getBalance(db, b, '2026-11')).toBeNull();
		expect(getBalance(db, a, '2026-11')!.balanceCents).toBe(100000);
		// Veralteter Zeitstempel ebenso.
		expect(saveBalances(db, '2026-11', [row(a, 90000, { loadedAt: 1 })], ben, LATER).ok).toBe(
			false
		);
		// Gelöscht, während das Formular offen war.
		const loaded = loadedOf(a, '2026-11');
		deleteBalance(db, a, '2026-11', loaded, anna, NOW);
		expect(saveBalances(db, '2026-11', [row(a, 90000, { loadedAt: loaded })], ben, LATER).ok).toBe(
			false
		);
	});

	it('alle Konflikte auf einmal: jede betroffene Zeile wird genannt (S-M1)', () => {
		const [a, b, c] = ['Tagesgeld', 'ETF', 'Bauspar'].map(account);
		saveBalances(db, '2026-11', [row(a, 1), row(b, 2)], anna, NOW);
		const result = saveBalances(db, '2026-11', [row(a, 3), row(c, 4), row(b, 5)], ben, LATER);
		expect(result).toMatchObject({ ok: false, conflicts: [a, b] });
		expect(getBalance(db, c, '2026-11')).toBeNull();
	});

	it('„Stände eintragen“ zeigt ohne Auswahl immer den laufenden Monat (Berliner Zeit)', () => {
		expect(entryMonth(null, new Date('2026-12-01T08:00:00Z'))).toBe('2026-12');
		expect(entryMonth(null, new Date('2026-12-27T08:00:00Z'))).toBe('2026-12');
		// 1.1. 0:00 in Berlin = 31.12. 23:00 UTC.
		expect(entryMonth(null, new Date('2026-12-31T22:59:00Z'))).toBe('2026-12');
		expect(entryMonth(null, new Date('2026-12-31T23:00:00Z'))).toBe('2027-01');
	});

	it('„Stände eintragen“ nimmt frühere Monate an, künftige und ungültige nicht', () => {
		const now = new Date('2026-12-10T08:00:00Z');
		expect(entryMonth('2026-10', now)).toBe('2026-10');
		for (const month of ['2027-01', '2026-13', '0001-01', 'quatsch', '']) {
			expect(entryMonth(month, now)).toBe('2026-12');
		}
	});

	it('laufender Monat ab dem Monatsersten, künftige nie', () => {
		const a = account('Tagesgeld');
		expect(saveBalances(db, '2027-01', [row(a, 1)], anna, NOW)).toEqual({
			ok: false,
			error: 'Für künftige Monate lassen sich keine Stände eintragen.'
		});
		expect(
			saveBalances(db, '2026-12', [row(a, 1)], anna, new Date('2026-12-01T08:00:00Z')).ok
		).toBe(true);
		expect(
			saveBalances(db, '2026-11', [row('00000000-0000-4000-8000-000000000000', 1)], anna, NOW)
		).toEqual({ ok: false, error: 'Konto nicht gefunden.' });
	});

	it('negative Stände (Dispo) und „davon eingezahlt“ werden gespeichert', () => {
		const a = account('Giro');
		saveBalances(db, '2026-11', [row(a, -2500, { contributionCents: 40000 })], anna, NOW);
		expect(getBalance(db, a, '2026-11')).toMatchObject({
			balanceCents: -2500,
			contributionCents: 40000
		});
	});
});

describe('Stichtag der Stände (Issue #224)', () => {
	const on = (date: string, scope: 'changed' | 'all' = 'changed') => ({ date, scope });

	it('speichert den Tag; ohne Tag gilt der Monatsletzte', () => {
		const [a, b] = ['A', 'B'].map(account);
		saveBalances(db, '2026-12', [row(a, 1)], anna, NOW, on('2026-12-10'));
		saveBalances(db, '2026-11', [row(b, 1)], anna, NOW);
		expect(getBalance(db, a, '2026-12')!.date).toBe('2026-12-10');
		expect(getBalance(db, b, '2026-11')!.date).toBe('2026-11-30');
		expect(listAudit(db).map((x) => x.label)).toContain('Stand „A“ 10.12.2026 eingetragen');
	});

	it('lehnt Tage in der Zukunft, in anderen Monaten und ungültige ab', () => {
		const a = account('A');
		for (const date of ['2026-12-19', '2026-11-30', '2026-12-32', '']) {
			expect(saveBalances(db, '2026-12', [row(a, 1)], anna, NOW, on(date)).ok).toBe(false);
		}
		expect(balanceCount(db, a)).toBe(0);
		expect(saveBalances(db, '2026-12', [row(a, 1)], anna, NOW, on('2026-12-18')).ok).toBe(true);
	});

	it('Vorbelegung: heute im laufenden Monat (Berliner Zeit), sonst der Monatsletzte', () => {
		expect(lastEntryDate('2026-12', NOW)).toBe('2026-12-18');
		expect(lastEntryDate('2026-12', new Date('2026-12-18T23:30:00Z'))).toBe('2026-12-19');
		expect(lastEntryDate('2026-11', NOW)).toBe('2026-11-30');
	});

	it('„Stände eintragen“: nur ein geänderter Betrag bekommt den neuen Stichtag', () => {
		const [a, b, c] = ['A', 'B', 'C'].map(account);
		const rows = [row(a, 1), row(b, 2), row(c, 3)];
		saveBalances(db, '2026-12', rows, anna, NOW, on('2026-12-05'));
		const loadedAt = loadedOf(a, '2026-12');
		const result = saveBalances(
			db,
			'2026-12',
			[row(a, 1, { loadedAt }), row(b, 20, { loadedAt }), row(c, 3, { loadedAt, comment: 'x' })],
			ben,
			LATER,
			on('2026-12-18')
		);
		expect(result).toEqual({ ok: true, saved: 2 });
		expect([a, b, c].map((id) => getBalance(db, id, '2026-12')!.date)).toEqual([
			'2026-12-05',
			'2026-12-18',
			'2026-12-05'
		]);
	});

	it('Seite des Monats: der Tag lässt sich allein ändern', () => {
		const a = account('A');
		saveBalances(db, '2026-11', [row(a, 1)], anna, NOW);
		const loadedAt = loadedOf(a, '2026-11');
		const save = (date: string) =>
			saveBalances(db, '2026-11', [row(a, 1, { loadedAt })], ben, LATER, on(date, 'all'));
		expect(save('2026-11-30')).toEqual({ ok: true, saved: 0 });
		expect(save('2026-11-20')).toEqual({ ok: true, saved: 1 });
		expect(getBalance(db, a, '2026-11')!.date).toBe('2026-11-20');
	});

	it('Rückgängig holt auch den Stichtag zurück', () => {
		const a = account('A');
		saveBalances(db, '2026-11', [row(a, 1)], anna, NOW, on('2026-11-20'));
		const del = deleteBalance(db, a, '2026-11', loadedOf(a, '2026-11'), anna, NOW);
		if (!del.ok) throw new Error(del.error);
		expect(del.label).toBe('Stand „A“ 20.11.2026');
		expect(restoreBalance(db, del.token, a, anna, NOW).ok).toBe(true);
		expect(getBalance(db, a, '2026-11')!.date).toBe('2026-11-20');
	});

	it('Soll und Abweichung gelten für den Stichtag', () => {
		const a = account('Depot');
		const plan = { fromMonth: '2026-12', startBalanceCents: 1_200_000, rateCents: 0 };
		createSection(db, a, sectionFields(plan), anna, NOW);
		saveBalances(db, '2026-12', [row(a, 1_200_000)], anna, NOW, on('2026-12-10'));
		const s = loadAccountSavings(db, getAccount(db, a)!, NOW);
		// 12.000 € × 5 % ÷ 12 = 50 € im Dezember, davon 10 von 31 Tagen.
		expect(s.sollAtLatest).toBe(1_201_613);
		expect(s.history.at(-1)!.deviation!.cents).toBe(-1613);
		const o = savingsOverview([s], NOW);
		expect([o.latestDate, o.mixedDates]).toEqual(['2026-12-10', false]);
	});
});

describe('Formular „Stände eintragen“ (US-9, T-179)', () => {
	it('leere Felder speichern nichts; vorbelegte Einzahlung allein zählt nicht', () => {
		const ids = ['a', 'b', 'c'].map(account);
		const parsed = parseBalanceForm(
			form([
				['month', '2026-11'],
				['suggested', ''],
				['suggested', '400,00'],
				['suggested', ''],
				['account', ids[0]],
				['balance', '1.234,56'],
				['contribution', '400'],
				['comment', 'Zinsen'],
				['loaded', ''],
				['account', ids[1]],
				['balance', ''],
				['contribution', '400,00'],
				['comment', ''],
				['loaded', ''],
				['account', ids[2]],
				['balance', '-12,30'],
				['contribution', ''],
				['comment', ''],
				['loaded', '1797672440561']
			]),
			ids
		);
		expect(parsed.errors).toEqual({});
		expect(parsed.rows).toEqual([
			{
				accountId: ids[0],
				balanceCents: 123456,
				contributionCents: 40000,
				comment: 'Zinsen',
				loadedAt: null
			},
			{
				accountId: ids[2],
				balanceCents: -1230,
				contributionCents: null,
				comment: '',
				loadedAt: 1797672440561
			}
		]);
	});

	it('Kommentar oder eigene Einzahlung ohne Stand → Fehler, nichts gespeichert (F-M1)', () => {
		const [a, b] = ['a', 'b'].map(account);
		const parsed = parseBalanceForm(
			form([
				['month', '2026-11'],
				['account', a],
				['balance', ''],
				['contribution', ''],
				['comment', 'nur Kommentar'],
				['loaded', ''],
				['suggested', ''],
				['account', b],
				['balance', ' '],
				['contribution', '450'],
				['comment', ''],
				['loaded', ''],
				['suggested', '400,00']
			]),
			[a, b]
		);
		expect(parsed.rows).toBeNull();
		expect(parsed.errors).toEqual({
			[`balance-${a}`]: 'Bitte auch den Stand eintragen.',
			[`balance-${b}`]: 'Bitte auch den Stand eintragen.'
		});
	});

	it('geleertes Feld mit bisherigem Stand löscht nicht, sondern verweist auf den Monat (Annahme 1)', () => {
		const a = account('a');
		const parsed = parseBalanceForm(
			form([
				['month', '2026-11'],
				['account', a],
				['balance', ''],
				['contribution', ''],
				['comment', 'nur Kommentar geändert'],
				['loaded', '123']
			]),
			[a]
		);
		expect(parsed.errors).toEqual({ [`balance-${a}`]: BALANCE_CLEARED });
		// Bei bestehendem Stand geht der Kommentar allein natürlich.
		const comment = parseBalanceForm(
			form([
				['month', '2026-11'],
				['account', a],
				['balance', '100'],
				['comment', 'nur Kommentar geändert'],
				['loaded', '123']
			]),
			[a]
		);
		expect(comment.rows).toEqual([
			{
				accountId: a,
				balanceCents: 10000,
				contributionCents: null,
				comment: 'nur Kommentar geändert',
				loadedAt: 123
			}
		]);
	});

	it('ein ungültiges Feld → nichts gespeichert, Fehler am Feld', () => {
		const [a, b] = ['a', 'b'].map(account);
		const parsed = parseBalanceForm(
			form([
				['month', '2026-13'],
				['account', a],
				['balance', '12,345'],
				['contribution', 'x'],
				['comment', 'y'.repeat(LIMITS.comment + 1)],
				['loaded', ''],
				['account', b],
				['balance', '5'],
				['contribution', ''],
				['comment', ''],
				['loaded', 'abc']
			]),
			[a, b]
		);
		expect(parsed.rows).toBeNull();
		expect(Object.keys(parsed.errors).sort()).toEqual(
			['month', `balance-${a}`, `contribution-${a}`, `comment-${a}`, 'form'].sort()
		);
		const foreign = parseBalanceForm(
			form([
				['month', '2026-11'],
				['account', 'fremd'],
				['balance', '1']
			]),
			[a]
		);
		expect(foreign.errors.form).toBe('Unbekanntes Konto. Bitte die Seite neu laden.');
		const twice = parseBalanceForm(
			form([
				['month', '2026-11'],
				['account', a],
				['balance', '1'],
				['account', a],
				['balance', '2']
			]),
			[a]
		);
		expect(twice.rows).toBeNull();
	});
});

describe('Stand löschen und Rückgängig (US-21)', () => {
	it('löscht sofort, Rückgängig holt alle Felder samt Bearbeiter zurück, einmal', () => {
		const a = account('Tagesgeld');
		saveBalances(db, '2026-05', [row(a, 1370000, { comment: 'Waschmaschine bezahlt' })], ben, NOW);
		const before = getBalance(db, a, '2026-05');
		const del = deleteBalance(db, a, '2026-05', loadedOf(a, '2026-05'), anna, LATER);
		if (!del.ok) throw new Error(del.error);
		expect(del.label).toBe('Stand „Tagesgeld“ 05/2026');
		expect(getBalance(db, a, '2026-05')).toBeNull();
		// Nur für das Konto der Seite und die Person, die gelöscht hat (S-K1).
		expect(restoreBalance(db, del.token, account('Fremd'), anna, LATER).ok).toBe(false);
		expect(restoreBalance(db, del.token, a, ben, LATER).ok).toBe(false);
		expect(restoreBalance(db, del.token, a, anna, LATER)).toEqual({
			ok: true,
			accountId: a,
			month: '2026-05'
		});
		expect(getBalance(db, a, '2026-05')).toEqual(before);
		expect(restoreBalance(db, del.token, a, anna, LATER).ok).toBe(false);
		expect(listAudit(db)[0].label).toBe('Stand „Tagesgeld“ 05/2026 wiederhergestellt');
	});

	it('Leiste nach der Weiterleitung: Text nur für dasselbe Konto, dieselbe Person und Art', () => {
		const a = account('Tagesgeld');
		saveBalances(db, '2026-05', [row(a, 1)], anna, NOW);
		const del = deleteBalance(db, a, '2026-05', loadedOf(a, '2026-05'), anna, NOW);
		if (!del.ok) throw new Error(del.error);
		const label = (kind: string, scope: string, by = anna.id, at = NOW) =>
			undoLabel(db, kind, scope, del.token, by, at);
		expect(label('balance', a)).toBe('Stand „Tagesgeld“ 05/2026');
		expect(label('balance', account('Fremd'))).toBeNull();
		expect(label('balance', a, ben.id)).toBeNull();
		expect(label('savings_plan', a)).toBeNull();
		expect(label('balance', a, anna.id, new Date(NOW.getTime() + UNDO_MS + 1))).toBeNull();
		// Nach „Rückgängig“ zeigt Neuladen die Leiste nicht noch einmal.
		expect(restoreBalance(db, del.token, a, anna, NOW).ok).toBe(true);
		expect(label('balance', a)).toBeNull();
	});

	it('Rückgängig scheitert nach Ablauf, bei neuem Stand im Monat und bei gelöschtem Konto', () => {
		account('Hauptgiro'); // erstes Konto = Hauptkonto, nicht löschbar
		const a = account('Tagesgeld');
		saveBalances(db, '2026-05', [row(a, 1)], anna, NOW);
		const del = deleteBalance(db, a, '2026-05', loadedOf(a, '2026-05'), anna, NOW);
		if (!del.ok) throw new Error();
		const late = new Date(NOW.getTime() + UNDO_MS + 1);
		expect(restoreBalance(db, del.token, a, anna, late).ok).toBe(false);
		saveBalances(db, '2026-05', [row(a, 2)], anna, NOW);
		expect(restoreBalance(db, del.token, a, anna, NOW)).toEqual({
			ok: false,
			error: 'Für den Monat gibt es inzwischen einen neuen Stand.'
		});
		const second = deleteBalance(db, a, '2026-05', loadedOf(a, '2026-05'), anna, NOW);
		if (!second.ok) throw new Error();
		expect(deleteAccount(db, a, anna, NOW).ok).toBe(true);
		expect(restoreBalance(db, second.token, a, anna, NOW)).toEqual({
			ok: false,
			error: 'Das Konto gibt es nicht mehr.'
		});
		expect(restoreBalance(db, 'unbekannt', a, anna, NOW).ok).toBe(false);
	});

	it('veralteter Stand oder fehlender Monat wird nicht gelöscht', () => {
		const a = account('Tagesgeld');
		saveBalances(db, '2026-05', [row(a, 1)], anna, NOW);
		expect(deleteBalance(db, a, '2026-05', 1, anna, NOW).ok).toBe(false);
		// Ohne Zeitpunkt des Ladens keine Löschung (S-K3).
		expect(deleteBalance(db, a, '2026-05', null, anna, NOW)).toEqual({
			ok: false,
			error: 'Bitte die Seite neu laden.'
		});
		expect(getBalance(db, a, '2026-05')).not.toBeNull();
		expect(deleteBalance(db, a, '2026-04', 1, anna, NOW)).toEqual({
			ok: false,
			error: 'Stand nicht gefunden.'
		});
	});

	it('Wiederherstellen ohne die gelöschte Person: Bearbeiter bleibt leer (S-K2)', () => {
		const a = account('Tagesgeld');
		saveBalances(db, '2026-05', [row(a, 1)], ben, NOW);
		const del = deleteBalance(db, a, '2026-05', loadedOf(a, '2026-05'), anna, NOW);
		if (!del.ok) throw new Error();
		db.delete(person).where(eq(person.id, ben.id)).run();
		expect(restoreBalance(db, del.token, a, anna, NOW).ok).toBe(true);
		expect(getBalance(db, a, '2026-05')).toMatchObject({ updatedBy: null, updatedByName: null });
	});
});

describe('Sparplan (US-11)', () => {
	it('Abschnitte anlegen; gleicher Monat doppelt und mehr als 20 werden abgelehnt', () => {
		const a = account('ETF');
		expect(createSection(db, a, sectionFields(), anna, NOW).ok).toBe(true);
		expect(createSection(db, a, sectionFields(), anna, NOW)).toEqual({
			ok: false,
			field: 'fromMonth',
			error: 'Ab diesem Monat gibt es schon einen Abschnitt.'
		});
		for (let i = 1; i < LIMITS.savingsSections; i++) {
			const month = `2026-${String(i % 12 || 12).padStart(2, '0')}`;
			const year = i > 12 ? '2027' : '2026';
			expect(
				createSection(db, a, sectionFields({ fromMonth: `${year}${month.slice(4)}` }), anna, NOW).ok
			).toBe(true);
		}
		expect(sectionCount(db, a)).toBe(LIMITS.savingsSections);
		expect(createSection(db, a, sectionFields({ fromMonth: '2030-01' }), anna, NOW)).toEqual({
			ok: false,
			error: 'Höchstens 20 Abschnitte je Konto.'
		});
		expect(createSection(db, 'fehlt', sectionFields(), anna, NOW).ok).toBe(false);
	});

	it('Ändern mit Konfliktprüfung; Protokoll ohne Beträge', () => {
		const a = account('ETF');
		const r = createSection(db, a, sectionFields(), anna, NOW);
		if (!r.ok) throw new Error();
		const loaded = getSection(db, r.id)!.updatedAt.getTime();
		expect(
			updateSection(db, r.id, sectionFields({ rateCents: 50000 }), null, ben, LATER)
		).toMatchObject({ ok: false, field: 'form' });
		expect(
			updateSection(db, r.id, sectionFields({ rateCents: 50000 }), loaded, ben, LATER).ok
		).toBe(true);
		expect(getSection(db, r.id)!.rateCents).toBe(50000);
		// Formular von vorher ist jetzt veraltet.
		expect(
			updateSection(db, r.id, sectionFields({ rateCents: 60000 }), loaded, anna, LATER).ok
		).toBe(false);
		const other = createSection(db, a, sectionFields({ fromMonth: '2026-07' }), anna, NOW);
		if (!other.ok) throw new Error();
		const fresh = getSection(db, r.id)!.updatedAt.getTime();
		expect(
			updateSection(db, r.id, sectionFields({ fromMonth: '2026-07' }), fresh, anna, LATER)
		).toMatchObject({ ok: false, field: 'fromMonth' });
		expect(updateSection(db, 'fehlt', sectionFields(), 1, anna, LATER).ok).toBe(false);
		expect(listAudit(db).map((e) => e.label)).toContain('Sparplan „ETF“ ab 01/2025 geändert');
	});

	it('Löschen sofort mit Rückgängig, gleiche ID und Felder', () => {
		const a = account('ETF');
		const r = createSection(
			db,
			a,
			sectionFields({ targetCents: 3000000, targetMonth: '2028-12' }),
			anna,
			NOW
		);
		if (!r.ok) throw new Error();
		const before = getSection(db, r.id);
		const del = deleteSection(db, r.id, anna, NOW);
		if (!del.ok) throw new Error();
		expect(del).toMatchObject({ accountId: a, label: 'Abschnitt ab 01/2025' });
		expect(listSections(db, a)).toEqual([]);
		expect(restoreSection(db, del.token, account('Fremd'), anna, NOW).ok).toBe(false);
		expect(restoreSection(db, del.token, a, ben, NOW).ok).toBe(false);
		expect(restoreSection(db, del.token, a, anna, NOW)).toEqual({ ok: true, id: r.id });
		expect(getSection(db, r.id)).toEqual(before);
		expect(restoreSection(db, del.token, a, anna, NOW).ok).toBe(false);
		expect(deleteSection(db, 'fehlt', anna, NOW).ok).toBe(false);
	});

	it('Rückgängig scheitert, wenn es den Monat inzwischen wieder gibt oder das Konto fehlt', () => {
		account('Hauptgiro');
		const a = account('ETF');
		const r = createSection(db, a, sectionFields(), anna, NOW);
		if (!r.ok) throw new Error();
		const del = deleteSection(db, r.id, anna, NOW);
		if (!del.ok) throw new Error();
		createSection(db, a, sectionFields(), anna, NOW);
		expect(restoreSection(db, del.token, a, anna, NOW)).toEqual({
			ok: false,
			error: 'Ab diesem Monat gibt es schon einen Abschnitt.'
		});
		const again = deleteSection(db, listSections(db, a)[0].id, anna, NOW);
		if (!again.ok) throw new Error();
		deleteAccount(db, a, anna, NOW);
		expect(restoreSection(db, again.token, a, anna, NOW).ok).toBe(false);
	});

	it('Formular: Rendite in Prozent, Rhythmus, Ziel mit Monat oder nur Zielmonat, Fehler je Feld', () => {
		const ok = parseSectionForm(
			form([
				['fromMonth', '2026-02'],
				['start', ''],
				['rate', '1.000'],
				['rhythm', 'quarterly'],
				['returnPct', '2,75'],
				['target', '30.000'],
				['targetMonth', '2028-12'],
				['loaded', '123']
			])
		);
		expect(ok.fields).toEqual({
			fromMonth: '2026-02',
			startBalanceCents: null,
			rateCents: 100000,
			rateMonths: rhythmMask('quarterly', '2026-02'),
			returnMilliPct: 2750,
			targetCents: 3000000,
			targetMonth: '2028-12'
		});
		expect(ok.loadedAt).toBe(123);
		const bad = parseSectionForm(
			form([
				['fromMonth', '2026-13'],
				['start', 'x'],
				['rate', '-5'],
				['rhythm', 'weekly'],
				['returnPct', '25'],
				['target', '0'],
				['targetMonth', 'irgendwann'],
				['loaded', 'abc']
			])
		);
		expect(bad.fields).toBeNull();
		expect(Object.keys(bad.errors).sort()).toEqual(
			['fromMonth', 'start', 'rate', 'rhythm', 'returnPct', 'target', 'targetMonth', 'form'].sort()
		);
		const order = parseSectionForm(
			form([
				['fromMonth', '2026-02'],
				['targetMonth', '2025-12'],
				['target', '100']
			])
		);
		expect(order.errors).toEqual({ targetMonth: 'Der Zielmonat liegt vor dem Beginn.' });
		const monthOnly = parseSectionForm(
			form([
				['fromMonth', '2026-02'],
				['targetMonth', '2027-12']
			])
		);
		expect(monthOnly.errors).toEqual({});
		expect(monthOnly.fields).toMatchObject({ targetCents: null, targetMonth: '2027-12' });
	});

	it('„wie bisher“ übernimmt die Ratenmonate, statt sie mit dem Beginn zu verschieben (F-K7)', () => {
		const jan = rhythmMask('quarterly', '2025-01');
		const kept = parseSectionForm(
			form([
				['fromMonth', '2026-02'],
				['rhythm', 'keep'],
				['mask', String(jan)]
			])
		);
		expect(kept.fields?.rateMonths).toBe(jan);
		expect(kept.fields?.rateMonths).not.toBe(rhythmMask('quarterly', '2026-02'));
		for (const mask of ['', '0', '4096', 'x']) {
			const bad = parseSectionForm(
				form([
					['fromMonth', '2026-02'],
					['rhythm', 'keep'],
					['mask', mask]
				])
			);
			expect(bad.errors.rhythm).toBe('Bitte einen Rhythmus wählen.');
		}
	});

	it('Rendite: Komma, Punkt, Minus, Prozentzeichen; höchstens ±20 %', () => {
		expect(parseMilliPct('')).toEqual({ ok: true, milli: 0 });
		expect(parseMilliPct('5')).toEqual({ ok: true, milli: 5000 });
		expect(parseMilliPct('3.8 %')).toEqual({ ok: true, milli: 3800 });
		expect(parseMilliPct('−1,5')).toEqual({ ok: true, milli: -1500 });
		expect(parseMilliPct('-0')).toEqual({ ok: true, milli: 0 });
		expect(parseMilliPct('20,001').ok).toBe(false);
		expect(parseMilliPct('1,2345').ok).toBe(false);
		expect(parseMilliPct('abc').ok).toBe(false);
	});
});

describe('Sicht auf die Sparkonten (Bilder 1, 6)', () => {
	beforeEach(() => {
		const seeded = seedFinanceFixture(db, anna, new Map([['Anna', anna.id]]));
		seedSavingsFixture(db, anna, seeded);
	});

	it('ETF-Depot: Stand 11/2026 22.140,00 gegen Soll 22.878,65 (T-270), Lücke im August', () => {
		const etf = loadSavings(db, NOW).find((s) => s.account.name === 'ETF-Depot')!;
		expect(etf.latest?.balanceCents).toBe(2214000);
		expect(etf.sollAtLatest).toBe(2287865);
		expect(etf.deviation).toEqual({ cents: -73865, tenthsPct: -32 });
		const august = etf.history.find((h) => h.month === '2026-08')!;
		expect(august).toMatchObject({ entry: null, change: null, soll: 2140001 });
		expect(etf.history.find((h) => h.month === '2026-09')!.change).toBeNull();
		expect(etf.target).toMatchObject({ targetCents: 3000000, targetMonth: '2028-12' });
		expect(lastClosedMonth(NOW)).toBe('2026-11');
		// Prognose fürs Diagramm schließt an den Verlauf an und reicht bis zum Zielmonat.
		expect(etf.forecast[0].month).toBe('2026-12');
		expect(etf.forecast.at(-1)!.month).toBe('2028-12');
		expect(etf.forecast[0].cents).toBeGreaterThan(etf.history.at(-1)!.soll!);
		// Fortschreibungen vom Stand 11/2026 bis zum Ende der Prognose.
		expect(etf.projection[0].month).toBe('2026-12');
		expect(etf.projection.at(-1)!.month).toBe('2028-12');
		// 738,65 € unter Soll gestartet: bleibt darunter.
		expect(etf.projection.at(-1)!.cents).toBeLessThan(etf.forecast.at(-1)!.cents);
		expect(etf.historic!.returnMilliPct).toBeLessThan(5000);
		expect(etf.historic!.curve.at(-1)!.month).toBe('2028-12');
	});

	it('Prognose auch ohne Stand gleich nach dem Anlegen des Sparplans, nicht bei archivierten Konten', () => {
		const fresh = account('Neues Depot');
		createSection(
			db,
			fresh,
			sectionFields({ fromMonth: '2026-12', targetCents: null, targetMonth: '2040-06' }),
			anna,
			NOW
		);
		const view = loadSavings(db, NOW).find((s) => s.account.id === fresh)!;
		expect(view.history.map((h) => h.month)).toEqual(['2026-12']);
		expect(view.forecast[0].month).toBe('2027-01');
		expect(view.forecast.at(-1)!.month).toBe('2040-06');
		expect(view.target).toMatchObject({ targetCents: null, targetMonth: '2040-06' });
		expect(view.target!.sollAtTarget).toBe(view.forecast.at(-1)!.cents);
		expect(setAccountArchived(db, fresh, true, anna, NOW).ok).toBe(true);
		expect(loadSavings(db, NOW).find((s) => s.account.id === fresh)!.forecast).toEqual([]);
	});

	it('Übersicht: Vermögen aus den letzten Ständen, fehlende Stände und Konten unter Soll', () => {
		const overview = savingsOverview(loadSavings(db, NOW), NOW);
		expect(overview).toEqual({
			month: '2026-11',
			totalCents: 498000 + 1695000 + 2214000,
			latestDate: '2026-11-30',
			mixedDates: false,
			missing: [],
			belowTarget: [
				expect.objectContaining({ name: 'Tagesgeld' }),
				expect.objectContaining({ name: 'ETF-Depot' })
			],
			withPlan: 2,
			missingAttorney: []
		});
		expect(overview.belowTarget.every((x) => x.missingCents > 0)).toBe(true);
		const january = savingsOverview(
			loadSavings(db, new Date('2027-01-05T10:00:00Z')),
			new Date('2027-01-05T10:00:00Z')
		);
		expect(january.missing).toEqual(['Hauptgiro', 'Tagesgeld', 'ETF-Depot']);
	});

	it('Übersicht nennt aktive Konten ohne Vollmacht, archivierte nicht', () => {
		const [open, done, old] = ['Ohne', 'Mit', 'Archiviert'].map(account);
		db.update(finAccount).set({ powerOfAttorney: 'Ben' }).where(eq(finAccount.id, done)).run();
		expect(setAccountArchived(db, old, true, anna, NOW).ok).toBe(true);
		const ids = savingsOverview(loadSavings(db, NOW), NOW).missingAttorney.map((a) => a.id);
		expect(ids).toContain(open);
		expect(ids).not.toContain(done);
		expect(ids).not.toContain(old);
	});

	it('fehlende Stände: früherer Stand oder laufender Sparplan nötig, spätere zählen nicht (F-M3)', () => {
		const [late, plan, future] = ['Erst Dezember', 'Neuer Plan', 'Plan ab 2027'].map(account);
		// Nur ein Stand nach dem geprüften Monat → nicht „fehlend“.
		saveBalances(db, '2026-12', [row(late, 1)], anna, new Date('2026-12-28T10:00:00Z'));
		createSection(db, plan, sectionFields({ fromMonth: '2026-11' }), anna, NOW);
		createSection(db, future, sectionFields({ fromMonth: '2027-01' }), anna, NOW);
		const overview = savingsOverview(loadSavings(db, NOW), NOW);
		expect(overview.missing).toEqual(['Neuer Plan']);
	});

	it('Liquiditätsverlauf nimmt den Startstand aus dem Monatsstand (US-22)', () => {
		const view = loadPlanView(db, null, NOW).view!;
		const main = view.liquidity.find((l) => l.account.name === 'Hauptgiro')!;
		expect(main.start).toEqual({
			kind: 'balance',
			month: '2026-11',
			date: '2026-11-30',
			balanceCents: 498000,
			stale: false
		});
		// 4.980,00 am 30.11. minus Gehalt 3.420,00 am 28.11. (T-260).
		expect(main.result.startCents).toBe(156000);
		// Ohne Haken gilt wieder der Startstand von Hand.
		const acc = getAccount(db, main.account.id)!;
		updateAccount(
			db,
			acc.id,
			{
				...accountFields(acc.name),
				isMain: true,
				liquidity: true,
				cycleStartDay: 28,
				startBalanceCents: 120000,
				bufferCents: 100000
			},
			anna,
			NOW,
			{ liquidityChosen: true }
		);
		const manual = loadPlanView(db, null, NOW).view!.liquidity.find(
			(l) => l.account.id === acc.id
		)!;
		expect(manual.start).toEqual({ kind: 'manual' });
		expect(manual.result.startCents).toBe(120000);
	});

	it('Liquiditätsverlauf trifft einen Stand mitten im Zyklus an dessen Stichtag (Issue #224)', () => {
		const id = loadPlanView(db, null, NOW).view!.liquidity[0].account.id;
		const entry = { date: '2026-12-10', scope: 'changed' } as const;
		saveBalances(db, '2026-12', [row(id, 321_000)], anna, NOW, entry);
		const { start, result } = loadPlanView(db, null, NOW).view!.liquidity[0];
		expect(start).toMatchObject({ date: '2026-12-10', stale: false });
		expect(result.days.filter((d) => d.date <= '2026-12-10').at(-1)!.balance).toBe(321_000);
	});

	it('Konto mit Ständen nur archivieren; mit Sparplan allein löschbar, er geht mit (E1, T-178)', () => {
		const a = account('Bauspar');
		saveBalances(db, '2026-11', [row(a, 1)], anna, NOW);
		createSection(db, a, sectionFields(), anna, NOW);
		expect([balanceCount(db, a), sectionCount(db, a)]).toEqual([1, 1]);
		expect(deleteAccount(db, a, anna, NOW)).toEqual({
			ok: false,
			error: 'Das Konto hat Monatsstände. Bitte archivieren.'
		});
		// Auch die Datenbank lässt es nicht zu (Fremdschlüssel restrict).
		expect(() => db.delete(finAccount).where(eq(finAccount.id, a)).run()).toThrow();
		deleteBalance(db, a, '2026-11', loadedOf(a, '2026-11'), anna, NOW);
		expect(deleteAccount(db, a, anna, NOW).ok).toBe(true);
		expect(db.select().from(finBalance).where(eq(finBalance.accountId, a)).all()).toEqual([]);
		expect(db.select().from(finSavingsPlan).where(eq(finSavingsPlan.accountId, a)).all()).toEqual(
			[]
		);
	});

	it('kein Protokolleintrag enthält einen Betrag (E-16, T-184)', () => {
		const amounts = [
			...listBalances(db).map((b) => b.balanceCents),
			...listSections(db).map((s) => s.rateCents)
		];
		const digits = amounts.flatMap((c) => [
			String(Math.abs(c)),
			(Math.abs(c) / 100).toFixed(2).replace('.', ',')
		]);
		for (const entry of listAudit(db, -1)) {
			for (const d of digits.filter((x) => x.length >= 4)) expect(entry.label).not.toContain(d);
		}
	});
});

describe('Steuern am Depot (Freistellungsauftrag, Ansicht „mit Steuern“)', () => {
	const accountForm = (extra: [string, string][] = []) =>
		form([['name', 'ETF'], ['kind', 'depot'], ...extra]);

	it('Formular: Freistellungsauftrag, Teilfreistellung und Kirchensteuer; Fehler je Feld', () => {
		const ok = parseAccountForm(
			accountForm([
				['taxAllowance', '1.000'],
				['partialExemption', '3000'],
				['churchTax', '900']
			]),
			[]
		);
		expect(ok.fields).toMatchObject({
			taxAllowanceCents: 100_000,
			partialExemptionBp: 3000,
			churchTaxBp: 900
		});
		const bad = parseAccountForm(
			accountForm([
				['taxAllowance', '-5'],
				['partialExemption', '4200'],
				['churchTax', '700']
			]),
			[]
		);
		expect(Object.keys(bad.errors).sort()).toEqual([
			'churchTax',
			'partialExemption',
			'taxAllowance'
		]);
		// Ohne die Felder (andere Kontoart) bleiben die gespeicherten Werte unberührt.
		const none = parseAccountForm(
			form([
				['name', 'Giro'],
				['kind', 'giro']
			]),
			[]
		);
		expect(none.fields).not.toHaveProperty('taxAllowanceCents');
		expect(none.fields).not.toHaveProperty('churchTaxBp');
	});

	it('Speichern behält die Steuerwerte, wenn das Formular sie nicht schickt', () => {
		const a = account('ETF');
		updateAccount(
			db,
			a,
			{
				...accountFields('ETF', { kind: 'depot', isMain: true }),
				taxAllowanceCents: 80_000,
				churchTaxBp: 800
			},
			anna,
			NOW
		);
		updateAccount(
			db,
			a,
			accountFields('ETF', { kind: 'depot', isMain: true, bank: 'Neu' }),
			anna,
			NOW
		);
		expect(getAccount(db, a)).toMatchObject({
			bank: 'Neu',
			taxAllowanceCents: 80_000,
			partialExemptionBp: 3000,
			churchTaxBp: 800
		});
	});

	it('nur Depots werden versteuert; Altersvorsorge und Tagesgeld nie', () => {
		const depot = getAccount(db, account('ETF'))!;
		expect(taxSettingsOf({ ...depot, kind: 'depot' })).toEqual({
			allowanceCents: 0,
			partialExemptionBp: 3000,
			churchTaxBp: 0
		});
		expect(taxSettingsOf({ ...depot, kind: 'pension' })).toBeNull();
		expect(taxSettingsOf({ ...depot, kind: 'savings' })).toBeNull();
	});

	it('mit Steuern liegen Soll und Prognose unter dem Soll ohne Steuern, der Stand bleibt', () => {
		const a = account('ETF');
		updateAccount(
			db,
			a,
			{ ...accountFields('ETF', { kind: 'depot', isMain: true }), taxAllowanceCents: 100_000 },
			anna,
			NOW
		);
		createSection(db, a, sectionFields({ targetMonth: '2035-12' }), anna, NOW);
		saveBalances(db, '2026-11', [row(a, 2_200_000)], anna, NOW);
		const acc = getAccount(db, a)!;
		const plain = loadAccountSavings(db, acc, NOW);
		const taxed = loadAccountSavings(db, acc, NOW, true);
		expect(taxed.latest).toEqual(plain.latest);
		expect(taxed.forecast.at(-1)!.month).toBe('2035-12');
		expect(taxed.target!.sollAtTarget!).toBeLessThan(plain.target!.sollAtTarget!);
		const paid = [...taxed.curve, ...taxed.forecast].reduce((sum, p) => sum + p.tax, 0);
		expect(paid).toBeGreaterThan(0);
		// Ohne „mit Steuern“ wird nichts abgezogen.
		expect([...plain.curve, ...plain.forecast].every((p) => p.tax === 0)).toBe(true);
	});

	it('Entnahmeplan nur für aktive Depots mit Sparplan, ab dem Monat nach dem Zielmonat (Issue #156)', () => {
		const plan = (s: AccountSavings, basis?: WithdrawalBasis) =>
			accountWithdrawal(s, NOW, withdrawalAssumptions(db), basis);
		const a = account('ETF');
		const depot = {
			...accountFields('ETF', { kind: 'depot', isMain: true }),
			taxAllowanceCents: 100_000
		};
		updateAccount(db, a, depot, anna, NOW);
		expect(plan(loadAccountSavings(db, getAccount(db, a)!, NOW))).toBeUndefined();
		createSection(db, a, sectionFields({ targetMonth: '2035-12' }), anna, NOW);
		const s = loadAccountSavings(db, getAccount(db, a)!, NOW);
		// Ohne Stand gibt es nur die Prognose (Soll) – auch wenn „ab Stand“ gewünscht ist.
		const view = plan(s)!;
		expect(view.basis).toBe('soll');
		expect(view.options.map((o) => [o.basis, o.available])).toEqual([
			['stand', false],
			['bisher', false],
			['soll', true]
		]);
		const soll = view.plan!;
		expect(soll.start).toEqual({ month: '2036-01', reason: 'targetMonth' });
		// Kapital = Soll ohne Steuern im Zielmonat, in heutiger Kaufkraft entsprechend weniger.
		expect(soll.nominalCents).toBe(s.target!.sollAtTarget);
		expect(soll.capitalCents).toBeLessThan(soll.nominalCents);
		expect(soll.basisCents).toBeLessThan(soll.nominalCents);
		// Ohne eingerichtete Rente gelten deren Vorbelegungen.
		expect(soll.assumptions).toEqual({ inflationMilliPct: 2000, returnAfterMilliPct: 3000 });
		expect(soll.variants.map((v) => v.years)).toEqual([null, 15, 20, 25, 30]);
		expect(soll.variants.every((v) => v.netAverageCents! <= v.drawCents)).toBe(true);

		// Mit Stand ist „ab Stand“ der Standard; die bisherige Rendite braucht drei Monate Abstand.
		saveBalances(db, '2026-08', [row(a, 2_050_000)], anna, NOW);
		saveBalances(db, '2026-11', [row(a, 2_200_000)], anna, NOW);
		const withStand = loadAccountSavings(db, getAccount(db, a)!, NOW);
		const standView = plan(withStand)!;
		expect(standView.basis).toBe('stand');
		expect(standView.options.every((o) => o.available)).toBe(true);
		expect(standView.plan!.capitalCents).not.toBe(soll.capitalCents);
		const historic = plan(withStand, 'bisher')!;
		expect(historic.basis).toBe('bisher');
		// Die bisherige Rendite zählt bis zum Beginn, danach gilt für alle die Rendite der Rente.
		expect(historic.plan!.nominalCents).not.toBe(standView.plan!.nominalCents);
		expect(historic.plan!.assumptions).toEqual(standView.plan!.assumptions);
		expect(plan(withStand, 'soll')!.plan!.capitalCents).toBe(soll.capitalCents);

		const savings = getAccount(db, account('Tagesgeld'))!;
		expect(plan({ ...s, account: savings })).toBeUndefined();
		expect(plan({ ...s, account: { ...s.account, archivedAt: NOW } })).toBeUndefined();
		// Ohne Ende der Sparphase: vorgesehen, aber nicht berechenbar.
		expect(plan({ ...s, target: null })).toMatchObject({ hasEnd: false, plan: null });
	});
});

describe('Vermögenswirksame Leistungen (Issue #175)', () => {
	const vlForm = (extra: [string, string][]) =>
		parseAccountForm(form([['name', 'VL'], ['kind', 'vl'], ...extra]), []);

	function vlAccount(extra: Partial<AccountFields> = {}) {
		const r = createAccount(db, accountFields('VL', { kind: 'vl', ...extra }), anna, NOW);
		if (!r.ok) throw new Error(r.error);
		return r.id;
	}
	const rates = sectionFields({ startBalanceCents: 0, rateCents: 4000, returnMilliPct: 0 });
	const load = (id: string) => loadAccountSavings(db, getAccount(db, id)!, NOW);

	it('Formular: beide Monate, leer wird null, ohne die Felder bleibt der bisherige Wert', () => {
		const both = [
			['vlStart', '2024-01'],
			['vlAvailable', '2031-01']
		] as [string, string][];
		expect(vlForm(both).fields).toMatchObject({
			kind: 'vl',
			vlStartMonth: '2024-01',
			vlAvailableFrom: '2031-01'
		});
		const empty = vlForm([
			['vlStart', ''],
			['vlAvailable', '']
		]);
		expect(empty.fields).toMatchObject({ vlStartMonth: null, vlAvailableFrom: null });
		expect(vlForm([]).fields).not.toHaveProperty('vlStartMonth');
	});

	it('Formular: kein Monat und eine Auszahlung vor dem Ende der Sparphase werden abgelehnt', () => {
		const available = (month: string) =>
			vlForm([
				['vlStart', '2024-04'],
				['vlAvailable', month]
			]);
		expect(available('2030-03').errors).toHaveProperty('vlAvailable');
		expect(available('2030-04').errors).toEqual({});
		expect(available('bald').errors).toHaveProperty('vlAvailable');
		expect(vlForm([['vlStart', '2024-13']]).errors).toHaveProperty('vlStart');
	});

	it('das Soll wächst nur sechs Jahre, die Prognose reicht bis zum Ende der Ruhezeit', () => {
		const a = vlAccount();
		createSection(db, a, rates, anna, NOW);
		const s = load(a);
		expect(s.vl).toEqual({ start: '2025-01', restFrom: '2031-01', availableFrom: '2032-01' });
		expect(s.sectionCount).toBe(1);
		expect(s.forecast.at(-1)).toMatchObject({ month: '2031-12', cents: 72 * 4000 });
		expect(s.target).toMatchObject({ targetMonth: '2031-12', sollAtTarget: 72 * 4000 });
		// Gespeichert bleibt nur der eigene Abschnitt.
		expect(listSections(db, a)).toHaveLength(1);
	});

	it('ein laufender Vertrag zählt ab der ersten Rate, nicht ab dem Sparplan', () => {
		const a = vlAccount({ vlStartMonth: '2021-01', vlAvailableFrom: '2028-01' });
		createSection(db, a, { ...rates, fromMonth: '2026-11', startBalanceCents: 280_000 }, anna, NOW);
		saveBalances(db, '2026-11', [row(a, 284_000)], anna, NOW);
		const s = load(a);
		// Nur noch November und Dezember 2026 mit Rate, danach ruht der Vertrag.
		expect(s.target).toMatchObject({ targetMonth: '2027-12', sollAtTarget: 288_000 });
		expect(s.projection.find((p) => p.month === '2027-12')!.cents).toBe(288_000);
	});

	it('andere Kontoarten behalten ihre Raten, auch mit einem früheren Vertragsbeginn', () => {
		const a = vlAccount({ kind: 'savings', vlStartMonth: '2010-01' });
		createSection(db, a, rates, anna, NOW);
		expect(load(a)).toMatchObject({ vl: null, target: null });
		expect(load(a).forecast.at(-1)!.rate).toBe(4000);
	});
});

describe('Einmalzahlungen in Depots', () => {
	const deposit = (month: string, amountCents: number, comment = '') => ({
		month,
		everyMonths: 0,
		toMonth: null as string | null,
		amountCents,
		comment
	});
	const account = (name: string, kind: AccountFields['kind'] = 'depot') => {
		const r = createAccount(db, accountFields(name, { kind }), anna, NOW);
		if (!r.ok) throw new Error(r.error);
		return r.id;
	};
	const add = (accountId: string, month: string, cents: number) => {
		const r = createDeposit(db, accountId, deposit(month, cents), anna, NOW);
		if (!r.ok) throw new Error(r.error);
		return r.id;
	};
	const section = (extra: Partial<SectionFields> = {}): SectionFields => ({
		fromMonth: '2026-09',
		startBalanceCents: 100_000,
		rateCents: 10_000,
		rateMonths: ALL_MONTHS,
		returnMilliPct: 0,
		targetCents: null,
		targetMonth: '2027-03',
		...extra
	});
	const form = (entries: Record<string, string>) => {
		const f = new FormData();
		for (const [k, v] of Object.entries(entries)) f.set(k, v);
		return f;
	};

	it('erhöhen das Soll ab ihrem Monat, mehrere im selben Monat zählen zusammen', () => {
		const id = account('Depot A');
		createSection(db, id, section(), anna, NOW);
		add(id, '2026-10', 50_000);
		add(id, '2026-10', 5_000);
		const s = loadAccountSavings(db, getAccount(db, id)!, NOW);
		expect(s.curve.map((p) => [p.month, p.cents])).toEqual([
			['2026-09', 110_000],
			['2026-10', 175_000],
			['2026-11', 185_000]
		]);
	});

	it('gehen am Monatsanfang ein und werden mitverzinst', () => {
		const id = account('Depot A');
		createSection(db, id, section({ returnMilliPct: 12_000 }), anna, NOW);
		add(id, '2026-09', 90_000);
		// (1.000 + 100 + 900) € × 1,01
		expect(loadAccountSavings(db, getAccount(db, id)!, NOW).curve[0].cents).toBe(202_000);
	});

	it('zählen in Prognose, Fortschreibung ab Stand und Entnahmeplan', () => {
		const id = account('Depot A');
		createSection(db, id, section(), anna, NOW);
		saveBalances(
			db,
			'2026-11',
			[
				{
					accountId: id,
					balanceCents: 200_000,
					contributionCents: null,
					comment: '',
					loadedAt: null
				}
			] as BalanceRowFields[],
			anna,
			NOW
		);
		const before = loadAccountSavings(db, getAccount(db, id)!, NOW);
		add(id, '2027-02', 500_000);
		const after = loadAccountSavings(db, getAccount(db, id)!, NOW);
		const last = (c: { cents: number }[]) => c.at(-1)!.cents;
		const nominal = (s: AccountSavings) =>
			accountWithdrawal(s, NOW, withdrawalAssumptions(db))!.plan!.nominalCents;
		expect(last(after.forecast) - last(before.forecast)).toBe(500_000);
		expect(last(after.projection) - last(before.projection)).toBe(500_000);
		expect(nominal(after) - nominal(before)).toBe(500_000);
	});

	it('gelten nur für ihr Konto; vor dem Beginn des Sparplans ändern sie nichts', () => {
		const a = account('Depot A');
		const b = account('Depot B');
		for (const id of [a, b]) createSection(db, id, section(), anna, NOW);
		add(a, '2026-10', 50_000);
		add(b, '2026-08', 50_000);
		const end = (id: string) =>
			loadAccountSavings(db, getAccount(db, id)!, NOW).curve.at(-1)!.cents;
		expect(end(a)).toBe(180_000);
		expect(end(b)).toBe(130_000);
	});

	it('lassen sich nur bei Depots anlegen und höchstens 100 je Konto', () => {
		expect(
			createDeposit(db, account('Tagesgeld X', 'savings'), deposit('2027-01', 100), anna, NOW)
		).toEqual({ ok: false, error: 'Einmalzahlungen gibt es nur bei Depots.' });
		const id = account('Depot A');
		for (let i = 0; i < LIMITS.depositsPerAccount; i++) add(id, '2027-01', 100);
		expect(createDeposit(db, id, deposit('2027-01', 100), anna, NOW).ok).toBe(false);
		expect(depositCount(db, id)).toBe(LIMITS.depositsPerAccount);
	});

	it('ändern mit veraltetem Formular wird abgelehnt', () => {
		const id = add(account('Depot A'), '2027-01', 100);
		expect(updateDeposit(db, id, deposit('2027-02', 200), 1, ben, LATER)).toMatchObject({
			ok: false,
			field: 'form'
		});
		expect(updateDeposit(db, id, deposit('2027-02', 200), NOW.getTime(), ben, LATER).ok).toBe(true);
		expect(getDeposit(db, id)).toMatchObject({ month: '2027-02', amountCents: 200 });
	});

	it('löschen und rückgängig: nur dieselbe Person, dasselbe Konto und einmal', () => {
		const accountId = account('Depot A');
		const id = add(accountId, '2027-01', 100);
		const original = getDeposit(db, id);
		const r = deleteDeposit(db, id, anna, LATER);
		if (!r.ok) throw new Error(r.error);
		expect(r.label).toBe('Zahlung 01/2027');
		expect(listDeposits(db, accountId)).toEqual([]);
		expect(restoreDeposit(db, r.token, accountId, ben, LATER).ok).toBe(false);
		expect(restoreDeposit(db, r.token, account('Depot B'), anna, LATER).ok).toBe(false);
		expect(restoreDeposit(db, r.token, accountId, anna, LATER).ok).toBe(true);
		expect(getDeposit(db, id)).toEqual(original);
		expect(restoreDeposit(db, r.token, accountId, anna, LATER).ok).toBe(false);
		expect(deleteDeposit(db, crypto.randomUUID(), anna, LATER).ok).toBe(false);
	});

	it('gehen mit dem Konto; das Protokoll nennt keinen Betrag', () => {
		// Das erste Konto ist Hauptkonto und nicht löschbar.
		account('Giro X', 'giro');
		const id = account('Depot A');
		add(id, '2027-01', 123_456);
		expect(listAudit(db, 1)[0].label).toBe('Einmalzahlung „Depot A“ 01/2027 angelegt');
		expect(deleteAccount(db, id, anna, LATER).ok).toBe(true);
		expect(listDeposits(db)).toEqual([]);
	});

	it('stehen im Export auf einem eigenen Blatt, ohne Zahlungen fehlt es', () => {
		const id = account('Depot A');
		const sheet = () =>
			exportSheets(loadExportData(db, new Map(), NOW)).find((s) => s.name === 'Einmalzahlungen');
		expect(sheet()).toBeUndefined();
		createDeposit(db, id, deposit('2027-01', 50_000, 'Bonus'), anna, NOW);
		expect(sheet()!.rows[1]).toEqual([
			'Depot A',
			{ date: '2027-01-01' },
			'einmalig',
			null,
			{ euro: 50_000 },
			'Bonus'
		]);
	});

	it('wiederkehrend: jedes Jahr im Soll und in der Prognose, bis zum Ende', () => {
		const id = account('Depot A');
		createSection(
			db,
			id,
			section({ fromMonth: '2025-01', startBalanceCents: 0, rateCents: 0, targetMonth: '2030-12' }),
			anna,
			NOW
		);
		createDeposit(
			db,
			id,
			{ ...deposit('2025-03', 100_000), everyMonths: 12, toMonth: '2028-12' },
			anna,
			NOW
		);
		const s = loadAccountSavings(db, getAccount(db, id)!, NOW);
		const all = [...s.curve, ...s.forecast];
		expect(all.filter((p) => p.extra).map((p) => p.month)).toEqual([
			'2025-03',
			'2026-03',
			'2027-03',
			'2028-03'
		]);
		expect(all.at(-1)).toMatchObject({ month: '2030-12', cents: 400_000 });
	});

	it('Formular wiederkehrend: „bis“ nur mit Abstand, nicht vor dem Beginn', () => {
		const base = { month: '2027-03', amount: '100', toMonth: '2030-03' };
		expect(parseDepositForm(form({ ...base, every: '12' })).fields).toMatchObject({
			everyMonths: 12,
			toMonth: '2030-03'
		});
		expect(parseDepositForm(form({ ...base, every: '0' })).fields!.toMonth).toBeNull();
		expect(
			parseDepositForm(form({ ...base, every: '12', toMonth: '' })).fields!.toMonth
		).toBeNull();
		for (const toMonth of ['2027-02', '2030-']) {
			expect(parseDepositForm(form({ ...base, every: '12', toMonth })).errors.toMonth).toBeTruthy();
		}
		expect(parseDepositForm(form({ ...base, every: '5' })).errors.every).toBeTruthy();
	});

	it('Formular: Monat und Jahr einzeln, Betrag über 0', () => {
		expect(
			parseDepositForm(
				form({ 'month-monat': '03', 'month-jahr': '2027', amount: '5.000', comment: 'Bonus' })
			).fields
		).toEqual(deposit('2027-03', 500_000, 'Bonus'));
		const { fields, errors } = parseDepositForm(
			form({ 'month-monat': '03', 'month-jahr': '', amount: '0' })
		);
		expect(fields).toBeNull();
		expect(Object.keys(errors)).toEqual(['month', 'amount']);
		expect(parseDepositForm(form({ month: '2027-03', amount: '' })).errors.amount).toBeTruthy();
		expect(parseDepositForm(form({ month: '2027-03', amount: 'x' })).errors.amount).toBeTruthy();
	});
});
