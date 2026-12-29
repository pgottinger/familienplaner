import { db } from '#lib/server/db/index.ts';
import {
	listAccounts,
	listCategories,
	listItems,
	listVersions,
	buildPlanView
} from '#lib/server/finance/index.ts';
import { formatEuro } from '#lib/finance/money.ts';
import { accountChange } from '#lib/finance/plan-list.ts';
import { changesByKind, compare } from '#lib/finance/plan.ts';
import { requireFinance } from '../../shared.server.ts';
import type { PageServerLoad } from './$types';

/**
 * Versionen (US-7, Bild 4): Zeitraum und Zustand je Version, dazu der Vergleich einer
 * Version mit ihrer Vorversion (`?vergleich=<id>`, sonst die neueste).
 */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const versions = listVersions(db);
	const chosen =
		versions.find((v) => v.id === event.url.searchParams.get('vergleich')) ?? versions[0];
	const previous = chosen && versions.find((v) => v.validFrom < chosen.validFrom);
	let comparison = null;
	if (chosen && previous) {
		const accounts = listAccounts(db);
		const categories = listCategories(db);
		const nameOf = (id: string) => accounts.find((a) => a.id === id)?.name ?? '';
		const now = new Date();
		const after = buildPlanView(chosen, listItems(db, chosen.id), accounts, categories, now);
		const before = buildPlanView(previous, listItems(db, previous.id), accounts, categories, now);
		const groups = changesByKind(
			compare(before.items, after.items, {
				before: { validFrom: previous.validFrom, validTo: previous.state.validTo },
				after: { validFrom: chosen.validFrom, validTo: chosen.state.validTo }
			})
		);
		comparison = {
			from: previous.name,
			to: chosen.name,
			toId: chosen.id,
			// Unterschiede nach Art: Einnahmen, Ausgaben, Umbuchungen.
			groups: groups.map((g) => ({
				kind: g.kind,
				changes: g.changes.map((c) => ({
					name: c.name,
					status: c.status,
					delta: c.delta,
					basis: c.basis,
					fields: c.fields,
					/** Konten vorher und jetzt, wenn sie sich geändert haben. */
					accounts: accountChange(c, nameOf, (cents) => formatEuro(cents)),
					/** Bisherige Art, wenn sie gewechselt hat. */
					oldKind: c.fields.includes('kind') ? (c.before?.kind ?? null) : null
				}))
			})),
			// Ganze Kaskade vorher/nachher (US-7): Einnahmen bis frei verfügbar.
			cascade: (
				['income', 'running', 'afterRunning', 'saving', 'afterSaving', 'other', 'free'] as const
			).map((key) => ({
				key,
				before: before.cascade ? before.cascade[key] : null,
				after: after.cascade ? after.cascade[key] : null
			})),
			// Bei mehreren Hauptkonten: frei verfügbar je Hauptkonto (E-21); null = in der
			// Version kein Hauptkonto.
			perAccount:
				before.mains.length > 1 || after.mains.length > 1
					? accounts
							.filter((a) => before.mains.includes(a) || after.mains.includes(a))
							.map((a) => ({
								id: a.id,
								name: a.name,
								before: before.cascade?.accounts.get(a.id)?.free ?? null,
								after: after.cascade?.accounts.get(a.id)?.free ?? null
							}))
					: []
		};
	}
	return {
		versions: versions.map((v) => ({
			id: v.id,
			name: v.name,
			validFrom: v.validFrom,
			validTo: v.state.validTo,
			status: v.state.status,
			locked: v.state.locked,
			itemCount: v.itemCount
		})),
		comparison
	};
};
