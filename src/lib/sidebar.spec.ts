import { describe, expect, it } from 'vitest';
import {
	SIDEBAR_COOKIE,
	isSidebarCollapsed,
	sidebarCollapsedFrom,
	sidebarCookie
} from './sidebar.ts';

describe('Eingeklappte Seitenleiste (#132)', () => {
	it('ist ohne Cookie und bei unbekanntem Wert ausgeklappt', () => {
		expect(isSidebarCollapsed(undefined)).toBe(false);
		expect(isSidebarCollapsed('')).toBe(false);
		expect(isSidebarCollapsed('breit')).toBe(false);
		expect(sidebarCollapsedFrom('')).toBe(false);
		expect(sidebarCollapsedFrom(`x${SIDEBAR_COOKIE}=schmal`)).toBe(false);
	});

	it('liest im Browser und auf dem Server, was beim Einklappen gespeichert wurde', () => {
		const pair = sidebarCookie(true, true).split('; ')[0];
		expect(sidebarCollapsedFrom(`a=1; ${pair}; b=2`)).toBe(true);
		expect(isSidebarCollapsed(pair.split('=')[1])).toBe(true);
	});

	it('merkt sich das Einklappen ein Jahr und löscht das Cookie beim Ausklappen', () => {
		expect(sidebarCookie(true, true)).toBe(
			`${SIDEBAR_COOKIE}=schmal; path=/; max-age=31536000; samesite=lax; secure`
		);
		expect(sidebarCookie(false, false)).toBe(`${SIDEBAR_COOKIE}=; path=/; max-age=0; samesite=lax`);
	});
});
