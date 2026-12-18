import { describe, expect, it } from 'vitest';

/**
 * Quelltext-Prüfungen für die Finanzen (Issue #114, Kommentar 3/4): Logs ohne Beträge,
 * Namen oder Kommentare, und der Service Worker legt Finanzseiten nie in den Cache.
 * (Klammern im Glob wären Muster-Syntax, daher breit holen und filtern.)
 */
const sources = import.meta.glob<string>(
	['/src/lib/server/finance/**/*.ts', '/src/routes/**/*.ts'],
	{
		query: '?raw',
		import: 'default',
		eager: true
	}
);
const financeSources = Object.entries(sources).filter(
	([path]) =>
		!path.endsWith('.spec.ts') &&
		(path.startsWith('/src/lib/server/finance/') ||
			path.startsWith('/src/routes/(app)/finanzen/') ||
			path.startsWith('/src/routes/api/finanzen/'))
);

describe('Logs der Finanzen', () => {
	it('findet die Quelltexte', () => {
		expect(financeSources.length).toBeGreaterThan(10);
	});

	it('console.* bekommt nur feste Texte mit Präfix [finanzen], nie Werte aus Daten', () => {
		const bad: string[] = [];
		for (const [path, code] of financeSources) {
			for (const m of code.matchAll(/console\.\w+\(([^)]*)\)/g)) {
				const args = m[1].trim();
				if (!/^'\[finanzen\][^'$`]*'$/.test(args)) bad.push(`${path}: ${m[0]}`);
			}
		}
		expect(bad).toEqual([]);
	});
});

describe('Service Worker', () => {
	it('cacht keine Finanzseiten (nur /, /einkauf und Einkaufslisten)', () => {
		const sw = Object.values(
			import.meta.glob<string>('/src/service-worker/index.ts', {
				query: '?raw',
				import: 'default',
				eager: true
			})
		)[0];
		expect(sw).toContain(
			"const isOfflinePage = (path: string) => path === '/' || path === '/einkauf' || LIST_PAGE.test(path);"
		);
		expect(sw).not.toMatch(/finanzen/i);
	});
});
