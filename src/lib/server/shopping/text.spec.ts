import { describe, expect, it } from 'vitest';
import { daysSince } from './dates.ts';
import { nameKey, splitQuantity } from './text.ts';
import {
	parseArticleFields,
	parseIntervalDays,
	parseItemFields,
	parseListName
} from './validate.ts';

function fd(values: Record<string, string>) {
	const form = new FormData();
	for (const [k, v] of Object.entries(values)) form.set(k, v);
	return form;
}

describe('nameKey', () => {
	it('ignoriert Groß-/Kleinschreibung und überzählige Leerzeichen', () => {
		expect(nameKey('  Frische   MILCH ')).toBe('frische milch');
		expect(nameKey('Äpfel')).toBe(nameKey('äPFEL'));
	});
});

describe('splitQuantity', () => {
	it('trennt führende Menge mit Einheit ab', () => {
		expect(splitQuantity('2 l Milch')).toEqual({ name: 'Milch', quantity: '2 l' });
		expect(splitQuantity('500g Hackfleisch')).toEqual({ name: 'Hackfleisch', quantity: '500 g' });
		expect(splitQuantity('1,5 kg Kartoffeln')).toEqual({ name: 'Kartoffeln', quantity: '1,5 kg' });
		expect(splitQuantity('2 Liter Apfelsaft')).toEqual({ name: 'Apfelsaft', quantity: '2 Liter' });
		expect(splitQuantity('3x Joghurt')).toEqual({ name: 'Joghurt', quantity: '3 x' });
		expect(splitQuantity('2 Pck. Butter')).toEqual({ name: 'Butter', quantity: '2 Pck.' });
	});

	it('trennt eine reine Stückzahl ab', () => {
		expect(splitQuantity('6 Eier')).toEqual({ name: 'Eier', quantity: '6' });
	});

	it('lässt Text ohne führende Menge unverändert', () => {
		expect(splitQuantity('Milch')).toEqual({ name: 'Milch', quantity: null });
		expect(splitQuantity('Milch 2 l')).toEqual({ name: 'Milch 2 l', quantity: null });
		expect(splitQuantity('7up')).toEqual({ name: '7up', quantity: null });
		expect(splitQuantity('2 l')).toEqual({ name: '2 l', quantity: null });
		expect(splitQuantity('Glasreiniger')).toEqual({ name: 'Glasreiniger', quantity: null });
	});

	it('verwechselt Wortanfänge nicht mit Einheiten', () => {
		expect(splitQuantity('2 Gläser Gurken')).toEqual({ name: 'Gurken', quantity: '2 Gläser' });
		expect(splitQuantity('4 Laugenbrezeln')).toEqual({ name: 'Laugenbrezeln', quantity: '4' });
	});
});

describe('Validierung', () => {
	it('Eintrag: Name 1–100 Zeichen, Menge höchstens 30', () => {
		expect(parseItemFields(fd({ name: '  ' })).errors.name).toBeDefined();
		expect(parseItemFields(fd({ name: 'x'.repeat(101) })).errors.name).toBeDefined();
		expect(parseItemFields(fd({ name: 'x'.repeat(100) })).errors).toEqual({});
		expect(parseItemFields(fd({ name: 'Mehl', quantity: 'y'.repeat(31) })).errors.quantity).toBe(
			'Die Menge darf höchstens 30 Zeichen haben.'
		);
		expect(parseItemFields(fd({ name: ' Mehl ', quantity: ' ' })).values).toEqual({
			name: 'Mehl',
			quantity: null
		});
	});

	it('Listenname höchstens 50 Zeichen', () => {
		expect(parseListName(fd({ name: '' })).errors.name).toBeDefined();
		expect(parseListName(fd({ name: 'x'.repeat(51) })).errors.name).toBeDefined();
		expect(parseListName(fd({ name: 'Drogerie' })).errors).toEqual({});
	});

	it('Intervall 1–365 ganze Tage', () => {
		expect(parseIntervalDays('0')).toBeNull();
		expect(parseIntervalDays('1')).toBe(1);
		expect(parseIntervalDays('365')).toBe(365);
		expect(parseIntervalDays('366')).toBeNull();
		expect(parseIntervalDays('7.5')).toBeNull();
		expect(parseIntervalDays('')).toBeNull();
	});

	it('Stammartikel anlegen verlangt ein Intervall, normaler Artikel nicht', () => {
		expect(parseArticleFields(fd({ name: 'Milch' }), 'create').errors.intervalDays).toBeDefined();
		const created = parseArticleFields(fd({ name: 'Milch', intervalDays: '7' }), 'create');
		expect(created.errors).toEqual({});
		expect(created.values).toMatchObject({ recurring: true, intervalDays: 7 });

		const plain = parseArticleFields(fd({ name: 'Milch', intervalDays: '' }), 'edit');
		expect(plain.errors).toEqual({});
		expect(plain.values).toMatchObject({ recurring: false, intervalDays: null });
		const bad = parseArticleFields(
			fd({ name: 'Milch', recurring: 'on', intervalDays: '0' }),
			'edit'
		);
		expect(bad.errors.intervalDays).toBeDefined();
	});
});

describe('daysSince', () => {
	it('zählt Kalendertage in deutscher Zeit, nicht 24-h-Blöcke', () => {
		// 23:30 MEZ am 9.12. und 00:30 MEZ am 10.12. liegen nur 1 h auseinander.
		expect(daysSince(new Date('2026-12-09T22:30:00Z'), new Date('2026-12-09T23:30:00Z'))).toBe(1);
		expect(daysSince(new Date('2026-12-10T06:00:00Z'), new Date('2026-12-10T20:00:00Z'))).toBe(0);
		// Über die Zeitumstellung hinweg (29.3.2026).
		expect(daysSince(new Date('2026-03-28T12:00:00Z'), new Date('2026-03-30T12:00:00Z'))).toBe(2);
	});
});
