#!/usr/bin/env node
/**
 * Qualitätsbericht für die Zusammenfassung eines GitHub-Actions-Laufs (Issue #23).
 *
 * Liest, was die vorherigen Schritte hinterlassen haben, und schreibt Markdown nach
 * $GITHUB_STEP_SUMMARY (lokal: auf die Konsole):
 * - Ergebnis je Prüfschritt (Umgebungsvariablen OUTCOME_<SCHRITT> = success/failure/skipped)
 * - test-results/vitest.json   (Vitest, JSON-Reporter)
 * - coverage/coverage-summary.json (Testabdeckung)
 * - test-results/smoke.json    (scripts/smoke-test.mjs)
 *
 * Fehlende Dateien sind kein Fehler (der Schritt lief dann nicht); das Skript endet immer
 * mit 0 – ob der Lauf rot ist, entscheiden die Prüfschritte selbst.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const readJson = (path) => {
	const full = join(ROOT, path);
	if (!existsSync(full)) return null;
	try {
		return JSON.parse(readFileSync(full, 'utf8'));
	} catch {
		return null;
	}
};

const vitest = readJson('test-results/vitest.json');
const coverage = readJson('coverage/coverage-summary.json');
const smoke = readJson('test-results/smoke.json');

const ICON = { success: '✅', failure: '❌', cancelled: '⚪', skipped: '⏭️' };
const outcome = (name) => process.env[`OUTCOME_${name}`] ?? '';
const icon = (o) => ICON[o] ?? '–';
const pct = (n) => `${n.toFixed(1).replace('.', ',')} %`;
const seconds = (ms) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
const esc = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const rel = (path) => relative(ROOT, path);

/** Bereich einer Datei für Tabellen: `src/lib/server/shopping/x.ts` → „Einkauf (Server)“. */
const AREA_NAMES = {
	auth: 'Anmeldung',
	calendar: 'Kalender',
	chores: 'Wochenaufgaben',
	meals: 'Essen',
	score: 'Wertung',
	shopping: 'Einkauf',
	stats: 'Statistik',
	todos: 'Todos',
	db: 'Datenbank',
	help: 'Hilfe',
	components: 'Komponenten'
};
function area(file) {
	const parts = rel(file).split('/');
	if (parts[0] !== 'src') return parts[0];
	if (parts[1] === 'lib' && parts[2] === 'server') {
		const key = parts[3].endsWith('.ts') ? 'server' : parts[3];
		return `${AREA_NAMES[key] ?? key} (Server)`;
	}
	if (parts[1] === 'lib' && !parts[2].includes('.')) return AREA_NAMES[parts[2]] ?? parts[2];
	if (parts[1] === 'lib') return 'Allgemein';
	if (parts[1] === 'routes') return 'Routen';
	return parts[1];
}

const out = [];
const line = (s = '') => out.push(s);

// --- Übersicht -----------------------------------------------------------------------
let testDetail = '';
if (vitest) {
	const failedFiles = vitest.testResults.filter((f) => f.status !== 'passed').length;
	const duration = Math.max(...vitest.testResults.map((f) => f.endTime)) - vitest.startTime;
	testDetail =
		`${vitest.numPassedTests}/${vitest.numTotalTests} Tests bestanden in ` +
		`${vitest.testResults.length} Dateien` +
		(failedFiles ? `, ${failedFiles} ${failedFiles === 1 ? 'Datei' : 'Dateien'} mit Fehlern` : '') +
		(vitest.numPendingTests ? `, ${vitest.numPendingTests} übersprungen` : '') +
		`, ${seconds(duration)}`;
}

/** Abdeckung über alle Dateien, deren Pfad auf `pattern` passt. */
function coverageOf(pattern) {
	if (!coverage) return null;
	const sum = {};
	for (const [file, metrics] of Object.entries(coverage)) {
		if (file === 'total' || !pattern.test(rel(file))) continue;
		for (const key of ['lines', 'branches', 'functions', 'statements']) {
			sum[key] ??= { covered: 0, total: 0 };
			sum[key].covered += metrics[key].covered;
			sum[key].total += metrics[key].total;
		}
	}
	if (!sum.lines) return null;
	const p = (k) => (sum[k].total ? (100 * sum[k].covered) / sum[k].total : 100);
	return { lines: p('lines'), branches: p('branches'), functions: p('functions') };
}

const server = coverageOf(/^src\/lib\/server\//);
const pure = coverageOf(/^src\/lib\/(calendar|chores|meals|score)\//);
// Mindestwerte wie in vite.config.ts (Zeilen); maßgeblich bleibt Vitest selbst.
const coverageOk = server && pure ? server.lines >= 85 && pure.lines >= 90 : null;
let coverageDetail = '';
if (server) {
	coverageDetail = `Fachlogik ${pct(server.lines)} Zeilen, ${pct(server.branches)} Zweige`;
	if (coverage?.total) coverageDetail += ` · gesamt ${pct(coverage.total.lines.pct)} Zeilen`;
}

let smokeDetail = '';
if (smoke) {
	const ok = smoke.results.filter((r) => r.ok).length;
	smokeDetail = `${ok}/${smoke.results.length} Prüfungen bestanden`;
}

line('## Qualitätsbericht');
line();
line('| Prüfung | Ergebnis | Details |');
line('| --- | :---: | --- |');
line(`| Geheimnisse im Repository | ${icon(outcome('SECRETS'))} | |`);
line(`| Sicherheitslücken in Abhängigkeiten (npm audit) | ${icon(outcome('AUDIT'))} | |`);
line(`| Formatierung und Lint (Prettier, ESLint) | ${icon(outcome('LINT'))} | |`);
line(`| Typprüfung (svelte-check, Service Worker) | ${icon(outcome('CHECK'))} | |`);
line(`| Unit- und Modultests (Vitest) | ${icon(outcome('TEST'))} | ${testDetail} |`);
line(
	`| Testabdeckung (Mindestwerte) | ${coverageOk === null ? '–' : coverageOk ? '✅' : '❌'} | ${coverageDetail} |`
);
line(`| Produktions-Build | ${icon(outcome('BUILD'))} | |`);
line(`| Smoke-Test gegen den Build | ${icon(outcome('SMOKE'))} | ${smokeDetail} |`);
line();
line('Docker-Image (arm64, amd64): eigener Job, Ergebnis in dessen Zusammenfassung.');
line();

// --- Fehlgeschlagene Tests -----------------------------------------------------------
if (vitest) {
	const failed = vitest.testResults.flatMap((f) =>
		f.assertionResults
			.filter((t) => t.status === 'failed')
			.map((t) => ({ file: rel(f.name), test: t }))
	);
	// Dateien, die gar nicht laufen (z. B. Syntaxfehler), haben keine assertionResults.
	const brokenFiles = vitest.testResults.filter(
		(f) => f.status === 'failed' && f.assertionResults.every((t) => t.status !== 'failed')
	);
	if (failed.length || brokenFiles.length) {
		line('### ❌ Fehlgeschlagene Tests');
		line();
		for (const { file, test } of failed) {
			const message = (test.failureMessages[0] ?? '').split('\n')[0];
			line(
				`- **${esc(test.fullName)}** – \`${file}${test.location ? `:${test.location.line}` : ''}\``
			);
			if (message) line(`  > ${esc(message.slice(0, 300))}`);
		}
		for (const f of brokenFiles) {
			line(`- **${rel(f.name)}** konnte nicht ausgeführt werden`);
			if (f.message) line(`  > ${esc(f.message.split('\n')[0].slice(0, 300))}`);
		}
		line();
	}
}

if (smoke?.results.some((r) => !r.ok)) {
	line('### ❌ Fehlgeschlagene Smoke-Prüfungen');
	line();
	for (const r of smoke.results.filter((x) => !x.ok)) {
		line(`- **${esc(r.group)}: ${esc(r.name)}** – ${esc(r.detail)}`);
	}
	line();
}

// --- Tests nach Bereich --------------------------------------------------------------
if (vitest) {
	const areas = new Map();
	for (const f of vitest.testResults) {
		const a = area(f.name);
		const entry = areas.get(a) ?? { files: 0, passed: 0, failed: 0, skipped: 0, ms: 0 };
		entry.files += 1;
		entry.ms += f.endTime - f.startTime;
		for (const t of f.assertionResults) {
			if (t.status === 'passed') entry.passed += 1;
			else if (t.status === 'failed') entry.failed += 1;
			else entry.skipped += 1;
		}
		areas.set(a, entry);
	}
	line('### Tests nach Bereich');
	line();
	line('| Bereich | Dateien | Tests | Bestanden | Fehlgeschlagen | Übersprungen | Dauer |');
	line('| --- | ---: | ---: | ---: | ---: | ---: | ---: |');
	for (const [name, e] of [...areas].sort(([a], [b]) => a.localeCompare(b, 'de'))) {
		const total = e.passed + e.failed + e.skipped;
		line(
			`| ${name} | ${e.files} | ${total} | ${e.passed} | ${e.failed ? `**${e.failed}**` : 0} | ${e.skipped} | ${seconds(e.ms)} |`
		);
	}
	line();
}

// --- Abdeckung -----------------------------------------------------------------------
if (coverage) {
	const rows = [
		['Fachlogik `src/lib/server`', /^src\/lib\/server\//, 85],
		[
			'Reine Logik `src/lib/{calendar,chores,meals,score}`',
			/^src\/lib\/(calendar|chores|meals|score)\//,
			90
		],
		['Offline-Einkauf im Browser `src/lib/shopping`', /^src\/lib\/shopping\//, null],
		[
			'Routen und Hooks `src/routes`, `hooks.server.ts`',
			/^src\/(routes\/|hooks\.server\.ts)/,
			null
		],
		['Gesamt', /^src\//, null]
	];
	line('### Testabdeckung');
	line();
	line('| Bereich | Zeilen | Zweige | Funktionen | Mindestwert Zeilen |');
	line('| --- | ---: | ---: | ---: | ---: |');
	for (const [label, pattern, min] of rows) {
		const c = coverageOf(pattern);
		if (!c) continue;
		const mark = min === null ? '–' : `${c.lines >= min ? '✅' : '❌'} ${min} %`;
		line(`| ${label} | ${pct(c.lines)} | ${pct(c.branches)} | ${pct(c.functions)} | ${mark} |`);
	}
	line();
	line('Routen, Hooks und Browser-Code prüft der Smoke-Test; dort gibt es keinen Mindestwert.');
	line();
}

// --- Smoke-Test im Detail ------------------------------------------------------------
if (smoke) {
	line('<details><summary>Smoke-Test: alle Prüfungen</summary>');
	line();
	line('| Gruppe | Prüfung | Ergebnis | Dauer |');
	line('| --- | --- | :---: | ---: |');
	for (const r of smoke.results) {
		const detail = r.detail ? ` (${esc(r.detail)})` : '';
		line(`| ${esc(r.group)} | ${esc(r.name)}${detail} | ${r.ok ? '✅' : '❌'} | ${r.ms} ms |`);
	}
	line();
	line('</details>');
	line();
}

// --- Alle Tests ----------------------------------------------------------------------
if (vitest) {
	line('<details><summary>Alle Unit- und Modultests</summary>');
	line();
	const files = [...vitest.testResults].sort((a, b) => rel(a.name).localeCompare(rel(b.name)));
	for (const f of files) {
		const passed = f.assertionResults.filter((t) => t.status === 'passed').length;
		line(`**\`${rel(f.name)}\`** – ${passed}/${f.assertionResults.length}`);
		line();
		for (const t of f.assertionResults) {
			const mark = t.status === 'passed' ? '✅' : t.status === 'failed' ? '❌' : '⏭️';
			line(`- ${mark} ${esc(t.fullName)}`);
		}
		line();
	}
	line('</details>');
	line();
}

const markdown = out.join('\n') + '\n';
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
else process.stdout.write(markdown);
