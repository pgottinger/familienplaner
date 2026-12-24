import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../auth/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import { calendarEvent } from '../db/schema.ts';
import { findCachedEventId } from './store.ts';

function insert(db: Db, id: string, startDate: string, startTime: string | null = null): void {
	db.insert(calendarEvent)
		.values({
			id,
			allDay: startTime === null,
			startRaw: startTime ? `${startDate}T${startTime}:00+01:00` : startDate,
			endRaw: startDate,
			startDate,
			endDate: startDate,
			startTime
		})
		.run();
}

describe('findCachedEventId (Fotos beim Anlegen eines Termins)', () => {
	let db: Db;
	beforeEach(() => {
		db = createTestDb();
	});

	it('findet einen einzelnen Termin unter seiner Google-ID', () => {
		insert(db, 'abc', '2026-12-24');
		expect(findCachedEventId(db, 'abc')).toBe('abc');
	});

	it('findet bei einer Serie die erste Instanz', () => {
		insert(db, 'serie_20261231', '2026-12-31');
		insert(db, 'serie_20261224', '2026-12-24');
		insert(db, 'serie_20270107', '2027-01-07');
		expect(findCachedEventId(db, 'serie')).toBe('serie_20261224');
	});

	it('nimmt bei Instanzen am selben Tag die frühere Uhrzeit', () => {
		insert(db, 'serie_20261224T150000Z', '2026-12-24', '16:00');
		insert(db, 'serie_20261224T080000Z', '2026-12-24', '09:00');
		expect(findCachedEventId(db, 'serie')).toBe('serie_20261224T080000Z');
	});

	it('verwechselt keine Termine, deren ID nur mit der gesuchten beginnt', () => {
		insert(db, 'serie2_20261224', '2026-12-24');
		insert(db, 'seriex', '2026-12-20');
		expect(findCachedEventId(db, 'serie')).toBeNull();
	});

	it('behandelt Platzhalter wie % und _ in der ID wörtlich', () => {
		insert(db, 'a_b_20261224', '2026-12-24');
		expect(findCachedEventId(db, 'a%')).toBeNull();
		expect(findCachedEventId(db, 'a_b')).toBe('a_b_20261224');
	});

	it('gibt null zurück, solange der Abgleich den Termin nicht geholt hat', () => {
		expect(findCachedEventId(db, 'neu')).toBeNull();
		expect(findCachedEventId(db, '')).toBeNull();
	});
});
