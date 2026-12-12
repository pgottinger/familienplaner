/**
 * Zutaten: Eingabe als Text (eine Zutat pro Zeile, z. B. „500 g Hackfleisch“),
 * gespeichert als Menge (Zahl) + Einheit + Name + Zusatz. Läuft auch im Browser.
 */
import { cleanText, nameKey } from '../shopping/text.ts';

export interface ParsedIngredient {
	name: string;
	/** null = ohne Mengenangabe („Salz“). */
	amount: number | null;
	/** Einheit in Normalform (`UNITS`), null = Stück bzw. keine. */
	unit: string | null;
	note: string | null;
}

interface UnitDef {
	/** Normalform, wie gespeichert und bei Menge 1 angezeigt. */
	unit: string;
	/** Anzeige bei Mengen ungleich 1 (falls anders). */
	plural?: string;
	/** Weitere Schreibweisen (klein, ohne Punkt am Ende). */
	aliases: string[];
	/** Umrechnung in eine Basiseinheit zum Zusammenzählen. */
	base?: { unit: string; factor: number };
}

const UNIT_DEFS: UnitDef[] = [
	{ unit: 'g', aliases: ['g', 'gr', 'gramm'], base: { unit: 'g', factor: 1 } },
	{ unit: 'kg', aliases: ['kg', 'kilo', 'kilogramm'], base: { unit: 'g', factor: 1000 } },
	{ unit: 'ml', aliases: ['ml', 'milliliter'], base: { unit: 'ml', factor: 1 } },
	{ unit: 'cl', aliases: ['cl'], base: { unit: 'ml', factor: 10 } },
	{ unit: 'dl', aliases: ['dl'], base: { unit: 'ml', factor: 100 } },
	{ unit: 'l', aliases: ['l', 'liter', 'ltr'], base: { unit: 'ml', factor: 1000 } },
	{ unit: 'EL', aliases: ['el', 'esslöffel'] },
	{ unit: 'TL', aliases: ['tl', 'teelöffel'] },
	{ unit: 'Msp.', aliases: ['msp', 'messerspitze', 'messerspitzen'] },
	{ unit: 'Prise', plural: 'Prisen', aliases: ['prise', 'prisen'] },
	{ unit: 'Pck.', aliases: ['pck', 'pkg', 'packung', 'packungen', 'päckchen', 'pack'] },
	{ unit: 'Dose', plural: 'Dosen', aliases: ['dose', 'dosen'] },
	{ unit: 'Glas', plural: 'Gläser', aliases: ['glas', 'gläser'] },
	{ unit: 'Becher', aliases: ['becher'] },
	{ unit: 'Flasche', plural: 'Flaschen', aliases: ['flasche', 'flaschen'] },
	{ unit: 'Bund', aliases: ['bund', 'bd'] },
	{ unit: 'Zehe', plural: 'Zehen', aliases: ['zehe', 'zehen'] },
	{ unit: 'Scheibe', plural: 'Scheiben', aliases: ['scheibe', 'scheiben'] },
	{ unit: 'Tasse', plural: 'Tassen', aliases: ['tasse', 'tassen'] },
	{ unit: 'Stange', plural: 'Stangen', aliases: ['stange', 'stangen'] },
	{ unit: 'Zweig', plural: 'Zweige', aliases: ['zweig', 'zweige'] },
	{ unit: 'Blatt', plural: 'Blätter', aliases: ['blatt', 'blätter'] },
	{ unit: 'Kopf', plural: 'Köpfe', aliases: ['kopf', 'köpfe'] },
	{ unit: 'Würfel', aliases: ['würfel'] },
	{ unit: 'Handvoll', aliases: ['handvoll'] },
	{ unit: 'Stück', aliases: ['stück', 'stk', 'st'] }
];

const BY_ALIAS = new Map<string, UnitDef>();
const BY_UNIT = new Map<string, UnitDef>();
for (const def of UNIT_DEFS) {
	BY_UNIT.set(def.unit, def);
	for (const a of def.aliases) BY_ALIAS.set(a, def);
}

/** Normalformen aller bekannten Einheiten (für Hinweise in der Oberfläche). */
export const UNITS = UNIT_DEFS.map((d) => d.unit);

const FRACTIONS: Record<string, number> = {
	'½': 0.5,
	'¼': 0.25,
	'¾': 0.75,
	'⅓': 1 / 3,
	'⅔': 2 / 3
};

// Zahl: „2“, „1,5“, „0.5“, „1/2“, „½“, „1½“, „1 1/2“; Bereich „2-3“ → obere Grenze.
const NUM = String.raw`\d+\s+\d+/\d+|\d+/\d+|\d+(?:[.,]\d+)?(?:\s*[½¼¾⅓⅔])?|[½¼¾⅓⅔]`;
const AMOUNT_RE = new RegExp(
	String.raw`^(?:ca\.?\s*|etwa\s+)?(${NUM})(?:\s*[-–]\s*(${NUM}))?`,
	'iu'
);

function parseNumber(raw: string): number | null {
	const s = raw.trim();
	if (s in FRACTIONS) return FRACTIONS[s];
	const mixed = /^(\d+)\s*([½¼¾⅓⅔])$/u.exec(s);
	if (mixed) return Number(mixed[1]) + FRACTIONS[mixed[2]];
	const mixedSlash = /^(\d+)\s+(\d+)\/(\d+)$/.exec(s);
	if (mixedSlash) {
		const d = Number(mixedSlash[3]);
		return d ? Number(mixedSlash[1]) + Number(mixedSlash[2]) / d : null;
	}
	const slash = /^(\d+)\/(\d+)$/.exec(s);
	if (slash) return Number(slash[2]) ? Number(slash[1]) / Number(slash[2]) : null;
	const n = Number(s.replace(',', '.'));
	return Number.isFinite(n) ? n : null;
}

/** Sucht eine Einheit am Anfang von `rest` („g Mehl“, „EL. Öl“, „500g“ ist schon abgetrennt). */
function takeUnit(rest: string): { unit: string | null; rest: string } {
	const m = /^([\p{L}]+)\.?(?:\s+|$)/u.exec(rest);
	if (!m) return { unit: null, rest };
	const def = BY_ALIAS.get(m[1].toLocaleLowerCase('de-DE'));
	if (!def) return { unit: null, rest };
	const after = rest.slice(m[0].length);
	// Ohne folgenden Namen ist das Wort selbst die Zutat („2 Würfel“ wäre seltsam, „Bund“ allein auch).
	if (!after.trim()) return { unit: null, rest };
	return { unit: def.unit, rest: after };
}

/** Trennt Zusätze ab: „Feta (gewürfelt)“, „Zwiebeln, fein gehackt“. */
function splitNote(text: string): { name: string; note: string | null } {
	let name = text;
	const notes: string[] = [];
	const paren = /\s*\(([^)]*)\)\s*/.exec(name);
	if (paren) {
		if (paren[1].trim()) notes.push(paren[1].trim());
		name = (name.slice(0, paren.index) + ' ' + name.slice(paren.index + paren[0].length)).trim();
	}
	const comma = name.indexOf(',');
	if (comma > 0) {
		const after = name.slice(comma + 1).trim();
		if (after) notes.unshift(after);
		name = name.slice(0, comma).trim();
	}
	return { name: cleanText(name), note: notes.length ? cleanText(notes.join(', ')) : null };
}

/**
 * Zerlegt eine Zeile wie „500 g Hackfleisch“, „2 Zwiebeln, gewürfelt“,
 * „1 ½ TL Salz“ oder „Pfeffer“. Aufzählungszeichen werden entfernt; leere Zeilen und
 * Zwischenüberschriften mit Doppelpunkt am Ende ergeben null.
 */
export function parseIngredientLine(line: string): ParsedIngredient | null {
	let text = cleanText(line.replace(/^\s*(?:[-*•–]|\d+[.)])\s+/u, ''));
	// Leere Zeilen und Zwischenüberschriften („Für die Soße:“) überspringen.
	if (!text || text.endsWith(':')) return null;

	let amount: number | null = null;
	const m = AMOUNT_RE.exec(text);
	if (m) {
		const upper = m[2] ? parseNumber(m[2]) : null;
		amount = upper ?? parseNumber(m[1]);
		text = text.slice(m[0].length).trimStart();
	}

	let unit: string | null = null;
	if (amount !== null || /^[\p{L}]+\.?\s/u.test(text)) {
		({ unit, rest: text } = takeUnit(text));
	}
	// „1 Prise Salz“ ok; „Prise Salz“ (ohne Zahl) → Menge 1.
	if (unit && amount === null) amount = 1;

	const { name, note } = splitNote(text);
	if (!name) return null;
	if (unit === 'Stück') unit = null;
	return { name, amount, unit, note };
}

/** Parst alle Zeilen eines Textfelds (leere Zeilen werden übersprungen). */
export function parseIngredients(text: string): ParsedIngredient[] {
	return text
		.split(/\r?\n/)
		.map(parseIngredientLine)
		.filter((x): x is ParsedIngredient => x !== null);
}

/** Zahl deutsch formatiert: 0.5 → „½“, 1.5 → „1½“, 2.25 → „2¼“, 0.4 → „0,4“. */
export function formatAmount(amount: number): string {
	const whole = Math.floor(amount + 1e-9);
	const frac = amount - whole;
	for (const [sym, val] of Object.entries(FRACTIONS)) {
		if (Math.abs(frac - val) < 0.01) return whole ? `${whole}${sym}` : sym;
	}
	return String(Math.round(amount * 100) / 100).replace('.', ',');
}

/** Einheit passend zur Menge („2 Dosen“, „1 Dose“). */
export function unitLabel(unit: string, amount: number | null): string {
	const def = BY_UNIT.get(unit);
	if (!def) return unit;
	return amount !== null && Math.abs(amount - 1) > 1e-9 && def.plural ? def.plural : def.unit;
}

/** „500 g“, „2 Dosen“, „3“, '' (ohne Menge). */
export function formatQuantity(amount: number | null, unit: string | null): string {
	if (amount === null) return unit ? unitLabel(unit, null) : '';
	const n = formatAmount(amount);
	return unit ? `${n} ${unitLabel(unit, amount)}` : n;
}

/** Zeile für das Textfeld beim Bearbeiten (Umkehrung von `parseIngredientLine`). */
export function formatIngredientLine(i: ParsedIngredient): string {
	const q = formatQuantity(i.amount, i.unit);
	return [q, i.name].filter(Boolean).join(' ') + (i.note ? `, ${i.note}` : '');
}

// ---------------------------------------------------------------------------
// Zusammenzählen für die Einkaufsliste
// ---------------------------------------------------------------------------

export interface PlannedIngredient extends ParsedIngredient {
	articleId: string | null;
	/** Rezepttitel und Tag, für die Herkunftsangabe. */
	recipeTitle: string;
	date: string;
}

export interface ShoppingNeed {
	/** Stabiler Schlüssel: Artikel-ID bzw. normalisierter Name. */
	key: string;
	articleId: string | null;
	name: string;
	/** Menge für die Einkaufsliste, z. B. „900 g“ oder „2 Dosen + 200 g“; null = ohne. */
	quantity: string | null;
	/** Herkunft, z. B. [{ title: 'Lasagne', date: '2026-12-14' }]. */
	uses: { title: string; date: string }[];
	/**
	 * Vermutlich im Vorrat: nur ohne Menge oder in Löffel-/Prisenmengen
	 * („Salz“, „1 EL Öl“). Wird nicht vorausgewählt.
	 */
	pantry: boolean;
}

/** Einheiten, bei denen man meist nichts einkauft (Vorrat). */
const PANTRY_UNITS = new Set(['EL', 'TL', 'Prise', 'Msp.']);

/** Basiseinheit zum Addieren (kg → g, l → ml), sonst die Einheit selbst. */
function toBase(amount: number, unit: string | null): { unit: string; amount: number } {
	const def = unit ? BY_UNIT.get(unit) : undefined;
	if (def?.base) return { unit: def.base.unit, amount: amount * def.base.factor };
	return { unit: unit ?? '', amount };
}

/** Summe in Basiseinheit wieder lesbar: 1500 g → „1,5 kg“, 750 ml → „750 ml“. */
function formatBase(amount: number, unit: string): string {
	if (unit === 'g' && amount >= 1000) return formatQuantity(amount / 1000, 'kg');
	if (unit === 'ml' && amount >= 1000) return formatQuantity(amount / 1000, 'l');
	return formatQuantity(amount, unit || null);
}

export function ingredientKey(articleId: string | null, name: string): string {
	return articleId ?? `name:${nameKey(name)}`;
}

/**
 * Fasst die Zutaten mehrerer Gerichte zusammen: gleiche Artikel werden addiert,
 * soweit die Einheiten zusammenpassen (g/kg, ml/l, gleiche Einheit), sonst mit
 * „+“ aneinandergehängt. Reihenfolge: wie zuerst im Plan vorkommend.
 */
export function aggregateIngredients(items: PlannedIngredient[]): ShoppingNeed[] {
	const groups = new Map<
		string,
		{ need: ShoppingNeed; sums: Map<string, number>; order: string[]; pantry: boolean }
	>();
	for (const i of items) {
		const key = ingredientKey(i.articleId, i.name);
		let g = groups.get(key);
		if (!g) {
			g = {
				need: { key, articleId: i.articleId, name: i.name, quantity: null, uses: [], pantry: true },
				sums: new Map(),
				order: [],
				pantry: true
			};
			groups.set(key, g);
		}
		if (!g.need.uses.some((u) => u.title === i.recipeTitle && u.date === i.date)) {
			g.need.uses.push({ title: i.recipeTitle, date: i.date });
		}
		if (i.amount !== null && !(i.unit && PANTRY_UNITS.has(i.unit))) g.pantry = false;
		if (i.amount !== null) {
			const b = toBase(i.amount, i.unit);
			if (!g.sums.has(b.unit)) g.order.push(b.unit);
			g.sums.set(b.unit, (g.sums.get(b.unit) ?? 0) + b.amount);
		}
	}
	return [...groups.values()].map(({ need, sums, order, pantry }) => ({
		...need,
		pantry,
		quantity: order.length ? order.map((u) => formatBase(sums.get(u)!, u)).join(' + ') : null
	}));
}
