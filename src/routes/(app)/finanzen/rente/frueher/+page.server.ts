import { redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { loadEarlyRetirement } from '#lib/server/finance/index.ts';
import { verdict } from '#lib/finance/retirement.ts';
import { requireFinance } from '../../shared.server.ts';
import type { PageServerLoad } from './$types';

/**
 * Früher in Rente (Issue #153, Stufe 3): `?wer=<Person>` vergleicht nur eine Person,
 * `?aufhoeren=65&rente=67` rechnet die Zeit ohne Gehalt und ohne Rente. Speichert nichts.
 */
export const load: PageServerLoad = (event) => {
	requireFinance(event);
	event.depends('live:finance');
	const r = loadEarlyRetirement(db, new Date(), event.url.searchParams);
	if (!r) redirect(303, '/finanzen/rente/einstellungen');
	const { gap } = r;
	return {
		...r,
		rows: r.rows.map(({ middleCents, cautiousCents, ...row }) => ({
			...row,
			middle: verdict(middleCents),
			cautious: verdict(cautiousCents)
		})),
		gap: gap && { ...gap, saldo: verdict(gap.saldoCents) }
	};
};
