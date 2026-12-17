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

/**
 * Einkauf abschließen (Issue #62): nimmt genau die Einträge von der Liste, die beim
 * Abschließen auf dem Gerät im Wagen lagen – nicht, was andere inzwischen abgehakt haben.
 * Zeitpunkt = Kaufzeit (Protokoll und Punkte).
 */
export interface FinishOp extends OpBase {
	type: 'finish';
	/** Einträge im Wagen (IDs wie auf dem Gerät, auch noch nicht übertragene). */
	itemIds: string[];
	/** Bezahlter Betrag in Cent, optional. */
	amountCents: number | null;
	/**
	 * Nur am Familiengerät: wer abschließt („Wer bist du?“). Mit Personen-Anmeldung
	 * zählt immer die angemeldete Person; der Wert wird dann ignoriert.
	 */
	personId: string | null;
}

export type SyncOp = CheckOp | AddOp | SuggestOp | FinishOp;

/** Höchstzahl Einträge in einem abgeschlossenen Einkauf. */
export const MAX_FINISH_ITEMS = 500;

/**
 * Ergebnis je Operation:
 * - `ok`: übernommen
 * - `duplicate`: Artikel stand schon offen auf der Liste, vorhandener Eintrag genutzt
 * - `stale`: überholt (z. B. Zurücknehmen eines Hakens, der erst später gesetzt wurde)
 * - `gone`: Eintrag bzw. Artikel gibt es nicht mehr
 * - `list_gone`: Liste gibt es nicht mehr
 * - `empty`: Einkauf abschließen, aber keiner der Einträge liegt noch im Wagen
 *   (z. B. schon auf einem anderen Gerät abgeschlossen)
 * - `invalid`: ungültige Eingabe (endgültig verworfen)
 * - `error`: unerwarteter Fehler auf dem Server, nichts gespeichert – das Gerät sendet
 *   die Operation später erneut (Issue #105)
 * - `blocked`: nicht verarbeitet, weil eine frühere Operation desselben Stapels auf
 *   denselben Eintrag mit `error` gescheitert ist – erneut senden, damit die
 *   Reihenfolge je Eintrag erhalten bleibt
 *
 * `error` und `blocked` werden nie in `shopping_sync_op` gespeichert.
 */
export type SyncStatus =
	'ok' | 'duplicate' | 'stale' | 'gone' | 'list_gone' | 'empty' | 'invalid' | 'error' | 'blocked';

/** Ergebnisse, bei denen das Gerät die Operation behält und später erneut sendet. */
export const RETRY_STATUSES: ReadonlySet<SyncStatus> = new Set(['error', 'blocked']);

/**
 * Version des Abgleichs, die das Gerät mitsendet (`{ ops, version }`). Ab Version 2
 * versteht es `error`/`blocked` und behält diese Operationen. Ältere Geräte (alter
 * Service-Worker-Cache) löschen nach der Antwort alles Gesendete – ihnen antwortet der
 * Server bei solchen Ergebnissen mit 503, dann behalten sie den ganzen Stapel.
 */
export const SYNC_PROTOCOL_VERSION = 2;

export interface SyncResult {
	id: string;
	status: SyncStatus;
	/** Betroffener Eintrag auf dem Server (bei „Hinzufügen“ ggf. ein vorhandener). */
	itemId?: string;
}

const FAILURE_TEXT: Partial<Record<SyncStatus, string>> = {
	gone: 'Eintrag wurde gelöscht',
	list_gone: 'Liste wurde gelöscht',
	empty: 'Einkauf war schon abgeschlossen',
	invalid: 'ungültige Eingabe',
	// Nur nach der Höchstzahl an Versuchen (sync-core.ts); vorher wird erneut gesendet.
	error: 'Fehler auf dem Server'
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
		} else if (op.type === 'finish') {
			// Was beim Abschließen im Wagen lag, ist weg (bis der Server es bestätigt).
			const done = new Set(op.itemIds);
			for (let i = result.length - 1; i >= 0; i--) {
				if (done.has(result[i].id) && result[i].checkedAt !== null) result.splice(i, 1);
			}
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
