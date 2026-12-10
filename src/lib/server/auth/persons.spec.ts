import { beforeEach, describe, expect, it } from 'vitest';
import { person } from '../db/schema';
import { parseNewPin, parsePersonFields } from './persons';
import { createTestDb } from './test-db';
import type { Db } from './db-type';

function fd(values: Record<string, string>) {
	const form = new FormData();
	for (const [k, v] of Object.entries(values)) form.set(k, v);
	return form;
}

describe('Personen-Validierung', () => {
	let db: Db;
	let annaId: string;

	beforeEach(() => {
		db = createTestDb();
		annaId = db
			.insert(person)
			.values({ name: 'Anna', kuerzel: 'A', farbe: '#2563eb', pinHash: 'x' })
			.returning({ id: person.id })
			.get().id;
	});

	it('prüft Name, Kürzel und Farbe', () => {
		const { errors } = parsePersonFields(db, fd({ name: ' ', kuerzel: 'ABCD', farbe: 'blau' }));
		expect(Object.keys(errors).sort()).toEqual(['farbe', 'kuerzel', 'name']);
		const ok = parsePersonFields(db, fd({ name: ' Ben ', kuerzel: 'B', farbe: '#DC2626' }));
		expect(ok.errors).toEqual({});
		expect(ok.values).toEqual({ name: 'Ben', kuerzel: 'B', farbe: '#dc2626' });
	});

	it('Kürzel ist eindeutig ohne Groß-/Kleinschreibung, außer für die Person selbst', () => {
		const form = fd({ name: 'Anton', kuerzel: 'a', farbe: '#2563eb' });
		expect(parsePersonFields(db, form).errors.kuerzel).toContain('vergeben');
		expect(parsePersonFields(db, form, annaId).errors).toEqual({});
	});

	it('prüft neue PIN und Wiederholung', () => {
		expect(parseNewPin(fd({ pin: '12', pinRepeat: '12' })).errors.pin).toBeDefined();
		expect(parseNewPin(fd({ pin: '1234', pinRepeat: '1235' })).errors.pinRepeat).toBeDefined();
		expect(parseNewPin(fd({ pin: '1234', pinRepeat: '1234' })).errors).toEqual({});
	});
});
