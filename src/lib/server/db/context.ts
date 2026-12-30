/**
 * Welche Datenbank gehört zur laufenden Anfrage? (Demo-Modus, Issue #222)
 *
 * `hooks.server.ts` legt zu Beginn jeder Anfrage fest, ob sie mit der echten Datenbank oder
 * mit der Demo arbeitet (`runInContext`). Alles, was danach läuft – `load`, Actions,
 * Endpunkte, auch nach einem `await` –, sieht über `AsyncLocalStorage` genau diesen Kontext.
 *
 * Im Zweifel ein Fehler, nie echte Daten: Ohne Kontext wirft die gemeinsame `db`
 * (`contextDb`). Hintergrundaufgaben nennen die echte Datenbank ausdrücklich (`realDb`).
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { EventEmitter } from 'node:events';
import type { Db } from '../auth/db-type.ts';
import type { CalendarService } from '../calendar/index.ts';

/** Was an der Datenbank hängt. Die Felder nach `db` sind nur in der Demo gesetzt. */
export interface AppContext {
	db: Db;
	/** Eigener Ereignis-Bus, damit Live-Meldungen nie auf die andere Seite gelangen. */
	bus?: EventEmitter;
	/** Eigener Kalenderdienst ohne Verbindung zu Google. */
	calendar?: CalendarService;
	/** Eigener Ordner für Fotos. */
	attachmentsDir?: string;
}

const storage = new AsyncLocalStorage<AppContext>();

export function runInContext<T>(context: AppContext, fn: () => T): T {
	return storage.run(context, fn);
}

/** Kontext der laufenden Anfrage; undefined in Hintergrundaufgaben und Tests. */
export function currentContext(): AppContext | undefined {
	return storage.getStore();
}

const TARGET = Symbol('familienplaner.db');

/**
 * Stellvertreter, der jeden Zugriff an die Datenbank der laufenden Anfrage weitergibt.
 * So importieren alle Routen weiter dieselbe `db`.
 */
export function contextDb<T extends Db>(): T {
	return new Proxy({} as T, {
		get(_, property) {
			const target = storage.getStore()?.db;
			if (!target) throw new Error('Keine Datenbank für diese Anfrage festgelegt.');
			if (property === TARGET) return target;
			const value: unknown = Reflect.get(target, property, target);
			return typeof value === 'function'
				? (value as (...args: unknown[]) => unknown).bind(target)
				: value;
		}
	});
}

/**
 * Die tatsächliche Datenbank hinter `db` – als Schlüssel für Zustand im Speicher
 * („Rückgängig“, PIN-Limit). Der Stellvertreter selbst ist für alle Anfragen derselbe.
 */
export function actualDb(db: Db): Db {
	return (db as unknown as Record<symbol, Db | undefined>)[TARGET] ?? db;
}
