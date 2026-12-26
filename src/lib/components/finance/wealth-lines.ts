import { SCENARIO_LABELS, type Scenario } from '#lib/finance/retirement.ts';

/** Farbe und Strichart je Szenario, gemeinsam für Diagramm und Tabelle (von oben nach unten). */
export const WEALTH_LINES: { key: Scenario; name: string; cls: string; dash: string }[] = [
	{
		key: 'optimistic',
		name: SCENARIO_LABELS.optimistic,
		cls: 'stroke-blue-700 dark:stroke-blue-500',
		dash: '6 3'
	},
	{ key: 'middle', name: SCENARIO_LABELS.middle, cls: 'stroke-teal-600', dash: '' },
	{
		key: 'cautious',
		name: SCENARIO_LABELS.cautious,
		cls: 'stroke-orange-700 dark:stroke-orange-600',
		dash: '2 3'
	}
];
