/**
 * Eigener XLSX-Schreiber (Issue #114, T-1): ein ZIP mit wenigen XML-Teilen. Nur Werte,
 * keine Formeln (E-15): Texte stehen immer als `inlineStr`, es gibt nie ein `<f>`-Element.
 * Deshalb wird `=HYPERLINK(…)` in einem Kommentar nie zur Formel (T-194).
 */
import { zip } from './zip.ts';

export type CellStyle =
	| 'text'
	| 'bold'
	| 'euro'
	| 'euroBold'
	| 'date'
	| 'int'
	| 'header'
	| 'section'
	| 'pct'
	| 'dateTime'
	| 'pct3';

export type Cell =
	| null
	| string
	| number
	| { text: string; style?: 'bold' | 'header' | 'section' }
	| { euro: number; bold?: boolean }
	| { date: string }
	/** Ortszeit `YYYY-MM-DD HH:MM` (Europe/Berlin), Format „TT.MM.JJJJ hh:mm“. */
	| { dateTime: string }
	/**
	 * Anteil als Dezimalzahl (−0,032 = −3,2 %), Format „0.00%“; `precise` = „0.000%“ (Sollzins mit
	 * drei Nachkommastellen, Stufe 3).
	 */
	| { pct: number; precise?: boolean };

export interface Sheet {
	name: string;
	rows: Cell[][];
	/** Spaltenbreiten in Zeichen. */
	widths?: number[];
	/** Zahl der fixierten Kopfzeilen (Standard 1). */
	freezeRows?: number;
	/** Zahl der fixierten Spalten (Standard 0). */
	freezeCols?: number;
	/** Autofilter über die Kopfzeile und alle Zeilen (Standard ja). */
	filter?: boolean;
}

/** Stil-Index in `styles.xml` (Reihenfolge der `cellXfs`). */
const STYLE_INDEX: Record<CellStyle, number> = {
	text: 0,
	bold: 1,
	euro: 2,
	euroBold: 3,
	date: 4,
	int: 5,
	header: 6,
	section: 7,
	pct: 8,
	dateTime: 9,
	pct3: 10
};

// Erlaubt sind Tab, LF, CR und alles ab U+0020 außer den Nicht-Zeichen U+FFFE/U+FFFF.
// eslint-disable-next-line no-control-regex -- genau diese Steuerzeichen sollen weg
const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** Text sicher für XML: Steuerzeichen entfernen, `& < > " '` maskieren. */
export function escapeXml(value: string): string {
	return value
		.replace(INVALID_XML, '')
		.replace(LONE_SURROGATE, '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

/** Spaltenbuchstaben: 0 → A, 25 → Z, 26 → AA. */
export function columnName(index: number): string {
	let name = '';
	for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
		name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
	}
	return name;
}

/**
 * Blattnamen für Excel: höchstens 31 Zeichen, ohne `[]:*?/\`, nicht leer und eindeutig
 * (ohne Beachtung der Groß-/Kleinschreibung).
 */
export function sheetNames(names: string[]): string[] {
	const used = new Set<string>();
	return names.map((raw) => {
		const base =
			raw
				.replace(/[[\]:*?/\\]/g, ' ')
				.replace(INVALID_XML, '')
				.replace(/^'+|'+$/g, '')
				.replace(/\s+/g, ' ')
				.trim()
				.slice(0, 31)
				.replace(LONE_SURROGATE, '')
				.trim() || 'Blatt';
		let name = base;
		for (let i = 2; used.has(name.toLowerCase()); i++) {
			const suffix = ` (${i})`;
			name =
				base
					.slice(0, 31 - suffix.length)
					.replace(LONE_SURROGATE, '')
					.trimEnd() + suffix;
		}
		used.add(name.toLowerCase());
		return name;
	});
}

/** Cent → Dezimalzahl als Text, exakt („1234.56“, „-0.05“). */
export function centsToDecimal(cents: number): string {
	const abs = Math.abs(cents);
	const text = `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
	return cents < 0 ? `-${text}` : text;
}

/** `YYYY-MM-DD` → Excel-Seriennummer (Tage seit 30.12.1899). */
export function dateSerial(date: string): number {
	const [y, m, d] = date.split('-').map(Number);
	return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000);
}

function cellXml(cell: Cell, ref: string): string {
	if (cell === null || cell === '') return '';
	const text = (value: string, style: CellStyle) =>
		`<c r="${ref}" t="inlineStr"${style === 'text' ? '' : ` s="${STYLE_INDEX[style]}"`}><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
	const number = (value: string, style: CellStyle) =>
		`<c r="${ref}"${style === 'text' ? '' : ` s="${STYLE_INDEX[style]}"`}><v>${value}</v></c>`;
	if (typeof cell === 'string') return text(cell, 'text');
	if (typeof cell === 'number') return Number.isFinite(cell) ? number(String(cell), 'int') : '';
	if ('text' in cell) return text(cell.text, cell.style ?? 'text');
	if ('euro' in cell) return number(centsToDecimal(cell.euro), cell.bold ? 'euroBold' : 'euro');
	if ('pct' in cell) {
		return Number.isFinite(cell.pct) ? number(String(cell.pct), cell.precise ? 'pct3' : 'pct') : '';
	}
	if ('dateTime' in cell) {
		const [date, time] = cell.dateTime.split(' ');
		const [h, m] = (time ?? '00:00').split(':').map(Number);
		// Bruchteil des Tages auf 10 Stellen: genau genug für Minuten, ohne lange Binärreste.
		const serial = dateSerial(date) + Math.round(((h * 60 + m) / 1440) * 1e10) / 1e10;
		return number(String(serial), 'dateTime');
	}
	return number(String(dateSerial(cell.date)), 'date');
}

function sheetXml(sheet: Sheet): string {
	const freezeRows = sheet.freezeRows ?? 1;
	const freezeCols = sheet.freezeCols ?? 0;
	const width = sheetWidth(sheet);
	const topLeft = `${columnName(freezeCols)}${freezeRows + 1}`;
	const pane =
		freezeRows || freezeCols
			? `<pane${freezeCols ? ` xSplit="${freezeCols}"` : ''}${freezeRows ? ` ySplit="${freezeRows}"` : ''} topLeftCell="${topLeft}" activePane="${freezeRows && freezeCols ? 'bottomRight' : freezeRows ? 'bottomLeft' : 'topRight'}" state="frozen"/>`
			: '';
	const cols = sheet.widths?.length
		? `<cols>${sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
		: '';
	const rows = sheet.rows
		.map((row, r) => {
			const cells = row.map((cell, c) => cellXml(cell, `${columnName(c)}${r + 1}`)).join('');
			return `<row r="${r + 1}">${cells}</row>`;
		})
		.join('');
	const filter =
		sheet.filter !== false && sheet.rows.length > 0
			? `<autoFilter ref="${filterRef(sheet, width)}"/>`
			: '';
	return (
		'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
		'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
		`<sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews>` +
		'<sheetFormatPr defaultRowHeight="15"/>' +
		cols +
		`<sheetData>${rows}</sheetData>` +
		filter +
		'</worksheet>'
	);
}

function sheetWidth(sheet: Sheet): number {
	return Math.max(1, ...sheet.rows.map((r) => r.length), sheet.widths?.length ?? 0);
}

/** `A1:H20` → `$A$1:$H$20`. */
function absolute(ref: string): string {
	return ref.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2');
}

function filterRef(sheet: Sheet, width: number): string {
	return `A1:${columnName(width - 1)}${Math.max(1, sheet.rows.length)}`;
}

const STYLES =
	'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
	'<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
	'<numFmts count="4"><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;;\\-#,##0.00\\ &quot;€&quot;"/><numFmt numFmtId="165" formatCode="DD.MM.YYYY"/><numFmt numFmtId="166" formatCode="DD.MM.YYYY\\ hh:mm"/><numFmt numFmtId="167" formatCode="0.000%"/></numFmts>' +
	'<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
	'<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
	'<fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/><bgColor indexed="64"/></patternFill></fill>' +
	'<fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/><bgColor indexed="64"/></patternFill></fill></fills>' +
	'<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
	'<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
	// Alle Text-Stile (0, 1, 6, 7) mit quotePrefix: Texte wie „=1+1“ bleiben auch beim
	// späteren Bearbeiten in Excel Text – auch Kopfzellen wie Kontonamen (Review K-c).
	'<cellXfs count="11">' +
	'<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" quotePrefix="1"/>' +
	'<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" quotePrefix="1"/>' +
	'<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
	'<xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>' +
	'<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
	'<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
	'<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" quotePrefix="1"/>' +
	'<xf numFmtId="0" fontId="1" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" quotePrefix="1"/>' +
	'<xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
	'<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
	'<xf numFmtId="167" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
	'</cellXfs>' +
	'<cellStyles count="1"><cellStyle name="Standard" xfId="0" builtinId="0"/></cellStyles>' +
	'</styleSheet>';

/** Arbeitsmappe als `.xlsx`-Datei. */
export function writeXlsx(sheets: Sheet[]): Buffer {
	const list = sheets.length ? sheets : [{ name: 'Leer', rows: [] }];
	const names = sheetNames(list.map((s) => s.name));
	const xml = (s: string) => Buffer.from(s, 'utf8');
	const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
	const defined = list
		.map((s, i) =>
			s.filter !== false && s.rows.length > 0
				? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${escapeXml(names[i].replace(/'/g, "''"))}'!${absolute(filterRef(s, sheetWidth(s)))}</definedName>`
				: ''
		)
		.join('');
	const workbook =
		head +
		'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
		'<bookViews><workbookView/></bookViews><sheets>' +
		names
			.map((n, i) => `<sheet name="${escapeXml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
			.join('') +
		'</sheets>' +
		(defined ? `<definedNames>${defined}</definedNames>` : '') +
		'</workbook>';
	const workbookRels =
		head +
		'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
		list
			.map(
				(_, i) =>
					`<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
			)
			.join('') +
		`<Relationship Id="rId${list.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
		'</Relationships>';
	const contentTypes =
		head +
		'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
		'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
		'<Default Extension="xml" ContentType="application/xml"/>' +
		'<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
		'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
		list
			.map(
				(_, i) =>
					`<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
			)
			.join('') +
		'</Types>';
	const rootRels =
		head +
		'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
		'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
		'</Relationships>';
	return zip([
		{ name: '[Content_Types].xml', data: xml(contentTypes) },
		{ name: '_rels/.rels', data: xml(rootRels) },
		{ name: 'xl/workbook.xml', data: xml(workbook) },
		{ name: 'xl/_rels/workbook.xml.rels', data: xml(workbookRels) },
		{ name: 'xl/styles.xml', data: xml(STYLES) },
		...list.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: xml(sheetXml(s)) }))
	]);
}
