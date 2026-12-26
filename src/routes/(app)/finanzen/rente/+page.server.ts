import { db } from '#lib/server/db/index.ts';
import { loadRetirement, lowerReturnEffect } from '#lib/server/finance/index.ts';
import { addMonths } from '#lib/finance/months.ts';
import { inPrices, verdict } from '#lib/finance/retirement.ts';
import { requireFinance } from '../shared.server.ts';
import type { PageServerLoad } from './$types';

/**
 * Rente (Issue #153, Stufe 1): Saldo, wenn alle in Rente sind, Zeitplan und Wege zu Bedarf,
 * Einnahmen und Einstellungen. `?preise=jahr` zeigt Euro des Rentenjahres statt heutiger
 * Kaufkraft (M-2).
 */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const v = loadRetirement(db);
	if (!v) return { result: null };
	const nominal = event.url.searchParams.get('preise') === 'jahr';
	const { main } = v;
	const price = (cents: number) =>
		inPrices(cents, main.from, v.now, v.settings.inflationMilliPct, nominal);
	const saldo = main.saldoCents ?? 0;
	return {
		result: {
			nominal,
			from: main.from,
			persons: v.persons.map((p) => p.name),
			saldo: verdict(price(saldo)),
			needCents: price(main.needCents),
			incomeCents: price(main.incomeCents),
			incomes: main.incomes.map((i) => ({ ...i, netCents: price(i.netCents) })),
			effect: verdict(price(lowerReturnEffect(db, v))).roundedCents,
			before: v.first > v.now ? addMonths(v.first, -1) : null,
			phases: v.phases.map((p, i) => {
				const known = new Set(v.phases[i - 1]?.incomes.map((x) => x.id));
				const still = new Set(p.incomes.map((x) => x.id));
				return {
					from: p.from,
					to: p.to,
					kind: p.kind,
					retired: p.retired,
					working: p.working,
					savingCents: p.savingCents,
					needCents: p.needCents,
					needBefore: v.phases[i - 1]?.needCents ?? null,
					added: i ? p.incomes.filter((x) => !known.has(x.id)).map((x) => x.label) : [],
					ended: (v.phases[i - 1]?.incomes ?? [])
						.filter((x) => !still.has(x.id))
						.map((x) => x.label),
					saldo: p.saldoCents === null ? null : verdict(p.saldoCents)
				};
			}),
			open: v.lines.filter((l) => l.state === 'open').length,
			kept: v.lines.filter((l) => l.state === 'keep').length,
			added: v.extras.length + v.settingCosts.length,
			pensions: v.incomes.length,
			accounts: v.assets.filter((a) => a.included).length
		}
	};
};
