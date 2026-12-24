/**
 * Form Actions der Anhänge (Issue #67), gemeinsam für Todo-Seite und Kalender:
 * `attachUpload`, `attachDelete`, `attachRestore`, `attachKeep`.
 *
 * Jede angemeldete Person darf hochladen, löschen und „Behalten“ umschalten (Entscheidung
 * im Issue). Am Familiengerät ohne „Wer bist du?“ (Issue #65): gespeichert wird dann ohne
 * Person (`actingPersonId`). Ohne Anmeldung weist schon hooks.server.ts mit 401 ab.
 */
import { error, fail, type RequestEvent } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { publish } from '#lib/server/events.ts';
import { actingPersonId } from '#lib/server/auth/index.ts';
import { getItemRow } from '#lib/server/todos/index.ts';
import {
	MAX_PER_TARGET,
	addAttachments,
	deleteAttachment,
	isAttachmentId,
	restoreAttachment,
	setKeep,
	type AttachmentTarget,
	type UploadResult
} from '#lib/server/attachments/index.ts';
import { attachmentsDir } from '#lib/server/attachments/service.ts';

/** Ziel des Uploads aus Seite und Formular; wirft 404, wenn es das Ziel nicht gibt. */
export type ResolveTarget = (event: RequestEvent, form: FormData) => AttachmentTarget;

function requirePerson(locals: App.Locals): CurrentPerson {
	if (!locals.person) error(401, 'Nicht angemeldet.');
	return locals.person;
}

/** Live melden: Todos mit ihrer Liste, Anhänge an Terminen unter `calendar`. */
function publishChange(target: AttachmentTarget, personId: string): void {
	if (target.kind === 'event') {
		publish({ topic: 'calendar', personId });
		return;
	}
	const listId = getItemRow(db, target.id)?.listId;
	publish({ topic: 'todos', listId, personId });
}

async function attachmentId(request: Request): Promise<{ form: FormData; id: string }> {
	const form = await request.formData();
	const id = form.get('attachmentId');
	if (!isAttachmentId(id)) error(400, 'Ungültige Anfrage.');
	return { form, id };
}

/**
 * Speichert die Dateifelder `file` eines Formulars am Ziel. Auch beim Anlegen eines Todos
 * oder Termins ohne JavaScript (mit JavaScript lädt der Browser danach einzeln hoch).
 * Meldet nicht live – das übernimmt der Aufrufer.
 */
export async function attachFormFiles(
	locals: App.Locals,
	form: FormData,
	target: AttachmentTarget
): Promise<UploadResult> {
	const files = form
		.getAll('file')
		.filter((f): f is File => f instanceof File && f.size > 0)
		.slice(0, MAX_PER_TARGET + 1);
	if (files.length === 0) return { added: [], errors: [] };
	const uploads = await Promise.all(
		files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))
	);
	return addAttachments(db, attachmentsDir(), target, uploads, actingPersonId(locals));
}

export function attachmentActions(resolveTarget: ResolveTarget) {
	return {
		attachUpload: async (event: RequestEvent) => {
			const me = requirePerson(event.locals);
			const form = await event.request.formData();
			const target = resolveTarget(event, form);
			const result = await attachFormFiles(event.locals, form, target);
			if (result.added.length > 0) publishChange(target, me.id);
			if (result.errors.length > 0) {
				return fail(400, { attachments: { errors: result.errors, added: result.added } });
			}
			return { attachments: { errors: [], added: result.added } };
		},

		attachDelete: async ({ request, locals }: RequestEvent) => {
			const me = requirePerson(locals);
			const { id } = await attachmentId(request);
			const target = deleteAttachment(db, id);
			if (!target) error(404, 'Anhang nicht gefunden.');
			publishChange(target, me.id);
			return { attachmentDeleted: id };
		},

		attachRestore: async ({ request, locals }: RequestEvent) => {
			const me = requirePerson(locals);
			const { id } = await attachmentId(request);
			const target = restoreAttachment(db, id);
			if (!target) {
				return fail(400, {
					attachments: { errors: ['Das Foto ist schon endgültig gelöscht.'], added: [] }
				});
			}
			publishChange(target, me.id);
			return { attachmentRestored: id };
		},

		attachKeep: async ({ request, locals }: RequestEvent) => {
			const me = requirePerson(locals);
			const { form, id } = await attachmentId(request);
			const keep = form.get('keep');
			if (keep !== '1' && keep !== '0') error(400, 'Ungültige Anfrage.');
			const target = setKeep(db, id, keep === '1');
			if (!target) error(404, 'Anhang nicht gefunden.');
			publishChange(target, me.id);
			return { attachmentKept: id };
		}
	};
}
