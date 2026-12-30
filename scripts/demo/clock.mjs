/**
 * Preload für Demo-Daten und Screenshots der Website (Issue #164):
 * `node --import ./scripts/demo/clock.mjs …`
 *
 * - Feste Uhr: `DEMO_NOW` (ISO-Zeitpunkt) wird zur aktuellen Zeit; die Uhr läuft von dort
 *   aus normal weiter. So passen Termine, Essensplan und Schultag immer zum Demo-Tag.
 * - Google-Attrappe (nur mit `DEMO_FAKE_GOOGLE=1`): Anfragen an Google Kalender beantwortet
 *   der Prozess selbst mit den erfundenen Terminen aus
 *   `src/lib/server/demo/events.ts`. Es geht nichts ins Netz,
 *   und der Kalender zeigt keinen Fehler.
 */
import { demoEvents } from '../../src/lib/server/demo/events.ts';

const RealDate = Date;
const target = process.env.DEMO_NOW ? RealDate.parse(process.env.DEMO_NOW) : NaN;
if (Number.isNaN(target)) throw new Error('DEMO_NOW fehlt oder ist kein gültiger Zeitpunkt.');
const offset = target - RealDate.now();

class DemoDate extends RealDate {
	constructor(...args) {
		if (args.length === 0) super(RealDate.now() + offset);
		else super(...args);
	}
	static now() {
		return RealDate.now() + offset;
	}
}
globalThis.Date = DemoDate;

if (process.env.DEMO_FAKE_GOOGLE === '1') {
	const realFetch = globalThis.fetch;
	const events = demoEvents(process.env.DEMO_NOW.slice(0, 10));
	const json = (body, status = 200) =>
		new Response(JSON.stringify(body), {
			status,
			headers: { 'content-type': 'application/json' }
		});
	globalThis.fetch = async (input, init) => {
		const url = new URL(typeof input === 'string' ? input : input.url);
		if (url.hostname === 'oauth2.demo.invalid') {
			return json({ access_token: 'demo', expires_in: 3600 });
		}
		if (url.hostname === 'www.googleapis.com') {
			const match = url.pathname.match(/\/events\/([^/]+)$/);
			if (match) {
				const event = events.find((e) => e.id === decodeURIComponent(match[1]));
				return event ? json(event) : json({ error: { status: 'NOT_FOUND' } }, 404);
			}
			if ((init?.method ?? 'GET') === 'GET') {
				return json({ items: events, nextSyncToken: 'demo' });
			}
			return json({ error: { status: 'PERMISSION_DENIED' } }, 403);
		}
		return realFetch(input, init);
	};
}
