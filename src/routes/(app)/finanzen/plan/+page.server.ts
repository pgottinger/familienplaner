import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	deleteItem,
	extendItem,
	getItem,
	listLoans,
	loadPlanView,
	reorderItem,
	restoreDeletedItem,
	skipItem
} from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import { endsBeforeVersion, extendedValidTo } from '#lib/finance/plan.ts';
import { formId, notifyFinance, requireFinance } from '../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

const VIEWS = ['kaskade', 'tabelle', 'konten', 'verlauf'] as const;
type View = (typeof VIEWS)[number];

/** Plan einer Version: Kaskade, Tabelle, Konten, Verlauf (Bilder 2, 3, 14, 16). */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const params = event.url.searchParams;
	const requested = params.get('ansicht');
	const ansicht: View | null = (VIEWS as readonly string[]).includes(requested ?? '')
		? (requested as View)
		: null;
	const { versions, view } = loadPlanView(db, params.get('version'));
	const list = versions.map((v) => ({
		id: v.id,
		name: v.name,
		validFrom: v.validFrom,
		status: v.state.status,
		locked: v.state.locked
	}));
	if (!view) return { versions: list, ansicht, plan: null };

	const names = new Map(view.columns.map((a) => [a.id, a.name]));
	const loanNames = new Map(listLoans(db).map((l) => [l.id, l.name]));
	const itemLoans = new Map(view.items.map((i) => [i.id, i.loanId]));
	const loanOf = (itemId: string) => {
		const id = itemLoans.get(itemId);
		return id ? { id, name: loanNames.get(id) ?? '' } : null;
	};
	const record = (map: Map<string, number>) => Object.fromEntries(map);
	const c = view.cascade;
	const previous = versions.find((v) => v.validFrom < view.version.validFrom);
	const konto = params.get('konto');
	// Posten, die vor dem Beginn der Version enden (nach dem Kopieren), zum Übernehmen (#154).
	const ended = (item: { validTo: string | null }) =>
		!view.version.state.locked && endsBeforeVersion(item, view.version.validFrom);
	return {
		versions: list,
		ansicht,
		plan: {
			version: {
				id: view.version.id,
				name: view.version.name,
				validFrom: view.version.validFrom,
				validTo: view.version.state.validTo,
				status: view.version.state.status,
				locked: view.version.state.locked,
				extendTo: extendedValidTo(view.version, view.version.state)
			},
			previous: previous ? { id: previous.id, name: previous.name } : null,
			month: view.month,
			columns: view.columns.map((a) => ({
				id: a.id,
				name: a.name,
				isMain: view.mains.includes(a),
				archived: !!a.archivedAt
			})),
			mains: view.mains.map((a) => ({ id: a.id, name: a.name })),
			cascade: c && {
				income: c.income,
				running: c.running,
				afterRunning: c.afterRunning,
				saving: c.saving,
				afterSaving: c.afterSaving,
				other: c.other,
				free: c.free,
				// Anteil je Hauptkonto (Spalten), nur bei mehreren Hauptkonten gezeigt.
				accounts: Object.fromEntries(c.accounts),
				lines: Object.fromEntries(
					Object.entries(c.lines).map(([stage, lines]) => [
						stage,
						lines.map((l) => ({
							id: l.item.id,
							name: l.item.name,
							cents: l.cents,
							others: l.others.map((o) => ({
								name: names.get(o.accountId) ?? '',
								cents: o.amountCents
							}))
						}))
					])
				) as Record<
					'income' | 'running' | 'saving' | 'other',
					{ id: string; name: string; cents: number; others: { name: string; cents: number }[] }[]
				>
			},
			blocks: view.blocks.map((b) => ({
				id: b.category.id,
				name: b.category.name,
				stage: b.category.stage,
				sum: b.sum,
				yearlyCount: b.yearlyCount,
				perAccount: record(b.perAccount),
				rows: b.rows.map((r) => ({
					id: r.item.id,
					name: r.item.name,
					// Name für den Griff beim Sortieren („… verschieben“).
					label: r.item.name,
					kind: r.item.kind,
					active: r.active,
					yearCents: r.yearCents,
					monthly: record(r.monthly),
					bookingDay: r.item.bookingDay,
					validFrom: r.item.validFrom,
					validTo: r.item.validTo,
					endUncertain: r.item.endUncertain,
					ended: ended(r.item),
					// Verweis auf einen Kredit (E-20, ↗ in der Tabelle).
					loan: loanOf(r.item.id)
				}))
			})),
			totals: Object.fromEntries(view.totals),
			flows: view.flows.map((f) => ({
				from: names.get(f.from) ?? '',
				to: f.to.map((t) => ({ name: names.get(t.accountId) ?? '', cents: t.amountCents })),
				total: f.total,
				items: f.items
			})),
			liquidity: view.liquidity.map((l) => ({
				accountId: l.account.id,
				name: l.account.name,
				startFrom: l.start,
				...l.result
			})),
			selectedLiquidity:
				view.liquidity.find((l) => l.account.id === konto)?.account.id ??
				view.liquidity[0]?.account.id ??
				null,
			uncertain: view.uncertain.map((i) => ({ id: i.id, name: i.name, validTo: i.validTo })),
			ended: view.items.filter(ended).map((i) => ({ id: i.id, name: i.name, validTo: i.validTo }))
		}
	};
};

export const actions: Actions = {
	/** Posten sofort löschen, mit „Rückgängig“ (US-21). Kommt auch von der Bearbeiten-Seite. */
	deleteItem: async (event) => {
		const actor = requireFinance(event);
		const id = formId(await event.request.formData(), 'id');
		if (!id || !isUuid(id)) return fail(400, { itemError: 'Posten nicht gefunden.' });
		const result = deleteItem(db, id, actor);
		if (!result.ok) return fail(409, { itemError: result.error });
		notifyFinance();
		// Nur Name und Schlüssel an den Browser: Die Werte merkt sich der Server (K-b).
		return {
			deleted: { name: result.deleted.values.name, token: result.token, skipped: false }
		};
	},

	/** Posten für den Zeitraum der Version übernehmen (Issue #154). */
	extendItem: async (event) => {
		const actor = requireFinance(event);
		const id = formId(await event.request.formData(), 'id');
		if (!id || !isUuid(id)) return fail(400, { itemError: 'Posten nicht gefunden.' });
		const result = extendItem(db, id, actor);
		if (!result.ok) return fail(409, { itemError: result.error });
		// Ergebnis steht an Ort und Stelle (Posten fällt aus dem Hinweis), daher keine Leiste.
		if (result.changed) notifyFinance();
	},

	/** Posten nicht übernehmen: aus dieser Version entfernen, mit „Rückgängig“. */
	skipItem: async (event) => {
		const actor = requireFinance(event);
		const id = formId(await event.request.formData(), 'id');
		if (!id || !isUuid(id)) return fail(400, { itemError: 'Posten nicht gefunden.' });
		const result = skipItem(db, id, actor);
		if (!result.ok) return fail(409, { itemError: result.error });
		notifyFinance();
		return {
			deleted: { name: result.deleted.values.name, token: result.token, skipped: true }
		};
	},

	/** Posten innerhalb seiner Kategorie verschieben (Ziehen bzw. ↑↓ ohne JavaScript). */
	reorderItem: async (event) => {
		const actor = requireFinance(event);
		const form = await event.request.formData();
		const id = formId(form, 'id');
		const beforeId = formId(form, 'beforeId');
		const afterId = formId(form, 'afterId');
		if (!id || ![id, beforeId, afterId].every((x) => !x || isUuid(x))) {
			return fail(400, { itemError: 'Posten nicht gefunden.' });
		}
		const result = reorderItem(db, id, beforeId, afterId, actor);
		if (!result.ok) return fail(409, { itemError: result.error });
		notifyFinance();
	},

	/** „Rückgängig“: Posten mit allen Feldern an alter Position wiederherstellen. */
	restoreItem: async (event) => {
		const actor = requireFinance(event);
		const token = formId(await event.request.formData(), 'token');
		if (!token || !isUuid(token))
			return fail(400, { itemError: 'Wiederherstellen nicht möglich.' });
		const result = restoreDeletedItem(db, token, actor);
		if (!result.ok) return fail(409, { itemError: result.error });
		notifyFinance();
		return { restored: getItem(db, result.id)?.name ?? '' };
	}
};
