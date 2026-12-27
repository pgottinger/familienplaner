import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	depositInflows,
	lastClosedMonth,
	latestEntryMonth,
	loadSavings,
	parseBalanceForm,
	saveBalances
} from '#lib/server/finance/index.ts';
import { euroInput } from '#lib/finance/money.ts';
import { addMonths, isMonth, MIN_YEAR } from '#lib/finance/months.ts';
import { sectionAt, targetAt, targetCurve } from '#lib/finance/savings.ts';
import { maskHas } from '#lib/finance/months.ts';
import { notifyFinance, requireFinance } from '../../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

/**
 * Stände eintragen (US-9, Bild 7): alle aktiven Konten eines Monats auf einer Seite, ein
 * Speichern für alles. Standard ist der Vormonat (Stichtag Monatsletzter), `?monat=` wählt;
 * den laufenden Monat erst ab dem 25. (E2).
 */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const now = new Date();
	const latest = latestEntryMonth(now);
	const requested = event.url.searchParams.get('monat');
	const month =
		requested && isMonth(requested) && requested <= latest && requested >= `${MIN_YEAR}-01`
			? requested
			: lastClosedMonth(now);
	const deposits = depositInflows(db, month);
	const savings = loadSavings(db, now).filter((s) => !s.account.archivedAt);
	return {
		month,
		previousMonth: addMonths(month, -1),
		nextMonth: month < latest ? addMonths(month, 1) : null,
		rows: savings.map((s) => {
			const b = s.balances.find((x) => x.month === month);
			const prev = s.balances.find((x) => x.month === addMonths(month, -1));
			const section = sectionAt(s.sections, month);
			const due = !!section && maskHas(section.rateMonths, Number(month.slice(5, 7)) - 1);
			// Rate des Sparplans und Einmalzahlungen des Monats.
			const rate =
				(due ? section.rateCents : 0) + (deposits.get(s.account.id)?.get(month) ?? 0) || null;
			return {
				id: s.account.id,
				name: s.account.name,
				previous: prev?.balanceCents ?? null,
				soll: section ? targetAt(targetCurve(s.sections, month, s.inflows), month) : null,
				hasPlan: s.sections.length > 0,
				updated: b && { by: b.updatedByName, at: b.updatedAt },
				values: {
					accountId: s.account.id,
					balance: b ? euroInput(b.balanceCents) : '',
					// „davon eingezahlt“ vorbelegt mit Rate und Einmalzahlungen (E-11).
					contribution:
						b?.contributionCents != null
							? euroInput(b.contributionCents)
							: !b && rate
								? euroInput(rate)
								: '',
					comment: b?.comment ?? '',
					loaded: b ? String(b.updatedAt.getTime()) : '',
					suggested: !b && rate ? euroInput(rate) : ''
				}
			};
		})
	};
};

export const actions: Actions = {
	default: async (event) => {
		const actor = requireFinance(event);
		const form = await event.request.formData();
		const accountIds = loadSavings(db)
			.filter((s) => !s.account.archivedAt)
			.map((s) => s.account.id);
		const { month, values, rows, errors } = parseBalanceForm(form, accountIds);
		if (!rows) return fail(400, { month, values, errors });
		const result = saveBalances(db, month, rows, actor);
		if (!result.ok) {
			// Konflikt (Review S-M1): In den betroffenen Zeilen die eigene Eingabe verwerfen, damit
			// dort der neue Stand der anderen Person steht und ein zweites Speichern ihn nicht still
			// überschreibt. Die verworfene Eingabe steht im Hinweis an der Zeile.
			const conflicts = result.conflicts ?? [];
			const errors: Record<string, string> = { form: result.error };
			for (const id of conflicts) {
				const mine = values.find((v) => v.accountId === id)?.balance ?? '';
				errors[`balance-${id}`] =
					`Inzwischen geändert, hier steht jetzt der neue Stand. Deine Eingabe war „${mine}“.`;
			}
			return fail(409, {
				month,
				values: values.filter((v) => !conflicts.includes(v.accountId)),
				conflicts,
				errors
			});
		}
		if (result.saved) notifyFinance();
		return { month, saved: result.saved };
	}
};
