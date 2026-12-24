import { mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { createTestDb } from '../auth/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import { attachment, person } from '../db/schema.ts';
import { addItem, createList, deleteItem, setDone } from '../todos/index.ts';
import type { EventsPage, GoogleEvent, ListEvents } from '../calendar/google.ts';
import { syncCalendar } from '../calendar/sync.ts';
import {
	MAX_FILE_BYTES,
	MAX_PER_TARGET,
	addAttachments,
	attachmentFile,
	attachmentsDirFor,
	cleanupAttachments,
	deleteAttachment,
	deletionDate,
	detachTodoAttachments,
	findAttachmentTarget,
	reattachTodoAttachments,
	getRetentionDays,
	listAttachments,
	parseRetentionDays,
	restoreAttachment,
	setKeep,
	setRetentionDays,
	sniffImage,
	type AttachmentTarget
} from './index.ts';

const NOW = new Date('2026-12-11T09:00:00Z'); // 10:00 MEZ
const DAY = 86_400_000;
const CAL = 'familie@group.calendar.google.com';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const WEBP = new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ');
const jpeg = (name = 'IMG_1.jpg') => ({ name, bytes: JPEG });

function addPerson(db: Db, name: string) {
	return db
		.insert(person)
		.values({ name, kuerzel: name[0], farbe: '#2563eb', pinHash: 'x' })
		.returning({ id: person.id })
		.get().id;
}

function ev(id: string, date: string, status = 'confirmed'): GoogleEvent {
	return {
		id,
		status,
		summary: id,
		updated: '2026-12-01T00:00:00Z',
		start: { date },
		end: { date }
	};
}

/** Kalender-Cache über den echten Abgleich füllen (Fake-API mit einer Seite). */
async function syncEvents(db: Db, now: Date, ...items: GoogleEvent[]) {
	const page: EventsPage = { items, nextSyncToken: `t${now.getTime()}` };
	const listEvents: ListEvents = () => Promise.resolve(page);
	await syncCalendar(db, CAL, listEvents, now);
}

/** Änderungszeit aller Dateien setzen (der Job vergleicht sie mit `now`). */
async function touchAll(dir: string, time: Date) {
	for (const f of await readdir(dir)) await utimes(join(dir, f), time, time);
}

describe('Anhänge', () => {
	let db: Db;
	let dir: string;
	let anna: string;
	let todo: AttachmentTarget;
	let todoId: string;

	beforeEach(async () => {
		db = createTestDb();
		dir = await mkdtemp(join(tmpdir(), 'fp-anhaenge-'));
		anna = addPerson(db, 'Anna');
		const list = createList(db, 'Schule');
		todoId = addItem(
			db,
			list,
			{ title: 'Elternbrief', note: null, dueDate: null, assigneeIds: [] },
			anna
		);
		todo = { kind: 'todo', id: todoId };
		vi.spyOn(console, 'log').mockImplementation(() => {});
	});
	afterEach(async () => {
		vi.restoreAllMocks();
		await rm(dir, { recursive: true, force: true });
	});

	describe('Dateityp', () => {
		it('erkennt JPEG, PNG und WebP an den ersten Bytes', () => {
			expect(sniffImage(JPEG)).toBe('image/jpeg');
			expect(sniffImage(PNG)).toBe('image/png');
			expect(sniffImage(WEBP)).toBe('image/webp');
		});

		it.each([
			['GIF', new TextEncoder().encode('GIF89a......')],
			['SVG', new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg">')],
			['HTML', new TextEncoder().encode('<!doctype html><script>')],
			['PDF', new TextEncoder().encode('%PDF-1.7')],
			['leer', new Uint8Array()],
			['RIFF ohne WEBP', new TextEncoder().encode('RIFF\0\0\0\0WAVE')]
		])('lehnt %s ab', (_name, bytes) => {
			expect(sniffImage(bytes)).toBeNull();
		});

		it('der Ordner liegt neben der Datenbank', () => {
			expect(attachmentsDirFor('/data/familienplaner.db')).toBe('/data/anhaenge');
		});
	});

	describe('Hochladen', () => {
		it('speichert Datei und Zeile, mit Person und Zeitpunkt', async () => {
			const r = await addAttachments(db, dir, todo, [jpeg()], anna, NOW);
			expect(r.errors).toEqual([]);
			expect(r.added).toHaveLength(1);
			expect(await readdir(dir)).toEqual([`${r.added[0]}.jpg`]);
			const [view] = listAttachments(db, todo, 30);
			expect(view).toMatchObject({
				id: r.added[0],
				mime: 'image/jpeg',
				size: JPEG.length,
				createdAt: NOW.getTime(),
				createdByName: 'Anna',
				keep: false,
				deleteOn: null
			});
		});

		it('ohne Person (Familiengerät) bleibt „hochgeladen von“ leer', async () => {
			await addAttachments(db, dir, todo, [jpeg()], null, NOW);
			expect(listAttachments(db, todo, 30)[0].createdByName).toBeNull();
		});

		it('nimmt den Dateityp aus den Bytes, nicht aus dem Namen', async () => {
			const r = await addAttachments(db, dir, todo, [{ name: 'foto.jpg', bytes: PNG }], anna);
			expect(await readdir(dir)).toEqual([`${r.added[0]}.png`]);
		});

		it('lehnt fremde Dateitypen mit Meldung ab und speichert nichts', async () => {
			const html = new TextEncoder().encode('<html><script>alert(1)</script>');
			const r = await addAttachments(db, dir, todo, [{ name: 'x.jpg', bytes: html }], anna);
			expect(r.added).toEqual([]);
			expect(r.errors).toEqual([
				'Das Foto „x“ konnte nicht hochgeladen werden: Nur Fotos (JPEG, PNG oder WebP) sind möglich.'
			]);
			expect(await readdir(dir)).toEqual([]);
		});

		it('lehnt Dateien über 5 MB ab, genau 5 MB gehen', async () => {
			const big = new Uint8Array(MAX_FILE_BYTES + 1);
			big.set(JPEG);
			const exact = big.subarray(0, MAX_FILE_BYTES);
			const r = await addAttachments(
				db,
				dir,
				todo,
				[
					{ name: 'IMG_2041.HEIC', bytes: big },
					{ name: 'ok.jpg', bytes: exact }
				],
				anna
			);
			expect(r.errors).toEqual([
				'Das Foto „IMG_2041“ konnte nicht hochgeladen werden: Die Datei ist größer als 5 MB.'
			]);
			expect(r.added).toHaveLength(1);
		});

		it('übergeht leere Dateifelder (Formular ohne Auswahl)', async () => {
			const r = await addAttachments(db, dir, todo, [{ name: '', bytes: new Uint8Array() }], anna);
			expect(r).toEqual({ added: [], errors: [] });
		});

		it('höchstens 10 Fotos je Todo; gelöschte zählen nicht mit', async () => {
			const files = Array.from({ length: MAX_PER_TARGET + 1 }, (_, i) => jpeg(`f${i}.jpg`));
			const r = await addAttachments(db, dir, todo, files, anna);
			expect(r.added).toHaveLength(MAX_PER_TARGET);
			expect(r.errors).toEqual([
				'Das Foto „f10“ konnte nicht hochgeladen werden: Höchstens 10 Fotos je Todo bzw. Termin.'
			]);
			deleteAttachment(db, r.added[0], NOW);
			const again = await addAttachments(db, dir, todo, [jpeg()], anna);
			expect(again.added).toHaveLength(1);
		});

		it('meldet ein fehlendes Todo', async () => {
			const r = await addAttachments(
				db,
				dir,
				{ kind: 'todo', id: 'gibt-es-nicht' },
				[jpeg()],
				anna
			);
			expect(r.errors).toEqual(['Das Todo gibt es nicht mehr.']);
		});

		it('an Termine nur, wenn es den Termin im Kalender gibt', async () => {
			const none = await addAttachments(db, dir, { kind: 'event', id: 'e1' }, [jpeg()], anna);
			expect(none.errors).toEqual(['Den Termin gibt es nicht mehr.']);
			await syncEvents(db, NOW, ev('e1', '2026-12-20'));
			const r = await addAttachments(db, dir, { kind: 'event', id: 'e1' }, [jpeg()], anna);
			expect(r.added).toHaveLength(1);
		});
	});

	describe('Löschen, Rückgängig, Behalten', () => {
		it('Löschen blendet aus, „Rückgängig“ holt zurück', async () => {
			const [id] = (await addAttachments(db, dir, todo, [jpeg()], anna)).added;
			expect(deleteAttachment(db, id, NOW)).toEqual(todo);
			expect(listAttachments(db, todo, 30)).toEqual([]);
			expect(attachmentFile(db, dir, id)).toBeNull();
			expect(findAttachmentTarget(db, id)).toBeNull();
			expect(deleteAttachment(db, id, NOW)).toBeNull();
			expect(restoreAttachment(db, id)).toEqual(todo);
			expect(listAttachments(db, todo, 30)).toHaveLength(1);
			expect(attachmentFile(db, dir, id)).toEqual({
				path: join(dir, `${id}.jpg`),
				mime: 'image/jpeg',
				size: JPEG.length
			});
		});

		it('Todo löschen und „Rückgängig“: die Fotos kommen mit dem neuen Todo zurück', async () => {
			const { added } = await addAttachments(db, dir, todo, [jpeg(), jpeg()], anna, NOW);
			const ids = detachTodoAttachments(db, todoId, NOW);
			expect(ids.sort()).toEqual([...added].sort());
			deleteItem(db, todoId);
			// Gelöste Fotos lassen sich nicht einzeln zurückholen (kein Ziel mehr).
			expect(restoreAttachment(db, ids[0])).toBeNull();
			const list = createList(db, 'Neu');
			const again = addItem(
				db,
				list,
				{ title: 'Elternbrief', note: null, dueDate: null, assigneeIds: [] },
				anna
			);
			expect(reattachTodoAttachments(db, again, [...ids, 'kaputt'])).toBe(2);
			expect(listAttachments(db, { kind: 'todo', id: again }, 30)).toHaveLength(2);
			// Ein zweites Mal geht nichts (schon wieder angehängt).
			expect(reattachTodoAttachments(db, again, ids)).toBe(0);
			expect(reattachTodoAttachments(db, again, [])).toBe(0);
		});

		it('ohne „Rückgängig“ entfernt der Aufräumjob die gelösten Fotos', async () => {
			await addAttachments(db, dir, todo, [jpeg()], anna, NOW);
			detachTodoAttachments(db, todoId, NOW);
			deleteItem(db, todoId);
			const r = await cleanupAttachments(db, dir, new Date(NOW.getTime() + DAY));
			expect(r.deleted).toBe(1);
			expect(await readdir(dir)).toEqual([]);
		});

		it('„Behalten“ schaltet um und gilt nur für vorhandene Anhänge', async () => {
			const [id] = (await addAttachments(db, dir, todo, [jpeg()], anna)).added;
			expect(setKeep(db, id, true)).toEqual(todo);
			expect(listAttachments(db, todo, 30)[0].keep).toBe(true);
			expect(setKeep(db, 'unbekannt', true)).toBeNull();
		});
	});

	describe('Löschfristen', () => {
		it('Todo: offen nie, erledigt 30 Tage nach dem Erledigen (Berliner Tag)', async () => {
			await addAttachments(db, dir, todo, [jpeg()], anna);
			expect(listAttachments(db, todo, 30)[0].deleteOn).toBeNull();
			// 23:30 MEZ am 11.12. ist in UTC noch der 11., 00:30 MEZ am 12.12. aber schon der 12.
			setDone(db, todoId, true, anna, new Date('2026-12-11T23:30:00Z'));
			expect(listAttachments(db, todo, 30)[0].deleteOn).toBe('2027-01-11');
		});

		it('Termin: 30 Tage nach dem letzten Tag, bei Behalten nie', () => {
			expect(deletionDate({ keep: false, eventEndDate: '2026-12-20' }, 30)).toBe('2027-01-19');
			expect(deletionDate({ keep: true, eventEndDate: '2026-12-20' }, 30)).toBeNull();
			expect(deletionDate({ keep: false, todoDoneAt: null }, 30)).toBeNull();
			expect(deletionDate({ keep: false }, 30)).toBeNull();
		});

		it('fehlender Termin: 7 Tage nach dem Fehlen, außer die Frist endet früher', () => {
			const missingSince = new Date('2026-12-11T09:00:00Z');
			expect(deletionDate({ keep: false, eventEndDate: '2027-03-01', missingSince }, 30)).toBe(
				'2026-12-18'
			);
			expect(deletionDate({ keep: false, eventEndDate: '2026-11-01', missingSince }, 30)).toBe(
				'2026-12-01'
			);
		});

		it('Schaltjahr und Jahreswechsel', () => {
			expect(deletionDate({ keep: false, eventEndDate: '2028-01-30' }, 30)).toBe('2028-02-29');
			expect(deletionDate({ keep: false, eventEndDate: '2026-12-31' }, 1)).toBe('2027-01-01');
		});

		it('Frist als Einstellung: Standard 30, gültig 1–365', () => {
			expect(getRetentionDays(db)).toBe(30);
			setRetentionDays(db, 60, anna);
			expect(getRetentionDays(db)).toBe(60);
			expect(parseRetentionDays(' 14 ')).toBe(14);
			for (const bad of ['0', '366', '-1', '3.5', 'abc', '', null, '1000']) {
				expect(parseRetentionDays(bad)).toBeNull();
			}
		});
	});

	describe('Aufräumjob', () => {
		const later = (days: number) => new Date(NOW.getTime() + days * DAY);

		it('entfernt Anhänge erledigter Todos nach Ablauf der Frist, Behalten bleibt', async () => {
			const [a, b] = (await addAttachments(db, dir, todo, [jpeg(), jpeg()], anna, NOW)).added;
			setKeep(db, b, true);
			setDone(db, todoId, true, anna, NOW);
			expect((await cleanupAttachments(db, dir, later(29))).expired).toBe(0);
			const r = await cleanupAttachments(db, dir, later(30));
			expect(r.expired).toBe(1);
			expect(await readdir(dir)).toEqual([`${b}.jpg`]);
			expect(findAttachmentTarget(db, a)).toBeNull();
		});

		it('nutzt die eingestellte Frist', async () => {
			await addAttachments(db, dir, todo, [jpeg()], anna, NOW);
			setDone(db, todoId, true, anna, NOW);
			setRetentionDays(db, 7, anna);
			expect((await cleanupAttachments(db, dir, later(7))).expired).toBe(1);
		});

		it('gelöschte Anhänge erst nach der Zeit für „Rückgängig“ endgültig', async () => {
			const [id] = (await addAttachments(db, dir, todo, [jpeg()], anna, NOW)).added;
			deleteAttachment(db, id, NOW);
			expect((await cleanupAttachments(db, dir, new Date(NOW.getTime() + 60_000))).deleted).toBe(0);
			const r = await cleanupAttachments(db, dir, later(1));
			expect(r.deleted).toBe(1);
			expect(await readdir(dir)).toEqual([]);
			expect(restoreAttachment(db, id)).toBeNull();
		});

		it('gelöschtes Todo: Zeile sofort weg, Datei räumt der Job auf', async () => {
			await addAttachments(db, dir, todo, [jpeg()], anna, NOW);
			await touchAll(dir, NOW);
			deleteItem(db, todoId);
			expect(db.select().from(attachment).all()).toEqual([]);
			// Gerade geschriebene Dateien bleiben (könnten zu einem laufenden Upload gehören).
			expect((await cleanupAttachments(db, dir, NOW)).orphanFiles).toBe(0);
			expect((await cleanupAttachments(db, dir, later(1))).orphanFiles).toBe(1);
			expect(await readdir(dir)).toEqual([]);
		});

		it('verwaiste und abgebrochene Dateien weg, fremde Dateien bleiben', async () => {
			const id = crypto.randomUUID();
			await writeFile(join(dir, `${id}.jpg`), JPEG);
			await writeFile(join(dir, `${id}.abc123.tmp`), JPEG);
			await writeFile(join(dir, 'notiz.txt'), 'x');
			await touchAll(dir, new Date(NOW.getTime() - 2 * 3600_000));
			const r = await cleanupAttachments(db, dir, NOW);
			expect(r.orphanFiles).toBe(2);
			expect(await readdir(dir)).toEqual(['notiz.txt']);
		});

		it('entfernt Zeilen, deren Datei fehlt', async () => {
			const [id] = (await addAttachments(db, dir, todo, [jpeg()], anna, NOW)).added;
			await rm(join(dir, `${id}.jpg`));
			expect((await cleanupAttachments(db, dir, NOW)).missingFiles).toBe(0);
			expect((await cleanupAttachments(db, dir, later(1))).missingFiles).toBe(1);
			expect(listAttachments(db, todo, 30)).toEqual([]);
		});

		it('ohne Ordner läuft er ohne Fehler', async () => {
			const r = await cleanupAttachments(db, join(dir, 'fehlt'), NOW);
			expect(r).toEqual({
				expired: 0,
				deleted: 0,
				orphanFiles: 0,
				missingFiles: 0,
				eventsMissing: 0
			});
		});
	});

	describe('Aufräumjob und Termine', () => {
		const event: AttachmentTarget = { kind: 'event', id: 'e1' };
		const at = (date: string) => new Date(`${date}T09:00:00Z`);

		it('Termin: 30 Tage nach dem Ende, verschobener Termin zählt neu', async () => {
			await syncEvents(db, NOW, ev('e1', '2026-12-20'));
			await addAttachments(db, dir, event, [jpeg()], anna, NOW);
			expect(listAttachments(db, event, 30)[0].deleteOn).toBe('2027-01-19');
			// Verschoben auf den 10.01.
			await syncEvents(db, at('2026-12-15'), ev('e1', '2027-01-10'));
			expect(listAttachments(db, event, 30)[0].deleteOn).toBe('2027-02-09');
			await cleanupAttachments(db, dir, at('2026-12-15'));
			const row = db.select().from(attachment).where(eq(attachment.eventId, 'e1')).get();
			expect(row?.eventEndDate).toBe('2027-01-10');
		});

		it('abgesagter Termin: nach 7 Tagen ohne Termin weg', async () => {
			await syncEvents(db, NOW, ev('e1', '2027-03-01'));
			await addAttachments(db, dir, event, [jpeg()], anna, NOW);
			await syncEvents(db, at('2026-12-12'), ev('e1', '2027-03-01', 'cancelled'));
			const first = await cleanupAttachments(db, dir, at('2026-12-12'));
			expect(first.eventsMissing).toBe(1);
			expect(listAttachments(db, event, 30)[0].deleteOn).toBe('2026-12-19');
			await syncEvents(db, at('2026-12-18'));
			expect((await cleanupAttachments(db, dir, at('2026-12-18'))).expired).toBe(0);
			await syncEvents(db, at('2026-12-19'));
			expect((await cleanupAttachments(db, dir, at('2026-12-19'))).expired).toBe(1);
		});

		it('taucht der Termin wieder auf (Neuabgleich), läuft die Frist normal weiter', async () => {
			await syncEvents(db, NOW, ev('e1', '2027-03-01'));
			await addAttachments(db, dir, event, [jpeg()], anna, NOW);
			await syncEvents(db, at('2026-12-12'), ev('e1', '2027-03-01', 'cancelled'));
			await cleanupAttachments(db, dir, at('2026-12-12'));
			await syncEvents(db, at('2026-12-13'), ev('e1', '2027-03-01'));
			await cleanupAttachments(db, dir, at('2026-12-13'));
			const row = db.select().from(attachment).where(eq(attachment.eventId, 'e1')).get();
			expect(row?.missingSince).toBeNull();
			expect((await cleanupAttachments(db, dir, at('2026-12-25'))).expired).toBe(0);
		});

		it('ohne frischen Abgleich (Kalender gestört) gilt kein Termin als fehlend', async () => {
			await syncEvents(db, NOW, ev('e1', '2027-03-01'));
			await addAttachments(db, dir, event, [jpeg()], anna, NOW);
			await syncEvents(db, at('2026-12-12'), ev('e1', '2027-03-01', 'cancelled'));
			// Zwei Tage später ohne weiteren Abgleich.
			expect((await cleanupAttachments(db, dir, at('2026-12-14'))).eventsMissing).toBe(0);
		});

		it('alte Termine außerhalb des Abgleich-Fensters gelten nicht als fehlend', async () => {
			setRetentionDays(db, 200, anna);
			await syncEvents(db, NOW, ev('e1', '2026-12-12'));
			await addAttachments(db, dir, event, [jpeg()], anna, NOW);
			// 100 Tage später ist der Termin beim Voll-Abgleich herausgefallen.
			const much = at('2027-03-22');
			await syncEvents(db, much);
			const r = await cleanupAttachments(db, dir, much);
			expect(r).toMatchObject({ eventsMissing: 0, expired: 0 });
			expect(listAttachments(db, event, 200)[0].deleteOn).toBe('2027-06-30');
		});
	});
});
