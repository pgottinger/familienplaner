import { describe, expect, it } from 'vitest';
import { isWebUrl, webUrlOrNull } from './url.ts';

describe('isWebUrl', () => {
	it('akzeptiert http- und https-Adressen', () => {
		expect(isWebUrl('https://www.chefkoch.de/rezepte/1')).toBe(true);
		expect(isWebUrl('http://example.org')).toBe(true);
		expect(isWebUrl('HTTPS://EXAMPLE.ORG/')).toBe(true);
	});

	it('lehnt andere Protokolle ab', () => {
		expect(isWebUrl('javascript:alert(1)')).toBe(false);
		expect(isWebUrl(' JavaScript:alert(1)')).toBe(false);
		expect(isWebUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
		expect(isWebUrl('vbscript:msgbox(1)')).toBe(false);
		expect(isWebUrl('file:///etc/passwd')).toBe(false);
		expect(isWebUrl('mailto:a@example.org')).toBe(false);
	});

	it('lehnt relative und ungültige Adressen ab', () => {
		expect(isWebUrl('')).toBe(false);
		expect(isWebUrl('www.chefkoch.de')).toBe(false);
		expect(isWebUrl('/kalender')).toBe(false);
		expect(isWebUrl('//evil.example')).toBe(false);
		expect(isWebUrl('https://')).toBe(false);
	});
});

describe('webUrlOrNull', () => {
	it('gibt http(s)-Adressen unverändert zurück, alles andere als null', () => {
		expect(webUrlOrNull('https://www.google.com/calendar/event?eid=abc')).toBe(
			'https://www.google.com/calendar/event?eid=abc'
		);
		expect(webUrlOrNull('javascript:alert(1)')).toBeNull();
		expect(webUrlOrNull('')).toBeNull();
		expect(webUrlOrNull(null)).toBeNull();
		expect(webUrlOrNull(undefined)).toBeNull();
	});
});
