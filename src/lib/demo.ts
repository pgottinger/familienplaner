/**
 * Demo-Modus (Issue #222): Gemeinsames für Server und Browser. Die Demo zeigt eine
 * erfundene Familie; die echten Daten bleiben unberührt (`src/lib/server/demo/`).
 */

/** PIN der Eltern in der Demo; steht als Hinweis auf der Seite „Finanzen entsperren“. */
export const DEMO_PARENT_PIN = '1234';
export const DEMO_CHILD_PIN = '5678';

/** Kennzeichnet jede Antwort der Demo: Der Service Worker speichert sie nicht. */
export const DEMO_HEADER = 'x-familienplaner-demo';

export const DEMO_BLOCKED_MESSAGE = 'In der Demo nicht verfügbar';

/** Zeigen Betriebsdaten oder ändern Cookies bzw. Zugänge des echten Systems. */
const BLOCKED = [
	'/(app)/einstellungen/geraete',
	'/(app)/einstellungen/kalender',
	'/(app)/einstellungen/status',
	// Push-Anmeldungen gehören zur echten Sitzung (Issue #234).
	'/api/push'
];
/** An- und Abmelden gibt es in der Demo nicht: Sie ändern die Cookies der echten Sitzung. */
const REAL_ONLY = ['/login', '/logout', '/einrichtung', '/geraet'];

const inside = (routes: string[], routeId: string) =>
	routes.some((r) => routeId === r || routeId.startsWith(`${r}/`));

export type DemoRoute = 'ok' | 'blocked' | 'real-only';

/** Wie die Demo eine Seite behandelt (über `event.route.id`, nicht den rohen Pfad). */
export function demoRoute(routeId: string | null): DemoRoute {
	if (!routeId) return 'ok';
	if (inside(BLOCKED, routeId)) return 'blocked';
	return inside(REAL_ONLY, routeId) ? 'real-only' : 'ok';
}
