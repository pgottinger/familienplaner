import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { finAccount, finSubsidyRule, person } from '../db/schema.ts';
import { createTestDb } from '../db/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import { SUBSIDY_TEMPLATES } from '../../finance/subsidy.ts';
import { createAccount, deleteAccount, getAccount, updateAccount } from './accounts.ts';
import { listAudit } from './audit.ts';
import { exportSheets, loadExportData } from './export.ts';
import { seedFinanceFixture, seedPensionFixture } from './fixture.ts';
import {
	applyTemplate,
	createSubsidyModel,
	createSubsidyRule,
	deletePension,
	deletePensionYear,
	deleteSubsidyModel,
	deleteSubsidyRule,
	getPension,
	getSubsidyModel,
	getSubsidyRule,
	listPensionYears,
	listSubsidyModels,
	modelUsage,
	restorePensionYear,
	restoreSubsidyRule,
	savePension,
	savePensionYear,
	updateSubsidyModel,
	updateSubsidyRule
} from './pension.ts';
import {
	emptyRuleValues,
	isBirthDate,
	parseModelForm,
	parsePensionForm,
	parsePensionYearForm,
	parseRuleForm,
	ruleValues,
	type PensionFields,
	type PensionYearFields,
	type RuleFields,
	type RuleValues
} from './pension-parse.ts';
import { loadPensionView, loadPensionViews, pensionOverview } from './pension-view.ts';
import { createSection } from './savings-plans.ts';
import { loadAccountSavings, loadSavings } from './savings-view.ts';
import { ALL_MONTHS } from '../../finance/months.ts';
import type { AccountFields } from './parse.ts';

/** Issue #114, Stufe 4 (US-16 bis US-19, E-13, E-14): geförderte Altersvorsorge. Nur erfundene Daten. */
const NOW = new Date('2026-12-18T10:00:00Z');
const LATER = new Date('2026-12-18T10:05:00Z');
const T = NOW.getTime();
let db: Db;
let anna: { id: string; name: string };
let tom: { id: string; name: string };
let mia: { id: string; name: string };

function addPerson(name: string, role: 'parent' | 'child' = 'parent') {
	return db
		.insert(person)
		.values({ name, kuerzel: name.slice(0, 2), farbe: '#2563eb', pinHash: 'x', role })
		.returning({ id: person.id, name: person.name })
		.get();
}

const accountFields = (extra: Partial<AccountFields> = {}): AccountFields => ({
	name: 'Altersvorsorgedepot Anna',
	kind: 'pension',
	bank: 'Fondsbank',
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

function account(extra: Partial<AccountFields> = {}): string {
	const r = createAccount(db, accountFields(extra), anna, NOW);
	if (!r.ok) throw new Error(r.error);
	return r.id;
}

function template(key: string): string {
	const r = applyTemplate(db, key, anna, NOW);
	if (!r.ok) throw new Error(r.error);
	return r.id;
}

const contract = (modelId: string, extra: Partial<PensionFields> = {}): PensionFields => ({
	modelId,
	beneficiaryPersonId: anna.id,
	birthDate: '1988-04-12',
	fromYear: 2027,
	children: [
		{ personId: tom.id, name: 'Tom', birthYear: 2014, untilYear: null },
		{ personId: mia.id, name: 'Mia', birthYear: 2020, untilYear: null }
	],
	...extra
});

const yearFields = (extra: Partial<PensionYearFields> = {}): PensionYearFields => ({
	ownContributionCents: null,
	minContributionCents: null,
	receivedCents: null,
	receivedOn: null,
	taxBenefitCents: null,
	comment: '',
	...extra
});

const ruleFields = (fromYear: number, extra: Partial<RuleFields> = {}): RuleFields => ({
	fromYear,
	params: { base: { fixedCents: 10_000 } },
	source: 'Testquelle',
	checkedOn: null,
	note: '',
	...extra
});

function form(values: Record<string, string | string[]>): FormData {
	const f = new FormData();
	for (const [k, v] of Object.entries(values)) {
		for (const x of Array.isArray(v) ? v : [v]) f.append(k, x);
	}
	return f;
}

/** Formularwerte als FormData, wie der Browser sie schickt. */
function ruleForm(v: RuleValues): FormData {
	const f = new FormData();
	for (const [k, value] of Object.entries(v) as [string, string | string[] | boolean][]) {
		if (Array.isArray(value)) for (const x of value) f.append(k, x);
		else if (typeof value === 'boolean') {
			if (value) f.set(k, 'on');
		} else f.set(k, value);
	}
	return f;
}

beforeEach(() => {
	db = createTestDb();
	anna = addPerson('Anna');
	tom = addPerson('Tom', 'child');
	mia = addPerson('Mia', 'child');
});

describe('Fördermodelle und Vorlagen (US-16, T-185)', () => {
	it('Vorlage übernehmen legt Modell und Fassung mit Quelle und Prüfdatum an', () => {
		const id = template('avd');
		const m = getSubsidyModel(db, id)!;
		const t = SUBSIDY_TEMPLATES.find((x) => x.key === 'avd')!;
		expect(m).toMatchObject({ name: 'Altersvorsorgedepot', key: 'avd' });
		expect(m.rules).toHaveLength(1);
		expect(m.rules[0]).toMatchObject({
			fromYear: 2027,
			params: t.params,
			source: t.source,
			checkedOn: '2026-12-24',
			paramsError: null
		});
		expect(listAudit(db)[0]).toMatchObject({
			action: 'create',
			entity: 'subsidy_model',
			label: 'Fördermodell „Altersvorsorgedepot“ aus der Vorlage übernommen'
		});
	});

	it('zweites Übernehmen überschreibt geänderte Werte nicht und schreibt nichts ins Protokoll (T-185)', () => {
		const id = template('avd');
		const rule = getSubsidyModel(db, id)!.rules[0];
		const changed = updateSubsidyRule(
			db,
			rule.id,
			ruleFields(2027, { source: 'eigene Prüfung', params: { minOwn: { fixedCents: 9_900 } } }),
			rule.updatedAt.getTime(),
			anna,
			LATER
		);
		expect(changed.ok).toBe(true);
		const audit = listAudit(db).length;
		expect(applyTemplate(db, 'avd', anna, LATER)).toEqual({ ok: true, id, created: false });
		const again = getSubsidyModel(db, id)!;
		expect(again.rules).toHaveLength(1);
		expect(again.rules[0]).toMatchObject({
			source: 'eigene Prüfung',
			params: { minOwn: { fixedCents: 9_900 } }
		});
		expect(listAudit(db)).toHaveLength(audit);
		expect(listSubsidyModels(db)).toHaveLength(1);
	});

	it('fehlt die Fassung der Vorlage, kommt sie dazu; andere Fassungen bleiben', () => {
		const id = template('riester_old');
		const rule = getSubsidyModel(db, id)!.rules[0];
		db.delete(finSubsidyRule).where(eq(finSubsidyRule.id, rule.id)).run();
		expect(createSubsidyRule(db, id, ruleFields(2030), anna, NOW).ok).toBe(true);
		expect(applyTemplate(db, 'riester_old', anna, NOW)).toMatchObject({ ok: true, created: true });
		expect(getSubsidyModel(db, id)!.rules.map((r) => r.fromYear)).toEqual([2018, 2030]);
	});

	it('unbekannte Vorlage wird abgelehnt', () => {
		expect(applyTemplate(db, 'gibtsnicht', anna, NOW)).toEqual({
			ok: false,
			error: 'Vorlage nicht gefunden.'
		});
	});

	it('eigenes Modell anlegen, umbenennen mit Konfliktprüfung, höchstens 20 Modelle', () => {
		const r = createSubsidyModel(db, { name: 'Betriebsrente', description: '' }, anna, NOW);
		expect(r.ok).toBe(true);
		const id = r.ok ? r.id : '';
		expect(getSubsidyModel(db, id)?.key).toBe('custom');
		const stale = updateSubsidyModel(db, id, { name: 'bAV', description: '' }, T - 1, anna, LATER);
		expect(stale).toMatchObject({ ok: false, field: 'form' });
		expect(updateSubsidyModel(db, id, { name: 'bAV', description: 'x' }, T, anna, LATER).ok).toBe(
			true
		);
		expect(listAudit(db)[0].label).toBe('Fördermodell „Betriebsrente“ geändert (jetzt „bAV“)');
		for (let i = 1; i < 20; i++)
			createSubsidyModel(db, { name: `M${i}`, description: '' }, anna, NOW);
		expect(createSubsidyModel(db, { name: 'zu viel', description: '' }, anna, NOW)).toEqual({
			ok: false,
			error: 'Höchstens 20 Fördermodelle.'
		});
		expect(applyTemplate(db, 'avd', anna, NOW)).toEqual({
			ok: false,
			error: 'Höchstens 20 Fördermodelle.'
		});
		expect(updateSubsidyModel(db, 'x', { name: 'a', description: '' }, T, anna, NOW).ok).toBe(
			false
		);
	});

	it('Modell löschen geht nur ohne Vertrag; die Fassungen gehen mit (US-21)', () => {
		const id = template('avd');
		const acc = account();
		expect(savePension(db, acc, contract(id), null, anna, NOW).ok).toBe(true);
		expect(modelUsage(db, id)).toBe(1);
		expect(deleteSubsidyModel(db, id, anna, NOW)).toEqual({
			ok: false,
			error: 'Das Fördermodell gehört zu einem Vertrag und lässt sich nicht löschen.'
		});
		expect(deletePension(db, acc, anna, NOW).ok).toBe(true);
		expect(deleteSubsidyModel(db, id, anna, NOW).ok).toBe(true);
		expect(db.select().from(finSubsidyRule).all()).toEqual([]);
		expect(deleteSubsidyModel(db, id, anna, NOW).ok).toBe(false);
	});
});

describe('Fassungen (US-16, T-158, T-182)', () => {
	it('neue Fassung ab einem Jahr; gleiches Jahr doppelt wird abgelehnt', () => {
		const id = template('avd');
		expect(createSubsidyRule(db, id, ruleFields(2029), anna, NOW).ok).toBe(true);
		expect(createSubsidyRule(db, id, ruleFields(2029), anna, NOW)).toEqual({
			ok: false,
			field: 'fromYear',
			error: 'Ab diesem Jahr gibt es schon eine Fassung.'
		});
		expect(createSubsidyRule(db, 'x', ruleFields(2030), anna, NOW).ok).toBe(false);
		expect(getSubsidyModel(db, id)!.rules.map((r) => r.fromYear)).toEqual([2027, 2029]);
	});

	it('ändern mit Konfliktprüfung, kein Jahr doppelt', () => {
		const id = template('avd');
		const r = createSubsidyRule(db, id, ruleFields(2029), anna, NOW);
		const ruleId = r.ok ? r.id : '';
		expect(updateSubsidyRule(db, ruleId, ruleFields(2027), T, anna, LATER)).toMatchObject({
			ok: false,
			field: 'fromYear'
		});
		expect(updateSubsidyRule(db, ruleId, ruleFields(2030), null, anna, LATER)).toMatchObject({
			ok: false,
			field: 'form'
		});
		expect(updateSubsidyRule(db, ruleId, ruleFields(2030), T, anna, LATER).ok).toBe(true);
		expect(getSubsidyRule(db, ruleId)?.fromYear).toBe(2030);
		expect(updateSubsidyRule(db, 'x', ruleFields(2030), T, anna, LATER).ok).toBe(false);
	});

	it('höchstens 20 Fassungen je Modell', () => {
		const r = createSubsidyModel(db, { name: 'Viele', description: '' }, anna, NOW);
		const id = r.ok ? r.id : '';
		for (let y = 2001; y <= 2020; y++) createSubsidyRule(db, id, ruleFields(y), anna, NOW);
		expect(createSubsidyRule(db, id, ruleFields(2021), anna, NOW)).toEqual({
			ok: false,
			error: 'Höchstens 20 Fassungen je Modell.'
		});
	});

	it('Fassung löschen und rückgängig: nur dieselbe Person und dasselbe Modell', () => {
		const id = template('avd');
		const other = template('riester_old');
		const ruleId = getSubsidyModel(db, id)!.rules[0].id;
		const d = deleteSubsidyRule(db, ruleId, anna, NOW);
		expect(d).toMatchObject({ ok: true, modelId: id, label: 'Fassung ab 2027' });
		if (!d.ok) return;
		expect(getSubsidyRule(db, ruleId)).toBeNull();
		expect(restoreSubsidyRule(db, d.token, other, anna, NOW).ok).toBe(false);
		expect(restoreSubsidyRule(db, d.token, id, { id: tom.id, name: 'Tom' }, NOW).ok).toBe(false);
		expect(restoreSubsidyRule(db, d.token, id, anna, LATER)).toEqual({ ok: true, id: ruleId });
		expect(getSubsidyRule(db, ruleId)?.fromYear).toBe(2027);
		expect(restoreSubsidyRule(db, d.token, id, anna, LATER).ok).toBe(false);
		expect(deleteSubsidyRule(db, 'x', anna, NOW).ok).toBe(false);
	});

	it('Rückgängig scheitert, wenn es das Jahr inzwischen wieder gibt', () => {
		const id = template('avd');
		const ruleId = getSubsidyModel(db, id)!.rules[0].id;
		const d = deleteSubsidyRule(db, ruleId, anna, NOW);
		createSubsidyRule(db, id, ruleFields(2027), anna, NOW);
		expect(d.ok && restoreSubsidyRule(db, d.token, id, anna, NOW)).toEqual({
			ok: false,
			error: 'Ab diesem Jahr gibt es schon eine Fassung.'
		});
	});

	it('ungültige gespeicherte Parameter werden gemeldet, nicht gerechnet', () => {
		const id = template('avd');
		const ruleId = getSubsidyModel(db, id)!.rules[0].id;
		db.update(finSubsidyRule).set({ params: '{"x":1}' }).where(eq(finSubsidyRule.id, ruleId)).run();
		const rule = getSubsidyRule(db, ruleId)!;
		expect(rule.params).toBeNull();
		expect(rule.paramsError).toBe('Parameter: unbekanntes Feld „x“.');
		const acc = account();
		savePension(db, acc, contract(id), null, anna, NOW);
		const y = loadPensionView(db, acc, NOW)!.years[0];
		expect(y.expectedCents).toBeNull();
		expect(y.subsidy).toBeNull();
	});
});

describe('Vertrag (US-17, US-18)', () => {
	it('nur an einem Konto der Art Altersvorsorge; Kinder werden als Ganzes ersetzt', () => {
		const id = template('avd');
		const giro = account({ name: 'Giro', kind: 'giro' });
		expect(savePension(db, giro, contract(id), null, anna, NOW)).toEqual({
			ok: false,
			error: 'Nur Konten der Art Altersvorsorge haben einen Vertrag.'
		});
		const acc = account();
		expect(savePension(db, acc, contract('x'), null, anna, NOW)).toMatchObject({
			ok: false,
			field: 'modelId'
		});
		expect(savePension(db, acc, contract(id), null, anna, NOW).ok).toBe(true);
		expect(getPension(db, acc)?.children.map((c) => c.name)).toEqual(['Tom', 'Mia']);
		// Zweites Einrichten mit leerem Ladezeitpunkt = veraltetes Formular.
		expect(savePension(db, acc, contract(id), null, anna, NOW)).toMatchObject({
			ok: false,
			field: 'form'
		});
		const only = contract(id, { children: [contract(id).children[1]] });
		expect(savePension(db, acc, only, T, anna, LATER).ok).toBe(true);
		expect(getPension(db, acc)?.children.map((c) => c.name)).toEqual(['Mia']);
		expect(
			listAudit(db)
				.map((e) => e.label)
				.slice(0, 2)
		).toEqual([
			'Vorsorgevertrag „Altersvorsorgedepot Anna“ geändert',
			'Vorsorgevertrag „Altersvorsorgedepot Anna“ eingerichtet'
		]);
		expect(savePension(db, 'x', contract(id), null, anna, NOW).ok).toBe(false);
		expect(deletePension(db, 'x', anna, NOW).ok).toBe(false);
	});

	it('Person gelöscht: Kind bleibt mit Namen, Berechtigte wird leer (T-181)', () => {
		const id = template('avd');
		const acc = account();
		savePension(db, acc, contract(id), null, anna, NOW);
		db.delete(person).where(eq(person.id, tom.id)).run();
		const p = getPension(db, acc)!;
		expect(p.children[0]).toMatchObject({ name: 'Tom', personId: null, birthYear: 2014 });
		expect(p.beneficiaryPersonId).toBe(anna.id);
	});

	it('Konto mit Beitragsjahren lässt sich nur archivieren; ohne geht der Vertrag mit', () => {
		const id = template('avd');
		const acc = account();
		savePension(db, acc, contract(id), null, anna, NOW);
		savePensionYear(db, acc, 2027, yearFields({ receivedCents: 1 }), null, anna, NOW);
		expect(deleteAccount(db, acc, anna, NOW)).toEqual({
			ok: false,
			error: 'Das Konto hat Beitragsjahre der Altersvorsorge. Bitte archivieren.'
		});
		const plain = account({ name: 'Ohne Jahre' });
		savePension(db, plain, contract(id), null, anna, NOW);
		expect(deleteAccount(db, plain, anna, NOW).ok).toBe(true);
		expect(getPension(db, plain)).toBeNull();
	});

	it('die Art des Kontos lässt sich erst nach Entfernen des Vertrags ändern', () => {
		const id = template('avd');
		account({ name: 'Giro', kind: 'giro', isMain: true });
		const acc = account();
		savePension(db, acc, contract(id), null, anna, NOW);
		expect(updateAccount(db, acc, accountFields({ kind: 'depot' }), anna, NOW)).toEqual({
			ok: false,
			error: 'Das Konto hat einen Vorsorgevertrag. Bitte zuerst den Vertrag entfernen.'
		});
		expect(updateAccount(db, acc, accountFields({ bank: 'Neu' }), anna, NOW).ok).toBe(true);
		deletePension(db, acc, anna, NOW);
		expect(updateAccount(db, acc, accountFields({ kind: 'depot' }), anna, NOW).ok).toBe(true);
	});
});

describe('Beitragsjahre (US-17, E-13, E-14)', () => {
	let acc: string;
	beforeEach(() => {
		acc = account();
		savePension(db, acc, contract(template('avd')), null, anna, NOW);
	});

	it('eintragen, unverändert speichern schreibt nichts, ändern mit Konfliktprüfung', () => {
		const fields = yearFields({ receivedCents: 114_000, receivedOn: '2028-04-15' });
		expect(savePensionYear(db, acc, 2027, fields, null, anna, NOW).ok).toBe(true);
		expect(savePensionYear(db, acc, 2027, fields, null, anna, NOW)).toMatchObject({
			ok: false,
			field: 'form'
		});
		const audit = listAudit(db).length;
		expect(savePensionYear(db, acc, 2027, fields, T, anna, LATER).ok).toBe(true);
		expect(listAudit(db)).toHaveLength(audit);
		expect(listPensionYears(db, acc)[0].updatedAt).toEqual(NOW);
		expect(
			savePensionYear(db, acc, 2027, { ...fields, comment: 'Gutschrift' }, T, anna, LATER).ok
		).toBe(true);
		expect(listAudit(db)[0].label).toBe(
			'Beitragsjahr 2027 von „Altersvorsorgedepot Anna“ geändert'
		);
		expect(savePensionYear(db, 'x', 2027, fields, null, anna, NOW).ok).toBe(false);
	});

	it('alle Felder leer: Angaben werden gelöscht statt leer gespeichert', () => {
		expect(savePensionYear(db, acc, 2027, yearFields(), null, anna, NOW).ok).toBe(true);
		expect(listPensionYears(db, acc)).toEqual([]);
		savePensionYear(db, acc, 2027, yearFields({ comment: 'x' }), null, anna, NOW);
		expect(savePensionYear(db, acc, 2027, yearFields(), T, anna, LATER).ok).toBe(true);
		expect(listPensionYears(db, acc)).toEqual([]);
		expect(listAudit(db)[0].label).toBe('Beitragsjahr 2027 von „Altersvorsorgedepot Anna“ geleert');
	});

	it('löschen mit Rückgängig, nur für dasselbe Konto und dieselbe Person', () => {
		savePensionYear(db, acc, 2027, yearFields({ receivedCents: 100 }), null, anna, NOW);
		const d = deletePensionYear(db, acc, 2027, anna, NOW);
		expect(d).toMatchObject({ ok: true, label: 'Angaben 2027' });
		if (!d.ok) return;
		expect(listPensionYears(db, acc)).toEqual([]);
		expect(restorePensionYear(db, d.token, 'x', anna, NOW).ok).toBe(false);
		expect(restorePensionYear(db, d.token, acc, anna, LATER).ok).toBe(true);
		expect(listPensionYears(db, acc)[0]).toMatchObject({ year: 2027, receivedCents: 100 });
		expect(deletePensionYear(db, acc, 2030, anna, NOW).ok).toBe(false);
	});

	it('Rückgängig scheitert, wenn es inzwischen neue Angaben gibt oder der Vertrag fehlt', () => {
		savePensionYear(db, acc, 2027, yearFields({ receivedCents: 100 }), null, anna, NOW);
		const d = deletePensionYear(db, acc, 2027, anna, NOW);
		savePensionYear(db, acc, 2027, yearFields({ comment: 'neu' }), null, anna, NOW);
		expect(d.ok && restorePensionYear(db, d.token, acc, anna, NOW)).toEqual({
			ok: false,
			error: 'Für dieses Jahr gibt es inzwischen neue Angaben.'
		});
		const d2 = deletePensionYear(db, acc, 2027, anna, NOW);
		deletePension(db, acc, anna, NOW);
		expect(d2.ok && restorePensionYear(db, d2.token, acc, anna, NOW)).toEqual({
			ok: false,
			error: 'Den Vertrag gibt es nicht mehr.'
		});
	});
});

describe('Sicht je Vertrag (Bild 8, US-17, US-18)', () => {
	it('Altersvorsorgedepot Anna 2027: 150 € im Monat aus dem Plan, 1.140 € erwartet', () => {
		const persons = new Map([
			['Anna', anna.id],
			['Tom', tom.id],
			['Mia', mia.id]
		]);
		const seeded = seedFinanceFixture(db, anna, persons, NOW);
		const ids = seedPensionFixture(db, anna, seeded, persons, NOW);
		const v = loadPensionView(db, ids.avd, NOW)!;
		expect(v.years.map((y) => y.year)).toEqual([2027]);
		expect(v.currentYear).toBe(2027);
		const y = v.years[0];
		expect(y).toMatchObject({
			ownCents: 180_000,
			ownSource: 'plan',
			ownMonthlyCents: 15_000,
			stateCents: null,
			expectedCents: 114_000,
			differenceCents: null
		});
		expect(y.subsidy?.base.map((l) => l.cents)).toEqual([18_000, 36_000]);
		expect(y.subsidy?.children.map((l) => l.label)).toEqual([
			'Kinderzulage Tom',
			'Kinderzulage Mia'
		]);
		expect(y.subsidy?.minOwnReached).toBe(true);
		// Kein Einmalbonus: Anna ist 2027 älter als 25.
		expect(y.subsidy?.starterCents).toBe(0);

		// Frühstart Mia (geboren 05/2020): 2026 8 × 10 € erwartet, 80 € erhalten.
		const f = loadPensionView(db, ids.fruehstart, NOW)!;
		expect(f.stateWindow).toEqual({ from: '2026-05', to: '2038-04' });
		expect(f.years[0]).toMatchObject({
			year: 2026,
			ownCents: 30_000,
			ownSource: 'manual',
			subsidy: null,
			stateCents: 8_000,
			expectedCents: 8_000,
			differenceCents: 0
		});
	});

	it('ohne Eingänge im Plan zählen die Raten des Sparplans als Eigenbeitrag', () => {
		const id = template('avd');
		const acc = account();
		savePension(db, acc, contract(id), null, anna, NOW);
		createSection(
			db,
			acc,
			{
				fromMonth: '2027-01',
				startBalanceCents: 0,
				rateCents: 15_000,
				rateMonths: ALL_MONTHS,
				returnMilliPct: 0,
				targetCents: null,
				targetMonth: '2030-12'
			},
			anna,
			NOW
		);
		const y = loadPensionView(db, acc, NOW)!.years[0];
		expect(y).toMatchObject({
			year: 2027,
			ownCents: 180_000,
			ownSource: 'savings',
			ownMonthlyCents: 15_000,
			expectedCents: 114_000
		});
		expect(y.subsidy?.minOwnReached).toBe(true);
	});

	it('die Zulage geht im April des Folgejahres ins Soll, erhalten vor erwartet', () => {
		const id = template('avd');
		const acc = account();
		savePension(db, acc, contract(id), null, anna, NOW);
		createSection(
			db,
			acc,
			{
				fromMonth: '2027-01',
				startBalanceCents: 0,
				rateCents: 15_000,
				rateMonths: ALL_MONTHS,
				returnMilliPct: 0,
				targetCents: null,
				targetMonth: '2028-12'
			},
			anna,
			NOW
		);
		const soll = (month: string) =>
			loadAccountSavings(db, getAccount(db, acc)!, NOW).forecast.find((p) => p.month === month)!
				.cents;
		// Ohne Stand: Diagramm und Prognose gleich nach dem Anlegen, mit 1.140 € Zulage für 2027.
		expect(soll('2028-03')).toBe(15 * 15_000);
		expect(soll('2028-04')).toBe(16 * 15_000 + 114_000);
		// Ziel 12/2028: 24 Raten + Zulage 2027; die für 2028 kommt erst 04/2029.
		expect(loadAccountSavings(db, getAccount(db, acc)!, NOW).target!.sollAtTarget).toBe(
			24 * 15_000 + 114_000
		);
		savePensionYear(db, acc, 2027, yearFields({ receivedCents: 113_000 }), null, anna, NOW);
		expect(soll('2028-04')).toBe(16 * 15_000 + 113_000);
		// Dieselbe Rechnung in der Liste aller Konten.
		const all = loadSavings(db, NOW).find((s) => s.account.id === acc)!;
		expect(all.inflows.get('2028-04')).toBe(113_000);
		expect(all.inflows.get('2029-04')).toBe(114_000);
	});

	it('Eigenbeitrag von Hand geht vor den Plan; Mindesteigenbeitrag laut Anbieter (E-13)', () => {
		const riester = template('riester_old');
		const acc = account();
		savePension(db, acc, contract(riester, { fromYear: 2025, children: [] }), null, anna, NOW);
		savePensionYear(
			db,
			acc,
			2025,
			yearFields({ ownContributionCents: 91_250, minContributionCents: 182_500 }),
			null,
			anna,
			NOW
		);
		const v = loadPensionView(db, acc, NOW)!;
		expect(v.years.map((y) => [y.year, y.ownCents, y.expectedCents])).toEqual([
			[2025, 91_250, 8_750],
			// 2026 ohne Plan und ohne Angaben: 0 € Eigenbeitrag, Mindesteigenbeitrag unbekannt.
			[2026, 0, 17_500]
		]);
		expect(v.years[1].subsidy?.hints).toContain(
			'Mindesteigenbeitrag laut Anbieter fehlt: Zulage ohne Kürzung gerechnet.'
		);
	});

	it('Jahre vor der ersten Fassung rechnen nicht; Differenz aus erhalten − erwartet', () => {
		const id = template('avd');
		const acc = account();
		savePension(db, acc, contract(id, { fromYear: 2025 }), null, anna, NOW);
		savePensionYear(
			db,
			acc,
			2028,
			yearFields({ ownContributionCents: 180_000, receivedCents: 113_000 }),
			null,
			anna,
			NOW
		);
		const v = loadPensionView(db, acc, NOW)!;
		expect(v.years.map((y) => y.year)).toEqual([2025, 2026, 2027, 2028]);
		expect(v.years[0]).toMatchObject({ rule: null, expectedCents: null, subsidy: null });
		expect(v.years[3]).toMatchObject({ expectedCents: 114_000, differenceCents: -1_000 });
	});

	it('Einmalbonus im ersten Beitragsjahr, wenn die Person jünger als 25 ist', () => {
		const id = template('avd');
		const acc = account();
		savePension(db, acc, contract(id, { birthDate: '2003-06-01', children: [] }), null, anna, NOW);
		savePensionYear(db, acc, 2027, yearFields({ ownContributionCents: 180_000 }), null, anna, NOW);
		expect(loadPensionView(db, acc, NOW)!.years[0].subsidy?.starterCents).toBe(20_000);
	});

	it('Übersicht: letzter Kontostand des Depots, vergangene Jahre ohne Gutschrift', () => {
		const id = template('avd');
		const acc = account();
		savePension(db, acc, contract(id, { fromYear: 2027 }), null, anna, NOW);
		savePensionYear(db, acc, 2027, yearFields({ ownContributionCents: 180_000 }), null, anna, NOW);
		const at2029 = new Date('2029-03-01T10:00:00Z');
		const latest = new Map([[acc, { month: '2029-02', balanceCents: 4321_00 }]]);
		const overview = pensionOverview(loadPensionViews(db, at2029), at2029, latest);
		expect(overview).toEqual([
			expect.objectContaining({
				name: 'Altersvorsorgedepot Anna',
				model: 'Altersvorsorgedepot',
				year: 2029,
				balance: { month: '2029-02', balanceCents: 4321_00 },
				open: [2027]
			})
		]);
		// Ohne Stand kein Betrag.
		expect(pensionOverview(loadPensionViews(db, at2029), at2029)[0].balance).toBeNull();
		// Archivierte Konten fehlen in der Übersicht.
		db.update(finAccount).set({ archivedAt: NOW }).where(eq(finAccount.id, acc)).run();
		expect(pensionOverview(loadPensionViews(db, at2029), at2029)).toEqual([]);
	});

	it('ohne Verträge keine Sicht und keine Abfrage des Plans', () => {
		expect(loadPensionViews(db, NOW)).toEqual([]);
		expect(loadPensionView(db, 'x', NOW)).toBeNull();
	});
});

describe('Formulare (US-16, US-17)', () => {
	it('jede Vorlage übersteht den Weg Formular → Parser unverändert', () => {
		for (const t of SUBSIDY_TEMPLATES) {
			const v = ruleValues({ ...t, checkedOn: t.checkedOn });
			const { fields, errors } = parseRuleForm(ruleForm(v));
			expect(errors).toEqual({});
			expect(fields).toEqual({
				fromYear: t.fromYear,
				params: t.params,
				source: t.source,
				checkedOn: t.checkedOn,
				note: t.note
			});
		}
	});

	it('leere Zeilen der Stufen zählen nicht; Quelle ist Pflicht', () => {
		const v = { ...emptyRuleValues(2027), tierUpto: ['360', ''], tierShare: ['50', ''] };
		expect(parseRuleForm(ruleForm(v)).errors).toEqual({
			source: 'Bitte die Quelle angeben, damit jede Zahl nachvollziehbar bleibt.'
		});
		const ok = parseRuleForm(ruleForm({ ...v, source: 'Gesetz' }));
		expect(ok.fields?.params).toEqual({ base: { tiers: [{ uptoCents: 36_000, shareBp: 5000 }] } });
	});

	it.each([
		['Jahr fehlt', { fromYear: '' }, 'fromYear', 'Bitte ein Jahr eingeben.'],
		['Jahr ungültig', { fromYear: '27' }, 'fromYear', 'Bitte ein Jahr von 1990 bis 2100.'],
		['Quelle zu lang', { source: 'x'.repeat(501) }, 'source', 'Höchstens 500 Zeichen.'],
		['Datum ungültig', { checkedOn: '2026-02-30' }, 'checkedOn', 'Bitte ein Datum wählen.'],
		['Notiz zu lang', { note: 'x'.repeat(1001) }, 'note', 'Höchstens 1000 Zeichen.'],
		[
			'Stufe ohne Anteil',
			{ tierUpto: ['360'], tierShare: [''] },
			'tiers',
			'Je Stufe bitte Betrag und Anteil eingeben.'
		],
		[
			'Stufe mit 0 €',
			{ tierUpto: ['0'], tierShare: ['50'] },
			'tiers',
			'Bitte Beträge über 0 eingeben.'
		],
		[
			'Stufen fallend',
			{ tierUpto: ['500', '400'], tierShare: ['50', '25'] },
			'tiers',
			'Stufen bitte mit steigenden Beträgen.'
		],
		[
			'21 Stufen',
			{
				tierUpto: Array.from({ length: 21 }, (_, i) => String(i + 1)),
				tierShare: Array.from({ length: 21 }, () => '1')
			},
			'tiers',
			'Höchstens 20 Stufen.'
		],
		[
			'Anteil über 100 %',
			{ childMode: 'share', childShare: '101' },
			'childShare',
			'Höchstens 100 %.'
		],
		['Anteil fehlt', { childMode: 'share' }, 'childShare', 'Bitte den Anteil eingeben.'],
		['Kinder-Art unbekannt', { childMode: 'x' }, 'childMode', 'Bitte wählen.'],
		['Festbetrag fehlt', { childMode: 'fixed' }, 'childFixed', 'Bitte den Betrag eingeben.'],
		[
			'Jahrgang ohne Betrag',
			{ childMode: 'fixed', childFixed: '300', childBeforeYear: '2008' },
			'childBeforeYear',
			'Bitte Jahrgang und Betrag angeben (oder beides leer lassen).'
		],
		['Mindesteigenbeitrag fehlt', { minMode: 'fixed' }, 'minFixed', 'Bitte den Betrag eingeben.'],
		[
			'Anteil Einkommen fehlt',
			{ minMode: 'income' },
			'minIncomeShare',
			'Bitte den Anteil eingeben.'
		],
		['Mindest-Art unbekannt', { minMode: 'x' }, 'minMode', 'Bitte wählen.'],
		[
			'Bonus ohne Alter',
			{ starterCents: '200' },
			'starterCents',
			'Bitte Betrag und Alter angeben (oder beides leer lassen).'
		],
		[
			'Alter zu hoch',
			{ starterCents: '200', starterAge: '121' },
			'starterAge',
			'Bitte ein Alter von 0 bis 120.'
		],
		['negativer Betrag', { eligibleMax: '-1' }, 'eligibleMax', 'Bitte keinen negativen Betrag.'],
		['Betrag kein Betrag', { baseMax: 'viel' }, 'baseMax', 'Betrag bitte wie 1.234,56 eingeben.'],
		[
			'Einzahlung unvollständig',
			{ stateCents: '10' },
			'stateCents',
			'Bitte Betrag, Alter von/bis und Jahrgang angeben.'
		],
		[
			'Einzahlung verkehrt',
			{ stateCents: '10', stateFromAge: '18', stateBelowAge: '6', stateFromBirthYear: '2020' },
			'stateBelowAge',
			'Das Ende liegt vor dem Beginn.'
		],
		['Ladezeitpunkt kaputt', { loaded: 'x' }, 'form', 'Bitte die Seite neu laden.']
	])('%s → Fehler am Feld (T-183)', (_name, change, field, message) => {
		const v: RuleValues = { ...emptyRuleValues(2027), source: 'Gesetz', ...change };
		const { fields, errors } = parseRuleForm(ruleForm(v));
		expect(fields).toBeNull();
		expect(errors[field]).toBe(message);
	});

	it('Riester-Kinderzulage mit Jahrgangsregel und Mindesteigenbeitrag mit Sockel', () => {
		const v: RuleValues = {
			...emptyRuleValues(2018),
			source: 'EStG',
			baseFixed: '175',
			childMode: 'fixed',
			childFixed: '300',
			childBeforeYear: '2008',
			childBeforeCents: '185',
			minMode: 'income',
			minIncomeShare: '4',
			minCap: '2.100',
			minFloor: '60',
			minProportional: true,
			starterCents: '200',
			starterAge: '25',
			loaded: String(T)
		};
		const { fields, loadedAt } = parseRuleForm(ruleForm(v));
		expect(loadedAt).toBe(T);
		expect(fields?.params).toEqual(SUBSIDY_TEMPLATES.find((t) => t.key === 'riester_old')!.params);
	});

	it('Fördermodell: Name Pflicht und höchstens 60 Zeichen, Beschreibung höchstens 1000', () => {
		expect(parseModelForm(form({ name: '' })).errors.name).toBe('Bitte ausfüllen.');
		expect(parseModelForm(form({ name: 'x'.repeat(61) })).errors.name).toBe(
			'Höchstens 60 Zeichen.'
		);
		expect(
			parseModelForm(form({ name: 'a', description: 'x'.repeat(1001) })).errors.description
		).toBe('Höchstens 1000 Zeichen.');
		expect(parseModelForm(form({ name: 'bAV', loaded: String(T) }))).toMatchObject({
			fields: { name: 'bAV', description: '' },
			loadedAt: T
		});
	});

	it('Vertrag: Kinder aus den Personen mit Geburtsjahr, leere Zeilen zählen nicht', () => {
		const persons = [
			{ id: anna.id, name: 'Anna' },
			{ id: tom.id, name: 'Tom' }
		];
		const r = parsePensionForm(
			form({
				modelId: 'm',
				beneficiaryPersonId: anna.id,
				birthDate: '1960-01-01',
				fromYear: '2027',
				childPerson: [tom.id, ''],
				childBirthYear: ['2014', ''],
				childUntil: ['2032', '']
			}),
			['m'],
			persons
		);
		expect(r.errors).toEqual({});
		expect(r.fields).toEqual({
			modelId: 'm',
			beneficiaryPersonId: anna.id,
			birthDate: '1960-01-01',
			fromYear: 2027,
			children: [{ personId: tom.id, name: 'Tom', birthYear: 2014, untilYear: 2032 }]
		});
	});

	it.each([
		['ohne Modell', { modelId: 'x' }, 'modelId', 'Bitte ein Fördermodell wählen.'],
		[
			'fremde Person',
			{ beneficiaryPersonId: 'x' },
			'beneficiaryPersonId',
			'Bitte eine Person wählen.'
		],
		['Geburtsdatum ungültig', { birthDate: '1960-02-30' }, 'birthDate', 'Bitte ein Datum wählen.'],
		['ohne Jahr', { fromYear: '' }, 'fromYear', 'Bitte ein Jahr eingeben.'],
		[
			'Kind ohne Person',
			{ childPerson: ['x'], childBirthYear: ['2014'] },
			'children',
			'Bitte je Kind eine Person wählen.'
		],
		[
			'Kind doppelt',
			{ childPerson: ['T', 'T'], childBirthYear: ['2014', '2014'] },
			'children',
			'Tom steht doppelt in der Liste.'
		],
		[
			'Kind ohne Geburtsjahr',
			{ childPerson: ['T'], childBirthYear: [''] },
			'children',
			'Tom: bitte das Geburtsjahr eingeben (1900 bis 2100).'
		],
		[
			'letztes Jahr ungültig',
			{ childPerson: ['T'], childBirthYear: ['2014'], childUntil: ['20'] },
			'children',
			'Tom: Bitte ein Jahr von 1900 bis 2100.'
		],
		[
			'letztes Jahr vor Geburt',
			{ childPerson: ['T'], childBirthYear: ['2014'], childUntil: ['2010'] },
			'children',
			'Tom: Das letzte Jahr liegt vor dem Geburtsjahr.'
		],
		[
			'elf Kinder',
			{
				childPerson: Array.from({ length: 11 }, () => 'T'),
				childBirthYear: Array.from({ length: 11 }, () => '2014')
			},
			'children',
			'Höchstens 10 Kinder.'
		]
	])('Vertrag %s → Fehler am Feld', (_name, change, field, message) => {
		const values = { modelId: 'm', fromYear: '2027', ...change } as Record<
			string,
			string | string[]
		>;
		const r = parsePensionForm(form(values), ['m'], [{ id: 'T', name: 'Tom' }]);
		expect(r.fields).toBeNull();
		expect(r.errors[field]).toBe(message);
	});

	it('Geburtsdatum auch vor 1990, aber nicht vor 1900', () => {
		expect(isBirthDate('1955-07-31')).toBe(true);
		expect(isBirthDate('1899-12-31')).toBe(false);
		expect(isBirthDate('2000-13-01')).toBe(false);
		expect(isBirthDate('2024-02-29')).toBe(true);
		expect(isBirthDate('2023-02-29')).toBe(false);
	});

	it('Beitragsjahr: Beträge optional, Datum nur mit Betrag, Kommentar höchstens 500', () => {
		expect(
			parsePensionYearForm(
				form({ own: '1.800', received: '1.140,00', receivedOn: '2028-04-15', taxBenefit: '' })
			).fields
		).toEqual({
			ownContributionCents: 180_000,
			minContributionCents: null,
			receivedCents: 114_000,
			receivedOn: '2028-04-15',
			taxBenefitCents: null,
			comment: ''
		});
		expect(parsePensionYearForm(form({ receivedOn: '2028-04-15' })).errors.received).toBe(
			'Zum Datum bitte den Betrag eintragen.'
		);
		expect(parsePensionYearForm(form({ receivedOn: '2028-02-30', received: '1' })).errors).toEqual({
			receivedOn: 'Bitte ein Datum wählen.'
		});
		expect(parsePensionYearForm(form({ comment: 'x'.repeat(501) })).errors.comment).toBe(
			'Höchstens 500 Zeichen.'
		);
		expect(parsePensionYearForm(form({ own: '-5' })).errors.own).toBe(
			'Bitte keinen negativen Betrag.'
		);
		expect(parsePensionYearForm(form({ loaded: 'x' })).errors.form).toBe(
			'Bitte die Seite neu laden.'
		);
	});
});

describe('Protokoll und Export (US-19, US-20, T-184, T-196)', () => {
	function seedAll() {
		const persons = new Map([
			['Anna', anna.id],
			['Tom', tom.id],
			['Mia', mia.id]
		]);
		const seeded = seedFinanceFixture(db, anna, persons, NOW);
		return { persons, ids: seedPensionFixture(db, anna, seeded, persons, NOW) };
	}

	it('kein Protokolleintrag der Altersvorsorge enthält einen Betrag (E-16)', () => {
		const { ids } = seedAll();
		savePensionYear(
			db,
			ids.avd,
			2027,
			yearFields({ ownContributionCents: 123_456, receivedCents: 98_765, taxBenefitCents: 45_678 }),
			null,
			anna,
			NOW
		);
		const entries = listAudit(db).filter((e) =>
			['subsidy_model', 'subsidy_rule', 'pension', 'pension_year'].includes(e.entity)
		);
		expect(entries.length).toBeGreaterThanOrEqual(5);
		for (const e of entries) {
			for (const d of ['1234', '1.234', '987', '456', '1.800', '1800', '150', '300', '30,00']) {
				expect(e.label).not.toContain(d);
			}
		}
	});

	it('Blätter Fördermodelle, Vorsorgeverträge und Zulagen mit den Werten der Sicht (T-196, T-197)', () => {
		const { persons, ids } = seedAll();
		const names = new Map([...persons].map(([n, id]) => [id, n]));
		const data = loadExportData(db, names, NOW);
		const sheets = exportSheets(data);
		const sheetNames = sheets.map((s) => s.name);
		expect(sheetNames).toEqual(
			expect.arrayContaining(['Fördermodelle', 'Vorsorgeverträge', 'Zulagen'])
		);
		expect(sheetNames.indexOf('Zulagen')).toBeLessThan(sheetNames.indexOf('Protokoll'));

		// Jede Fassung mit allen Parametern, Quelle und Prüfdatum.
		const models = sheets.find((s) => s.name === 'Fördermodelle')!;
		const avdRows = models.rows.filter((r) => r[0] === 'Altersvorsorgedepot');
		expect(avdRows).toHaveLength(9);
		expect(avdRows[0]).toEqual([
			'Altersvorsorgedepot',
			2027,
			'Grundzulage',
			'50 % des Eigenbeitrags',
			'bis 360,00 €',
			SUBSIDY_TEMPLATES[0].source,
			{ date: '2026-12-24' },
			SUBSIDY_TEMPLATES[0].note
		]);
		expect(models.rows.filter((r) => r[0] === 'Frühstart-Rente')).toHaveLength(3);

		const contracts = sheets.find((s) => s.name === 'Vorsorgeverträge')!;
		expect(contracts.rows.slice(1)).toEqual([
			[
				'Altersvorsorgedepot Anna',
				'Altersvorsorgedepot',
				'Anna',
				{ date: '1988-04-12' },
				2027,
				'Tom (2014), Mia (2020)',
				null,
				null
			],
			[
				'Frühstart Mia',
				'Frühstart-Rente',
				'Mia',
				{ date: '2020-05-20' },
				2026,
				'',
				{ date: '2026-05-01' },
				{ date: '2038-04-01' }
			]
		]);

		const subsidies = sheets.find((s) => s.name === 'Zulagen')!;
		const avd = data.pensions.find((v) => v.account.id === ids.avd)!.years[0];
		expect(subsidies.rows[1]).toEqual([
			'Altersvorsorgedepot Anna',
			2027,
			2027,
			{ euro: avd.ownCents },
			'Plan',
			{ euro: 54_000 },
			{ euro: 60_000 },
			null,
			null,
			{ euro: avd.expectedCents },
			{ euro: 12_000 },
			'ja',
			null,
			null,
			null,
			null,
			'',
			''
		]);
		expect(subsidies.rows[2]).toEqual([
			'Frühstart Mia',
			2026,
			2026,
			{ euro: 30_000 },
			'von Hand',
			null,
			null,
			null,
			{ euro: 8_000 },
			{ euro: 8_000 },
			null,
			'',
			{ euro: 8_000 },
			{ date: '2026-12-01' },
			{ euro: 0 },
			null,
			'',
			'Zuzahlung von Oma'
		]);
	});

	it('ohne Altersvorsorge keine Blätter dazu', () => {
		const names = exportSheets(loadExportData(db, new Map(), NOW)).map((s) => s.name);
		expect(names).not.toContain('Fördermodelle');
		expect(names).not.toContain('Zulagen');
	});
});
