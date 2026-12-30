/**
 * Beispieldaten für den Demo-Modus (Issue #222) und die Screenshots der Website (#164): eine
 * **erfundene** Familie – Anna und Ben (Eltern), Tom und Mia (Kinder) – mit Todos,
 * Einkaufslisten samt Kaufhistorie, Rezepten und Essensplan, Wochenaufgaben, Stundenplänen
 * und Noten, Kindersparplänen und Familienfinanzen.
 *
 * Alles ist relativ zu „heute“ (`now`), damit nie etwas veraltet aussieht; `seed.spec.ts`
 * prüft das für ausgewählte Tage. Neue Bereiche der App bekommen hier Beispieldaten
 * (Definition of Done). Termine stehen in `events.ts`.
 *
 * **Nie gegen die echte Datenbank ausführen** – `db` muss neu und leer sein.
 */
import { setImmediate as pause } from 'node:timers/promises';
import { count, eq } from 'drizzle-orm';
import { addDays, mondayOf, todayInBerlin, weekdayMon } from '../../dates.ts';
import { DEMO_CHILD_PIN, DEMO_PARENT_PIN } from '../../demo.ts';
import { fixtureShift } from '../../finance/fixture.ts';
import { addMonths } from '../../finance/months.ts';
import { parseIngredients } from '../../meals/ingredients.ts';
import type { Rating } from '../../meals/ratings.ts';
import type { Db } from '../auth/db-type.ts';
import { hashPin } from '../auth/pin.ts';
import { zonedTimeToInstant } from '../calendar/time.ts';
import * as chores from '../chores/index.ts';
import * as schema from '../db/schema.ts';
import * as finance from '../finance/fixture.ts';
import * as plan from '../meals/plan.ts';
import * as recipes from '../meals/recipes.ts';
import * as savings from '../savings/index.ts';
import { saveChange } from '../school/changes.ts';
import { saveGrade } from '../school/grades.ts';
import * as school from '../school/plans.ts';
import * as articles from '../shopping/articles.ts';
import * as shopItems from '../shopping/items.ts';
import * as shopLists from '../shopping/lists.ts';
import * as todoItems from '../todos/items.ts';
import * as todoLists from '../todos/lists.ts';
import { currentSchoolYearStart, lastYearly, nearestSchoolDay, seasonTexts } from './season.ts';

const DAY_MS = 86_400_000;

/** IDs der wichtigsten Einträge – für die Anmeldung als Anna, Tests und Screenshots. */
export interface DemoInfo {
	today: string;
	persons: Record<string, string>;
	recipe: string;
	shoppingList: string;
	todoList: string;
	currentPlan: string;
	accounts: Record<string, string>;
	loan: string;
	pension: { avd: string; fruehstart: string };
}

/** Zeitpunkt an einem Berliner Kalendertag. */
const at = (date: string, time: string) => zonedTimeToInstant(`${date}T${time}`);

function ok(result: { ok: true; id: string } | { ok: false; error: string }, what: string) {
	if (!result.ok) throw new Error(`Demo-Daten, ${what}: ${result.error}`);
	return result.id;
}

/** Füllt eine leere Datenbank. Gibt zwischendurch andere Anfragen frei (`pause`). */
export async function seedDemo(db: Db, now = new Date()): Promise<DemoInfo> {
	if (db.select({ n: count() }).from(schema.person).get()!.n > 0)
		throw new Error('Demo-Daten nur in eine leere Datenbank.');

	// Gleichbleibende Zufallszahlen, damit jeder Lauf dieselben Daten ergibt.
	let seed = 164;
	const random = () => {
		seed = (seed * 1103515245 + 12345) % 2147483648;
		return seed / 2147483648;
	};
	const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)];

	const today = todayInBerlin(now);
	const d = (n: number) => addDays(today, n);
	const season = seasonTexts(d(14));

	// --- Personen ------------------------------------------------------------------
	const persons = new Map<string, string>();
	// Eltern und Kinder teilen sich je einen Hash: scrypt ist auf dem Pi absichtlich langsam.
	const parentPin = await hashPin(DEMO_PARENT_PIN);
	const childPin = await hashPin(DEMO_CHILD_PIN);
	const people = [
		['Anna', 'A', '#2563eb', parentPin, 'parent', true],
		['Ben', 'B', '#16a34a', parentPin, 'parent', false],
		['Tom', 'T', '#ea580c', childPin, 'child', false],
		['Mia', 'M', '#db2777', childPin, 'child', false]
	] as const;
	for (const [i, [name, kuerzel, farbe, pinHash, role, isAdmin]] of people.entries()) {
		const row = db
			.insert(schema.person)
			.values({
				name,
				kuerzel,
				farbe,
				pinHash,
				role,
				isAdmin,
				// Reihenfolge der Spalten im Kalender = Reihenfolge der Anlage
				createdAt: new Date(now.getTime() - 400 * DAY_MS + i * 60_000)
			})
			.returning({ id: schema.person.id })
			.get();
		persons.set(name, row.id);
	}
	const anna = persons.get('Anna')!;
	const ben = persons.get('Ben')!;
	const tom = persons.get('Tom')!;
	const mia = persons.get('Mia')!;
	const parents = [anna, ben];
	const everyone = [anna, ben, tom, mia];

	// --- Todos ---------------------------------------------------------------------
	const haushalt = todoLists.createList(db, 'Haushalt');
	const schule = todoLists.createList(db, 'Schule');
	const urlaub = todoLists.createList(db, `${season.vacation} planen`);
	const todo = (
		list: string,
		title: string,
		assigneeIds: string[],
		dueDate: string | null = null,
		note: string | null = null,
		doneBy: string | null = null,
		doneDay = 0
	) => {
		const id = todoItems.addItem(db, list, { title, note, dueDate, assigneeIds }, anna);
		if (doneBy) todoItems.setDone(db, id, true, doneBy, at(d(doneDay), '18:30'));
		return id;
	};
	todo(haushalt, 'Reifenwechsel-Termin vereinbaren', [ben], d(-1));
	todo(haushalt, 'Geschenk für Oma Hilde besorgen', [anna], d(4), 'Sie wünscht sich ein Hörbuch');
	todo(haushalt, 'Fahrrad von Mia aufpumpen', [ben, tom], d(0));
	todo(haushalt, 'Fensterputzer anrufen', [anna], d(9));
	todo(haushalt, 'Altglas wegbringen', [tom], d(2));
	todo(haushalt, 'Wasserfilter tauschen', [ben], null, null, ben, -2);
	todo(haushalt, 'Steuerunterlagen sortieren', [anna, ben], d(-3), null, anna, -1);
	todo(haushalt, 'Batterien für Rauchmelder', [ben], null, null, ben, -5);
	todo(haushalt, 'Pfandflaschen wegbringen', [tom], d(-1), null, tom, -1);
	todo(haushalt, 'Hamsterkäfig sauber machen', [mia], d(-1), null, mia, -1);
	todo(haushalt, 'Rechnung Heizungswartung bezahlen', [ben], d(-1), null, ben, -1);
	todo(
		schule,
		'Elternbrief Wandertag unterschreiben',
		[anna],
		d(0),
		'Bis Freitag zurück an die Schule'
	);
	todo(schule, 'Referat Vulkane vorbereiten', [tom], d(5));
	todo(schule, 'Neue Hefte kaufen (Lineatur 1)', [mia, anna], d(3));
	todo(schule, 'Bücherei-Bücher zurückgeben', [mia], d(1));
	todo(schule, 'Vokabeltest Englisch lernen', [tom], d(-2), null, tom, -2);
	todo(schule, 'Sportschuhe für die Halle', [tom], d(-6), null, ben, -6);
	todo(urlaub, 'Ferienwohnung bestätigen', [anna], d(2));
	todo(urlaub, 'Packliste schreiben', [anna, mia], d(12));
	todo(urlaub, 'Wanderkarte Oberstdorf kaufen', [ben], d(10));
	todo(urlaub, 'Nachbarn wegen Blumen fragen', [tom], d(11));
	todo(urlaub, season.packed, [ben], null, null, ben, -9);
	// Ältere erledigte Todos für die Statistik
	for (let i = 0; i < 28; i++) {
		const by = pick(everyone);
		const day = -10 - Math.floor(random() * 50);
		todo(
			pick([haushalt, schule]),
			pick([
				'Kühlschrank abtauen',
				'Wäsche zusammenlegen',
				'Paket abholen',
				'Brief an Versicherung',
				'Hausaufgabenheft unterschreiben',
				'Kinderzimmer aufräumen',
				'Leergut wegbringen'
			]),
			[by],
			d(day),
			null,
			by,
			day
		);
	}

	await pause();

	// --- Einkauf: Listen, Stammartikel, Kaufhistorie ------------------------------------
	const supermarkt = shopLists.createList(db, 'Supermarkt').id;
	const drogerie = shopLists.createList(db, 'Drogerie').id;
	const markt = shopLists.createList(db, 'Wochenmarkt').id;
	const recurring: [string, string | null, number, string][] = [
		['Milch', '2 l', 5, supermarkt],
		['Brot', null, 4, supermarkt],
		['Eier', '10 Stück', 8, supermarkt],
		['Bananen', null, 7, supermarkt],
		['Joghurt', '4 Becher', 6, supermarkt],
		['Kaffee', '1 kg', 21, supermarkt],
		['Haferflocken', null, 14, supermarkt],
		['Zahnpasta', null, 35, drogerie],
		['Duschgel', null, 28, drogerie],
		['Äpfel', '1 kg', 7, markt],
		['Käse vom Stand', null, 10, markt]
	];
	for (const [name, defaultQuantity, intervalDays, listId] of recurring) {
		articles.saveRecurringArticle(db, { name, defaultQuantity, intervalDays, listId });
	}
	const pool: Record<string, string[]> = {
		[supermarkt]: [
			'Nudeln',
			'Reis',
			'Tomaten',
			'Gurke',
			'Paprika',
			'Butter',
			'Mehl',
			'Zucker',
			'Olivenöl',
			'Hackfleisch',
			'Hähnchenbrust',
			'Kartoffeln',
			'Zwiebeln',
			'Karotten',
			'Mozzarella',
			'Apfelsaft',
			'Mineralwasser',
			'Müsli',
			'Frischkäse',
			'Tiefkühlpizza',
			'Schokolade',
			'Spülmittel',
			'Toilettenpapier'
		],
		[drogerie]: ['Shampoo', 'Handcreme', 'Taschentücher', 'Pflaster', 'Handseife', 'Waschmittel'],
		[markt]: ['Salat', 'Trauben', 'Lauch', 'Radieschen', 'Kräutertopf', 'Blumen']
	};
	const lastBought = new Map<string, string>();
	const trip = (
		listId: string,
		date: string,
		time: string,
		person: string,
		amountCents: number
	) => {
		const boughtAt = at(date, time);
		const items: [string, string | null][] = [];
		for (const [name, quantity, interval, home] of recurring) {
			if (home !== listId) continue;
			const last = lastBought.get(name);
			const age = last ? (Date.parse(date) - Date.parse(last)) / 86_400_000 : 99;
			if (age >= interval - 1) items.push([name, quantity]);
		}
		const extra =
			listId === supermarkt ? 4 + Math.floor(random() * 5) : 1 + Math.floor(random() * 3);
		for (let i = 0; i < extra; i++) items.push([pick(pool[listId]), null]);
		for (const [name, quantity] of items) {
			const { item, duplicate } = shopItems.addItem(db, {
				listId,
				name,
				quantity,
				personId: person
			});
			if (duplicate) continue;
			shopItems.setChecked(db, listId, item.id, true, person, boughtAt);
			lastBought.set(name, date);
		}
		shopItems.finishShopping(db, listId, person, boughtAt, amountCents);
	};
	for (let day = -84; day <= -1; day++) {
		const date = d(day);
		const wd = weekdayMon(date) + 1;
		if (wd === 3 || wd === 6)
			trip(
				supermarkt,
				date,
				wd === 6 ? '10:15' : '18:10',
				pick(parents),
				4500 + Math.floor(random() * 6000)
			);
		if (wd === 6 && day % 14 === 4)
			trip(drogerie, date, '11:00', pick(parents), 1500 + Math.floor(random() * 2500));
		if (wd === 5) trip(markt, date, '08:30', anna, 1200 + Math.floor(random() * 1500));
		if (wd === 1 && random() < 0.4)
			trip(supermarkt, date, '17:45', pick([ben, tom]), 1200 + Math.floor(random() * 1500));
	}
	// Offene Einträge für heute
	for (const [name, quantity, by] of [
		['Tomaten', '6 Stück', anna],
		['Mozzarella', '2 Kugeln', anna],
		['Mehl', '1 kg', ben],
		['Basilikum', null, anna],
		['Hackfleisch', '500 g', ben],
		['Parmesan', null, anna],
		['Apfelsaft', '6 Flaschen', tom],
		['Gummibärchen', null, mia],
		['Spülmaschinentabs', null, ben]
	] as const) {
		shopItems.addItem(db, { listId: supermarkt, name, quantity, personId: by });
	}
	const basket = shopItems.addItem(db, {
		listId: supermarkt,
		name: 'Olivenöl',
		quantity: null,
		personId: anna
	});
	shopItems.setChecked(db, supermarkt, basket.item.id, true, anna);
	shopItems.addItem(db, {
		listId: drogerie,
		name: 'Handcreme',
		quantity: '75 ml',
		personId: anna
	});
	shopItems.addItem(db, { listId: drogerie, name: 'Pflaster', quantity: null, personId: ben });
	shopItems.addItem(db, { listId: markt, name: 'Trauben', quantity: '500 g', personId: mia });

	await pause();

	// --- Rezepte und Essensplan ------------------------------------------------------
	const recipeData: [string, string[], string, string][] = [
		[
			'Spaghetti Bolognese',
			['Kinderliebling', 'Pasta'],
			'500 g Spaghetti\n500 g Hackfleisch\n1 Zwiebel, gewürfelt\n2 Karotten\n800 g passierte Tomaten\n2 EL Tomatenmark\nParmesan\nSalz, Pfeffer',
			'Zwiebel und Karotten fein würfeln und anbraten.\nHackfleisch dazu und krümelig braten.\nTomatenmark kurz mitrösten, passierte Tomaten dazu und 30 Minuten köcheln.\nMit Spaghetti und Parmesan servieren.'
		],
		[
			'Ofengemüse mit Feta',
			['vegetarisch', 'Ofen'],
			'4 Kartoffeln\n2 Paprika\n1 Zucchini\n1 rote Zwiebel\n200 g Feta\n3 EL Olivenöl\nRosmarin',
			'Ofen auf 200 °C vorheizen.\nGemüse in Stücke schneiden, mit Öl und Rosmarin mischen.\n35 Minuten backen, Feta darüberbröseln und 10 Minuten weiterbacken.'
		],
		[
			'Pizza vom Blech',
			['Kinderliebling', 'Ofen'],
			'500 g Mehl\n1 Würfel Hefe\n300 ml Wasser\n400 g Tomaten, passiert\n2 Kugeln Mozzarella\nBasilikum\nSalami',
			'Teig kneten und 1 Stunde gehen lassen.\nAufs Blech ziehen, belegen und bei 250 °C 12 Minuten backen.'
		],
		[
			'Linsen-Curry',
			['vegetarisch', 'schnell'],
			'250 g rote Linsen\n400 ml Kokosmilch\n1 Dose Tomaten\n1 Zwiebel\n2 TL Currypulver\nReis',
			'Zwiebel andünsten, Curry kurz mitrösten.\nLinsen, Kokosmilch und Tomaten dazu, 15 Minuten köcheln.\nMit Reis servieren.'
		],
		[
			'Pfannkuchen mit Apfelmus',
			['Kinderliebling', 'süß', 'schnell'],
			'250 g Mehl\n3 Eier\n500 ml Milch\n1 Prise Salz\nApfelmus',
			'Teig verrühren und 10 Minuten quellen lassen.\nIn der Pfanne dünne Pfannkuchen backen und mit Apfelmus servieren.'
		],
		[
			'Hähnchen-Gemüse-Pfanne',
			['schnell'],
			'400 g Hähnchenbrust\n1 Brokkoli\n2 Karotten\n3 EL Sojasoße\n1 Stück Ingwer\nReis',
			'Hähnchen in Streifen schneiden und scharf anbraten.\nGemüse dazu, mit Sojasoße und Ingwer abschmecken.'
		],
		[
			'Kartoffelsuppe',
			['vegetarisch', 'Suppe'],
			'1 kg Kartoffeln\n2 Karotten\n1 Stange Lauch\n1 l Gemüsebrühe\n100 ml Sahne\nMajoran',
			'Gemüse würfeln, in Brühe 20 Minuten kochen.\nTeilweise pürieren, mit Sahne und Majoran abschmecken.'
		],
		[
			'Lachs mit Ofenkartoffeln',
			['Fisch', 'Ofen'],
			'4 Lachsfilets\n1 kg kleine Kartoffeln\n1 Zitrone\nDill\n200 g Schmand',
			'Kartoffeln halbieren und 30 Minuten backen.\nLachs mit Zitrone 15 Minuten mitbacken.\nMit Dill-Schmand servieren.'
		],
		[
			'Käsespätzle',
			['vegetarisch', 'Kinderliebling'],
			'500 g Spätzle\n250 g Bergkäse, gerieben\n3 Zwiebeln\n2 EL Butter\nSchnittlauch',
			'Zwiebeln in Butter goldbraun rösten.\nSpätzle und Käse schichtweise in eine Form geben, kurz überbacken.\nMit Röstzwiebeln und Schnittlauch servieren.'
		],
		[
			'Chili sin Carne',
			['vegetarisch', 'Vorrat'],
			'1 Dose Kidneybohnen\n1 Dose Mais\n2 Paprika\n800 g Tomaten, gehackt\n1 Zwiebel\nChili, Kreuzkümmel',
			'Zwiebel und Paprika anbraten, Gewürze dazu.\nTomaten, Bohnen und Mais 25 Minuten köcheln lassen.'
		],
		[
			'Wraps mit Hähnchen',
			['schnell', 'Kinderliebling'],
			'8 Weizen-Tortillas\n400 g Hähnchenbrust\n1 Eisbergsalat\n2 Tomaten\n200 g Schmand\n100 g Käse, gerieben',
			'Hähnchen anbraten, Gemüse schneiden.\nAlles auf den Tisch stellen – jeder rollt selbst.'
		],
		[
			'Gemüse-Lasagne',
			['vegetarisch', 'Ofen'],
			'12 Lasagneplatten\n2 Zucchini\n500 g Blattspinat\n500 g Ricotta\n800 g Tomaten, passiert\n200 g Mozzarella',
			'Gemüse andünsten, mit Tomaten schichten.\nRicotta und Mozzarella obenauf, 40 Minuten bei 180 °C backen.'
		]
	];
	const recipeIds = new Map<string, string>();
	for (const [title, tags, ingredients, instructions] of recipeData) {
		const r = recipes.createRecipe(
			db,
			{ title, sourceUrl: null, instructions, ingredients: parseIngredients(ingredients), tags },
			anna
		);
		recipeIds.set(title, r.id);
	}
	const meals: Record<number, string> = {
		[-13]: 'Spaghetti Bolognese',
		[-12]: 'Kartoffelsuppe',
		[-11]: 'Hähnchen-Gemüse-Pfanne',
		[-10]: 'Ofengemüse mit Feta',
		[-9]: 'Essen gehen',
		[-8]: 'Pfannkuchen mit Apfelmus',
		[-7]: 'Käsespätzle',
		[-6]: 'Wraps mit Hähnchen',
		[-5]: 'Lachs mit Ofenkartoffeln',
		[-4]: 'Reste',
		[-3]: 'Spaghetti Bolognese',
		[-2]: 'Linsen-Curry',
		// Noch ohne Bewertung: „Wie war gestern …?“
		[-1]: 'Chili sin Carne',
		0: 'Pizza vom Blech',
		1: 'Ofengemüse mit Feta',
		2: 'Pfannkuchen mit Apfelmus',
		3: 'Hähnchen-Gemüse-Pfanne',
		4: 'Gemüse-Lasagne',
		5: 'Essen bei Oma',
		6: 'Kartoffelsuppe',
		7: 'Reste',
		8: 'Wraps mit Hähnchen',
		9: 'Linsen-Curry',
		10: 'Lachs mit Ofenkartoffeln',
		11: 'Käsespätzle',
		13: 'Spaghetti Bolognese'
	};
	for (const [offset, title] of Object.entries(meals)) {
		const id = recipeIds.get(title);
		plan.setEntry(db, d(Number(offset)), id ? { recipeId: id } : { text: title }, anna);
	}
	const ratings: Record<string, Rating[]> = {
		'Spaghetti Bolognese': ['gern', 'gern', 'gern', 'gern'],
		'Pizza vom Blech': ['gern', 'gern', 'gern', 'gern'],
		'Ofengemüse mit Feta': ['gern', 'gern', 'geht', 'geht'],
		'Linsen-Curry': ['gern', 'geht', 'nicht', 'geht'],
		'Pfannkuchen mit Apfelmus': ['geht', 'gern', 'gern', 'gern'],
		Kartoffelsuppe: ['gern', 'gern', 'geht', 'nicht'],
		'Lachs mit Ofenkartoffeln': ['gern', 'gern', 'geht', 'geht'],
		Käsespätzle: ['gern', 'gern', 'gern', 'gern'],
		'Wraps mit Hähnchen': ['gern', 'geht', 'gern', 'gern']
	};
	for (const [title, values] of Object.entries(ratings)) {
		values.forEach((rating, i) =>
			recipes.setRating(db, recipeIds.get(title)!, everyone[i], rating)
		);
	}
	// Bewertungen kommen in echt verteilt nach den Mahlzeiten, nicht alle heute.
	const rated = db
		.select({ id: schema.activity.id })
		.from(schema.activity)
		.where(eq(schema.activity.kind, 'rating'))
		.all();
	for (const { id } of rated) {
		db.update(schema.activity)
			.set({ at: at(d(-1 - Math.floor(random() * 40)), '19:45') })
			.where(eq(schema.activity.id, id))
			.run();
	}
	await pause();

	// --- Wochenaufgaben -------------------------------------------------------------
	const start = mondayOf(d(-42));
	const choreDefs: [
		name: string,
		frequency: string,
		points: number,
		mode: 'rotation' | 'open' | 'fixed',
		rotation: string,
		rotationPersonIds: string[],
		fixedPersonIds: string[]
	][] = [
		['Spülmaschine ausräumen', 'day:1', 5, 'rotation', 'day:1', [tom, mia, anna, ben], []],
		['Müll rausbringen', 'week:1', 10, 'rotation', 'week:1', [tom, ben], []],
		['Bad putzen', 'week:1', 20, 'rotation', 'week:1', [anna, ben], []],
		['Staubsaugen', 'week:1', 15, 'open', 'week:1', [], []],
		['Blumen gießen', 'week:1', 5, 'fixed', 'week:1', [], [mia]],
		['Altpapier zur Tonne', 'week:2', 10, 'fixed', 'week:1', [], [tom]],
		['Auto aussaugen', 'month:1', 25, 'rotation', 'month:1', [ben, tom], []]
	];
	for (const [
		name,
		frequency,
		points,
		mode,
		rotation,
		rotationPersonIds,
		fixedPersonIds
	] of choreDefs) {
		chores.saveChore(
			db,
			null,
			{
				name,
				note: '',
				frequency,
				points: String(points),
				mode,
				rotation,
				rotationPersonIds,
				currentId: rotationPersonIds[0] ?? '',
				fixedPersonIds
			},
			start
		);
	}
	// Heute früh erledigt – aber nie in der Zukunft, wenn die Demo nachts startet.
	const morning = at(today, '07:10');
	const thisMorning = morning < now ? morning : now;
	for (let monday = start; monday <= today; monday = addDays(monday, 7)) {
		for (const c of chores.listWeek(db, monday, anna)) {
			for (const o of c.occurrences) {
				const dueDay = c.frequency.unit === 'day' ? o.periodStart : o.periodEnd;
				const finished =
					o.periodEnd < today || (c.frequency.unit === 'day' && o.periodStart < today);
				const thisWeek = !finished && o.periodStart <= today;
				if (
					!(finished && random() < 0.88) &&
					!(thisWeek && c.mode !== 'rotation' && random() < 0.5)
				)
					continue;
				const doer = o.assignees[0]?.id ?? pick(everyone);
				const doneDay =
					dueDay < today
						? c.frequency.unit === 'day'
							? dueDay
							: addDays(o.periodStart, Math.floor(random() * 5))
						: o.periodStart;
				chores.setOccurrenceDone(
					db,
					c.id,
					o.periodStart,
					true,
					doer,
					doneDay >= today ? thisMorning : at(doneDay, '17:20')
				);
			}
		}
	}

	await pause();

	// --- Schule ---------------------------------------------------------------------
	const schoolPlan = (
		personId: string,
		subjects: [string, string, string?][],
		week: string[][],
		blocks: Parameters<typeof school.saveBlock>[3][]
	) => {
		const planId = ok(
			school.createPlan(
				db,
				{ personId, validFrom: currentSchoolYearStart(today), copyFromId: '' },
				anna
			),
			'Plan'
		);
		const ids = new Map<string, string>();
		for (const [name, kuerzel, bring] of subjects) {
			ids.set(
				kuerzel,
				ok(
					school.saveSubject(db, planId, null, { name, kuerzel, farbe: '', bring: bring ?? '' }),
					name
				)
			);
		}
		week.forEach((day, i) => {
			day.forEach((k, p) => {
				if (k)
					ok(
						school.setLesson(db, planId, { weekday: i + 1, period: p + 1, subjectId: ids.get(k)! }),
						'Stunde'
					);
			});
		});
		for (const block of blocks) ok(school.saveBlock(db, planId, null, block), 'Betreuung');
	};
	schoolPlan(
		tom,
		[
			['Deutsch', 'D'],
			['Mathe', 'M', 'Geodreieck'],
			['Englisch', 'E'],
			['Französisch', 'F'],
			['Biologie', 'Bio'],
			['Geschichte', 'G'],
			['Sport', 'Sp', 'Sportzeug'],
			['Musik', 'Mu', 'Flöte'],
			['Kunst', 'BK', 'Malkasten'],
			['Physik', 'Ph'],
			['Religion', 'Rel'],
			['Informatik', 'Inf', 'USB-Stick']
		],
		[
			['M', 'M', 'D', 'E', 'Bio', 'G'],
			['F', 'E', 'Sp', 'Sp', 'Mu', 'D', 'Inf', 'Inf'],
			['D', 'M', 'Ph', 'F', 'Rel', 'BK'],
			['E', 'D', 'M', 'G', 'BK', 'BK', 'Ph'],
			['Bio', 'F', 'M', 'E', 'Rel', 'D']
		],
		[{ weekday: 1, start: '15:00', end: '16:30', title: 'Schach-AG', kind: 'club' }]
	);
	schoolPlan(
		mia,
		[
			['Deutsch', 'D', 'Lesebuch'],
			['Mathe', 'M'],
			['Sachunterricht', 'Sa'],
			['Sport', 'Sp', 'Turnbeutel'],
			['Musik', 'Mu'],
			['Kunst', 'BK', 'Malkittel'],
			['Religion', 'Rel'],
			['Englisch', 'E']
		],
		[
			['D', 'D', 'M', 'Sa', 'Mu'],
			['M', 'D', 'Sp', 'Sp'],
			['D', 'M', 'E', 'BK', 'BK'],
			['Sa', 'D', 'M', 'Rel'],
			['M', 'D', 'Rel', 'Sa']
		],
		[
			{ weekday: 1, start: '12:15', end: '14:00', title: 'Kernzeit', kind: 'care' },
			{ weekday: 2, start: '11:15', end: '14:00', title: 'Kernzeit', kind: 'care' },
			{ weekday: 3, start: '12:15', end: '14:00', title: 'Kernzeit', kind: 'care' },
			{ weekday: 4, start: '11:15', end: '15:00', title: 'Kernzeit', kind: 'care' },
			{ weekday: 4, start: '13:30', end: '15:00', title: 'Theater-AG', kind: 'club' }
		]
	);
	ok(
		saveChange(
			db,
			null,
			{
				personId: mia,
				date: nearestSchoolDay(today, 1),
				kind: 'info',
				periods: [],
				endTime: null,
				reason: null,
				bring: 'Unterschriebener Elternbrief',
				note: 'Wandertag-Geld (5 €) abgeben'
			},
			anna
		),
		'Änderung Mia'
	);
	ok(
		saveChange(
			db,
			null,
			{
				personId: tom,
				date: nearestSchoolDay(d(2), 1),
				kind: 'end_early',
				periods: [],
				endTime: '11:15',
				reason: 'Pädagogischer Tag',
				bring: null,
				note: null
			},
			ben
		),
		'Änderung Tom'
	);
	for (const [personId, offset, subject, grade, note] of [
		[tom, -4, 'Englisch', '2+', 'Vokabeltest'],
		[tom, -11, 'Mathe', '2', 'Klassenarbeit Brüche'],
		[tom, -53, 'Mathe', '3', 'Test Bruchrechnen'],
		[tom, -60, 'Englisch', '2-', 'Klassenarbeit Unit 1'],
		[tom, -18, 'Deutsch', '3+', 'Aufsatz'],
		[tom, -25, 'Biologie', '1-', 'Referat Wald'],
		[tom, -39, 'Französisch', '2-', null],
		[tom, -46, 'Physik', '2', 'Test Optik'],
		[mia, -9, 'Deutsch', 'sehr gut', 'Lesen geübt'],
		[mia, -30, 'Mathe', 'gut', null]
	] as const) {
		ok(
			saveGrade(
				db,
				null,
				{ personId, date: nearestSchoolDay(d(offset), -1), subject, grade, note },
				anna
			),
			'Note'
		);
	}

	// --- Kindersparplan ---------------------------------------------------------------
	const month = today.slice(0, 7);
	const yearly = (monthDay: string, back = 0) => lastYearly(today, monthDay, back);
	ok(
		savings.saveRule(db, tom, {
			fromMonth: addMonths(month, -26),
			rateCents: 1000,
			interestBp: 300,
			interval: 'quarterly'
		}),
		'Sparplan Tom'
	);
	ok(
		savings.saveRule(db, tom, {
			fromMonth: addMonths(month, -6),
			rateCents: 1500,
			interestBp: 300,
			interval: 'quarterly'
		}),
		'Sparplan Tom'
	);
	ok(
		savings.saveRule(db, mia, {
			fromMonth: addMonths(month, -24),
			rateCents: 500,
			interestBp: 300,
			interval: 'quarterly'
		}),
		'Sparplan Mia'
	);
	for (const [personId, kind, date, cents, note] of [
		[tom, 'deposit', yearly('04-20', 1), 2000, 'Ostergeld von Oma'],
		[tom, 'deposit', yearly('12-24', 1), 5000, 'Weihnachtsgeld von Opa'],
		[tom, 'withdrawal', yearly('07-30'), 4000, 'Neues Fahrradschloss und Klingel'],
		[tom, 'deposit', yearly('12-24'), 5000, 'Weihnachtsgeld von Opa'],
		[mia, 'deposit', yearly('12-24', 1), 3000, 'Weihnachtsgeld von Opa'],
		[mia, 'deposit', yearly('05-10'), 1000, 'Flohmarkt-Erlös'],
		[mia, 'deposit', yearly('12-24'), 3000, 'Weihnachtsgeld von Opa']
	] as const) {
		ok(
			savings.addEntry(db, personId, { kind, date, cents, note }, anna, today, at(date, '12:00')),
			'Buchung'
		);
	}

	await pause();

	// --- Familienfinanzen: Vorjahr, laufendes und nächstes Jahr, Stände bis zum Vormonat ----
	const actor = { id: anna, name: 'Anna' };
	const shift = fixtureShift(month);
	// Der Plan des Vorjahrs lässt sich nur anlegen, solange er noch gilt.
	const lastYear = new Date(`${Number(today.slice(0, 4)) - 1}-12-31T18:00:00Z`);
	const seeded = finance.seedFinanceFixture(db, actor, persons, lastYear, { shift });
	const loan = finance.seedLoanFixture(db, actor, seeded, lastYear, shift);
	finance.seedSavingsFixture(db, actor, seeded, now, shift);
	const pension = finance.seedPensionFixture(db, actor, seeded, persons, now, shift);
	finance.seedNextPlanFixture(db, actor, seeded, now, shift);
	finance.seedRetirementFixture(db, actor, persons, now, shift);

	return {
		today,
		persons: Object.fromEntries(persons),
		recipe: recipeIds.get('Pizza vom Blech')!,
		shoppingList: supermarkt,
		todoList: haushalt,
		currentPlan: seeded.plan2027,
		accounts: Object.fromEntries(seeded.accounts),
		loan,
		pension
	};
}
