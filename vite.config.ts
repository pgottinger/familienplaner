import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter(),
			// Content Security Policy (docs/sicherheit.md): nur eigene Skripte (SvelteKit
			// ergänzt Nonces bzw. Hashes für sein Start-Skript), keine fremden Quellen,
			// kein Einbetten in fremde Seiten. Inline-Styles erlaubt (Svelte style:-Direktiven).
			csp: {
				mode: 'auto',
				directives: {
					'default-src': ['self'],
					'script-src': ['self'],
					'style-src': ['self', 'unsafe-inline'],
					'img-src': ['self', 'data:', 'blob:'],
					'font-src': ['self'],
					'connect-src': ['self'],
					'manifest-src': ['self'],
					'worker-src': ['self'],
					'object-src': ['none'],
					'base-uri': ['self'],
					'form-action': ['self'],
					'frame-ancestors': ['none']
				}
			}
		})
	],
	test: {
		expect: { requireAssertions: true },
		// Zeilennummern für den Qualitätsbericht der CI.
		includeTaskLocation: true,
		// In GitHub Actions: Fehler als Annotationen am Code; die Zusammenfassung schreibt
		// scripts/ci-summary.mjs (ausführlicher als die eingebaute von Vitest).
		reporters: process.env.GITHUB_ACTIONS
			? [
					'default',
					['github-actions', { jobSummary: { enabled: false } }],
					['json', { outputFile: 'test-results/vitest.json' }]
				]
			: ['default'],
		// Testabdeckung (`npm run test:coverage`), Ziele siehe docs/qualitaet.md.
		coverage: {
			provider: 'v8',
			include: ['src/lib/**/*.ts', 'src/routes/**/*.ts', 'src/hooks.server.ts'],
			exclude: ['**/*.spec.ts', '**/*.d.ts', 'src/lib/server/db/test-db.ts'],
			reporter: ['text-summary', 'json-summary', 'html'],
			reportsDirectory: 'coverage',
			// Mindestwerte für die Fachlogik; Routen und Browser-Code deckt der Smoke-Test ab.
			thresholds: {
				'src/lib/server/**/*.ts': { lines: 85, branches: 75, functions: 80, statements: 85 },
				'src/lib/{calendar,chores,meals,score,school,savings}/**/*.ts': { lines: 90, branches: 80 },
				// Zugriff nur für Eltern (Issue #114): klein und sicherheitskritisch.
				'src/lib/{roles.ts,server/auth/roles.ts}': { lines: 100, branches: 100 },
				// Geldrechnung der Finanzen (Issue #114, Kommentar 4): höher als die übrige reine Logik.
				'src/lib/finance/**/*.ts': { lines: 95, branches: 90 },
				// Offline-Einkauf (Issue #71): Abgleich, Zustand, Service-Worker-Regeln; die
				// IndexedDB-Zugriffe in offline-db.ts sind ohne Browser bzw. Ersatz nicht getestet.
				'src/lib/shopping/**/*.ts': { lines: 75, branches: 80 }
			}
		},
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
