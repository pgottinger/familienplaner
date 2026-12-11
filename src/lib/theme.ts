/** Darstellung pro Person: hell, dunkel oder wie das Gerät („System“). */
export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_LABELS: Record<Theme, string> = {
	system: 'System',
	light: 'Hell',
	dark: 'Dunkel'
};

export function isTheme(value: unknown): value is Theme {
	return typeof value === 'string' && (THEMES as readonly string[]).includes(value);
}

/** Wert für `<html data-theme>`; unbekannte Werte fallen auf „System“ zurück. */
export function toTheme(value: unknown): Theme {
	return isTheme(value) ? value : 'system';
}

export const THEME_COLOR_LIGHT = '#ffffff';
export const THEME_COLOR_DARK = '#0f172a';

/** `media` für die beiden theme-color-Metas (hell, dunkel) je nach Darstellung. */
export function themeColorMedia(theme: Theme): { light: string; dark: string } {
	if (theme === 'light') return { light: 'all', dark: 'not all' };
	if (theme === 'dark') return { light: 'not all', dark: 'all' };
	return { light: '(prefers-color-scheme: light)', dark: '(prefers-color-scheme: dark)' };
}

/** `<meta name="theme-color">` (Farbe der Statusleiste auf dem Handy) passend zur Darstellung. */
export function themeColorMeta(theme: Theme): string {
	const media = themeColorMedia(theme);
	return (
		`<meta name="theme-color" content="${THEME_COLOR_LIGHT}" media="${media.light}" />\n\t\t` +
		`<meta name="theme-color" content="${THEME_COLOR_DARK}" media="${media.dark}" />`
	);
}
