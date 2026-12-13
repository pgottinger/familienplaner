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
		| '/(app)/aufgaben'
		| '/(app)/statistik';
	/** Kurzer Name für Tab-Leiste und Seitenleiste. */
	label: string;
	/** Seitentitel in der Kopfzeile. */
	title: string;
	icon: IconName;
	/** Kurzbeschreibung für die Kacheln auf der Startseite. */
	description: string;
	/** Umsetzungsphase laut Plan; `null` = bereits verfügbar. */
	phase: number | null;
	/** Auch ohne Verbindung nutzbar (Startseite, Einkauf); sonst offline ausgegraut. */
	offline: boolean;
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
		phase: null,
		offline: true
	},
	{
		href: '/kalender',
		route: '/(app)/kalender',
		label: 'Kalender',
		title: 'Kalender',
		icon: 'calendar',
		description: 'Termine der ganzen Familie',
		phase: null,
		offline: false
	},
	{
		href: '/todos',
		route: '/(app)/todos',
		label: 'Todos',
		title: 'Todos',
		icon: 'list',
		description: 'Was zu erledigen ist',
		phase: null,
		offline: false
	},
	{
		href: '/einkauf',
		route: '/(app)/einkauf',
		label: 'Einkauf',
		title: 'Einkauf',
		icon: 'cart',
		description: 'Einkaufslisten und Stammartikel',
		phase: null,
		offline: true
	},
	{
		href: '/essen',
		route: '/(app)/essen',
		label: 'Essen',
		title: 'Essen',
		icon: 'meal',
		description: 'Essensplan und Rezepte',
		phase: null,
		offline: false
	},
	{
		href: '/aufgaben',
		route: '/(app)/aufgaben',
		label: 'Aufgaben',
		title: 'Wochenaufgaben',
		icon: 'tasks',
		description: 'Wer ist diese Woche dran?',
		phase: null,
		offline: false
	},
	{
		href: '/statistik',
		route: '/(app)/statistik',
		label: 'Statistik',
		title: 'Statistik',
		icon: 'chart',
		description: 'Familienwertung und Statistiken',
		phase: null,
		offline: false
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
