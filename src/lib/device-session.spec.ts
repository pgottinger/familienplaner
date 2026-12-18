import { describe, expect, it } from 'vitest';
import {
	DEVICE_SESSION_IDLE_MS,
	DEVICE_SESSION_MAX_MS,
	deviceSessionEnd
} from './device-session.ts';

describe('Ende der persönlichen Anmeldung am Familiengerät', () => {
	const start = Date.parse('2026-12-18T08:00:00Z');
	const maxEnd = start + DEVICE_SESSION_MAX_MS;

	it('liegt 15 Minuten nach der letzten Aktivität', () => {
		expect(deviceSessionEnd(start + 10 * 60_000, maxEnd)).toBe(start + 25 * 60_000);
	});

	it('liegt nie nach der Höchstdauer von 1 Stunde', () => {
		expect(deviceSessionEnd(start + 50 * 60_000, maxEnd)).toBe(maxEnd);
		expect(DEVICE_SESSION_IDLE_MS).toBeLessThan(DEVICE_SESSION_MAX_MS);
	});
});
