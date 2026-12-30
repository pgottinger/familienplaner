#!/usr/bin/env node
/**
 * Demo-Datenbank für die Screenshots der Website (Issue #164): dieselbe **erfundene**
 * Familie wie im Demo-Modus der App (`src/lib/server/demo/seed.ts`; Eltern PIN 1234,
 * Kinder PIN 5678), dazu ein Familiengerät und die Kalender-Einstellungen für die
 * Google-Attrappe.
 *
 * Aufruf (die Uhr muss auf den Demo-Tag gestellt sein):
 *   DEMO_NOW=2027-03-16T06:40:00Z node --import ./scripts/demo/clock.mjs \
 *     scripts/demo/fixture.mjs <neue-datei.db>
 *
 * Schreibt daneben `<datei>.json` mit den IDs und dem Geräte-Token für das
 * Screenshot-Skript. Die Datei darf noch nicht existieren (nie gegen die echte Datenbank).
 */
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { createServer } from 'vite';

const ROOT = new URL('../..', import.meta.url).pathname;
const file = process.argv[2];
if (!file) {
	console.error(
		'Aufruf: node --import ./scripts/demo/clock.mjs scripts/demo/fixture.mjs <neue-datei.db>'
	);
	process.exit(2);
}
const target = resolve(file);
if (existsSync(target)) {
	console.error(`${target} existiert schon – bitte einen neuen Dateinamen wählen.`);
	process.exit(2);
}

const vite = await createServer({
	root: ROOT,
	configFile: false,
	logLevel: 'error',
	server: { middlewareMode: true, hmr: false },
	appType: 'custom'
});
try {
	const schema = await vite.ssrLoadModule('/src/lib/server/db/schema.ts');
	const { createDevice } = await vite.ssrLoadModule('/src/lib/server/auth/devices.ts');
	const { seedDemo } = await vite.ssrLoadModule('/src/lib/server/demo/seed.ts');

	const client = new Database(target);
	client.pragma('journal_mode = WAL');
	client.pragma('foreign_keys = ON');
	const db = drizzle(client, { schema });
	migrate(db, { migrationsFolder: resolve(ROOT, 'drizzle') });

	const info = await seedDemo(db, new Date());

	// --- Kalender: Einstellungen für die Google-Attrappe (clock.mjs) ------------------
	const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
	const key = {
		type: 'service_account',
		client_email: 'familienplaner@demo.invalid',
		private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
		token_uri: 'https://oauth2.demo.invalid/token'
	};
	db.insert(schema.appSetting)
		.values([
			{ key: 'google.calendarId', value: 'familie@group.calendar.google.com' },
			{ key: 'google.serviceAccountKey', value: JSON.stringify(key) }
		])
		.run();

	const { token } = createDevice(db, 'Küche', info.persons.Anna);

	client.close();
	writeFileSync(`${target}.json`, JSON.stringify({ ...info, deviceToken: token }, null, '\t'));
	console.log(`Demo-Datenbank angelegt: ${target} (Demo-Tag ${info.today})`);
} finally {
	await vite.close();
}
