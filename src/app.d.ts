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
			/**
			 * Persönliche Anmeldung am Familiengerät (Issue #94): spätestes Ende der Sitzung
			 * (Höchstdauer), sonst null.
			 */
			deviceSessionEndsAt: Date | null;
			/**
			 * Familiengerät (Kioskmodus), oder null. Dann ist `person` bei einer Änderung die
			 * dafür ausgewählte Person (`actor` = true), sonst ein Platzhalter mit der Geräte-ID.
			 */
			device: import('#lib/server/auth/devices.ts').CurrentDevice | null;
			/** Am Familiengerät wurde für diese Änderung eine Person ausgewählt („Wer bist du?“). */
			actor: boolean;
			/** Demo-Modus (Issue #222): erfundene Daten, `person` ist Anna aus der Beispielfamilie. */
			demo?: boolean;
		}
		// interface PageData {}
		interface PageState {
			/** Geöffnetes Foto in der Vollbildansicht (Anhänge, Issue #67; shallow routing). */
			attachment?: string;
			/** Fehler beim Hochladen der Fotos direkt nach dem Anlegen eines Termins. */
			attachmentErrors?: string[];
		}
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
		/** Darf Personen verwalten (setzt die Rolle Eltern voraus). */
		isAdmin: boolean;
		/** Eltern oder Kind (Issue #114); nur Eltern sehen die Finanzen. */
		role: import('#lib/roles.ts').Role;
		/** Darstellung: hell, dunkel oder wie das Gerät. */
		theme: import('#lib/theme.ts').Theme;
	}
}

export {};
