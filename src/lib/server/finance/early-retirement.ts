/**
 * Früher in Rente (Issue #153, Stufe 3): Rentenalter 63 bis 68 im Vergleich und „früher aufhören,
 * Rente erst später“. Rechnet nur, speichert nichts.
 */
import type { Db } from '../auth/db-type.ts';
import { monthOfDate } from '../../finance/months.ts';
import { monthAtAge, NO_WHAT_IF, type WhatIf } from '../../finance/retirement.ts';
import { ageLimits, monthlyAdjustment, REFORM_DRAFT } from '../../finance/retirement-rules.ts';
import { calculate, loadSource, type GapView, type PersonView } from './retirement-view.ts';

const COMPARE_AGES = [63, 64, 65, 66, 67, 68];
const PENSION_AGES = [63, 64, 65, 66, 67, 68, 69, 70];
const FIRST_STOP_AGE = 50;

export interface AgeRow {
	/** null = der Plan, wenn er kein gemeinsames volles Jahr ist. */
	age: number | null;
	planned: boolean;
	middleCents: number;
	cautiousCents: number;
	/** Abschlag oder Zuschlag je Person als Anteil. */
	adjustments: { name: string; value: number }[];
	/** Für diese Personen ist die Rente so früh noch nicht möglich. */
	tooEarly: { name: string; earliestYears: number; draft: boolean }[];
}

export interface EarlyRetirement {
	/** Wer noch nicht in Rente ist. */
	working: { id: string; name: string }[];
	/** Gewählte Person; null = alle, die noch nicht in Rente sind. */
	personId: string | null;
	rows: AgeRow[];
	/** Abschlag je Monat (Anteil) und Regelaltersgrenze in Monaten der gewählten Personen. */
	cuts: number[];
	standardMonths: number[];
	stopAges: number[];
	pensionAges: number[];
	stop: number | null;
	pension: number | null;
	/** null, wenn die Auswahl nicht zusammenpasst. */
	gap: (GapView & { saldoCents: number }) | null;
	reform: boolean;
	rulesYear: number;
}

/** `?wer=<Person>&aufhoeren=65&rente=67`; Unbekanntes zählt als nicht angegeben. */
export function loadEarlyRetirement(
	db: Db,
	date = new Date(),
	params = new URLSearchParams()
): EarlyRetirement | null {
	const source = loadSource(db, date);
	if (!source) return null;
	const now = monthOfDate(date);
	const { rules, fromYear } = source.ruleVersion;
	const { reform } = source.settings;
	const planned = calculate(source, 'middle', NO_WHAT_IF);
	const working = planned.persons.filter((p) => p.start > now);
	const wanted = working.find((p) => p.personId === params.get('wer'));
	const personId = working.length > 1 && wanted ? wanted.personId : null;
	const chosen = working.filter((p) => personId === null || p.personId === personId);
	const ahead = (age: number) => chosen.every((p) => monthAtAge(p.birthDate, age * 12) > now);
	const usable = (ages: number[]) => (chosen.length ? ages.filter(ahead) : []);

	const same = chosen.every((p) => p.retireAgeMonths === chosen[0].retireAgeMonths);
	const plannedMonths = chosen.length && same ? chosen[0].retireAgeMonths : null;
	const tooEarly = (persons: PersonView[]): AgeRow['tooEarly'] =>
		persons.flatMap((p) => {
			const draftOnly = p.limits.earliestMonths <= p.retireAgeMonths;
			const limit = draftOnly ? ageLimits(p.birthDate, rules, true) : p.limits;
			if (p.retireAgeMonths >= limit.earliestMonths) return [];
			const earliestYears = limit.earliestMonths / 12;
			return [
				{
					name: p.name,
					earliestYears,
					draft: draftOnly || (reform && earliestYears === REFORM_DRAFT.earliestAgeYears)
				}
			];
		});
	const row = (age: number | null): AgeRow => {
		const whatIf: WhatIf = { ...NO_WHAT_IF, personId, ageYears: age };
		const middle = calculate(source, 'middle', whatIf);
		const persons = middle.persons.filter((p) => chosen.some((c) => c.personId === p.personId));
		return {
			age,
			planned: age === null || age * 12 === plannedMonths,
			middleCents: middle.main.saldoCents ?? 0,
			cautiousCents: calculate(source, 'cautious', whatIf).main.saldoCents ?? 0,
			adjustments: persons.map((p) => ({ name: p.name, value: p.adjustment })),
			tooEarly: tooEarly(persons)
		};
	};
	const rows = usable(COMPARE_AGES).map(row);
	if (chosen.length && !rows.some((r) => r.planned)) rows.unshift(row(null));

	// Früher aufhören: vorbelegt zwei Jahre vor dem geplanten Beginn
	const pensionAges = usable(PENSION_AGES);
	const lastPension = pensionAges.at(-1) ?? 0;
	const stopAges = usable(
		Array.from({ length: Math.max(0, lastPension - FIRST_STOP_AGE) }, (_, i) => FIRST_STOP_AGE + i)
	);
	const pick = (key: string, ages: number[], fallback: number): number | null => {
		const age = Number(params.get(key));
		if (ages.includes(age)) return age;
		return ages.length ? Math.max(ages[0], Math.min(ages[ages.length - 1], fallback)) : null;
	};
	const around = Math.round(Math.max(0, ...chosen.map((p) => p.retireAgeMonths)) / 12);
	const pension = pick('rente', pensionAges, around);
	const stop = pick('aufhoeren', stopAges, (pension ?? 0) - 2);
	const tried =
		stop !== null && pension !== null && stop < pension
			? calculate(source, 'middle', {
					...NO_WHAT_IF,
					personId,
					ageYears: pension,
					stopYears: stop
				})
			: null;
	return {
		working: working.map((p) => ({ id: p.personId, name: p.name })),
		personId,
		rows,
		cuts: [
			...new Set(
				chosen.map((p) => monthlyAdjustment(p.birthDate, p.standardMonth, rules, reform).cut)
			)
		].sort(),
		standardMonths: [...new Set(chosen.map((p) => p.limits.standardMonths))].sort((a, b) => a - b),
		stopAges,
		pensionAges,
		stop,
		pension,
		gap: tried?.gap ? { ...tried.gap, saldoCents: tried.main.saldoCents ?? 0 } : null,
		reform,
		rulesYear: fromYear
	};
}
