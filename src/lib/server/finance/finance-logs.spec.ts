import { describe, expect, it } from 'vitest';
import { dataPagePath, isOfflinePage } from '#lib/shopping/sw-rules.ts';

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
		for (const path of ['/finanzen', '/finanzen/sparen', '/finanzen/kredite/1']) {
			expect(isOfflinePage(path), path).toBe(false);
			expect(isOfflinePage(dataPagePath(`${path}/__data.json`) ?? ''), path).toBe(false);
		}
		const sw = Object.values(
			import.meta.glob<string>(['/src/service-worker/index.ts', '/src/lib/shopping/sw-rules.ts'], {
				query: '?raw',
				import: 'default',
				eager: true
			})
		);
		expect(sw).toHaveLength(2);
		// Die Seiten-Auswahl liegt getestet in sw-rules.ts (Issue #71) und nennt Finanzen nirgends.
		for (const code of sw) expect(code).not.toMatch(/finanzen/i);
	});
});
