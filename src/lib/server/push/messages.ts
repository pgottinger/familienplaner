/** Texte der Benachrichtigungen zu Todos (Issue #234). Reine Funktionen. */
import { daysBetween } from '../../dates.ts';
import type { PushMessage } from '../../push/message.ts';
import { dueInfo } from '../todos/dates.ts';

export interface TodoRef {
	id: string;
	listId: string;
	title: string;
	dueDate: string | null;
}

const MAX_TITLE = 80;
/** So viele Titel nennt eine Nachricht, der Rest steht als Anzahl dabei. */
const MAX_TITLES = 5;

function short(title: string): string {
	const chars = [...title];
	return chars.length > MAX_TITLE ? `${chars.slice(0, MAX_TITLE - 1).join('')}…` : title;
}

function titles(todos: TodoRef[]): string {
	const rest = todos.length - MAX_TITLES;
	const names = todos.slice(0, MAX_TITLES).map((t) => short(t.title));
	return names.join(', ') + (rest > 0 ? ` und ${rest} ${rest === 1 ? 'weiteres' : 'weitere'}` : '');
}

const path = (todos: TodoRef[]) =>
	todos.length === 1 ? `/todos/${todos[0].listId}/${todos[0].id}` : '/todos';

/** „Neues Todo für dich“; null, wenn nichts (mehr) übrig ist. */
export function assignedMessage(todos: TodoRef[], today: string): PushMessage | null {
	if (todos.length === 0) return null;
	if (todos.length > 1) {
		return {
			title: `${todos.length} neue Todos für dich`,
			body: titles(todos),
			path: path(todos)
		};
	}
	const [todo] = todos;
	let due = '';
	if (todo.dueDate) {
		const { label, tone } = dueInfo(todo.dueDate, today);
		due = ` (${tone === 'later' ? `bis ${label}` : label})`;
	}
	return { title: 'Neues Todo für dich', body: short(todo.title) + due, path: path(todos) };
}

/**
 * Tägliche Erinnerung aus allen offenen Todos einer Person. Anlass ist nur, was heute fällig
 * oder seit gestern überfällig ist; länger Überfälliges steht als Anzahl dabei, löst aber allein
 * nichts aus – sonst käme jeden Morgen dieselbe Nachricht.
 */
export function dueMessage(open: TodoRef[], today: string): PushMessage | null {
	const withAge = open
		.filter((t) => t.dueDate !== null)
		.map((todo) => ({ todo, age: daysBetween(todo.dueDate!, today) }));
	const pick = (match: (age: number) => boolean) =>
		withAge.filter(({ age }) => match(age)).map(({ todo }) => todo);
	const dueToday = pick((age) => age === 0);
	const yesterday = pick((age) => age === 1);
	const older = pick((age) => age > 1);
	if (dueToday.length + yesterday.length === 0) return null;

	const todos = (n: number) => `${n} ${n === 1 ? 'Todo' : 'Todos'}`;
	const lines: string[] = [];
	let title: string;
	if (dueToday.length > 0) {
		title = `${todos(dueToday.length)} heute fällig`;
		lines.push(titles(dueToday));
		if (yesterday.length > 0) lines.push(`Seit gestern überfällig: ${titles(yesterday)}`);
	} else {
		title = `${todos(yesterday.length)} seit gestern überfällig`;
		lines.push(titles(yesterday));
	}
	if (older.length > 0) lines.push(`Schon länger überfällig: ${todos(older.length)}`);
	return {
		title,
		body: lines.join('\n'),
		path: path([...dueToday, ...yesterday, ...older]),
		tag: 'todos-faellig'
	};
}
