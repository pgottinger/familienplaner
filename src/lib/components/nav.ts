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
		| '/(app)/statistik'
		| '/(app)/schule'
		| '/(app)/sparen'
		| '/(app)/finanzen'
		| '/(app)/einstellungen';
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
	/** Nur für Admins sichtbar (nie am Familiengerät). */
	adminOnly?: boolean;
	/** Nur für Personen mit Rolle Eltern sichtbar (nie am Familiengerät, Issue #114). */
	parentOnly?: boolean;
}

/**
 * Hauptnavigation – Reihenfolge = Reihenfolge in Tab-Leiste und Seitenleiste.
 * Statistik und Einstellungen stehen immer am Schluss; neue Bereiche kommen davor.
 */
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
		href: '/schule',
		route: '/(app)/schule',
		label: 'Schule',
		title: 'Schule',
		icon: 'book',
		description: 'Stundenpläne und Noten der Kinder',
		phase: null,
		offline: false
	},
	{
		href: '/sparen',
		route: '/(app)/sparen',
		label: 'Sparen',
		title: 'Sparen',
		icon: 'piggy',
		description: 'Sparkonten der Kinder mit Zinsen',
		phase: null,
		offline: false
	},
	{
		href: '/finanzen',
		route: '/(app)/finanzen',
		label: 'Finanzen',
		title: 'Finanzen',
		icon: 'wallet',
		description: 'Plan, Konten und Kredite der Familie',
		phase: null,
		offline: false,
		parentOnly: true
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
	},
	{
		href: '/einstellungen',
		route: '/(app)/einstellungen',
		label: 'Einstellungen',
		title: 'Einstellungen',
		icon: 'settings',
		description: 'Personen, Familiengeräte, Google Kalender',
		phase: null,
		offline: false,
		adminOnly: true
	}
];

/**
 * Menüpunkte, die eine Person sieht: Einstellungen nur für Admins (Issue #57), Finanzen
 * nur für Eltern (Issue #114). Am Familiengerät (`person` = null) keins von beiden; bei
 * einer persönlichen Anmeldung am Gerät (`deviceBound`) keine Finanzen.
 */
export function visibleNavItems(
	person: Pick<CurrentPerson, 'isAdmin' | 'role'> | null,
	deviceBound = false
): NavItem[] {
	return navItems.filter(
		(item) =>
			(!item.adminOnly || !!person?.isAdmin) &&
			(!item.parentOnly || (person?.role === 'parent' && !deviceBound))
	);
}

/** So viele Punkte zeigt die Tab-Leiste am Handy; der Rest steht unter „Mehr“. */
export const MAX_TABS = 6;

/**
 * Teilt die Menüpunkte für die Tab-Leiste auf: bis `MAX_TABS` direkt, sonst die ersten
 * `MAX_TABS` plus Sammelpunkt „Mehr“ mit dem Rest.
 */
export function splitTabs(items: NavItem[]): { tabs: NavItem[]; more: NavItem[] } {
	if (items.length <= MAX_TABS) return { tabs: items, more: [] };
	return { tabs: items.slice(0, MAX_TABS), more: items.slice(MAX_TABS) };
}

/** Ist `href` für den aktuellen Pfad aktiv? Start nur bei exaktem Treffer. */
export function isActive(href: string, pathname: string): boolean {
	if (href === '/') return pathname === '/';
	return pathname === href || pathname.startsWith(href + '/');
}

/** Titel für die Kopfzeile anhand des Pfads. */
export function titleFor(pathname: string): string {
	if (isActive('/konto', pathname)) return 'Mein Konto';
	const item = navItems.find((i) => i.href !== '/' && isActive(i.href, pathname));
	return item?.title ?? 'Familienplaner';
}
