import { describe, expect, it } from 'vitest';
import {
	countPicked,
	groupNeeds,
	nextPicks,
	nextTargets,
	pickSummary,
	preselected,
	targetOf,
	type PickableNeed
} from './shopping-picks.ts';

const LISTS = [
	{ id: 'aldi', name: 'Aldi' },
	{ id: 'rewe', name: 'Rewe' }
];

function need(key: string, extra: Partial<PickableNeed> = {}): PickableNeed {
	return {
		key,
		onList: null,
		pantry: false,
		openItem: null,
		listId: 'aldi',
		known: true,
		...extra
	};
}

describe('preselected', () => {
	it('hakt an, was weder auf einer Liste steht noch im Vorrat ist', () => {
		expect(preselected(need('mehl'))).toBe(true);
		expect(preselected(need('salz', { pantry: true }))).toBe(false);
		expect(preselected(need('milch', { onList: 'Aldi' }))).toBe(false);
	});
});

describe('nextPicks', () => {
	it('setzt beim ersten Laden die Vorauswahl', () => {
		const { picked, seen } = nextPicks([need('mehl'), need('salz', { pantry: true })], {}, {});
		expect(picked).toEqual({ mehl: true, salz: false });
		expect(seen).toEqual({ mehl: null, salz: null });
	});

	it('behält eigene Haken bei einem Live-Update', () => {
		const needs = [need('mehl'), need('salz', { pantry: true })];
		const first = nextPicks(needs, {}, {});
		const own = { mehl: false, salz: true };
		expect(nextPicks(needs, own, first.seen).picked).toEqual(own);
	});

	it('setzt die Vorauswahl neu, wenn eine Zutat inzwischen auf einer Liste steht', () => {
		const first = nextPicks([need('mehl')], {}, {});
		const next = nextPicks([need('mehl', { onList: 'Rewe' })], { mehl: true }, first.seen);
		expect(next.picked).toEqual({ mehl: false });
		expect(next.seen).toEqual({ mehl: 'Rewe' });
	});

	it('gibt neuen Zutaten die Vorauswahl und vergisst entfallene', () => {
		const first = nextPicks([need('mehl')], {}, {});
		const next = nextPicks([need('eier')], { mehl: false }, first.seen);
		expect(next.picked).toEqual({ eier: true });
	});
});

describe('nextTargets und targetOf', () => {
	it('behält die eigene Wahl und nimmt sonst den Vorschlag', () => {
		const chosen = nextTargets([need('mehl'), need('eier', { listId: 'rewe' })], { mehl: 'rewe' });
		expect(chosen).toEqual({ mehl: 'rewe', eier: 'rewe' });
	});

	it('nimmt ohne Wahl die vorgeschlagene Liste', () => {
		expect(targetOf(need('mehl'), {})).toBe('aldi');
		expect(targetOf(need('mehl'), { mehl: 'rewe' })).toBe('rewe');
	});
});

describe('groupNeeds', () => {
	const needs = [
		need('mehl'),
		need('eier', { listId: 'rewe' }),
		need('tofu', { known: false }),
		need('milch', { openItem: { itemId: 'i1' } })
	];

	it('gruppiert nach Ziel-Liste, Unbekannte zuletzt, ohne Zutaten mit offenem Eintrag', () => {
		const groups = groupNeeds(needs, LISTS, {}, 'Aldi');
		expect(groups.map((g) => [g.key, g.needs.map((n) => n.key)])).toEqual([
			['aldi', ['mehl']],
			['rewe', ['eier']],
			['neu', ['tofu']]
		]);
		expect(groups[2].hint).toBe('Kommen auf „Aldi“, wenn du nichts anderes wählst.');
	});

	it('verschiebt eine unbekannte Zutat in die gewählte Liste', () => {
		const groups = groupNeeds(needs, LISTS, { tofu: 'rewe' }, 'Aldi');
		expect(groups.map((g) => [g.key, g.needs.map((n) => n.key)])).toEqual([
			['aldi', ['mehl']],
			['rewe', ['eier', 'tofu']]
		]);
	});

	it('lässt leere Gruppen weg', () => {
		expect(groupNeeds([], LISTS, {}, 'Aldi')).toEqual([]);
	});
});

describe('pickSummary und countPicked', () => {
	const needs = [
		need('mehl'),
		need('zucker'),
		need('eier', { listId: 'rewe' }),
		need('milch', { openItem: { itemId: 'i1' } })
	];
	const picked = { mehl: true, zucker: true, eier: false, milch: true };

	it('zählt angehakte Zutaten je Ziel-Liste', () => {
		expect(pickSummary(needs, LISTS, picked, {})).toBe('Aldi 2');
		expect(pickSummary(needs, LISTS, picked, { zucker: 'rewe' })).toBe('Aldi 1 · Rewe 1');
	});

	it('zählt Zutaten mit offenem Eintrag nicht mit', () => {
		expect(countPicked(needs, picked)).toBe(2);
	});

	it('ist ohne Haken leer', () => {
		expect(pickSummary(needs, LISTS, {}, {})).toBe('');
		expect(countPicked(needs, {})).toBe(0);
	});
});
