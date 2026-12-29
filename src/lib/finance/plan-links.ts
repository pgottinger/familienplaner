/**
 * Filter und Ansicht des Plans in der Adresse: Der Weg Plan → Posten → zurück behält sie, damit
 * man nach dem Speichern dort weitermacht, wo man war (docs/ux-richtlinien.md, Bearbeiten).
 */
export interface PlanFilter {
	ansicht?: string;
	konto?: string | null;
	suche?: string;
	alle?: boolean;
	auf?: boolean;
	sortieren?: boolean;
}

/** Auch die nur lesbaren Parameter aus `page.url`. */
type ReadParams = Pick<URLSearchParams, 'get' | 'has'>;

/** Ansichten neben der Liste. */
const OTHER_VIEWS = ['tabelle', 'verlauf', 'geldfluss'];

/** Nur gesetzte Werte; „Liste“ ist der Standard und fehlt in der Adresse. */
export function planFilterParams(f: PlanFilter): URLSearchParams {
	const q = new URLSearchParams();
	if (f.ansicht && OTHER_VIEWS.includes(f.ansicht)) q.set('ansicht', f.ansicht);
	if (f.konto) q.set('konto', f.konto);
	const suche = f.suche?.trim().slice(0, 100);
	if (suche) q.set('suche', suche);
	for (const flag of ['alle', 'auf', 'sortieren'] as const) if (f[flag]) q.set(flag, '');
	return q;
}

/** Filter aus einer Adresse lesen; alles andere darin bleibt draußen. */
export function readPlanFilter(params: ReadParams): PlanFilter {
	return {
		ansicht: params.get('ansicht') ?? undefined,
		konto: params.get('konto'),
		suche: params.get('suche') ?? undefined,
		alle: params.has('alle'),
		auf: params.has('auf'),
		sortieren: params.has('sortieren')
	};
}

/** Abfrage des Plans: Version und der Filter aus der Adresse des Postens. */
export function planQuery(versionId: string, params: ReadParams): string {
	const filter = planFilterParams(readPlanFilter(params)).toString();
	return `?version=${versionId}${filter && `&${filter}`}`;
}

/** Sprungziel in der Liste: die Kategorie des Postens (nur dort gibt es die Blöcke). */
export function planBlockHash(params: ReadParams, categoryId: string): string {
	return planFilterParams(readPlanFilter(params)).has('ansicht') ? '' : `#block-${categoryId}`;
}
