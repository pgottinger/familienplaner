/**
 * Fotos aus dem Browser hochladen (Issue #67): verkleinern und einzeln per XHR an die
 * Action `attachUpload` schicken – XHR wegen des Fortschrittsbalkens. Gemeinsam für die
 * Anhänge eines Todos/Termins und die Fotoauswahl beim Anlegen.
 */
import { deserialize } from '$app/forms';
import { shrinkImage } from './shrink.ts';

/** Verkleinertes Foto samt passendem Dateinamen (`.jpg`, wenn neu kodiert). */
export async function preparePhoto(file: File): Promise<{ blob: Blob; name: string }> {
	const blob = await shrinkImage(file);
	const name = blob === file ? file.name : file.name.replace(/\.[^.]*$/, '') + '.jpg';
	return { blob, name };
}

export function uploadFailure(name: string, reason?: string): string {
	const base = name.replace(/\.[^.]*$/, '') || 'Foto';
	return `Das Foto „${base}“ konnte nicht hochgeladen werden${reason ? `: ${reason}` : '.'}`;
}

/** Schickt ein Foto an die Action; gibt die Fehlermeldungen zurück (leer = gespeichert). */
export function sendPhoto(
	action: string,
	fields: Record<string, string>,
	blob: Blob,
	name: string,
	onProgress: (fraction: number) => void
): Promise<string[]> {
	return new Promise((done) => {
		const body = new FormData();
		for (const [k, v] of Object.entries(fields)) body.append(k, v);
		body.append('file', blob, name);
		const xhr = new XMLHttpRequest();
		xhr.open('POST', action);
		xhr.setRequestHeader('accept', 'application/json');
		xhr.setRequestHeader('x-sveltekit-action', 'true');
		xhr.upload.onprogress = (e) => {
			if (e.lengthComputable) onProgress(e.loaded / e.total);
		};
		xhr.onload = () => {
			if (xhr.status === 413) return done([uploadFailure(name, 'Die Datei ist zu groß.')]);
			try {
				const result = deserialize(xhr.responseText);
				if (result.type === 'success') return done([]);
				if (result.type === 'failure') {
					const data = result.data as { attachments?: { errors?: string[] } } | undefined;
					return done(data?.attachments?.errors ?? [uploadFailure(name)]);
				}
				done([uploadFailure(name)]);
			} catch {
				done([uploadFailure(name, xhr.responseText.slice(0, 200) || undefined)]);
			}
		};
		xhr.onerror = () => done([uploadFailure(name, 'Keine Verbindung zum Server.')]);
		xhr.send(body);
	});
}

/** Was PhotoPicker.svelte nach außen anbietet (für `bind:this`). */
export interface PhotoPickerHandle {
	count(): number;
	clear(): void;
	upload(action: string, fields?: Record<string, string>): Promise<string[]>;
}
