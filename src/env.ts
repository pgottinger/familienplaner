import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	DATABASE_URL: {
		description: 'Pfad der SQLite-Datei, z. B. /data/familienplaner.db (lokal: local.db).',
		schema: (value) => value || 'local.db'
	},
	MIGRATIONS_DIR: {
		description: 'Ordner mit den Drizzle-Migrationen (Standard: drizzle).',
		schema: (value) => value || 'drizzle'
	},
	GOOGLE_CALENDAR_ID: {
		description:
			'ID des Google-Familienkalenders (…@group.calendar.google.com). Optional; ohne sie ist der Kalender aus.',
		schema: (value) => value?.trim() || ''
	},
	GOOGLE_SERVICE_ACCOUNT_FILE: {
		description:
			'Pfad zur JSON-Schlüsseldatei des Google-Dienstkontos (im Container /secrets/google-service-account.json, lokal relativ zum Projektordner). Optional.',
		schema: (value) => value?.trim() || ''
	}
});
