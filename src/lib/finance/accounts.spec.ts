import { describe, expect, it } from 'vitest';
import { ACCOUNT_GROUPS, ACCOUNT_KINDS, groupAccounts, type AccountKind } from './accounts.ts';

const account = (name: string, kind: AccountKind, cents: number | null) => ({
	name,
	kind,
	latest: cents === null ? null : { cents }
});

describe('groupAccounts', () => {
	it('ordnet jede Kontoart genau einer Gruppe zu', () => {
		expect(ACCOUNT_GROUPS.flatMap((g) => g.kinds).sort()).toEqual([...ACCOUNT_KINDS].sort());
	});

	it('gruppiert nach Art, behält die Reihenfolge und lässt leere Gruppen weg', () => {
		const groups = groupAccounts([
			account('ETF', 'depot', 600_00),
			account('Tagesgeld', 'savings', 100_00),
			account('Giro', 'giro', 200_00),
			account('Bausparer', 'building_savings', 100_00),
			account('Giro Kind', 'giro', null)
		]);
		expect(groups.map((g) => [g.label, g.accounts.map((a) => a.name)])).toEqual([
			['Girokonten', ['Giro', 'Giro Kind']],
			['Sparen', ['Tagesgeld', 'Bausparer']],
			['Depots', ['ETF']]
		]);
		expect(groups.map((g) => [g.sumCents, g.share])).toEqual([
			[200_00, 20],
			[200_00, 20],
			[600_00, 60]
		]);
	});

	it('zeigt ohne Stand keine 0, sondern keine Summe', () => {
		const [giro, pension] = groupAccounts([
			account('Giro', 'giro', 100_00),
			account('Vorsorge', 'pension', null)
		]);
		expect([giro.share, pension.sumCents, pension.share]).toEqual([100, null, null]);
	});

	it('rechnet keine Anteile, wenn eine Gruppe im Minus ist oder nichts da ist', () => {
		const minus = groupAccounts([
			account('Giro', 'giro', -50_00),
			account('Tagesgeld', 'savings', 200_00)
		]);
		expect(minus.map((g) => g.share)).toEqual([null, null]);
		expect(groupAccounts([account('Giro', 'giro', 0)])[0].share).toBeNull();
	});
});
