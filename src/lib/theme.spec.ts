import { describe, expect, it } from 'vitest';
import { isTheme, themeColorMeta, themeColorMedia, toTheme } from './theme.ts';

describe('theme', () => {
	it('erkennt gültige Werte', () => {
		expect(isTheme('dark')).toBe(true);
		expect(isTheme('light')).toBe(true);
		expect(isTheme('system')).toBe(true);
		expect(isTheme('blau')).toBe(false);
		expect(isTheme(null)).toBe(false);
	});

	it('fällt bei unbekannten Werten auf System zurück', () => {
		expect(toTheme('dark')).toBe('dark');
		expect(toTheme('')).toBe('system');
		expect(toTheme(undefined)).toBe('system');
	});

	it('setzt theme-color passend zur Darstellung', () => {
		expect(themeColorMedia('system')).toEqual({
			light: '(prefers-color-scheme: light)',
			dark: '(prefers-color-scheme: dark)'
		});
		expect(themeColorMedia('dark')).toEqual({ light: 'not all', dark: 'all' });
		expect(themeColorMeta('light')).toContain('content="#ffffff" media="all"');
		expect(themeColorMeta('light')).toContain('content="#0f172a" media="not all"');
	});
});
