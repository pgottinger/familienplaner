import { describe, expect, it } from 'vitest';
import { isHttpError } from '@sveltejs/kit';
import { PARENT_ONLY_MESSAGE, isFinanceRoute, parentAccess, requireParent } from './roles.ts';

const person = (role: 'parent' | 'child', isAdmin = false): CurrentPerson => ({
	id: 'p1',
	name: 'Anna',
	kuerzel: 'A',
	farbe: '#2563eb',
	isAdmin,
	role,
	theme: 'system'
});
const device = { id: 'd1', name: 'Küche', theme: 'system' as const };

function locals(partial: Partial<App.Locals>): App.Locals {
	return {
		person: null,
		sessionId: null,
		device: null,
		actor: false,
		deviceSessionEndsAt: null,
		...partial
	};
}

/** Status des Fehlers, den `fn` wirft (oder null). */
function statusOf(fn: () => unknown): { status: number; message: string } | null {
	try {
		fn();
		return null;
	} catch (e) {
		if (isHttpError(e)) return { status: e.status, message: e.body.message };
		throw e;
	}
}

describe('Zugriff nur für Eltern (#114, US-2)', () => {
	it('lässt angemeldete Eltern durch, auch ohne Admin-Recht', () => {
		const l = locals({ person: person('parent') });
		expect(parentAccess(l)).toBe('ok');
		expect(requireParent(l).id).toBe('p1');
		expect(requireParent(locals({ person: person('parent', true) })).isAdmin).toBe(true);
	});

	it('weist Kinder mit 403 „Nur für Eltern“ ab', () => {
		const l = locals({ person: person('child') });
		expect(parentAccess(l)).toBe('forbidden');
		expect(statusOf(() => requireParent(l))).toEqual({
			status: 403,
			message: PARENT_ONLY_MESSAGE
		});
	});

	it('sperrt das Familiengerät ohne Auswahl', () => {
		const l = locals({ device, person: { ...person('child'), id: 'd1' } });
		expect(parentAccess(l)).toBe('forbidden');
		expect(statusOf(() => requireParent(l))?.status).toBe(403);
	});

	it('sperrt das Familiengerät auch, wenn bei „Wer bist du?“ ein Elternteil gewählt ist', () => {
		// Selbst wenn die Auswahl die Rolle Eltern trüge: Gerät bleibt gesperrt.
		const l = locals({ device, actor: true, person: person('parent', true) });
		expect(parentAccess(l)).toBe('forbidden');
		expect(statusOf(() => requireParent(l))?.status).toBe(403);
		expect(parentAccess(locals({ actor: true, person: person('parent') }))).toBe('forbidden');
	});

	it('sperrt auch einen Elternteil, der sich am Familiengerät persönlich angemeldet hat (#94)', () => {
		const l = locals({
			person: person('parent', true),
			sessionId: 's1',
			deviceSessionEndsAt: new Date('2026-12-18T21:00:00Z')
		});
		expect(parentAccess(l)).toBe('forbidden');
		expect(statusOf(() => requireParent(l))).toEqual({ status: 403, message: PARENT_ONLY_MESSAGE });
	});

	it('ohne Anmeldung: 401', () => {
		const l = locals({});
		expect(parentAccess(l)).toBe('unauthenticated');
		expect(statusOf(() => requireParent(l))?.status).toBe(401);
	});

	it('erkennt Finanz-Routen an der Route-ID', () => {
		expect(isFinanceRoute('/(app)/finanzen')).toBe(true);
		expect(isFinanceRoute('/(app)/finanzen/plan')).toBe(true);
		expect(isFinanceRoute('/api/finanzen')).toBe(true);
		expect(isFinanceRoute('/api/finanzen/export')).toBe(true);
		expect(isFinanceRoute('/(app)/finanzenplan')).toBe(false);
		expect(isFinanceRoute('/api/finanzenexport')).toBe(false);
		expect(isFinanceRoute('/(app)/statistik')).toBe(false);
		expect(isFinanceRoute('')).toBe(false);
		expect(isFinanceRoute(null)).toBe(false);
	});
});
