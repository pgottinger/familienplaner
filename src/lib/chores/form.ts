/** Abhängigkeiten zwischen den Feldern des Aufgaben-Formulars (Issue #72). */
import { approxDays, parsePeriod } from './periods.ts';

/** Reihenfolge für „Reihum“: gewählte Personen in ihrer Reihenfolge, dann die übrigen. */
export function rotationOrder<P extends { id: string }>(
	persons: readonly P[],
	selectedIds: readonly string[]
): P[] {
	return [
		...selectedIds.map((id) => persons.find((p) => p.id === id)).filter((p) => p !== undefined),
		...persons.filter((p) => !selectedIds.includes(p.id))
	];
}

/** Ungefähre Tage einer Häufigkeit; ungültige Werte zählen wie „täglich“. */
function daysOf(value: string): number {
	return approxDays(parsePeriod(value) ?? { unit: 'day', count: 1 });
}

/** Steht dieser Wechsel zur Wahl? Nicht öfter als die Aufgabe selbst. */
export function rotationAllowed(frequency: string, rotation: string): boolean {
	return daysOf(rotation) >= daysOf(frequency);
}

/**
 * Wechsel nach einer Änderung der Häufigkeit: Er darf nicht öfter sein als die Aufgabe
 * (sonst – oder wenn er ungültig ist – gleich der Häufigkeit).
 */
export function rotationForFrequency(frequency: string, rotation: string): string {
	const r = parsePeriod(rotation);
	return !r || approxDays(r) < daysOf(frequency) ? frequency : rotation;
}
