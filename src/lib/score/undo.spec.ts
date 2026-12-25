import { describe, expect, it } from 'vitest';
import {
	clampClientTime,
	MAX_BACKDATE_DAYS,
	mayUndoFor,
	mayUndoInPage,
	reopenLock,
	reopenLockedHint
} from './undo.ts';

const NOW = new Date('2026-12-25T12:00:00Z');
const DAY = 864e5;

describe('Zurücknehmen fremder Erledigungen (TM-06)', () => {
	const kind = { id: 'tom', role: 'child' } as const;
	const eltern = { id: 'anna', role: 'parent' } as const;

	it.each([
		['die Person selbst', 'tom', kind, true],
		['ein Kind bei fremder Erledigung', 'mia', kind, false],
		['ein Elternteil bei fremder Erledigung', 'mia', eltern, true],
		['jeder, wenn niemand eingetragen ist', null, kind, true],
		['ein Admin (auch ohne Rolle Eltern)', 'mia', { id: 'ben', role: 'child', isAdmin: true }, true]
	] as const)('%s: %s', (_label, owner, actor, expected) => {
		expect(mayUndoFor(owner, actor)).toBe(expected);
	});

	it('nur eine Personen-ID hat die Rechte eines Kindes', () => {
		expect(mayUndoFor('mia', 'tom')).toBe(false);
		expect(mayUndoFor('tom', 'tom')).toBe(true);
	});

	it('am Familiengerät sperrt die Seite nichts vorab, dort entscheidet der Server', () => {
		expect(mayUndoInPage('mia', { person: kind, device: { id: 'gerät' } })).toBe(true);
		expect(mayUndoInPage('mia', { person: kind, device: null })).toBe(false);
		expect(mayUndoInPage('mia', { person: eltern, device: null })).toBe(true);
	});

	it('reopenLock liefert den Hinweis nur, wenn der Knopf gesperrt ist', () => {
		const mia = { id: 'mia', name: 'Mia' };
		expect(reopenLock(mia, { person: kind, device: null })).toMatch(/nur Mia und Eltern/);
		expect(reopenLock(mia, { person: eltern, device: null })).toBeNull();
		expect(reopenLock(null, { person: kind, device: null })).toBeNull();
		expect(reopenLock(mia, { person: null, device: null })).toBeNull();
	});

	it('der Hinweis am gesperrten Knopf nennt die Person', () => {
		expect(reopenLockedHint('Ben')).toBe(
			'Erledigt von Ben – wieder öffnen können nur Ben und Eltern'
		);
		expect(reopenLockedHint(null)).toMatch(/Person selbst und Eltern/);
	});
});

describe('Zeitpunkte vom Gerät (TM-06)', () => {
	it('die Grenze liegt bei 14 Tagen', () => {
		expect(MAX_BACKDATE_DAYS).toBe(14);
	});

	it('übernimmt Zeitpunkte innerhalb der letzten 14 Tage unverändert', () => {
		const at = NOW.getTime() - 3 * DAY;
		expect(clampClientTime(at, NOW)).toEqual(new Date(at));
		expect(clampClientTime(NOW.getTime() - 14 * DAY, NOW)).toEqual(
			new Date('2026-12-11T12:00:00Z')
		);
	});

	it('setzt ältere Zeitpunkte auf die Grenze', () => {
		expect(clampClientTime(Date.UTC(2020, 0, 1), NOW)).toEqual(new Date('2026-12-11T12:00:00Z'));
	});

	it('setzt Zeitpunkte aus der Zukunft auf jetzt', () => {
		expect(clampClientTime(NOW.getTime() + DAY, NOW)).toEqual(NOW);
	});
});
