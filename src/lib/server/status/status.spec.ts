import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../db/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import { calendarSyncState } from '../db/schema.ts';
import {
	appItem,
	attachmentsItem,
	calendarItem,
	collectStatus,
	databaseItem,
	diskItem,
	formatBytes,
	parseHostStatus,
	pushItem,
	type DiskStats
} from './index.ts';

// 24.12.2026, 10:00 Uhr in Berlin.
const NOW = Date.parse('2026-12-24T09:00:00Z');
const minutesAgo = (m: number) => NOW - m * 60_000;
const MB = 1024 * 1024;

function hostFile(checkedAt: number, items: unknown[]): string {
	return JSON.stringify({ checkedAt: Math.floor(checkedAt / 1000), items });
}

describe('Einzelne Punkte der Statusseite', () => {
	it('schreibt Größen lesbar mit deutschem Komma', () => {
		expect(formatBytes(512)).toBe('512 Byte');
		expect(formatBytes(1536)).toBe('1,5 KB');
		expect(formatBytes(12.34 * MB)).toBe('12,3 MB');
		expect(formatBytes(3 * 1024 * MB)).toBe('3 GB');
	});

	it('zeigt die App mit Startzeit in Berliner Zeit, Node-Version und Arbeitsspeicher', () => {
		expect(appItem(minutesAgo(90), 80 * MB, 'v24.11.0')).toEqual({
			label: 'App',
			level: 'ok',
			text: 'läuft seit 24.12., 08:30 Uhr · Node 24.11.0 · 80 MB Arbeitsspeicher'
		});
	});

	it('warnt, wenn die Datenbank nicht lesbar ist', () => {
		expect(databaseItem(null).level).toBe('warn');
		expect(databaseItem(2 * MB)).toEqual({ label: 'Datenbank', level: 'ok', text: '2 MB' });
	});

	it('meldet einen nicht eingerichteten Kalender nur als Hinweis', () => {
		const item = calendarItem({ configured: false, lastSyncAt: null, lastError: null }, NOW);
		expect(item).toEqual({ label: 'Kalender', level: 'info', text: 'nicht eingerichtet' });
	});

	it('warnt bei einem Fehler im Kalender-Abgleich und nennt ihn', () => {
		const item = calendarItem(
			{ configured: true, lastSyncAt: minutesAgo(5), lastError: 'Kalender nicht gefunden' },
			NOW
		);
		expect(item).toEqual({
			label: 'Kalender',
			level: 'warn',
			text: 'Fehler: Kalender nicht gefunden'
		});
	});

	it('warnt erst, wenn der letzte Abgleich länger als 30 Minuten her ist', () => {
		const status = (m: number) => ({
			configured: true,
			lastSyncAt: minutesAgo(m),
			lastError: null
		});
		expect(calendarItem(status(30), NOW)).toEqual({
			label: 'Kalender',
			level: 'ok',
			text: 'abgeglichen 24.12., 09:30 Uhr'
		});
		expect(calendarItem(status(31), NOW)).toEqual({
			label: 'Kalender',
			level: 'warn',
			text: 'letzter Abgleich vor 31 Minuten (24.12., 09:29 Uhr)'
		});
		expect(calendarItem({ configured: true, lastSyncAt: null, lastError: null }, NOW).level).toBe(
			'warn'
		);
	});

	it('zeigt Anzahl und Platz der Anhänge und warnt ab 1 GB', () => {
		expect(attachmentsItem({ count: 0, bytes: 0 })).toEqual({
			label: 'Anhänge',
			level: 'info',
			text: 'noch keine'
		});
		expect(attachmentsItem({ count: 1, bytes: 400 * 1024 })).toEqual({
			label: 'Anhänge',
			level: 'ok',
			text: '1 Foto, 400 KB von 2 GB'
		});
		expect(attachmentsItem({ count: 2000, bytes: 1024 * MB - 1 }).level).toBe('ok');
		const full = attachmentsItem({ count: 2500, bytes: 1024 * MB });
		expect(full.level).toBe('warn');
		expect(full.text).toBe(
			'2500 Fotos, 1 GB von 2 GB – Frist unter Einstellungen → Anhänge verkürzen?'
		);
	});

	it('rechnet den Speicherplatz wie df (aufgerundet) und warnt ab 85 Prozent', () => {
		const disk = (usedBlocks: number): DiskStats => ({
			blocks: 1000,
			bfree: 1000 - usedBlocks,
			// 50 Blöcke sind für root reserviert und zählen nicht als verfügbar.
			bavail: 950 - usedBlocks,
			bsize: MB
		});
		expect(diskItem(disk(475))).toEqual({
			label: 'Speicher',
			level: 'ok',
			text: '50 % belegt, 475 MB frei'
		});
		// Wie df aufgerundet: 84,1 % zählt schon als 85 %.
		const plain = (usedBlocks: number): DiskStats => ({
			blocks: 1000,
			bfree: 1000 - usedBlocks,
			bavail: 1000 - usedBlocks,
			bsize: MB
		});
		expect(diskItem(plain(840)).level).toBe('ok');
		expect(diskItem(plain(841)).level).toBe('warn');
		expect(diskItem(plain(841)).text).toContain('85 % belegt');
		expect(diskItem(null).level).toBe('warn');
	});
});

describe('Stand vom Pi (Datei von scripts/status.sh)', () => {
	it('gibt einen Hinweis, solange status.sh noch nie gelaufen ist', () => {
		const host = parseHostStatus(null, NOW);
		expect(host.checkedAt).toBeNull();
		expect(host.items).toEqual([]);
		expect(host.notice?.level).toBe('info');
	});

	it('übernimmt die Punkte vom Pi ohne die, die die App selbst prüft', () => {
		const raw = hostFile(minutesAgo(180), [
			{ level: 'ok', label: 'App', text: 'antwortet (/healthz ok)' },
			{ level: 'ok', label: 'Container', text: 'läuft, gesund, seit 20.12.2026 07:00' },
			{ level: 'info', label: 'Version', text: 'Code abc123 „Fix“, im Container abc123' },
			{ level: 'warn', label: 'Backup', text: 'seit über 26 Stunden kein Lauf' },
			{ level: 'ok', label: 'Datenbank', text: '2,0M' },
			{ level: 'ok', label: 'Kalender', text: 'abgeglichen' },
			{ level: 'ok', label: 'Speicher', text: '40 % belegt' },
			{ level: 'ok', label: 'Anhänge', text: '3 Fotos, 1 MB' }
		]);
		const host = parseHostStatus(raw, NOW);
		expect(host.checkedAt).toBe(Math.floor(minutesAgo(180) / 1000) * 1000);
		expect(host.items.map((item) => item.label)).toEqual(['Container', 'Version', 'Backup']);
		expect(host.items[2]).toEqual({
			level: 'warn',
			label: 'Backup',
			text: 'seit über 26 Stunden kein Lauf'
		});
		expect(host.notice).toBeNull();
	});

	it('warnt, wenn der Stand vom Pi älter als 26 Stunden ist', () => {
		const host = parseHostStatus(hostFile(minutesAgo(27 * 60), []), NOW);
		expect(host.notice).toMatchObject({ level: 'warn' });
		expect(host.notice?.text).toContain('seit 27 Stunden');
		expect(parseHostStatus(hostFile(minutesAgo(26 * 60), []), NOW).notice).toBeNull();
	});

	it.each([
		['kein JSON', '{"checkedAt":'],
		['leere Datei', ''],
		['ohne Zeitpunkt', '{"items":[]}'],
		['Punkte kein Array', '{"checkedAt":1,"items":{}}'],
		['Array statt Objekt', '[]']
	])('meldet eine unlesbare Datei (%s), statt die Seite zu stören', (_name, raw) => {
		const host = parseHostStatus(raw, NOW);
		expect(host.items).toEqual([]);
		expect(host.notice?.level).toBe('warn');
		expect(host.notice?.text).toContain('unlesbar');
	});

	it('verwirft ungültige Punkte und kürzt zu lange Texte', () => {
		const raw = hostFile(NOW, [
			null,
			'Text',
			{ level: 'fatal', label: 'Image', text: 'x' },
			{ level: 'ok', label: '', text: 'ohne Namen' },
			{ level: 'ok', label: 'L'.repeat(41), text: 'zu langer Name' },
			{ level: 'ok', label: 'Image', text: 42 },
			{ level: 'ok', label: 'Updates', text: 'a'.repeat(500) }
		]);
		const host = parseHostStatus(raw, NOW);
		expect(host.items).toHaveLength(1);
		expect(host.items[0].label).toBe('Updates');
		expect(host.items[0].text).toHaveLength(300);
	});

	it('liest höchstens 30 Punkte', () => {
		const items = Array.from({ length: 40 }, (_, i) => ({ level: 'ok', label: `P${i}`, text: '' }));
		expect(parseHostStatus(hostFile(NOW, items), NOW).items).toHaveLength(30);
	});
});

describe('Push-Benachrichtigungen', () => {
	it('zeigt die Zahl der Geräte und warnt, wenn der Versand scheitert', () => {
		expect(pushItem({ devices: 0, failing: 0 }).level).toBe('info');
		expect(pushItem({ devices: 1, failing: 0 })).toEqual({
			label: 'Push',
			level: 'ok',
			text: '1 Gerät'
		});
		const failing = pushItem({ devices: 3, failing: 1 });
		expect(failing.level).toBe('warn');
		expect(failing.text).toContain('3 Geräte, letzter Versand an 1 fehlgeschlagen');
	});
});

describe('Statusseite gesamt', () => {
	let db: Db;
	const files = new Map<string, string>();
	const sizes = new Map<string, number>();

	beforeEach(() => {
		db = createTestDb();
		files.clear();
		sizes.clear();
	});

	const collect = (disk: DiskStats | null = { blocks: 100, bfree: 60, bavail: 60, bsize: 4096 }) =>
		collectStatus({
			db,
			databasePath: '/data/familienplaner.db',
			now: NOW,
			startedAt: minutesAgo(60),
			rssBytes: 70 * MB,
			nodeVersion: 'v24.0.0',
			readText: (path) => files.get(path) ?? null,
			fileSize: (path) => sizes.get(path) ?? null,
			diskStats: () => disk
		});

	it('prüft App, Datenbank samt WAL, Kalender und Speicher und liest die Datei neben der Datenbank', () => {
		sizes.set('/data/familienplaner.db', 3 * MB);
		sizes.set('/data/familienplaner.db-wal', MB);
		files.set(
			'/data/host-status.json',
			hostFile(minutesAgo(120), [
				{ level: 'ok', label: 'Backup', text: 'letzter Lauf 24.12. 03:00' }
			])
		);
		const status = collect();
		expect(status.items.map((item) => item.label)).toEqual([
			'App',
			'Datenbank',
			'Kalender',
			'Anhänge',
			'Speicher',
			'Push'
		]);
		expect(status.items[1].text).toBe('4 MB');
		expect(status.items[2].level).toBe('info');
		expect(status.host.items).toHaveLength(1);
		expect(status.warnings).toBe(0);
	});

	it('zählt Warnungen der App, vom Pi und zum Stand der Datei zusammen', () => {
		db.insert(calendarSyncState)
			.values({
				id: 'google',
				lastSyncAt: new Date(minutesAgo(5)),
				lastError: 'Zeitüberschreitung'
			})
			.run();
		files.set(
			'/data/host-status.json',
			hostFile(minutesAgo(30 * 60), [
				{ level: 'warn', label: 'Updates', text: '3 neue Commits auf main' },
				{ level: 'info', label: 'Version', text: 'Code abc' }
			])
		);
		// Datenbank nicht lesbar, Speicher nicht prüfbar, Updates, Stand veraltet.
		// Der Kalender ist ohne Zugangsdaten „nicht eingerichtet“: sein alter Fehler zählt nicht.
		const status = collect(null);
		expect(status.warnings).toBe(4);
	});

	describe('mit echten Dateien', () => {
		let dir: string;
		beforeEach(() => {
			dir = mkdtempSync(join(tmpdir(), 'familienplaner-status-'));
		});
		afterEach(() => rmSync(dir, { recursive: true, force: true }));

		it('liest Datenbank, Speicherplatz und die Datei vom Pi aus dem Datenordner', () => {
			writeFileSync(join(dir, 'familienplaner.db'), Buffer.alloc(2048));
			writeFileSync(
				join(dir, 'host-status.json'),
				hostFile(minutesAgo(10), [{ level: 'ok', label: 'Image', text: 'vor 3 Tagen gebaut' }])
			);
			const status = collectStatus({ db, databasePath: join(dir, 'familienplaner.db'), now: NOW });
			expect(status.items[1]).toEqual({ label: 'Datenbank', level: 'ok', text: '2 KB' });
			expect(status.items[4].text).toMatch(/^\d+ % belegt, .+ frei/);
			expect(status.host.items).toEqual([
				{ level: 'ok', label: 'Image', text: 'vor 3 Tagen gebaut' }
			]);
		});

		it('liest eine übergroße Datei vom Pi nicht ein', () => {
			writeFileSync(join(dir, 'host-status.json'), ' '.repeat(65 * 1024));
			const status = collectStatus({ db, databasePath: join(dir, 'familienplaner.db'), now: NOW });
			expect(status.host.notice?.text).toContain('unlesbar');
		});
	});

	it('wirft nicht, wenn es die Dateien nicht gibt (Standardquellen)', () => {
		const status = collectStatus({
			db,
			databasePath: '/gibt/es/nicht/familienplaner.db',
			now: NOW
		});
		expect(status.items[0].label).toBe('App');
		expect(status.items[1].level).toBe('warn');
		expect(status.items[4].level).toBe('warn');
		expect(status.host.notice?.level).toBe('info');
	});
});
