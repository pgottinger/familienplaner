/**
 * Demo-Modus (Issue #222): eine Beispielfamilie in einer Datenbank im Arbeitsspeicher. Alle
 * Browser mit offener Demo teilen sich dieselbe, so lässt sich auch der Live-Abgleich
 * zeigen. Die echten Daten kommen hier nirgends vor.
 *
 * Eine Demo endet, wenn der letzte Browser sie beendet, nach 4 Stunden ohne Nutzung oder mit
 * dem Neustart der App. Ihr Cookie führt danach auf „Die Demo ist beendet“ und nie von selbst
 * zu den echten Daten (`hooks.server.ts`).
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { count, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import type { Cookies } from '@sveltejs/kit';
import { todayInBerlin } from '../../dates.ts';
import type { Db } from '../auth/db-type.ts';
import { createSession, invalidateSession, validateSessionToken } from '../auth/session.ts';
import { runInContext, type AppContext } from '../db/context.ts';
import * as schema from '../db/schema.ts';
import { createBus, publish } from '../events.ts';
import { createDemoCalendar } from './calendar.ts';
import { seedDemo } from './seed.ts';

/** So lange bleibt eine Demo ohne Nutzung bestehen. */
export const DEMO_IDLE_MS = 4 * 60 * 60 * 1000;

export const DEMO_COOKIE = 'demo';
/**
 * Länger als jede Demo: Fiele das Cookie vorher weg (z. B. beim Schließen der App), zeigte
 * der Browser von selbst wieder die echten Daten.
 */
const DEMO_COOKIE_SECONDS = 30 * 24 * 60 * 60;

export function setDemoCookie(cookies: Cookies, token: string, secure: boolean): void {
	cookies.set(DEMO_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure,
		maxAge: DEMO_COOKIE_SECONDS
	});
}

export function deleteDemoCookie(cookies: Cookies, secure: boolean): void {
	cookies.delete(DEMO_COOKIE, { path: '/', httpOnly: true, sameSite: 'lax', secure });
}

interface Demo {
	context: AppContext & { attachmentsDir: string };
	/** Tag, zu dem die Beispieldaten passen. */
	day: string;
	annaId: string;
	lastUsedAt: number;
}

export interface DemoVisit {
	context: AppContext;
	person: CurrentPerson;
	sessionId: string;
}

export interface DemoServiceOptions {
	migrationsFolder: string;
	/** Hier entsteht der Ordner für Fotos der Demo (im Container `/tmp`). */
	tempDir: string;
	now?: () => Date;
}

export function createDemoService(options: DemoServiceOptions) {
	const now = options.now ?? (() => new Date());
	const bus = createBus();
	let demo: Demo | null = null;
	/** Laufendes Anlegen: Gleichzeitige Starts warten auf dieselbe Demo. */
	let building: Promise<Demo> | null = null;

	async function build(): Promise<Demo> {
		const client = new Database(':memory:');
		client.pragma('foreign_keys = ON');
		const db: Db = drizzle(client, { schema });
		migrate(drizzle(client, { schema }), { migrationsFolder: options.migrationsFolder });
		const calendar = createDemoCalendar(db, now);
		// Im eigenen Kontext, damit auch beim Anlegen nichts die echte Seite erreicht.
		const info = await runInContext({ db, bus: createBus(), calendar }, async () => {
			const seeded = await seedDemo(db, now());
			await calendar.runSync();
			return seeded;
		});
		const attachmentsDir = await mkdtemp(join(options.tempDir, 'familienplaner-demo-'));
		return {
			context: { db, bus, calendar, attachmentsDir },
			day: info.today,
			annaId: info.persons.Anna,
			lastUsedAt: now().getTime()
		};
	}

	/** Verwirft eine Demo. Die Datenbank gibt der Speicher frei, wenn keine Anfrage sie mehr nutzt. */
	function discard(old: Demo): void {
		void rm(old.context.attachmentsDir, { recursive: true, force: true }).catch(() =>
			console.error('[demo] Ordner der Fotos ließ sich nicht löschen')
		);
	}

	/** Legt eine neue Demo an und ersetzt die laufende; offene Browser bleiben in der Demo. */
	function renew(): Promise<Demo> {
		building ??= (async () => {
			try {
				const next = await build();
				if (demo) {
					const open = demo.context.db.select().from(schema.session).all();
					for (const s of open) {
						next.context.db
							.insert(schema.session)
							.values({ ...s, personId: next.annaId, financeUnlockedAt: now() })
							.run();
					}
					discard(demo);
				}
				demo = next;
				console.info('[demo] Beispieldaten angelegt');
				// Andere offene Browser der Demo laden neu.
				runInContext(next.context, () => publish({ topic: 'persons' }));
				return next;
			} finally {
				building = null;
			}
		})();
		return building;
	}

	/** Laufende Demo; eine zu lange unbenutzte ist beendet. */
	function active(): Demo | null {
		if (demo && now().getTime() - demo.lastUsedAt >= DEMO_IDLE_MS) stop();
		return demo;
	}

	function stop(): void {
		if (!demo) return;
		discard(demo);
		demo = null;
		console.info('[demo] beendet');
	}

	return {
		/** Startet die Demo bzw. öffnet die laufende. Gibt das Token für das Demo-Cookie zurück. */
		async start(): Promise<string> {
			const running = active();
			const current = running?.day === todayInBerlin(now()) ? running : await renew();
			current.lastUsedAt = now().getTime();
			const { db } = current.context;
			const session = createSession(db, current.annaId, now());
			db.update(schema.session)
				.set({ financeUnlockedAt: now() })
				.where(eq(schema.session.id, session.id))
				.run();
			return session.token;
		},

		/**
		 * Prüft das Demo-Cookie; null = Demo beendet. `use`: Die Anfrage zählt als Nutzung (nicht
		 * die Verbindungsprüfung, die ein vergessener Tab von selbst schickt).
		 */
		visit(token: string, use = true): DemoVisit | null {
			const current = active();
			if (!current) return null;
			const { context } = current;
			const result = validateSessionToken(context.db, token, now());
			if (!result.sessionId) return null;
			if (use) current.lastUsedAt = now().getTime();
			return { context, person: result.person, sessionId: result.sessionId };
		},

		/** „Neu aufsetzen“: frische Beispieldaten für alle, die die Demo offen haben. */
		async reset(): Promise<void> {
			if (active()) await renew();
		},

		/** Ein Browser beendet die Demo; mit dem letzten werden die Daten verworfen. */
		end(sessionId: string): void {
			const current = active();
			if (!current) return;
			const { db } = current.context;
			invalidateSession(db, sessionId);
			const open = db.select({ n: count() }).from(schema.session).get()!.n;
			if (open === 0 && !building) stop();
		},

		/** Verwirft eine zu lange unbenutzte Demo (regelmäßig aus `index.ts`). */
		expire(): void {
			active();
		}
	};
}

export type DemoService = ReturnType<typeof createDemoService>;
