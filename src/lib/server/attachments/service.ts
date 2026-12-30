/**
 * Laufzeit der Anhänge (Issue #67): Ordner aus der Konfiguration und täglicher Aufräumjob.
 * Getrennt von der Fachlogik, damit Tests ohne `$app/env` auskommen.
 */
import { DATABASE_URL } from '$app/env/private';
import { currentContext } from '../db/context.ts';
import { MAX_TOTAL_BYTES } from './attachments.ts';
import { attachmentsDirFor } from './files.ts';
import { cleanupAttachments } from './cleanup.ts';

/** `/data/anhaenge` im Container, lokal `anhaenge/` neben `local.db`. */
const realDir = () => attachmentsDirFor(DATABASE_URL);

/** Ordner der laufenden Anfrage; die Demo (Issue #222) hat ihren eigenen. */
export function attachmentsDir(): string {
	return currentContext()?.attachmentsDir ?? realDir();
}

/** Fotos der Demo liegen im Container im Arbeitsspeicher (`/tmp`), deshalb wenig Platz. */
const DEMO_MAX_TOTAL_BYTES = 50 * 1024 * 1024;

/** Höchstens so viel Platz belegen alle Fotos zusammen. */
export function attachmentsLimit(): number {
	return currentContext()?.attachmentsDir ? DEMO_MAX_TOTAL_BYTES : MAX_TOTAL_BYTES;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const FIRST_RUN_DELAY_MS = 5 * 60 * 1000;
const SCHEDULER_KEY = Symbol.for('familienplaner.attachmentCleanup');

let running: Promise<void> | null = null;

/** Ein Lauf; läuft schon einer, wird auf diesen gewartet (Sperre). Wirft nie. */
export function runAttachmentCleanup(): Promise<void> {
	running ??= (async () => {
		try {
			const { realDb } = await import('../db/index.ts');
			await cleanupAttachments(realDb, realDir());
		} catch (err) {
			console.error('[anhaenge] Aufräumen fehlgeschlagen', err);
		} finally {
			running = null;
		}
	})();
	return running;
}

/**
 * Aufräumen einmal täglich (aus `init` in hooks.server.ts) und 5 Minuten nach dem Start –
 * nach einem Update oder Zurückrollen sind verwaiste Dateien so schnell weg.
 * Mehrfache Aufrufe (HMR im Dev-Server) starten keinen zweiten Timer.
 */
export function startAttachmentCleanup(): void {
	const g = globalThis as Record<symbol, unknown>;
	if (g[SCHEDULER_KEY]) return;
	const timer = setInterval(() => void runAttachmentCleanup(), DAY_MS);
	timer.unref();
	g[SCHEDULER_KEY] = timer;
	setTimeout(() => void runAttachmentCleanup(), FIRST_RUN_DELAY_MS).unref();
}
