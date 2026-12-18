/**
 * Rollen in der Familie (Issue #114, US-1): Jede Person ist **Eltern** oder **Kind**.
 * „Admin“ ist ein eigenes Recht daneben (darf die App verwalten) und setzt die Rolle
 * Eltern voraus (E-1). Nur Eltern sehen die Finanzen. Gemeinsam für Server und Browser.
 */
export const ROLES = ['parent', 'child'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
	parent: 'Eltern',
	child: 'Kind'
};

/** Text der Fehlerseite (403), wenn Kinder oder das Familiengerät die Finanzen öffnen. */
export const PARENT_ONLY_MESSAGE = 'Nur für Eltern';

export function isRole(value: unknown): value is Role {
	return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

/** Rolle aus Datenbank oder Formular; Unbekanntes gilt als Kind (das Recht ist dann kleiner). */
export function toRole(value: unknown): Role {
	return isRole(value) ? value : 'child';
}

/** Unterzeile in Personenlisten, z. B. „Eltern · Admin“ oder „Kind“. */
export function roleSummary(p: { role: Role; isAdmin: boolean }): string {
	return p.isAdmin ? `${ROLE_LABELS[p.role]} · Admin` : ROLE_LABELS[p.role];
}
