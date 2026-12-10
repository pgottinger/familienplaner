import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

/** 4–8 Ziffern. */
export const PIN_PATTERN = /^\d{4,8}$/;

export function isValidPin(pin: string): boolean {
	return PIN_PATTERN.test(pin);
}

// scrypt-Parameter: N=2^14, r=8, p=1 (~16 MiB Speicher, auf dem Pi 5 deutlich unter 100 ms).
const N = 16384;
const R = 8;
const P = 1;
const KEY_LENGTH = 32;
const SALT_LENGTH = 16;

function scryptAsync(
	password: string,
	salt: Buffer,
	keyLength: number,
	options: ScryptOptions
): Promise<Buffer> {
	return new Promise((resolve, reject) => {
		scrypt(password, salt, keyLength, options, (err, key) => (err ? reject(err) : resolve(key)));
	});
}

/** Hash im Format `scrypt$N$r$p$saltBase64$hashBase64`. */
export async function hashPin(pin: string): Promise<string> {
	const salt = randomBytes(SALT_LENGTH);
	const key = await scryptAsync(pin, salt, KEY_LENGTH, { N, r: R, p: P });
	return ['scrypt', N, R, P, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPin(pin: string, stored: string): Promise<boolean> {
	const parts = stored.split('$');
	if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
	const [, n, r, p, saltB64, hashB64] = parts;
	const expected = Buffer.from(hashB64, 'base64');
	const actual = await scryptAsync(pin, Buffer.from(saltB64, 'base64'), expected.length, {
		N: Number(n),
		r: Number(r),
		p: Number(p)
	});
	return actual.length === expected.length && timingSafeEqual(actual, expected);
}
