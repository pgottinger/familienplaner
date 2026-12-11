// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			/** Angemeldete Person, oder null wenn nicht angemeldet. Gesetzt in hooks.server.ts. */
			person: CurrentPerson | null;
			/** ID der aktuellen Sitzung, oder null. */
			sessionId: string | null;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}

	/** Öffentliche Sicht auf eine Person (ohne PIN-Hash). */
	interface CurrentPerson {
		id: string;
		name: string;
		/** 1–3 Zeichen, z. B. "A" oder "Ben" – für Kalender-Präfixe und kompakte Anzeigen. */
		kuerzel: string;
		/** Farbe als Hex-Wert, z. B. "#2563eb". */
		farbe: string;
		/** Darf Personen verwalten. */
		isAdmin: boolean;
		/** Darstellung: hell, dunkel oder wie das Gerät. */
		theme: import('#lib/theme.ts').Theme;
	}
}

export {};
