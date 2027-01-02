import { describe, expect, it } from 'vitest';
import type { StatusItem } from '../status/index.ts';
import { REPEAT_MS, isDaytime, planWarnings, warningMessage } from './warnings.ts';

const NOW = Date.parse('2027-01-04T10:00:00Z');
const warn = (label: string, text = 'kaputt'): StatusItem => ({ label, level: 'warn', text });
const labels = (items: StatusItem[]) => items.map((w) => w.label);

describe('Welche Betriebswarnungen gemeldet werden', () => {
	it('meldet eine Warnung erst, wenn sie bei zwei Prüfungen nacheinander da ist', () => {
		const items = [warn('Backup')];
		expect(planWarnings(items, new Set(), {}, NOW).send).toEqual([]);
		expect(labels(planWarnings(items, new Set(['Backup']), {}, NOW).send)).toEqual(['Backup']);
	});

	it('wiederholt sie nicht täglich, erinnert aber nach einer Woche', () => {
		const plan = (age: number) =>
			planWarnings([warn('Backup')], new Set(['Backup']), { Backup: NOW - age }, NOW).send;
		expect(plan(REPEAT_MS - 1)).toEqual([]);
		expect(labels(plan(REPEAT_MS))).toEqual(['Backup']);
	});

	it('vergisst behobene Warnungen, damit sie beim nächsten Mal wieder gemeldet werden', () => {
		const plan = planWarnings([warn('Speicher')], new Set(), { Backup: 1, Speicher: 2 }, NOW);
		expect(plan.reported).toEqual({ Speicher: 2 });
	});

	it('meldet weder neue Commits auf main noch Fehler beim Push selbst', () => {
		const items = [warn('Updates'), warn('Push')];
		expect(planWarnings(items, new Set(['Updates', 'Push']), {}, NOW).send).toEqual([]);
	});

	it('kommt nur tagsüber', () => {
		expect(['07:59', '08:00', '20:59', '21:00'].map(isDaytime)).toEqual([false, true, true, false]);
	});
});

describe('Text der Betriebswarnung', () => {
	it('nennt eine Warnung mit ihrem Text, öffnet die Statusseite und ersetzt keine andere', () => {
		expect(warningMessage([warn('Backup', 'seit über 26 Stunden kein Lauf')])).toEqual({
			title: 'Warnung: Backup',
			body: 'seit über 26 Stunden kein Lauf',
			path: '/einstellungen/status'
		});
	});

	it('fasst mehrere zusammen und bleibt kurz genug für den Push-Dienst', () => {
		const message = warningMessage(
			Array.from({ length: 7 }, (_, i) => warn(`Punkt ${i}`, '😀'.repeat(300)))
		)!;
		expect(message.title).toBe('7 Betriebswarnungen');
		expect(message.body.split('\n')).toHaveLength(6);
		expect(message.body).toContain('und 2 weitere');
		expect(Buffer.byteLength(JSON.stringify(message))).toBeLessThan(3993 - 200);
	});

	it('entfällt ohne Warnungen', () => {
		expect(warningMessage([])).toBeNull();
	});
});
