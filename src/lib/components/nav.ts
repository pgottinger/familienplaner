import type { IconName } from './icons.ts';

export interface NavItem {
	/** Pfad der Seite (ohne Basis-Pfad). */
	href: string;
	/** Route-ID für `resolve()` aus `$app/paths`. */
	route:
		| '/(app)'
		| '/(app)/kalender'
		| '/(app)/todos'
		| '/(app)/einkauf'
		| '/(app)/essen'
		| '/(app)/aufgaben';
	/** Kurzer Name für Tab-Leiste und Seitenleiste. */
	label: string;
	/** Seitentitel in der Kopfzeile. */
	title: string;
	icon: IconName;
	/** Kurzbeschreibung für die Kacheln auf der Startseite. */
	description: string;
	/** Umsetzungsphase laut Plan; `null` = bereits verfügbar. */
	phase: number | null;
}

/** Hauptnavigation – Reihenfolge = Reihenfolge in Tab-Leiste und Seitenleiste. */
export const navItems: NavItem[] = [
	{
		href: '/',
		route: '/(app)',
		label: 'Start',
		title: 'Familienplaner',
		icon: 'home',
		description: 'Überblick über den Tag',
		phase: null
	},
	{
		href: '/kalender',
		route: '/(app)/kalender',
		label: 'Kalender',
		title: 'Kalender',
		icon: 'calendar',
		description: 'Termine der ganzen Familie',
		phase: null
	},
	{
		href: '/todos',
		route: '/(app)/todos',
		label: 'Todos',
		title: 'Todos',
		icon: 'list',
		description: 'Was zu erledigen ist',
		phase: null
	},
	{
		href: '/einkauf',
		route: '/(app)/einkauf',
		label: 'Einkauf',
		title: 'Einkauf',
		icon: 'cart',
		description: 'Einkaufslisten und Stammartikel',
		phase: null
	},
	{
		href: '/essen',
		route: '/(app)/essen',
		label: 'Essen',
		title: 'Essensplan',
		icon: 'meal',
		description: 'Mittag und Abend für die Woche',
		phase: 3
	},
	{
		href: '/aufgaben',
		route: '/(app)/aufgaben',
		label: 'Aufgaben',
		title: 'Wochenaufgaben',
		icon: 'tasks',
		description: 'Wer ist diese Woche dran?',
		phase: 4
	}
];

/** Ist `href` für den aktuellen Pfad aktiv? Start nur bei exaktem Treffer. */
export function isActive(href: string, pathname: string): boolean {
	if (href === '/') return pathname === '/';
	return pathname === href || pathname.startsWith(href + '/');
}

/** Titel für die Kopfzeile anhand des Pfads. */
export function titleFor(pathname: string): string {
	if (pathname === '/einstellungen' || pathname.startsWith('/einstellungen/')) {
		return 'Einstellungen';
	}
	const item = navItems.find((i) => i.href !== '/' && isActive(i.href, pathname));
	return item?.title ?? 'Familienplaner';
}
