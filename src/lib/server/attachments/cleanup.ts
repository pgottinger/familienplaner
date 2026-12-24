/**
 * Täglicher Aufräumjob der Anhänge (Issue #67):
 *
 * 1. Termine abgleichen: Gibt es den Termin im Cache, merkt er sich dessen letzten Tag; fehlt
 *    er (gelöscht oder abgesagt), beginnt die Frist von 7 Tagen (`missing_since`). Das
 *    passiert nur bei frischem Cache und nur für Termine, die im Zeitfenster des
 *    Abgleichs liegen müssten – alte Termine fallen beim Voll-Abgleich bewusst heraus.
 * 2. Abgelaufene Anhänge (Löschtag erreicht, nicht „Behalten“) entfernen.
 * 3. Gelöschte Anhänge (nach der Zeit für „Rückgängig“) endgültig entfernen.
 * 4. Dateien ohne Zeile entfernen (gelöschte Todos, Zurückrollen eines Updates, abgebrochene
 *    Uploads) – nur, wenn sie älter als eine Stunde sind, damit kein laufender Upload stört.
 * 5. Zeilen ohne Datei entfernen.
 */
import { and, eq, isNotNull, isNull, lt } from 'drizzle-orm';
import { join } from 'node:path';
import { rm } from 'node:fs/promises';
import type { Db } from '../auth/db-type.ts';
import { attachment, calendarEvent, calendarSyncState, todoItem } from '../db/schema.ts';
import { addDays } from '../calendar/time.ts';
import { PAST_DAYS, STATE_ID } from '../calendar/sync.ts';
import { todayInBerlin } from '../todos/dates.ts';
import { fileName, listStoredFiles } from './files.ts';
import { deletionDate, isExpired } from './retention.ts';
import { getRetentionDays } from './settings.ts';

/** So lange bleibt ein gelöschter Anhang für „Rückgängig“ (die Leiste zeigt 8 s). */
export const UNDO_KEEP_MS = 60 * 60 * 1000;
/** Jüngere Dateien ohne Zeile könnten gerade hochgeladen werden. */
export const ORPHAN_MIN_AGE_MS = 60 * 60 * 1000;
/** Nur bei einem Abgleich innerhalb dieser Zeit gilt ein fehlender Termin als gelöscht. */
const CALENDAR_FRESH_MS = 24 * 60 * 60 * 1000;
/** Abstand zum Rand des Abgleich-Fensters (Termine knapp davor fallen evtl. schon heraus). */
const WINDOW_MARGIN_DAYS = 2;

export interface CleanupResult {
	/** Abgelaufen (Löschtag erreicht). */
	expired: number;
	/** Gelöscht und nicht zurückgeholt. */
	deleted: number;
	/** Dateien ohne Zeile. */
	orphanFiles: number;
	/** Zeilen ohne Datei. */
	missingFiles: number;
	/** Termine, die neu als fehlend markiert wurden. */
	eventsMissing: number;
}

function calendarIsFresh(db: Db, now: Date): boolean {
	const state = db
		.select({ lastSyncAt: calendarSyncState.lastSyncAt })
		.from(calendarSyncState)
		.where(eq(calendarSyncState.id, STATE_ID))
		.get();
	const last = state?.lastSyncAt?.getTime();
	return last !== undefined && now.getTime() - last < CALENDAR_FRESH_MS;
}

/** Schritt 1: Termine abgleichen. Gibt die Zahl neu fehlender Termine zurück. */
function trackEvents(db: Db, now: Date): number {
	const today = todayInBerlin(now);
	const fresh = calendarIsFresh(db, now);
	const windowStart = addDays(today, -(PAST_DAYS - WINDOW_MARGIN_DAYS));
	const rows = db
		.select({
			id: attachment.id,
			eventEndDate: attachment.eventEndDate,
			missingSince: attachment.missingSince,
			liveEndDate: calendarEvent.endDate
		})
		.from(attachment)
		.leftJoin(calendarEvent, eq(calendarEvent.id, attachment.eventId))
		.where(and(isNotNull(attachment.eventId), isNull(attachment.deletedAt)))
		.all();
	let marked = 0;
	for (const r of rows) {
		if (r.liveEndDate) {
			if (r.liveEndDate !== r.eventEndDate || r.missingSince) {
				db.update(attachment)
					.set({ eventEndDate: r.liveEndDate, missingSince: null })
					.where(eq(attachment.id, r.id))
					.run();
			}
		} else if (
			fresh &&
			!r.missingSince &&
			(r.eventEndDate === null || r.eventEndDate >= windowStart)
		) {
			db.update(attachment).set({ missingSince: now }).where(eq(attachment.id, r.id)).run();
			marked++;
		}
	}
	return marked;
}

/** Schritte 2 und 3: Zeilen, die weg können (abgelaufen bzw. gelöscht). */
function dueRows(db: Db, now: Date): { expired: string[]; deleted: string[] } {
	const today = todayInBerlin(now);
	const days = getRetentionDays(db);
	const rows = db
		.select({
			id: attachment.id,
			todoItemId: attachment.todoItemId,
			keep: attachment.keep,
			eventEndDate: attachment.eventEndDate,
			missingSince: attachment.missingSince,
			doneAt: todoItem.doneAt
		})
		.from(attachment)
		.leftJoin(todoItem, eq(todoItem.id, attachment.todoItemId))
		.where(isNull(attachment.deletedAt))
		.all();
	const expired = rows
		.filter((r) =>
			isExpired(
				deletionDate(
					r.todoItemId
						? { keep: r.keep, todoDoneAt: r.doneAt }
						: { keep: r.keep, eventEndDate: r.eventEndDate, missingSince: r.missingSince },
					days
				),
				today
			)
		)
		.map((r) => r.id);
	const deleted = db
		.select({ id: attachment.id })
		.from(attachment)
		.where(lt(attachment.deletedAt, new Date(now.getTime() - UNDO_KEEP_MS)))
		.all()
		.map((r) => r.id);
	return { expired, deleted };
}

/** Räumt Anhänge und Dateien auf (siehe Dateikopf). Wirft nur bei Fehlern im Dateisystem. */
export async function cleanupAttachments(
	db: Db,
	dir: string,
	now: Date = new Date()
): Promise<CleanupResult> {
	const eventsMissing = trackEvents(db, now);
	const { expired, deleted } = dueRows(db, now);
	const remove = new Set([...expired, ...deleted]);

	// Erst die Zeilen, dann die Dateien: Eine übrig gebliebene Datei räumt der nächste Lauf
	// als verwaist auf, eine Zeile ohne Datei wäre ein kaputtes Vorschaubild.
	const mimes = new Map<string, string>();
	db.transaction((tx) => {
		for (const id of remove) {
			const row = tx
				.delete(attachment)
				.where(eq(attachment.id, id))
				.returning({ mime: attachment.mime })
				.get();
			if (row) mimes.set(id, row.mime);
		}
	});
	for (const [id, mime] of mimes) await rm(join(dir, fileName(id, mime)), { force: true });

	// Verwaiste Dateien und Zeilen ohne Datei.
	const known = new Map(
		db
			.select({ id: attachment.id, mime: attachment.mime })
			.from(attachment)
			.all()
			.map((r) => [r.id, r.mime])
	);
	const files = await listStoredFiles(dir);
	let orphanFiles = 0;
	const present = new Set<string>();
	for (const f of files) {
		if (f.id === null) continue; // fremde Datei: nicht anfassen
		const old = now.getTime() - f.modifiedAt.getTime() >= ORPHAN_MIN_AGE_MS;
		const mime = known.get(f.id);
		const belongs = !f.temporary && mime !== undefined && f.name === fileName(f.id, mime);
		if (belongs) {
			present.add(f.id);
		} else if (old) {
			await rm(join(dir, f.name), { force: true });
			orphanFiles++;
		}
	}
	let missingFiles = 0;
	const cutoff = new Date(now.getTime() - ORPHAN_MIN_AGE_MS);
	for (const id of known.keys()) {
		if (present.has(id)) continue;
		// Nur ältere Zeilen: eine ganz neue könnte zu einem Upload gehören, der gerade läuft.
		const gone = db
			.delete(attachment)
			.where(and(eq(attachment.id, id), lt(attachment.createdAt, cutoff)))
			.run();
		missingFiles += gone.changes;
	}

	const result = {
		expired: expired.length,
		deleted: deleted.length,
		orphanFiles,
		missingFiles,
		eventsMissing
	};
	if (Object.values(result).some((n) => n > 0)) {
		console.log(
			`[anhaenge] Aufräumen: ${result.expired} abgelaufen, ${result.deleted} gelöscht, ` +
				`${result.orphanFiles} verwaiste Dateien, ${result.missingFiles} ohne Datei, ` +
				`${result.eventsMissing} Termine fehlen`
		);
	}
	return result;
}
