import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_VERSION, versionLabel } from './about.ts';

describe('Version der App', () => {
	it('ist eine SemVer-Nummer und steht gleich in package-lock.json', () => {
		const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as {
			version: string;
			packages: Record<string, { version: string }>;
		};
		expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
		expect([lock.version, lock.packages[''].version]).toEqual([APP_VERSION, APP_VERSION]);
	});

	it('nennt den Commit, wenn das Image ihn kennt', () => {
		expect(versionLabel('1.2.0', '3b188b0')).toBe('1.2.0 (3b188b0)');
		expect(versionLabel('1.2.0', '3b188b0cafe')).toBe('1.2.0 (3b188b0)');
	});

	it('lässt ihn bei einem Build von Hand weg', () => {
		expect(versionLabel('1.2.0', 'unbekannt')).toBe('1.2.0');
		expect(versionLabel('1.2.0', '')).toBe('1.2.0');
	});
});
