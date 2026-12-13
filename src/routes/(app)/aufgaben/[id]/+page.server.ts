import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { getChoreDetail } from '#lib/server/chores/index.ts';
import { todayInBerlin } from '#lib/server/todos/index.ts';
import { choreDoneAction, choreTakeAction, requirePerson } from '../shared.server.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals, depends }) => {
	depends('live:chores');
	const me = requirePerson(locals);
	const today = todayInBerlin();
	const chore = getChoreDetail(db, params.id, today, me.id);
	if (!chore) error(404, 'Aufgabe nicht gefunden.');
	return { today, chore };
};

export const actions: Actions = {
	done: choreDoneAction,
	take: choreTakeAction
};
