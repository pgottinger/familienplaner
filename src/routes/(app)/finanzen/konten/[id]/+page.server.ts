import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	accountWithdrawal,
	deleteBalance,
	getAccount,
	lastClosedMonth,
	listDeposits,
	loadAccountSavings,
	loadPensionView,
	loadRetirement,
	restoreBalance,
	taxSettingsOf,
	withdrawalAssumptions
} from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import { ACCOUNT_KIND_LABELS } from '#lib/finance/accounts.ts';
import { nextDeposit } from '#lib/finance/deposits.ts';
import { addMonths, isMonth, monthOfDate } from '#lib/finance/months.ts';
import { vlPhase, vlPhaseText } from '#lib/finance/vl.ts';
import { toWithdrawalBasis } from '#lib/finance/withdrawal.ts';
import {
	formatReturns,
	RHYTHM_LABELS,
	rhythmOf,
	sectionAt,
	targetAt,
	type TargetPoint
} from '#lib/finance/savings.ts';
import {
	deletedToast,
	formId,
	notifyFinance,
	ownerOptions,
	requireFinance
} from '../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

function account(id: string) {
	const a = isUuid(id) ? getAccount(db, id) : null;
	if (!a) error(404, 'Konto nicht gefunden');
	return a;
}

/** Kontoseite (US-10, Bild 6): Beschreibung, Soll/Ist, Verlauf und Monatsliste. */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const a = account(event.params.id);
	const now = new Date();
	const s = loadAccountSavings(db, a, now);
	// Umschalter „mit/ohne Steuern“ als Link (?ohne-steuern), nur bei Depots mit Sparplan (ohne
	// JS bedienbar); Standard ist „mit Steuern“ (Issue #156).
	const tax = s.sections.length ? taxSettingsOf(a) : null;
	const withTax = !!tax && !event.url.searchParams.has('ohne-steuern');
	/** Sicht fürs Diagramm: Soll, Ziel und Prognose ggf. nach Steuern; Ist bleibt der Stand. */
	const c = withTax ? loadAccountSavings(db, a, now, true) : s;
	const thisMonth = monthOfDate(now);
	/** Wert einer Fortschreibung im Monat; im Monat des Stands der Stand selbst (Anschluss). */
	const line = (curve: TargetPoint[], month: string) =>
		curve.find((p) => p.month === month)?.cents ??
		(curve.length && s.latest?.month === month ? s.latest.balanceCents : null);
	const upcoming = listDeposits(db, a.id)
		.flatMap((d) => {
			const month = nextDeposit(d, thisMonth);
			return month ? [{ month, cents: d.amountCents }] : [];
		})
		.sort((x, y) => x.month.localeCompare(y.month));
	const owner = a.ownerPersonId
		? (ownerOptions().find((p) => p.id === a.ownerPersonId)?.name ?? '')
		: 'gemeinsam';
	const latestMonth = s.history.at(-1)?.month ?? null;
	// Altersvorsorge (Stufe 4): Vertrag und erwartete Zulage des laufenden Beitragsjahres.
	const pension = a.kind === 'pension' ? loadPensionView(db, a.id, now) : null;
	const pensionYear = pension?.years.find((y) => y.year === pension.currentYear) ?? null;
	const current = latestMonth ? sectionAt(s.sections, latestMonth) : null;
	// Entnahmeplan (Issue #156): undefined = kein Depot mit Sparplan, null = ohne Ende der Sparphase.
	// Grundlage als Link (?entnahme=bisher|soll), Standard: ab Stand mit angenommener Rendite.
	const withdrawal = accountWithdrawal(
		s,
		now,
		withdrawalAssumptions(db),
		toWithdrawalBasis(event.url.searchParams.get('entnahme'))
	);
	// Dasselbe Depot in der Rente: gleiche Rechnung, aber eigener Beginn, Dauer und Notgroschen.
	const retirement = withdrawal ? loadRetirement(db, now) : null;
	const draw = retirement?.draws.find((d) => d.id === a.id);
	return {
		deleted: deletedToast(event, 'balance', a.id),
		account: {
			id: a.id,
			name: a.name,
			subtitle: [ACCOUNT_KIND_LABELS[a.kind], a.bank, owner].filter(Boolean).join(' · '),
			powerOfAttorney: a.powerOfAttorney,
			description: a.description,
			archived: !!a.archivedAt,
			pension: a.kind === 'pension'
		},
		pension: pension && {
			model: pension.model?.name ?? null,
			year: pension.currentYear,
			expectedCents: pensionYear?.expectedCents ?? null,
			state: pensionYear?.stateCents !== null && pensionYear?.stateCents !== undefined
		},
		latest: s.latest && {
			date: s.latest.date,
			cents: s.latest.balanceCents,
			soll: s.sollAtLatest,
			deviation: s.deviation
		},
		plan: current && {
			rateCents: current.rateCents,
			rhythm: RHYTHM_LABELS[rhythmOf(current.rateMonths, current.fromMonth)],
			returnMilliPct: current.returnMilliPct,
			fromMonth: current.fromMonth,
			sections: s.sectionCount
		},
		/** Nächste Einmalzahlung ab dem laufenden Monat und wie viele weitere Einträge noch zahlen. */
		deposits: upcoming.length ? { ...upcoming[0], more: upcoming.length - 1 } : null,
		/** Vermögenswirksame Leistungen (Issue #175): undefined = andere Art, null = ohne Beginn. */
		vl:
			a.kind === 'vl'
				? s.vl && {
						phase: vlPhase(s.vl, thisMonth),
						text: vlPhaseText(s.vl, thisMonth),
						start: s.vl.start,
						lastRate: addMonths(s.vl.restFrom, -1),
						restFrom: s.vl.restFrom,
						restTo: addMonths(s.vl.availableFrom, -1),
						availableFrom: s.vl.availableFrom
					}
				: undefined,
		target: s.target,
		chartTarget: c.target,
		tax: tax && {
			on: withTax,
			allowanceCents: tax.allowanceCents,
			partialExemptionBp: tax.partialExemptionBp,
			churchTaxBp: tax.churchTaxBp,
			/** Summe der Steuern laut Rechnung bis zum Ende des Diagramms. */
			totalCents: [...c.curve, ...c.forecast].reduce((sum, p) => sum + p.tax, 0),
			until: c.forecast.at(-1)?.month ?? c.history.at(-1)?.month ?? null
		},
		/** Bis hierher zählt „erreicht“, danach „voraussichtlich“ (Prognose, F-K6). */
		until: lastClosedMonth(now),
		hasSections: s.sections.length > 0,
		// Neueste Monate zuerst; Lücken bleiben als eigene Zeile stehen (US-10).
		months: s.history
			.map((h) => ({
				month: h.month,
				date: h.entry?.date ?? null,
				cents: h.entry?.balanceCents ?? null,
				contribution: h.entry?.contributionCents ?? null,
				comment: h.entry?.comment ?? '',
				change: h.change,
				valueChange: h.valueChange,
				soll: h.soll,
				deviation: h.deviation
			}))
			.reverse(),
		// Verlauf, danach die Prognose aus dem Sparplan (nur Soll); vom neuesten Stand aus die
		// Fortschreibungen mit angenommener und bisheriger Rendite (beginnen am Stand).
		chart: [
			...s.history.map((h, i) => ({
				month: h.month,
				date: h.entry?.date ?? null,
				ist: h.entry?.balanceCents ?? null,
				soll: c.history[i]?.soll ?? null,
				forecast: false
			})),
			...c.forecast.map((p) => ({
				month: p.month,
				date: null,
				ist: null,
				soll: p.cents,
				forecast: true
			}))
		].map((p) => ({
			...p,
			proj: line(c.projection, p.month),
			hist: c.historic ? line(c.historic.curve, p.month) : null
		})),
		/** Soll und Ist im laufenden Kalendermonat (über dem Diagramm). */
		now: {
			month: thisMonth,
			/** Stichtag des Stands in diesem Monat; das Soll gilt für denselben Tag. */
			date: s.balances.find((b) => b.month === thisMonth)?.date ?? null,
			soll: c.history.find((h) => h.month === thisMonth)?.soll ?? targetAt(c.forecast, thisMonth),
			ist: s.balances.find((b) => b.month === thisMonth)?.balanceCents ?? null
		},
		/** Renditen für die Legende und die Werte beim Antippen. */
		returns: {
			plan: s.sections.length ? formatReturns(s.sections) : null,
			historic: c.historic?.returnMilliPct ?? null
		},
		withdrawal,
		retirementDraw:
			retirement && draw
				? {
						from: retirement.drawFrom,
						until: retirement.settings.consume ? retirement.consumeUntil : null,
						drawCents: draw.drawCents,
						reserveCents: draw.reserveCents
					}
				: null,
		/** Werte am Ende des Diagramms je Linie. */
		ends: {
			month: c.forecast.at(-1)?.month ?? null,
			soll: c.forecast.at(-1)?.cents ?? null,
			proj: c.projection.at(-1)?.cents ?? null,
			hist: c.historic?.curve.at(-1)?.cents ?? null
		}
	};
};

export const actions: Actions = {
	/** Stand sofort löschen, mit „Rückgängig“ (US-21). Kommt von der Seite des Monats. */
	deleteBalance: async (event) => {
		const actor = requireFinance(event);
		const a = account(event.params.id);
		const form = await event.request.formData();
		const month = formId(form, 'month');
		const loaded = Number(formId(form, 'loaded') ?? '');
		if (!month || !isMonth(month)) return fail(400, { balanceError: 'Monat nicht gefunden.' });
		const result = deleteBalance(
			db,
			a.id,
			month,
			Number.isSafeInteger(loaded) && loaded > 0 ? loaded : null,
			actor
		);
		if (!result.ok) return fail(409, { balanceError: result.error });
		notifyFinance();
		redirect(303, `/finanzen/konten/${a.id}?geloescht=${result.token}`);
	},
	restoreBalance: async (event) => {
		const actor = requireFinance(event);
		const a = account(event.params.id);
		const token = formId(await event.request.formData(), 'token');
		if (!token || !isUuid(token)) {
			return fail(400, { balanceError: 'Wiederherstellen nicht möglich.' });
		}
		const result = restoreBalance(db, token, a.id, actor);
		if (!result.ok) return fail(409, { balanceError: result.error });
		notifyFinance();
		return { restored: true };
	}
};
