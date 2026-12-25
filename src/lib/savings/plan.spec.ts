import { describe, expect, it } from 'vitest';
import { accountLink, balanceAfter, rulePreview, ruleStatus, suggestedMonth } from './plan.ts';
import type { SavingsRule } from './ledger.ts';

const plan: SavingsRule[] = [
	{ fromMonth: '2026-03', rateCents: 500, interestBp: 300, interval: 'quarterly' }
];

describe('ruleStatus', () => {
	const rules = [{ fromMonth: '2026-03' }, { fromMonth: '2026-10' }, { fromMonth: '2027-01' }];

	it.each([
		['2026-03', 'past'],
		['2026-10', 'current'],
		['2027-01', 'future']
	] as const)('Version ab %s ist im Dezember 2026 „%s“', (fromMonth, status) => {
		expect(ruleStatus(rules, { fromMonth }, '2026-12')).toBe(status);
	});

	it('gilt ab ihrem ersten Monat', () => {
		expect(ruleStatus(rules, { fromMonth: '2027-01' }, '2027-01')).toBe('current');
		expect(ruleStatus(rules, { fromMonth: '2026-10' }, '2027-01')).toBe('past');
	});
});

describe('suggestedMonth', () => {
	it('schlägt ohne Konto diesen, sonst den nächsten Monat vor', () => {
		expect(suggestedMonth(false, '2026-12-25')).toBe('2026-12');
		expect(suggestedMonth(true, '2026-12-25')).toBe('2027-01');
	});
});

describe('rulePreview', () => {
	it('vergleicht das Ende der Prognose mit und ohne Änderung (Beispiel aus dem Issue)', () => {
		const change: SavingsRule = { ...plan[0], fromMonth: '2027-01', rateCents: 750 };
		const p = rulePreview(plan, [], '2026-12-25', change)!;
		expect(p.month).toBe('2028-12');
		expect(p.after - p.before).toBeGreaterThan(24 * 250);
	});

	it('ersetzt eine Version desselben Monats und rechnet ohne Konto von 0', () => {
		const p = rulePreview(plan, [], '2026-12-25', { ...plan[0], rateCents: 0, interestBp: 0 });
		expect(p?.after).toBe(0);
		const fresh = rulePreview([], [], '2026-12-25', { ...plan[0], fromMonth: '2026-12' });
		expect(fresh?.before).toBe(0);
		expect(fresh?.after).toBeGreaterThan(25 * 500);
	});

	it('ohne gültige Eingabe keine Vorschau', () => {
		expect(rulePreview(plan, [], '2026-12-25', null)).toBeNull();
		expect(rulePreview([], [], '2026-12-25', { ...plan[0], fromMonth: '2030-01' })).toBeNull();
	});
});

describe('balanceAfter', () => {
	it.each([
		['deposit', '20', 9247],
		['withdrawal', '8,50', 6397],
		['withdrawal', '100', -2753],
		['deposit', '', null],
		['deposit', '0', null],
		['deposit', 'abc', null],
		['skip', '20', null]
	] as const)('%s „%s“ → %s', (kind, amount, after) => {
		expect(balanceAfter(7247, kind, amount)).toBe(after);
	});
});

describe('accountLink', () => {
	it('baut den Link mit Kind, Sparrate und „Alle Buchungen“', () => {
		expect(accountLink('/sparen', 'abc')).toBe('/sparen?kind=abc');
		expect(accountLink('/sparen', 'abc', { rate: 1000, all: true })).toBe(
			'/sparen?kind=abc&rate=1000&alle'
		);
		expect(accountLink('/sparen', 'abc', { rate: null })).toBe('/sparen?kind=abc');
		expect(accountLink('/sparen', 'abc', { rate: 0 })).toBe('/sparen?kind=abc&rate=0');
	});
});
