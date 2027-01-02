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
	ORIGIN: {
		description:
			'Öffentliche Adresse der App (auch vom Node-Adapter gelesen). Ohne sie gibt es keine Push-Benachrichtigungen.',
		schema: (value) => value || ''
	},
	APP_REVISION: {
		description:
			'Commit des Images, setzt scripts/update.sh beim Bauen (Dockerfile). Gehört nicht in .env.',
		schema: (value) => value || ''
	}
});
