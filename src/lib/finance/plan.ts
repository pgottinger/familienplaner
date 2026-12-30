/**
 * Rechenlogik des Finanzplans (Issue #114, Stufe 1): rein und deterministisch, Beträge in
 * ganzen Cent. Der Plan beschreibt einen **typischen Monat** (AN-1): Jahresbeträge werden
 * auf zwölf Monate umgelegt (T-6), daraus entstehen Kaskade, Blöcke, die Zeile „Gesamt“ je
 * Konto und die Geldflüsse. Gerechnet wird nur auf dem Server; der Ordner hat trotzdem
 * keine Server-Abhängigkeiten.
 */
import { roundDiv } from './money.ts';
import { addMonths, monthOfDate, monthStart } from './months.ts';

export const ITEM_KINDS = ['income', 'expense', 'transfer'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
export type Stage = 'income' | 'running' | 'saving' | 'other';
export type Basis = 'month' | 'year';

export const STAGES: readonly Stage[] = ['income', 'running', 'saving', 'other'];

export const ITEM_KIND_LABELS: Record<ItemKind, string> = {
	income: 'Einnahme',
	expense: 'Ausgabe',
	transfer: 'Umbuchung'
};

export const STAGE_LABELS: Record<Stage, string> = {
	income: 'Einnahmen',
	running: 'Laufende Kosten',
	saving: 'Sparen',
	other: 'Sonstige Ausgaben'
};

/** Buchung auf ein Konto (Betrag mit Vorzeichen, auf der Basis des Postens). */
export interface Leg {
	accountId: string;
	amountCents: number;
}

export interface PlanItem {
	id: string;
	kind: ItemKind;
	name: string;
	categoryId: string;
	basis: Basis;
	bookingDay: number | null;
	validFrom: string | null;
	validTo: string | null;
	endUncertain: boolean;
	position: number;
	/** Quelle (negativ) zuerst, dann die Ziele in ihrer Reihenfolge. */
	legs: Leg[];
}

export interface Category {
	id: string;
	name: string;
	stage: Stage;
	position: number;
}

// ---------------------------------------------------------------------------
// Buchungen

/**
 * Prüft die Buchungen eines Postens (F-3): Einnahme genau ein Eingang, Ausgabe genau ein
 * Abgang, Umbuchung ein Abgang und ein oder mehrere Eingänge mit Summe 0; jedes Konto
 * höchstens einmal. Gibt eine Fehlermeldung oder null zurück.
 */
export function legsError(kind: ItemKind, legs: Leg[]): string | null {
	if (legs.length === 0) return 'Bitte ein Konto wählen.';
	if (legs.some((l) => !Number.isSafeInteger(l.amountCents) || l.amountCents === 0)) {
		return 'Jede Buchung braucht einen Betrag.';
	}
	if (new Set(legs.map((l) => l.accountId)).size !== legs.length) {
		return 'Jedes Konto darf im Posten nur einmal vorkommen.';
	}
	const plus = legs.filter((l) => l.amountCents > 0);
	const minus = legs.filter((l) => l.amountCents < 0);
	if (kind === 'income') {
		return legs.length === 1 && plus.length === 1
			? null
			: 'Eine Einnahme geht auf genau ein Konto.';
	}
	if (kind === 'expense') {
		return legs.length === 1 && minus.length === 1
			? null
			: 'Eine Ausgabe geht von genau einem Konto ab.';
	}
	if (minus.length !== 1 || plus.length < 1) {
		return 'Eine Umbuchung geht von einem Konto auf ein oder mehrere andere.';
	}
	const sum = legs.reduce((s, l) => s + l.amountCents, 0);
	return sum === 0 ? null : 'Die Beträge der Zielkonten ergeben nicht den Betrag der Umbuchung.';
}

/** Betrag des Postens auf seiner Basis (immer positiv): Eingang bzw. Abgang. */
export function itemAmount(item: Pick<PlanItem, 'kind' | 'legs'>): number {
	if (item.kind === 'income') return item.legs[0]?.amountCents ?? 0;
	return -(item.legs.find((l) => l.amountCents < 0)?.amountCents ?? 0) || 0;
}

/**
 * Monatsanteile der Buchungen (T-6): Monatsbeträge unverändert, Jahresbeträge ÷ 12
 * kaufmännisch auf Cent, in jedem Monat gleich. Bei einer Umbuchung bestimmt der gerundete
 * Abgang die Summe; die Ziele bekommen ihren abgerundeten Anteil und die fehlenden Cent
 * nach dem größten Rest (Hamilton-Verfahren, bei gleichem Rest das frühere Ziel). So geht
 * die Umbuchung auf, und kein Ziel wird kleiner als sein abgerundeter Anteil (T-120).
 */
export function monthlyLegs(item: Pick<PlanItem, 'basis' | 'kind' | 'legs'>): Leg[] {
	if (item.basis === 'month') return item.legs.map((l) => ({ ...l }));
	if (item.kind !== 'transfer') {
		return item.legs.map((l) => ({ ...l, amountCents: roundDiv(l.amountCents, 12) }));
	}
	const legs = item.legs.map((l) =>
		l.amountCents < 0
			? { ...l, amountCents: roundDiv(l.amountCents, 12) }
			: { ...l, amountCents: Math.floor(l.amountCents / 12) }
	);
	const targets = item.legs
		.map((l, i) => ({ i, rest: l.amountCents % 12 }))
		.filter(({ i }) => item.legs[i].amountCents > 0)
		.sort((a, b) => b.rest - a.rest || a.i - b.i);
	let missing = -legs.reduce((s, l) => s + l.amountCents, 0);
	for (const t of targets) {
		if (missing <= 0) break;
		legs[t.i].amountCents += 1;
		missing -= 1;
	}
	return legs;
}

/** Monatsanteil eines Jahresbetrags (Anzeige im Formular, F-6). */
export function monthlyShare(cents: number, basis: Basis): number {
	return basis === 'year' ? roundDiv(cents, 12) : cents;
}

/** Zählt der Posten im Monat (Gültigkeit von/bis, beide einschließlich)? */
export function isActive(item: Pick<PlanItem, 'validFrom' | 'validTo'>, month: string): boolean {
	return (!item.validFrom || item.validFrom <= month) && (!item.validTo || month <= item.validTo);
}

/** Posten mit unsicherem Ende, die im Monat noch zählen (Hinweis, E-22). */
export function uncertainItems<T extends PlanItem & { endUncertain: boolean }>(
	items: T[],
	month: string
): T[] {
	return items.filter((i) => i.endUncertain && isActive(i, month));
}

/**
 * Endet der Posten vor dem Beginn der Version (Issue #154)? Typisch nach dem Kopieren: Ein
 * Posten „bis 12/2026“ zählt in der Version ab 01/2027 nie und wartet aufs Übernehmen.
 */
export function endsBeforeVersion(
	item: Pick<PlanItem, 'validTo'>,
	versionValidFrom: string
): boolean {
	return item.validTo !== null && item.validTo < versionValidFrom;
}

/**
 * Neues Ende eines übernommenen Postens (Issue #154): das Ende der Version, bei der neuesten
 * Version (offenes Ende) ihr zwölfter Monat – eine Version gilt in der Regel ein Jahr. So
 * bleibt der Posten befristet und meldet sich mit der nächsten Kopie wieder zum Prüfen.
 */
export function extendedValidTo(
	version: { validFrom: string },
	state: Pick<VersionState, 'validTo'>
): string {
	return state.validTo ?? addMonths(version.validFrom, 11);
}

/**
 * Vorbelegte Gültigkeit eines neuen Postens (Issue #221): von Beginn bis Ende der Version wie
 * beim Übernehmen (`extendedValidTo`). Gilt eine Version ohne Nachfolger schon länger als zwölf
 * Monate, bleibt das Ende leer – sonst wäre der neue Posten von Anfang an abgelaufen.
 */
export function newItemPeriod(
	version: { validFrom: string },
	state: Pick<VersionState, 'validTo'>,
	todayMonth: string
): { validFrom: string; validTo: string } {
	const end = extendedValidTo(version, state);
	const expired = state.validTo === null && end < todayMonth;
	return { validFrom: version.validFrom, validTo: expired ? '' : end };
}

// ---------------------------------------------------------------------------
// Versionen

export type LockMode = 'auto' | 'locked' | 'unlocked';

/** Gespeicherten Wert lesen; Unbekanntes gilt als `auto`. */
export function toLockMode(value: string): LockMode {
	return value === 'locked' || value === 'unlocked' ? value : 'auto';
}

export interface PlanVersion {
	id: string;
	validFrom: string;
	lockMode: LockMode;
	lockedAt: Date | null;
}

/** Version, die im Monat gilt: die jüngste mit `validFrom` ≤ Monat (US-7). */
export function planFor<T extends Pick<PlanVersion, 'validFrom'>>(
	plans: T[],
	month: string
): T | null {
	let best: T | null = null;
	for (const p of plans) {
		if (p.validFrom <= month && (!best || p.validFrom > best.validFrom)) best = p;
	}
	return best;
}

export type VersionStatus = 'future' | 'current' | 'past';

export interface VersionState {
	/** Letzter Monat der Gültigkeit (Vormonat der nächsten Version) oder null = offen. */
	validTo: string | null;
	status: VersionStatus;
	/** Schreibgeschützt (E-4). */
	locked: boolean;
	/** Seit wann gesperrt (für die Spalten später angelegter Konten, E-23), sonst null. */
	lockedSince: Date | null;
	/** Eine neuere Version gilt schon. */
	superseded: boolean;
}

/**
 * Zustand einer Version am Tag `today` (Monat `YYYY-MM`): Zeitraum, „gilt jetzt“,
 * Schreibschutz. `auto` sperrt, sobald eine neuere Version gilt; `unlocked` hebt das auf.
 */
export function versionState(
	plans: Pick<PlanVersion, 'validFrom'>[],
	plan: PlanVersion,
	todayMonth: string
): VersionState {
	const next = plans
		.filter((p) => p.validFrom > plan.validFrom)
		.sort((a, b) => a.validFrom.localeCompare(b.validFrom))[0];
	const validTo = next ? addMonths(next.validFrom, -1) : null;
	const superseded = !!next && next.validFrom <= todayMonth;
	const status: VersionStatus =
		plan.validFrom > todayMonth ? 'future' : superseded ? 'past' : 'current';
	let lockedSince: Date | null = null;
	if (plan.lockMode === 'locked') lockedSince = plan.lockedAt ?? monthStart(plan.validFrom);
	else if (plan.lockMode === 'auto' && next && superseded) lockedSince = monthStart(next.validFrom);
	return { validTo, status, locked: lockedSince !== null, lockedSince, superseded };
}

/**
 * Monat, für den eine Version gerechnet wird: der aktuelle, wenn die Version gerade gilt,
 * sonst ihr erster (Zukunft) bzw. letzter Monat (Vergangenheit).
 */
export function referenceMonth(
	state: Pick<VersionState, 'validTo'>,
	validFrom: string,
	todayMonth: string
): string {
	if (todayMonth < validFrom) return validFrom;
	if (state.validTo && todayMonth > state.validTo) return state.validTo;
	return todayMonth;
}

// ---------------------------------------------------------------------------
// Spalten (Konten)

export interface ColumnAccount {
	id: string;
	position: number;
	createdAt: Date;
	archivedAt: Date | null;
}

/**
 * Spalten einer Version = Konten in ihrer Reihenfolge (US-3, E-23): jedes Konto mit
 * Buchungen in der Version; sonst (a) archivierte nur in Versionen, die bei der
 * Archivierung schon galten, (b) in gesperrten Versionen keine Konten, die erst nach dem
 * Sperren angelegt wurden. Kredite sind keine Konten und haben keine Spalte.
 */
export function planColumns<T extends ColumnAccount>(
	accounts: T[],
	plan: { validFrom: string; lockedSince: Date | null },
	items: Pick<PlanItem, 'legs'>[]
): T[] {
	const booked = new Set(items.flatMap((i) => i.legs.map((l) => l.accountId)));
	return accounts
		.filter((a) => {
			if (booked.has(a.id)) return true;
			if (a.archivedAt && monthOfDate(a.archivedAt) < plan.validFrom) return false;
			if (plan.lockedSince && a.createdAt > plan.lockedSince) return false;
			return true;
		})
		.sort((a, b) => a.position - b.position);
}

// ---------------------------------------------------------------------------
// Kaskade, Blöcke, Konten, Flüsse

function stageOf(categories: Map<string, Category>, item: PlanItem): Stage {
	return categories.get(item.categoryId)?.stage ?? 'other';
}

function byCategory(categories: Category[]): Map<string, Category> {
	return new Map(categories.map((c) => [c.id, c]));
}

export interface CascadeLine {
	item: PlanItem;
	/** Monatsanteil auf den Hauptkonten zusammen (mit Vorzeichen). */
	cents: number;
	/** Monatsanteil je Hauptkonto, nur Hauptkonten mit Buchung. */
	perAccount: Map<string, number>;
	/** Buchungen auf anderen Konten (z. B. Ziele einer Umbuchung), Monatsanteile. */
	others: Leg[];
}

/** Stufen und Zwischenstände der Kaskade (gemeinsam oder für ein Hauptkonto). */
export interface CascadeSums {
	income: number;
	running: number;
	afterRunning: number;
	saving: number;
	afterSaving: number;
	other: number;
	/** Frei verfügbarer Rest = Nettoveränderung (der Hauptkonten bzw. des Kontos, T-111). */
	free: number;
}

export interface Cascade extends CascadeSums {
	/** Hauptkonten der Version in der übergebenen Reihenfolge. */
	mainAccountIds: string[];
	/**
	 * Posten der gemeinsamen Kaskade je Stufe. Umbuchungen nur zwischen Hauptkonten heben
	 * sich auf und fehlen hier; sie stehen nur in den Anteilen je Konto.
	 */
	lines: Record<Stage, CascadeLine[]>;
	/**
	 * Anteil je Hauptkonto (Spalte je Konto): dieselben Stufen, nur mit den Buchungen auf
	 * diesem Konto. Eine Umbuchung zwischen Hauptkonten zählt beim Quellkonto als Abgang und
	 * beim Zielkonto als Eingang, **beide in der Stufe ihrer Kategorie**. So ist die Summe der
	 * Spalten in jeder Stufe gleich der gemeinsamen Kaskade, und `free` je Konto ist dessen
	 * Nettoveränderung. Mit nur einem Hauptkonto ist der Anteil gleich der Kaskade.
	 */
	accounts: Map<string, CascadeSums>;
}

function emptySums(): Record<Stage, number> {
	return { income: 0, running: 0, saving: 0, other: 0 };
}

function withSubtotals(sums: Record<Stage, number>): CascadeSums {
	const afterRunning = sums.income + sums.running;
	const afterSaving = afterRunning + sums.saving;
	return {
		income: sums.income,
		running: sums.running,
		afterRunning,
		saving: sums.saving,
		afterSaving,
		other: sums.other,
		free: afterSaving + sums.other
	};
}

/**
 * Kaskade über die Hauptkonten einer Version (US-5, AN-2 bis AN-5, E-21): Einnahmen → nach
 * laufenden Kosten → nach Sparen → frei verfügbar. Die Stufe kommt aus der Kategorie
 * (AN-4); es zählen nur Buchungen auf Hauptkonten, Umbuchungen zwischen ihnen heben sich
 * also auf. Dazu der Anteil je Hauptkonto (`accounts`). Ohne Hauptkonto: null (T-125).
 * `mainAccountIds` darf ein einzelnes Konto sein (Stand vor mehreren Hauptkonten).
 */
export function cascade(
	items: PlanItem[],
	categories: Category[],
	mainAccountIds: string | readonly string[] | null,
	month: string
): Cascade | null {
	const ids = [
		...new Set(typeof mainAccountIds === 'string' ? [mainAccountIds] : (mainAccountIds ?? []))
	];
	if (ids.length === 0) return null;
	const mains = new Set(ids);
	const cats = byCategory(categories);
	const lines: Record<Stage, CascadeLine[]> = { income: [], running: [], saving: [], other: [] };
	const sums = emptySums();
	const perAccount = new Map(ids.map((id) => [id, emptySums()]));
	for (const item of sorted(items, categories)) {
		if (!isActive(item, month)) continue;
		const legs = monthlyLegs(item);
		const own = legs.filter((l) => mains.has(l.accountId));
		if (own.length === 0) continue;
		const stage = stageOf(cats, item);
		for (const l of own) perAccount.get(l.accountId)![stage] += l.amountCents;
		const cents = own.reduce((s, l) => s + l.amountCents, 0);
		const others = legs.filter((l) => !mains.has(l.accountId));
		// Nur zwischen Hauptkonten: gemeinsam 0, gehört nicht in die gemeinsame Kaskade.
		if (cents === 0 && others.length === 0 && own.length > 1) continue;
		sums[stage] += cents;
		lines[stage].push({
			item,
			cents,
			perAccount: new Map(own.map((l) => [l.accountId, l.amountCents])),
			others
		});
	}
	return {
		mainAccountIds: ids,
		...withSubtotals(sums),
		lines,
		accounts: new Map([...perAccount].map(([id, s]) => [id, withSubtotals(s)]))
	};
}

/** Posten in der Reihenfolge der Tabelle: nach Kategorie, dann Position. */
export function sorted<T extends PlanItem>(items: T[], categories: Category[]): T[] {
	const pos = new Map(categories.map((c) => [c.id, c.position]));
	return [...items].sort(
		(a, b) =>
			(pos.get(a.categoryId) ?? Infinity) - (pos.get(b.categoryId) ?? Infinity) ||
			a.position - b.position
	);
}

export interface BlockRow {
	item: PlanItem;
	active: boolean;
	/** Monatsanteile je Konto (nur aktive Posten zählen in Summen). */
	monthly: Map<string, number>;
	/** Jahresbetrag, wenn der Posten jährlich ist (Spalte „pro Jahr“), sonst null. */
	yearCents: number | null;
}

export interface Block {
	category: Category;
	rows: BlockRow[];
	/** Summe der Monatsanteile je Konto (mit Vorzeichen, nur aktive Posten). */
	perAccount: Map<string, number>;
	/**
	 * Blocksumme (rechts): Abgänge der Konten (AN-12); Eingänge auf Konten aus einer
	 * Umbuchung im Block erhöhen sie nicht. Bei Einnahmen die Summe der Eingänge.
	 * Umbuchungen von einem Hauptkonto auf Hauptkonten zählen nicht (intern, E-21); bei
	 * gemischten zählt nur der Anteil an die anderen Konten.
	 */
	sum: number;
	yearlyCount: number;
}

/**
 * Buchungen für die Blocksumme: Bei einer Umbuchung von einem Hauptkonto fallen die Ziele
 * auf Hauptkonten weg, und der Abgang sinkt um ihren Betrag (E-21). Mit einem Hauptkonto
 * gibt es solche Ziele nicht, dann bleibt alles wie es ist.
 */
function legsForBlockSum(item: PlanItem, legs: Leg[], mains: ReadonlySet<string>): Leg[] {
	if (item.kind !== 'transfer' || mains.size < 2) return legs;
	const source = legs.find((l) => l.amountCents < 0);
	if (!source || !mains.has(source.accountId)) return legs;
	const internal = legs
		.filter((l) => l.amountCents > 0 && mains.has(l.accountId))
		.reduce((s, l) => s + l.amountCents, 0);
	return legs
		.filter((l) => !(l.amountCents > 0 && mains.has(l.accountId)))
		.map((l) => (l === source ? { ...l, amountCents: l.amountCents + internal } : l));
}

/**
 * Blöcke je Kategorie in Kategorie-Reihenfolge, nur Kategorien mit Posten (US-5).
 * `mainAccountIds`: Hauptkonten der Version (für die Blocksumme, siehe `Block.sum`).
 */
export function blocks(
	items: PlanItem[],
	categories: Category[],
	month: string,
	mainAccountIds: readonly string[] = []
): Block[] {
	const mains = new Set(mainAccountIds);
	const out: Block[] = [];
	for (const category of [...categories].sort((a, b) => a.position - b.position)) {
		const own = items
			.filter((i) => i.categoryId === category.id)
			.sort((a, b) => a.position - b.position);
		if (own.length === 0) continue;
		const perAccount = new Map<string, number>();
		let sum = 0;
		const rows = own.map((item) => {
			const active = isActive(item, month);
			const legs = monthlyLegs(item);
			const monthly = new Map(legs.map((l) => [l.accountId, l.amountCents]));
			if (active) {
				for (const [acc, cents] of monthly) {
					perAccount.set(acc, (perAccount.get(acc) ?? 0) + cents);
				}
				for (const { amountCents: cents } of legsForBlockSum(item, legs, mains)) {
					if (category.stage === 'income' ? cents > 0 : cents < 0) sum += Math.abs(cents);
				}
			}
			return { item, active, monthly, yearCents: item.basis === 'year' ? itemAmount(item) : null };
		});
		out.push({
			category,
			rows,
			perAccount,
			sum,
			yearlyCount: own.filter((i) => i.basis === 'year').length
		});
	}
	return out;
}

export interface AccountTotal {
	in: number;
	out: number;
	net: number;
}

/** Zeile „Gesamt“: Eingang, Ausgang und Nettoveränderung je Konto (US-6, F-7). */
export function accountTotals(
	items: PlanItem[],
	accountIds: string[],
	month: string
): Map<string, AccountTotal> {
	const totals = new Map<string, AccountTotal>(
		accountIds.map((id) => [id, { in: 0, out: 0, net: 0 }])
	);
	for (const item of items) {
		if (!isActive(item, month)) continue;
		for (const leg of monthlyLegs(item)) {
			let t = totals.get(leg.accountId);
			if (!t) {
				t = { in: 0, out: 0, net: 0 };
				totals.set(leg.accountId, t);
			}
			if (leg.amountCents > 0) t.in += leg.amountCents;
			else t.out -= leg.amountCents;
			t.net += leg.amountCents;
		}
	}
	return totals;
}

export interface Flow {
	from: string;
	/** Zielkonten mit Monatsbetrag, in der Reihenfolge der Buchungen. */
	to: Leg[];
	total: number;
	items: string[];
}

/**
 * Geldflüsse zwischen Konten (US-6): Umbuchungen, zusammengefasst je Quellkonto und Menge
 * der Zielkonten (eine Umbuchung auf zwei Kinderkonten bleibt eine Zeile), größte zuerst.
 */
export function flows(items: PlanItem[], month: string): Flow[] {
	const groups = new Map<string, Flow>();
	for (const item of items) {
		if (item.kind !== 'transfer' || !isActive(item, month)) continue;
		const legs = monthlyLegs(item);
		const source = legs.find((l) => l.amountCents < 0);
		if (!source) continue;
		const targets = legs.filter((l) => l.amountCents > 0);
		const key = `${source.accountId}>${targets
			.map((t) => t.accountId)
			.sort()
			.join(',')}`;
		let flow = groups.get(key);
		if (!flow) {
			flow = {
				from: source.accountId,
				to: targets.map((t) => ({ ...t, amountCents: 0 })),
				total: 0,
				items: []
			};
			groups.set(key, flow);
		}
		for (const t of targets) {
			const target = flow.to.find((x) => x.accountId === t.accountId);
			if (target) target.amountCents += t.amountCents;
		}
		flow.total -= source.amountCents;
		flow.items.push(item.name);
	}
	return [...groups.values()].sort((a, b) => b.total - a.total);
}

// ---------------------------------------------------------------------------
// Vergleich zweier Versionen

export type ChangeField =
	'amount' | 'basis' | 'accounts' | 'bookingDay' | 'validity' | 'category' | 'kind';

export interface ItemChange {
	name: string;
	before: PlanItem | null;
	after: PlanItem | null;
	fields: ChangeField[];
	/**
	 * Änderung des Betrags: auf der Basis des Postens, wenn sie gleich bleibt, sonst je
	 * Monat; bei neuen und entfallenen Posten der Betrag selbst (entfallen negativ).
	 */
	delta: number;
	basis: Basis;
}

function nameKey(name: string): string {
	return name.trim().toLocaleLowerCase('de');
}

function accountsKey(item: PlanItem): string {
	return item.legs
		.map((l) => `${l.accountId}:${l.amountCents}`)
		.sort()
		.join('|');
}

function accountIdsKey(item: PlanItem): string {
	return item.legs
		.map((l) => l.accountId)
		.sort()
		.join('|');
}

/** Zeitraum einer Version; `validTo` ist `null`, solange keine spätere folgt. */
export type VersionPeriod = Pick<PlanVersion, 'validFrom'> & Pick<VersionState, 'validTo'>;

/**
 * Hat sich die Gültigkeit inhaltlich geändert? Bloßes Fortführen zählt nicht (Übernehmen oder
 * Nachfolger nach dem Kopieren): Beide Posten laufen bis zum Ende ihrer eigenen Version, und
 * beide gelten schon bei Beginn der neuen.
 */
function validityChanged(
	old: PlanItem,
	item: PlanItem,
	periods?: { before: VersionPeriod; after: VersionPeriod }
): boolean {
	if (old.endUncertain !== item.endUncertain) return true;
	if (old.validFrom === item.validFrom && old.validTo === item.validTo) return false;
	if (!periods) return true;
	const { before, after } = periods;
	const start = (i: PlanItem) =>
		i.validFrom && i.validFrom > after.validFrom ? i.validFrom : after.validFrom;
	// Auch der zwölfte Monat: So wurde befristet, bevor eine spätere Version das Ende bestimmte.
	const toEnd = (i: PlanItem, p: VersionPeriod) =>
		i.validTo === null ||
		i.validTo === p.validTo ||
		i.validTo === extendedValidTo(p, { validTo: null });
	const sameEnd = old.validTo === item.validTo || (toEnd(old, before) && toEnd(item, after));
	return start(old) !== start(item) || !sameEnd;
}

/**
 * Vergleich zweier Versionen (US-7): Posten werden über den Namen (ohne Groß-/
 * Kleinschreibung) zugeordnet, bei gleichen Namen in ihrer Reihenfolge. Ergebnis: neue,
 * entfallene und geänderte Posten. Mit den Zeiträumen der Versionen gelten nur fortgeführte
 * Posten als unverändert.
 */
export function compare(
	before: PlanItem[],
	after: PlanItem[],
	periods?: { before: VersionPeriod; after: VersionPeriod }
): {
	added: ItemChange[];
	removed: ItemChange[];
	changed: ItemChange[];
} {
	const pool = new Map<string, PlanItem[]>();
	for (const item of [...before].sort((a, b) => a.position - b.position)) {
		const key = nameKey(item.name);
		pool.set(key, [...(pool.get(key) ?? []), item]);
	}
	const added: ItemChange[] = [];
	const changed: ItemChange[] = [];
	for (const item of [...after].sort((a, b) => a.position - b.position)) {
		const old = pool.get(nameKey(item.name))?.shift();
		if (!old) {
			added.push({
				name: item.name,
				before: null,
				after: item,
				fields: [],
				delta: itemAmount(item),
				basis: item.basis
			});
			continue;
		}
		const fields: ChangeField[] = [];
		if (old.kind !== item.kind) fields.push('kind');
		if (itemAmount(old) !== itemAmount(item)) fields.push('amount');
		if (old.basis !== item.basis) fields.push('basis');
		// Andere Konten oder (bei gleichem Gesamtbetrag) eine andere Aufteilung auf die Ziele.
		// Mit der Art dreht sich nur das Vorzeichen, das Konto bleibt.
		const sameTotal = !fields.includes('amount') && !fields.includes('kind');
		if (
			accountIdsKey(old) !== accountIdsKey(item) ||
			(sameTotal && accountsKey(old) !== accountsKey(item))
		) {
			fields.push('accounts');
		}
		if (old.bookingDay !== item.bookingDay) fields.push('bookingDay');
		if (validityChanged(old, item, periods)) fields.push('validity');
		if (old.categoryId !== item.categoryId) fields.push('category');
		if (fields.length === 0) continue;
		const sameBasis = old.basis === item.basis;
		const delta = sameBasis
			? itemAmount(item) - itemAmount(old)
			: monthlyShare(itemAmount(item), item.basis) - monthlyShare(itemAmount(old), old.basis);
		changed.push({
			name: item.name,
			before: old,
			after: item,
			fields,
			delta,
			basis: sameBasis ? item.basis : 'month'
		});
	}
	const removed = [...pool.values()].flat().map((item) => ({
		name: item.name,
		before: item,
		after: null,
		fields: [] as ChangeField[],
		delta: -itemAmount(item),
		basis: item.basis
	}));
	return { added, removed, changed };
}

export type ChangeStatus = 'changed' | 'added' | 'removed';

export interface KindChanges {
	kind: ItemKind;
	changes: (ItemChange & { status: ChangeStatus })[];
}

/**
 * Vergleich nach Art gegliedert (Einnahmen, Ausgaben, Umbuchungen): je Art erst geänderte,
 * dann neue, dann entfallene Posten; Arten ohne Unterschied entfallen. Hat ein Posten die Art
 * gewechselt, steht er bei der neuen.
 */
export function changesByKind(diff: ReturnType<typeof compare>): KindChanges[] {
	const all = (['changed', 'added', 'removed'] as const).flatMap((status) =>
		diff[status].map((c) => ({ ...c, status }))
	);
	return ITEM_KINDS.map((kind) => ({
		kind,
		changes: all.filter((c) => (c.after ?? c.before)?.kind === kind)
	})).filter((g) => g.changes.length > 0);
}

// ---------------------------------------------------------------------------
// Eingänge eines Kontos laut Plan (Stufe 4: Eigenbeitrag zur Altersvorsorge, US-17)

/**
 * Summe der geplanten Eingänge (Monatsanteile) auf ein Konto über die Monate, jeweils nach der
 * Version, die im Monat gilt, und nur mit Posten, die im Monat gültig sind. Abgänge zählen
 * nicht. Gibt auch die Monatsbeträge zurück (für „Plan: 150 €/Monat“).
 */
export function plannedInflow<V extends Pick<PlanVersion, 'validFrom'> & { id: string }>(
	versions: V[],
	itemsByVersion: Map<string, PlanItem[]>,
	accountId: string,
	months: string[]
): { totalCents: number; perMonth: number[] } {
	const perMonth = months.map((month) => {
		const version = planFor(versions, month);
		if (!version) return 0;
		let sum = 0;
		for (const item of itemsByVersion.get(version.id) ?? []) {
			if (!isActive(item, month)) continue;
			for (const leg of monthlyLegs(item)) {
				if (leg.accountId === accountId && leg.amountCents > 0) sum += leg.amountCents;
			}
		}
		return sum;
	});
	return { totalCents: perMonth.reduce((s, c) => s + c, 0), perMonth };
}

export interface SpendingLine {
	id: string;
	name: string;
	cents: number;
}

/**
 * „Wohin das Geld geht“ (Übersicht, Issue #184): Sparen und Ausgaben je Kategorie, größte
 * zuerst. Umbuchungen auf Kostenkonten (Stufe „Laufende Kosten“) zählen nicht, weil das Geld
 * von dort erst ausgegeben wird; Ausgaben in dieser Stufe schon. `rest` ist, was von den
 * Einnahmen weder ausgegeben noch frei ist: Es bleibt auf anderen Konten (negativ: Diese
 * Konten geben mehr aus, als sie bekommen). Zusammen sind das genau die Einnahmen.
 */
export function spending(
	blockList: Block[],
	c: CascadeSums
): { lines: SpendingLine[]; rest: number } {
	const lines = blockList
		.filter((b) => b.category.stage !== 'income')
		.map((b) => ({
			id: b.category.id,
			name: b.category.name,
			cents:
				b.category.stage === 'running'
					? b.rows
							.filter((r) => r.active && r.item.kind === 'expense')
							.reduce((s, r) => s - [...r.monthly.values()].reduce((x, v) => x + v, 0), 0)
					: b.sum
		}))
		.filter((l) => l.cents > 0)
		.sort((a, b) => b.cents - a.cents);
	return { lines, rest: c.income - lines.reduce((s, l) => s + l.cents, 0) - c.free };
}
