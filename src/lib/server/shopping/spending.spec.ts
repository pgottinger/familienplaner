import { describe, expect, it } from 'vitest';
import { person } from '../db/schema.ts';
import { createTestDb } from '../auth/test-db.ts';
import { addItem, createList, finishShopping, setChecked } from './index.ts';
import {
	amountInput,
	computeSpending,
	parseAmount,
	recentTrips,
	setTripAmount,
	spendingStats
} from './spending.ts';

const TODAY = '2026-12-13';
const at = (day: string) => new Date(`${day}T10:00:00Z`);

describe('Einkaufsbetrag', () => {
	it('liest deutsche und englische Schreibweisen', () => {
		expect(parseAmount('42,50')).toBe(4250);
		expect(parseAmount(' 42.5 € ')).toBe(4250);
		expect(parseAmount('1.234,56')).toBe(123456);
		expect(parseAmount('17')).toBe(1700);
		expect(parseAmount('')).toBeNull();
		expect(parseAmount(null)).toBeNull();
		expect(parseAmount('abc')).toBeUndefined();
		expect(parseAmount('0')).toBeUndefined();
		expect(parseAmount('12,345')).toBeUndefined();
		expect(amountInput(4250)).toBe('42,50');
		expect(amountInput(null)).toBe('');
	});

	it('speichert den Betrag beim Abschließen und lässt ihn ändern', () => {
		const db = createTestDb();
		const anna = db
			.insert(person)
			.values({ name: 'Anna', kuerzel: 'A', farbe: '#000000', pinHash: 'x' })
			.returning({ id: person.id })
			.get().id;
		const list = createList(db, 'Aldi').id;
		const { item } = addItem(db, { listId: list, name: 'Milch', quantity: null, personId: anna });
		setChecked(db, list, item.id, true, anna, at('2026-12-10'));
		finishShopping(db, list, anna, at('2026-12-10'), 4250);

		const [trip] = recentTrips(db);
		expect(trip).toMatchObject({ listName: 'Aldi', count: 1, amountCents: 4250 });
		expect(trip.person?.name).toBe('Anna');

		expect(setTripAmount(db, trip.id, 3999)).toBe(true);
		expect(setTripAmount(db, 'gibt-es-nicht', 1)).toBe(false);
		const s = spendingStats(db, '30', TODAY, at(TODAY));
		expect(s).toMatchObject({ totalCents: 3999, tripsWithAmount: 1, trips: 1 });
	});

	it('wertet Summe, Monat, Schnitt, Verlauf und Geschäfte aus', () => {
		const rows = [
			{ at: at('2026-12-01'), title: 'Aldi', amountCents: 5000 },
			{ at: at('2026-12-08'), title: 'Aldi', amountCents: 3000 },
			{ at: at('2026-12-09'), title: 'DM', amountCents: 1000 },
			{ at: at('2026-12-10'), title: 'DM', amountCents: null }
		];
		const s = computeSpending(rows, 30, TODAY, at('2026-11-14'));
		expect(s).toMatchObject({
			totalCents: 9000,
			perTripCents: 3000,
			tripsWithAmount: 3,
			trips: 4,
			perMonthCents: Math.round((9000 / 30) * 30.4)
		});
		// Weniger als 4 Wochen Daten: keine Hochrechnung
		expect(computeSpending(rows, 30, TODAY, at('2026-12-01')).perMonthCents).toBeNull();
		expect(s.buckets.slice(-2)).toEqual([
			{ start: '2026-11-30', cents: 5000 },
			{ start: '2026-12-07', cents: 4000 }
		]);
		expect(s.byList).toEqual([
			{ name: 'Aldi', cents: 8000, trips: 2 },
			{ name: 'DM', cents: 1000, trips: 1 }
		]);
	});
});
