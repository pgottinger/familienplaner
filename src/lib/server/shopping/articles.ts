import { and, asc, desc, eq, inArray, isNotNull, isNull, ne } from 'drizzle-orm';
import {
	article,
	purchase,
	shoppingItem,
	shoppingList,
	type Article,
	type ShoppingItem
} from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { daysSince } from './dates.ts';
import { cleanText, nameKey } from './text.ts';

export function findArticleByName(db: Db, name: string): Article | undefined {
	return db
		.select()
		.from(article)
		.where(eq(article.nameKey, nameKey(name)))
		.get();
}

export function getArticle(db: Db, id: string): Article | undefined {
	return db.select().from(article).where(eq(article.id, id)).get();
}

/** Sucht den Artikel per `nameKey` (Groß-/Kleinschreibung, Leerzeichen egal) oder legt ihn an. */
export function findOrCreateArticle(db: Db, name: string): Article {
	const existing = findArticleByName(db, name);
	if (existing) return existing;
	return (
		db
			.insert(article)
			.values({ name: cleanText(name), nameKey: nameKey(name) })
			.onConflictDoNothing()
			.returning()
			.get() ?? findArticleByName(db, name)!
	);
}

/**
 * Wann ein Artikel effektiv zuletzt gekauft wurde: gespeicherter Wert oder ein
 * späterer, noch auf einer Liste stehender abgehakter Eintrag („im Wagen“).
 * Abhaken zählt damit sofort als Kauf, Zurücknehmen ist exakt umkehrbar.
 */
export function effectiveLastBought(db: Db): Map<string, Date> {
	const result = new Map<string, Date>();
	for (const a of db
		.select({ id: article.id, at: article.lastBoughtAt })
		.from(article)
		.where(isNotNull(article.lastBoughtAt))
		.all()) {
		result.set(a.id, a.at!);
	}
	for (const i of db
		.select({ articleId: shoppingItem.articleId, at: shoppingItem.checkedAt })
		.from(shoppingItem)
		.where(and(isNotNull(shoppingItem.checkedAt), isNotNull(shoppingItem.articleId)))
		.all()) {
		const prev = result.get(i.articleId!);
		if (!prev || prev.getTime() < i.at!.getTime()) result.set(i.articleId!, i.at!);
	}
	return result;
}

/** Schreibt einen Kauf in `article.lastBoughtAt` (nur wenn er neuer ist als der gespeicherte). */
export function recordPurchase(db: Db, articleId: string, boughtAt: Date): void {
	const a = getArticle(db, articleId);
	if (!a) return;
	if (a.lastBoughtAt && a.lastBoughtAt.getTime() >= boughtAt.getTime()) return;
	db.update(article).set({ lastBoughtAt: boughtAt }).where(eq(article.id, articleId)).run();
}

/**
 * Ein abgehakter Eintrag verlässt die Liste: Kauf in der Historie festhalten und
 * `article.lastBoughtAt` nachziehen. Offene Einträge zählen nicht als Kauf.
 */
export function recordItemPurchase(db: Db, item: ShoppingItem): void {
	if (!item.checkedAt) return;
	const list = db
		.select({ name: shoppingList.name })
		.from(shoppingList)
		.where(eq(shoppingList.id, item.listId))
		.get();
	db.insert(purchase)
		.values({
			articleId: item.articleId,
			name: item.name,
			quantity: item.quantity,
			listId: item.listId,
			listName: list?.name ?? '',
			personId: item.checkedBy,
			boughtAt: item.checkedAt,
			source: item.source
		})
		.run();
	if (item.articleId) recordPurchase(db, item.articleId, item.checkedAt);
}

/**
 * Vorlauf für Vorschläge: Die nächste Liste wird vor der Fälligkeit geschrieben,
 * deshalb erscheint ein Stammartikel bis zu so viele Tage früher als Vorschlag.
 */
export const SUGGEST_LEAD_DAYS = 3;

/**
 * Ab wie vielen Tagen nach dem letzten Kauf ein Stammartikel vorgeschlagen wird:
 * `max(intervalDays - 3, ceil(intervalDays / 2))` – bei kurzen Intervallen höchstens
 * die halbe Zeit früher (2 → 1, 7 → 4, 14 → 11, 30 → 27).
 */
export function suggestAfterDays(intervalDays: number): number {
	return Math.max(intervalDays - SUGGEST_LEAD_DAYS, Math.ceil(intervalDays / 2));
}

/** Ist ein Stammartikel fällig? Nie gekauft = fällig. */
export function isDue(intervalDays: number, lastBought: Date | undefined | null, now: Date) {
	if (!lastBought) return true;
	return daysSince(lastBought, now) >= intervalDays;
}

/** Soll ein Stammartikel (mit Vorlauf) vorgeschlagen werden? Nie gekauft = ja. */
export function isSuggested(
	intervalDays: number,
	lastBought: Date | undefined | null,
	now: Date
): boolean {
	if (!lastBought) return true;
	return daysSince(lastBought, now) >= suggestAfterDays(intervalDays);
}

/**
 * Hinweistext zur Fälligkeit: „fällig in 2 Tagen“, „fällig morgen“, „heute fällig“,
 * „fällig seit 3 Tagen“ bzw. „noch nie gekauft“. `dueInDays` = Tage bis fällig.
 */
export function dueLabel(dueInDays: number | null): string {
	if (dueInDays === null) return 'noch nie gekauft';
	if (dueInDays > 1) return `fällig in ${dueInDays} Tagen`;
	if (dueInDays === 1) return 'fällig morgen';
	if (dueInDays === 0) return 'heute fällig';
	if (dueInDays === -1) return 'fällig seit gestern';
	return `fällig seit ${-dueInDays} Tagen`;
}

export interface CatalogEntry {
	id: string;
	name: string;
	defaultQuantity: string | null;
	recurring: boolean;
	intervalDays: number | null;
	/** Stammgeschäft; null = alle Listen. */
	listId: string | null;
	lastBoughtAt: Date | null;
	/** Kalendertage seit dem letzten Kauf, null = nie gekauft. */
	daysSince: number | null;
	/** Tage bis zur Fälligkeit (negativ = überfällig); null = nie gekauft oder kein Intervall. */
	dueInDays: number | null;
	/** Nur für Stammartikel mit Intervall: Intervall erreicht. */
	due: boolean;
	/** Nur für Stammartikel mit Intervall: wird (mit Vorlauf) vorgeschlagen. */
	suggested: boolean;
	/** Fälligkeitshinweis für Stammartikel, z. B. „fällig in 2 Tagen“. */
	status: string;
	/** Steht offen (nicht abgehakt) auf irgendeiner Liste. */
	onList: boolean;
}

function openArticleIds(db: Db): Set<string> {
	return new Set(
		db
			.select({ id: shoppingItem.articleId })
			.from(shoppingItem)
			.where(and(isNull(shoppingItem.checkedAt), isNotNull(shoppingItem.articleId)))
			.all()
			.map((r) => r.id!)
	);
}

/** Alle Artikel des Katalogs mit Kaufstand, alphabetisch. */
export function listCatalog(db: Db, now = new Date()): CatalogEntry[] {
	const bought = effectiveLastBought(db);
	const open = openArticleIds(db);
	return db
		.select()
		.from(article)
		.all()
		.map((a) => {
			const last = bought.get(a.id) ?? null;
			const since = last ? daysSince(last, now) : null;
			const interval = a.recurring ? a.intervalDays : null;
			const dueInDays = interval != null && since !== null ? interval - since : null;
			return {
				id: a.id,
				name: a.name,
				defaultQuantity: a.defaultQuantity,
				recurring: a.recurring,
				intervalDays: a.intervalDays,
				listId: a.listId,
				lastBoughtAt: last,
				daysSince: since,
				dueInDays,
				due: interval != null && isDue(interval, last, now),
				suggested: interval != null && isSuggested(interval, last, now),
				status: interval != null ? dueLabel(dueInDays) : '',
				onList: open.has(a.id)
			};
		})
		.sort((x, y) => x.name.localeCompare(y.name, 'de'));
}

/** Nie gekauft zuerst, dann am längsten überfällig zuerst, dann nach Name. */
function byUrgency(x: CatalogEntry, y: CatalogEntry): number {
	const dx = x.dueInDays ?? -Infinity;
	const dy = y.dueInDays ?? -Infinity;
	return dx === dy ? x.name.localeCompare(y.name, 'de') : dx - dy;
}

/** Stammartikel dieser Liste (Stammgeschäft = Liste oder alle Listen), nicht offen auf einer Liste. */
function recurringForList(db: Db, listId: string, now: Date): CatalogEntry[] {
	return listCatalog(db, now).filter(
		(a) =>
			a.recurring &&
			a.intervalDays != null &&
			!a.onList &&
			(a.listId === null || a.listId === listId)
	);
}

/**
 * Vorschläge für eine Liste: Stammartikel, die (mit Vorlauf) bald fällig sind,
 * deren Stammgeschäft diese Liste ist oder die für alle Listen gelten
 * (`listId = null`), und die nicht schon offen auf irgendeiner Liste stehen.
 */
export function listSuggestions(db: Db, listId: string, now = new Date()): CatalogEntry[] {
	return recurringForList(db, listId, now)
		.filter((a) => a.suggested)
		.sort(byUrgency);
}

/** „Weitere Stammartikel“: wie Vorschläge, aber noch nicht im Vorschlagszeitraum. */
export function listOtherRecurring(db: Db, listId: string, now = new Date()): CatalogEntry[] {
	return recurringForList(db, listId, now)
		.filter((a) => !a.suggested)
		.sort(byUrgency);
}

/** Namen aller Katalogartikel für die Autovervollständigung. */
export function listArticleNames(db: Db): string[] {
	return db
		.select({ name: article.name })
		.from(article)
		.orderBy(asc(article.name))
		.all()
		.map((a) => a.name);
}

export interface ArticleFields {
	name: string;
	defaultQuantity: string | null;
	recurring: boolean;
	intervalDays: number | null;
	listId: string | null;
}

/** Ist der Name schon an einen anderen Artikel vergeben? */
export function isArticleNameTaken(db: Db, name: string, excludeId?: string): boolean {
	const key = eq(article.nameKey, nameKey(name));
	return !!db
		.select({ id: article.id })
		.from(article)
		.where(excludeId ? and(key, ne(article.id, excludeId)) : key)
		.get();
}

export function updateArticle(db: Db, id: string, fields: ArticleFields): void {
	db.update(article)
		.set({
			name: cleanText(fields.name),
			nameKey: nameKey(fields.name),
			defaultQuantity: fields.defaultQuantity,
			recurring: fields.recurring,
			intervalDays: fields.intervalDays,
			listId: fields.listId
		})
		.where(eq(article.id, id))
		.run();
}

/** Legt einen Stammartikel an oder macht einen vorhandenen Katalogartikel dazu. */
export function saveRecurringArticle(
	db: Db,
	fields: {
		name: string;
		defaultQuantity: string | null;
		intervalDays: number;
		/** Stammgeschäft; null = alle Listen. */
		listId: string | null;
	}
): Article {
	const a = findOrCreateArticle(db, fields.name);
	db.update(article)
		.set({
			recurring: true,
			intervalDays: fields.intervalDays,
			defaultQuantity: fields.defaultQuantity ?? a.defaultQuantity,
			listId: fields.listId
		})
		.where(eq(article.id, a.id))
		.run();
	return getArticle(db, a.id)!;
}

/** Löscht einen Artikel aus dem Katalog; Listeneinträge bleiben als Text erhalten. */
export function deleteArticle(db: Db, id: string): void {
	db.delete(article).where(eq(article.id, id)).run();
}

/**
 * Merkt sich das Geschäft eines normalen Artikels: die Liste, auf die er zuletzt
 * eingetragen wurde. Stammartikel behalten ihr von Hand gesetztes Stammgeschäft
 * (oder „alle Listen“), damit ihre Vorschläge nicht wandern.
 */
export function rememberArticleList(db: Db, articleId: string, listId: string): void {
	db.update(article)
		.set({ listId })
		.where(and(eq(article.id, articleId), eq(article.recurring, false)))
		.run();
}

/**
 * Bevorzugte Einkaufsliste je Artikel: Stammgeschäft bzw. zuletzt benutzte Liste
 * (`article.listId`), sonst die Liste des letzten Kaufs aus der Kaufhistorie.
 * Artikel ohne beides fehlen in der Map.
 */
export function preferredLists(db: Db, articleIds: string[]): Map<string, string> {
	const result = new Map<string, string>();
	if (!articleIds.length) return result;
	for (const a of db
		.select({ id: article.id, listId: article.listId })
		.from(article)
		.where(and(inArray(article.id, articleIds), isNotNull(article.listId)))
		.all()) {
		result.set(a.id, a.listId!);
	}
	const missing = articleIds.filter((id) => !result.has(id));
	if (!missing.length) return result;
	// Neueste Käufe zuerst; der erste Treffer je Artikel gewinnt.
	for (const p of db
		.select({ articleId: purchase.articleId, listId: purchase.listId })
		.from(purchase)
		.innerJoin(shoppingList, eq(shoppingList.id, purchase.listId))
		.where(inArray(purchase.articleId, missing))
		.orderBy(desc(purchase.boughtAt))
		.all()) {
		if (!result.has(p.articleId!)) result.set(p.articleId!, p.listId!);
	}
	return result;
}
