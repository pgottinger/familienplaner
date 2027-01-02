import { describe, expect, it } from 'vitest';
import { keyBytes, pushSupport, sameKey, type DeviceFacts } from './device.ts';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/148.0';

const facts = (values: Partial<DeviceFacts>): DeviceFacts => ({
	hasApi: false,
	permission: null,
	userAgent: ANDROID,
	maxTouchPoints: 5,
	standalone: false,
	...values
});

describe('Push auf diesem Gerät', () => {
	it('geht, wenn der Browser es kann und nichts gesperrt ist', () => {
		expect(pushSupport(facts({ hasApi: true, permission: 'default' }))).toBe('ready');
		expect(pushSupport(facts({ hasApi: true, permission: 'granted' }))).toBe('ready');
	});

	it('verweist nach einer Ablehnung auf die Einstellungen des Geräts', () => {
		expect(pushSupport(facts({ hasApi: true, permission: 'denied' }))).toBe('denied');
	});

	it('verweist auf iPhone und iPad im Browser auf den Home-Bildschirm', () => {
		expect(pushSupport(facts({ userAgent: IPHONE }))).toBe('install');
		expect(pushSupport(facts({ userAgent: MAC, maxTouchPoints: 5 }))).toBe('install');
	});

	it('meldet sonst, dass es nicht geht (alter Browser, altes iOS am Home-Bildschirm)', () => {
		expect(pushSupport(facts({}))).toBe('unsupported');
		expect(pushSupport(facts({ userAgent: MAC, maxTouchPoints: 0 }))).toBe('unsupported');
		expect(pushSupport(facts({ userAgent: IPHONE, standalone: true }))).toBe('unsupported');
	});
});

describe('Schlüssel des Servers im Browser', () => {
	it('wandelt base64url in Bytes', () => {
		expect([...keyBytes('-_8A')]).toEqual([251, 255, 0]);
	});

	it('erkennt, ob die Anmeldung zum Schlüssel gehört', () => {
		expect(sameKey(keyBytes('-_8A').buffer, '-_8A')).toBe(true);
		expect(sameKey(keyBytes('-_8B').buffer, '-_8A')).toBe(false);
		expect(sameKey(keyBytes('-_8').buffer, '-_8A')).toBe(false);
		expect(sameKey(null, '-_8A')).toBe(false);
	});
});
