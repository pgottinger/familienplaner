import { describe, expect, it } from 'vitest';
import {
	ageAtYearStart,
	describeParams,
	formatShare,
	parseSubsidyParams,
	ruleFor,
	stateForYear,
	stateMonthly,
	stateTotal,
	stateWindow,
	subsidyForYear,
	SUBSIDY_TEMPLATES,
	toSubsidyKey,
	type SubsidyChild,
	type SubsidyInput,
	type SubsidyParams
} from './subsidy.ts';
import { plannedInflow, type PlanItem } from './plan.ts';

/**
 * Geförderte Altersvorsorge (Issue #114, Stufe 4, Kommentar 4: T-150 bis T-160). Grundlage
 * sind die Vorlagen aus Kommentar 1 bzw. dem Wortlaut des AltVRefG (§§ 84–86 EStG n. F.):
 * Grundzulage 50 % bis 360 €, 25 % bis 1.800 €; Kinderzulage 100 % bis 300 € je Kind;
 * Mindesteigenbeitrag 120 €; Einmalbonus 200 € unter 25.
 */
const template = (key: string) => SUBSIDY_TEMPLATES.find((t) => t.key === key)!.params;
const AVD = template('avd');
const RIESTER = template('riester_old');
const FRUEHSTART = template('fruehstart');

const TOM: SubsidyChild = { name: 'Tom', birthYear: 2014, untilYear: null };
const MIA: SubsidyChild = { name: 'Mia', birthYear: 2020, untilYear: null };

function input(own: number, extra: Partial<SubsidyInput> = {}): SubsidyInput {
	return { year: 2027, ownCents: own, children: [], ageAtStart: 40, firstYear: false, ...extra };
}

describe('Zulage Altersvorsorgedepot ab 2027 (T-150 bis T-156)', () => {
	it('1.800 € Eigenbeitrag mit zwei Kindern: 180 + 360 Grundzulage, 2 × 300 Kinderzulage, zusammen 1.140 € (T-150, Bild 8)', () => {
		const r = subsidyForYear(AVD, input(180_000, { children: [TOM, MIA] }));
		expect(r.base.map((l) => l.cents)).toEqual([18_000, 36_000]);
		expect(r.base.map((l) => l.label)).toEqual([
			'Grundzulage 50 % bis 360,00 €',
			'Grundzulage 25 % von 360,01 € bis 1.800,00 €'
		]);
		expect(r.children).toEqual([
			{ label: 'Kinderzulage Tom', cents: 30_000 },
			{ label: 'Kinderzulage Mia', cents: 30_000 }
		]);
		expect(r.totalCents).toBe(114_000);
		expect(r.minOwnReached).toBe(true);
		expect(r.fullAtCents).toBeNull();
		expect(r.hints).toEqual([]);
	});

	it('1.000 € ohne Kinder: 180 € + 25 % von 640 € = 340 € (T-151)', () => {
		const r = subsidyForYear(AVD, input(100_000));
		expect(r.totalCents).toBe(34_000);
		expect(r.fullAtCents).toBe(180_000);
		expect(r.hints).toEqual([
			'Mit 800,00 € mehr Eigenbeitrag (1.800,00 € im Jahr) wäre die volle Zulage möglich.'
		]);
	});

	it('an der Stufengrenze rundet jede Stufe für sich: 360,00 € und 360,01 € ergeben je 180 € (T-152)', () => {
		expect(subsidyForYear(AVD, input(36_000)).totalCents).toBe(18_000);
		const r = subsidyForYear(AVD, input(36_001));
		expect(r.base.map((l) => l.cents)).toEqual([18_000, 0]);
		expect(r.totalCents).toBe(18_000);
		// 25 % von 0,02 € = 0,005 € → kaufmännisch 0,01 €.
		expect(subsidyForYear(AVD, input(36_002)).totalCents).toBe(18_001);
	});

	it('2.400 € werden auf 1.800 € gedeckelt: Grundzulage 540 € mit Hinweis (T-153)', () => {
		const r = subsidyForYear(AVD, input(240_000));
		expect(r.eligibleCents).toBe(180_000);
		expect(r.baseCents).toBe(54_000);
		expect(r.hints).toEqual([
			'Eigenbeitrag über dem förderfähigen Betrag: gefördert werden 1.800,00 €.'
		]);
	});

	it('unter dem Mindesteigenbeitrag von 120 € gibt es keine Zulage, ab 120 € 60 € Grundzulage (T-154)', () => {
		const below = subsidyForYear(AVD, input(11_999, { children: [TOM] }));
		expect(below.totalCents).toBe(0);
		// 50 % von 119,99 € = 59,995 € → 60,00 €.
		expect(below.fullCents).toBe(6_000 + 11_999);
		expect(below.minOwnReached).toBe(false);
		expect(below.hints[0]).toBe('Mindesteigenbeitrag 120,00 € nicht erreicht: keine Zulage.');
		const at = subsidyForYear(AVD, input(12_000));
		expect(at.totalCents).toBe(6_000);
		expect(at.minOwnReached).toBe(true);
	});

	it('Berufseinsteigerbonus nur im ersten Beitragsjahr und nur unter 25 zu Beginn des Jahres (T-155)', () => {
		const first = subsidyForYear(AVD, input(180_000, { ageAtStart: 24, firstYear: true }));
		expect(first.starterCents).toBe(20_000);
		expect(first.totalCents).toBe(74_000);
		expect(subsidyForYear(AVD, input(180_000, { ageAtStart: 24 })).starterCents).toBe(0);
		expect(
			subsidyForYear(AVD, input(180_000, { ageAtStart: 25, firstYear: true })).starterCents
		).toBe(0);
		const unknown = subsidyForYear(AVD, input(180_000, { ageAtStart: null, firstYear: true }));
		expect(unknown.starterCents).toBe(0);
		expect(unknown.hints).toContain(
			'Ohne Geburtsdatum prüft die App den Berufseinsteigerbonus nicht.'
		);
	});

	it('Geburtstag am 1. Januar: Das Lebensjahr ist zu Beginn des Jahres schon vollendet (T-155, Grenzfall)', () => {
		expect(ageAtYearStart('2002-01-01', 2027)).toBe(25);
		expect(ageAtYearStart('2002-01-02', 2027)).toBe(24);
		expect(ageAtYearStart('2002-12-31', 2027)).toBe(24);
	});

	it('Kinderzulage bei kleinem Eigenbeitrag: jedes Kind bekommt 100 % des Eigenbeitrags, höchstens 300 € – nicht aufgeteilt (T-156)', () => {
		const r = subsidyForYear(AVD, input(40_000, { children: [TOM, MIA] }));
		expect(r.children.map((l) => l.cents)).toEqual([30_000, 30_000]);
		expect(r.baseCents).toBe(19_000);
		const small = subsidyForYear(AVD, input(12_000, { children: [TOM, MIA] }));
		expect(small.children.map((l) => l.cents)).toEqual([12_000, 12_000]);
		expect(small.totalCents).toBe(6_000 + 24_000);
	});

	it('Kinder zählen ab dem Geburtsjahr bis zum letzten Jahr mit Kindergeld', () => {
		const kids: SubsidyChild[] = [
			{ name: 'Baby', birthYear: 2028, untilYear: null },
			{ name: 'Groß', birthYear: 2002, untilYear: 2026 },
			TOM
		];
		expect(subsidyForYear(AVD, input(180_000, { children: kids })).children).toEqual([
			{ label: 'Kinderzulage Tom', cents: 30_000 }
		]);
	});
});

describe('Riester alte Förderung (T-157, E-13)', () => {
	it('Vorjahreseinkommen 50.000 €: Mindesteigenbeitrag 2.000 − 175 = 1.825 €, dann volle 175 € (T-157)', () => {
		const r = subsidyForYear(RIESTER, input(182_500, { priorIncomeCents: 5_000_000 }));
		expect(r.minOwnCents).toBe(182_500);
		expect(r.totalCents).toBe(17_500);
		expect(r.minOwnReached).toBe(true);
	});

	it('halber Mindesteigenbeitrag (912,50 €) kürzt die Zulage anteilig auf 87,50 € (T-157)', () => {
		const r = subsidyForYear(RIESTER, input(91_250, { priorIncomeCents: 5_000_000 }));
		expect(r.totalCents).toBe(8_750);
		expect(r.hints[0]).toBe(
			'Mindesteigenbeitrag 1.825,00 € nicht erreicht: Zulage anteilig gekürzt.'
		);
		expect(r.hints[1]).toBe(
			'Mit 912,50 € mehr Eigenbeitrag (1.825,00 € im Jahr) wäre die volle Zulage möglich.'
		);
	});

	it('Sockelbetrag 60 €, Höchstbetrag 2.100 € inklusive Zulagen (T-157)', () => {
		// Kleines Einkommen: 4 % von 5.000 € = 200 € − 175 € = 25 € → Sockel 60 €.
		expect(subsidyForYear(RIESTER, input(6_000, { priorIncomeCents: 500_000 })).minOwnCents).toBe(
			6_000
		);
		// Großes Einkommen: 4 % von 100.000 € = 4.000 € → höchstens 2.100 € − 175 €.
		expect(subsidyForYear(RIESTER, input(0, { priorIncomeCents: 10_000_000 })).minOwnCents).toBe(
			192_500
		);
	});

	it('Kinderzulage alt: 300 € für Kinder ab 2008, 185 € für ältere; sie mindert den Mindesteigenbeitrag', () => {
		const older: SubsidyChild = { name: 'Lena', birthYear: 2006, untilYear: null };
		const r = subsidyForYear(
			RIESTER,
			input(200_000, { children: [older, TOM], priorIncomeCents: 5_000_000 })
		);
		expect(r.children.map((l) => l.cents)).toEqual([18_500, 30_000]);
		expect(r.minOwnCents).toBe(200_000 - 17_500 - 18_500 - 30_000);
	});

	it('Mindesteigenbeitrag laut Anbieter geht vor; ohne ihn rechnet die App ungekürzt mit Hinweis (E-13)', () => {
		const given = subsidyForYear(RIESTER, input(50_000, { minOwnCents: 100_000 }));
		expect(given.totalCents).toBe(8_750);
		const missing = subsidyForYear(RIESTER, input(50_000));
		expect(missing.totalCents).toBe(17_500);
		expect(missing.minOwnReached).toBeNull();
		expect(missing.hints).toContain(
			'Mindesteigenbeitrag laut Anbieter fehlt: Zulage ohne Kürzung gerechnet.'
		);
	});

	it('anteilige Kürzung trifft auch den Einmalbonus', () => {
		const r = subsidyForYear(
			RIESTER,
			input(50_000, { minOwnCents: 100_000, ageAtStart: 22, firstYear: true })
		);
		expect(r.starterCents).toBe(10_000);
		expect(r.totalCents).toBe(8_750 + 10_000);
	});
});

describe('Fassungen (T-158)', () => {
	const rules = [{ fromYear: 2029 }, { fromYear: 2027 }];
	it('ein Jahr rechnet mit der jüngsten Fassung, die schon gilt; vor der ersten gibt es keine', () => {
		expect(ruleFor(rules, 2028)?.fromYear).toBe(2027);
		expect(ruleFor(rules, 2029)?.fromYear).toBe(2029);
		expect(ruleFor(rules, 2035)?.fromYear).toBe(2029);
		expect(ruleFor(rules, 2026)).toBeNull();
	});
});

describe('Frühstart-Rente (T-159)', () => {
	const state = FRUEHSTART.monthlyState!;
	it('Kind geboren 03/2020: 10 € je Monat von 03/2026 bis 02/2038, 2026 = 100 €, gesamt 1.440 €', () => {
		expect(stateWindow(state, '2020-03')).toEqual({ from: '2026-03', to: '2038-02' });
		expect(stateMonthly(state, '2020-03', '2026-02')).toBe(0);
		expect(stateMonthly(state, '2020-03', '2026-03')).toBe(1000);
		expect(stateMonthly(state, '2020-03', '2038-02')).toBe(1000);
		expect(stateMonthly(state, '2020-03', '2038-03')).toBe(0);
		expect(stateForYear(state, '2020-03', 2026)).toBe(10_000);
		expect(stateForYear(state, '2020-03', 2027)).toBe(12_000);
		expect(stateForYear(state, '2020-03', 2038)).toBe(2_000);
		expect(stateTotal(state, '2020-03')).toBe(144_000);
	});

	it('Jahrgang 2019 bekommt nichts (Startjahrgang 2020)', () => {
		expect(stateWindow(state, '2019-12')).toBeNull();
		expect(stateForYear(state, '2019-12', 2026)).toBe(0);
		expect(stateTotal(state, '2019-12')).toBe(0);
	});
});

describe('Parameter prüfen (T-160)', () => {
	it('alle Vorlagen sind gültig und kommen unverändert durch JSON', () => {
		for (const t of SUBSIDY_TEMPLATES) {
			expect(parseSubsidyParams(JSON.stringify(t.params))).toEqual({ ok: true, params: t.params });
		}
	});

	it.each([
		['kein JSON', '{', 'Parameter: kein gültiges JSON.'],
		['kein Objekt', '[]', 'Parameter: Objekt erwartet.'],
		['unbekanntes Feld', { bonus: 1 }, 'Parameter: unbekanntes Feld „bonus“.'],
		[
			'negativer Betrag',
			{ base: { fixedCents: -1 } },
			'Grundzulage fest: ganze Zahl von 0 bis 1000000000 erwartet.'
		],
		[
			'Kommazahl',
			{ eligibleMaxCents: 1.5 },
			'Förderfähig höchstens: ganze Zahl von 0 bis 1000000000 erwartet.'
		],
		[
			'Anteil über 100 %',
			{ child: { shareBp: 10_001 } },
			'Kinderzulage Anteil: ganze Zahl von 0 bis 10000 erwartet.'
		],
		[
			'Stufen nicht aufsteigend',
			{
				base: {
					tiers: [
						{ uptoCents: 500, shareBp: 1 },
						{ uptoCents: 500, shareBp: 1 }
					]
				}
			},
			'Stufen bitte mit steigenden Beträgen.'
		],
		[
			'21 Stufen',
			{ base: { tiers: Array.from({ length: 21 }, (_, i) => ({ uptoCents: i + 1, shareBp: 1 })) } },
			'Höchstens 20 Stufen.'
		],
		[
			'Stufe mit Extra-Feld',
			{ base: { tiers: [{ uptoCents: 1, shareBp: 1, x: 1 }] } },
			'Stufe 1: unbekanntes Feld „x“.'
		],
		['Stufen keine Liste', { base: { tiers: 3 } }, 'Stufen: Liste erwartet.'],
		[
			'anteilig kein Wahrheitswert',
			{ minOwn: { proportional: 'ja' } },
			'Mindesteigenbeitrag: „anteilig“ ist ja oder nein.'
		],
		[
			'Altersfenster verkehrt',
			{ monthlyState: { cents: 1000, fromAge: 18, belowAge: 6, fromBirthYear: 2020 } },
			'Staatliche Einzahlung: Das Ende liegt vor dem Beginn.'
		],
		[
			'Jahrgang außerhalb',
			{ child: { fixedBefore: { year: 1800, cents: 1 } } },
			'Kinderzulage vor Jahrgang: ganze Zahl von 1900 bis 2100 erwartet.'
		]
	])('%s wird abgelehnt', (_name, value, error) => {
		expect(parseSubsidyParams(value)).toEqual({ ok: false, error });
	});

	it('leere Parameter sind erlaubt und ergeben keine Zulage', () => {
		const r = parseSubsidyParams('{}');
		expect(r).toEqual({ ok: true, params: {} });
		expect(subsidyForYear({}, input(100_000)).totalCents).toBe(0);
	});
});

describe('Anzeige', () => {
	it('Parameter des Altersvorsorgedepots als Zeilen wie im Bild 9', () => {
		expect(describeParams(AVD)).toEqual([
			{ group: 'Grundzulage', label: '50 % des Eigenbeitrags', value: 'bis 360,00 €' },
			{
				group: 'Grundzulage',
				label: '25 % des Eigenbeitrags',
				value: 'von 360,01 € bis 1.800,00 €'
			},
			{ group: 'Grundzulage', label: 'höchstens', value: '540,00 €' },
			{ group: 'Kinderzulage', label: '100 % des Eigenbeitrags', value: 'je Kind' },
			{ group: 'Kinderzulage', label: 'höchstens je Kind', value: '300,00 €' },
			{ group: 'Bedingungen', label: 'Mindesteigenbeitrag', value: '120,00 €' },
			{ group: 'Bedingungen', label: 'Darunter', value: 'keine Zulage' },
			{ group: 'Bedingungen', label: 'Einmalbonus unter 25 Jahren', value: '200,00 €' },
			{ group: 'Bedingungen', label: 'Förderfähig höchstens', value: '1.800,00 € im Jahr' }
		]);
	});

	it('Riester und Frühstart-Rente als Zeilen', () => {
		const riester = describeParams(RIESTER).map((l) => `${l.label}: ${l.value}`);
		expect(riester).toContain('fester Betrag: 175,00 €');
		expect(riester).toContain('Kinder geboren vor 2008: 185,00 €');
		expect(riester).toContain(
			'Mindesteigenbeitrag: 4 % des Vorjahreseinkommens, höchstens 2.100,00 €, abzüglich Zulagen'
		);
		expect(riester).toContain('Mindesteigenbeitrag mindestens: 60,00 €');
		expect(riester).toContain('Darunter: Zulage anteilig gekürzt');
		expect(describeParams(FRUEHSTART).map((l) => l.value)).toEqual([
			'10,00 €',
			'ab dem 6. bis vor dem 18. Geburtstag',
			'ab 2020'
		]);
	});

	it('Anteile mit und ohne Nachkommastellen', () => {
		expect(formatShare(5000)).toBe('50 %');
		expect(formatShare(1250)).toBe('12,5 %');
		expect(formatShare(1)).toBe('0,01 %');
	});

	it('unbekannte Schlüssel gelten als eigenes Modell', () => {
		expect(toSubsidyKey('avd')).toBe('avd');
		expect(toSubsidyKey('x')).toBe('custom');
	});

	it('Festbetrag ohne Stufen mit Deckel, Kinderzulage ohne Anteil und Festbetrag', () => {
		const p: SubsidyParams = {
			base: { fixedCents: 30_000, maxCents: 20_000 },
			child: { maxCents: 100 }
		};
		const r = subsidyForYear(p, input(1000, { children: [TOM] }));
		expect(r.baseCents).toBe(20_000);
		expect(r.childCents).toBe(0);
		expect(describeParams(p).map((l) => l.label)).toEqual([
			'fester Betrag',
			'höchstens',
			'höchstens je Kind'
		]);
	});

	it('nur ein Sockel als Mindesteigenbeitrag', () => {
		const r = subsidyForYear(
			{ base: { fixedCents: 100 }, minOwn: { floorCents: 500 } },
			input(400)
		);
		expect(r.minOwnCents).toBe(500);
		expect(r.totalCents).toBe(0);
	});

	it('Stufe mit 0 % zählt nicht zur vollen Zulage', () => {
		const p: SubsidyParams = {
			base: {
				tiers: [
					{ uptoCents: 100, shareBp: 0 },
					{ uptoCents: 1000, shareBp: 5000 }
				]
			}
		};
		expect(subsidyForYear(p, input(100)).fullAtCents).toBe(1000);
		expect(subsidyForYear(p, input(1000)).totalCents).toBe(450);
	});
});

describe('Eigenbeitrag aus dem Plan (US-17)', () => {
	const item = (id: string, amount: number, extra: Partial<PlanItem> = {}): PlanItem => ({
		id,
		kind: 'transfer',
		name: id,
		categoryId: 'c',
		basis: 'month',
		bookingDay: 1,
		validFrom: null,
		validTo: null,
		endUncertain: false,
		position: 1,
		legs: [
			{ accountId: 'giro', amountCents: -amount },
			{ accountId: 'avd', amountCents: amount }
		],
		...extra
	});
	const months = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}`);

	it('summiert die Eingänge des Kontos nach der Version des Monats und der Gültigkeit', () => {
		const versions = [
			{ id: 'v26', validFrom: '2026-01' },
			{ id: 'v27', validFrom: '2027-07' }
		];
		const items = new Map([
			['v26', [item('a', 15_000), item('ende', 5_000, { validTo: '2027-03' })]],
			['v27', [item('b', 20_000), item('jahr', 12_000, { basis: 'year' })]]
		]);
		const r = plannedInflow(versions, items, 'avd', months);
		expect(r.perMonth).toEqual([
			20_000, 20_000, 20_000, 15_000, 15_000, 15_000, 21_000, 21_000, 21_000, 21_000, 21_000, 21_000
		]);
		expect(r.totalCents).toBe(60_000 + 45_000 + 126_000);
		// Abgänge zählen nicht, ein anderes Konto hat nur Abgänge.
		expect(plannedInflow(versions, items, 'giro', months).totalCents).toBe(0);
	});

	it('vor der ersten Version ist der Eigenbeitrag 0', () => {
		expect(
			plannedInflow([{ id: 'v', validFrom: '2028-01' }], new Map(), 'avd', months).totalCents
		).toBe(0);
	});
});
