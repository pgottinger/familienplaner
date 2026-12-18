import { describe, expect, it } from 'vitest';
import { ROLE_LABELS, isRole, roleSummary, toRole } from './roles.ts';

describe('Rollen', () => {
	it('kennt nur Eltern und Kind', () => {
		expect(isRole('parent')).toBe(true);
		expect(isRole('child')).toBe(true);
		expect(isRole('admin')).toBe(false);
		expect(isRole(undefined)).toBe(false);
		expect(ROLE_LABELS).toEqual({ parent: 'Eltern', child: 'Kind' });
	});

	it('behandelt Unbekanntes als Kind (kleineres Recht)', () => {
		expect(toRole('parent')).toBe('parent');
		expect(toRole('Eltern')).toBe('child');
		expect(toRole(null)).toBe('child');
	});

	it('beschreibt Rolle und Admin-Recht für Personenlisten', () => {
		expect(roleSummary({ role: 'parent', isAdmin: true })).toBe('Eltern · Admin');
		expect(roleSummary({ role: 'parent', isAdmin: false })).toBe('Eltern');
		expect(roleSummary({ role: 'child', isAdmin: false })).toBe('Kind');
	});
});
