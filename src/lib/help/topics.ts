/**
 * Hilfe für Endnutzer (Issue #18): Zu jeder Seite unter `src/routes/(app)/` gehört ein
 * Hilfethema. Der Fragezeichen-Knopf in der Kopfzeile (bzw. in der Leiste des
 * Familiengeräts) zeigt das Thema der aktuellen Seite. Die Texte selbst stehen je Bereich
 * in `Help<Bereich>.svelte`; `help.spec.ts` prüft, dass keine Seite ohne Hilfe bleibt.
 */

export type HelpArea =
	| 'start'
	| 'kalender'
	| 'todos'
	| 'einkauf'
	| 'essen'
	| 'aufgaben'
	| 'statistik'
	| 'schule'
	| 'sparen'
	| 'finanzen'
	| 'einstellungen';

export interface HelpTopic {
	area: HelpArea;
	/** Thema innerhalb des Bereichs – wählt den Abschnitt in `Help<Bereich>.svelte`. */
	key: string;
	/** Überschrift im Hilfefenster. */
	title: string;
}

/** Hilfethema je Route-ID (`page.route.id`). */
export const HELP_TOPICS: Record<string, HelpTopic> = {
	'/(app)': { area: 'start', key: 'start', title: 'Startseite' },

	'/(app)/kalender': { area: 'kalender', key: 'kalender', title: 'Kalender' },
	'/(app)/kalender/neu': { area: 'kalender', key: 'termin', title: 'Neuer Termin' },
	'/(app)/kalender/termin/[id]/bearbeiten': {
		area: 'kalender',
		key: 'termin',
		title: 'Termin bearbeiten'
	},

	'/(app)/todos': { area: 'todos', key: 'uebersicht', title: 'Todos' },
	'/(app)/todos/[id]': { area: 'todos', key: 'liste', title: 'Todo-Liste' },
	'/(app)/todos/[id]/[itemId]': { area: 'todos', key: 'todo', title: 'Todo bearbeiten' },

	'/(app)/einkauf': { area: 'einkauf', key: 'uebersicht', title: 'Einkaufslisten' },
	'/(app)/einkauf/[id]': { area: 'einkauf', key: 'liste', title: 'Einkaufsliste' },
	'/(app)/einkauf/[id]/eintrag/[itemId]': {
		area: 'einkauf',
		key: 'eintrag',
		title: 'Eintrag bearbeiten'
	},
	'/(app)/einkauf/stammartikel': { area: 'einkauf', key: 'stammartikel', title: 'Stammartikel' },
	'/(app)/einkauf/artikel/[articleId]': {
		area: 'einkauf',
		key: 'artikel',
		title: 'Artikel im Katalog'
	},

	'/(app)/essen': { area: 'essen', key: 'plan', title: 'Essensplan' },
	'/(app)/essen/tag/[date]': { area: 'essen', key: 'tag', title: 'Essen für einen Tag' },
	'/(app)/essen/einkauf': { area: 'essen', key: 'einkauf', title: 'Zutaten einkaufen' },
	'/(app)/essen/rezepte': { area: 'essen', key: 'rezepte', title: 'Rezepte' },
	'/(app)/essen/rezepte/[id]': { area: 'essen', key: 'rezept', title: 'Rezept' },
	'/(app)/essen/rezepte/neu': { area: 'essen', key: 'rezeptformular', title: 'Neues Rezept' },
	'/(app)/essen/rezepte/[id]/bearbeiten': {
		area: 'essen',
		key: 'rezeptformular',
		title: 'Rezept bearbeiten'
	},

	'/(app)/aufgaben': { area: 'aufgaben', key: 'woche', title: 'Wochenaufgaben' },
	'/(app)/aufgaben/[id]': { area: 'aufgaben', key: 'aufgabe', title: 'Aufgabe' },
	'/(app)/aufgaben/neu': { area: 'aufgaben', key: 'formular', title: 'Neue Aufgabe' },
	'/(app)/aufgaben/[id]/bearbeiten': {
		area: 'aufgaben',
		key: 'formular',
		title: 'Aufgabe bearbeiten'
	},

	'/(app)/statistik': { area: 'statistik', key: 'wertung', title: 'Familienwertung' },
	'/(app)/statistik/einkauf': { area: 'statistik', key: 'einkauf', title: 'Statistik: Einkauf' },
	'/(app)/statistik/todos': { area: 'statistik', key: 'todos', title: 'Statistik: Todos' },
	'/(app)/statistik/aufgaben': {
		area: 'statistik',
		key: 'aufgaben',
		title: 'Statistik: Aufgaben'
	},
	'/(app)/statistik/essen': { area: 'statistik', key: 'essen', title: 'Statistik: Essen' },

	'/(app)/schule': { area: 'schule', key: 'stundenplan', title: 'Stundenplan' },
	'/(app)/schule/plaene': { area: 'schule', key: 'plaene', title: 'Stundenpläne' },
	'/(app)/schule/neu': { area: 'schule', key: 'neu', title: 'Neuer Plan' },
	'/(app)/schule/plan/[planId]': { area: 'schule', key: 'plan', title: 'Plan bearbeiten' },
	'/(app)/schule/plan/[planId]/zeitraster': {
		area: 'schule',
		key: 'zeitraster',
		title: 'Zeitraster'
	},
	'/(app)/schule/plan/[planId]/faecher': { area: 'schule', key: 'faecher', title: 'Fächer' },
	'/(app)/schule/plan/[planId]/faecher/[subjectId]': {
		area: 'schule',
		key: 'fach',
		title: 'Fach bearbeiten'
	},
	'/(app)/schule/plan/[planId]/betreuung': {
		area: 'schule',
		key: 'betreuung',
		title: 'Betreuung und AGs'
	},
	'/(app)/schule/plan/[planId]/betreuung/[blockId]': {
		area: 'schule',
		key: 'betreuung',
		title: 'Betreuung oder AG bearbeiten'
	},
	'/(app)/schule/aenderung/neu': { area: 'schule', key: 'aenderung', title: 'Neue Änderung' },
	'/(app)/schule/aenderung/[id]': {
		area: 'schule',
		key: 'aenderung',
		title: 'Änderung bearbeiten'
	},
	'/(app)/schule/noten': { area: 'schule', key: 'noten', title: 'Noten' },
	'/(app)/schule/noten/[id]': { area: 'schule', key: 'note', title: 'Note bearbeiten' },

	'/(app)/sparen': { area: 'sparen', key: 'konto', title: 'Sparen' },
	'/(app)/sparen/buchung': { area: 'sparen', key: 'buchung', title: 'Neue Buchung' },
	'/(app)/sparen/sparplan': { area: 'sparen', key: 'sparplan', title: 'Sparplan' },

	'/(app)/finanzen': { area: 'finanzen', key: 'uebersicht', title: 'Finanzen' },
	'/(app)/finanzen/freigabe': { area: 'finanzen', key: 'freigabe', title: 'Finanzen entsperren' },
	'/(app)/finanzen/plan': { area: 'finanzen', key: 'plan', title: 'Finanzplan' },
	'/(app)/finanzen/plan/posten/neu': { area: 'finanzen', key: 'posten', title: 'Neuer Posten' },
	'/(app)/finanzen/plan/posten/[id]': {
		area: 'finanzen',
		key: 'posten',
		title: 'Posten bearbeiten'
	},
	'/(app)/finanzen/plan/steuer': { area: 'finanzen', key: 'steuer', title: 'Einkommensteuer' },
	'/(app)/finanzen/plan/steuer/auswahl': {
		area: 'finanzen',
		key: 'steuer',
		title: 'Posten für die Einkommensteuer'
	},
	'/(app)/finanzen/plan/versionen': { area: 'finanzen', key: 'versionen', title: 'Versionen' },
	'/(app)/finanzen/plan/versionen/neu': {
		area: 'finanzen',
		key: 'versionen',
		title: 'Neue Version'
	},
	'/(app)/finanzen/plan/versionen/[id]': {
		area: 'finanzen',
		key: 'versionen',
		title: 'Version bearbeiten'
	},
	'/(app)/finanzen/konten': { area: 'finanzen', key: 'konten', title: 'Konten' },
	'/(app)/finanzen/konten/neu': { area: 'finanzen', key: 'konten', title: 'Neues Konto' },
	'/(app)/finanzen/konten/[id]/bearbeiten': {
		area: 'finanzen',
		key: 'konten',
		title: 'Konto bearbeiten'
	},
	'/(app)/finanzen/konten/[id]': { area: 'finanzen', key: 'konto', title: 'Konto' },
	'/(app)/finanzen/konten/staende': {
		area: 'finanzen',
		key: 'staende',
		title: 'Stände eintragen'
	},
	'/(app)/finanzen/konten/[id]/stand/[monat]': {
		area: 'finanzen',
		key: 'staende',
		title: 'Monatsstand'
	},
	'/(app)/finanzen/konten/[id]/sparplan': { area: 'finanzen', key: 'sparplan', title: 'Sparplan' },
	'/(app)/finanzen/konten/[id]/sparplan/neu': {
		area: 'finanzen',
		key: 'sparplan',
		title: 'Neuer Abschnitt'
	},
	'/(app)/finanzen/konten/[id]/sparplan/[abschnitt]': {
		area: 'finanzen',
		key: 'sparplan',
		title: 'Abschnitt bearbeiten'
	},
	'/(app)/finanzen/konten/[id]/sparplan/einmalzahlung/neu': {
		area: 'finanzen',
		key: 'sparplan',
		title: 'Neue Einmalzahlung'
	},
	'/(app)/finanzen/konten/[id]/sparplan/einmalzahlung/[zid]': {
		area: 'finanzen',
		key: 'sparplan',
		title: 'Einmalzahlung bearbeiten'
	},
	'/(app)/finanzen/konten/[id]/vorsorge': {
		area: 'finanzen',
		key: 'vorsorge',
		title: 'Altersvorsorge'
	},
	'/(app)/finanzen/konten/[id]/vorsorge/vertrag': {
		area: 'finanzen',
		key: 'vertrag',
		title: 'Vorsorgevertrag'
	},
	'/(app)/finanzen/konten/[id]/vorsorge/[jahr]': {
		area: 'finanzen',
		key: 'beitragsjahr',
		title: 'Beitragsjahr'
	},
	'/(app)/finanzen/foerdermodelle': {
		area: 'finanzen',
		key: 'foerdermodelle',
		title: 'Fördermodelle'
	},
	'/(app)/finanzen/foerdermodelle/[id]': {
		area: 'finanzen',
		key: 'foerdermodell',
		title: 'Fördermodell'
	},
	'/(app)/finanzen/foerdermodelle/[id]/fassung/neu': {
		area: 'finanzen',
		key: 'fassung',
		title: 'Neue Fassung'
	},
	'/(app)/finanzen/foerdermodelle/[id]/fassung/[rid]': {
		area: 'finanzen',
		key: 'fassung',
		title: 'Fassung bearbeiten'
	},
	'/(app)/finanzen/kredite': { area: 'finanzen', key: 'kredite', title: 'Kredite' },
	'/(app)/finanzen/kredite/neu': { area: 'finanzen', key: 'kreditform', title: 'Neuer Kredit' },
	'/(app)/finanzen/kredite/[id]': { area: 'finanzen', key: 'kredit', title: 'Kredit' },
	'/(app)/finanzen/kredite/[id]/bearbeiten': {
		area: 'finanzen',
		key: 'kreditform',
		title: 'Kredit bearbeiten'
	},
	'/(app)/finanzen/kredite/[id]/sondertilgungen': {
		area: 'finanzen',
		key: 'sondertilgungen',
		title: 'Sondertilgungen'
	},
	'/(app)/finanzen/kredite/[id]/sondertilgungen/neu': {
		area: 'finanzen',
		key: 'sondertilgungen',
		title: 'Neue Sondertilgung'
	},
	'/(app)/finanzen/kredite/[id]/sondertilgungen/[sid]': {
		area: 'finanzen',
		key: 'sondertilgungen',
		title: 'Sondertilgung'
	},
	'/(app)/finanzen/kredite/[id]/bank': {
		area: 'finanzen',
		key: 'kreditbank',
		title: 'Restschuld laut Bank'
	},
	'/(app)/finanzen/kredite/[id]/bank/neu': {
		area: 'finanzen',
		key: 'kreditbank',
		title: 'Restschuld eintragen'
	},
	'/(app)/finanzen/kredite/[id]/bank/[aid]': {
		area: 'finanzen',
		key: 'kreditbank',
		title: 'Restschuld laut Bank'
	},
	'/(app)/finanzen/kredite/[id]/abschnitte': {
		area: 'finanzen',
		key: 'abschnitte',
		title: 'Anschlussfinanzierung'
	},
	'/(app)/finanzen/kredite/[id]/abschnitte/neu': {
		area: 'finanzen',
		key: 'abschnitte',
		title: 'Neuer Abschnitt'
	},
	'/(app)/finanzen/kredite/[id]/abschnitte/[pid]': {
		area: 'finanzen',
		key: 'abschnitte',
		title: 'Abschnitt'
	},
	'/(app)/finanzen/rente': { area: 'finanzen', key: 'rente', title: 'Rente' },
	'/(app)/finanzen/rente/einstellungen': {
		area: 'finanzen',
		key: 'renteeinstellungen',
		title: 'Einstellungen der Rente'
	},
	'/(app)/finanzen/rente/abzuege': {
		area: 'finanzen',
		key: 'renteabzuege',
		title: 'Abzüge'
	},
	'/(app)/finanzen/rente/regelwerte': {
		area: 'finanzen',
		key: 'renteregeln',
		title: 'Regelwerte'
	},
	'/(app)/finanzen/rente/regelwerte/[jahr]': {
		area: 'finanzen',
		key: 'renteregeln',
		title: 'Regelwerte'
	},
	'/(app)/finanzen/rente/frueher': {
		area: 'finanzen',
		key: 'rentefrueher',
		title: 'Früher in Rente'
	},
	'/(app)/finanzen/rente/bedarf': {
		area: 'finanzen',
		key: 'rentebedarf',
		title: 'Bedarf in der Rente'
	},
	'/(app)/finanzen/rente/einnahmen': {
		area: 'finanzen',
		key: 'renteeinnahmen',
		title: 'Einnahmen in der Rente'
	},
	'/(app)/finanzen/rente/einnahmen/neu': {
		area: 'finanzen',
		key: 'renteeinnahme',
		title: 'Neue Einnahme'
	},
	'/(app)/finanzen/rente/einnahmen/[id]': {
		area: 'finanzen',
		key: 'renteeinnahme',
		title: 'Einnahme bearbeiten'
	},
	'/(app)/finanzen/kategorien': { area: 'finanzen', key: 'kategorien', title: 'Kategorien' },
	'/(app)/finanzen/export': { area: 'finanzen', key: 'export', title: 'Export' },
	'/(app)/finanzen/protokoll': { area: 'finanzen', key: 'protokoll', title: 'Protokoll' },

	'/(app)/einstellungen': { area: 'einstellungen', key: 'einstellungen', title: 'Einstellungen' },
	'/(app)/einstellungen/personen': { area: 'einstellungen', key: 'personen', title: 'Personen' },
	'/(app)/einstellungen/personen/neu': {
		area: 'einstellungen',
		key: 'person',
		title: 'Neue Person'
	},
	'/(app)/einstellungen/personen/[id]': {
		area: 'einstellungen',
		key: 'person',
		title: 'Person bearbeiten'
	},
	'/(app)/einstellungen/geraete': {
		area: 'einstellungen',
		key: 'geraete',
		title: 'Familiengeräte'
	},
	'/(app)/einstellungen/kalender': {
		area: 'einstellungen',
		key: 'kalender',
		title: 'Google Kalender'
	},
	'/(app)/einstellungen/anhaenge': {
		area: 'einstellungen',
		key: 'anhaenge',
		title: 'Anhänge'
	},
	'/(app)/einstellungen/status': { area: 'einstellungen', key: 'status', title: 'Status' },
	'/(app)/einstellungen/ueber': { area: 'einstellungen', key: 'ueber', title: 'Über die App' },

	'/(app)/konto': { area: 'einstellungen', key: 'konto', title: 'Mein Konto' }
};

/** Startseite am Familiengerät sieht anders aus als die persönliche. */
const KIOSK_START: HelpTopic = { area: 'start', key: 'kiosk', title: 'Familiengerät' };

/** Hilfethema zur Route; `null`, wenn es keins gibt (dann bleibt der Knopf weg). */
export function helpFor(routeId: string | null, kiosk = false): HelpTopic | null {
	if (!routeId) return null;
	if (kiosk && routeId === '/(app)') return KIOSK_START;
	return HELP_TOPICS[routeId] ?? null;
}
