import { describe, expect, it, vi } from 'vitest';
import { demoRoute } from '../../demo.ts';

/**
 * Jedes `load` einer in der Demo gesperrten Seite weist selbst ab, bevor es etwas liest
 * (Issue #222). Schreiben, Datenabrufe und Endpunkte (`/api/push`) weist schon
 * `hooks.server.ts` ab.
 */
vi.mock('#lib/server/db/index.ts', () => ({
	db: new Proxy(
		{},
		{
			get() {
				throw new Error('Datenbankzugriff in der Demo');
			}
		}
	)
}));

const files = import.meta.glob<Record<string, unknown>>(
	'/src/routes/**/+{page.server,layout.server}.ts'
);
const routeId = (path: string) => path.replace('/src/routes', '').replace(/\/\+[^/]+$/, '');
const blocked = Object.keys(files).filter((path) => demoRoute(routeId(path)) === 'blocked');

describe('In der Demo gesperrte Seiten', () => {
	it('findet die drei Bereiche', () => {
		expect(blocked.length).toBeGreaterThanOrEqual(3);
	});

	it.each(blocked)('%s weist im load ab', async (path) => {
		const module = await files[path]();
		const load = module.load as ((event: unknown) => unknown) | undefined;
		if (!load) return;
		const locals = { demo: true, person: { id: 'p1', isAdmin: true, role: 'parent' } };
		await expect(Promise.resolve().then(() => load({ locals }))).rejects.toMatchObject({
			status: 403,
			body: { message: 'In der Demo nicht verfügbar' }
		});
	});
});
