import { describe, expect, it } from 'vitest';
import {
	ageLimits,
	BUILT_IN_RULES,
	formatRule,
	monthlyAdjustment,
	readRules,
	ruleConflict,
	taxableShare,
	yieldShare
} from './retirement-rules.ts';

/** Issue #153, Stufe 3: Regelwerte. */
const R = BUILT_IN_RULES.at(-1)!.rules;

describe('Regelwerte lesen', () => {
	it.each(BUILT_IN_RULES.map((b) => [b.fromYear, b]))(
		'mitgelieferte Fassung %i ist gültig',
		(_, b) => {
			expect(readRules(JSON.stringify(b.rules))).toEqual(b.rules);
		}
	);

	it('unvollständige, unsinnige oder widersprüchliche Werte werden abgelehnt', () => {
		expect(readRules('{')).toBeNull();
		expect(readRules('null')).toBeNull();
		expect(readRules('{}')).toBeNull();
		expect(readRules(JSON.stringify({ ...R, care: -1 }))).toBeNull();
		expect(readRules(JSON.stringify({ ...R, care: 3.5 }))).toBeNull();
		expect(readRules(JSON.stringify({ ...R, zone2End: R.basicAllowance }))).toBeNull();
		expect(ruleConflict({ ...R, rate3: 10_000 })?.key).toBe('rate3');
	});

	it('zeigt Werte mit Einheit', () => {
		expect(formatRule('healthExtra', 2_900)).toBe('2,9 %');
		expect(formatRule('companyAllowance', 20_650)).toBe('206,50 €');
		expect(formatRule('basicAllowance', 1_234_800)).toBe('12.348 €');
		expect(formatRule('standardAgeYears', 67)).toBe('67 Jahre');
		expect(formatRule('standardAgeMonths', 1)).toBe('1 Monat');
		expect(formatRule('standardAgeMonths', 2)).toBe('2 Monate');
		expect(formatRule('taxableYear', 2027)).toBe('2027');
	});
});

describe('Altersgrenzen', () => {
	it('ältere Jahrgänge nach der Tabelle, ab 1964 nach den Regelwerten', () => {
		expect(ageLimits('1959-05-01', R, false).standardMonths).toBe(794);
		expect(ageLimits('1984-08-14', R, false)).toEqual({ standardMonths: 804, earliestMonths: 756 });
		expect(ageLimits('1984-08-14', { ...R, standardAgeMonths: 3 }, false).standardMonths).toBe(807);
	});

	it.each([
		['1967-12-31', 804, 756],
		['1968-01-01', 806, 768],
		['1975-06-01', 810, 768]
	])('Reformentwurf, geboren am %s: %i Monate, frühestens %i', (birth, standard, earliest) => {
		expect(ageLimits(birth, R, true)).toEqual({
			standardMonths: standard,
			earliestMonths: earliest
		});
	});

	it('höherer Abschlag im Entwurf erst ab Juli 1965 und bei Beginn ab Juli 2028', () => {
		const cut = (birth: string, start: string, reform = true) =>
			monthlyAdjustment(birth, start, R, reform).cut;
		expect(cut('1965-07-01', '2028-07')).toBe(0.004);
		expect(cut('1965-06-30', '2028-07')).toBe(0.003);
		expect(cut('1965-07-01', '2028-06')).toBe(0.003);
		expect(cut('1965-07-01', '2028-07', false)).toBe(0.003);
	});
});

describe('Steuerpflichtiger Anteil', () => {
	it.each([
		[2004, 50],
		[2014, 68],
		[2020, 80],
		[2022, 82],
		[2023, 82.5],
		[2027, 84.5],
		[2051, 96.5],
		[2058, 100],
		[2070, 100]
	])('Rentenbeginn %i: %f %% wie in der Tabelle des § 22 EStG', (year, pct) => {
		expect(taxableShare(year, R)).toBe(pct * 1000);
	});

	it.each([
		[60, 22],
		[61, 22],
		[63, 20],
		[66, 18],
		[67, 17],
		[70, 15],
		[73, 13],
		[90, 8]
	])('Ertragsanteil mit %i Jahren: %i %%', (age, pct) => {
		expect(yieldShare(age)).toBe(pct * 1000);
	});
});
