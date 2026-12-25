import { error, fail, type RequestEvent } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { publish } from '#lib/server/events.ts';
import { setOccurrenceDone, setOccurrenceTaken } from '#lib/server/chores/index.ts';
import { RELEASE_FORBIDDEN, REOPEN_FORBIDDEN } from '#lib/score/undo.ts';

/** Angemeldete Person für Form Actions (die laufen ohne das Layout-`load`). */
export function requirePerson(locals: App.Locals): CurrentPerson {
	if (!locals.person) error(401, 'Bitte zuerst anmelden.');
	return locals.person;
}

/** Änderung an den Wochenaufgaben an alle offenen Geräte melden. */
export function notify(person: CurrentPerson) {
	publish({ topic: 'chores', personId: person.id });
}

/** Felder `chore`, `start` und ein Ja/Nein-Feld (`"1"`/`"0"`). */
async function occurrenceForm(request: Request, flag: string) {
	const form = await request.formData();
	const choreId = form.get('chore');
	const start = form.get('start');
	const value = form.get(flag);
	if (
		typeof choreId !== 'string' ||
		typeof start !== 'string' ||
		(value !== '1' && value !== '0')
	) {
		return null;
	}
	return { choreId, start, on: value === '1' };
}

/** Form Action „Abhaken / wieder öffnen“ (Wochenansicht und Startseite). */
export async function choreDoneAction({ request, locals }: RequestEvent) {
	const me = requirePerson(locals);
	const f = await occurrenceForm(request, 'done');
	const result = f ? setOccurrenceDone(db, f.choreId, f.start, f.on, me) : 'not-found';
	if (result === 'forbidden') return fail(403, { choreError: REOPEN_FORBIDDEN });
	if (!f || result !== 'ok') {
		return fail(400, { choreError: 'Die Aufgabe gibt es so nicht (mehr).' });
	}
	notify(me);
	return { choreToggled: `${f.choreId}|${f.start}` };
}

/** Form Action „Übernehmen / abgeben“. */
export async function choreTakeAction({ request, locals }: RequestEvent) {
	const me = requirePerson(locals);
	const f = await occurrenceForm(request, 'take');
	const result = f ? setOccurrenceTaken(db, f.choreId, f.start, f.on, me) : 'not-found';
	if (result === 'forbidden') return fail(403, { choreError: RELEASE_FORBIDDEN });
	if (!f || result !== 'ok') {
		return fail(400, { choreError: 'Die Aufgabe gibt es so nicht (mehr).' });
	}
	notify(me);
	return { choreTaken: `${f.choreId}|${f.start}` };
}
