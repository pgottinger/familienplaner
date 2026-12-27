/**
 * Nach einem abgelehnten Formular: zum ersten sichtbaren Fehler blättern und das zugehörige Feld
 * (per `aria-describedby` verbunden) fokussieren, damit niemand vor einer scheinbar
 * unveränderten Seite steht.
 */
export function revealFirstError(): void {
	const error = [
		...document.querySelectorAll<HTMLElement>(
			'main .ui-field-error, main .ui-alert-error[role=alert]'
		)
	].find((e) => e.checkVisibility());
	if (!error) return;
	const field = error.id
		? document.querySelector<HTMLElement>(`main [aria-describedby~="${CSS.escape(error.id)}"]`)
		: null;
	(field ?? error).scrollIntoView({ block: 'center' });
	field?.focus({ preventScroll: true });
}
