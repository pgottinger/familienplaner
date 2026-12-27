import { describe, expect, it } from 'vitest';
import { mergeContracts, type ContractItem } from './contracts.ts';

const item = (name: string, extra: Partial<ContractItem> = {}): ContractItem => ({
	name,
	provider: 'Stadtwerke',
	contractNumber: '4711',
	validFrom: null,
	validTo: null,
	...extra
});

describe('Verträge aus mehreren Versionen (Issue #185)', () => {
	it('lässt Posten ohne Anbieter und ohne Nummer weg, eine der beiden Angaben genügt', () => {
		const list = mergeContracts([
			[
				item('Strom', { contractNumber: '' }),
				item('Verein', { provider: '' }),
				item('Lebensmittel', { provider: '', contractNumber: '' })
			]
		]);
		expect(list.map((c) => c.item.name)).toEqual(['Strom', 'Verein']);
	});

	it('führt einen kopierten Posten zusammen: Beginn aus der ersten, Ende aus der letzten Version', () => {
		const first = item('Strom', { validFrom: '2026-01', validTo: '2026-12' });
		const list = mergeContracts([
			[first],
			[item('Strom', { validFrom: '2027-01', validTo: '2027-12' })]
		]);
		expect(list).toEqual([{ item: first, validFrom: '2026-01', validTo: '2027-12' }]);
	});

	it('zeigt nach einem Anbieterwechsel beide Verträge', () => {
		const list = mergeContracts([[item('Strom')], [item('Strom', { provider: 'Ökostrom' })]]);
		expect(list.map((c) => c.item.provider)).toEqual(['Stadtwerke', 'Ökostrom']);
	});

	it('hält gleiche Posten derselben Version getrennt, auch nach dem Kopieren', () => {
		const twice = [item('Handy'), item('Handy')];
		expect(mergeContracts([twice, twice])).toHaveLength(2);
	});

	it('kommt ohne Versionen aus', () => {
		expect(mergeContracts([])).toEqual([]);
	});
});
