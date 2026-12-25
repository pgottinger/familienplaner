import { describe, expect, it } from 'vitest';
import { requirePerson } from './guards.ts';

const anna = { id: 'p1', name: 'Anna' } as CurrentPerson;

describe('requirePerson', () => {
	it('gibt die angemeldete Person zurück', () => {
		expect(requirePerson({ person: anna } as App.Locals)).toBe(anna);
	});

	it('bricht ohne Anmeldung mit 401 ab', () => {
		expect(() => requirePerson({ person: null } as App.Locals)).toThrow(
			expect.objectContaining({ status: 401 })
		);
	});
});
