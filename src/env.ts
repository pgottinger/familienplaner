import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	DATABASE_URL: {
		description: 'Pfad der SQLite-Datei, z. B. /data/familienplaner.db (lokal: local.db).',
		schema: (value) => value || 'local.db'
	},
	MIGRATIONS_DIR: {
		description: 'Ordner mit den Drizzle-Migrationen (Standard: drizzle).',
		schema: (value) => value || 'drizzle'
	}
});
