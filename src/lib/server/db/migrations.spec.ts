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

	it('Hauptkonto je Version: bestehende Versionen bekommen das aktuelle Hauptkonto (#114)', () => {
		const tag = journal.entries.find((e) => e.tag.endsWith('_finanzen_hauptkonto'))?.tag ?? '';
		const { client, apply } = dbBefore(tag);
		const account = client.prepare(
			`INSERT INTO fin_account (id, name, position, is_main, created_at, updated_at)
			 VALUES (?, ?, ?, ?, 0, 0)`
		);
		account.run('g', 'Hauptgiro', 1, 1);
		account.run('f', 'Fixkosten', 2, 0);
		const plan = client.prepare(
			`INSERT INTO fin_plan (id, name, valid_from, created_at) VALUES (?, ?, ?, 0)`
		);
		plan.run('p26', '2026', '2026-01');
		plan.run('p27', '2027', '2027-01');

		apply();

		const rows = client.prepare('SELECT id, main_account_id FROM fin_plan ORDER BY id').all();
		expect(rows).toEqual([
			{ id: 'p26', main_account_id: 'g' },
			{ id: 'p27', main_account_id: 'g' }
		]);
	});

	it('Mehrere Hauptkonten: jede Version behält ihr Hauptkonto, ohne bleibt ohne (#114, 0020)', () => {
		const tag = journal.entries.find((e) => e.tag.endsWith('_finanzen_hauptkonten'))?.tag ?? '';
		const { client, apply } = dbBefore(tag);
		const account = client.prepare(
			`INSERT INTO fin_account (id, name, position, is_main, created_at, updated_at)
			 VALUES (?, ?, ?, ?, 0, 0)`
		);
		account.run('g', 'Hauptgiro', 1, 1);
		account.run('alt', 'Alte Bank', 2, 0);
		account.run('b', 'Giro Ben', 3, 0);
		const plan = client.prepare(
			`INSERT INTO fin_plan (id, name, valid_from, main_account_id, created_at)
			 VALUES (?, ?, ?, ?, 0)`
		);
		plan.run('p25', '2025', '2025-01', 'alt');
		plan.run('p26', '2026', '2026-01', 'g');
		plan.run('p27', '2027', '2027-01', null);

		apply();

		const rows = client
			.prepare('SELECT plan_id, account_id FROM fin_plan_main_account ORDER BY plan_id')
			.all();
		expect(rows).toEqual([
			{ plan_id: 'p25', account_id: 'alt' },
			{ plan_id: 'p26', account_id: 'g' }
		]);
		// Die veraltete Spalte bleibt für das Zurückrollen stehen.
		expect(
			client.prepare('SELECT main_account_id AS m FROM fin_plan WHERE id = ?').get('p25')
		).toEqual({ m: 'alt' });
		// Ein zweites Hauptkonto ist jetzt erlaubt (eindeutiger Index entfernt).
		expect(() =>
			client.prepare(`UPDATE fin_account SET is_main = 1 WHERE id = 'b'`).run()
		).not.toThrow();
	});

	it('Sparkonten: Konten mit Liquiditätsverlauf nehmen den Startstand aus dem Monatsstand (#114, 0021, E3)', () => {
		const tag = journal.entries.find((e) => e.tag.endsWith('_finanzen_sparkonten'))?.tag ?? '';
		const { client, apply } = dbBefore(tag);
		client
			.prepare(
				`INSERT INTO fin_account (id, name, position, is_main, liquidity, start_balance_cents, created_at, updated_at)
				 VALUES ('g', 'Hauptgiro', 1, 1, 1, 120000, 0, 0), ('t', 'Tagesgeld', 2, 0, 0, 0, 0, 0)`
			)
			.run();

		apply();

		expect(
			client
				.prepare(
					'SELECT id, start_balance_cents AS s, start_from_balance AS b FROM fin_account ORDER BY id'
				)
				.all()
		).toEqual([
			{ id: 'g', s: 120000, b: 1 },
			{ id: 't', s: 0, b: 0 }
		]);
		expect(client.prepare('SELECT count(*) AS n FROM fin_balance').get()).toEqual({ n: 0 });
		expect(client.prepare('SELECT count(*) AS n FROM fin_savings_plan').get()).toEqual({ n: 0 });
	});
	it('Kredite: bestehende Posten bleiben ohne Verweis, Kredit löschen leert den Verweis (#114, 0022, E-20)', () => {
		const tag = journal.entries.find((e) => e.tag.endsWith('_finanzen_kredite'))?.tag ?? '';
		const { client, apply } = dbBefore(tag);
		client.pragma('foreign_keys = ON');
		client.exec(
			`INSERT INTO fin_account (id, name, position, is_main, created_at, updated_at) VALUES ('g', 'Hauptgiro', 1, 1, 0, 0);
			 INSERT INTO fin_category (id, name, stage, position) VALUES ('c', 'Haus', 'running', 1);
			 INSERT INTO fin_plan (id, name, valid_from, created_at) VALUES ('p', '2026', '2026-01', 0);
			 INSERT INTO fin_plan_item (id, plan_id, kind, name, category_id, position, updated_at)
			 VALUES ('i', 'p', 'expense', 'Kreditrate', 'c', 1, 0);`
		);

		apply();

		expect(client.prepare('SELECT loan_id AS l, loan_part AS p FROM fin_plan_item').get()).toEqual({
			l: null,
			p: null
		});
		client.exec(
			`INSERT INTO fin_loan (id, name, principal_cents, first_payment_month, rate_milli_pct, payment_cents, created_at, updated_at)
			 VALUES ('k', 'Baudarlehen', 32000000, '2023-11', 3800, 154667, 0, 0);
			 INSERT INTO fin_loan_special (id, loan_id, kind, from_month, amount_cents, updated_at)
			 VALUES ('s', 'k', 'monthly', '2024-01', 20000, 0);
			 UPDATE fin_plan_item SET loan_id = 'k', loan_part = 'payment';
			 DELETE FROM fin_loan WHERE id = 'k';`
		);
		expect(client.prepare('SELECT loan_id AS l FROM fin_plan_item').get()).toEqual({ l: null });
		expect(client.prepare('SELECT count(*) AS n FROM fin_loan_special').get()).toEqual({ n: 0 });
	});
});
