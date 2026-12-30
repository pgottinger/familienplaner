import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	createItem,
	fillSuccessorDefaults,
	getItem,
	getVersion,
	listItems,
	listVersions,
	parseItemForm,
	readItemValues,
	replaceItem,
	successorValues,
	type ItemValues
} from '#lib/server/finance/index.ts';
import { monthOfDate } from '#lib/finance/months.ts';
import { newItemPeriod } from '#lib/finance/plan.ts';
import { planBlockHash, planQuery } from '#lib/finance/plan-links.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import { itemFormOptions, notifyFinance, requireFinance } from '../../../shared.server.ts';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

/**
 * Vorgänger aus `?nachfolger=<id>` (Nachfolger anlegen, z. B. neues Gehalt), null ohne
 * Parameter; unbekannt → 404.
 */
function predecessor(url: URL) {
	const id = url.searchParams.get('nachfolger');
	if (id === null) return null;
	const item = isUuid(id) ? getItem(db, id) : null;
	if (!item) error(404, 'Posten nicht gefunden');
	return item;
}

/** Version aus `?version=` (beim Nachfolger die des Vorgängers), sonst die, die jetzt gilt. */
function versionFor(url: URL) {
	const id = predecessor(url)?.planId ?? url.searchParams.get('version');
	const versions = listVersions(db);
	return (
		versions.find((v) => v.id === id) ??
		versions.find((v) => v.state.status === 'current') ??
		versions[0] ??
		null
	);
}

/**
 * Neuer Posten (US-4): Name und Betrag genügen. Monatlich sowie Art, Kategorie und Konto
 * des zuletzt angelegten oder geänderten Postens sind vorbelegt (schnelles Eintragen,
 * Review K-5), die Gültigkeit folgt der Version (Issue #221). Nach „Anlegen und nächster“ kommt man mit `?angelegt=<id>` hierher zurück.
 */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	const version = versionFor(event.url);
	if (!version) redirect(303, '/finanzen/plan/versionen/neu');
	const options = itemFormOptions();
	const items = listItems(db, version.id);
	const last = [...items].sort(
		(a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || b.position - a.position
	)[0];
	const lastAccount =
		last?.legs.find((l) => l.amountCents < 0)?.accountId ?? last?.legs[0]?.accountId;
	const categoryId =
		options.categories.find((c) => c.id === event.url.searchParams.get('kategorie'))?.id ??
		options.categories.find((c) => c.id === last?.categoryId)?.id ??
		options.categories.find((c) => c.stage === 'other')?.id ??
		options.categories[0]?.id ??
		'';
	const before = predecessor(event.url);
	if (before) {
		const successor = successorValues(before, version);
		return {
			version: { id: version.id, name: version.name, locked: version.state.locked },
			created: null,
			predecessor: { id: before.id, name: before.name },
			values: successor.values,
			defaults: successor.defaults,
			...options
		};
	}
	const created = event.url.searchParams.get('angelegt');
	const values: ItemValues = {
		kind: last?.kind ?? 'expense',
		name: '',
		categoryId,
		amount: '',
		basis: 'month',
		account: options.accounts.some((a) => a.id === lastAccount)
			? (lastAccount ?? '')
			: (options.accounts[0]?.id ?? ''),
		to: [],
		toAmount: [],
		bookingDay: '',
		dueMonths: [],
		...newItemPeriod(version, version.state, monthOfDate(new Date())),
		endUncertain: false,
		provider: '',
		contractNumber: '',
		taxRelevant: false,
		description: '',
		loan: '',
		loanPart: 'payment'
	};
	return {
		version: { id: version.id, name: version.name, locked: version.state.locked },
		created: (created && items.find((i) => i.id === created)?.name) || null,
		predecessor: null,
		values,
		defaults: null,
		...options
	};
};

/**
 * Zwei Knöpfe: „Anlegen“ (zurück zum Plan) und „Anlegen und nächster“ (wieder hierher, mit
 * denselben Vorbelegungen und der Meldung „‹Name› angelegt“).
 */
async function create(event: RequestEvent, next: boolean) {
	const actor = requireFinance(event);
	const version = versionFor(event.url);
	if (!version || !getVersion(db, version.id)) error(404, 'Version nicht gefunden');
	const query = planQuery(version.id, event.url.searchParams);
	const before = predecessor(event.url);
	const read = readItemValues(await event.request.formData());
	// Leere Beträge beim Nachfolger = die bisherigen (grau im Feld).
	const values = before
		? fillSuccessorDefaults(read, successorValues(before, version).defaults)
		: read;
	const options = itemFormOptions();
	const { fields, errors } = parseItemForm(
		values,
		options.categories.map((c) => c.id),
		options.accounts.map((a) => a.id),
		options.loans.map((l) => l.id)
	);
	if (!fields) return fail(400, { values: read, errors });
	const back = `/finanzen/plan${query}${planBlockHash(event.url.searchParams, fields.categoryId)}`;
	if (before) {
		// Nachfolger: alten Posten an derselben Stelle ersetzen, zurück zur Version.
		const replaced = replaceItem(db, before.id, fields, actor);
		if (!replaced.ok) return fail(409, { values: read, errors: { form: replaced.error } });
		notifyFinance();
		redirect(303, back);
	}
	const result = createItem(db, version.id, fields, actor);
	if (!result.ok) return fail(409, { values, errors: { form: result.error } });
	notifyFinance();
	if (next) redirect(303, `/finanzen/plan/posten/neu${query}&angelegt=${result.id}`);
	redirect(303, back);
}

export const actions: Actions = {
	create: (event) => create(event, false),
	next: (event) => create(event, true)
};
