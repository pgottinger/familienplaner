/**
 * Anhänge: Fotos an Todos und Terminen (Issue #67).
 *
 * - Hochladen prüft Dateityp (erste Bytes), Größe, Anzahl je Ziel und den Platz insgesamt;
 *   erst wird die Datei geschrieben, dann die Zeile angelegt (kein halber Zustand).
 * - Löschen markiert nur (`deleted_at`), damit „Rückgängig“ geht; Zeile und Datei entfernt
 *   der Aufräumjob (`cleanup.ts`).
 * - Ansehen, Hochladen, Löschen und „Behalten“ darf jede angemeldete Person (Entscheidung
 *   im Issue), am Familiengerät ohne „Wer bist du?“ (Issue #65; `created_by` bleibt leer).
 */
import { and, asc, count, eq, inArray, isNotNull, isNull, sql, sum } from 'drizzle-orm';
import { join } from 'node:path';
import type { Db } from '../auth/db-type.ts';
import { attachment, calendarEvent, person, todoItem } from '../db/schema.ts';
import { fileName, removeAttachmentFile, sniffImage, writeAttachmentFile } from './files.ts';
import { deletionDate } from './retention.ts';

export type AttachmentTarget = { kind: 'todo'; id: string } | { kind: 'event'; id: string };

/** Höchstgröße einer Datei. Der Browser verkleinert vorher auf etwa 300–600 KB. */
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
/** Höchstens so viele Fotos je Todo bzw. Termin. */
export const MAX_PER_TARGET = 10;
/** Platz für alle Anhänge zusammen (Schutz der SD-Karte). */
export const MAX_TOTAL_BYTES = 2 * 1024 * 1024 * 1024;

const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Hat die ID das Format einer Anhang-ID (UUID)? */
export function isAttachmentId(value: unknown): value is string {
	return typeof value === 'string' && ID_RE.test(value);
}

export interface UploadFile {
	/** Dateiname aus dem Browser (nur für Fehlermeldungen). */
	name: string;
	bytes: Uint8Array;
}

export interface UploadResult {
	added: string[];
	errors: string[];
}

export interface AttachmentView {
	id: string;
	mime: string;
	size: number;
	/** Zeitpunkt des Hochladens (ms). */
	createdAt: number;
	/** Wer hochgeladen hat; null am Familiengerät oder wenn die Person gelöscht ist. */
	createdByName: string | null;
	keep: boolean;
	/** Löschtag "YYYY-MM-DD"; null = wird nicht automatisch gelöscht. */
	deleteOn: string | null;
}

function targetColumn(target: AttachmentTarget) {
	return target.kind === 'todo'
		? eq(attachment.todoItemId, target.id)
		: eq(attachment.eventId, target.id);
}

/** Letzter Tag des Termins laut Cache; null, wenn es ihn dort nicht gibt. */
function eventEndDate(db: Db, eventId: string): string | null {
	return (
		db
			.select({ endDate: calendarEvent.endDate })
			.from(calendarEvent)
			.where(eq(calendarEvent.id, eventId))
			.get()?.endDate ?? null
	);
}

function targetExists(db: Db, target: AttachmentTarget): boolean {
	if (target.kind === 'event') return eventEndDate(db, target.id) !== null;
	return (
		db.select({ id: todoItem.id }).from(todoItem).where(eq(todoItem.id, target.id)).get() !==
		undefined
	);
}

/** Anzahl (nicht gelöschter) Anhänge am Ziel. */
export function countAttachments(db: Db, target: AttachmentTarget): number {
	return (
		db
			.select({ n: count() })
			.from(attachment)
			.where(and(targetColumn(target), isNull(attachment.deletedAt)))
			.get()?.n ?? 0
	);
}

/** Belegter Platz aller gespeicherten Anhänge (auch gelöschter, bis der Aufräumjob läuft). */
export function totalBytes(db: Db): number {
	return Number(
		db
			.select({ s: sum(attachment.size) })
			.from(attachment)
			.get()?.s ?? 0
	);
}

/** Dateiname ohne Endung, gekürzt – nur für Meldungen. */
function displayName(name: string): string {
	const base = name.replace(/\.[^.]*$/, '').trim() || 'Foto';
	return [...base].length > 40 ? `${[...base].slice(0, 40).join('')}…` : base;
}

function failed(name: string, reason: string): string {
	return `Das Foto „${displayName(name)}“ konnte nicht hochgeladen werden: ${reason}`;
}

const TOO_MANY = `Höchstens ${MAX_PER_TARGET} Fotos je Todo bzw. Termin.`;
const STORAGE_FULL = 'Der Speicher für Anhänge ist voll.';

/**
 * Legt Fotos an einem Todo oder Termin ab. Leere Dateifelder (Formular ohne Auswahl)
 * werden übergangen. Jede Datei wird einzeln geprüft; Fehler kommen als deutsche Sätze
 * zurück, gültige Dateien werden trotzdem gespeichert.
 */
export async function addAttachments(
	db: Db,
	dir: string,
	target: AttachmentTarget,
	files: UploadFile[],
	createdBy: string | null,
	now: Date = new Date(),
	maxTotalBytes = MAX_TOTAL_BYTES
): Promise<UploadResult> {
	const result: UploadResult = { added: [], errors: [] };
	if (!targetExists(db, target)) {
		result.errors.push(
			target.kind === 'todo' ? 'Das Todo gibt es nicht mehr.' : 'Den Termin gibt es nicht mehr.'
		);
		return result;
	}
	for (const file of files) {
		if (file.bytes.length === 0) continue;
		if (file.bytes.length > MAX_FILE_BYTES) {
			result.errors.push(failed(file.name, 'Die Datei ist größer als 5 MB.'));
			continue;
		}
		const mime = sniffImage(file.bytes);
		if (!mime) {
			result.errors.push(failed(file.name, 'Nur Fotos (JPEG, PNG oder WebP) sind möglich.'));
			continue;
		}
		if (countAttachments(db, target) >= MAX_PER_TARGET) {
			result.errors.push(failed(file.name, TOO_MANY));
			continue;
		}
		if (totalBytes(db) + file.bytes.length > maxTotalBytes) {
			result.errors.push(failed(file.name, STORAGE_FULL));
			continue;
		}

		const id = crypto.randomUUID();
		await writeAttachmentFile(dir, id, mime, file.bytes);
		// Nach dem Schreiben erneut prüfen und anlegen (synchron, also ohne Lücke):
		// Ein paralleler Upload oder ein gelöschtes Ziel darf die Grenzen nicht umgehen.
		const error = db.transaction((tx) => {
			if (!targetExists(tx, target)) return 'Das Ziel gibt es nicht mehr.';
			if (countAttachments(tx, target) >= MAX_PER_TARGET) return TOO_MANY;
			if (totalBytes(tx) + file.bytes.length > maxTotalBytes) return STORAGE_FULL;
			tx.insert(attachment)
				.values({
					id,
					todoItemId: target.kind === 'todo' ? target.id : null,
					eventId: target.kind === 'event' ? target.id : null,
					eventEndDate: target.kind === 'event' ? eventEndDate(tx, target.id) : null,
					mime,
					size: file.bytes.length,
					createdBy,
					createdAt: now
				})
				.run();
			return null;
		});
		if (error) {
			await removeAttachmentFile(dir, id, mime);
			result.errors.push(failed(file.name, error));
		} else {
			result.added.push(id);
		}
	}
	return result;
}

/** Anhänge eines Todos oder Termins, älteste zuerst, mit berechnetem Löschtag. */
export function listAttachments(
	db: Db,
	target: AttachmentTarget,
	retentionDays: number
): AttachmentView[] {
	const rows = db
		.select({
			id: attachment.id,
			mime: attachment.mime,
			size: attachment.size,
			createdAt: attachment.createdAt,
			createdByName: person.name,
			keep: attachment.keep,
			eventEndDate: attachment.eventEndDate,
			missingSince: attachment.missingSince,
			doneAt: todoItem.doneAt,
			liveEndDate: calendarEvent.endDate
		})
		.from(attachment)
		.leftJoin(person, eq(person.id, attachment.createdBy))
		.leftJoin(todoItem, eq(todoItem.id, attachment.todoItemId))
		.leftJoin(calendarEvent, eq(calendarEvent.id, attachment.eventId))
		.where(and(targetColumn(target), isNull(attachment.deletedAt)))
		.orderBy(asc(attachment.createdAt), asc(attachment.id))
		.all();
	return rows.map((r) => ({
		id: r.id,
		mime: r.mime,
		size: r.size,
		createdAt: r.createdAt.getTime(),
		createdByName: r.createdByName,
		keep: r.keep,
		deleteOn: deletionDate(
			target.kind === 'todo'
				? { keep: r.keep, todoDoneAt: r.doneAt }
				: {
						keep: r.keep,
						// Der Cache ist aktueller als der zuletzt gemerkte Tag (verschobener Termin).
						eventEndDate: r.liveEndDate ?? r.eventEndDate,
						missingSince: r.liveEndDate ? null : r.missingSince
					},
			retentionDays
		)
	}));
}

function targetOf(row: { todoItemId: string | null; eventId: string | null }): AttachmentTarget {
	return row.todoItemId
		? { kind: 'todo', id: row.todoItemId }
		: { kind: 'event', id: row.eventId ?? '' };
}

/** Ziel eines (nicht gelöschten) Anhangs; null, wenn es ihn nicht gibt. */
export function findAttachmentTarget(db: Db, id: string): AttachmentTarget | null {
	const row = db
		.select({ todoItemId: attachment.todoItemId, eventId: attachment.eventId })
		.from(attachment)
		.where(and(eq(attachment.id, id), isNull(attachment.deletedAt)))
		.get();
	return row ? targetOf(row) : null;
}

/** Löscht mit „Rückgängig“: markiert nur. Gibt das Ziel zurück (null = gab es nicht). */
export function deleteAttachment(
	db: Db,
	id: string,
	now: Date = new Date()
): AttachmentTarget | null {
	const row = db
		.update(attachment)
		.set({ deletedAt: now })
		.where(and(eq(attachment.id, id), isNull(attachment.deletedAt)))
		.returning({ todoItemId: attachment.todoItemId, eventId: attachment.eventId })
		.get();
	return row ? targetOf(row) : null;
}

/** „Rückgängig“: holt einen gelöschten Anhang zurück, solange der Aufräumjob ihn nicht entfernt hat. */
export function restoreAttachment(db: Db, id: string): AttachmentTarget | null {
	const row = db
		.update(attachment)
		.set({ deletedAt: null })
		.where(
			and(
				eq(attachment.id, id),
				// Mit einem gelöschten Todo gelöste Fotos holt nur dessen „Rückgängig“ zurück.
				sql`(${attachment.todoItemId} is not null or ${attachment.eventId} is not null)`
			)
		)
		.returning({ todoItemId: attachment.todoItemId, eventId: attachment.eventId })
		.get();
	return row ? targetOf(row) : null;
}

/** „Behalten“ ein- oder ausschalten. */
export function setKeep(db: Db, id: string, keep: boolean): AttachmentTarget | null {
	const row = db
		.update(attachment)
		.set({ keep })
		.where(and(eq(attachment.id, id), isNull(attachment.deletedAt)))
		.returning({ todoItemId: attachment.todoItemId, eventId: attachment.eventId })
		.get();
	return row ? targetOf(row) : null;
}

/** Datei eines (nicht gelöschten) Anhangs zum Ausliefern. */
export function attachmentFile(
	db: Db,
	dir: string,
	id: string
): { path: string; mime: string; size: number } | null {
	const row = db
		.select({ mime: attachment.mime, size: attachment.size })
		.from(attachment)
		.where(and(eq(attachment.id, id), isNull(attachment.deletedAt)))
		.get();
	return row ? { path: join(dir, fileName(id, row.mime)), mime: row.mime, size: row.size } : null;
}

/** Anzahl der Anhänge (ohne gelöschte) und belegter Platz – für die Einstellungen. */
export function attachmentUsage(db: Db): { count: number; bytes: number } {
	const n =
		db.select({ n: count() }).from(attachment).where(isNull(attachment.deletedAt)).get()?.n ?? 0;
	return { count: n, bytes: totalBytes(db) };
}

/**
 * Vor dem Löschen eines Todos: seine Fotos lösen und als gelöscht markieren, statt sie mit
 * dem Todo zu verlieren (`cascade`). So holt „Rückgängig“ (neues Todo, neue ID) sie mit
 * `reattachTodoAttachments` zurück; sonst entfernt sie der Aufräumjob.
 */
export function detachTodoAttachments(
	db: Db,
	todoItemId: string,
	now: Date = new Date()
): string[] {
	return db
		.update(attachment)
		.set({ todoItemId: null, deletedAt: now })
		.where(and(eq(attachment.todoItemId, todoItemId), isNull(attachment.deletedAt)))
		.returning({ id: attachment.id })
		.all()
		.map((r) => r.id);
}

/** „Rückgängig“ nach dem Löschen eines Todos: gelöste Fotos an das neue Todo hängen. */
export function reattachTodoAttachments(db: Db, todoItemId: string, ids: string[]): number {
	const valid = ids.filter(isAttachmentId).slice(0, MAX_PER_TARGET);
	if (valid.length === 0) return 0;
	return db
		.update(attachment)
		.set({ todoItemId, deletedAt: null })
		.where(
			and(
				inArray(attachment.id, valid),
				isNull(attachment.todoItemId),
				isNull(attachment.eventId),
				isNotNull(attachment.deletedAt)
			)
		)
		.run().changes;
}
