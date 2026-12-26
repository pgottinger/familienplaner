/**
 * Gemeinsames der Seiten zur Rente (Issue #153): gerechnete Sicht oder Weiterleitung zur
 * Einrichtung, Eltern als Personen der Rechnung und Formularwerte einer Einnahme.
 */
import { redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { listPersons } from '#lib/server/auth/index.ts';
import {
	DEFAULT_TAX,
	loadRetirement,
	type IncomeValues,
	type RetirementIncomeRow,
	type RetirementView
} from '#lib/server/finance/index.ts';
import { euroInput } from '#lib/finance/money.ts';

/** Sicht der Rente; ohne Einstellungen zuerst dorthin. */
export function viewOrSetup(): RetirementView {
	const view = loadRetirement(db);
	if (!view) redirect(303, '/finanzen/rente/einstellungen');
	return view;
}

export function parents(): { id: string; name: string }[] {
	return listPersons(db)
		.filter((p) => p.role === 'parent')
		.map((p) => ({ id: p.id, name: p.name }));
}

/** 2500 mit 3 Stellen → „2,5“, 2000 → „2“. */
export function pctText(value: number, decimals: 2 | 3): string {
	return String(value / 10 ** decimals).replace('.', ',');
}

export function incomeValues(r: RetirementIncomeRow): IncomeValues {
	return {
		personId: r.personId,
		kind: r.kind,
		name: r.name,
		amount: euroInput(r.amountCents),
		reached: r.reachedCents === null ? '' : euroInput(r.reachedCents),
		statedOn: r.statedOn ?? '',
		valueBasis: r.valueBasis,
		payout: r.payout,
		fromMonth: r.fromMonth ?? '',
		growth: pctText(r.growthMilliPct, 3),
		tax: r.tax ?? DEFAULT_TAX[r.kind],
		note: r.note
	};
}
