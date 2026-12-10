/**
 * Offline-Operationen der Einkaufsliste – gemeinsam für Browser, Service Worker
 * und Server. Jede Operation trägt eine vom Gerät erzeugte UUID (`id`), damit
 * doppeltes Senden harmlos ist.
 */
import { nameKey } from './text.ts';

interface OpBase {
	/** UUID der Operation (vom Gerät). */
	id: string;
	listId: string;
	/** Zeitpunkt auf dem Gerät (ms seit 1970). */
	at: number;
}

/** Abhaken/Zurücknehmen: überträgt den Zielzustand, nicht „umschalten“. */
export interface CheckOp extends OpBase {
	type: 'check';
	itemId: string;
	checked: boolean;
}

/** Artikel hinzufügen; `itemId` vergibt das Gerät (für spätere Operationen darauf). */
export interface AddOp extends OpBase {
	type: 'add';
	itemId: string;
	name: string;
	quantity: string | null;
}

/** Stammartikel-Vorschlag übernehmen; Name/Menge nur für die Anzeige auf dem Gerät. */
export interface SuggestOp extends OpBase {
	type: 'suggest';
	itemId: string;
	articleId: string;
	name: string;
	quantity: string | null;
}

export type SyncOp = CheckOp | AddOp | SuggestOp;

/**
 * Ergebnis je Operation:
 * - `ok`: übernommen
 * - `duplicate`: Artikel stand schon offen auf der Liste, vorhandener Eintrag genutzt
 * - `stale`: überholt (z. B. Zurücknehmen eines Hakens, der erst später gesetzt wurde)
 * - `gone`: Eintrag bzw. Artikel gibt es nicht mehr
 * - `list_gone`: Liste gibt es nicht mehr
 * - `invalid`: ungültige Eingabe
 */
export type SyncStatus = 'ok' | 'duplicate' | 'stale' | 'gone' | 'list_gone' | 'invalid';

export interface SyncResult {
	id: string;
	status: SyncStatus;
	/** Betroffener Eintrag auf dem Server (bei „Hinzufügen“ ggf. ein vorhandener). */
	itemId?: string;
}

const FAILURE_TEXT: Partial<Record<SyncStatus, string>> = {
	gone: 'Eintrag wurde gelöscht',
	list_gone: 'Liste wurde gelöscht',
	invalid: 'ungültige Eingabe'
};

/** Verständliche Meldung für nicht übernommene Operationen, sonst null. */
export function failureMessage(results: SyncResult[]): string | null {
	const failed = results.filter((r) => FAILURE_TEXT[r.status]);
	if (failed.length === 0) return null;
	const reasons = [...new Set(failed.map((r) => FAILURE_TEXT[r.status]))].join(', ');
	return failed.length === 1
		? `1 Änderung konnte nicht übernommen werden: ${reasons}.`
		: `${failed.length} Änderungen konnten nicht übernommen werden: ${reasons}.`;
}

/** Eintrag, wie ihn die Listenansicht braucht. */
export interface ViewItem {
	id: string;
	name: string;
	quantity: string | null;
	/** ms seit 1970, null = offen. */
	checkedAt: number | null;
	/** Lokale Änderung, noch nicht übertragen. */
	pending?: boolean;
}

/**
 * Wendet noch nicht übertragene Operationen einer Liste auf einen bekannten
 * Stand an (reine Funktion). Reihenfolge der Operationen = Reihenfolge der Outbox.
 */
export function applyOutbox(items: ViewItem[], ops: SyncOp[], listId: string): ViewItem[] {
	const result = items.map((i) => ({ ...i }));
	for (const op of ops) {
		if (op.listId !== listId) continue;
		if (op.type === 'check') {
			const item = result.find((i) => i.id === op.itemId);
			if (!item) continue;
			item.checkedAt = op.checked ? (item.checkedAt ?? op.at) : null;
			item.pending = true;
		} else {
			// Wie auf dem Server: derselbe Artikel nur einmal offen auf der Liste.
			const key = nameKey(op.name);
			const exists = result.some(
				(i) => i.id === op.itemId || (i.checkedAt === null && nameKey(i.name) === key)
			);
			if (exists) continue;
			result.push({
				id: op.itemId,
				name: op.name,
				quantity: op.quantity,
				checkedAt: null,
				pending: true
			});
		}
	}
	return result;
}

/** Neue UUID (auch in Umgebungen ohne `crypto.randomUUID`, z. B. ohne HTTPS). */
export function newId(): string {
	if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
	const b = crypto.getRandomValues(new Uint8Array(16));
	b[6] = (b[6] & 0x0f) | 0x40;
	b[8] = (b[8] & 0x3f) | 0x80;
	const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
	return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
