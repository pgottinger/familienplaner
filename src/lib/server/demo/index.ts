/**
 * Demo der laufenden App (Issue #222). Getrennt von der Logik in `service.ts`, damit Tests
 * ohne `$app/env` auskommen.
 */
import { tmpdir } from 'node:os';
import { MIGRATIONS_DIR } from '$app/env/private';
import { createDemoService, DEMO_IDLE_MS } from './service.ts';

export { deleteDemoCookie, DEMO_COOKIE, setDemoCookie, type DemoVisit } from './service.ts';

export const demo = createDemoService({ migrationsFolder: MIGRATIONS_DIR, tempDir: tmpdir() });

const SCHEDULER_KEY = Symbol.for('familienplaner.demoExpiry');

/** Gibt den Speicher einer vergessenen Demo frei (aus `init` in hooks.server.ts). */
export function startDemoExpiry(): void {
	const g = globalThis as Record<symbol, unknown>;
	if (g[SCHEDULER_KEY]) return;
	const timer = setInterval(() => demo.expire(), DEMO_IDLE_MS / 8);
	timer.unref();
	g[SCHEDULER_KEY] = timer;
}
