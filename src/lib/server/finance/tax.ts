/**
 * Einkommensteuer (Issue #219): Übersicht der markierten Posten einer Version und das
 * Markieren vieler Posten auf einmal.
 */
import { eq } from 'drizzle-orm';
import { finPlanItem } from '../db/schema.ts';
import type { Db } from '../auth/db-type.ts';
import { monthOfDate } from '../../finance/months.ts';
import { sorted } from '../../finance/plan.ts';
import {
	defaultTaxYear,
	periodInYear,
	taxAmount,
	taxGroups,
	taxYears,
	type Period
} from '../../finance/tax.ts';
import { writeAudit, type Actor } from './audit.ts';
import { listCategories } from './categories.ts';
import { getVersion, listItems, listVersions } from './plans.ts';

/**
 * Version und Jahr der Übersicht. Ohne `versionId` die geltende (sonst die neueste) Version;
 * ein Jahr, das die Version nicht berührt, wird durch das vorgewählte ersetzt. Null, wenn es
 * die Version nicht gibt.
 */
export function loadTaxView(
	db: Db,
	versionId: string | null,
	requestedYear: string | null,
	now = new Date()
) {
	const versions = listVersions(db, now);
	const version =
		versionId === null
			? (versions.find((v) => v.state.status === 'current') ?? versions[0])
			: versions.find((v) => v.id === versionId);
	if (!version) return null;
	const today = monthOfDate(now);
	const span = { validFrom: version.validFrom, validTo: version.state.validTo };
	const years = taxYears(span, today);
	const year = years.find((y) => String(y) === requestedYear) ?? defaultTaxYear(years, today);
	// `taxYears` liefert nur Jahre, in denen die Version gilt.
	const period = periodInYear(span, year) as Period;
	const items = listItems(db, version.id);
	const categories = listCategories(db);
	const ordered = sorted(items, categories);
	return {
		version,
		years,
		year,
		period,
		...taxGroups(items, categories, period),
		/** Alle Posten der Version je Kategorie, zum Markieren. */
		choices: categories
			.map((c) => ({
				id: c.id,
				name: c.name,
				items: ordered
					.filter((i) => i.categoryId === c.id)
					.map((item) => ({ item, amount: taxAmount(item, period) }))
			}))
			.filter((c) => c.items.length > 0),
		/** Andere Versionen, die im selben Jahr gelten (Wechsel mitten im Jahr). */
		others: versions.filter(
			(v) =>
				v.id !== version.id &&
				periodInYear({ validFrom: v.validFrom, validTo: v.state.validTo }, year) !== null
		)
	};
}

/**
 * Steuer-Haken einer Version setzen und entfernen. Geht **auch bei gesperrten Versionen**: Die
 * Steuer macht man erst, wenn das Jahr vorbei und der Plan gesperrt ist; Beträge ändern sich
 * dadurch nicht. `loaded` sind die beim Laden markierten Posten: Geändert wird nur, was sich
 * im Formular dagegen unterscheidet, damit gleichzeitige Änderungen anderer erhalten bleiben.
 * Gibt die Zahl der geänderten Posten zurück, null ohne Version.
 */
export function setTaxRelevant(
	db: Db,
	versionId: string,
	loaded: string[],
	checked: string[],
	actor: Actor,
	now = new Date()
): number | null {
	return db.transaction((tx) => {
		const version = getVersion(tx, versionId, now);
		if (!version) return null;
		const before = new Set(loaded);
		const after = new Set(checked);
		const changed = listItems(tx, versionId).filter(
			(i) => before.has(i.id) !== after.has(i.id) && i.taxRelevant !== after.has(i.id)
		);
		if (changed.length === 0) return 0;
		for (const item of changed) {
			// `updatedAt` bleibt: Danach richtet sich, was ein neuer Posten vorbelegt.
			tx.update(finPlanItem)
				.set({ taxRelevant: after.has(item.id) })
				.where(eq(finPlanItem.id, item.id))
				.run();
		}
		writeAudit(tx, {
			actor,
			action: 'update',
			entity: 'plan',
			entityId: versionId,
			label: `Version „${version.name}“: Haken „Einkommensteuer“ bei ${changed.length} Posten geändert`,
			at: now
		});
		return changed.length;
	});
}
