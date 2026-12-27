import { beforeEach, describe, expect, it } from 'vitest';
import { inflateRawSync } from 'node:zlib';
import { person } from '../db/schema.ts';
import { createTestDb } from '../db/test-db.ts';
import type { Db } from '../auth/db-type.ts';
import { listAudit } from './audit.ts';
import { exportAllowed, exportFinance, exportSheets, loadExportData } from './export.ts';
import { seedFinanceFixture, seedSavingsFixture } from './fixture.ts';
import { listAccounts, setAccountArchived } from './accounts.ts';
import { createVersion, listAllItems } from './plans.ts';
import {
	centsToDecimal,
	columnName,
	dateSerial,
	escapeXml,
	sheetNames,
	writeXlsx,
	type Sheet
} from './xlsx/xlsx.ts';
import { unzip, zip } from './xlsx/zip.ts';

const NOW = new Date('2026-12-18T10:00:00Z');
const files = (data: Buffer) => unzip(data, (b) => inflateRawSync(b));
const text = (data: Buffer, name: string) => files(data).get(name)!.toString('utf8');

/** Sehr einfache XML-Prüfung: Tags paarweise geschlossen, keine rohen `&` und `<`. */
function wellFormed(xml: string): boolean {
	const body = xml.replace(/^<\?xml[^>]*\?>\s*/, '');
	if (/&(?!(amp|lt|gt|quot|apos);)/.test(body)) return false;
	const stack: string[] = [];
	for (const m of body.matchAll(/<(\/?)([A-Za-z_:][\w:.-]*)([^<>]*?)(\/?)>|<|>/g)) {
		if (!m[2]) return false;
		if (m[4]) continue;
		if (m[1]) {
			if (stack.pop() !== m[2]) return false;
		} else stack.push(m[2]);
	}
	return stack.length === 0;
}

describe('ZIP und XLSX (T-190 bis T-195)', () => {
	const sheet = (rows: Sheet['rows'], extra: Partial<Sheet> = {}): Sheet => ({
		name: 'Test',
		rows,
		...extra
	});

	it('T-190: entpackbar, CRC stimmt, alle Pflichtteile vorhanden', () => {
		const data = writeXlsx([sheet([['a', 1]])]);
		expect(data.subarray(0, 2).toString()).toBe('PK');
		expect([...files(data).keys()]).toEqual([
			'[Content_Types].xml',
			'_rels/.rels',
			'xl/workbook.xml',
			'xl/_rels/workbook.xml.rels',
			'xl/styles.xml',
			'xl/worksheets/sheet1.xml'
		]);
		for (const [name, content] of files(data))
			expect(wellFormed(content.toString()), name).toBe(true);
	});

	it('erkennt eine kaputte Prüfsumme und Dateien, die kein ZIP sind', () => {
		const data = zip([{ name: 'a.txt', data: Buffer.from('hallo') }]);
		const broken = Buffer.from(data);
		broken.writeUInt32LE(0, broken.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 16);
		expect(() => files(broken)).toThrow('CRC');
		expect(() => files(Buffer.from('kein zip'))).toThrow('kein ZIP');
		const dir = Buffer.from(data);
		dir.writeUInt32LE(0, dir.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])));
		expect(() => files(dir)).toThrow('Verzeichnis');
	});

	it('T-191: gleiche Daten ergeben eine bytegleiche Datei', () => {
		const rows = [['Strom', { euro: -19000 }]] as Sheet['rows'];
		expect(writeXlsx([sheet(rows)]).equals(writeXlsx([sheet(rows)]))).toBe(true);
	});

	it('T-192: Beträge als Zahl mit Euro-Format, Daten als Seriennummer, Texte als inlineStr', () => {
		const xml = text(
			writeXlsx([
				sheet([
					[
						{ euro: 123456 },
						{ euro: -5, bold: true },
						{ date: '2026-12-18' },
						'Text',
						7,
						{ text: 'Kopf', style: 'header' },
						{ dateTime: '2026-12-18 18:00' }
					]
				])
			]),
			'xl/worksheets/sheet1.xml'
		);
		expect(xml).toContain('<c r="A1" s="2"><v>1234.56</v></c>');
		expect(xml).toContain('<c r="B1" s="3"><v>-0.05</v></c>');
		expect(xml).toContain(`<c r="C1" s="4"><v>${dateSerial('2026-12-18')}</v></c>`);
		expect(xml).toContain('<c r="D1" t="inlineStr"><is><t xml:space="preserve">Text</t></is></c>');
		expect(xml).toContain('<c r="E1" s="5"><v>7</v></c>');
		expect(xml).toContain('<c r="F1" t="inlineStr" s="6">');
		// Datum mit Uhrzeit: Bruchteil des Tages (18:00 = 0,75), Stil 9 (F-K8).
		expect(xml).toContain(`<c r="G1" s="9"><v>${dateSerial('2026-12-18') + 0.75}</v></c>`);
		expect(dateSerial('1900-03-01')).toBe(61);
		expect(dateSerial('2026-12-18')).toBe(46374);
		expect(centsToDecimal(0)).toBe('0.00');
		expect(centsToDecimal(-123456)).toBe('-1234.56');
	});

	it('T-193: Sonderzeichen, Emoji, Umlaute, Zeilenumbruch → gültiges XML, Steuerzeichen entfernt', () => {
		const nasty = `& < > " ' 😀 Größe\nzweite Zeile\u0001￿\uD800`;
		const xml = text(writeXlsx([sheet([[nasty]])]), 'xl/worksheets/sheet1.xml');
		expect(wellFormed(xml)).toBe(true);
		expect(xml).toContain('&amp; &lt; &gt; &quot; &apos; 😀 Größe\nzweite Zeile</t>');
		expect(escapeXml('a\u0001\u0008\tb\rc')).toBe('a\tb\rc');
	});

	it('T-194: Formel-Injektion: Texte bleiben Text, nirgends ein <f>', () => {
		const attacks = ['=HYPERLINK("http://x","y")', '+1', '-1', '@SUM(A1)', '=1+1'];
		const data = writeXlsx([sheet(attacks.map((a) => [a]))]);
		for (const [, content] of files(data)) expect(content.toString()).not.toMatch(/<f[ >]/);
		const xml = text(data, 'xl/worksheets/sheet1.xml');
		expect(xml).toContain(
			't="inlineStr"><is><t xml:space="preserve">=HYPERLINK(&quot;http://x&quot;,&quot;y&quot;)</t>'
		);
	});

	it('K-c: alle Text-Stile tragen quotePrefix, auch Kopfzellen; Zahlen nicht', () => {
		const data = writeXlsx([
			sheet([
				[{ text: '=1+1', style: 'header' }, '+1', { text: '-5', style: 'bold' }, { euro: 100 }]
			])
		]);
		const xml = text(data, 'xl/worksheets/sheet1.xml');
		expect(xml).toContain('<c r="A1" t="inlineStr" s="6">');
		expect(xml).toContain('<c r="B1" t="inlineStr"><is>');
		const styles = text(data, 'xl/styles.xml');
		const xfs = [...styles.split('<cellXfs')[1].matchAll(/<xf [^>]*>/g)].map((m) => m[0]);
		expect(xfs).toHaveLength(11);
		for (const i of [0, 1, 6, 7]) expect(xfs[i]).toContain('quotePrefix="1"');
		for (const i of [2, 3, 4, 5, 8, 9, 10]) expect(xfs[i]).not.toContain('quotePrefix');
	});

	it('S-K4: Blattnamen enthalten nach dem Kürzen keine halben Emoji', () => {
		const emoji = 'x'.repeat(30) + '😀';
		const [a, b] = sheetNames([emoji, emoji]);
		expect(a).toBe('x'.repeat(30));
		expect(b).toBe(`${'x'.repeat(27)} (2)`);
		const long = 'x'.repeat(26) + '😀' + 'y';
		const names = sheetNames([long, long]);
		for (const n of names)
			expect(n).not.toMatch(
				/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/
			);
		expect(names[1]).toBe(`${'x'.repeat(26)} (2)`);
	});

	it('T-195: Blattnamen gekürzt, bereinigt und eindeutig', () => {
		expect(
			sheetNames([
				'Plan 2026',
				'plan 2026',
				'a/b:c?d*[e]\\f',
				'x'.repeat(40),
				'x'.repeat(40),
				'',
				"'Zitat'"
			])
		).toEqual([
			'Plan 2026',
			'plan 2026 (2)',
			'a b c d e f',
			'x'.repeat(31),
			`${'x'.repeat(27)} (2)`,
			'Blatt',
			'Zitat'
		]);
		const wb = text(
			writeXlsx([sheet([['a']], { name: 'Plan 2026' }), sheet([['a']], { name: 'Plan 2026' })]),
			'xl/workbook.xml'
		);
		expect(wb).toContain('<sheet name="Plan 2026 (2)" sheetId="2" r:id="rId2"/>');
		expect(wb).toContain(
			`<definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'Plan 2026'!$A$1:$A$1</definedName>`
		);
	});

	it('fixiert Kopfzeile und erste Spalte, setzt Spaltenbreiten und Filter nur wenn gewünscht', () => {
		const xml = text(
			writeXlsx([
				sheet(
					[
						['a', 'b'],
						['c', 'd']
					],
					{ freezeRows: 1, freezeCols: 1, widths: [30, 12], filter: false }
				)
			]),
			'xl/worksheets/sheet1.xml'
		);
		expect(xml).toContain(
			'<pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/>'
		);
		expect(xml).toContain('<col min="1" max="1" width="30" customWidth="1"/>');
		expect(xml).not.toContain('autoFilter');
		const plain = text(
			writeXlsx([sheet([['a', 'b']], { freezeRows: 0 })]),
			'xl/worksheets/sheet1.xml'
		);
		expect(plain).not.toContain('<pane');
		expect(plain).toContain('<autoFilter ref="A1:B1"/>');
		const cols = text(
			writeXlsx([sheet([['a']], { freezeRows: 0, freezeCols: 2 })]),
			'xl/worksheets/sheet1.xml'
		);
		expect(cols).toContain('activePane="topRight"');
		expect(columnName(0) + columnName(25) + columnName(26) + columnName(701)).toBe('AZAAZZ');
	});

	it('T-198: leere Arbeitsmappe ist gültig', () => {
		const data = writeXlsx([]);
		expect(text(data, 'xl/workbook.xml')).toContain('<sheet name="Leer"');
		expect(
			text(writeXlsx([sheet([[null, '', Number.NaN]])]), 'xl/worksheets/sheet1.xml')
		).toContain('<row r="1"></row>');
	});
});

describe('Export der Finanzen (US-8, T-196 bis T-199)', () => {
	let db: Db;
	let anna: { id: string; name: string };
	beforeEach(() => {
		db = createTestDb();
		anna = db
			.insert(person)
			.values({ name: 'Anna', kuerzel: 'A', farbe: '#2563eb', pinHash: 'x', role: 'parent' })
			.returning({ id: person.id, name: person.name })
			.get();
	});

	it('T-198: leere Datenbank → gültige Datei mit Kopfzeilen', () => {
		const { filename, data } = exportFinance(db, anna, new Map(), NOW);
		expect(filename).toBe('Familienfinanzen-2026-12-18.xlsx');
		const all = files(data);
		expect(all.size).toBe(5 + 11);
		expect(text(data, 'xl/worksheets/sheet2.xml')).toContain('Beschreibung');
	});

	it('protokolliert den Export ohne Beträge', () => {
		exportFinance(db, anna, new Map(), NOW);
		expect(listAudit(db)[0]).toMatchObject({
			action: 'export',
			personName: 'Anna',
			label: 'Finanzen als Excel exportiert'
		});
	});

	describe('mit Beispieldaten', () => {
		beforeEach(() => {
			seedFinanceFixture(db, anna, new Map([['Anna', anna.id]]));
		});

		it('T-199: Blatt „Plan 2026“ im Aufbau der Tabelle mit Kaskade und „Gesamt“', () => {
			const sheets = exportSheets(loadExportData(db, new Map([[anna.id, 'Anna']]), NOW));
			expect(sheets.map((s) => s.name)).toEqual([
				'Übersicht',
				'Verträge und Vollmachten',
				'Konten',
				'Kategorien',
				'Plan 2027',
				'Plan 2026',
				'Liquidität',
				'Geldflüsse',
				'Posten',
				'Kontostände',
				'Stände',
				'Sparpläne',
				'Protokoll'
			]);
			const plan = sheets.find((s) => s.name === 'Plan 2026')!;
			const header = plan.rows[0].map((c) =>
				c && typeof c === 'object' && 'text' in c ? c.text : c
			);
			expect(header.slice(0, 9)).toEqual([
				'Posten',
				'pro Jahr',
				'Hauptgiro',
				'Gemeinschaft',
				'Fixkosten',
				'Tagesgeld',
				'ETF-Depot',
				'Giro Tom',
				'Giro Mia'
			]);
			const find = (label: string) =>
				plan.rows.find((r) => {
					const c = r[0];
					return (
						(typeof c === 'string'
							? c
							: c && typeof c === 'object' && 'text' in c
								? c.text
								: '') === label
					);
				})!;
			const euros = (r: (typeof plan.rows)[number]) =>
				r.slice(2, 9).map((c) => (c && typeof c === 'object' && 'euro' in c ? c.euro : null));
			expect(euros(find('Einnahmen'))).toEqual([608800, null, null, null, null, null, null]);
			expect(euros(find('Laufende Kosten'))).toEqual([
				-373000,
				285000,
				88000,
				null,
				null,
				null,
				null
			]);
			expect(euros(find('Nach Sparen'))[0]).toBe(133300);
			expect(euros(find('Frei verfügbar'))[0]).toBe(97500);
			expect(euros(find('Gesamt'))).toEqual([97500, 833, -245, 55000, 47500, 3000, 2000]);
			expect(euros(find('Kinder'))).toEqual([-9500, -19500, -8800, null, null, 3000, 2000]);
			const summe = find('Summe Haus');
			expect(summe[9]).toEqual({ euro: 211992, bold: true });
			expect(find('Schornsteinfeger')[1]).toEqual({ euro: 9500 });
		});

		it('Blatt „Verträge und Vollmachten“: Posten mit Vertragsdaten, darunter aktive Konten (#185)', () => {
			const etf = listAccounts(db).find((a) => a.name === 'ETF-Depot')!;
			setAccountArchived(db, etf.id, true, anna, NOW);
			// Kopie für 2028: Dieselben Verträge dürfen nicht doppelt erscheinen.
			const { version } = loadExportData(db, new Map(), NOW).views.find(
				(v) => v.version.name === '2026'
			)!;
			const copy = createVersion(
				db,
				{ name: '2028', validFrom: '2028-01', copyFrom: version.id },
				anna,
				NOW
			);
			expect(copy.ok).toBe(true);
			const sheet = exportSheets(loadExportData(db, new Map([[anna.id, 'Anna']]), NOW)).find(
				(s) => s.name === 'Verträge und Vollmachten'
			)!;
			const gap = sheet.rows.findIndex((r) => r.length === 0);
			const contracts = sheet.rows.slice(1, gap);
			expect(contracts.find((r) => r[0] === 'Strom')).toEqual([
				'Strom',
				'Stadtwerke Musterstadt',
				'4711-0815',
				'Haus',
				{ euro: 19000 },
				'Monat',
				'Fixkosten',
				'',
				'',
				''
			]);
			expect(contracts.map((r) => r[0])).toEqual(['Wohngebäudeversicherung', 'Strom']);
			const accounts = sheet.rows.slice(gap + 2);
			expect(accounts.map((r) => r[0])).not.toContain('ETF-Depot');
			expect(accounts.find((r) => r[0] === 'Gemeinschaft')).toEqual([
				'Gemeinschaft',
				'Beispielbank',
				'Oma Inge',
				'gemeinsam',
				'Girokonto'
			]);
		});

		it('Blatt „Verträge und Vollmachten“ lässt abgeschlossene Versionen weg (#185)', () => {
			const later = new Date('2028-06-15T10:00:00Z');
			const data = loadExportData(db, new Map(), later);
			expect(data.views.find((v) => v.version.name === '2026')!.version.state.status).toBe('past');
			const only2026 = { ...data, views: data.views.filter((v) => v.version.name === '2026') };
			const sheet = exportSheets(only2026).find((s) => s.name === 'Verträge und Vollmachten')!;
			expect(sheet.rows[1]).toEqual([]);
		});

		it('T-199: Blatt „Liquidität“ mit den Ständen aus dem Verlauf', () => {
			const sheets = exportSheets(loadExportData(db, new Map(), NOW));
			const liq = sheets.find((s) => s.name === 'Liquidität')!;
			const balances = liq.rows
				.filter((r) => r[0] === '2026' && r[5])
				.map((r) => (r[5] as { euro: number }).euro);
			expect(balances).toEqual([120000, 462000, 89000, 140800, 65800, 228300, 221300, 217500]);
			expect(liq.rows.some((r) => r[6] === 'unter dem Puffer')).toBe(true);
		});

		it('T-196/T-197: jedes Konto und jeder Posten kommt genau einmal vor, Summen aus derselben Rechnung', () => {
			const { data } = exportFinance(db, anna, new Map(), NOW);
			const all = files(data);
			const workbook = all.get('xl/workbook.xml')!.toString();
			const sheetFile = (name: string) => {
				const i = [...workbook.matchAll(/<sheet name="([^"]+)"/g)].findIndex((m) => m[1] === name);
				return all.get(`xl/worksheets/sheet${i + 1}.xml`)!.toString();
			};
			const posten = sheetFile('Posten');
			const items = listAllItems(db);
			expect((posten.match(/<row /g) ?? []).length - 1).toBe(items.length);
			for (const item of items) expect(posten).toContain(`>${escapeXml(item.name)}</t>`);
			const konten = sheetFile('Konten');
			expect((konten.match(/<row /g) ?? []).length - 1).toBe(7);
			expect(sheetFile('Übersicht')).toContain('<v>975.00</v>');
			for (const [, content] of all) expect(wellFormed(content.toString())).toBe(true);
			expect(sheetFile('Geldflüsse')).toContain('Taschengeld');
		});

		it('T-251: Export bleibt schnell (Grenze gegen Ausreißer)', () => {
			const start = performance.now();
			exportFinance(db, anna, new Map(), NOW);
			expect(performance.now() - start).toBeLessThan(500);
		});
	});

	describe('mit zwei Gehaltskonten (E-21)', () => {
		beforeEach(() => {
			seedFinanceFixture(db, anna, new Map(), NOW, { secondMain: true });
		});

		it('Blatt „Plan 2026“: Spalte „Hauptkonten“, Zwischenstände je Hauptkonto, Spalten summieren sich', () => {
			const sheets = exportSheets(loadExportData(db, new Map(), NOW));
			const plan = sheets.find((s) => s.name === 'Plan 2026')!;
			const label = (c: (typeof plan.rows)[number][number]) =>
				typeof c === 'string' ? c : c && typeof c === 'object' && 'text' in c ? c.text : '';
			expect(plan.rows[0].slice(0, 5).map(label)).toEqual([
				'Posten',
				'pro Jahr',
				'Hauptkonten',
				'Hauptgiro',
				'Giro Ben'
			]);
			expect(plan.rows.every((r) => r.length <= plan.rows[0].length)).toBe(true);
			expect(plan.widths).toHaveLength(plan.rows[0].length);
			const find = (text: string) => plan.rows.find((r) => label(r[0]) === text)!;
			const euros = (r: (typeof plan.rows)[number]) =>
				r.slice(2, 5).map((c) => (c && typeof c === 'object' && 'euro' in c ? c.euro : null));
			expect(label(plan.rows[1][0])).toContain('Hauptkonten: Hauptgiro + Giro Ben');
			expect(euros(find('Einnahmen'))).toEqual([608800, 543800, 65000]);
			expect(euros(find('Nach Sparen'))).toEqual([133300, 68300, 65000]);
			expect(euros(find('Frei verfügbar'))).toEqual([97500, 32500, 65000]);
			expect(euros(find('Gesamt'))).toEqual([97500, 32500, 65000]);
			// Blocksumme ohne den internen Haushaltsbeitrag (E-21).
			const sums = plan.rows[0].findIndex((c) => label(c) === 'Blocksumme');
			expect(find('Summe Einnahmen')[sums]).toEqual({ euro: 608800, bold: true });
			const overview = sheets.find((s) => s.name === 'Übersicht')!;
			expect(overview.rows[0].slice(7).map(label)).toEqual([
				'Frei verfügbar',
				'Frei Hauptgiro',
				'Frei Giro Ben'
			]);
			expect(overview.rows[2].slice(7)).toEqual([
				{ euro: 97500 },
				{ euro: 32500 },
				{ euro: 65000 }
			]);
		});
	});
});

describe('Export nur aus der App (S-K5)', () => {
	it.each([
		[null, true],
		['same-origin', true],
		['none', true],
		['same-site', false],
		['cross-site', false]
	])('Sec-Fetch-Site %s → %s', (site, allowed) => {
		const headers = new Headers(site === null ? {} : { 'sec-fetch-site': site });
		expect(exportAllowed(headers)).toBe(allowed);
	});
});

describe('Export Stufe 2: Monatsstände und Sparpläne (US-19)', () => {
	let db: Db;
	let anna: { id: string; name: string };
	beforeEach(() => {
		db = createTestDb();
		anna = db
			.insert(person)
			.values({ name: 'Anna', kuerzel: 'A', farbe: '#2563eb', pinHash: 'x', role: 'parent' })
			.returning({ id: person.id, name: person.name })
			.get();
		const seeded = seedFinanceFixture(db, anna, new Map([['Anna', anna.id]]));
		seedSavingsFixture(db, anna, seeded);
	});
	const plain = (c: unknown) => (c && typeof c === 'object' && 'text' in c ? c.text : c);

	it('Kontostände als Matrix Monat × Konto, Lücke leer statt 0', () => {
		const sheets = exportSheets(loadExportData(db, new Map(), NOW));
		const matrix = sheets.find((s) => s.name === 'Kontostände')!;
		expect(matrix.rows[0].map(plain)).toEqual([
			'Monatsende',
			'Hauptgiro',
			'Tagesgeld',
			'ETF-Depot'
		]);
		expect(matrix.rows[1]).toEqual([
			{ date: '2026-11-30' },
			{ euro: 498000 },
			{ euro: 1695000 },
			{ euro: 2214000 }
		]);
		const august = matrix.rows.find(
			(r) => r[0] && typeof r[0] === 'object' && 'date' in r[0] && r[0].date === '2026-08-31'
		)!;
		expect(august[3]).toBeNull();
		expect(matrix.rows).toHaveLength(1 + 23);
	});

	it('Stände mit Soll, Abweichung und Kommentar als eigener Spalte (T-270)', () => {
		const sheets = exportSheets(loadExportData(db, new Map(), NOW));
		const list = sheets.find((s) => s.name === 'Stände')!;
		expect(list.rows).toHaveLength(1 + 22 + 11 + 2);
		const nov = list.rows.find(
			(r) =>
				r[0] === 'ETF-Depot' &&
				typeof r[1] === 'object' &&
				r[1] !== null &&
				'date' in r[1] &&
				r[1].date === '2026-11-30'
		)!;
		expect(nov.slice(2, 9)).toEqual([
			{ euro: 2214000 },
			{ euro: 40000 },
			{ euro: 42000 },
			{ euro: 2000 },
			{ euro: 2287865 },
			{ euro: -73865 },
			{ pct: -0.032 }
		]);
		expect(list.rows.some((r) => r[9] === 'Waschmaschine bezahlt')).toBe(true);
		expect(nov[10]).toBe('Anna');
		// Echtes Datum mit Uhrzeit (Ortszeit Berlin), nicht Text (F-K8).
		const changed = nov[11] as { dateTime: string };
		expect(changed.dateTime).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
	});

	it('Sparpläne mit Abschnitten, Rendite als Prozent und Soll/Ist im letzten Monat', () => {
		const sheets = exportSheets(loadExportData(db, new Map(), NOW));
		const plans = sheets.find((s) => s.name === 'Sparpläne')!;
		expect(plans.rows.slice(1).map((r) => [r[0], r[1], r[2]])).toEqual([
			['Tagesgeld', { date: '2025-01-01' }, { euro: 800000 }],
			['Tagesgeld', { date: '2026-07-01' }, 'läuft weiter'],
			['ETF-Depot', { date: '2025-01-01' }, { euro: 1200000 }]
		]);
		expect(plans.rows[3].slice(5)).toEqual([
			{ pct: 0.05 },
			{ euro: 3000000 },
			{ date: '2028-12-31' },
			{ euro: 2287865 },
			{ euro: 2214000 }
		]);
	});

	it('Liquidität beginnt mit dem Startstand aus dem Monatsstand', () => {
		const sheets = exportSheets(loadExportData(db, new Map(), NOW));
		const liquidity = sheets.find((s) => s.name === 'Liquidität')!;
		const start = liquidity.rows.find((r) => r[0] === '2026' && r[3] === 'Startstand')!;
		expect(start[5]).toEqual({ euro: 156000 });
	});

	it('die Datei mit Prozentformat ist gültiges XML', () => {
		const { data } = exportFinance(db, anna, new Map(), NOW);
		for (const [name, content] of files(data)) {
			if (name.endsWith('.xml')) expect(wellFormed(content.toString('utf8'))).toBe(true);
		}
		expect(text(data, 'xl/styles.xml')).toContain('numFmtId="10"');
		expect(text(data, 'xl/styles.xml')).toContain('formatCode="DD.MM.YYYY\\ hh:mm"');
	});
});
