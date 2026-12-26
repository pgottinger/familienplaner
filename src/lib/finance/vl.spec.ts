import { describe, expect, it } from 'vitest';
import { ALL_MONTHS } from './months.ts';
import { targetCurve, type SavingsSection } from './savings.ts';
import { vlDates, vlPhase, vlPhaseText, vlSections } from './vl.ts';

/** Issue #175: sechs Jahre sparen, ein Jahr Ruhezeit, dann auszahlbar. */
const section = (fromMonth: string, extra: Partial<SavingsSection> = {}) => ({
	id: `ab-${fromMonth}`,
	fromMonth,
	startCents: null,
	rateCents: 4000,
	rateMonths: ALL_MONTHS,
	returnMilliPct: 0,
	targetCents: null,
	targetMonth: null,
	...extra
});
const none = { startMonth: null, availableFrom: null };
const dates = vlDates({ ...none, startMonth: '2024-04' }, [])!;

describe('Laufzeit eines VL-Vertrags', () => {
	it('sechs Jahre Raten, ein Jahr Ruhezeit, danach auszahlbar', () => {
		expect(dates).toEqual({ start: '2024-04', restFrom: '2030-04', availableFrom: '2031-04' });
	});

	it('ohne Vertragsbeginn zählt der früheste Abschnitt, ohne beides gibt es keine Laufzeit', () => {
		const sections = [section('2026-01'), section('2025-01')];
		expect(vlDates(none, sections)?.start).toBe('2025-01');
		expect(vlDates(none, [])).toBeNull();
	});

	it('eine Auszahlung laut Vertrag geht vor, aber nie vor das Ende der Sparphase', () => {
		const at = (availableFrom: string) =>
			vlDates({ startMonth: '2024-04', availableFrom }, [])!.availableFrom;
		expect(at('2031-01')).toBe('2031-01');
		expect(at('2028-01')).toBe('2030-04');
	});

	it('nennt die Phase an den Grenzen richtig', () => {
		const phases = ['2024-03', '2024-04', '2030-03', '2030-04', '2031-03', '2031-04'];
		expect(phases.map((m) => vlPhase(dates, m))).toEqual([
			'planned',
			'saving',
			'saving',
			'resting',
			'resting',
			'available'
		]);
		expect(['2024-01', '2026-12', '2030-12', '2032-01'].map((m) => vlPhaseText(dates, m))).toEqual([
			'beginnt 04/2024',
			'Sparphase bis 03/2030',
			'Ruhezeit bis 03/2031',
			'auszahlbar seit 04/2031'
		]);
	});
});

describe('Sparplan eines VL-Vertrags', () => {
	it('zahlt genau 72 Raten, danach wächst das Soll nur um die Rendite', () => {
		const out = vlSections([section('2024-04', { returnMilliPct: 6000 })], dates);
		const curve = targetCurve(out, '2031-03');
		expect(curve.filter((p) => p.rate > 0)).toHaveLength(72);
		expect(curve.at(-1)).toMatchObject({ month: '2031-03', rate: 0 });
		expect(curve.at(-1)!.interest).toBeGreaterThan(0);
		expect(out.at(-1)).toMatchObject({ fromMonth: '2030-04', targetMonth: '2031-03' });
	});

	it('Abschnitte in der Ruhezeit behalten ihre Rendite, aber nicht die Rate', () => {
		const later = section('2030-06', { returnMilliPct: 1000 });
		const out = vlSections([later, section('2024-04')], dates);
		expect(out.map((s) => [s.fromMonth, s.rateCents, s.returnMilliPct])).toEqual([
			['2024-04', 4000, 0],
			['2030-04', 0, 0],
			['2030-06', 0, 1000]
		]);
	});

	it('beginnt ein Abschnitt genau mit der Ruhezeit, kommt keiner dazu', () => {
		expect(vlSections([section('2024-04'), section('2030-04')], dates)).toHaveLength(2);
	});

	it('ein eigenes Ziel bleibt, ein leerer Sparplan bleibt leer', () => {
		const out = vlSections([section('2024-04', { targetCents: 300_000 })], dates);
		expect(out.filter((s) => s.targetMonth !== null)).toEqual([]);
		expect(vlSections([], dates)).toEqual([]);
	});
});
