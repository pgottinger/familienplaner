/**
 * Familiengerät abmelden nur mit der PIN einer Admin-Person (TM-11, #103). Vorher reichte
 * ein `confirm()` im Gerätemenü – jedes Kind konnte das Küchentablet entfernen.
 *
 * Die PIN prüft `checkPersonPin` mit derselben Sperre und demselben globalen Limit wie die
 * Anmeldung (TM-01): Fehlversuche zählen zur Sperre der gewählten Person. Personen ohne
 * Admin-Recht werden abgewiesen, **bevor** eine PIN geprüft wird – so lässt sich hier
 * weder die PIN eines Kindes ausprobieren noch zählt ein solcher Versuch.
 */
import { and, asc, eq } from 'drizzle-orm';
import { person } from '../db/schema.ts';
import type { Db } from './db-type.ts';
import { deleteDevice } from './devices.ts';
import { checkPersonPin } from './login.ts';
import type { PersonRef } from './persons.ts';

export type DeviceLogoutResult =
	| { ok: true }
	| { ok: false; reason: 'missing' | 'not-admin' | 'wrong' | 'locked'; message: string };

export const NOT_ADMIN_MESSAGE = 'Bitte eine Person mit Admin-Recht auswählen.';

/** Personen, deren PIN das Gerät abmelden darf (Admins, immer Eltern); ohne PIN-Daten. */
export function listDeviceAdmins(db: Db): PersonRef[] {
	return db
		.select({ id: person.id, name: person.name, kuerzel: person.kuerzel, farbe: person.farbe })
		.from(person)
		.where(eq(person.isAdmin, true))
		.orderBy(asc(person.createdAt), asc(person.name))
		.all();
}

/**
 * Prüft die PIN der gewählten Admin-Person und entfernt bei Erfolg das Gerät. Das Gerät
 * ist danach sofort abgemeldet (Geräte-Token ungültig); die Cookies löscht die Route.
 */
export async function logoutDeviceWithAdminPin(
	db: Db,
	deviceId: string,
	personId: string,
	pin: string,
	now = new Date()
): Promise<DeviceLogoutResult> {
	if (!pin) return { ok: false, reason: 'missing', message: 'Bitte die PIN eingeben.' };
	const admin = personId
		? db
				.select({ id: person.id })
				.from(person)
				.where(and(eq(person.id, personId), eq(person.isAdmin, true)))
				.get()
		: undefined;
	if (!admin) return { ok: false, reason: 'not-admin', message: NOT_ADMIN_MESSAGE };

	const result = await checkPersonPin(db, admin.id, pin, now);
	if (!result.ok) {
		// 'unknown' kann nur auftreten, wenn die Person gerade gelöscht wurde.
		return result.reason === 'unknown'
			? { ok: false, reason: 'not-admin', message: NOT_ADMIN_MESSAGE }
			: { ok: false, reason: result.reason, message: result.message };
	}
	deleteDevice(db, deviceId);
	return { ok: true };
}
