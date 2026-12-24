import { error } from '@sveltejs/kit';
import { readFile } from 'node:fs/promises';
import { db } from '#lib/server/db/index.ts';
import { attachmentFile, isAttachmentId } from '#lib/server/attachments/index.ts';
import { attachmentsDir } from '#lib/server/attachments/service.ts';
import type { RequestHandler } from './$types';

/**
 * Liefert das Foto eines Anhangs (Issue #67) – nur angemeldet: Ohne Person antwortet
 * schon hooks.server.ts mit 401 (alles unter /api). Ansehen ist auch am Familiengerät
 * erlaubt (GET braucht kein „Wer bist du?“).
 *
 * Dateityp aus der Datenbank (beim Hochladen an den Bytes erkannt), `nosniff` setzt der
 * Hook; die eigene CSP verhindert, dass eine Datei je als Dokument mit Skripten läuft.
 * Wie alle persönlichen Daten nicht in den HTTP-Cache (`no-store`): Das Abmelden leert ihn
 * bewusst nicht (logout/+page.server.ts), und Fotos von Schreiben sind vertraulich.
 */
export const GET: RequestHandler = async ({ params, locals }) => {
	if (!locals.person) error(401, 'Nicht angemeldet');
	if (!isAttachmentId(params.id)) error(404, 'Anhang nicht gefunden');
	const file = attachmentFile(db, attachmentsDir(), params.id);
	if (!file) error(404, 'Anhang nicht gefunden');
	let body: Buffer;
	try {
		body = await readFile(file.path);
	} catch {
		error(404, 'Anhang nicht gefunden');
	}
	return new Response(new Uint8Array(body), {
		headers: {
			'content-type': file.mime,
			'content-length': String(body.length),
			'content-disposition': 'inline',
			'cache-control': 'private, no-store',
			'content-security-policy': "default-src 'none'; sandbox",
			'x-content-type-options': 'nosniff'
		}
	});
};
