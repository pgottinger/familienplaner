#!/usr/bin/env node
/**
 * Test-Datenbank mit **erfundenen** Familienfinanzen für die Oberflächenprüfung (Issue #114,
 * Kommentar 4, Ebene 5). Legt eine neue SQLite-Datei an, wendet alle Migrationen an und
 * füllt sie über die Fachfunktionen: Personen Anna und Ben (Eltern, PIN 1234), Tom und Mia
 * (Kind, PIN 5678), sieben Konten, Plan 2026 und Plan 2027 wie in den Mockups, dazu
 * Monatsstände und Sparpläne (Stufe 2: ETF-Depot mit Lücke, Tagesgeld, Hauptgiro) und das
 * Baudarlehen (Stufe 3: 320.000 €, 3,800 %, 200 € Sondertilgung jeden Monat, Plan-Posten mit
 * Verweis, Restschuld laut Bank zum 31.12.2025) und die Altersvorsorge (Stufe 4: Vorlagen
 * Altersvorsorgedepot und Frühstart-Rente, „Altersvorsorgedepot Anna“ ab 2027 mit Tom und Mia,
 * 150 € im Monat in der Version 2027, „Frühstart Mia“) und die Rentenrechnung (Issue #153:
 * beide Renten, Betriebsrente Ben, zusätzlicher Bedarf).
 *
 * Aufruf:  node scripts/finance-fixture.mjs <neue-datei.db> [--zwei-gehaltskonten] [--ohne-staende]
 *          [--ohne-kredit] [--ohne-vorsorge] [--ohne-rente]
 * Mit `--zwei-gehaltskonten` kommt „Giro Ben“ als zweites Hauptkonto dazu (Gehalt Ben dort,
 * Haushaltsbeitrag aufs Hauptgiro; mehrere Hauptkonten, E-21).
 * Die Datei darf noch nicht existieren (nie gegen die echte Datenbank). Sie wird nicht
 * eingecheckt. Anmelden ohne PIN-Eingabe: siehe docs/qualitaet.md (Ebene 5).
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { createServer } from 'vite';

const ROOT = new URL('..', import.meta.url).pathname;
const args = process.argv.slice(2);
const secondMain = args.includes('--zwei-gehaltskonten');
const noSavings = args.includes('--ohne-staende');
const noLoan = args.includes('--ohne-kredit');
const noPension = args.includes('--ohne-vorsorge');
const noRetirement = args.includes('--ohne-rente');
const file = args.find((a) => !a.startsWith('--'));
if (!file) {
	console.error('Aufruf: node scripts/finance-fixture.mjs <neue-datei.db>');
	process.exit(2);
}
const target = resolve(file);
if (existsSync(target)) {
	console.error(`${target} existiert schon – bitte einen neuen Dateinamen wählen.`);
	process.exit(2);
}

// TypeScript-Module des Projekts über Vite laden (ohne SvelteKit-Plugin).
const vite = await createServer({
	root: ROOT,
	configFile: false,
	logLevel: 'error',
	server: { middlewareMode: true, hmr: false },
	appType: 'custom'
});
try {
	const schema = await vite.ssrLoadModule('/src/lib/server/db/schema.ts');
	const { hashPin } = await vite.ssrLoadModule('/src/lib/server/auth/pin.ts');
	const {
		seedFinanceFixture,
		seedSavingsFixture,
		seedLoanFixture,
		seedPensionFixture,
		seedRetirementFixture
	} = await vite.ssrLoadModule('/src/lib/server/finance/fixture.ts');

	const client = new Database(target);
	client.pragma('journal_mode = WAL');
	client.pragma('foreign_keys = ON');
	const db = drizzle(client, { schema });
	migrate(db, { migrationsFolder: resolve(ROOT, 'drizzle') });

	const persons = new Map();
	const people = [
		['Anna', 'A', '#2563eb', '1234', 'parent', true],
		['Ben', 'B', '#16a34a', '1234', 'parent', false],
		['Tom', 'T', '#ea580c', '5678', 'child', false],
		['Mia', 'M', '#db2777', '5678', 'child', false]
	];
	for (const [name, kuerzel, farbe, pin, role, isAdmin] of people) {
		const row = db
			.insert(schema.person)
			.values({ name, kuerzel, farbe, pinHash: await hashPin(pin), role, isAdmin })
			.returning({ id: schema.person.id })
			.get();
		persons.set(name, row.id);
	}
	const anna = { id: persons.get('Anna'), name: 'Anna' };
	const seeded = seedFinanceFixture(db, anna, persons, undefined, { secondMain });
	if (!noSavings) seedSavingsFixture(db, anna, seeded);
	if (!noLoan) seedLoanFixture(db, anna, seeded);
	if (!noPension) seedPensionFixture(db, anna, seeded, persons);
	if (!noRetirement) seedRetirementFixture(db, anna, persons);
	client.close();
	console.log(`Test-Datenbank angelegt: ${target}`);
	console.log(`Plan 2026: ${seeded.plan2026}, Plan 2027: ${seeded.plan2027}`);
	console.log('Anmelden: Anna oder Ben mit PIN 1234 (Eltern), Tom oder Mia mit PIN 5678 (Kind).');
} finally {
	await vite.close();
}
