/**
 * Dateien der Anhänge auf der Platte (Issue #67): `<ordner>/<id>.<jpg|png|webp>`.
 * Im Container ist der Ordner `/data/anhaenge` (neben der Datenbank im Volume `/data`).
 *
 * Geschrieben wird erst in eine temporäre Datei, dann umbenannt – eine halbe Datei
 * bekommt so nie den endgültigen Namen. Die Zeile in der Datenbank entsteht erst danach.
 */
import { randomBytes } from 'node:crypto';
import { mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

export type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

const EXTENSIONS: Record<ImageMime, string> = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp'
};

/** Ordner der Anhänge neben der Datenbankdatei. */
export function attachmentsDirFor(databaseUrl: string): string {
	return join(dirname(resolve(databaseUrl)), 'anhaenge');
}

/**
 * Dateityp an den ersten Bytes erkennen (nicht am Namen oder am Typ, den der Browser
 * schickt). Erlaubt sind nur JPEG, PNG und WebP; alles andere ergibt null.
 */
export function sniffImage(bytes: Uint8Array): ImageMime | null {
	if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
		return 'image/jpeg';
	}
	const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
	if (bytes.length >= png.length && png.every((b, i) => bytes[i] === b)) return 'image/png';
	const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
	if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') {
		return 'image/webp';
	}
	return null;
}

export function fileName(id: string, mime: string): string {
	return `${id}.${EXTENSIONS[mime as ImageMime] ?? 'bin'}`;
}

/** Schreibt die Datei atomar (temporäre Datei, dann umbenennen). */
export async function writeAttachmentFile(
	dir: string,
	id: string,
	mime: ImageMime,
	bytes: Uint8Array
): Promise<void> {
	await mkdir(dir, { recursive: true, mode: 0o700 });
	const tmp = join(dir, `${id}.${randomBytes(6).toString('hex')}.tmp`);
	try {
		await writeFile(tmp, bytes, { mode: 0o600, flag: 'wx' });
		await rename(tmp, join(dir, fileName(id, mime)));
	} catch (err) {
		await rm(tmp, { force: true });
		throw err;
	}
}

export async function removeAttachmentFile(dir: string, id: string, mime: string): Promise<void> {
	await rm(join(dir, fileName(id, mime)), { force: true });
}

export interface StoredFile {
	name: string;
	/** ID aus dem Dateinamen; null bei fremden Dateien. */
	id: string | null;
	temporary: boolean;
	modifiedAt: Date;
}

const STORED_RE = /^([0-9a-f-]{36})\.(?:jpg|png|webp)$/;
const TEMP_RE = /^([0-9a-f-]{36})\.[0-9a-f]+\.tmp$/;

/** Alle Dateien im Ordner der Anhänge (leer, wenn es ihn noch nicht gibt). */
export async function listStoredFiles(dir: string): Promise<StoredFile[]> {
	let names: string[];
	try {
		names = await readdir(dir);
	} catch (err) {
		if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
		throw err;
	}
	const files: StoredFile[] = [];
	for (const name of names) {
		const info = await stat(join(dir, name)).catch(() => null);
		if (!info?.isFile()) continue;
		const temp = TEMP_RE.exec(name);
		const stored = STORED_RE.exec(name);
		files.push({
			name,
			id: stored?.[1] ?? temp?.[1] ?? null,
			temporary: temp !== null,
			modifiedAt: info.mtime
		});
	}
	return files;
}
