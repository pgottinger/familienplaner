/**
 * Version der App für „Über die App“: aus package.json (SemVer, Regeln in docs/betrieb.md),
 * dahinter der Commit des Images (`APP_REVISION`, setzt scripts/update.sh).
 */
import { version } from '../../../package.json';

export const APP_VERSION: string = version;

/** „1.2.0 (3b188b0)“; ohne bekannten Commit nur die Version (Entwicklung, Build von Hand). */
export const versionLabel = (appVersion: string, revision: string) =>
	/^[0-9a-f]{7,64}$/.test(revision) ? `${appVersion} (${revision.slice(0, 7)})` : appVersion;
