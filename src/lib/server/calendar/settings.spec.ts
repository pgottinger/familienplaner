import { generateKeyPairSync } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../auth/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import { appSetting, calendarEvent, calendarSyncState } from '../db/schema.ts';
import {
	deleteCalendarSettings,
	parseCalendarId,
	parseServiceAccountKey,
	readCalendarConfig,
	readCalendarSettings,
	writeCalendarSettings
} from './settings.ts';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
const EMAIL = 'familienplaner@projekt.iam.gserviceaccount.com';
const CAL = 'abc123@group.calendar.google.com';

/** So sieht eine von Google heruntergeladene Schlüsseldatei aus (gekürzt). */
const keyFile = (extra: Record<string, unknown> = {}) =>
	JSON.stringify({
		type: 'service_account',
		project_id: 'projekt',
		private_key_id: 'abc',
		private_key: PEM,
		client_email: EMAIL,
		client_id: '123',
		token_uri: 'https://oauth2.googleapis.com/token',
		...extra
	});

describe('Schlüsseldatei des Dienstkontos', () => {
	it('übernimmt nur E-Mail, privaten Schlüssel und Token-Adresse', () => {
		const result = parseServiceAccountKey(keyFile());
		expect(result).toEqual({
			ok: true,
			key: {
				client_email: EMAIL,
				private_key: PEM,
				token_uri: 'https://oauth2.googleapis.com/token'
			}
		});
	});

	it('lehnt kaputtes JSON, fremde Dateitypen und fehlende Felder ab', () => {
		expect(parseServiceAccountKey('{kein json').ok).toBe(false);
		expect(parseServiceAccountKey('[]').ok).toBe(false);
		const wrongType = parseServiceAccountKey(keyFile({ type: 'authorized_user' }));
		expect(wrongType.ok === false && wrongType.error).toContain('Dienstkonto');
		expect(parseServiceAccountKey(keyFile({ client_email: undefined })).ok).toBe(false);
		expect(parseServiceAccountKey(keyFile({ private_key: 42 })).ok).toBe(false);
		expect(parseServiceAccountKey(keyFile({ token_uri: 'http://unsicher.example' })).ok).toBe(
			false
		);
	});

	it('erkennt einen ungültigen privaten Schlüssel, ohne ihn in der Meldung zu zeigen', () => {
		const result = parseServiceAccountKey(keyFile({ private_key: 'GEHEIM-aber-kaputt' }));
		expect(result.ok).toBe(false);
		expect(JSON.stringify(result)).not.toContain('GEHEIM');
	});
});

describe('Kalender-ID', () => {
	it('nimmt Kalender-IDs und Gmail-Adressen an und entfernt Leerzeichen', () => {
		expect(parseCalendarId(`  ${CAL} `)).toEqual({ ok: true, id: CAL });
		expect(parseCalendarId('familie@gmail.com').ok).toBe(true);
	});

	it('lehnt Leeres und Unsinn ab', () => {
		const empty = parseCalendarId('');
		expect(empty.ok === false && empty.error).toContain('Bitte');
		expect(parseCalendarId('kein kalender').ok).toBe(false);
		expect(parseCalendarId('a@b').ok).toBe(false);
	});
});

describe('Gespeicherte Zugangsdaten', () => {
	let db: Db;
	const key = () => {
		const r = parseServiceAccountKey(keyFile());
		if (!r.ok) throw new Error(r.error);
		return r.key;
	};

	beforeEach(() => {
		db = createTestDb();
	});

	it('sind ohne Einrichtung leer', () => {
		expect(readCalendarConfig(db)).toBeNull();
		expect(readCalendarSettings(db)).toEqual({ calendarId: '', serviceAccountEmail: null });
	});

	it('gelten erst mit Kalender-ID und Schlüssel als eingerichtet', () => {
		writeCalendarSettings(db, { calendarId: CAL, key: null }, null);
		expect(readCalendarConfig(db)).toBeNull();
		expect(readCalendarSettings(db).calendarId).toBe(CAL);

		writeCalendarSettings(db, { calendarId: CAL, key: key() }, null);
		expect(readCalendarConfig(db)).toEqual({ calendarId: CAL, key: key() });
		expect(readCalendarSettings(db)).toEqual({ calendarId: CAL, serviceAccountEmail: EMAIL });
	});

	it('behalten den Schlüssel, wenn nur die Kalender-ID geändert wird', () => {
		writeCalendarSettings(db, { calendarId: CAL, key: key() }, null);
		writeCalendarSettings(db, { calendarId: 'neu@group.calendar.google.com', key: null }, null);
		expect(readCalendarConfig(db)).toEqual({
			calendarId: 'neu@group.calendar.google.com',
			key: key()
		});
	});

	it('zeigen der Seite nie den privaten Schlüssel', () => {
		writeCalendarSettings(db, { calendarId: CAL, key: key() }, null);
		expect(JSON.stringify(readCalendarSettings(db))).not.toContain('PRIVATE KEY');
	});

	it('werden beim Entfernen samt zwischengespeicherter Termine gelöscht', () => {
		writeCalendarSettings(db, { calendarId: CAL, key: key() }, null);
		db.insert(calendarSyncState).values({ id: 'google', calendarId: CAL, syncToken: 't' }).run();
		db.insert(calendarEvent)
			.values({
				id: 'e1',
				summary: 'Zahnarzt',
				allDay: true,
				startRaw: '2026-12-22',
				endRaw: '2026-12-23',
				startDate: '2026-12-22',
				endDate: '2026-12-22'
			})
			.run();

		deleteCalendarSettings(db);

		expect(readCalendarConfig(db)).toBeNull();
		expect(db.select().from(appSetting).all()).toEqual([]);
		expect(db.select().from(calendarEvent).all()).toEqual([]);
		expect(db.select().from(calendarSyncState).all()).toEqual([]);
	});
});
