import { db } from '#lib/server/db/index.ts';
import { loadRetirementScenarios, type RetirementView } from '#lib/server/finance/index.ts';
import { addMonths } from '#lib/finance/months.ts';
import { inPrices, SCENARIOS, verdict } from '#lib/finance/retirement.ts';
import { requireFinance } from '../shared.server.ts';
import type { PageServerLoad } from './$types';

/** Auf 1.000 € gerundet: Mehr Genauigkeit gibt ein Vermögen in Jahrzehnten nicht her. */
const thousands = (cents: number) => Math.round(cents / 100_000) * 100_000;

/** „Verzehr, bis Anna 95 ist (2079)“ je Teil des Vermögens. */
function wealthPlan(v: RetirementView) {
	const youngest = [...v.persons].sort((a, b) => b.birthDate.localeCompare(a.birthDate))[0].name;
	const s = v.settings;
	return {
		youngest,
		assets: s.consume ? { age: s.consumeUntilAge, year: v.consumeUntil.slice(0, 4) } : null,
		pension: s.pensionConsume ? { age: s.pensionUntilAge, year: v.pensionUntil.slice(0, 4) } : null,
		hasAssets: v.draws.some((d) => d.group === 'assets'),
		hasPension: v.draws.some((d) => d.group === 'pension_account'),
		reserveCents: v.draws.reduce((sum, d) => sum + d.reserveCents, 0)
	};
}

/**
 * Rente (Issue #153): Saldo, wenn alle in Rente sind, Szenarien, Vermögensverlauf, Zeitplan und
 * Wege zu Bedarf, Einnahmen und Einstellungen. `?preise=jahr` zeigt Euro des Rentenjahres statt
 * heutiger Kaufkraft (M-2); `?alter=66&sparen=200` probiert etwas aus, ohne es zu speichern.
 */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const all = loadRetirementScenarios(db, new Date(), event.url.searchParams);
	if (!all) return { result: null };
	const v = all.middle;
	const nominal = event.url.searchParams.get('preise') === 'jahr';
	const { main } = v;
	const priceIn = (x: RetirementView, cents: number) =>
		inPrices(cents, x.main.from, x.now, x.settings.inflationMilliPct, nominal);
	const price = (cents: number) => priceIn(v, cents);
	const { whatIf, options } = all;
	return {
		result: {
			nominal,
			from: main.from,
			persons: v.persons.map((p) => p.name),
			saldo: verdict(price(main.saldoCents ?? 0)),
			needCents: price(main.needCents),
			incomeCents: price(main.incomeCents),
			incomes: main.incomes.map((i) => ({
				id: i.id,
				label: i.label,
				group: i.group,
				netCents: price(i.netCents)
			})),
			deductedCents: price(main.incomes.reduce((s, i) => s + i.grossCents - i.netCents, 0)),
			rulesYear: v.rules.fromYear,
			reform: v.settings.reform,
			scenarios: SCENARIOS.map((key) => {
				const x = all[key];
				return {
					key,
					saldo: verdict(priceIn(x, x.main.saldoCents ?? 0)),
					inflation: x.settings.inflationMilliPct,
					pensionGrowth: x.settings.pensionGrowthMilliPct,
					returnRange: x.returnRange,
					returnAfter: x.settings.returnAfterMilliPct
				};
			}),
			tryOut: {
				...options,
				extraEuro: whatIf.extraCents / 100,
				ageYears: whatIf.ageYears,
				// Der Vergleich gilt immer in heutiger Kaufkraft: Die Rentenjahre können verschieden sein.
				saldo: verdict(main.saldoCents ?? 0),
				plannedSaldo: verdict(all.planned.main.saldoCents ?? 0)
			},
			wealth: SCENARIOS.some((key) => all[key].wealth.some((p) => p.cents > 0))
				? {
						...wealthPlan(v),
						from: v.drawFrom,
						started: v.drawFrom === v.now,
						rows: v.wealth.map((p, i) => ({
							month: p.month,
							cautious: all.cautious.wealth[i].cents,
							middle: p.cents,
							optimistic: all.optimistic.wealth[i].cents
						})),
						marks: [...new Set(v.persons.map((p) => p.start))]
							.filter((month) => month > v.now)
							.sort()
							.map((month) => ({
								month,
								names: v.persons.filter((p) => p.start === month).map((p) => p.name)
							})),
						atStart: SCENARIOS.map((key) => ({
							key,
							cents: thousands(all[key].wealthCents),
							nominalCents: thousands(all[key].wealthNominalCents)
						}))
					}
				: null,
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
