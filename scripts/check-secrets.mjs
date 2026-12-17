#!/usr/bin/env node
/**
 * Sucht in allen von Git verfolgten Dateien nach Geheimnissen (docs/sicherheit.md).
 * Ersatz für das Secret Scanning von GitHub, das es für private Repositories im
 * kostenlosen Plan nicht gibt. Läuft in der CI und lokal mit `npm run check:secrets`.
 *
 * Gefunden wird: verbotene Dateien (.env, secrets/, Schlüsseldateien, Datenbanken) und
 * typische Schlüssel im Inhalt (private Schlüssel, Google-Dienstkonto, API-Schlüssel,
 * GitHub-Tokens). Beispiele in Doku und Vorlagen sind als Platzhalter erlaubt.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const ROOT = new URL('..', import.meta.url).pathname;

/** Dateien, die nie eingecheckt werden dürfen. */
const FORBIDDEN_FILES = [
	/(^|\/)\.env$/,
	/(^|\/)\.env\.(?!example$)[^/]+$/,
	/^secrets\//,
	/^data\//,
	/\.(db|sqlite|sqlite3|db-wal|db-shm)$/,
	/\.(pem|key|p12|pfx)$/,
	/^caddy\/certs\//,
	/(^|\/)\.restic-password$/,
	/(^|\/)backup\.env$/,
	/^logs\//
];

/** Muster für Geheimnisse im Inhalt. */
const SECRET_PATTERNS = [
	{ name: 'Privater Schlüssel', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
	{ name: 'Google-Dienstkonto', re: /"type"\s*:\s*"service_account"/ },
	{ name: 'Anthropic-API-Schlüssel', re: /sk-ant-[A-Za-z0-9_-]{20,}/ },
	{ name: 'GitHub-Token', re: /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b/ },
	{ name: 'Google-API-Schlüssel', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
	{ name: 'Tailscale-Schlüssel', re: /\btskey-[a-z]+-[A-Za-z0-9]{10,}-[A-Za-z0-9]{10,}\b/ }
];

const files = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' })
	.split('\0')
	.filter(Boolean);

const findings = [];
for (const file of files) {
	if (FORBIDDEN_FILES.some((re) => re.test(file))) {
		findings.push(`${file}: Datei darf nicht eingecheckt werden`);
		continue;
	}
	let text;
	try {
		text = readFileSync(`${ROOT}/${file}`, 'utf8');
	} catch {
		continue; // gelöscht, aber noch im Index
	}
	if (text.includes('\0')) continue; // Binärdatei (Bilder)
	const lines = text.split('\n');
	lines.forEach((line, i) => {
		for (const { name, re } of SECRET_PATTERNS) {
			if (re.test(line)) findings.push(`${file}:${i + 1}: ${name}`);
		}
	});
}

if (findings.length) {
	console.error(`Mögliche Geheimnisse im Repository:\n  ${findings.join('\n  ')}`);
	console.error(
		'\nEntfernen und den Schlüssel austauschen – er gilt als bekannt (docs/sicherheit.md).'
	);
	process.exit(1);
}
console.log(`Keine Geheimnisse gefunden (${files.length} Dateien geprüft).`);
