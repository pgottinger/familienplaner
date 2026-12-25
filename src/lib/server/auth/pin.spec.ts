import { describe, expect, it } from 'vitest';
import { hashPin, isValidPin, verifyPin } from './pin.ts';

describe('PIN', () => {
	it('akzeptiert nur 4–8 Ziffern', () => {
		expect(isValidPin('1234')).toBe(true);
		expect(isValidPin('12345678')).toBe(true);
		expect(isValidPin('123')).toBe(false);
		expect(isValidPin('123456789')).toBe(false);
		expect(isValidPin('12a4')).toBe(false);
		expect(isValidPin(' 1234')).toBe(false);
	});

	it('hasht mit Salt und prüft korrekt', async () => {
		const a = await hashPin('4711');
		const b = await hashPin('4711');
		expect(a).toMatch(/^scrypt\$16384\$8\$1\$/);
		expect(a).not.toBe(b);
		expect(a).not.toContain('4711');
		expect(await verifyPin('4711', a)).toBe(true);
		expect(await verifyPin('4712', a)).toBe(false);
		expect(await verifyPin('', a)).toBe(false);
	});

	it('lehnt kaputte Hashes ab', async () => {
		expect(await verifyPin('4711', 'kaputt')).toBe(false);
		expect(await verifyPin('4711', 'bcrypt$1$2$3$4$5')).toBe(false);
	});
});
