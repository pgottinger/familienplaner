import { and, asc, count, eq, ne, sql } from 'drizzle-orm';
import { person } from '../db/schema';
import type { Db } from './db-type';
import { isValidPin } from './pin';

/** Feste Palette gut unterscheidbarer Farben (weiße Schrift gut lesbar). */
export const FARBEN = [
	{ name: 'Blau', hex: '#2563eb' },
	{ name: 'Rot', hex: '#dc2626' },
	{ name: 'Grün', hex: '#16a34a' },
	{ name: 'Orange', hex: '#ea580c' },
	{ name: 'Lila', hex: '#9333ea' },
	{ name: 'Pink', hex: '#db2777' },
	{ name: 'Türkis', hex: '#0891b2' },
	{ name: 'Braun', hex: '#92400e' }
] as const;

export type PersonFields = { name: string; kuerzel: string; farbe: string };
export type FieldErrors = Partial<
	Record<'name' | 'kuerzel' | 'farbe' | 'pin' | 'pinRepeat', string>
>;

const HEX = /^#[0-9a-f]{6}$/;

/** Getrimmter Text-Wert eines Formularfelds ('' wenn fehlt). */
export function formString(form: FormData, key: string): string {
	const v = form.get(key);
	return typeof v === 'string' ? v.trim() : '';
}

/** Liest und prüft Name, Kürzel, Farbe (Kürzel-Eindeutigkeit optional gegen die DB). */
export function parsePersonFields(
	db: Db,
	form: FormData,
	excludeId?: string
): { values: PersonFields; errors: FieldErrors } {
	const values = {
		name: formString(form, 'name'),
		kuerzel: formString(form, 'kuerzel'),
		farbe: formString(form, 'farbe').toLowerCase()
	};
	const errors: FieldErrors = {};
	if (!values.name) errors.name = 'Bitte einen Namen eingeben.';
	else if (values.name.length > 40) errors.name = 'Der Name darf höchstens 40 Zeichen haben.';

	const kuerzelLength = [...values.kuerzel].length;
	if (kuerzelLength < 1 || kuerzelLength > 3) errors.kuerzel = 'Das Kürzel muss 1–3 Zeichen haben.';
	else if (/[\s+,[\]:]/.test(values.kuerzel))
		errors.kuerzel = 'Das Kürzel darf keine Leerzeichen oder + , : [ ] enthalten.';
	else if (isKuerzelTaken(db, values.kuerzel, excludeId))
		errors.kuerzel = 'Dieses Kürzel ist schon vergeben.';

	if (!HEX.test(values.farbe)) errors.farbe = 'Bitte eine Farbe wählen.';
	return { values, errors };
}

/** Prüft PIN + Wiederholung aus dem Formular (Felder `pin`, `pinRepeat`). */
export function parseNewPin(form: FormData): { pin: string; errors: FieldErrors } {
	const pin = formString(form, 'pin');
	const repeat = formString(form, 'pinRepeat');
	const errors: FieldErrors = {};
	if (!isValidPin(pin)) errors.pin = 'Die PIN muss aus 4–8 Ziffern bestehen.';
	else if (pin !== repeat) errors.pinRepeat = 'Die PINs stimmen nicht überein.';
	return { pin, errors };
}

export function isKuerzelTaken(db: Db, kuerzel: string, excludeId?: string): boolean {
	const cond = sql`lower(${person.kuerzel}) = lower(${kuerzel})`;
	const row = db
		.select({ id: person.id })
		.from(person)
		.where(excludeId ? and(cond, ne(person.id, excludeId)) : cond)
		.get();
	return !!row;
}

export function countPersons(db: Db): number {
	return db.select({ n: count() }).from(person).get()?.n ?? 0;
}

export function countAdmins(db: Db): number {
	return db.select({ n: count() }).from(person).where(eq(person.isAdmin, true)).get()?.n ?? 0;
}

/** Öffentliche Personendaten (ohne PIN-Hash), sortiert nach Erstellung. */
export function listPersons(db: Db, now = new Date()) {
	return db
		.select({
			id: person.id,
			name: person.name,
			kuerzel: person.kuerzel,
			farbe: person.farbe,
			isAdmin: person.isAdmin,
			lockedUntil: person.lockedUntil
		})
		.from(person)
		.orderBy(asc(person.createdAt), asc(person.name))
		.all()
		.map(({ lockedUntil, ...p }) => ({
			...p,
			locked: !!lockedUntil && lockedUntil.getTime() > now.getTime()
		}));
}
