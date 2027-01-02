import { beforeEach, describe, expect, it } from 'vitest';
import { count } from 'drizzle-orm';
import { activity, person, todoItem, todoItemAssignee } from '../db/schema.ts';
import { createTestDb } from '../db/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import {
	addItem,
	allTodos,
	clearDone,
	createList,
	deleteItem,
	deleteItemWithUndo,
	deleteList,
	ensureDefaultList,
	familyTodos,
	getItem,
	getItemRow,
	listItems,
	listLists,
	moveItem,
	myTodos,
	parseItemFields,
	parseListName,
	reorderLists,
	renameList,
	restoreItem,
	setDone,
	updateItem,
	type ItemFields
} from './index.ts';

const TODAY = '2026-12-10';

function fd(values: Record<string, string | string[]>) {
	const form = new FormData();
	for (const [k, v] of Object.entries(values)) {
		for (const x of Array.isArray(v) ? v : [v]) form.append(k, x);
	}
	return form;
}

function fields(title: string, extra: Partial<ItemFields> = {}): ItemFields {
	return { title, note: null, dueDate: null, assigneeIds: [], ...extra };
}

function addPerson(db: Db, name: string, kuerzel: string) {
	return db
		.insert(person)
		.values({ name, kuerzel, farbe: '#2563eb', pinHash: 'x' })
		.returning({ id: person.id })
		.get().id;
}

describe('Todo-Listen', () => {
	let db: Db;
	let anna: string;
	let ben: string;

	beforeEach(() => {
		db = createTestDb();
		anna = addPerson(db, 'Anna', 'A');
		ben = addPerson(db, 'Ben', 'B');
	});

	it('legt „Allgemein“ nur an, wenn es keine Liste gibt', () => {
		expect(ensureDefaultList(db).created).toBe(true);
		const { lists, created } = ensureDefaultList(db);
		expect(created).toBe(false);
		expect(listLists(db)).toEqual(lists);
		expect(lists.map(({ name, openCount }) => ({ name, openCount }))).toEqual([
			{ name: 'Allgemein', openCount: 0 }
		]);
	});

	it('zählt offene Einträge je Liste und sortiert nach Position', () => {
		const a = createList(db, 'Haushalt');
		const b = createList(db, 'Garten');
		addItem(db, a, fields('Fenster putzen'), anna);
		const done = addItem(db, a, fields('Bad putzen'), anna);
		setDone(db, done, true, anna);
		renameList(db, b, 'Garten & Balkon');
		expect(listLists(db).map((l) => [l.name, l.openCount])).toEqual([
			['Haushalt', 1],
			['Garten & Balkon', 0]
		]);
	});

	it('sortiert Listen nach Ziehen und Ablegen', () => {
		const a = createList(db, 'A');
		const b = createList(db, 'B');
		const c = createList(db, 'C');
		const names = () => listLists(db).map((l) => l.name);
		expect(reorderLists(db, [c, a, b])).toBe(true);
		expect(names()).toEqual(['C', 'A', 'B']);
		expect(reorderLists(db, [c, a, b])).toBe(false);
		// Unbekannte IDs ignorieren, fehlende (z. B. neu angelegte) hinten anhängen.
		const d = createList(db, 'D');
		expect(reorderLists(db, ['weg', b, a])).toBe(true);
		expect(names()).toEqual(['B', 'A', 'C', 'D']);
		expect(d).toBeTruthy();
	});

	it('prüft Listennamen', () => {
		expect(parseListName(fd({ name: '  ' })).error).toBeDefined();
		expect(parseListName(fd({ name: 'x'.repeat(61) })).error).toBeDefined();
		expect(parseListName(fd({ name: ' Schule ' }))).toEqual({ name: 'Schule' });
	});

	it('Löschen einer Liste entfernt ihre Einträge und Zuständigen', () => {
		const a = createList(db, 'Weg');
		const b = createList(db, 'Bleibt');
		addItem(db, a, fields('x', { assigneeIds: [anna, ben] }), anna);
		addItem(db, b, fields('y', { assigneeIds: [anna] }), anna);
		deleteList(db, a);
		expect(listLists(db).map((l) => l.name)).toEqual(['Bleibt']);
		expect(db.select({ n: count() }).from(todoItem).get()?.n).toBe(1);
		expect(db.select({ n: count() }).from(todoItemAssignee).get()?.n).toBe(1);
	});
});

describe('Todo-Einträge', () => {
	let db: Db;
	let anna: string;
	let ben: string;
	let list: string;

	beforeEach(() => {
		db = createTestDb();
		anna = addPerson(db, 'Anna', 'A');
		ben = addPerson(db, 'Ben', 'B');
		list = createList(db, 'Allgemein');
	});

	it('Löschen mit Rückgängig stellt Eintrag an alter Stelle wieder her', () => {
		const first = addItem(db, list, fields('Erst'), anna);
		const mid = addItem(
			db,
			list,
			fields('Mitte', { dueDate: '2026-12-11', assigneeIds: [ben], note: 'n' }),
			anna
		);
		addItem(db, list, fields('Letzt'), anna);
		setDone(db, mid, true, anna);
		const deleted = deleteItemWithUndo(db, mid)!;
		expect(deleted).toMatchObject({
			title: 'Mitte',
			note: 'n',
			dueDate: '2026-12-11',
			assigneeIds: [ben],
			done: true
		});
		expect(getItem(db, mid, TODAY)).toBeUndefined();
		expect(deleteItemWithUndo(db, mid)).toBeUndefined();

		const back = restoreItem(
			db,
			list,
			deleted,
			{ position: deleted.position, done: deleted.done },
			ben
		);
		const item = getItem(db, back, TODAY)!;
		expect(item).toMatchObject({ title: 'Mitte', done: true, doneByName: 'Ben' });
		expect(item.assignees.map((p) => p.id)).toEqual([ben]);
		// Alte Position: zwischen „Erst“ und „Letzt“.
		expect(getItemRow(db, back)?.position).toBe(deleted.position);
		expect(getItemRow(db, first)!.position).toBeLessThan(deleted.position);
	});

	it('legt an, hakt ab und öffnet wieder', () => {
		const id = addItem(
			db,
			list,
			fields('Müll rausbringen', { dueDate: '2026-12-11', assigneeIds: [ben], note: 'gelb' }),
			anna
		);
		let item = getItem(db, id, TODAY)!;
		expect(item).toMatchObject({
			title: 'Müll rausbringen',
			note: 'gelb',
			done: false,
			due: { label: 'morgen' },
			assignees: [{ id: ben, name: 'Ben' }]
		});

		const now = new Date('2026-12-10T18:00:00Z');
		setDone(db, id, true, ben, now);
		const row = db.select().from(todoItem).get()!;
		expect(row.doneAt).toEqual(now);
		expect(row.doneBy).toBe(ben);
		item = getItem(db, id, TODAY)!;
		expect(item).toMatchObject({ done: true, doneByName: 'Ben', due: null });

		// Zweites Abhaken (anderes Gerät) überschreibt nicht, wer es erledigt hat.
		setDone(db, id, true, anna, new Date('2026-12-10T18:01:00Z'));
		expect(db.select().from(todoItem).get()!.doneBy).toBe(ben);

		setDone(db, id, false, ben);
		expect(getItem(db, id, TODAY)).toMatchObject({ done: false, doneByName: null });
		expect(db.select().from(todoItem).get()!.doneAt).toBeNull();
	});

	describe('Wieder öffnen (TM-06)', () => {
		const NOW = new Date('2026-12-10T18:00:00Z');
		let id: string;

		beforeEach(() => {
			id = addItem(db, list, fields('Keller'), anna);
			setDone(db, id, true, ben, NOW);
		});

		it('ein Kind kann ein von jemand anderem erledigtes Todo nicht wieder öffnen', () => {
			expect(setDone(db, id, false, { id: anna, role: 'child' })).toBe('forbidden');
			expect(getItem(db, id, TODAY)).toMatchObject({
				done: true,
				doneByName: 'Ben',
				doneById: ben
			});
			expect(db.select().from(activity).all()).toHaveLength(1);
		});

		it('die Person selbst kann ihr erledigtes Todo wieder öffnen, der Wertungseintrag fällt weg', () => {
			expect(setDone(db, id, false, { id: ben, role: 'child' })).toBe('ok');
			expect(getItem(db, id, TODAY)).toMatchObject({ done: false, doneById: null });
			expect(db.select().from(activity).all()).toHaveLength(0);
		});

		it('ein Elternteil kann fremde Erledigungen wieder öffnen', () => {
			expect(setDone(db, id, false, { id: anna, role: 'parent' })).toBe('ok');
			expect(getItem(db, id, TODAY)!.done).toBe(false);
			expect(db.select().from(activity).all()).toHaveLength(0);
		});

		it('ohne Person erledigt (z. B. Person gelöscht): jeder darf wieder öffnen', () => {
			db.update(todoItem).set({ doneBy: null }).run();
			expect(setDone(db, id, false, anna)).toBe('ok');
			expect(getItem(db, id, TODAY)!.done).toBe(false);
		});

		it('ein offenes Todo „wieder öffnen“ ändert nichts und ist erlaubt', () => {
			setDone(db, id, false, ben);
			expect(setDone(db, id, false, anna)).toBe('ok');
		});

		it('ein unbekanntes Todo ergibt not-found', () => {
			expect(setDone(db, 'gibt-es-nicht', true, anna)).toBe('not-found');
		});
	});

	it('sortiert offene nach Fälligkeit (ohne Datum zuletzt), dann Position; Erledigte getrennt', () => {
		addItem(db, list, fields('ohne 1'), anna);
		addItem(db, list, fields('später', { dueDate: '2026-12-20' }), anna);
		addItem(db, list, fields('ohne 2'), anna);
		addItem(db, list, fields('überfällig', { dueDate: '2026-12-01' }), anna);
		addItem(db, list, fields('heute A', { dueDate: TODAY }), anna);
		addItem(db, list, fields('heute B', { dueDate: TODAY }), anna);
		const erledigt = addItem(db, list, fields('erledigt', { dueDate: '2026-12-02' }), anna);
		setDone(db, erledigt, true, anna);

		const { open, done } = listItems(db, list, TODAY);
		expect(open.map((i) => i.title)).toEqual([
			'überfällig',
			'heute A',
			'heute B',
			'später',
			'ohne 1',
			'ohne 2'
		]);
		expect(open[0].due).toEqual({ label: 'überfällig seit 9 Tagen', tone: 'overdue' });
		expect(done.map((i) => [i.title, i.doneByName])).toEqual([['erledigt', 'Anna']]);
	});

	it('meldet beim Ändern nur die neu zuständigen Personen (für Benachrichtigungen)', () => {
		const list = createList(db, 'Zuweisen');
		const id = addItem(db, list, fields('x', { assigneeIds: [anna] }), anna);
		expect(updateItem(db, id, fields('x', { assigneeIds: [anna, ben] }))).toEqual([ben]);
		expect(updateItem(db, id, fields('y', { assigneeIds: [ben] }))).toEqual([]);
	});

	it('ändert Felder und Zuständige, verschiebt und löscht', () => {
		const other = createList(db, 'Schule');
		addItem(db, other, fields('schon da'), anna);
		const id = addItem(db, list, fields('alt', { assigneeIds: [anna] }), anna);

		updateItem(db, id, fields('neu', { note: 'n', dueDate: TODAY, assigneeIds: [ben] }));
		expect(getItem(db, id, TODAY)).toMatchObject({
			title: 'neu',
			note: 'n',
			dueDate: TODAY,
			assignees: [{ id: ben }]
		});

		moveItem(db, id, other);
		expect(listItems(db, list, TODAY).open).toEqual([]);
		// „neu“ ist heute fällig und steht deshalb vorn; die Position hängt es hinten an.
		expect(listItems(db, other, TODAY).open.map((i) => i.title)).toEqual(['neu', 'schon da']);
		const positions = db
			.select({ title: todoItem.title, p: todoItem.position })
			.from(todoItem)
			.all();
		const pos = Object.fromEntries(positions.map((r) => [r.title, r.p]));
		expect(pos.neu).toBeGreaterThan(pos['schon da']);

		deleteItem(db, id);
		expect(getItem(db, id, TODAY)).toBeUndefined();
		expect(db.select({ n: count() }).from(todoItemAssignee).get()?.n).toBe(0);
	});

	it('„Erledigte löschen“ entfernt nur erledigte Einträge der Liste', () => {
		const other = createList(db, 'Andere');
		const a = addItem(db, list, fields('a'), anna);
		addItem(db, list, fields('b'), anna);
		const c = addItem(db, other, fields('c'), anna);
		setDone(db, a, true, anna);
		setDone(db, c, true, anna);
		expect(clearDone(db, list)).toBe(1);
		expect(listItems(db, list, TODAY)).toMatchObject({ open: [{ title: 'b' }], done: [] });
		expect(listItems(db, other, TODAY).done).toHaveLength(1);
	});

	it('„Meine Todos“: offene, zugewiesene Einträge aller Listen nach Fälligkeit', () => {
		const schule = createList(db, 'Schule');
		addItem(db, list, fields('ohne Datum', { assigneeIds: [anna] }), ben);
		addItem(
			db,
			schule,
			fields('Referat', { dueDate: '2026-12-08', assigneeIds: [anna, ben] }),
			ben
		);
		addItem(db, list, fields('Ben allein', { dueDate: TODAY, assigneeIds: [ben] }), ben);
		addItem(db, list, fields('niemand', { dueDate: TODAY }), ben);
		const done = addItem(db, list, fields('erledigt', { assigneeIds: [anna] }), ben);
		setDone(db, done, true, anna);
		addItem(db, list, fields('morgen', { dueDate: '2026-12-11', assigneeIds: [anna] }), ben);

		const mine = myTodos(db, anna, TODAY);
		expect(mine.map((i) => [i.title, i.listName, i.due?.tone ?? null])).toEqual([
			['Referat', 'Schule', 'overdue'],
			['morgen', 'Allgemein', 'soon'],
			['ohne Datum', 'Allgemein', null]
		]);
		// Alle Zuständigen werden angezeigt, nicht nur die eigene Person.
		expect(mine[0].assignees.map((p) => p.name)).toEqual(['Anna', 'Ben']);
	});
});

describe('Eingabeprüfung für Einträge', () => {
	let db: Db;
	let anna: string;

	beforeEach(() => {
		db = createTestDb();
		anna = addPerson(db, 'Anna', 'A');
	});

	it('akzeptiert gültige Eingaben und normalisiert sie', () => {
		const { values, errors } = parseItemFields(
			db,
			fd({ title: '  Zahnarzt  ', note: ' ', dueDate: '', assignee: [anna, anna] })
		);
		expect(errors).toEqual({});
		expect(values).toEqual({ title: 'Zahnarzt', note: null, dueDate: null, assigneeIds: [anna] });
	});

	it('prüft Titel (1–200 Zeichen), Datum und Personen', () => {
		expect(parseItemFields(db, fd({ title: ' ' })).errors.title).toBeDefined();
		expect(parseItemFields(db, fd({ title: 'x'.repeat(200) })).errors).toEqual({});
		expect(parseItemFields(db, fd({ title: 'x'.repeat(201) })).errors.title).toBeDefined();
		expect(parseItemFields(db, fd({ title: 'a', dueDate: '2026-02-30' })).errors.dueDate).toBe(
			'Bitte ein gültiges Datum wählen.'
		);
		expect(parseItemFields(db, fd({ title: 'a', dueDate: '2026-12-24' })).errors).toEqual({});
		expect(
			parseItemFields(db, fd({ title: 'a', assignee: [anna, 'gibt-es-nicht'] })).errors.assignees
		).toBeDefined();
	});

	it('Familiengerät: „Alle Todos“ zeigt offene Todos aller Listen und Personen, auch ohne Zuständige', () => {
		const bob = addPerson(db, 'Bob', 'BO');
		const haus = createList(db, 'Haus');
		const schule = createList(db, 'Schule');
		addItem(db, haus, fields('Ohne Datum und Zuständige'), anna);
		addItem(
			db,
			schule,
			fields('In einem Monat', { dueDate: '2027-01-10', assigneeIds: [bob] }),
			bob
		);
		addItem(
			db,
			haus,
			fields('Überfällig', { dueDate: '2026-12-08', assigneeIds: [anna, bob] }),
			anna
		);
		const doneId = addItem(db, haus, fields('Erledigt', { dueDate: TODAY }), anna);
		setDone(db, doneId, true, anna);

		const all = allTodos(db, TODAY);
		expect(all.map((t) => [t.title, t.listName, t.assignees.map((p) => p.name)])).toEqual([
			['Überfällig', 'Haus', ['Anna', 'Bob']],
			['In einem Monat', 'Schule', ['Bob']],
			['Ohne Datum und Zuständige', 'Haus', []]
		]);
	});

	it('Familiengerät: fällige Todos aller Personen, der Rest nur gezählt', () => {
		const bob = addPerson(db, 'Bob', 'BO');
		const list = createList(db, 'Haus');
		addItem(db, list, fields('Überfällig', { dueDate: '2026-12-08', assigneeIds: [anna] }), anna);
		addItem(db, list, fields('In einer Woche', { dueDate: '2026-12-17', assigneeIds: [bob] }), bob);
		addItem(db, list, fields('Zu spät für den Horizont', { dueDate: '2026-12-18' }), bob);
		addItem(db, list, fields('Ohne Datum'), anna);
		const doneId = addItem(db, list, fields('Erledigt', { dueDate: TODAY }), anna);
		setDone(db, doneId, true, anna);

		const { upcoming, laterCount } = familyTodos(db, TODAY, 7);
		expect(upcoming.map((t) => [t.title, t.listName, t.assignees.map((p) => p.name)])).toEqual([
			['Überfällig', 'Haus', ['Anna']],
			['In einer Woche', 'Haus', ['Bob']]
		]);
		expect(laterCount).toBe(2);
	});
});
