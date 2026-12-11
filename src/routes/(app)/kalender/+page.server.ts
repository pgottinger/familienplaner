import { db } from '#lib/server/db/index.ts';
import { listPersons } from '#lib/server/auth/index.ts';
import { getCalendarStatus, listEvents, syncIfStale } from '#lib/server/calendar/index.ts';
import { todayInBerlin } from '#lib/server/todos/index.ts';
import { monthRange, parseMonth } from '#lib/calendar/grid.ts';
import { monthViewRange } from '#lib/calendar/month-view.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, depends }) => {
	depends('live:calendar');
	const today = todayInBerlin();
	const month = parseMonth(url.searchParams.get('monat'), today);
	const param = url.searchParams.get('ansicht');
	const view: 'raster' | 'monat' | 'liste' =
		param === 'liste' || param === 'monat' ? param : 'raster';

	const persons = listPersons(db).map(({ id, name, kuerzel, farbe }) => ({
		id,
		name,
		kuerzel,
		farbe
	}));

	// Saisonale Illustration zum angezeigten Monat (static/monatsbilder/MM.svg).
	const image = `/monatsbilder/${month.slice(5, 7)}.svg`;

	const status = getCalendarStatus(db);
	if (!status.configured) {
		return { today, month, view, persons, status, image, events: [] };
	}

	// Beim Öffnen frische Daten holen, aber höchstens kurz warten.
	await syncIfStale(60_000, 3_000);
	// Die Monatsansicht zeigt volle Wochen – samt Terminen der Nachbarmonate.
	const { from, to } = view === 'monat' ? monthViewRange(month) : monthRange(month);
	return {
		today,
		month,
		view,
		persons,
		image,
		status: getCalendarStatus(db),
		events: listEvents(db, from, to)
	};
};

export const actions: Actions = {
	/** „Jetzt abgleichen“: sofort mit Google Kalender abgleichen (höchstens alle 5 s). */
	refresh: async () => {
		await syncIfStale(5_000, 10_000);
		return { refreshed: true };
	}
};
