/**
 * Sortieren per Ziehen – ein Verhalten für alle Listen (docs/ux-richtlinien.md):
 * Am Griff ziehen (Maus oder Finger), die anderen Einträge rücken schon während
 * des Ziehens nach, beim Loslassen wird gespeichert. Pfeiltasten am Griff
 * verschieben um eine Stelle. Am oberen/unteren Rand scrollt die Seite mit.
 *
 * Verwendung:
 *   const sorter = new Sortable({ onSave: (id, order) => … });
 *   {#each sorter.order(items, (i) => i.id) as item (item.id)}
 *     <li {...sorter.item(item.id)} animate:flip={{ duration: sorter.flipDuration }}
 *         class={[sorter.isDragging(item.id) && DRAGGING_CLASS]}>
 *       <DragHandle {sorter} id={item.id} ids={…} label={item.name} />
 *
 * Funktioniert für senkrechte Listen und Raster (z. B. Wochenraster): Liegt das
 * Ziel neben dem gezogenen Eintrag, entscheidet die waagrechte Mitte; in einer
 * anderen Zeile und Spalte landet der Eintrag sofort im Feld unter dem Zeiger.
 */

export const DRAGGING_CLASS =
	'relative z-10 bg-teal-50 shadow-lg ring-2 ring-teal-600 dark:bg-teal-950 dark:ring-teal-400';

interface Drag {
	id: string;
	order: string[];
	x: number;
	y: number;
	startY: number;
	from: number;
}

export interface SortableOptions {
	/** Neue Reihenfolge speichern; `order` enthält alle IDs, `id` ist der verschobene Eintrag. */
	onSave: (id: string, order: string[]) => void;
	/** Darf dieser Eintrag gerade gezogen werden (z. B. nicht offline)? */
	canDrag?: (id: string) => boolean;
}

let groups = 0;

/** Bezeichner eines Eintrags; bei verschobenen Inhalten (Essensplan) der Inhalt, nicht der Platz. */
const ITEM_ATTR = 'data-sort-item';
const GROUP_ATTR = 'data-sort-group';

export class Sortable {
	drag = $state<Drag | null>(null);
	/** Gespeicherte, aber noch nicht vom Server bestätigte Reihenfolge. */
	pending = $state<string[] | null>(null);

	readonly group = `s${++groups}`;
	#options: SortableOptions;
	#frame = 0;

	constructor(options: SortableOptions) {
		this.#options = options;
	}

	/** Animationsdauer für `animate:flip`: nur beim Ziehen, nicht bei Live-Änderungen. */
	get flipDuration(): number {
		return this.drag ? 150 : 0;
	}

	/** Einträge in der (beim Ziehen bzw. bis zur Bestätigung lokal umgestellten) Reihenfolge. */
	order<T>(items: T[], key: (item: T) => string): T[] {
		const order = this.drag?.order ?? this.pending;
		if (!order) return items;
		// Nur lokale Nachschlagetabelle, muss nicht reaktiv sein.
		// eslint-disable-next-line svelte/prefer-svelte-reactivity
		const byId = new Map(items.map((i) => [key(i), i]));
		const sorted = order.map((id) => byId.get(id)).filter((i): i is T => i !== undefined);
		// Neu hinzugekommene (z. B. live von anderen) hinten anhängen.
		return [...sorted, ...items.filter((i) => !order.includes(key(i)))];
	}

	/** Attribute für die Zeile eines Eintrags. */
	item(id: string): Record<string, string> {
		return { [ITEM_ATTR]: id, [GROUP_ATTR]: this.group };
	}

	isDragging(id: string): boolean {
		return this.drag?.id === id;
	}

	canDrag(id: string): boolean {
		return this.#options.canDrag?.(id) ?? true;
	}

	/** Nach der Antwort des Servers aufrufen: ab jetzt gilt wieder dessen Reihenfolge. */
	settled(): void {
		this.pending = null;
	}

	start(event: PointerEvent, id: string, ids: string[]): void {
		if (event.button !== 0 || !this.canDrag(id)) return;
		event.preventDefault();
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		this.drag = {
			id,
			order: [...ids],
			x: event.clientX,
			y: event.clientY,
			startY: event.clientY,
			from: ids.indexOf(id)
		};
		navigator.vibrate?.(10);
		window.addEventListener('pointermove', this.#move);
		window.addEventListener('pointerup', this.#up);
		window.addEventListener('pointercancel', this.#cancel);
		this.#autoScroll();
	}

	/** Pfeiltasten am Griff: eine Stelle nach oben bzw. unten. */
	key(event: KeyboardEvent, id: string, ids: string[]): void {
		const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key];
		if (!step || !this.canDrag(id)) return;
		event.preventDefault();
		const from = ids.indexOf(id);
		const to = from + step;
		if (from < 0 || to < 0 || to >= ids.length) return;
		const order = [...ids];
		order.splice(from, 1);
		order.splice(to, 0, id);
		this.#save(id, order);
	}

	#move = (event: PointerEvent) => {
		if (!this.drag) return;
		this.drag.x = event.clientX;
		this.drag.y = event.clientY;
		this.#updateTarget();
	};

	#up = () => this.#end(false);
	#cancel = () => this.#end(true);

	#end(cancelled: boolean) {
		window.removeEventListener('pointermove', this.#move);
		window.removeEventListener('pointerup', this.#up);
		window.removeEventListener('pointercancel', this.#cancel);
		cancelAnimationFrame(this.#frame);
		if (!this.drag) return;
		const { id, order, from } = this.drag;
		this.drag = null;
		if (!cancelled && order.indexOf(id) !== from) this.#save(id, order);
	}

	#save(id: string, order: string[]) {
		this.pending = order;
		this.#options.onSave(id, order);
	}

	/** Sichtbare Zeile eines Eintrags (Listen- und Rasteransicht können beide im DOM sein). */
	#rect(id: string): DOMRect | null {
		const sel = `[${GROUP_ATTR}="${this.group}"][${ITEM_ATTR}="${CSS.escape(id)}"]`;
		for (const el of document.querySelectorAll(sel)) {
			const r = el.getBoundingClientRect();
			if (r.width > 0 && r.height > 0) return r;
		}
		return null;
	}

	/** Zeile unter dem Zeiger; beim Überqueren ihrer Mitte rückt der gezogene Eintrag dorthin. */
	#updateTarget() {
		const drag = this.drag;
		if (!drag) return;
		const el = document.elementFromPoint(drag.x, drag.y);
		const row =
			el instanceof Element ? el.closest<HTMLElement>(`[${GROUP_ATTR}="${this.group}"]`) : null;
		const targetId = row?.getAttribute(ITEM_ATTR);
		if (!row || !targetId || targetId === drag.id) return;
		const from = drag.order.indexOf(drag.id);
		const to = drag.order.indexOf(targetId);
		if (from < 0 || to < 0) return;
		const target = row.getBoundingClientRect();
		const own = this.#rect(drag.id);
		// Liste: erst beim Überqueren der Mitte (kein Hin- und Herspringen bei
		// unterschiedlich hohen Zeilen). Gleiche Zeile im Raster: waagrechte Mitte.
		// Anderes Feld im Raster (andere Zeile und Spalte): sofort dorthin.
		const sameRow = own !== null && Math.abs(own.top - target.top) < target.height / 2;
		const sameColumn = own !== null && Math.abs(own.left - target.left) < target.width / 2;
		const pos = sameRow ? drag.x : drag.y;
		const mid = sameRow ? target.left + target.width / 2 : target.top + target.height / 2;
		const past = (to > from && pos > mid) || (to < from && pos < mid);
		if (past || (!sameRow && !sameColumn)) {
			const order = [...drag.order];
			order.splice(from, 1);
			order.splice(to, 0, drag.id);
			drag.order = order;
		}
	}

	#autoScroll() {
		cancelAnimationFrame(this.#frame);
		this.#frame = requestAnimationFrame(() => {
			const drag = this.drag;
			if (!drag) return;
			// Erst nach einer echten Bewegung scrollen – nicht schon beim Anfassen am Rand.
			const moved = Math.abs(drag.y - drag.startY) > 12;
			const top = 90;
			// Am Handy liegt unten die Tab-Leiste.
			const bottom = window.innerHeight - (window.innerWidth < 768 ? 150 : 90);
			const dy = !moved ? 0 : drag.y < top ? -10 : drag.y > bottom ? 10 : 0;
			if (dy) {
				window.scrollBy(0, dy);
				this.#updateTarget();
			}
			this.#autoScroll();
		});
	}
}
