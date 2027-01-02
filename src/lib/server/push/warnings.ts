/**
 * Betriebswarnungen aufs Handy (Issue #61): Welche Warnungen der Statusseite sind jetzt eine
 * Nachricht wert? Reine Funktionen; Versand in `service.ts`.
 */
import type { PushMessage } from '../../push/message.ts';
import type { StatusItem } from '../status/index.ts';

/** Gemeldete Warnungen: Punkt der Statusseite → Zeitpunkt der letzten Nachricht (ms). */
export type Reported = Record<string, number>;

/**
 * Diese Punkte lösen keine Nachricht aus:
 * - „Updates“ warnt nach jedem Merge auf `main`. Das ist keine Störung; zu lange ohne
 *   Sicherheitsupdates meldet „Image“;
 * - „Push“ meldet, dass genau dieser Weg nicht geht.
 */
const SILENT = new Set(['Updates', 'Push']);

/** Bleibt eine Warnung bestehen, erinnert die App nach einer Woche noch einmal. */
export const REPEAT_MS = 7 * 24 * 60 * 60_000;
/** Nur tagsüber (Berlin), nachts kann ohnehin niemand etwas tun. */
const FROM = '08:00';
const TO = '21:00';

export const isDaytime = (time: string) => time >= FROM && time < TO;

/**
 * Was zu melden ist: neu oder seit einer Woche nicht erwähnt, und schon bei der vorigen Prüfung
 * da (`previous`) – ein einzelner Aussetzer, z. B. beim Kalender, zählt nicht. `reported` ohne
 * behobene Warnungen: Kommen sie wieder, sind sie neu.
 */
export function planWarnings(
	warnings: readonly StatusItem[],
	previous: ReadonlySet<string>,
	reported: Reported,
	now: number
): { send: StatusItem[]; reported: Reported } {
	const relevant = warnings.filter((w) => !SILENT.has(w.label));
	const open = new Set(relevant.map((w) => w.label));
	return {
		send: relevant.filter(
			({ label }) =>
				previous.has(label) && !(label in reported && now - reported[label] < REPEAT_MS)
		),
		reported: Object.fromEntries(Object.entries(reported).filter(([label]) => open.has(label)))
	};
}

const MAX_TEXT = 150;
const MAX_LINES = 5;

function short(text: string): string {
	const chars = [...text];
	return chars.length > MAX_TEXT ? `${chars.slice(0, MAX_TEXT - 1).join('')}…` : text;
}

export function warningMessage(items: readonly StatusItem[]): PushMessage | null {
	if (items.length === 0) return null;
	// Ohne `tag`: Eine neue Warnung soll eine ungelesene andere nicht ersetzen.
	const target = { path: '/einstellungen/status' };
	if (items.length === 1) {
		return { title: `Warnung: ${items[0].label}`, body: short(items[0].text), ...target };
	}
	const lines = items.slice(0, MAX_LINES).map((w) => `${w.label}: ${short(w.text)}`);
	if (items.length > MAX_LINES) lines.push(`und ${items.length - MAX_LINES} weitere`);
	return { title: `${items.length} Betriebswarnungen`, body: lines.join('\n'), ...target };
}
