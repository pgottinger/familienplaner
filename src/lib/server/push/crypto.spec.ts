import { createPublicKey, verify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
	MAX_PLAINTEXT_BYTES,
	createVapidKey,
	encryptMessage,
	validDeviceKeys,
	vapidAuthorization,
	vapidPublicKey
} from './crypto.ts';

const bytes = (value: string) => Buffer.from(value, 'base64url');

// Testvektor aus RFC 8291, Anhang A (öffentliche Beispielwerte).
const RFC = {
	plaintext: 'When I grow up, I want to be a watermelon',
	keys: {
		p256dh:
			'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
		auth: 'BTBZMqHH6r4Tts7J_aSIgg'
	},
	privateKey: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
	salt: 'DGv6ra1nlYgDCS1FRnbzlw',
	result:
		'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN'
};

describe('Verschlüsselung für den Push-Dienst', () => {
	it('ergibt genau das Beispiel aus RFC 8291', () => {
		const result = encryptMessage(RFC.plaintext, RFC.keys, {
			salt: bytes(RFC.salt),
			privateKey: bytes(RFC.privateKey)
		});
		expect(result.toString('base64url')).toBe(RFC.result);
	});

	it('verschlüsselt dieselbe Nachricht jedes Mal anders', () => {
		const a = encryptMessage('x', RFC.keys);
		const b = encryptMessage('x', RFC.keys);
		expect(a.equals(b)).toBe(false);
	});

	it('bleibt unter der Grenze von 4096 Byte und lehnt Längeres ab', () => {
		const longest = encryptMessage('a'.repeat(MAX_PLAINTEXT_BYTES), RFC.keys);
		expect(longest).toHaveLength(4096);
		expect(() => encryptMessage('a'.repeat(MAX_PLAINTEXT_BYTES + 1), RFC.keys)).toThrow('zu lang');
	});

	it('nimmt nur gültige Schlüssel eines Geräts an', () => {
		const { p256dh, auth } = RFC.keys;
		expect(validDeviceKeys(RFC.keys)).toBe(true);
		expect(validDeviceKeys({ p256dh, auth: 'AAAA' })).toBe(false);
		expect(validDeviceKeys({ p256dh: 'AAAA', auth })).toBe(false);
		const offCurve = Buffer.concat([Buffer.of(4), Buffer.alloc(64, 1)]).toString('base64url');
		expect(validDeviceKeys({ p256dh: offCurve, auth })).toBe(false);
	});
});

describe('Ausweis beim Push-Dienst (VAPID)', () => {
	it('ist mit dem öffentlichen Schlüssel prüfbar und nennt Empfänger, Ablauf und Kontakt', () => {
		const key = createVapidKey();
		const expires = new Date('2027-01-03T12:00:00Z');
		const header = vapidAuthorization(key, 'https://web.push.apple.com', expires);
		const match = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header);
		expect(match).not.toBeNull();
		const [, head, claims, signature, publicKey] = match!;
		expect(publicKey).toBe(vapidPublicKey(key));
		expect(bytes(publicKey)).toHaveLength(65);
		expect(JSON.parse(bytes(claims).toString())).toEqual({
			aud: 'https://web.push.apple.com',
			exp: expires.getTime() / 1000,
			sub: expect.stringMatching(/^https:\/\//) as string
		});
		const { kty, crv, x, y } = key;
		const valid = verify(
			'sha256',
			Buffer.from(`${head}.${claims}`),
			{
				key: createPublicKey({ key: { kty, crv, x, y }, format: 'jwk' }),
				dsaEncoding: 'ieee-p1363'
			},
			bytes(signature)
		);
		expect(valid).toBe(true);
	});
});
