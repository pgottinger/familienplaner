import { describe, expect, it } from 'vitest';
import {
	ACCOUNT_GROUPS,
	ACCOUNT_KINDS,
	groupAccounts,
	splitAccounts,
	hasAttorney,
	toggleAttorney,
	type AccountKind
} from './accounts.ts';

const account = (name: string, kind: AccountKind, cents: number | null) => ({
	name,
	kind,
	latest: cents === null ? null : { cents }
});

describe('Vollmacht: Chips füllen das Textfeld', () => {
	it('hängt Namen mit Komma an und nimmt sie wieder heraus', () => {
		expect(toggleAttorney('', 'Anna')).toBe('Anna');
		expect(toggleAttorney('Anna', 'Ben')).toBe('Anna, Ben');
		expect(toggleAttorney('Anna, Ben', 'Anna')).toBe('Ben');
		expect(toggleAttorney('Anna', 'Anna')).toBe('');
	});

	it('lässt andere Personen im Freitext stehen', () => {
		expect(toggleAttorney('Oma Erna (Notar), ', 'Anna')).toBe('Oma Erna (Notar), Anna');
		expect(toggleAttorney('Oma Erna (Notar), Anna', 'Anna')).toBe('Oma Erna (Notar)');
	});

	it('erkennt getippte Namen, aber keine Teile anderer Namen', () => {
		expect(hasAttorney('anna und Ben', 'Anna')).toBe(true);
		expect(hasAttorney('Annabell', 'Anna')).toBe(false);
		expect(hasAttorney('Oma Anna', 'Anna')).toBe(false);
	});
});

describe('splitAccounts', () => {
	it('verteilt Konten ohne Stände auf dieselben Gruppen wie die Kontenübersicht', () => {
		const list = [
			account('ETF', 'depot', null),
			account('Giro', 'giro', null),
			account('Tagesgeld', 'savings', null),
			account('Giro Kind', 'giro', null)
		];
		const names = (groups: { label: string; accounts: { name: string }[] }[]) =>
			groups.map((g) => [g.label, g.accounts.map((a) => a.name)]);
		expect(names(splitAccounts(list))).toEqual([
			['Girokonten', ['Giro', 'Giro Kind']],
			['Sparen', ['Tagesgeld']],
			['Depots', ['ETF']]
		]);
		expect(names(groupAccounts(list))).toEqual(names(splitAccounts(list)));
	});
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
