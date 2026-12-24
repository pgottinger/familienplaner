/**
 * Fotos im Browser verkleinern, bevor sie hochgeladen werden (Issue #67): lange Kante
 * höchstens 2000 px, JPEG mit Qualität 0,8. Aus 4–8 MB werden so etwa 300–600 KB; das
 * schont die SD-Karte und entfernt nebenbei die EXIF-Daten (auch den GPS-Standort).
 *
 * Kann der Browser das Bild nicht lesen (z. B. HEIC außerhalb von Safari), geht die
 * Originaldatei hoch – der Server prüft sie dann und meldet einen Fehler.
 */
export const MAX_EDGE = 2000;
export const JPEG_QUALITY = 0.8;

/** Zielgröße bei höchstens `maxEdge` px langer Kante (nie vergrößern). */
export function fitWithin(
	width: number,
	height: number,
	maxEdge: number = MAX_EDGE
): { width: number; height: number } {
	const scale = Math.min(1, maxEdge / Math.max(width, height));
	return {
		width: Math.max(1, Math.round(width * scale)),
		height: Math.max(1, Math.round(height * scale))
	};
}

export async function shrinkImage(file: File): Promise<Blob> {
	try {
		const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
		const { width, height } = fitWithin(bitmap.width, bitmap.height);
		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		const ctx = canvas.getContext('2d');
		if (!ctx) return file;
		ctx.drawImage(bitmap, 0, 0, width, height);
		bitmap.close();
		const blob = await new Promise<Blob | null>((done) =>
			canvas.toBlob(done, 'image/jpeg', JPEG_QUALITY)
		);
		return blob ?? file;
	} catch {
		return file;
	}
}
