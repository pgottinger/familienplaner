import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { listPersons } from '#lib/server/auth/index.ts';
import { getCalendarStatus, listEvents, syncIfStale } from '#lib/server/calendar/index.ts';
import { daysBetween, todayInBerlin } from '#lib/server/todos/index.ts';
import { listPlan } from '#lib/server/meals/index.ts';
import { monthRange, parseMonth } from '#lib/calendar/grid.ts';
import { monthViewRange } from '#lib/calendar/month-view.ts';
import {
	getRetentionDays,
	listAttachments,
	MAX_PER_TARGET
} from '#lib/server/attachments/index.ts';
import { attachmentActions } from '../attachment-actions.server.ts';
import type { Actions, PageServerLoad } from './$types';

/** Längste Google-Event-ID, die als Ziel eines Uploads angenommen wird. */
const EVENT_ID_MAX = 1024;

export const load: PageServerLoad = async ({ url, depends }) => {
	depends('live:calendar');
	depends('live:meals');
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

	// Spalte „Essen“ im Plan: Gerichte des Monats aus dem Essensplan.
	const range = monthRange(month);
	const meals = Object.fromEntries(
		listPlan(db, range.from, daysBetween(range.from, range.to) + 1)
			.filter((d) => d.title)
			.map((d) => [d.date, { title: d.title!, isText: d.isText }])
	);

	const status = getCalendarStatus(db);
	if (!status.configured) {
		return { today, month, view, persons, status, image, meals, events: [], attachments: null };
	}

	// Beim Öffnen frische Daten holen, aber höchstens kurz warten.
	await syncIfStale(60_000, 3_000);
	// Die Monatsansicht zeigt volle Wochen – samt Terminen der Nachbarmonate.
	const { from, to } = view === 'monat' ? monthViewRange(month) : monthRange(month);
	// Fotos des geöffneten Termins (Issue #67).
	const eventId = url.searchParams.get('termin');
	const retentionDays = getRetentionDays(db);
	const attachments = eventId
		? {
				eventId,
				items: listAttachments(db, { kind: 'event', id: eventId }, retentionDays),
				retentionDays,
				max: MAX_PER_TARGET
			}
		: null;
	return {
		attachments,
		today,
		month,
		view,
		persons,
		image,
		meals,
		status: getCalendarStatus(db),
		events: listEvents(db, from, to)
	};
};

export const actions: Actions = {
	/** „Jetzt abgleichen“: sofort mit Google Kalender abgleichen (höchstens alle 5 s). */
	refresh: async () => {
		await syncIfStale(5_000, 10_000);
		return { refreshed: true };
	},

	// Fotos an Terminen (Issue #67): Ziel ist die Google-ID aus dem Formular; ob es den
	// Termin gibt, prüft addAttachments am Cache.
	...attachmentActions((_event, form) => {
		const id = form.get('eventId');
		if (typeof id !== 'string' || !id || id.length > EVENT_ID_MAX) {
			error(400, 'Ungültige Anfrage.');
		}
		return { kind: 'event', id };
	})
};
