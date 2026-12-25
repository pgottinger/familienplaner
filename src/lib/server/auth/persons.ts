import { and, asc, count, eq, ne, sql } from 'drizzle-orm';
import { person } from '../db/schema.ts';
import type { Db } from './db-type.ts';
import { hashPin, isValidPin } from './pin.ts';
import { checkPersonPin } from './login.ts';
import { invalidatePersonSessions } from './session.ts';
import { isRole, toRole, type Role } from '../../roles.ts';
import type { Theme } from '../../theme.ts';
import { auditPersonDeleted, auditRights } from '../finance/audit.ts';
import { publish } from '../events.ts';
import { removePersonFromChores } from '../chores/remove-person.ts';
import { todayInBerlin } from '../../dates.ts';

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

export type PersonFields = {
	name: string;
	kuerzel: string;
	farbe: string;
	/**
	 * Google-Adresse für die Kalender-Zuordnung (getrimmt, klein; null = keine).
	 * Nur vorhanden, wenn das Formular ein Feld `googleEmail` enthält – Formulare
	 * ohne dieses Feld lassen den gespeicherten Wert so unangetastet.
	 */
	googleEmail?: string | null;
};
export type FieldErrors = Partial<
	Record<'name' | 'kuerzel' | 'farbe' | 'googleEmail' | 'pin' | 'pinRepeat' | 'adminPin', string>
>;

const HEX = /^#[0-9a-f]{6}$/;
// Bewusst einfach: etwas@etwas.tld ohne Leerzeichen.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Normalisiert eine E-Mail-Adresse (getrimmt, klein); leer → null. */
export function normalizeEmail(value: string): string | null {
	const v = value.trim().toLowerCase();
	return v || null;
}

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
	const values: PersonFields = {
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

	if (form.has('googleEmail')) {
		const email = normalizeEmail(formString(form, 'googleEmail'));
		values.googleEmail = email;
		if (email !== null) {
			if (email.length > 254 || !EMAIL.test(email))
				errors.googleEmail = 'Bitte eine gültige E-Mail-Adresse eingeben.';
			else if (isGoogleEmailTaken(db, email, excludeId))
				errors.googleEmail = 'Diese E-Mail-Adresse gehört schon zu einer anderen Person.';
		}
	}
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

export function isGoogleEmailTaken(db: Db, email: string, excludeId?: string): boolean {
	const cond = eq(person.googleEmail, email);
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

export function countParents(db: Db): number {
	return db.select({ n: count() }).from(person).where(eq(person.role, 'parent')).get()?.n ?? 0;
}

/** Rolle und Admin-Recht einer Person (Issue #114, E-1). */
export type PersonRights = { role: Role; isAdmin: boolean };

/**
 * Liest Rolle und Admin-Recht aus dem Formular (Felder `role`, `isAdmin`). Nur wenn das
 * Formular die Felder wirklich anbietet (Markierung `rights`, fehlt z. B. bei den eigenen,
 * gesperrten Rechten), sonst bleibt `current`. Eine unbekannte Rolle bleibt ebenfalls.
 */
export function parsePersonRights(form: FormData, current: PersonRights): PersonRights {
	if (!form.has('rights')) return current;
	const role = form.get('role');
	return { role: isRole(role) ? role : current.role, isAdmin: form.get('isAdmin') === 'on' };
}

/**
 * Prüft eine Änderung von Rolle und Admin-Recht (`current` = null bei neuer Person):
 * Admin setzt Eltern voraus, mindestens ein Admin und mindestens eine Person mit Rolle
 * Eltern bleiben. Gibt die Fehlermeldung zurück oder null.
 */
export function personRightsError(
	db: Db,
	current: PersonRights | null,
	next: PersonRights
): string | null {
	if (next.isAdmin && next.role !== 'parent') return 'Admin geht nur mit der Rolle Eltern.';
	if (current?.isAdmin && !next.isAdmin && countAdmins(db) <= 1)
		return 'Es muss mindestens ein Admin bleiben.';
	if (current?.role === 'parent' && next.role !== 'parent' && countParents(db) <= 1)
		return 'Es muss mindestens eine Person mit der Rolle Eltern bleiben.';
	return null;
}

/** Wer handelt (für das Protokoll). */
export type Actor = { id: string; name: string };

export const OWN_RIGHTS_MESSAGE =
	'Die eigene Rolle und das eigene Admin-Recht kann nur ein anderer Admin ändern.';

/**
 * Speichert Daten, Rolle und Admin-Recht einer Person (Einstellungen → Personen) in einer
 * Transaktion und protokolliert jeden Wechsel von Rolle und Admin-Recht (`fin_audit`).
 * Die eigenen Rechte kann niemand selbst ändern (wie: sich selbst löschen). Gibt die
 * Fehlermeldung zurück oder null.
 */
export function updatePerson(
	db: Db,
	actor: Actor,
	targetId: string,
	values: PersonFields,
	rights: PersonRights,
	now = new Date()
): string | null {
	const result = db.transaction((tx) => {
		const row = tx
			.select({ role: person.role, isAdmin: person.isAdmin })
			.from(person)
			.where(eq(person.id, targetId))
			.get();
		if (!row) return 'Person nicht gefunden.';
		const current = { role: toRole(row.role), isAdmin: row.isAdmin };
		const changed = current.role !== rights.role || current.isAdmin !== rights.isAdmin;
		if (changed && targetId === actor.id) return OWN_RIGHTS_MESSAGE;
		const error = personRightsError(tx, current, rights);
		if (error) return error;
		tx.update(person)
			.set({ ...values, ...rights })
			.where(eq(person.id, targetId))
			.run();
		auditRights(tx, actor, { id: targetId, name: values.name }, current, rights, now);
		return null;
	});
	if (result === null) publishPersonsChanged(actor.id);
	return result;
}

/**
 * Ändert nur Rolle und Admin-Recht (eigenes Formular mit PIN-Bestätigung, TM-03); Name,
 * Kürzel und Farbe bleiben. Regeln und Protokoll wie `updatePerson`.
 */
export function updatePersonRights(
	db: Db,
	actor: Actor,
	targetId: string,
	rights: PersonRights,
	now = new Date()
): string | null {
	const row = db
		.select({ name: person.name, kuerzel: person.kuerzel, farbe: person.farbe })
		.from(person)
		.where(eq(person.id, targetId))
		.get();
	if (!row) return 'Person nicht gefunden.';
	return updatePerson(db, actor, targetId, row, rights, now);
}

/** Legt eine Person an und protokolliert Rolle und Admin-Recht; gibt die ID zurück. */
export function createPerson(
	db: Db,
	actor: Actor,
	values: PersonFields,
	rights: PersonRights,
	pinHash: string,
	now = new Date()
): string {
	const id = db.transaction((tx) => {
		const { id } = tx
			.insert(person)
			.values({ ...values, ...rights, pinHash })
			.returning({ id: person.id })
			.get();
		auditRights(tx, actor, { id, name: values.name }, null, rights, now);
		return id;
	});
	publishPersonsChanged(actor.id);
	return id;
}

/**
 * Legt bei der Einrichtung die erste Person an (Admin, Rolle Eltern). Prüft in derselben
 * Transaktion, dass es noch keine Person gibt (gegen doppeltes Absenden); gibt sonst null
 * zurück.
 */
export function createFirstPerson(db: Db, values: PersonFields, pinHash: string): string | null {
	return db.transaction((tx) => {
		if (countPersons(tx) > 0) return null;
		return tx
			.insert(person)
			.values({ ...values, pinHash, isAdmin: true, role: 'parent' })
			.returning({ id: person.id })
			.get().id;
	});
}

/**
 * Löscht eine Person (nicht sich selbst, nicht den letzten Admin, nicht die letzte Person
 * mit Rolle Eltern); das Löschen eines Elternteils kommt ins Protokoll. Die Wochenaufgaben
 * behalten ihre Einteilung (`removePersonFromChores`), alles in einer Transaktion. Gibt die
 * Fehlermeldung zurück oder null.
 */
export function deletePerson(
	db: Db,
	actor: Actor,
	targetId: string,
	now = new Date()
): string | null {
	if (targetId === actor.id) return 'Du kannst dich nicht selbst löschen.';
	const result = db.transaction((tx) => {
		const row = tx
			.select({ name: person.name, role: person.role, isAdmin: person.isAdmin })
			.from(person)
			.where(eq(person.id, targetId))
			.get();
		if (!row) return 'Person nicht gefunden.';
		const target = { id: targetId, name: row.name, role: toRole(row.role), isAdmin: row.isAdmin };
		const error = deletePersonError(tx, target);
		if (error) return error;
		// Einteilung der Wochenaufgaben beibehalten (#107), dann löschen.
		removePersonFromChores(tx, targetId, todayInBerlin(now));
		tx.delete(person).where(eq(person.id, targetId)).run();
		auditPersonDeleted(tx, actor, target, now);
		return null;
	});
	if (result === null) publishPersonsChanged(actor.id);
	return result;
}

/**
 * Meldet eine Personenänderung live (Topic `persons`). Namen, Kürzel und Farben stehen auf
 * fast jeder Seite; `live()` lädt deshalb bei diesem Topic alle Daten der Seite neu.
 */
export function publishPersonsChanged(actorId?: string): void {
	publish({ topic: 'persons', personId: actorId });
}

/**
 * Setzt die PIN einer anderen Person neu (Admin, Einstellungen → Personen): hebt eine
 * Sperre auf und beendet die Sitzungen der Person (außer `exceptSessionId`, der eigenen
 * aktuellen Sitzung). Gibt false zurück, wenn es die Person nicht gibt.
 */
export async function resetPin(
	db: Db,
	targetId: string,
	newPin: string,
	exceptSessionId?: string
): Promise<boolean> {
	const pinHash = await hashPin(newPin);
	const changed = db
		.update(person)
		.set({ pinHash, failedAttempts: 0, lockedUntil: null })
		.where(eq(person.id, targetId))
		.run().changes;
	if (changed === 0) return false;
	invalidatePersonSessions(db, targetId, exceptSessionId);
	return true;
}

export type ChangePinResult = { ok: true } | { ok: false; status: 400 | 429; message: string };

/**
 * Ändert die eigene PIN: Die alte PIN wird wie bei der Anmeldung geprüft (Fehlversuche
 * zählen zur Sperre). Danach werden die anderen Sitzungen der Person beendet, die
 * aktuelle (`exceptSessionId`) bleibt.
 */
export async function changePin(
	db: Db,
	personId: string,
	oldPin: string,
	newPin: string,
	exceptSessionId?: string,
	now = new Date()
): Promise<ChangePinResult> {
	const check = await checkPersonPin(db, personId, oldPin, now);
	if (!check.ok) {
		return {
			ok: false,
			status: check.reason === 'locked' ? 429 : 400,
			message: check.message.replace('Falsche PIN', 'Aktuelle PIN falsch')
		};
	}
	const pinHash = await hashPin(newPin);
	db.update(person).set({ pinHash }).where(eq(person.id, personId)).run();
	invalidatePersonSessions(db, personId, exceptSessionId);
	return { ok: true };
}

/** Formularfeld für die eigene PIN bei kritischen Admin-Aktionen (TM-03, #95). */
export const ADMIN_PIN_FIELD = 'adminPin';

export const OWN_PIN_RESET_MESSAGE =
	'Deine eigene PIN änderst du unter „Mein Konto“ – dort mit der bisherigen PIN.';

export type ConfirmPinResult = { ok: true } | { ok: false; status: 400 | 429; message: string };

/**
 * Bestätigung einer kritischen Admin-Aktion (Person anlegen, Rolle oder Admin-Recht ändern,
 * PIN zurücksetzen, Person löschen, Familiengerät einrichten, alle abmelden) mit der PIN
 * der handelnden Person (TM-03, #95). Prüft wie die Anmeldung über `checkPersonPin`:
 * Fehlversuche zählen zur Sperre, eine gesperrte Person kann nichts bestätigen.
 * Ein leeres Feld zählt nicht als Versuch.
 */
export async function confirmAdminPin(
	db: Db,
	actorId: string,
	pin: string,
	now = new Date()
): Promise<ConfirmPinResult> {
	if (!pin) return { ok: false, status: 400, message: 'Bitte deine PIN zur Bestätigung eingeben.' };
	const check = await checkPersonPin(db, actorId, pin, now);
	if (check.ok) return { ok: true };
	return { ok: false, status: check.reason === 'locked' ? 429 : 400, message: check.message };
}

/** Speichert die Darstellung (System/Hell/Dunkel) einer Person. */
export function setPersonTheme(db: Db, personId: string, theme: Theme): void {
	db.update(person).set({ theme }).where(eq(person.id, personId)).run();
}

/** Eine Person für die Personenverwaltung (ohne PIN-Hash) oder null. */
export function findPerson(db: Db, id: string, now = new Date()) {
	const p = db.select().from(person).where(eq(person.id, id)).get();
	if (!p) return null;
	return {
		id: p.id,
		name: p.name,
		kuerzel: p.kuerzel,
		farbe: p.farbe,
		googleEmail: p.googleEmail,
		isAdmin: p.isAdmin,
		role: toRole(p.role),
		locked: !!p.lockedUntil && p.lockedUntil.getTime() > now.getTime()
	};
}

/** Darf diese Person gelöscht werden? Gibt die Fehlermeldung zurück oder null. */
export function deletePersonError(db: Db, target: PersonRights): string | null {
	if (target.isAdmin && countAdmins(db) <= 1) return 'Der letzte Admin kann nicht gelöscht werden.';
	if (target.role === 'parent' && countParents(db) <= 1)
		return 'Die letzte Person mit der Rolle Eltern kann nicht gelöscht werden.';
	return null;
}

/** Person zur Anzeige und Auswahl (Avatar, Name), ohne PIN- und Rechtedaten. */
export interface PersonRef {
	id: string;
	name: string;
	kuerzel: string;
	farbe: string;
}

/** Alle Personen als `PersonRef`, Reihenfolge wie in den Einstellungen. */
export function listPersonRefs(db: Db): PersonRef[] {
	return db
		.select({ id: person.id, name: person.name, kuerzel: person.kuerzel, farbe: person.farbe })
		.from(person)
		.orderBy(asc(person.createdAt), asc(person.name))
		.all();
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
			role: person.role,
			googleEmail: person.googleEmail,
			lockedUntil: person.lockedUntil
		})
		.from(person)
		.orderBy(asc(person.createdAt), asc(person.name))
		.all()
		.map(({ lockedUntil, role, ...p }) => ({
			...p,
			role: toRole(role),
			locked: !!lockedUntil && lockedUntil.getTime() > now.getTime()
		}));
}
