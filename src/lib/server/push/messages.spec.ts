import { describe, expect, it } from 'vitest';
import { assignedMessage, dueMessage, type TodoRef } from './messages.ts';

const TODAY = '2027-01-04';

const todo = (title: string, dueDate: string | null = null): TodoRef => ({
	id: `id-${title}`,
	listId: 'liste',
	title,
	dueDate
});

describe('Nachricht „dir zugewiesen“', () => {
	it('nennt Titel und Fälligkeit und öffnet das Todo', () => {
		expect(assignedMessage([todo('Fahrrad', '2027-01-08')], TODAY)).toEqual({
			title: 'Neues Todo für dich',
			body: 'Fahrrad (bis Fr, 08.01.)',
			path: '/todos/liste/id-Fahrrad'
		});
		expect(assignedMessage([todo('Müll', TODAY)], TODAY)?.body).toBe('Müll (heute)');
		expect(assignedMessage([todo('Buch')], TODAY)?.body).toBe('Buch');
	});

	it('fasst mehrere zusammen und öffnet die Übersicht', () => {
		const message = assignedMessage(
			['A', 'B', 'C', 'D', 'E', 'F'].map((t) => todo(t)),
			TODAY
		);
		expect(message).toEqual({
			title: '6 neue Todos für dich',
			body: 'A, B, C, D, E und 1 weiteres',
			path: '/todos'
		});
	});

	it('entfällt, wenn nichts übrig ist', () => {
		expect(assignedMessage([], TODAY)).toBeNull();
	});

	it('kürzt lange Titel, damit die Nachricht beim Push-Dienst durchgeht', () => {
		const long = Array.from({ length: 30 }, (_, i) => todo(`${i}${'👨‍👩‍👧'.repeat(66)}`));
		const body = assignedMessage(long, TODAY)!.body;
		expect(body).toContain('…');
		expect(Buffer.byteLength(body)).toBeLessThan(2500);
	});
});

describe('Tägliche Erinnerung', () => {
	it('nennt, was heute fällig ist, ohne spätere Todos und Todos ohne Datum', () => {
		const open = [
			todo('Müll', TODAY),
			todo('Buch', TODAY),
			todo('Später', '2027-01-05'),
			todo('X')
		];
		expect(dueMessage(open, TODAY)).toEqual({
			title: '2 Todos heute fällig',
			body: 'Müll, Buch',
			path: '/todos',
			tag: 'todos-faellig'
		});
	});

	it('öffnet ein einzelnes Todo direkt', () => {
		expect(dueMessage([todo('Müll', TODAY)], TODAY)).toMatchObject({
			title: '1 Todo heute fällig',
			path: '/todos/liste/id-Müll'
		});
	});

	it('erinnert einmal an seit gestern Überfälliges', () => {
		expect(dueMessage([todo('Buch', '2027-01-03')], TODAY)).toMatchObject({
			title: '1 Todo seit gestern überfällig',
			body: 'Buch'
		});
	});

	it('kommt nicht allein wegen länger überfälliger Todos, nennt sie aber als Anzahl', () => {
		const old = [todo('Alt', '2026-12-01'), todo('Älter', '2026-11-01')];
		expect(dueMessage(old, TODAY)).toBeNull();
		const message = dueMessage([...old, todo('Müll', TODAY), todo('Buch', '2027-01-03')], TODAY);
		expect(message?.body).toBe(
			'Müll\nSeit gestern überfällig: Buch\nSchon länger überfällig: 2 Todos'
		);
		expect(message?.path).toBe('/todos');
	});
});
