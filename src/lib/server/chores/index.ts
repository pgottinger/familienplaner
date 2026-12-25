/**
 * Wochenaufgaben (Phase 4): Aufgaben anlegen und ändern, Zuständigkeit je Zeitraum
 * berechnen, abhaken und übernehmen. Zeiträume und Rotation: `#lib/chores/periods.ts`.
 */
import { and, asc, eq, gte, inArray, lte, max } from 'drizzle-orm';
import { chore, choreOccurrence, chorePerson, type Chore } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { formString } from '../auth/persons.ts';
import { logChoreDone, unlogChoreDone } from '../score/log.ts';
import { CHORE_POINTS_MAX, CHORE_POINTS_MIN, POINTS } from '../../score/points.ts';
import { mayUndoFor, toActor, type ActorRef, type ChangeResult } from '../../score/undo.ts';
import { listPersonRefs, type PersonRef } from '../auth/persons.ts';
import { addDays } from '../../dates.ts';
import {
	addUnits,
	approxDays,
	frequencyLabel,
	parsePeriod,
	periodEnd,
	periodStart,
	periodValue,
	rotationIndex,
	rotationLabel,
	sortByFrequency,
	startOfUnit,
	type Period
} from '../../chores/periods.ts';

export type AssignMode = 'rotation' | 'fixed' | 'open';
const MODES: AssignMode[] = ['rotation', 'fixed', 'open'];

export const NAME_MAX = 100;
export const NOTE_MAX = 500;

// ---------------------------------------------------------------------------
// Formular
// ---------------------------------------------------------------------------

/** Formularwerte (auch zum erneuten Anzeigen nach Fehlern). */
export interface ChoreFormValues {
	name: string;
	note: string;
	/** Wie oft, z. B. "week:1". */
	frequency: string;
	/** Punkte je Erledigung (als Text, damit Fehleingaben wieder angezeigt werden). */
	points: string;
	mode: AssignMode;
	/** Wechsel bei „Reihum“, z. B. "week:1". */
	rotation: string;
	/** Reihenfolge bei „Reihum“. */
	rotationPersonIds: string[];
	/** Wer bei „Reihum“ jetzt dran ist. */
	currentId: string;
	fixedPersonIds: string[];
}

export type ChoreErrors = Partial<
	Record<
		| 'name'
		| 'note'
		| 'frequency'
		| 'points'
		| 'mode'
		| 'rotation'
		| 'rotationPersons'
		| 'fixedPersons',
		string
	>
>;

function uniqueValues(form: FormData, key: string): string[] {
	return [
		...new Set(form.getAll(key).filter((v): v is string => typeof v === 'string' && v !== ''))
	];
}

/** Vorbelegung für eine neue Aufgabe: wöchentlich, reihum über alle Personen. */
export function newChoreValues(db: Db): ChoreFormValues {
	const ids = listPersonRefs(db).map((p) => p.id);
	return {
		name: '',
		note: '',
		frequency: 'week:1',
		points: String(POINTS.chore),
		mode: 'rotation',
		rotation: 'week:1',
		rotationPersonIds: ids,
		currentId: ids[0] ?? '',
		fixedPersonIds: []
	};
}

/**
 * Liest und prüft das Aufgaben-Formular: `name`, `note`, `frequency`, `points`, `mode`,
 * `rotation`, mehrfach `rotationPerson` (in Reihenfolge), `current`, mehrfach `fixedPerson`.
 */
export function parseChoreForm(
	db: Db,
	form: FormData
): { values: ChoreFormValues; errors: ChoreErrors } {
	const modeRaw = formString(form, 'mode');
	const values: ChoreFormValues = {
		name: formString(form, 'name'),
		note: formString(form, 'note'),
		frequency: formString(form, 'frequency'),
		// Leer (oder Formular ohne das Feld, z. B. noch alte Seite im Browser): Standard.
		points: formString(form, 'points') || String(POINTS.chore),
		mode: (MODES as string[]).includes(modeRaw) ? (modeRaw as AssignMode) : 'rotation',
		rotation: formString(form, 'rotation'),
		rotationPersonIds: uniqueValues(form, 'rotationPerson'),
		currentId: formString(form, 'current'),
		fixedPersonIds: uniqueValues(form, 'fixedPerson')
	};

	const errors: ChoreErrors = {};
	if (!values.name) errors.name = 'Bitte einen Namen eingeben.';
	else if ([...values.name].length > NAME_MAX)
		errors.name = `Der Name darf höchstens ${NAME_MAX} Zeichen haben.`;
	if ([...values.note].length > NOTE_MAX)
		errors.note = `Die Notiz darf höchstens ${NOTE_MAX} Zeichen haben.`;
	const frequency = parsePeriod(values.frequency);
	if (!frequency) errors.frequency = 'Bitte auswählen, wie oft die Aufgabe anfällt.';
	if (parsePoints(values.points) === null)
		errors.points = `Bitte eine ganze Zahl von ${CHORE_POINTS_MIN} bis ${CHORE_POINTS_MAX} eingeben.`;
	if (!(MODES as string[]).includes(modeRaw)) errors.mode = 'Bitte die Zuständigkeit auswählen.';

	const knownIds = new Set(listPersonRefs(db).map((p) => p.id));
	if (values.mode === 'rotation') {
		const rotation = parsePeriod(values.rotation);
		if (!rotation) errors.rotation = 'Bitte auswählen, wie oft gewechselt wird.';
		else if (frequency && approxDays(rotation) < approxDays(frequency))
			errors.rotation = 'Es kann nicht öfter gewechselt werden, als die Aufgabe anfällt.';
		const ids = values.rotationPersonIds;
		if (ids.some((id) => !knownIds.has(id))) errors.rotationPersons = 'Unbekannte Person.';
		else if (ids.length < 2)
			errors.rotationPersons = 'Für „Reihum“ bitte mindestens zwei Personen auswählen.';
		// Wer jetzt dran ist, muss mitmachen; sonst die erste Person der Reihe.
		if (!ids.includes(values.currentId)) values.currentId = ids[0] ?? '';
	} else if (values.mode === 'fixed') {
		const ids = values.fixedPersonIds;
		if (ids.some((id) => !knownIds.has(id))) errors.fixedPersons = 'Unbekannte Person.';
		else if (ids.length === 0) errors.fixedPersons = 'Bitte mindestens eine Person auswählen.';
	}
	return { values, errors };
}

/** Punkte aus dem Formular; null, wenn keine ganze Zahl im erlaubten Bereich. */
export function parsePoints(value: string): number | null {
	if (!/^\d{1,3}$/.test(value)) return null;
	const n = Number(value);
	return n >= CHORE_POINTS_MIN && n <= CHORE_POINTS_MAX ? n : null;
}

export function choreFrequency(c: Chore): Period {
	return parsePeriod(`${c.frequencyUnit}:${c.frequencyCount}`) ?? { unit: 'week', count: 1 };
}

function choreRotation(c: Chore): Period | null {
	return c.rotationUnit && c.rotationCount
		? { unit: c.rotationUnit as Period['unit'], count: c.rotationCount }
		: null;
}

function personIdsOf(db: Db, choreId: string): string[] {
	return db
		.select({ id: chorePerson.personId })
		.from(chorePerson)
		.where(eq(chorePerson.choreId, choreId))
		.orderBy(asc(chorePerson.position))
		.all()
		.map((r) => r.id);
}

/** Stelle der Person, die am `date` dran ist (-1 ohne Rotation). */
function currentRotationIndex(c: Chore, size: number, date: string): number {
	const rotation = choreRotation(c);
	if (c.assignMode !== 'rotation' || !rotation || !c.rotationAnchor) return -1;
	return rotationIndex(rotation, c.rotationAnchor, c.rotationAnchorIndex ?? 0, size, date);
}

/** Werte einer bestehenden Aufgabe für das Bearbeiten-Formular. */
export function getChoreValues(
	db: Db,
	id: string,
	today: string
): { id: string; values: ChoreFormValues } | undefined {
	const c = db.select().from(chore).where(eq(chore.id, id)).get();
	if (!c) return undefined;
	const ids = personIdsOf(db, id);
	const mode = c.assignMode as AssignMode;
	const rotation = choreRotation(c);
	return {
		id,
		values: {
			name: c.name,
			note: c.note ?? '',
			frequency: periodValue(choreFrequency(c)),
			points: String(c.points),
			mode,
			rotation: rotation ? periodValue(rotation) : periodValue(choreFrequency(c)),
			rotationPersonIds: mode === 'rotation' ? ids : listPersonRefs(db).map((p) => p.id),
			currentId: mode === 'rotation' ? (ids[currentRotationIndex(c, ids.length, today)] ?? '') : '',
			fixedPersonIds: mode === 'fixed' ? ids : []
		}
	};
}

/**
 * Legt eine Aufgabe an (`id` = null) oder ändert sie; gibt die ID zurück.
 * Zählung und Rotation beginnen nur neu, wenn sich die jeweilige Einstellung ändert –
 * Umbenennen verschiebt also nicht, wer dran ist.
 */
export function saveChore(
	db: Db,
	id: string | null,
	values: ChoreFormValues,
	today: string
): string {
	const frequency = parsePeriod(values.frequency);
	if (!frequency) throw new Error(`Ungültige Häufigkeit: ${values.frequency}`);
	const points = parsePoints(values.points);
	if (points === null) throw new Error(`Ungültige Punkte: ${values.points}`);
	return db.transaction((tx) => {
		const existing = id ? tx.select().from(chore).where(eq(chore.id, id)).get() : undefined;
		const oldIds = existing ? personIdsOf(tx, existing.id) : [];

		const startDate =
			existing && periodValue(choreFrequency(existing)) === values.frequency
				? existing.startDate
				: startOfUnit(frequency.unit, today);

		const personIds =
			values.mode === 'rotation'
				? values.rotationPersonIds
				: values.mode === 'fixed'
					? values.fixedPersonIds
					: [];

		let rotation: Pick<
			Chore,
			'rotationUnit' | 'rotationCount' | 'rotationAnchor' | 'rotationAnchorIndex'
		> = {
			rotationUnit: null,
			rotationCount: null,
			rotationAnchor: null,
			rotationAnchorIndex: null
		};
		if (values.mode === 'rotation') {
			const period = parsePeriod(values.rotation) ?? frequency;
			const index = Math.max(0, personIds.indexOf(values.currentId));
			const unchanged =
				existing?.assignMode === 'rotation' &&
				existing.rotationAnchor &&
				periodValue(choreRotation(existing) ?? frequency) === periodValue(period) &&
				oldIds.join() === personIds.join() &&
				currentRotationIndex(existing, oldIds.length, today) === index;
			rotation = unchanged
				? existing
				: {
						rotationUnit: period.unit,
						rotationCount: period.count,
						rotationAnchor: startOfUnit(period.unit, today),
						rotationAnchorIndex: index
					};
		}

		const row = {
			name: values.name,
			note: values.note || null,
			frequencyUnit: frequency.unit,
			frequencyCount: frequency.count,
			points,
			startDate,
			assignMode: values.mode,
			rotationUnit: rotation.rotationUnit,
			rotationCount: rotation.rotationCount,
			rotationAnchor: rotation.rotationAnchor,
			rotationAnchorIndex: rotation.rotationAnchorIndex
		};
		let choreId: string;
		if (existing) {
			choreId = existing.id;
			tx.update(chore).set(row).where(eq(chore.id, choreId)).run();
		} else {
			const last = tx
				.select({ p: max(chore.position) })
				.from(chore)
				.get()?.p;
			choreId = tx
				.insert(chore)
				.values({ ...row, position: (last ?? 0) + 1 })
				.returning({ id: chore.id })
				.get().id;
		}
		tx.delete(chorePerson).where(eq(chorePerson.choreId, choreId)).run();
		if (personIds.length > 0) {
			tx.insert(chorePerson)
				.values(personIds.map((personId, position) => ({ choreId, personId, position })))
				.run();
		}
		return choreId;
	});
}

/**
 * Ziehen und Ablegen: setzt die Aufgabe vor `beforeId` bzw. hinter `afterId`
 * (beides leer = ans Ende). Sortiert wird innerhalb der Gruppe gleicher Häufigkeits-
 * Einheit (täglich / wöchentlich / monatlich), so wie die Wochenansicht gruppiert.
 * Gibt false zurück, wenn Aufgabe oder Ziel nicht passen.
 */
export function reorderChore(
	db: Db,
	id: string,
	beforeId: string | null,
	afterId: string | null = null
): boolean {
	return db.transaction((tx) => {
		const all = tx
			.select({ id: chore.id, unit: chore.frequencyUnit, position: chore.position })
			.from(chore)
			.orderBy(asc(chore.position), asc(chore.createdAt))
			.all();
		const item = all.find((c) => c.id === id);
		if (!item || beforeId === id || afterId === id) return false;
		const group = all.filter((c) => c.unit === item.unit);
		const rest = group.filter((c) => c.id !== id);
		let index = rest.length;
		if (beforeId) index = rest.findIndex((c) => c.id === beforeId);
		else if (afterId) {
			const i = rest.findIndex((c) => c.id === afterId);
			index = i < 0 ? -1 : i + 1;
		}
		if (index < 0) return false;
		// Herausnehmen und an derselben Stelle einsetzen: nichts zu tun.
		if (index === group.indexOf(item)) return true;

		const prev = rest[index - 1];
		const next = rest[index];
		let position: number;
		if (prev && next) position = (prev.position + next.position) / 2;
		else if (prev) position = prev.position + 1;
		else if (next) position = next.position - 1;
		else return true;
		if ((!prev || position > prev.position) && (!next || position < next.position)) {
			tx.update(chore).set({ position }).where(eq(chore.id, id)).run();
			return true;
		}
		// Gleiche Positionen (z. B. nach vielen Verschiebungen): alle neu durchnummerieren.
		const order = all.filter((c) => c.id !== id);
		const anchor = next ? order.indexOf(next) : order.indexOf(prev) + 1;
		order.splice(anchor, 0, item);
		order.forEach((c, i) => {
			tx.update(chore)
				.set({ position: i + 1 })
				.where(eq(chore.id, c.id))
				.run();
		});
		return true;
	});
}

export function deleteChore(db: Db, id: string): void {
	db.delete(chore).where(eq(chore.id, id)).run();
}

export function choreExists(db: Db, id: string): boolean {
	return !!db.select({ id: chore.id }).from(chore).where(eq(chore.id, id)).get();
}

// ---------------------------------------------------------------------------
// Anzeige
// ---------------------------------------------------------------------------

export interface OccurrenceView {
	/** Beginn des Zeitraums – zusammen mit der Aufgabe der Schlüssel. */
	periodStart: string;
	periodEnd: string;
	/** Zuständig für dieses Mal (leer = offen). */
	assignees: PersonRef[];
	/** Hat jemand dieses Mal übernommen? */
	taken: boolean;
	/** Laut Einteilung zuständig (ohne Übernahme). */
	planned: PersonRef[];
	done: boolean;
	doneBy: PersonRef | null;
	/** Zeitpunkt des Abhakens (ms), sonst null. */
	doneAt: number | null;
	/** Ist die angemeldete Person zuständig? */
	mine: boolean;
}

export interface ChoreView {
	id: string;
	name: string;
	note: string | null;
	frequency: Period;
	frequencyLabel: string;
	/** Punkte je Erledigung (ohne Übernahme-Bonus). */
	points: number;
	mode: AssignMode;
	/** z. B. „reihum, Wechsel jede Woche“. */
	modeLabel: string;
	/** Feste Zuständige bzw. Reihenfolge. */
	persons: PersonRef[];
	occurrences: OccurrenceView[];
}

interface Loaded {
	chores: Chore[];
	personIds: Map<string, string[]>;
	persons: Map<string, PersonRef>;
}

function loadAll(db: Db): Loaded {
	const chores = db.select().from(chore).orderBy(asc(chore.position), asc(chore.createdAt)).all();
	const personIds = new Map<string, string[]>();
	for (const r of db.select().from(chorePerson).orderBy(asc(chorePerson.position)).all()) {
		const list = personIds.get(r.choreId);
		if (list) list.push(r.personId);
		else personIds.set(r.choreId, [r.personId]);
	}
	const persons = new Map(listPersonRefs(db).map((p) => [p.id, p]));
	return { chores, personIds, persons };
}

function modeLabel(c: Chore): string {
	if (c.assignMode === 'fixed') return 'fest';
	if (c.assignMode === 'open') return 'offen – wer Zeit hat';
	const rotation = choreRotation(c);
	return rotation ? `reihum, Wechsel ${rotationLabel(rotation)}` : 'reihum';
}

/** Berechnete Zuständige für den Zeitraum ab `start` (ohne Übernahme). */
function plannedAssignees(c: Chore, ids: string[], start: string): string[] {
	if (c.assignMode === 'fixed') return ids;
	if (c.assignMode === 'rotation') {
		const id = ids[currentRotationIndex(c, ids.length, start)];
		return id ? [id] : [];
	}
	return [];
}

type OccurrenceRow = typeof choreOccurrence.$inferSelect;

function toView(
	loaded: Loaded,
	c: Chore,
	starts: string[],
	rows: Map<string, OccurrenceRow>,
	me: string
): ChoreView {
	const frequency = choreFrequency(c);
	const ids = loaded.personIds.get(c.id) ?? [];
	const ref = (id: string | null) => (id ? (loaded.persons.get(id) ?? null) : null);
	return {
		id: c.id,
		name: c.name,
		note: c.note,
		frequency,
		frequencyLabel: frequencyLabel(frequency),
		points: c.points,
		mode: c.assignMode as AssignMode,
		modeLabel: modeLabel(c),
		persons: ids.map(ref).filter((p) => p !== null),
		occurrences: starts.map((start) => {
			const row = rows.get(`${c.id}|${start}`);
			const taken = ref(row?.takenBy ?? null);
			const planned = plannedAssignees(c, ids, start)
				.map(ref)
				.filter((p) => p !== null);
			const assignees = taken ? [taken] : planned;
			return {
				periodStart: start,
				periodEnd: periodEnd(frequency, start),
				assignees,
				taken: taken !== null,
				planned,
				done: !!row?.doneAt,
				doneBy: row?.doneAt ? ref(row.doneBy) : null,
				doneAt: row?.doneAt ? row.doneAt.getTime() : null,
				mine: assignees.some((p) => p.id === me)
			};
		})
	};
}

function occurrenceRows(
	db: Db,
	choreIds: string[],
	from: string,
	to: string
): Map<string, OccurrenceRow> {
	if (choreIds.length === 0) return new Map();
	const rows = db
		.select()
		.from(choreOccurrence)
		.where(
			and(
				inArray(choreOccurrence.choreId, choreIds),
				gte(choreOccurrence.periodStart, from),
				lte(choreOccurrence.periodStart, to)
			)
		)
		.all();
	return new Map(rows.map((r) => [`${r.choreId}|${r.periodStart}`, r]));
}

/** Alle Aufgaben mit den Malen, die in die Woche ab `monday` fallen (täglich: 7). */
export function listWeek(db: Db, monday: string, me: string): ChoreView[] {
	const loaded = loadAll(db);
	const sunday = addDays(monday, 6);
	// Ein Monatszeitraum kann bis zu 30 Tage vor dem Montag beginnen.
	const rows = occurrenceRows(
		db,
		loaded.chores.map((c) => c.id),
		addDays(monday, -31),
		sunday
	);
	return loaded.chores.map((c) => {
		const frequency = choreFrequency(c);
		const starts = [
			...new Set(
				Array.from({ length: 7 }, (_, i) => periodStart(frequency, c.startDate, addDays(monday, i)))
			)
		];
		return toView(loaded, c, starts, rows, me);
	});
}

/** Alle Aufgaben mit ihrem aktuellen Mal (das `today` enthält). */
export function listCurrent(db: Db, today: string, me: string): ChoreView[] {
	const loaded = loadAll(db);
	const rows = occurrenceRows(
		db,
		loaded.chores.map((c) => c.id),
		addDays(today, -31),
		today
	);
	return loaded.chores.map((c) =>
		toView(loaded, c, [periodStart(choreFrequency(c), c.startDate, today)], rows, me)
	);
}

/**
 * Eine Aufgabe mit dem aktuellen Mal und den folgenden (für die Übersicht), insgesamt
 * `count` – ohne Angabe bei täglichen Aufgaben eine Woche, sonst vier Zeiträume.
 * `undefined`, wenn es sie nicht gibt.
 */
export function getChoreDetail(
	db: Db,
	id: string,
	today: string,
	me: string,
	count?: number
): ChoreView | undefined {
	const loaded = loadAll(db);
	const c = loaded.chores.find((x) => x.id === id);
	if (!c) return undefined;
	const frequency = choreFrequency(c);
	count ??= frequency.unit === 'day' ? 7 : 4;
	const starts = [periodStart(frequency, c.startDate, today)];
	while (starts.length < count) {
		starts.push(addUnits(frequency.unit, starts[starts.length - 1], frequency.count));
	}
	const rows = occurrenceRows(db, [c.id], starts[0], starts[starts.length - 1]);
	return toView(loaded, c, starts, rows, me);
}

/**
 * Startseite: eigene offene Aufgaben jetzt (nach Wiederholung sortiert: täglich, wöchentlich,
 * monatlich …) und wie viele noch niemand übernommen hat.
 */
export function myChores(
	db: Db,
	today: string,
	me: string
): { mine: (ChoreView & { occurrence: OccurrenceView })[]; unassigned: number } {
	const current = sortByFrequency(listCurrent(db, today, me)).map((c) => ({
		...c,
		occurrence: c.occurrences[0]
	}));
	return {
		mine: current.filter((c) => c.occurrence.mine && !c.occurrence.done),
		unassigned: current.filter((c) => c.occurrence.assignees.length === 0 && !c.occurrence.done)
			.length
	};
}

// ---------------------------------------------------------------------------
// Abhaken und übernehmen
// ---------------------------------------------------------------------------

/** Ist `start` der Beginn eines Zeitraums dieser Aufgabe? */
function validStart(c: Chore, start: string): boolean {
	return (
		/^\d{4}-\d{2}-\d{2}$/.test(start) &&
		periodStart(choreFrequency(c), c.startDate, start) === start
	);
}

function upsert(
	db: Db,
	choreId: string,
	start: string,
	set: Partial<Pick<OccurrenceRow, 'takenBy' | 'doneAt' | 'doneBy'>>
) {
	db.insert(choreOccurrence)
		.values({ choreId, periodStart: start, ...set })
		.onConflictDoUpdate({ target: [choreOccurrence.choreId, choreOccurrence.periodStart], set })
		.run();
}

/**
 * Hakt ein Mal ab oder öffnet es wieder (Zielzustand statt Umschalten, siehe Todos).
 * Wieder öffnen darf nur, wer abgehakt hat, oder ein Elternteil (TM-06, `mayUndoFor`);
 * sonst `forbidden` und nichts ändert sich. `not-found`, wenn Aufgabe oder Zeitraum
 * nicht passen.
 */
export function setOccurrenceDone(
	db: Db,
	choreId: string,
	start: string,
	done: boolean,
	actor: ActorRef,
	now: Date = new Date()
): ChangeResult {
	const c = db.select().from(chore).where(eq(chore.id, choreId)).get();
	if (!c || !validStart(c, start)) return 'not-found';
	const personId = toActor(actor).id;
	return db.transaction((tx): ChangeResult => {
		const already = tx
			.select({
				doneAt: choreOccurrence.doneAt,
				doneBy: choreOccurrence.doneBy,
				takenBy: choreOccurrence.takenBy
			})
			.from(choreOccurrence)
			.where(and(eq(choreOccurrence.choreId, choreId), eq(choreOccurrence.periodStart, start)))
			.get();
		if (!done) {
			if (!already?.doneAt) return 'ok';
			if (!mayUndoFor(already.doneBy, actor)) return 'forbidden';
			upsert(tx, choreId, start, { doneAt: null, doneBy: null });
			unlogChoreDone(tx, choreId, start);
			return 'ok';
		}
		// Schon erledigt? Dann bleibt, wer es zuerst abgehakt hat.
		if (already?.doneAt) return 'ok';
		upsert(tx, choreId, start, { doneAt: now, doneBy: personId });
		logChoreDone(
			tx,
			{ choreId, period: start, title: c.name, points: c.points, personId, at: now },
			already?.takenBy === personId
		);
		return 'ok';
	});
}

/**
 * Übernimmt ein Mal (`taken`) oder gibt es ab. Abgeben darf nur, wer übernommen hat,
 * oder ein Elternteil (TM-06); sonst `forbidden`.
 */
export function setOccurrenceTaken(
	db: Db,
	choreId: string,
	start: string,
	taken: boolean,
	actor: ActorRef
): ChangeResult {
	const c = db.select().from(chore).where(eq(chore.id, choreId)).get();
	if (!c || !validStart(c, start)) return 'not-found';
	if (taken) {
		upsert(db, choreId, start, { takenBy: toActor(actor).id });
		return 'ok';
	}
	return db.transaction((tx): ChangeResult => {
		const where = and(eq(choreOccurrence.choreId, choreId), eq(choreOccurrence.periodStart, start));
		const row = tx
			.select({ takenBy: choreOccurrence.takenBy })
			.from(choreOccurrence)
			.where(where)
			.get();
		if (!row?.takenBy) return 'ok';
		if (!mayUndoFor(row.takenBy, actor)) return 'forbidden';
		tx.update(choreOccurrence).set({ takenBy: null }).where(where).run();
		return 'ok';
	});
}
