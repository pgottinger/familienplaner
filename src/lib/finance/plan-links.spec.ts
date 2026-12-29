import { describe, expect, it } from 'vitest';
import { planBlockHash, planFilterParams, planQuery } from './plan-links.ts';

const params = (s: string) => new URLSearchParams(s);

describe('Rückweg vom Posten zum Plan', () => {
	it('behält Kontofilter und Suche', () => {
		expect(planQuery('v1', params('konto=giro&suche=Strom'))).toBe(
			'?version=v1&konto=giro&suche=Strom'
		);
	});

	it('behält die Tabelle mit ihren Schaltern', () => {
		expect(planQuery('v1', params('ansicht=tabelle&alle&auf'))).toBe(
			'?version=v1&ansicht=tabelle&alle=&auf='
		);
	});

	it('behält den Geldfluss mit dem gewählten Konto', () => {
		expect(planQuery('v1', params('ansicht=geldfluss&konto=giro'))).toBe(
			'?version=v1&ansicht=geldfluss&konto=giro'
		);
	});

	it('übernimmt nur Filter, keine Actions, Versionen oder unbekannte Ansichten', () => {
		expect(planQuery('v1', params('version=v2&/create=&angelegt=x&ansicht=kaskade'))).toBe(
			'?version=v1'
		);
	});

	it('kodiert Sonderzeichen der Suche', () => {
		expect(planQuery('v1', params('suche=A%26B%23'))).toBe('?version=v1&suche=A%26B%23');
	});

	it('lässt leere Werte und den Standard „Liste“ weg', () => {
		expect(planFilterParams({ ansicht: 'liste', konto: null, suche: ' ', alle: false }).size).toBe(
			0
		);
	});

	it('springt nur in der Liste zur Kategorie', () => {
		expect(planBlockHash(params('konto=giro'), 'k1')).toBe('#block-k1');
		expect(planBlockHash(params('ansicht=tabelle'), 'k1')).toBe('');
	});
});
