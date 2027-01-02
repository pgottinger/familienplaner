import { readFileSync, statSync, statfsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { formatTimestamp } from '../../calendar/format.ts';
import { MAX_TOTAL_BYTES, attachmentUsage } from '../attachments/attachments.ts';
import type { Db } from '../auth/db-type.ts';
import { getCalendarStatus, type CalendarStatus } from '../calendar/index.ts';
import { pushUsage } from '../push/store.ts';

/**
 * Statusseite der App (Issue #125): dieselben Punkte wie `scripts/status.sh`.
 *
 * Was der Container selbst sieht (App, Datenbank, Kalender, Anhänge, Speicherplatz), prüft die App
 * bei jedem Aufruf. Was nur auf dem Pi sichtbar ist (Container, Updates, Image, Backup,
 * Sicherheitsupdates des Betriebssystems, Zertifikat), schreibt `scripts/status.sh` bei jedem Lauf nach `data/host-status.json`;
 * die Seite zeigt diesen Stand mit Zeitpunkt.
 */

export type StatusLevel = 'ok' | 'warn' | 'info';

export interface StatusItem {
	label: string;
	level: StatusLevel;
	text: string;
}

export interface HostStatus {
	/** Zeitpunkt des letzten Laufs von `status.sh` (ms); null = noch keiner. */
	checkedAt: number | null;
	/** Punkte vom Pi ohne die, die die App selbst prüft. */
	items: StatusItem[];
	/** Hinweis zum Stand der Datei (fehlt, veraltet, unlesbar); null = aktuell. */
	notice: StatusItem | null;
}

export interface AppStatus {
	items: StatusItem[];
	host: HostStatus;
	warnings: number;
}

/** Name der Datei, die `scripts/status.sh` neben die Datenbank schreibt. */
export const HOST_STATUS_FILE = 'host-status.json';
/** Gleiche Schwellen wie in `scripts/status.sh`. */
export const CALENDAR_MAX_MINUTES = 30;
export const DISK_WARN_PERCENT = 85;
/** Der Status-Cron läuft täglich; älter als das heißt: Cron läuft nicht. */
export const HOST_MAX_HOURS = 26;
/** Punkte, die die App selbst (und aktueller) prüft – aus der Datei vom Pi ausgeblendet. */
const LIVE_LABELS = new Set(['App', 'Datenbank', 'Kalender', 'Anhänge', 'Speicher', 'Push']);
/** Wie `ATTACHMENTS_WARN_MB` in `scripts/status.sh`: Warnung ab 1 GB (Höchstgrenze 2 GB). */
export const ATTACHMENTS_WARN_BYTES = 1024 * 1024 * 1024;
/** Obergrenzen beim Lesen der Datei vom Pi (sie liegt außerhalb der App). */
const MAX_ITEMS = 30;
const MAX_LABEL = 40;
const MAX_TEXT = 300;
const MAX_FILE_BYTES = 64 * 1024;
const LEVELS: readonly StatusLevel[] = ['ok', 'warn', 'info'];

const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });

/** Bytes lesbar, z. B. „12,3 MB“. */
export function formatBytes(bytes: number): string {
	const units = ['Byte', 'KB', 'MB', 'GB', 'TB'];
	let value = bytes;
	let unit = 0;
	while (value >= 1024 && unit < units.length - 1) {
		value /= 1024;
		unit++;
	}
	return `${number.format(unit === 0 ? value : Math.round(value * 10) / 10)} ${units[unit]}`;
}

/** Die App selbst: läuft (sonst gäbe es die Seite nicht), seit wann, wie viel Speicher. */
export function appItem(startedAt: number, rssBytes: number, nodeVersion: string): StatusItem {
	return {
		label: 'App',
		level: 'ok',
		text: `läuft seit ${formatTimestamp(startedAt)} Uhr · Node ${nodeVersion.replace(/^v/, '')} · ${formatBytes(rssBytes)} Arbeitsspeicher`
	};
}

/** Größe der Datenbank samt WAL-Datei; null = nicht lesbar. */
export function databaseItem(bytes: number | null): StatusItem {
	return bytes === null
		? { label: 'Datenbank', level: 'warn', text: 'Datei nicht lesbar' }
		: { label: 'Datenbank', level: 'ok', text: formatBytes(bytes) };
}

/** Kalender-Abgleich wie in `status.sh`: Fehler oder älter als 30 Minuten → Warnung. */
export function calendarItem(status: CalendarStatus, now: number): StatusItem {
	const label = 'Kalender';
	if (!status.configured) return { label, level: 'info', text: 'nicht eingerichtet' };
	if (status.lastError) return { label, level: 'warn', text: `Fehler: ${status.lastError}` };
	if (status.lastSyncAt === null) return { label, level: 'warn', text: 'noch nie abgeglichen' };
	const minutes = Math.floor((now - status.lastSyncAt) / 60_000);
	const at = formatTimestamp(status.lastSyncAt);
	if (minutes > CALENDAR_MAX_MINUTES) {
		return { label, level: 'warn', text: `letzter Abgleich vor ${minutes} Minuten (${at} Uhr)` };
	}
	return { label, level: 'ok', text: `abgeglichen ${at} Uhr` };
}

/** Fotos an Todos und Terminen (Issue #67): Anzahl und Platz laut Datenbank. */
export function attachmentsItem(usage: { count: number; bytes: number }): StatusItem {
	const label = 'Anhänge';
	if (usage.count === 0) return { label, level: 'info', text: 'noch keine' };
	const text = `${usage.count === 1 ? '1 Foto' : `${usage.count} Fotos`}, ${formatBytes(usage.bytes)} von ${formatBytes(MAX_TOTAL_BYTES)}`;
	if (usage.bytes >= ATTACHMENTS_WARN_BYTES) {
		return {
			label,
			level: 'warn',
			text: `${text} – Frist unter Einstellungen → Anhänge verkürzen?`
		};
	}
	return { label, level: 'ok', text };
}

/** Push-Benachrichtigungen (Issue #234): angemeldete Geräte; Warnung, wenn der Versand scheitert. */
export function pushItem({ devices, failing }: { devices: number; failing: number }): StatusItem {
	const label = 'Push';
	if (devices === 0) return { label, level: 'info', text: 'auf keinem Gerät eingeschaltet' };
	const text = devices === 1 ? '1 Gerät' : `${devices} Geräte`;
	if (failing > 0) {
		return {
			label,
			level: 'warn',
			text: `${text}, letzter Versand an ${failing} fehlgeschlagen – Internet des Pi und Logs ([push]) prüfen`
		};
	}
	return { label, level: 'ok', text };
}

export interface DiskStats {
	blocks: number;
	bfree: number;
	bavail: number;
	bsize: number;
}

/** Belegter Platz im Datenordner, gerechnet wie `df` (ohne die für root reservierten Blöcke). */
export function diskItem(stats: DiskStats | null): StatusItem {
	const label = 'Speicher';
	if (!stats) return { label, level: 'warn', text: 'nicht prüfbar' };
	const used = stats.blocks - stats.bfree;
	const total = used + stats.bavail;
	const percent = total > 0 ? Math.ceil((used / total) * 100) : 0;
	const free = formatBytes(stats.bavail * stats.bsize);
	if (percent >= DISK_WARN_PERCENT) {
		return {
			label,
			level: 'warn',
			text: `${percent} % belegt, ${free} frei – docker system prune, alte Sicherungen in backups/`
		};
	}
	return { label, level: 'ok', text: `${percent} % belegt, ${free} frei` };
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseItem(value: unknown): StatusItem | null {
	if (!isRecord(value)) return null;
	const { label, level, text } = value;
	if (typeof label !== 'string' || typeof text !== 'string') return null;
	if (!LEVELS.includes(level as StatusLevel)) return null;
	if (!label.trim() || label.length > MAX_LABEL) return null;
	return { label, level: level as StatusLevel, text: text.slice(0, MAX_TEXT) };
}

/**
 * Liest die Datei von `scripts/status.sh` (Inhalt oder null, wenn es sie nicht gibt).
 * Die Datei wird streng geprüft; Ungültiges fällt weg, statt die Seite zu stören.
 */
export function parseHostStatus(raw: string | null, now: number): HostStatus {
	const label = 'Stand vom Pi';
	if (raw === null) {
		return {
			checkedAt: null,
			items: [],
			notice: {
				label,
				level: 'info',
				text: 'noch keine Daten – auf dem Pi scripts/status.sh ausführen und den täglichen Cron einrichten'
			}
		};
	}
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch {
		data = null;
	}
	if (!isRecord(data) || typeof data.checkedAt !== 'number' || !Array.isArray(data.items)) {
		return {
			checkedAt: null,
			items: [],
			notice: {
				label,
				level: 'warn',
				text: `${HOST_STATUS_FILE} ist unlesbar – scripts/status.sh erneut ausführen`
			}
		};
	}
	// status.sh schreibt Sekunden (date +%s).
	const checkedAt = data.checkedAt * 1000;
	const items = data.items
		.slice(0, MAX_ITEMS)
		.map(parseItem)
		.filter((item): item is StatusItem => item !== null && !LIVE_LABELS.has(item.label));
	const hours = Math.floor((now - checkedAt) / 3_600_000);
	const notice: StatusItem | null =
		hours > HOST_MAX_HOURS
			? {
					label,
					level: 'warn',
					text: `seit ${hours} Stunden nicht aktualisiert – läuft der Status-Cron? (docs/setup.md)`
				}
			: null;
	return { checkedAt, items, notice };
}

export interface StatusSources {
	db: Db;
	/** Pfad der Datenbank (`DATABASE_URL`); daneben liegt die Datei vom Pi. */
	databasePath: string;
	now?: number;
	startedAt?: number;
	rssBytes?: number;
	nodeVersion?: string;
	readText?: (path: string) => string | null;
	fileSize?: (path: string) => number | null;
	diskStats?: (path: string) => DiskStats | null;
}

function readTextFile(path: string): string | null {
	try {
		if (statSync(path).size > MAX_FILE_BYTES) return '';
		return readFileSync(path, 'utf8');
	} catch {
		return null;
	}
}

function sizeOf(path: string): number | null {
	try {
		return statSync(path).size;
	} catch {
		return null;
	}
}

function statfs(path: string): DiskStats | null {
	try {
		return statfsSync(path);
	} catch {
		return null;
	}
}

/** Alle Punkte der Statusseite. Wirft nicht; was sich nicht prüfen lässt, wird zur Warnung. */
export function collectStatus(sources: StatusSources): AppStatus {
	const now = sources.now ?? Date.now();
	const readText = sources.readText ?? readTextFile;
	const fileSize = sources.fileSize ?? sizeOf;
	const diskStats = sources.diskStats ?? statfs;
	const dir = dirname(sources.databasePath);

	const dbSize = fileSize(sources.databasePath);
	const items = [
		appItem(
			sources.startedAt ?? now - process.uptime() * 1000,
			sources.rssBytes ?? process.memoryUsage.rss(),
			sources.nodeVersion ?? process.version
		),
		databaseItem(dbSize === null ? null : dbSize + (fileSize(`${sources.databasePath}-wal`) ?? 0)),
		calendarItem(getCalendarStatus(sources.db), now),
		attachmentsItem(attachmentUsage(sources.db)),
		diskItem(diskStats(dir)),
		pushItem(pushUsage(sources.db, new Date(now)))
	];
	const host = parseHostStatus(readText(join(dir, HOST_STATUS_FILE)), now);
	return { items, host, warnings: warningItems({ items, host }).length };
}

/** Alle Punkte, die Aufmerksamkeit brauchen – von der App, vom Pi und zum Stand der Datei. */
export function warningItems({ items, host }: Pick<AppStatus, 'items' | 'host'>): StatusItem[] {
	const all = [...items, ...host.items, ...(host.notice ? [host.notice] : [])];
	return all.filter((item) => item.level === 'warn');
}
