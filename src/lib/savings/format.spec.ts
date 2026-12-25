import { describe, expect, it } from 'vitest';
import {
	bookingLabel,
	dateLong,
	dayMonthLong,
	formatPercent,
	inDays,
	interestLabel,
	intervalDescription,
	monthAbbr,
	parsePercent,
	parseTrialRate,
	percentShare
} from './format.ts';
import type { Booking } from './ledger.ts';

describe('Prozente', () => {
	it.each([
		[300, '3 %'],
		[250, '2,5 %'],
		[25, '0,25 %'],
		[0, '0 %'],
		[1205, '12,05 %']
	])('%i Basispunkte → „%s“', (bp, text) => {
		expect(formatPercent(bp)).toBe(text);
	});

	it.each([
		['3', 300],
		['2,5', 250],
		['0.25', 25],
		[' 3 % ', 300],
		['20', 2000],
		['0', 0]
	])('liest „%s“ als %i Basispunkte', (input, bp) => {
		expect(parsePercent(input)).toEqual({ ok: true, bp });
	});

	it.each([
		['', 'Bitte einen Zinssatz eingeben.'],
		['abc', 'Zinssatz bitte wie 2,5 eingeben.'],
		['2,555', 'Zinssatz bitte wie 2,5 eingeben.'],
		['-1', 'Zinssatz bitte wie 2,5 eingeben.'],
		['20,01', 'Höchstens 20 %.']
	])('lehnt „%s“ ab', (input, error) => {
		expect(parsePercent(input)).toEqual({ ok: false, error });
	});

	it('teilt den Jahreszins und markiert gerundete Anteile', () => {
		expect(percentShare(300, 12)).toBe('0,25 %');
		expect(percentShare(250, 12)).toBe('≈ 0,21 %');
		expect(percentShare(300, 4)).toBe('0,75 %');
	});

	it('erklärt jeden Zinsrhythmus mit den konkreten Zahlen', () => {
		expect(intervalDescription('monthly', 300)).toBe('jeden Monat 0,25 % (3 % ÷ 12)');
		expect(intervalDescription('quarterly', 300)).toBe('alle drei Monate 0,75 % (3 % ÷ 4)');
		expect(intervalDescription('yearly', 300)).toBe('einmal im Jahr 3 %, am 31. Dezember');
	});
});

describe('Zeiträume und Tage', () => {
	const m = (month: string) => ({ month, balance: 0, cents: 0 });

	it('benennt den Zinszeitraum, über den Jahreswechsel mit Jahr', () => {
		expect(interestLabel([m('2026-12')])).toBe('Zinsen für Dezember');
		expect(interestLabel([m('2026-10'), m('2026-11'), m('2026-12')])).toBe('Zinsen für Okt – Dez');
		expect(interestLabel([m('2026-12'), m('2027-01')])).toBe('Zinsen für Dez 26 – Jan 27');
		expect(interestLabel([])).toBe('Zinsen');
	});

	it('schreibt Tage aus', () => {
		expect(dayMonthLong('2026-12-31')).toBe('31. Dezember');
		expect(dayMonthLong('2027-01-01')).toBe('1. Januar');
		expect(dateLong('2026-07-02')).toBe('02.07.2026');
		expect(monthAbbr('2026-03', true)).toBe('Mär 26');
	});

	it.each([
		['2026-12-25', 'heute'],
		['2026-12-26', 'morgen'],
		['2026-12-31', 'in 6 Tagen'],
		['2027-01-01', 'in 7 Tagen']
	])('bis %s: „%s“', (date, text) => {
		expect(inDays('2026-12-25', date)).toBe(text);
	});
});

describe('bookingLabel', () => {
	const b = (over: Partial<Booking>): Booking => ({
		date: '2026-12-01',
		kind: 'rate',
		cents: 500,
		note: '',
		balance: 0,
		entryId: null,
		months: [],
		...over
	});

	it('nennt Sparrate, Zinsen und den Text der Eltern, sonst die Art', () => {
		expect(bookingLabel(b({}))).toBe('Sparrate');
		expect(
			bookingLabel(b({ kind: 'interest', months: [{ month: '2026-12', balance: 0, cents: 0 }] }))
		).toBe('Zinsen für Dezember');
		expect(bookingLabel(b({ kind: 'deposit', note: 'Von Oma' }))).toBe('Von Oma');
		expect(bookingLabel(b({ kind: 'withdrawal' }))).toBe('Entnahme');
		expect(bookingLabel(b({ kind: 'skip', date: '2027-01-01' }))).toBe(
			'Sparrate ausgesetzt (Januar)'
		);
	});
});

describe('parseTrialRate', () => {
	it.each([
		['1000', 1000],
		['0', 0],
		['100000', 100000],
		['100001', null],
		['-5', null],
		['5,00', null],
		['abc', null],
		[null, null]
	])('?rate=%s → %s', (value, cents) => {
		expect(parseTrialRate(value)).toBe(cents);
	});
});
