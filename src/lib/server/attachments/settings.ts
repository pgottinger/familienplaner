/** Einstellungen der Anhänge in `app_setting` (Issue #67): die Löschfrist in Tagen. */
import { eq } from 'drizzle-orm';
import type { Db } from '../auth/db-type.ts';
import { appSetting } from '../db/schema.ts';
import { DEFAULT_RETENTION_DAYS, parseRetentionDays } from './retention.ts';

const RETENTION_KEY = 'attachments.retentionDays';

/** Frist nach Erledigen bzw. Terminende; ohne gültigen Eintrag der Standard (30). */
export function getRetentionDays(db: Db): number {
	const row = db
		.select({ value: appSetting.value })
		.from(appSetting)
		.where(eq(appSetting.key, RETENTION_KEY))
		.get();
	return (row && parseRetentionDays(row.value)) ?? DEFAULT_RETENTION_DAYS;
}

export function setRetentionDays(db: Db, days: number, personId: string | null): void {
	const set = { value: String(days), updatedAt: new Date(), updatedBy: personId };
	db.insert(appSetting)
		.values({ key: RETENTION_KEY, ...set })
		.onConflictDoUpdate({ target: appSetting.key, set })
		.run();
}
