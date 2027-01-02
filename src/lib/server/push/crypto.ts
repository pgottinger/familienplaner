/**
 * Web Push ohne zusätzliches Paket, nur mit `node:crypto` (Issue #234):
 * - Nachricht für genau ein Gerät verschlüsseln (RFC 8291, `aes128gcm` nach RFC 8188) – der
 *   Push-Dienst von Apple, Google usw. kann sie nicht lesen;
 * - sich beim Push-Dienst ausweisen (VAPID, RFC 8292).
 */
import {
	createCipheriv,
	createECDH,
	createPrivateKey,
	ECDH,
	generateKeyPairSync,
	hkdfSync,
	randomBytes,
	sign
} from 'node:crypto';

const CURVE = 'prime256v1';
/** Push-Dienste nehmen höchstens 4096 Byte; Kopf (86), Füllbyte und Prüfsumme (16) abgezogen. */
export const MAX_PLAINTEXT_BYTES = 4096 - 86 - 1 - 16;
const RECORD_SIZE = 4096;

/** Schlüssel, die der Browser beim Anmelden vergibt (base64url). */
export interface DeviceKeys {
	p256dh: string;
	auth: string;
}

/** Sind das gültige Schlüssel (Punkt auf der Kurve, 16 Byte Geheimnis)? */
export function validDeviceKeys({ p256dh, auth }: DeviceKeys): boolean {
	const point = Buffer.from(p256dh, 'base64url');
	if (point.length !== 65 || point[0] !== 4) return false;
	if (Buffer.from(auth, 'base64url').length !== 16) return false;
	try {
		ECDH.convertKey(point, CURVE);
		return true;
	} catch {
		return false;
	}
}

const hkdf = (key: Buffer, salt: Buffer, info: Buffer | string, length: number) =>
	Buffer.from(hkdfSync('sha256', key, salt, info, length));

/** Verschlüsselt `plaintext` für ein Gerät. `fixed` nur für den Testvektor der RFC. */
export function encryptMessage(
	plaintext: string,
	keys: DeviceKeys,
	fixed?: { salt: Buffer; privateKey: Buffer }
): Buffer {
	const text = Buffer.from(plaintext);
	if (text.length > MAX_PLAINTEXT_BYTES) throw new Error('Nachricht zu lang');
	const devicePublic = Buffer.from(keys.p256dh, 'base64url');
	const salt = fixed?.salt ?? randomBytes(16);

	const ecdh = createECDH(CURVE);
	if (fixed) ecdh.setPrivateKey(fixed.privateKey);
	else ecdh.generateKeys();
	const ownPublic = ecdh.getPublicKey();

	const info = Buffer.concat([Buffer.from('WebPush: info\0'), devicePublic, ownPublic]);
	const secret = hkdf(
		ecdh.computeSecret(devicePublic),
		Buffer.from(keys.auth, 'base64url'),
		info,
		32
	);
	const key = hkdf(secret, salt, 'Content-Encoding: aes128gcm\0', 16);
	const nonce = hkdf(secret, salt, 'Content-Encoding: nonce\0', 12);

	const cipher = createCipheriv('aes-128-gcm', key, nonce);
	// 2 = Kennzeichen des letzten (hier einzigen) Blocks.
	const encrypted = Buffer.concat([cipher.update(text), cipher.update(Buffer.of(2))]);
	cipher.final();
	const recordSize = Buffer.alloc(4);
	recordSize.writeUInt32BE(RECORD_SIZE);
	return Buffer.concat([
		salt,
		recordSize,
		Buffer.of(ownPublic.length),
		ownPublic,
		encrypted,
		cipher.getAuthTag()
	]);
}

/** Schlüsselpaar, mit dem sich die App ausweist (JWK, P-256). */
export interface VapidKey {
	kty: 'EC';
	crv: 'P-256';
	x: string;
	y: string;
	d: string;
}

export function createVapidKey(): VapidKey {
	const { privateKey } = generateKeyPairSync('ec', { namedCurve: CURVE });
	const { x, y, d } = privateKey.export({ format: 'jwk' });
	return { kty: 'EC', crv: 'P-256', x: x!, y: y!, d: d! };
}

/** Öffentlicher Schlüssel für den Browser (unkomprimierter Punkt, base64url). */
export function vapidPublicKey({ x, y }: VapidKey): string {
	return Buffer.concat([
		Buffer.of(4),
		Buffer.from(x, 'base64url'),
		Buffer.from(y, 'base64url')
	]).toString('base64url');
}

/**
 * Kontakt für den Push-Dienst: Pflicht bei Apple (URL oder `mailto:`). Die öffentliche Seite des
 * Projekts statt einer persönlichen Adresse.
 */
const SUBJECT = 'https://github.com/pgottinger/familienplaner';

/** Kopfzeile `Authorization` für einen Push-Dienst (`audience` = dessen Origin). */
export function vapidAuthorization(key: VapidKey, audience: string, expiresAt: Date): string {
	const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
	const claims = { aud: audience, exp: Math.floor(expiresAt.getTime() / 1000), sub: SUBJECT };
	const unsigned = `${encode({ typ: 'JWT', alg: 'ES256' })}.${encode(claims)}`;
	const signature = sign('sha256', Buffer.from(unsigned), {
		key: createPrivateKey({ key: { ...key }, format: 'jwk' }),
		dsaEncoding: 'ieee-p1363'
	}).toString('base64url');
	return `vapid t=${unsigned}.${signature}, k=${vapidPublicKey(key)}`;
}
