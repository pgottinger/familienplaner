import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { addDays, mondayOf, weekdayMon } from '../../dates.ts';
import { addMonths } from '../../finance/months.ts';
import { listEvents } from '../calendar/index.ts';
import { listWeek } from '../chores/index.ts';
import { choreStats } from '../chores/stats.ts';
import * as schema from '../db/schema.ts';
import { createTestDb } from '../db/test-db.ts';
import { listBalances } from '../finance/balances.ts';
import { listItems as listPlanItems, listVersions } from '../finance/plans.ts';
import { listPlan, yesterdayToRate } from '../meals/plan.ts';
import { accountOf, listEntries, listRules } from '../savings/index.ts';
import { listGrades, overview } from '../school/index.ts';
import { listSuggestions } from '../shopping/articles.ts';
import { listItems } from '../shopping/items.ts';
import { recentTrips } from '../shopping/spending.ts';
import { allTodos, myTodos } from '../todos/items.ts';
import { createDemoCalendar } from './calendar.ts';
import { seedDemo } from './seed.ts';

/** Tage, an denen Beispieldaten leicht unpassend würden (Issue #222). */
const DAYS: [string, string][] = [
	['Weihnachtsferien vor dem Jahreswechsel', '2026-12-30T10:00:00Z'],
	['Neujahr kurz nach Mitternacht', '2026-12-31T23:20:00Z'],
	['gewöhnlicher Schultag', '2027-03-16T06:40:00Z'],
	['Sonntag der Zeitumstellung in den Osterferien', '2027-03-28T01:30:00Z'],
	['Sonntag in den Sommerferien', '2027-08-15T18:00:00Z'],
	['Ende der Sommerzeit', '2027-10-31T00:30:00Z'],
	['Schalttag', '2028-02-29T12:00:00Z'],
	['Monatsletzter', '2028-07-31T21:50:00Z'],
	['weit in der Zukunft', '2031-01-04T09:00:00Z']
];

// PIN-Hashes und Datenmenge dauern in der CI länger als die üblichen 5 s.
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
	vi.useRealTimers();
});

describe.each(DAYS)('Demo-Daten: %s', (_, iso) => {
	it('jeder Bereich hat etwas zu zeigen, nichts liegt in der Zukunft', async () => {
		vi.setSystemTime(iso);
		const now = new Date(iso);
		const db = createTestDb();
		const info = await seedDemo(db, now);
		const { today, persons } = info;
		const month = today.slice(0, 7);

		// Todos: heute fällig, überfällig und in den nächsten Tagen, für jede Person.
		const open = allTodos(db, today);
		expect(open.some((t) => t.dueDate === today)).toBe(true);
		expect(open.some((t) => t.dueDate !== null && t.dueDate < today)).toBe(true);
		for (const id of Object.values(persons))
			expect(myTodos(db, id, today).length).toBeGreaterThan(0);

		// Einkauf: offene Einträge, Vorschläge, Einkäufe der letzten Tage.
		expect(listItems(db, info.shoppingList).length).toBeGreaterThan(5);
		expect(listSuggestions(db, info.shoppingList, now).length).toBeGreaterThan(0);
		const trips = recentTrips(db);
		expect(trips.length).toBeGreaterThan(5);

		// Essensplan: heute und die nächsten Tage, gestern noch zu bewerten.
		const plan = listPlan(db, today, 7);
		expect(plan.filter((p) => p.title)).toHaveLength(7);
		expect(yesterdayToRate(db, today, persons.Anna)).not.toBeNull();

		// Wochenaufgaben: offene in dieser Woche, erledigte in der Statistik.
		const week = listWeek(db, mondayOf(today), persons.Anna).flatMap((c) => c.occurrences);
		expect(week.length).toBeGreaterThan(5);
		expect(choreStats(db, '90', today, now).done).toBeGreaterThan(20);

		// Schule: Stunden an den nächsten Schultagen, eine Änderung je Kind, Noten.
		const children = overview(db, today, 40);
		expect(children.map((c) => c.child.name)).toEqual(['Tom', 'Mia']);
		for (const child of children) {
			expect(child.days.some((d) => d.lessons.length > 0)).toBe(true);
			expect(child.days.some((d) => d.change)).toBe(true);
			const grades = listGrades(db, child.child.id);
			expect(grades.length).toBeGreaterThan(1);
			for (const g of grades) {
				expect(weekdayMon(g.date)).toBeLessThan(5);
				expect(g.date < today).toBe(true);
			}
		}

		// Kindersparplan: laufende Regel und Buchungen bis heute.
		for (const id of [persons.Tom, persons.Mia]) {
			const account = accountOf(db, id)!;
			expect(listRules(db, account.id).some((r) => r.fromMonth < month)).toBe(true);
			const entries = listEntries(db, account.id);
			expect(entries.length).toBeGreaterThan(2);
			for (const e of entries) expect(e.date <= today).toBe(true);
		}

		// Finanzen: Vorjahr, laufendes und nächstes Jahr; Stände bis zum Vormonat.
		const year = Number(today.slice(0, 4));
		expect(
			listVersions(db)
				.map((v) => v.validFrom)
				.sort()
		).toEqual([`${year - 1}-01`, `${year}-01`, `${year + 1}-01`]);
		const items = listPlanItems(db, info.currentPlan);
		expect(items.length).toBeGreaterThan(20);
		const balances = listBalances(db);
		expect(
			balances
				.map((b) => b.month)
				.sort()
				.at(-1)
		).toBe(addMonths(month, -1));
		const loan = db.select().from(schema.finLoan).where(eq(schema.finLoan.id, info.loan)).get()!;
		expect(loan.disbursedOn! < today).toBe(true);

		// Kalender: heute etwas, die kommenden Wochen gut gefüllt, ohne Netz und Fehler.
		const calendar = createDemoCalendar(db, () => now);
		await calendar.runSync();
		expect(calendar.getCalendarStatus(db)).toMatchObject({ configured: true, lastError: null });
		expect(listEvents(db, today, today).length).toBeGreaterThan(0);
		expect(listEvents(db, today, addDays(today, 27)).length).toBeGreaterThan(20);

		// Kein Zeitpunkt liegt nach „jetzt“.
		const times = db.select({ at: schema.activity.at }).from(schema.activity).all();
		expect(times.length).toBeGreaterThan(50);
		expect(times.filter((a) => a.at.getTime() > now.getTime())).toEqual([]);
	});
});

describe('Demo-Daten', () => {
	it('füllt nur eine leere Datenbank', async () => {
		vi.setSystemTime('2027-03-16T06:40:00Z');
		const db = createTestDb();
		await seedDemo(db);
		await expect(seedDemo(db)).rejects.toThrow('nur in eine leere Datenbank');
	});
});
