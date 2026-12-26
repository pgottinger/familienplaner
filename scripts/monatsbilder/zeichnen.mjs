// Bausteine der Monatsbilder: Himmel, Hügel, Berge, Bäume, Wolken, Häuser als kompaktes SVG.
export const W = 1200,
	H = 320;
export const n = (v) => String(Math.round(v * 10) / 10).replace(/^(-?)0\./, '$1.');
export const i = (v) => String(Math.round(v));
export function rng(seed) {
	let a = (seed * 2654435761) >>> 0;
	const f = () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	f.r = (lo, hi) => lo + f() * (hi - lo);
	f.p = (arr) => arr[Math.floor(f() * arr.length)];
	return f;
}
function noise1(seed) {
	const h = (k) => {
		const s = Math.sin(k * 127.1 + seed * 311.7) * 43758.5453;
		return s - Math.floor(s);
	};
	return (x) => {
		const k = Math.floor(x),
			t = x - k,
			u = t * t * (3 - 2 * t);
		return (h(k) * (1 - u) + h(k + 1) * u) * 2 - 1;
	};
}
export function hill(y, amp, scale, seed, oct = 2, tilt = 0) {
	const f = noise1(seed);
	return (x) => {
		let v = 0,
			a = 1,
			s = scale;
		for (let o = 0; o < oct; o++) {
			v += a * f(x / s + o * 17);
			a *= 0.45;
			s /= 2.3;
		}
		return y + amp * v + (tilt * (x - 600)) / 600;
	};
}
export function hillPath(fn, step = 40, bottom = 330) {
	let d = `M-20 ${bottom}V${n(fn(-20))}`;
	for (let x = -20; x < W + 20; x += step) {
		const m = x + step / 2;
		d += `Q${i(x)} ${n(fn(x))} ${i(m)} ${n((fn(x) + fn(x + step)) / 2)}`;
	}
	return d + `L1220 ${n(fn(1220))}V${bottom}Z`;
}
export class Svg {
	constructor() {
		this.defs = [];
		this.out = [];
		this.k = 0;
		this.cache = {};
	}
	add(...s) {
		this.out.push(...s);
		return this;
	}
	id() {
		return 'g' + (this.k++).toString(36);
	}
	lin(stops, vertical = true, extra = '') {
		const key = 'l' + JSON.stringify(stops) + vertical + extra;
		if (this.cache[key]) return this.cache[key];
		const id = this.id();
		this.defs.push(
			`<linearGradient id="${id}" ${vertical ? 'x2="0" y2="1"' : ''}${extra}>${this.stops(stops)}</linearGradient>`
		);
		return (this.cache[key] = `url(#${id})`);
	}
	linU(stops, x1, y1, x2, y2) {
		const id = this.id();
		this.defs.push(
			`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${this.stops(stops)}</linearGradient>`
		);
		return `url(#${id})`;
	}
	rad(stops) {
		const key = 'r' + JSON.stringify(stops);
		if (this.cache[key]) return this.cache[key];
		const id = this.id();
		this.defs.push(`<radialGradient id="${id}">${this.stops(stops)}</radialGradient>`);
		return (this.cache[key] = `url(#${id})`);
	}
	stops(s) {
		return s
			.map(
				([o, c, a]) =>
					`<stop offset="${o}" stop-color="${c}"${a === undefined ? '' : ` stop-opacity="${a}"`}/>`
			)
			.join('');
	}
	sym(content) {
		const id = this.id();
		this.defs.push(`<g id="${id}">${content}</g>`);
		return id;
	}
	use(id, x, y, s = 1, flip = false, extra = '') {
		return this.add(
			`<use href="#${id}" transform="translate(${n(x)} ${n(y)})scale(${flip ? -r2(s) : r2(s)} ${r2(s)})"${extra}/>`
		);
	}
	sky(...st) {
		return this.add(`<rect width="1200" height="320" fill="${this.lin(st)}"/>`);
	}
	glow(x, y, r, c, a = 1, ry = r) {
		return this.add(
			`<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(r)}" ry="${n(ry)}" fill="${this.rad([
				[0, c, a],
				[0.25, c, r2(a * 0.62)],
				[0.55, c, r2(a * 0.22)],
				[1, c, 0]
			])}"/>`
		);
	}
	mist(y, h, c, a) {
		return this.add(
			`<rect y="${y}" width="1200" height="${h}" fill="${this.lin([
				[0, c, 0],
				[0.55, c, a],
				[1, c, 0]
			])}"/>`
		);
	}
	path(d, fill, extra = '') {
		return this.add(`<path d="${d}" fill="${fill}"${extra}/>`);
	}
	line(d, c, w, extra = '') {
		return this.add(
			`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"${extra}/>`
		);
	}
	hill(fn, fill, step, extra) {
		return this.path(hillPath(fn, step), fill, extra);
	}
	toString() {
		return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 320" width="1200" height="320" preserveAspectRatio="xMidYMid slice"><defs>${this.defs.join('')}</defs>${this.out.join('')}</svg>\n`;
	}
}
export const r2 = (v) => Math.round(v * 100) / 100;
export const P = (d, f, e = '') => `<path d="${d}" fill="${f}"${e}/>`;
export const L = (d, c, w, e = '') =>
	`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"${e}/>`;
export const dot = (x, y) => `M${n(x)} ${n(y)}h.1`;
export const circ = (x, y, r) =>
	`M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 1 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 1 ${n(-2 * r)} 0Z`;

// Wolke: Kreise auf gemeinsamer Grundlinie, oben hell, unten im Schatten
export function cloud(s, x, y, w, seed, top = '#fff', low = '#c9d8ea', op = 1) {
	const r = rng(seed);
	let d = '',
		hi = '';
	const k = 9;
	for (let j = 0; j < k; j++) {
		const t = j / (k - 1),
			env = Math.sin(Math.PI * (t * 0.86 + 0.07)),
			rad = w * (0.05 + 0.12 * env * r.r(0.75, 1.15)),
			cx = x - w / 2 + w * t,
			cy = y - rad * 0.75 - env * w * 0.03;
		d += circ(cx, cy, rad);
		if (env > 0.45) hi += circ(cx - rad * 0.12, cy - rad * 0.16, rad * 0.74);
	}
	d += `M${n(x - w * 0.56)} ${n(y)}q${n(w * 0.04)} ${n(-w * 0.07)} ${n(w * 0.14)} ${n(-w * 0.07)}h${n(w * 0.84)}q${n(w * 0.1)} 0 ${n(w * 0.14)} ${n(w * 0.07)}q${n(-w * 0.56)} ${n(w * 0.035)} ${n(-w * 1.12)} 0Z`;
	s.add(
		`<g opacity="${op}">${P(
			d,
			s.lin([
				[0, top],
				[0.55, top],
				[1, low]
			])
		)}${P(hi, top, ' opacity=".75"')}</g>`
	);
}
// Schleierwolken (Abend/Morgen)
export function streaks(s, list, c, op) {
	let d = '';
	for (const [x, y, w, h] of list)
		d += `M${i(x - w / 2)} ${n(y)}Q${i(x - w * 0.15)} ${n(y - h)} ${i(x + w * 0.1)} ${n(y - h * 0.5)}T${i(x + w / 2)} ${n(y)}Q${i(x + w * 0.1)} ${n(y + h * 0.55)} ${i(x - w * 0.1)} ${n(y + h * 0.3)}T${i(x - w / 2)} ${n(y)}Z`;
	s.path(d, c, ` opacity="${op}"`);
}

// Gebirge: Grat aus Gipfeln, Schattenseite je Gipfel
export function mountains(s, peaks, base, light, shade, seed, opt = {}) {
	const r = rng(seed);
	const jag = (a, b, m, amp) => {
		const o = [];
		for (let j = 1; j < m; j++) {
			const t = j / m;
			o.push([
				a[0] + (b[0] - a[0]) * t + r.r(-amp, amp) * 0.6,
				a[1] + (b[1] - a[1]) * t + r.r(-amp, amp)
			]);
		}
		return o;
	};
	const ridge = [];
	peaks.forEach((p, j) => {
		if (j)
			ridge.push(
				...jag(
					peaks[j - 1],
					p,
					Math.max(3, Math.round(Math.hypot(p[0] - peaks[j - 1][0], p[1] - peaks[j - 1][1]) / 20)),
					4
				)
			);
		p.idx = ridge.length;
		ridge.push(p);
	});
	const str = (a) => a.map((q) => `${i(q[0])} ${n(q[1])}`).join('L');
	s.path(`M${str(ridge)}L${i(peaks.at(-1)[0])} ${base}L${i(peaks[0][0])} ${base}Z`, light);
	let d = '',
		e = '';
	const dir = opt.dir ?? 1; // 1: Schatten rechts
	peaks.forEach((p, j) => {
		const nb = peaks[j + dir];
		if (!nb || nb[1] < p[1]) return; // nur Gipfel mit Tal auf der Schattenseite
		const seg = dir > 0 ? ridge.slice(p.idx, nb.idx + 1) : ridge.slice(nb.idx, p.idx + 1).reverse();
		const hgt = base - p[1];
		const spine = [];
		let x = p[0];
		const m = Math.max(5, Math.round(hgt / 14));
		for (let q = 1; q <= m; q++) {
			x += (q % 2 ? -1 : 1.25) * r.r(3, 11) * (1 + q * 0.12);
			spine.push([x, p[1] + (hgt * q) / m]);
		}
		const ex = nb[0] + (x - nb[0]) * 0.6,
			foot = jag(nb, [ex, base], 5, 3);
		d += `M${str(seg)}L${str(foot)}L${i(ex)} ${base}L${str(spine.reverse())}Z`;
		// Rinnen auf der Lichtseite
		for (let q = 0; q < 5; q++) {
			const t = r.r(0.15, 0.7),
				lx = p[0] - dir * (hgt * t * r.r(0.2, 0.9)),
				ly = p[1] + hgt * (t + 0.12);
			if (ly > base - 12) continue;
			const h = r.r(14, 34);
			e += `M${i(lx)} ${i(ly)}l${n(-dir * r.r(3, 7))} ${n(h * 0.5)}l${n(dir * 2)} ${n(h * 0.5)}l${n(dir * r.r(4, 9))} ${n(-h * 0.35)}Z`;
		}
	});
	s.path(d, shade);
	if (e && !opt.noGully) s.path(e, shade, ' opacity=".5"');
}

// einfache Nadelbäume, viele in einem Pfad
export function conifer(x, y, h, r, k = Math.max(4, Math.min(8, Math.round(h / 7)))) {
	const a = [],
		b = [];
	const wd = h * r.r(0.17, 0.23);
	for (let j = 1; j <= k; j++) {
		const t = j / k,
			w = wd * Math.pow(t, 0.85),
			yy = y - h + h * 0.97 * t;
		a.push([x + w * r.r(0.85, 1.15), yy + h * 0.012], [x + w * 0.5, yy - h * 0.02]);
		b.push([x - w * r.r(0.85, 1.15), yy + h * 0.012], [x - w * 0.5, yy - h * 0.02]);
	}
	const f = h > 40 ? n : (v) => String(Math.round(v * 2) / 2);
	return (
		`M${f(x)} ${f(y - h)}L` +
		a
			.concat(b.reverse())
			.map((q) => `${f(q[0])} ${f(q[1])}`)
			.join('L') +
		'Z'
	);
}
export function forest(
	s,
	fn,
	count,
	hmin,
	hmax,
	fill,
	seed,
	from = -10,
	to = 1210,
	extra = '',
	gap = () => 1
) {
	const r = rng(seed);
	let d = '';
	const st = (to - from) / count;
	for (let j = 0; j < count; j++) {
		const x = from + st * (j + r.r(0, 1));
		const g = gap(x);
		if (g <= 0.05) continue;
		d += conifer(x, fn(x) + 3, r.r(hmin, hmax) * g, r, hmax < 30 ? 4 : undefined);
	}
	s.path(d, fill, extra);
}
// Verschneite Tanne, Höhe 100, Fußpunkt 0,0
export function snowFir(
	s,
	seed,
	col = ['#1f4a4a', '#2f6660'],
	snow = ['#fff', '#cfdff0'],
	tiers = 6,
	lights
) {
	const r = rng(seed);
	let o = `<path d="M-3-8h6V2h-6Z" fill="#4a382f"/>`;
	const g = s.lin([
			[0, col[1]],
			[1, col[0]]
		]),
		sg = s.lin(
			[
				[0, snow[0]],
				[1, snow[1]]
			],
			false
		);
	let bulbs = [];
	for (let t = tiers; t >= 1; t--) {
		const top = -100 + (t - 1) * (92 / tiers) * 0.93 - (t > 1 ? 5 : 0),
			bot = -100 + t * (92 / tiers) + 3,
			w = 5 + 27 * Math.pow(t / tiers, 0.95);
		const edge = (ww, by, amp, m) => {
			let d = `M0 ${n(top)}Q${n(ww * 0.3)} ${n(top + (by - top) * 0.65)} ${n(ww)} ${n(by - 1)}`;
			const st = (2 * ww) / m;
			let x = ww;
			for (let q = 0; q < m; q++) {
				const nx = x - st;
				const droop = 3 * (1 - Math.pow(Math.abs(nx / ww), 2));
				d += `Q${n(x - st / 2)} ${n(by + droop + amp * r.r(0.7, 1.6))} ${n(nx)} ${n(by - 1 + (q === m - 1 ? 0 : droop))}`;
				x = nx;
			}
			return d + `Q${n(-ww * 0.3)} ${n(top + (by - top) * 0.65)} 0 ${n(top)}Z`;
		};
		o += P(edge(w, bot, 2.4, 5 + t), g);
		o += P(edge(w * 0.86, top + (bot - top) * r.r(0.62, 0.74), 3.4, 3 + Math.ceil(t / 2)), sg);
		if (lights && t > 0)
			for (let q = 0; q < t + 1; q++) {
				const u = ((q + 0.5) / (t + 1)) * 2 - 1;
				bulbs.push([u * w * 0.84, bot - 1 + 3.2 * (1 - u * u)]);
			}
	}
	return { id: s.sym(o), bulbs };
}
// Äste rekursiv, nach Strichstärke gebündelt
export function branches(x, y, len, w, depth, seed, spread = 0.5, up = 0.12) {
	const r = rng(seed),
		g = {},
		tips = [];
	const rec = (x, y, a, l, w, d) => {
		const x2 = x + Math.cos(a) * l,
			y2 = y + Math.sin(a) * l,
			b = r.r(-0.14, 0.14) * l;
		(g[n(w)] ??= []).push(
			`M${n(x)} ${n(y)}Q${n((x + x2) / 2 + Math.sin(a) * b)} ${n((y + y2) / 2 - Math.cos(a) * b)} ${n(x2)} ${n(y2)}`
		);
		if (d === 0) {
			tips.push([x2, y2]);
			return;
		}
		const k = d > 2 && r() > 0.55 ? 3 : 2;
		for (let q = 0; q < k; q++) {
			let na = a + (k === 2 ? (q ? 1 : -1) : q - 1) * spread * r.r(0.65, 1.25);
			na += (-Math.PI / 2 - na) * up;
			rec(x2, y2, na, l * r.r(0.68, 0.86), w * 0.64, d - 1);
		}
	};
	rec(x, y, -Math.PI / 2 + r.r(-0.06, 0.06), len, w, depth);
	return {
		svg: (c, e = '') =>
			`<g fill="none" stroke="${c}" stroke-linecap="round"${e}>` +
			Object.entries(g)
				.map(([w, d]) => `<path stroke-width="${w}" d="${d.join('')}"/>`)
				.join('') +
			'</g>',
		tips
	};
}
// Laubkrone aus Blatttupfern: Farbe nach Lichtrichtung
export function crown(blobs, cols, count, size, seed, light = [-0.6, -0.8], dl = 1.6) {
	const r = rng(seed),
		b = cols.map(() => '');
	const area = blobs.map((q) => q[2] * q[2]),
		sum = area.reduce((a, c) => a + c, 0);
	let base = blobs.map((q) => circ(q[0], q[1], q[2] * 0.86)).join('');
	blobs.forEach((q, j) => {
		const m = Math.round((count * area[j]) / sum);
		for (let k = 0; k < m; k++) {
			const a = r() * 6.283,
				t = Math.sqrt(r()) * 1.04,
				dx = Math.cos(a) * t,
				dy = Math.sin(a) * t;
			let l = (dx * light[0] + dy * light[1]) * 0.5 + 0.5 + r.r(-0.22, 0.22);
			const c = Math.max(0, Math.min(cols.length - 1, Math.floor(l * cols.length)));
			const an = r() * 3.14;
			b[c] +=
				`M${n(q[0] + dx * q[2])} ${n(q[1] + dy * q[2])}l${n(Math.cos(an) * dl)} ${n(Math.sin(an) * dl)}`;
		}
	});
	return (
		P(base, cols[0]) + b.map((d, c) => (d ? L(d, cols[c], n(size * (1 - c * 0.07))) : '')).join('')
	);
}
export function grass(
	s,
	fn,
	count,
	hmin,
	hmax,
	c,
	seed,
	from = -10,
	to = 1210,
	w = 1.6,
	extra = ''
) {
	const r = rng(seed);
	let d = '';
	for (let j = 0; j < count; j++) {
		const x = r.r(from, to),
			h = r.r(hmin, hmax),
			b = r.r(-0.35, 0.35) * h;
		d += `M${i(x)} ${i(fn(x) + r.r(0, 4))}q${n(b * 0.2)} ${n(-h * 0.6)} ${n(b)} ${n(-h)}`;
	}
	s.line(d, c, w, extra);
}
export function dots(s, count, c, w, seed, box, extra = '', cond = () => true) {
	const r = rng(seed);
	let d = '';
	for (let j = 0; j < count; j++) {
		const x = r.r(box[0], box[2]),
			y = r.r(box[1], box[3]);
		if (cond(x, y)) d += dot(x, y);
	}
	s.line(d, c, w, extra);
}
export function birds(s, list, c = '#33475c', w = 1.6) {
	s.line(
		list
			.map(
				([x, y, q]) =>
					`M${n(x - 7 * q)} ${n(y - 2 * q)}q${n(4 * q)} ${n(-3 * q)} ${n(7 * q)} ${n(2.5 * q)}q${n(3 * q)} ${n(-5.5 * q)} ${n(7 * q)} ${n(-2.5 * q)}`
			)
			.join(''),
		c,
		w
	);
}
// Haus, Fußpunkt Mitte; w Breite
export function house(s, x, y, w, o = {}) {
	const {
		wall = '#a65a43',
		side = '#7d4033',
		roof = '#5b3330',
		snow,
		win = '#ffd98a',
		chim = true,
		glow
	} = o;
	const h = w * 0.42,
		d = w * 0.55,
		rf = w * 0.42;
	let g =
		P(`M0 0V${n(-h)}L${n(w * 0.25)} ${n(-h - rf)}L${n(w * 0.5)} ${n(-h)}V0Z`, wall) +
		P(`M${n(w * 0.5)} 0V${n(-h)}H${n(w * 0.5 + d)}V0Z`, side);
	if (chim)
		g +=
			P(`M${n(w * 0.72)} ${n(-h - rf * 1.18)}h${n(w * 0.1)}v${n(rf * 0.6)}h${n(-w * 0.1)}Z`, side) +
			(snow
				? P(
						`M${n(w * 0.7)} ${n(-h - rf * 1.26)}h${n(w * 0.14)}v${n(w * 0.04)}h${n(-w * 0.14)}Z`,
						snow
					)
				: '');
	g +=
		P(
			`M${n(w * 0.23)} ${n(-h - rf * 1.06)}H${n(w * 0.25 + d)}L${n(w * 0.58 + d)} ${n(-h + w * 0.05)}H${n(w * 0.56)}Z`,
			snow ?? roof
		) +
		P(
			`M${n(w * 0.25)} ${n(-h - rf * 1.12)}L${n(-w * 0.08)} ${n(-h + w * 0.06)}l${n(w * 0.04)} ${n(w * 0.045)}L${n(w * 0.25)} ${n(-h - rf * 0.93)}L${n(w * 0.54)} ${n(-h + w * 0.105)}l${n(w * 0.05)} ${n(-w * 0.045)}Z`,
			snow ? '#fff' : roof
		);
	if (snow)
		g += P(
			`M${n(w * 0.56)} ${n(-h + w * 0.05)}H${n(w * 0.58 + d)}l${n(-w * 0.02)} ${n(w * 0.05)}H${n(w * 0.57)}Z`,
			'#b9cbe2'
		);
	const wn = (a, b, c, e) => P(`M${n(a)} ${n(b)}h${n(c)}v${n(e)}h${n(-c)}Z`, win);
	g +=
		wn(w * 0.1, -h * 0.78, w * 0.1, w * 0.13) +
		wn(w * 0.3, -h * 0.78, w * 0.1, w * 0.13) +
		wn(w * 0.2, -h * 1.32, w * 0.1, w * 0.11) +
		wn(w * 0.62, -h * 0.72, w * 0.1, w * 0.13) +
		wn(w * 0.82, -h * 0.72, w * 0.1, w * 0.13);
	if (glow) s.glow(x + w * 0.5, y - h * 0.5, w * 1.3, glow, 0.55, w * 0.8);
	s.add(`<g transform="translate(${n(x)} ${n(y)})">${g}</g>`);
}
export function church(s, x, y, h, wall, roof, win, snow) {
	const w = h * 0.2;
	s.add(
		`<g transform="translate(${n(x)} ${n(y)})">${P(`M${n(w)} 0v${n(-h * 0.28)}h${n(w * 2)}V0Z`, wall)}${P(`M${n(w * 0.9)} ${n(-h * 0.27)}l${n(w * 0.5)} ${n(-h * 0.17)}h${n(w * 1.4)}l${n(w * 0.4)} ${n(h * 0.17)}Z`, snow ?? roof)}${P(`M0 0v${n(-h * 0.55)}h${n(w)}V0Z`, wall)}${P(`M0 0`, wall)}${P(`M${n(w * 0.55)} 0v${n(-h * 0.55)}h${n(w * 0.45)}V0Z`, '#000', ' opacity=".12"')}${P(`M${n(-w * 0.12)} ${n(-h * 0.54)}L${n(w * 0.5)} ${n(-h)}L${n(w * 1.12)} ${n(-h * 0.54)}Z`, roof)}${snow ? P(`M${n(-w * 0.12)} ${n(-h * 0.54)}L${n(w * 0.5)} ${n(-h)}L${n(w * 0.5)} ${n(-h * 0.54)}Z`, snow) : ''}${P(`M${n(w * 0.35)} ${n(-h * 0.48)}h${n(w * 0.3)}v${n(h * 0.09)}h${n(-w * 0.3)}Z`, win)}${[1.35, 1.95, 2.5].map((q) => P(`M${n(w * q)} ${n(-h * 0.2)}h${n(w * 0.22)}v${n(h * 0.11)}h${n(-w * 0.22)}Z`, win)).join('')}</g>`
	);
}
export function flowers(s, ids, count, seed, yfn, smin, smax, from = 0, to = 1200) {
	const r = rng(seed);
	const a = [];
	for (let j = 0; j < count; j++) {
		const t = r();
		a.push([from + (to - from) * ((j * 0.618034 + seed * 0.37 + r.r(0, 0.035)) % 1), t]);
	}
	a.sort((p, q) => p[1] - q[1]);
	for (const [x, t] of a)
		s.use(r.p(ids), x, yfn(x, t), (smin + (smax - smin) * t) * r.r(0.88, 1.12), r() > 0.5);
}

// Schneerest auf der Wiese
export function patch(s, x, y, w) {
	const e = (dx, dy, rx, ry, c) =>
		`<ellipse cx="${n(x + dx * w)}" cy="${n(y + dy * w)}" rx="${n(rx * w)}" ry="${n(ry * w)}" fill="${c}"/>`;
	const b = [
		[-0.22, 0.01, 0.26, 0.035],
		[0.05, -0.008, 0.3, 0.045],
		[0.28, 0.012, 0.22, 0.03],
		[-0.05, 0.025, 0.28, 0.034]
	];
	s.add(
		b.map((q) => e(q[0], q[1] + 0.014, q[2], q[3], '#a9c9d6')).join('') +
			b.map((q) => e(...q, '#fbfdff')).join('')
	);
}
