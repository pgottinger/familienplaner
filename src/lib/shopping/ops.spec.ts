import { describe, expect, it } from 'vitest';
import { applyOutbox, failureMessage, type SyncOp, type ViewItem } from './ops.ts';

const L = 'liste-1';
const base: ViewItem[] = [
	{ id: 'a', name: 'Milch', quantity: '2 l', checkedAt: null },
	{ id: 'b', name: 'Brot', quantity: null, checkedAt: 1000 }
];
let n = 0;
const op = (o: Partial<SyncOp> & Pick<SyncOp, 'type'>): SyncOp =>
	({ id: `op-${++n}`, listId: L, at: 5000, ...o }) as SyncOp;

describe('applyOutbox', () => {
	it('ohne Operationen bleibt der Stand gleich (und wird nicht verändert)', () => {
		const result = applyOutbox(base, [], L);
		expect(result).toEqual(base);
		expect(result[0]).not.toBe(base[0]);
	});

	it('hakt ab und nimmt zurück, markiert als ausstehend', () => {
		const result = applyOutbox(
			base,
			[
				op({ type: 'check', itemId: 'a', checked: true, at: 7000 }),
				op({ type: 'check', itemId: 'b', checked: false })
			],
			L
		);
		expect(result).toEqual([
			{ id: 'a', name: 'Milch', quantity: '2 l', checkedAt: 7000, pending: true },
			{ id: 'b', name: 'Brot', quantity: null, checkedAt: null, pending: true }
		]);
	});

	it('Abhaken eines schon abgehakten Eintrags behält den früheren Zeitpunkt', () => {
		const [, b] = applyOutbox(base, [op({ type: 'check', itemId: 'b', checked: true })], L);
		expect(b.checkedAt).toBe(1000);
	});

	it('hängt neue Einträge an, auch Abhaken darauf; Reihenfolge der Outbox gilt', () => {
		const result = applyOutbox(
			base,
			[
				op({ type: 'add', itemId: 'n1', name: 'Käse', quantity: null }),
				op({ type: 'check', itemId: 'n1', checked: true, at: 9000 }),
				op({ type: 'check', itemId: 'n1', checked: false }),
				op({ type: 'suggest', itemId: 'n2', articleId: 'x', name: 'Kaffee', quantity: '1 Pck.' })
			],
			L
		);
		expect(result.slice(2)).toEqual([
			{ id: 'n1', name: 'Käse', quantity: null, checkedAt: null, pending: true },
			{ id: 'n2', name: 'Kaffee', quantity: '1 Pck.', checkedAt: null, pending: true }
		]);
	});

	it('kein Duplikat, wenn der Artikel schon offen auf der Liste steht oder schon übertragen ist', () => {
		const result = applyOutbox(
			base,
			[
				op({ type: 'add', itemId: 'n1', name: ' milch ', quantity: null }),
				op({ type: 'add', itemId: 'a', name: 'Anderes', quantity: null }),
				// Brot liegt im Wagen – neu eintragen ist erlaubt.
				op({ type: 'add', itemId: 'n2', name: 'Brot', quantity: null })
			],
			L
		);
		expect(result.map((i) => i.id)).toEqual(['a', 'b', 'n2']);
	});

	it('Einkauf abschließen nimmt die abgehakten Einträge aus der Ansicht, offene bleiben', () => {
		const result = applyOutbox(
			base,
			[
				op({ type: 'add', itemId: 'n1', name: 'Käse', quantity: null }),
				op({ type: 'check', itemId: 'n1', checked: true }),
				op({
					type: 'finish',
					itemIds: ['n1', 'b', 'a'],
					amountCents: null,
					personId: null
				})
			],
			L
		);
		expect(result.map((i) => i.id)).toEqual(['a']);
	});

	it('Einkauf abschließen auf einer anderen Liste ändert nichts', () => {
		const result = applyOutbox(
			base,
			[
				op({
					type: 'finish',
					itemIds: ['b'],
					amountCents: null,
					personId: null,
					listId: 'andere'
				})
			],
			L
		);
		expect(result).toEqual(base);
	});

	it('ignoriert Operationen anderer Listen und unbekannter Einträge', () => {
		const result = applyOutbox(
			base,
			[
				op({ type: 'check', itemId: 'a', checked: true, listId: 'andere' }),
				op({ type: 'check', itemId: 'gibt-es-nicht', checked: true })
			],
			L
		);
		expect(result).toEqual(base);
	});
});

describe('failureMessage', () => {
	it('fasst verworfene Operationen verständlich zusammen', () => {
		expect(
			failureMessage([
				{ id: '1', status: 'ok' },
				{ id: '2', status: 'stale' }
			])
		).toBeNull();
		expect(failureMessage([{ id: '1', status: 'gone' }])).toBe(
			'1 Änderung konnte nicht übernommen werden: Eintrag wurde gelöscht.'
		);
		expect(
			failureMessage([
				{ id: '1', status: 'gone' },
				{ id: '2', status: 'list_gone' },
				{ id: '3', status: 'gone' }
			])
		).toBe(
			'3 Änderungen konnten nicht übernommen werden: Eintrag wurde gelöscht, Liste wurde gelöscht.'
		);
	});

	it('meldet einen Einkauf, der schon anderswo abgeschlossen war', () => {
		expect(failureMessage([{ id: '1', status: 'empty' }])).toBe(
			'1 Änderung konnte nicht übernommen werden: Einkauf war schon abgeschlossen.'
		);
	});
});
