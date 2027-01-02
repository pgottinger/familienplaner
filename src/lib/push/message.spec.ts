import { describe, expect, it } from 'vitest';
import { appPath, decodeMessage, encodeMessage } from './message.ts';

const ORIGIN = 'https://pi.example.ts.net';

describe('Push-Nachricht', () => {
	it('kommt beim Service Worker so an, wie der Server sie schickt', () => {
		const message = { title: 'Neues Todo für dich', body: 'Müll', path: '/todos/a/b', tag: 't' };
		expect(decodeMessage(encodeMessage(message, ORIGIN), ORIGIN)).toEqual(message);
	});

	it('nutzt das Format, das Safari auch ohne Service Worker anzeigt', () => {
		const json: unknown = JSON.parse(encodeMessage({ title: 'T', body: 'B', path: '/x' }, ORIGIN));
		expect(json).toEqual({
			web_push: 8030,
			notification: { title: 'T', body: 'B', lang: 'de', navigate: `${ORIGIN}/x` }
		});
	});

	it.each([null, '', 'kein JSON', 'null', '{}', '{"notification":{"title":5}}'])(
		'zeigt auch bei ungültigem Inhalt etwas an: %s',
		(text) => {
			expect(decodeMessage(text, ORIGIN)).toEqual({
				title: 'Familienplaner',
				body: '',
				path: '/'
			});
		}
	);

	it('öffnet nur Seiten der App', () => {
		expect(appPath(`${ORIGIN}/todos?x=1`, ORIGIN)).toBe('/todos?x=1');
		expect(appPath('https://boese.example/todos', ORIGIN)).toBe('/');
		expect(appPath('//boese.example', ORIGIN)).toBe('/');
		expect(appPath('javascript:alert(1)', ORIGIN)).toBe('/');
		expect(appPath('https://', ORIGIN)).toBe('/');
		expect(appPath(undefined, ORIGIN)).toBe('/');
	});
});
