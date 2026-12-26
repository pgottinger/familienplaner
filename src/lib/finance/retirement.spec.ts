import { describe, expect, it } from 'vitest';
import {
	ageLabel,
	ageOptions,
	growth,
	inPrices,
	isBirthDate,
	itemKey,
	mainPhase,
	monthAtAge,
	monthsBetween,
	needAt,
	needLines,
	reserveShares,
	oneOf,
	parseWhatIf,
	phases,
	remainingCapital,
	standardAgeMonths,
	statutoryPension,
	suggestItem,
	suggestScenarios,
	toReal,
	saldoShort,
	coverGap,
	NO_WHAT_IF,
	verdict,
	wealthMonths,
	withdrawal,
	type PlanCost,
	type RetirementInput
} from './retirement.ts';
import { BUILT_IN_RULES } from './retirement-rules.ts';

/** Issue #153, Stufen 1 und 2. Referenzwerte aus einer Python-Nachrechnung; nur erfundene Daten. */

const cost = (name: string, extra: Partial<PlanCost> = {}): PlanCost => ({
	name,
	transfer: false,
	category: 'Haus',
	saving: false,
	cents: 10_000,
	validTo: null,
	...extra
});

describe('Rentenbeginn', () => {
	it.each([
		[1946, 780],
		[1947, 781],
		[1958, 792],
		[1959, 794],
		[1963, 802],
		[1964, 804],
		[1990, 804]
	])('Regelaltersgrenze für Jahrgang %i: %i Monate', (year, months) => {
		expect(standardAgeMonths(year)).toBe(months);
	});

	it('die Rente beginnt im Monat nach dem Geburtstag', () => {
		expect(monthAtAge('1984-08-14', 804)).toBe('2051-09');
		expect(monthAtAge('1984-12-31', 804)).toBe('2052-01');
	});

	it('wer am Ersten geboren ist, vollendet das Lebensjahr am Tag davor', () => {
		expect(monthAtAge('1984-08-01', 804)).toBe('2051-08');
	});

	it('Alter in Worten', () => {
		expect(ageLabel(804)).toBe('67');
		expect(ageLabel(781)).toBe('65 und 1 Monat');
		expect(ageLabel(786)).toBe('65 und 6 Monaten');
	});

	it('Geburtsdatum nur als gültiger Tag von 1930 bis 2004', () => {
		expect(isBirthDate('1984-02-29')).toBe(true);
		expect(isBirthDate('1985-02-29')).toBe(false);
		expect(isBirthDate('1929-12-31')).toBe(false);
		expect(isBirthDate('2005-01-01')).toBe(false);
		expect(isBirthDate('14.08.1984')).toBe(false);
	});
});

describe('Kaufkraft', () => {
	it('Monate zwischen zwei Monaten, auch rückwärts', () => {
		expect(monthsBetween('2026-12', '2027-01')).toBe(1);
		expect(monthsBetween('2027-01', '2026-11')).toBe(-2);
	});

	it('420 € im April 2049 sind bei 2 % Inflation Ende 2026 etwa 270 € wert', () => {
		expect(Math.round(toReal(42_000, '2049-04', '2026-12', 2000))).toBe(26_989);
	});

	it('Umrechnung in Euro des Jahres hebt die Umrechnung in Kaufkraft auf', () => {
		expect(inPrices(26_989, '2049-04', '2026-12', 2000, true)).toBe(42_001);
		expect(inPrices(26_989, '2049-04', '2026-12', 2000, false)).toBe(26_989);
	});

	it('ohne Steigerung bleibt der Wert', () => {
		expect(growth(0, 300)).toBe(1);
	});
});

describe('Gesetzliche Rente', () => {
	const base = {
		amountCents: 148_000,
		reachedCents: 69_000,
		statedMonth: '2026-05',
		standardMonth: '2051-09',
		cut: 0.003,
		bonus: 0.005
	};

	it('zur Regelaltersgrenze gilt der Wert aus dem Brief', () => {
		expect(statutoryPension({ ...base, startMonth: '2051-09' })).toEqual({
			cents: 148_000,
			adjustment: 0
		});
	});

	it('zwei Jahre früher: weniger Beiträge und 7,2 % Abschlag', () => {
		const r = statutoryPension({ ...base, startMonth: '2049-09' });
		expect(r.adjustment).toBeCloseTo(-0.072);
		expect(r.cents).toBe(131_556);
	});

	it('ein Jahr später: mehr Beiträge und 6 % Zuschlag', () => {
		const r = statutoryPension({ ...base, startMonth: '2052-09' });
		expect(r.adjustment).toBeCloseTo(0.06);
		expect(r.cents).toBe(160_186);
	});

	it('ein Brief nach der Regelaltersgrenze zählt unverändert', () => {
		const r = statutoryPension({
			...base,
			statedMonth: '2051-10',
			startMonth: '2051-09'
		});
		expect(r.cents).toBe(148_000);
	});
});

describe('Bedarf aus dem Plan', () => {
	const start = '2051-09';

	it.each<[string, PlanCost, boolean, string]>([
		[
			'Sparrate',
			cost('ETF', { saving: true, transfer: true }),
			false,
			'Sparen endet mit der Rente'
		],
		[
			'Umbuchung',
			cost('Dauerauftrag', { transfer: true }),
			false,
			'Umbuchung zwischen euren Konten'
		],
		['Kredit', cost('Rate', { loanEnd: '2046-09' }), false, 'Kredit endet 09/2046'],
		['befristeter Posten', cost('Zeitung', { validTo: '2027-06' }), false, 'endet 06/2027'],
		['Kinder', cost('Hort', { category: 'Kinder' }), false, 'Kinder sind dann erwachsen'],
		['Berufsunfähigkeit', cost('Berufsunfähigkeit Anna'), false, 'nur im Berufsleben'],
		['Risikoleben', cost('Risikolebensversicherung'), false, 'nur bis zur Rente'],
		['alles andere', cost('Strom'), true, '']
	])('Vorschlag für %s', (_, c, keep, reason) => {
		expect(suggestItem(c, start, 'owned')).toMatchObject({ keep, reason });
	});

	it('eine Kategorie „Kindle“ ist nicht „Kinder“', () => {
		expect(suggestItem(cost('Abo', { category: 'Kindle' }), start, 'owned').keep).toBe(true);
	});

	it('ein Posten, der erst in der Rente endet, zählt bis dahin', () => {
		expect(suggestItem(cost('Leasing', { validTo: '2055-01' }), start, 'owned')).toEqual({
			keep: true,
			reason: 'bis 01/2055',
			until: '2055-01'
		});
	});

	it('ein Kredit über den Rentenbeginn hinaus richtet sich nach „Wohnen“', () => {
		const c = cost('Rate', { loanEnd: '2053-06' });
		expect(suggestItem(c, start, 'loan')).toMatchObject({ keep: true, until: '2053-06' });
		expect(suggestItem(c, start, 'owned').keep).toBe(false);
		expect(suggestItem(c, start, 'rent').reason).toBe('ihr wohnt dann zur Miete');
		expect(suggestItem(cost('Rate', { loanEnd: null }), start, 'loan')).toMatchObject({
			keep: true,
			until: null
		});
	});

	it('ein neuer Posten ist offen und zählt nicht, Umbuchungen und Sparraten sind es nie', () => {
		const lines = needLines(
			[cost('Fitnessstudio'), cost('Dauerauftrag', { transfer: true })],
			new Map(),
			start,
			'owned'
		);
		expect(lines.map((l) => [l.name, l.state, l.cents])).toEqual([
			['Fitnessstudio', 'open', 0],
			['Dauerauftrag', 'drop', 0]
		]);
	});

	it('eigene Zuordnungen gehen dem Vorschlag vor', () => {
		const lines = needLines(
			[cost('Hort', { category: 'Kinder' }), cost('Essen'), cost('Strom'), cost('Auto')],
			new Map([
				['hort', { mode: 'keep', amountCents: null }],
				['essen', { mode: 'amount', amountCents: 8_000 }],
				['strom', { mode: 'drop', amountCents: null }],
				['auto', { mode: 'auto', amountCents: null }]
			]),
			start,
			'owned'
		);
		expect(lines.map((l) => [l.state, l.cents])).toEqual([
			['keep', 10_000],
			['keep', 8_000],
			['drop', 0],
			['keep', 10_000]
		]);
	});

	it('die Zuordnung hängt am Namen, gleichnamige Posten zählen zusammen', () => {
		expect(itemKey('  Strom   Haus ')).toBe('strom haus');
		const lines = needLines(
			[cost('Strom'), cost('strom')],
			new Map([['strom', { mode: 'auto', amountCents: null }]]),
			start,
			'owned'
		);
		expect(lines).toHaveLength(1);
		expect(lines[0].cents).toBe(20_000);
	});

	it('Bedarf mit eigener Steigerung wächst in heutiger Kaufkraft nur um die Differenz', () => {
		const flat = { cents: 10_000, growthMilliPct: null, from: null, until: null };
		const rent = { ...flat, growthMilliPct: 4000 };
		expect(needAt([flat], '2036-12', '2026-12', 2000)).toBe(10_000);
		expect(needAt([rent], '2036-12', '2026-12', 2000)).toBe(12_143);
	});

	it('Bedarf zählt nur von „ab“ bis „bis“', () => {
		const c = { cents: 10_000, growthMilliPct: null, from: '2030-01', until: '2030-02' };
		const at = (m: string) => needAt([c], m, '2026-12', 0);
		expect([at('2029-12'), at('2030-01'), at('2030-02'), at('2030-03')]).toEqual([
			0, 10_000, 10_000, 0
		]);
	});
});

describe('Entnahme', () => {
	it('Verzehr: 200.000 € reichen 28 Jahre für 679,96 € im Monat (3 % Rendite, 2 % Inflation)', () => {
		expect(withdrawal(20_000_000, 3000, 2000, 336)).toBe(67_996);
	});

	it('Rendite gleich Inflation: einfach geteilt', () => {
		expect(withdrawal(12_000_000, 2000, 2000, 120)).toBe(100_000);
	});

	it('Rendite unter der Inflation: das Vermögen verliert Kaufkraft', () => {
		expect(withdrawal(10_000_000, 2000, 2500, 300)).toBe(31_344);
	});

	it('kein Verzehr: nur der Ertrag über der Inflation, nie negativ', () => {
		expect(withdrawal(20_000_000, 3000, 2000, null)).toBe(16_254);
		expect(withdrawal(20_000_000, 2000, 2500, null)).toBe(0);
	});

	it('ohne Vermögen oder ohne Laufzeit gibt es keine Entnahme', () => {
		expect(withdrawal(0, 3000, 2000, 336)).toBe(0);
		expect(withdrawal(-5, 3000, 2000, null)).toBe(0);
		expect(withdrawal(10_000, 3000, 2000, 0)).toBe(0);
	});
});

describe('Notgroschen', () => {
	it('kommt der Reihe nach von den Konten und nie von leeren', () => {
		expect(reserveShares([500, -5, 1000], 800)).toEqual([500, 0, 300]);
		expect(reserveShares([100], 800)).toEqual([100]);
	});
});

describe('Zeitabschnitte', () => {
	// Privat versichert und steuerfrei: keine Abzüge, die Zahlen lassen sich von Hand rechnen.
	const insured = { insurance: 'private' as const, premiumCents: 0, premiumGrowthMilliPct: 0 };
	const untaxed = { tax: 'free' as const, taxShareMilliPct: 0, gainShare: 0, exemptionBp: 0 };
	const input: RetirementInput = {
		now: '2026-12',
		inflation: 0,
		persons: [
			{
				id: 'a',
				name: 'Anna',
				birthDate: '1984-08-14',
				start: '2051-09',
				salaryCents: 352_000,
				...insured
			},
			{
				id: 'b',
				name: 'Ben',
				birthDate: '1982-03-03',
				start: '2049-04',
				salaryCents: null,
				...insured
			}
		],
		incomes: [
			{
				id: 'gb',
				personId: 'b',
				label: 'Gesetzliche Rente Ben',
				group: 'statutory',
				from: '2049-04',
				grossCents: 104_000,
				growthMilliPct: null,
				...untaxed
			},
			{
				id: 'ga',
				personId: 'a',
				label: 'Gesetzliche Rente Anna',
				group: 'statutory',
				from: '2051-09',
				grossCents: 148_000,
				growthMilliPct: null,
				...untaxed
			}
		],
		costs: [
			{ cents: 200_000, growthMilliPct: null, from: null, until: null },
			{ cents: 50_000, growthMilliPct: null, from: null, until: '2055-12' }
		],
		savingAt: () => 40_000,
		rules: BUILT_IN_RULES.at(-1)!.rules,
		jointTax: true,
		returnAfterMilliPct: 3000
	};

	it('Übergang mit Gehalt und Sparrate, dann beide in Rente, dann ohne Kredit', () => {
		const list = phases(input);
		expect(list.map((p) => [p.from, p.to, p.kind, p.needCents, p.saldoCents])).toEqual([
			['2049-04', '2051-08', 'transition', 250_000, 104_000 + 352_000 - 250_000 - 40_000],
			['2051-09', '2055-12', 'retired', 250_000, 252_000 - 250_000],
			['2056-01', null, 'retired', 200_000, 252_000 - 200_000]
		]);
		expect(list[0]).toMatchObject({ retired: ['Ben'], working: ['Anna'] });
		expect(mainPhase(list).from).toBe('2051-09');
	});

	it('der steuerfreie Teil der Rente bleibt in Euro gleich, die Steuer steigt also mit der Zeit', () => {
		const list = phases({
			...input,
			inflation: 2000,
			persons: [input.persons[1]],
			incomes: [
				{ ...input.incomes[0], grossCents: 300_000, tax: 'cohort', taxShareMilliPct: 84_000 }
			],
			costs: [{ cents: 1, growthMilliPct: null, from: null, until: '2069-03' }]
		});
		const [first, later] = list.map((p) => p.incomes[0]);
		expect(later.grossCents).toBe(first.grossCents);
		expect(later.deduction.taxCents).toBeGreaterThan(first.deduction.taxCents + 1_000);
	});

	it('private Beiträge mindern die Steuer erst ab der Rente der Person', () => {
		const taxed = (premiumCents: number, start: string) =>
			phases({
				...input,
				persons: [{ ...input.persons[1], start, premiumCents }],
				incomes: [{ ...input.incomes[0], grossCents: 300_000, tax: 'full' }]
			})[0].incomes[0].deduction.taxCents;
		expect(taxed(50_000, '2049-04')).toBeLessThan(taxed(0, '2049-04'));
	});

	it('ohne Gehalt der arbeitenden Person bleibt der Saldo der Übergangszeit offen', () => {
		const [anna, ben] = input.persons;
		const list = phases({ ...input, persons: [{ ...anna, salaryCents: null }, ben] });
		expect(list[0].saldoCents).toBeNull();
		expect(list[1].saldoCents).not.toBeNull();
	});

	it('eine Rente ohne Steigerung verliert mit der Zeit Kaufkraft', () => {
		const list = phases({
			...input,
			inflation: 2000,
			persons: [input.persons[1]],
			incomes: [{ ...input.incomes[0], growthMilliPct: 0 }],
			costs: [{ cents: 1, growthMilliPct: null, from: null, until: '2059-03' }]
		});
		expect(list[0].incomeCents).toBe(104_000);
		expect(list[1].incomeCents).toBe(Math.round(104_000 / 1.02 ** 10));
	});

	it('wer schon in Rente ist: die Rechnung beginnt heute', () => {
		const list = phases({
			...input,
			persons: [{ ...input.persons[1], start: '2020-01' }],
			incomes: [{ ...input.incomes[0], from: '2020-01' }]
		});
		expect(list[0].from).toBe('2026-12');
		expect(list[0].kind).toBe('retired');
	});
});

describe('Anzeige', () => {
	it('der Saldo wird auf 10 € gerundet; ein paar Euro minus sind keine Lücke', () => {
		expect(verdict(-7_000)).toEqual({ tone: 'short', roundedCents: -7_000 });
		expect(verdict(-400)).toEqual({ tone: 'ok', roundedCents: 0 });
		expect(verdict(16_320)).toEqual({ tone: 'ok', roundedCents: 16_000 });
	});

	it('unbekannte gespeicherte Werte fallen auf den Standard zurück', () => {
		expect(oneOf(['a', 'b'] as const, 'b', 'a')).toBe('b');
		expect(oneOf(['a', 'b'] as const, 'x', 'a')).toBe('a');
	});
});

describe('Szenarien', () => {
	it('Vorschlag aus dem mittleren Szenario, nie unter 0 % oder über 15 %', () => {
		const middle = {
			inflationMilliPct: 2000,
			pensionGrowthMilliPct: 2000,
			returnBeforeMilliPct: 5000,
			returnAfterMilliPct: 3000
		};
		expect(suggestScenarios(middle)).toEqual({
			cautious: {
				inflationMilliPct: 2500,
				pensionGrowthMilliPct: 2000,
				returnBeforeMilliPct: 3000,
				returnAfterMilliPct: 2000
			},
			optimistic: {
				inflationMilliPct: 2000,
				pensionGrowthMilliPct: 2500,
				returnBeforeMilliPct: 6500,
				returnAfterMilliPct: 4000
			}
		});
		const edge = suggestScenarios({
			...middle,
			returnBeforeMilliPct: 14_500,
			returnAfterMilliPct: 500
		});
		expect(edge.cautious.returnAfterMilliPct).toBe(0);
		expect(edge.optimistic.returnBeforeMilliPct).toBe(15_000);
	});
});

describe('Vermögensverlauf', () => {
	it('Verzehr: nach 10 von 28 Jahren sind noch 134.752,90 € da, am Ende nichts', () => {
		const at = (n: number) => remainingCapital(20_000_000, 67_996.01, 3000, 2000, n, 336);
		expect(at(0)).toBe(20_000_000);
		expect(at(120) / 100).toBeCloseTo(134_752.9, 0);
		expect(at(335)).toBeGreaterThan(60_000);
		expect(at(336)).toBe(0);
	});

	it('ohne Ende rechnet die Entnahme weiter, bis nichts mehr da ist', () => {
		const at = (n: number) => remainingCapital(20_000_000, 50_000, 3000, 2000, n, null);
		expect(at(120) / 100).toBeCloseTo(157_445.88, 0);
		expect(at(1200)).toBe(0);
	});

	it('kein Verzehr: Mit dem Ertrag über der Inflation bleibt die Kaufkraft erhalten', () => {
		const draw = withdrawal(20_000_000, 3000, 2000, null);
		expect(remainingCapital(20_000_000, draw, 3000, 2000, 360, null) / 20_000_000).toBeCloseTo(
			1,
			3
		);
	});

	it('Rendite gleich Inflation: jeden Monat eine Entnahme weniger', () => {
		expect(remainingCapital(120_000, 1000, 2000, 2000, 30, 120)).toBeCloseTo(90_000);
	});

	it('gerechnet wird heute, jeden Januar, zum Rentenbeginn und am Ende', () => {
		expect(wealthMonths('2026-12', '2028-05', '2030-01')).toEqual([
			'2026-12',
			'2027-01',
			'2028-01',
			'2028-05',
			'2029-01',
			'2030-01'
		]);
	});
});

describe('Was wäre, wenn …?', () => {
	const p = (name: string, birthDate: string, years: number, months = 0) => ({
		name,
		birthDate,
		retireAgeMonths: years * 12 + months,
		start: monthAtAge(birthDate, years * 12 + months)
	});
	const anna = p('Anna', '1984-08-14', 67);
	const ben = p('Ben', '1982-03-03', 67);

	it('drei Jahre vor bis ein Jahr nach dem geplanten Alter, nicht vor 63', () => {
		expect(ageOptions([anna, ben], '2026-12')).toEqual({
			planned: 67,
			ages: [64, 65, 66, 67, 68],
			names: ['Anna', 'Ben']
		});
		expect(ageOptions([p('Anna', '1984-08-14', 64)], '2026-12').ages).toEqual([63, 64, 65]);
	});

	it('verschiedene oder krumme Alter haben kein gemeinsames geplantes Alter', () => {
		expect(ageOptions([anna, p('Ben', '1982-03-03', 65)], '2026-12').planned).toBeNull();
		expect(ageOptions([p('Ben', '1982-03-03', 65, 6)], '2026-12').planned).toBeNull();
	});

	it('wer schon in Rente ist, zählt nicht; Alter in der Vergangenheit gibt es nicht', () => {
		const old = p('Ben', '1955-03-03', 66);
		expect(ageOptions([anna, old], '2026-12').names).toEqual(['Anna']);
		expect(ageOptions([old], '2026-12')).toEqual({ planned: null, ages: [], names: [] });
		// Wird im August 2027 67 Jahre alt: 64 bis 66 sind schon vorbei.
		expect(ageOptions([p('Anna', '1960-08-14', 67)], '2026-12').ages).toEqual([67, 68]);
	});

	it('nur Werte aus der Auswahl zählen', () => {
		const options = ageOptions([anna, ben], '2026-12');
		const read = (q: string) => parseWhatIf(new URLSearchParams(q), options);
		expect(read('alter=66&sparen=200')).toEqual({
			...NO_WHAT_IF,
			ageYears: 66,
			extraCents: 20_000
		});
		for (const q of ['', 'alter=67', 'alter=40&sparen=75', 'alter=x&sparen=-50']) {
			expect(read(q)).toEqual(NO_WHAT_IF);
		}
	});
});

describe('Früher aufhören (Stufe 3)', () => {
	const pot = (cents: number, returnMilliPct = 0, from: string | null = null) => ({
		cents,
		returnMilliPct,
		from
	});

	it('wer vor der Rente aufhört, sammelt nur bis dahin Anwartschaften', () => {
		const base = {
			amountCents: 200_000,
			reachedCents: 100_000,
			statedMonth: '2030-01',
			standardMonth: '2040-01',
			startMonth: '2040-01',
			cut: 0.003,
			bonus: 0.005
		};
		expect(statutoryPension(base)).toEqual({ cents: 200_000, adjustment: 0 });
		expect(statutoryPension({ ...base, stopMonth: '2035-01' })).toEqual({
			cents: 150_000,
			adjustment: 0
		});
	});

	it('zahlt Fehlbeträge aus den Töpfen der Reihe nach', () => {
		const needs = ['2050-01', '2050-02', '2050-03'].map((month) => ({ month, cents: 100 }));
		expect(coverGap([pot(250), pot(500)], needs, '2050-04', 0)).toEqual({
			rest: [0, 450],
			uncoveredCents: 0
		});
		expect(coverGap([pot(250)], needs, '2050-04', 0)).toEqual({ rest: [0], uncoveredCents: 50 });
	});

	it('früher entnommenes Geld fehlt samt Rendite über der Inflation', () => {
		const needs = [{ month: '2049-01', cents: 10_000 }];
		const { rest } = coverGap([pot(100_000, 5_000)], needs, '2050-01', 2_000);
		expect(rest[0]).toBeCloseTo(100_000 - (10_000 * 1.05) / 1.02);
	});

	it('eine spätere Auszahlung hilft vorher nicht', () => {
		const needs = [{ month: '2049-01', cents: 100 }];
		expect(coverGap([pot(1_000, 0, '2049-02')], needs, '2050-01', 0).uncoveredCents).toBe(100);
	});

	it('Saldo in Kurzform', () => {
		expect([-71_000, 0, 55_000].map((roundedCents) => saldoShort({ roundedCents }))).toEqual([
			'fehlen 710 €',
			'geht genau auf',
			'übrig 550 €'
		]);
	});
});
