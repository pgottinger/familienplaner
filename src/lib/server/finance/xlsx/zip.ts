/**
 * Kleiner ZIP-Schreiber für den Excel-Export (Issue #114, T-1: kein Paket). Deflate und
 * CRC-32 kommen aus `node:zlib`. Kein ZIP64 (Dateien weit unter 4 GB), Zeitstempel fest
 * auf 1980-01-01, damit gleiche Daten eine bytegleiche Datei ergeben (T-191).
 */
import { crc32, deflateRawSync } from 'node:zlib';

export interface ZipEntry {
	name: string;
	data: Buffer;
}

const DOS_TIME = 0;
const DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01
const UTF8_FLAG = 0x0800;

export function zip(entries: ZipEntry[]): Buffer {
	const locals: Buffer[] = [];
	const centrals: Buffer[] = [];
	let offset = 0;
	for (const entry of entries) {
		const name = Buffer.from(entry.name, 'utf8');
		const compressed = deflateRawSync(entry.data);
		const crc = crc32(entry.data);

		const local = Buffer.alloc(30);
		local.writeUInt32LE(0x04034b50, 0);
		local.writeUInt16LE(20, 4);
		local.writeUInt16LE(UTF8_FLAG, 6);
		local.writeUInt16LE(8, 8);
		local.writeUInt16LE(DOS_TIME, 10);
		local.writeUInt16LE(DOS_DATE, 12);
		local.writeUInt32LE(crc, 14);
		local.writeUInt32LE(compressed.length, 18);
		local.writeUInt32LE(entry.data.length, 22);
		local.writeUInt16LE(name.length, 26);
		local.writeUInt16LE(0, 28);
		locals.push(local, name, compressed);

		const central = Buffer.alloc(46);
		central.writeUInt32LE(0x02014b50, 0);
		central.writeUInt16LE(20, 4);
		central.writeUInt16LE(20, 6);
		central.writeUInt16LE(UTF8_FLAG, 8);
		central.writeUInt16LE(8, 10);
		central.writeUInt16LE(DOS_TIME, 12);
		central.writeUInt16LE(DOS_DATE, 14);
		central.writeUInt32LE(crc, 16);
		central.writeUInt32LE(compressed.length, 20);
		central.writeUInt32LE(entry.data.length, 24);
		central.writeUInt16LE(name.length, 28);
		// Extra, Kommentar, Disk, interne und externe Attribute: 0.
		central.writeUInt32LE(offset, 42);
		centrals.push(central, name);

		offset += local.length + name.length + compressed.length;
	}
	const directory = Buffer.concat(centrals);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(entries.length, 8);
	end.writeUInt16LE(entries.length, 10);
	end.writeUInt32LE(directory.length, 12);
	end.writeUInt32LE(offset, 16);
	return Buffer.concat([...locals, directory, end]);
}

/** Liest ein ZIP aus `zip()` wieder (für Tests): Name → Inhalt, prüft die CRC. */
export function unzip(file: Buffer, inflate: (data: Buffer) => Buffer): Map<string, Buffer> {
	const out = new Map<string, Buffer>();
	const endAt = file.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
	if (endAt < 0) throw new Error('kein ZIP');
	const count = file.readUInt16LE(endAt + 10);
	let at = file.readUInt32LE(endAt + 16);
	for (let i = 0; i < count; i++) {
		if (file.readUInt32LE(at) !== 0x02014b50) throw new Error('Verzeichnis kaputt');
		const crc = file.readUInt32LE(at + 16);
		const size = file.readUInt32LE(at + 20);
		const nameLength = file.readUInt16LE(at + 28);
		const extra = file.readUInt16LE(at + 30);
		const comment = file.readUInt16LE(at + 32);
		const local = file.readUInt32LE(at + 42);
		const name = file.subarray(at + 46, at + 46 + nameLength).toString('utf8');
		const dataAt = local + 30 + file.readUInt16LE(local + 26) + file.readUInt16LE(local + 28);
		const data = inflate(file.subarray(dataAt, dataAt + size));
		if (crc32(data) !== crc) throw new Error(`CRC falsch: ${name}`);
		out.set(name, data);
		at += 46 + nameLength + extra + comment;
	}
	return out;
}
