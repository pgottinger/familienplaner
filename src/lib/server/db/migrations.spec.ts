import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import Database from 'better-sqlite3';

/**
 * Datenübernahme in Migrationen: Daten mit dem Stand **vor** einer Migration anlegen,
 * dann die Migration anwenden (docs/qualitaet.md, T-170 in Issue #114).
 */
const journal = JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8')) as {
	entries: { idx: number; tag: string }[];
};

function statements(tag: string): string[] {
	return readFileSync(`drizzle/${tag}.sql`, 'utf8')
		.split('--> statement-breakpoint')
		.map((s) => s.trim())
		.filter(Boolean);
}

/** DB mit allen Migrationen vor `tag`; gibt die Funktion zurück, die `tag` anwendet. */
function dbBefore(tag: string) {
	const client = new Database(':memory:');
	const index = journal.entries.findIndex((e) => e.tag === tag);
	expect(index).toBeGreaterThan(0);
	const run = (t: string) => {
		for (const sql of statements(t)) client.exec(sql);
	};
	for (const e of journal.entries.slice(0, index)) run(e.tag);
	return { client, apply: () => run(tag) };
}

describe('Migrationen mit Datenübernahme', () => {
	it('Rollen: Admins werden Eltern, alle anderen Kind (#114, US-1)', () => {
		const tag = journal.entries.find((e) => e.tag.endsWith('_rollen'))?.tag ?? '';
		const { client, apply } = dbBefore(tag);
		const insert = client.prepare(
			`INSERT INTO person (id, name, kuerzel, farbe, pin_hash, is_admin, created_at)
			 VALUES (?, ?, ?, '#2563eb', 'x', ?, 0)`
		);
		insert.run('a', 'Anna', 'A', 1);
		insert.run('b', 'Ben', 'B', 1);
		insert.run('t', 'Tom', 'T', 0);
		insert.run('m', 'Mia', 'M', 0);

		apply();

		const rows = client.prepare('SELECT id, role FROM person ORDER BY id').all();
		expect(rows).toEqual([
			{ id: 'a', role: 'parent' },
			{ id: 'b', role: 'parent' },
			{ id: 'm', role: 'child' },
			{ id: 't', role: 'child' }
		]);
	});
});
