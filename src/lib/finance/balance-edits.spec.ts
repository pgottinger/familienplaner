import { describe, expect, it } from 'vitest';
import {
	applyBalanceEdit,
	balanceChangedMeanwhile,
	balanceCleared,
	balanceDate,
	savedBalancesMessage,
	shownBalance,
	type BalanceValues
} from './balance-edits.ts';

// Stand vom 01.02.2027 09:00 MEZ bzw. eine spätere Änderung von Ben.
const LOADED = String(Date.parse('2027-02-01T08:00:00Z'));
const LATER = String(Date.parse('2027-02-01T08:05:00Z'));

const server = (extra: Partial<BalanceValues> = {}) => ({
	accountId: 'tagesgeld',
	balance: '1.000,00',
	contribution: '',
	comment: '',
	loaded: LOADED,
	...extra
});

describe('shownBalance', () => {
	it('zeigt ohne Eingaben die Werte vom Server', () => {
		expect(shownBalance(server(), undefined, undefined)).toEqual(server());
	});

	it('zieht die Werte aus dem Formular nach einem Fehler denen vom Server vor', () => {
		const kept = server({ balance: '12x', loaded: '' });
		expect(shownBalance(server(), kept, undefined)).toEqual(kept);
	});

	it('behält eigene Eingaben samt ihrem Stand, wenn der Server inzwischen Neueres meldet', () => {
		const edit = { balance: '1.050,00', loaded: LOADED };
		const shown = shownBalance(server({ balance: '2.000,00', loaded: LATER }), undefined, edit);
		expect(shown.balance).toBe('1.050,00');
		expect(shown.loaded).toBe(LOADED);
	});

	it('übernimmt nicht eingegebene Felder weiter vom Server', () => {
		const shown = shownBalance(server({ comment: 'Zinsen' }), undefined, {
			contribution: '50,00',
			loaded: LOADED
		});
		expect(shown).toMatchObject({ balance: '1.000,00', contribution: '50,00', comment: 'Zinsen' });
	});
});

describe('applyBalanceEdit', () => {
	it('merkt sich bei der ersten Eingabe den angezeigten Stand', () => {
		expect(applyBalanceEdit(undefined, server(), 'balance', '1.100,00')).toEqual({
			balance: '1.100,00',
			loaded: LOADED
		});
	});

	it('behält bei weiteren Eingaben den ursprünglichen Stand und die anderen Felder', () => {
		const first = applyBalanceEdit(undefined, server(), 'balance', '1.100,00');
		const second = applyBalanceEdit(first, server({ loaded: LATER }), 'comment', 'Bonus');
		expect(second).toEqual({ balance: '1.100,00', comment: 'Bonus', loaded: LOADED });
	});
});

describe('balanceChangedMeanwhile', () => {
	it('meldet eine Änderung, wenn die eigene Eingabe auf einem älteren Stand aufbaut', () => {
		const shown = server();
		expect(balanceChangedMeanwhile(shown, server({ loaded: LATER }), true)).toBe(true);
	});

	it('meldet nichts ohne eigene Eingabe oder bei gleichem Stand', () => {
		expect(balanceChangedMeanwhile(server(), server({ loaded: LATER }), false)).toBe(false);
		expect(balanceChangedMeanwhile(server(), server(), true)).toBe(false);
	});
});

describe('balanceCleared', () => {
	it('erkennt einen geleerten gespeicherten Stand, auch nur mit Leerzeichen', () => {
		expect(balanceCleared(server({ balance: '  ' }))).toBe(true);
	});

	it('zählt ein leeres Feld ohne gespeicherten Stand nicht als geleert', () => {
		expect(balanceCleared(server({ balance: '', loaded: '' }))).toBe(false);
		expect(balanceCleared(server())).toBe(false);
	});
});

describe('balanceDate (Issue #224)', () => {
	const day = (shown: string, saved: string | null) =>
		balanceDate(server({ balance: shown }), server({ balance: '100,00' }), saved, '2026-12-18');

	it('ein gespeicherter Stand behält seinen Tag, bis sich der Betrag ändert', () => {
		expect(day('100,00', '2026-12-05')).toBe('2026-12-05');
		expect(day('', '2026-12-05')).toBe('2026-12-05');
		expect(day('120,00', '2026-12-05')).toBe('2026-12-18');
	});

	it('mit Haken bekommen auch unveränderte Beträge den Stichtag', () => {
		const all = (balance: string) =>
			balanceDate(server({ balance }), server(), '2026-12-31', '2026-12-18', true);
		expect(all(server().balance)).toBe('2026-12-18');
		expect(all('')).toBe('2026-12-31');
	});

	it('ein neuer Stand bekommt den Stichtag', () => {
		expect(day('100,00', null)).toBe('2026-12-18');
	});
});

describe('savedBalancesMessage', () => {
	it.each([
		[0, 'Nichts geändert. Der Stichtag gilt ohne Haken nur für geänderte Beträge.'],
		[1, '1 Stand gespeichert.'],
		[3, '3 Stände gespeichert.']
	])('meldet bei %i gespeicherten Ständen „%s“', (n, text) => {
		expect(savedBalancesMessage(n)).toBe(text);
	});
});
