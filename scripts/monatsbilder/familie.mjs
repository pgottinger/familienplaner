// Die Familie der Monatsbilder: Personen und Hund mit Kleidung und Haltung je Szene.
import { n, r2, P, L } from './zeichnen.mjs';
const HAIR = { m: '#5a3826', f: '#8a4a2c', g: '#e0ac4e', b: '#6b432b' };
// Gelenk zwischen a und b bei Gliedlänge len
const joint = (a, b, len, side) => {
	const dx = b[0] - a[0],
		dy = b[1] - a[1],
		d = Math.hypot(dx, dy) || 1,
		o = Math.sqrt(Math.max(0, len * len - d * d)) / 2;
	return [(a[0] + b[0]) / 2 + ((side * dy) / d) * o, (a[1] + b[1]) / 2 - ((side * dx) / d) * o];
};
const pl = (...p) => 'M' + p.map((q) => `${n(q[0])} ${n(q[1])}`).join('L');
export function person(s, k, x, y, h, o = {}) {
	const c = k === 'g' || k === 'b',
		skin = o.skin ?? '#f3c6a0',
		hair = HAIR[k],
		f = o.flip ? -1 : 1;
	const hip0 = c ? -38 : -45,
		sh0 = c ? -66 : -77,
		hw = c ? 10 : k === 'm' ? 10.5 : 8,
		hr = c ? 14.5 : 10,
		hc0 = c ? -80 : -90,
		aw = c ? 7 : 5.8,
		lw = c ? 8 : 7.2,
		al = c ? 27 : 35,
		ll = c ? 39 : 46;
	const dy = o.drop ?? 0,
		hip = hip0 + dy,
		sh = sh0 + dy,
		hc = hc0 + dy,
		top = o.top ?? '#3f7fb0',
		leg = o.leg ?? '#38486b',
		shoe = o.shoe ?? '#4a3428',
		hand = o.mitten ?? skin;
	const hands =
			o.hands ??
			(c
				? [
						[-15, -38],
						[15, -38]
					]
				: [
						[-14, -43],
						[14, -43]
					]),
		feet = o.feet ?? [
			[-5, 0],
			[5, 0]
		];
	const arm = (j) => {
		const S = [(j ? 1 : -1) * hw * 0.78, sh + 5],
			H = hands[j],
			E = joint(S, H, al, o.elbow?.[j] ?? (j ? -1 : 1));
		const m = [(S[0] + E[0]) / 2 + (E[0] - S[0]) * 0.2, (S[1] + E[1]) / 2 + (E[1] - S[1]) * 0.2];
		const jn = ' stroke-linejoin="round"';
		return (
			(o.short
				? L(pl(S, E, H), skin, n(aw * 0.8), jn) + L(pl(S, m), o.sleeve ?? top, aw + 1)
				: L(pl(S, E, H), o.sleeve ?? top, aw, jn)) +
			`<circle cx="${n(H[0])}" cy="${n(H[1])}" r="${n(aw * 0.56)}" fill="${hand}"/>`
		);
	};
	const lg = (j) => {
		const A = [(j ? 1 : -1) * hw * 0.38, hip],
			F = [feet[j][0], feet[j][1] - 3],
			d0 = Math.hypot(F[0] - A[0], F[1] - A[1]),
			K = joint(A, F, d0 > (ll - 3) * 0.78 ? Math.min(ll - 2, d0 * 1.015) : ll - 2, 1),
			jn = ' stroke-linejoin="round"';
		const w = lw;
		const m = [A[0] + (K[0] - A[0]) * 0.85, A[1] + (K[1] - A[1]) * 0.85];
		return (
			(o.shorts
				? L(pl(A, K, F), skin, n(w * 0.72), jn) + L(pl(A, m), leg, w + 1.2)
				: L(pl(A, K, F), leg, w, jn)) +
			(o.boots
				? L(pl([K[0] + (F[0] - K[0]) * 0.45, K[1] + (F[1] - K[1]) * 0.45], F), shoe, w + 1)
				: '') +
			(o.barefoot
				? L(pl(F, [F[0] + 4, F[1] + 1]), skin, 4.5)
				: L(pl([F[0], F[1] + 0.6], [F[0] + 5, F[1] + 1]), shoe, c ? 6.5 : 5.5))
		);
	};
	let g = o.back ?? '';
	if (o.cape)
		g += P(
			`M${-hw} ${sh + 2}Q${-hw * 2.2} ${hip} ${-hw * 2.1} ${hip + 22}Q0 ${hip + 28} ${hw * 1.6} ${hip + 20}L${hw} ${sh + 2}Z`,
			o.cape
		);
	g += arm(0) + lg(0) + lg(1);
	const hem = o.dress ? hip + (c ? 14 : 20) : o.coat ? hip + (c ? 7 : 12) : hip + 3,
		wb = o.dress ? hw * 1.65 : o.coat ? hw * 1.2 : hw * 0.92,
		wm = o.dress ? hw * 0.78 : hw * 0.95;
	const body = `M${n(-hw)} ${n(sh + 6)}Q${n(-hw)} ${n(sh)} ${n(-hw * 0.4)} ${n(sh - 1)}H${n(hw * 0.4)}Q${n(hw)} ${n(sh)} ${n(hw)} ${n(sh + 6)}Q${n(wm)} ${n((sh + hip) / 2)} ${n(wm)} ${n(hip - 6)}L${n(wb)} ${n(hem)}Q0 ${n(hem + 4)} ${n(-wb)} ${n(hem)}L${n(-wm)} ${n(hip - 6)}Q${n(-wm)} ${n((sh + hip) / 2)} ${n(-hw)} ${n(sh + 6)}Z`;
	if (k === 'f' && !o.up)
		g += P(
			`M${-hr * 1.05} ${hc}Q${-hr * 1.5} ${hc + hr * 1.8} ${-hr * 1.1} ${hc + hr * 2.5}Q0 ${hc + hr * 2.9} ${hr * 0.8} ${hc + hr * 2.1}L${hr * 0.7} ${hc}Z`.replace(
				/-?\d+\.\d+/g,
				(v) => n(+v)
			),
			hair
		);
	g +=
		L(`M0 ${n(hc + hr * 0.5)}V${n(sh + 1)}`, skin, c ? 6 : 6.5) +
		P(body, top) +
		(o.deco ? o.deco(hw, sh, hip, hem, wb) : '') +
		P(
			`M${n(-hw)} ${n(sh + 6)}Q${n(-hw)} ${n(sh)} ${n(-hw * 0.4)} ${n(sh - 1)}Q${n(-hw * 0.1)} ${n((sh + hip) / 2)} ${n(-wb * 0.3)} ${n(hem + 3)}L${n(-wb)} ${n(hem)}L${n(-wm)} ${n(hip - 6)}Z`,
			'#1a1f3f',
			' opacity=".15"'
		);
	if (o.apron)
		g += P(
			`M${n(-wm * 0.6)} ${hip - 7}H${n(wm * 0.9)}L${n(wb * 0.75)} ${hem - 1}Q0 ${hem + 2} ${n(-wb * 0.4)} ${hem - 1}Z`,
			o.apron
		);
	if (o.braces)
		g += L(
			`M${n(-hw * 0.55)} ${sh}L${n(-hw * 0.5)} ${hip}M${n(hw * 0.6)} ${sh}L${n(hw * 0.55)} ${hip}M${n(-hw * 0.5)} ${n(sh + 14)}H${n(hw * 0.55)}`,
			o.braces,
			2.4
		);
	// Kopf
	const e = (q, v) => `${n(q * hr)} ${n(hc + v * hr)}`;
	if (k === 'g')
		g +=
			L(
				`M${e(-0.8, 0.3)}Q${e(-1.5, 0.7)} ${e(-1.35, 1.5)}M${e(0.85, 0.3)}Q${e(1.35, 0.8)} ${e(1.2, 1.5)}`,
				hair,
				n(hr * 0.42)
			) + L(`M${e(-1.38, 1.35)}h.1M${e(1.22, 1.35)}h.1`, o.band ?? '#e5516a', n(hr * 0.5));
	g += `<circle cy="${n(hc)}" r="${hr}" fill="${skin}"/>`;
	if (k === 'm')
		g += P(
			`M${e(-0.7, 0.1)}Q${e(-0.75, 1.15)} ${e(0.2, 1.22)}Q${e(1.02, 1.1)} ${e(0.99, 0.15)}Q${e(0.85, 0.55)} ${e(0.65, 0.42)}Q${e(0.35, 0.25)} ${e(0.05, 0.45)}Q${e(-0.35, 0.6)} ${e(-0.7, 0.1)}Z`,
			hair
		);
	g +=
		L(`M${e(0.02, -0.08)}h.1M${e(0.62, -0.08)}h.1`, '#2c2230', n(hr * 0.2)) +
		L(
			`M${e(0.08, 0.5)}Q${e(0.36, 0.78)} ${e(0.64, 0.5)}`,
			k === 'm' ? '#fbe3d2' : '#a8483e',
			n(hr * 0.13)
		) +
		(k === 'm'
			? ''
			: L(`M${e(-0.22, 0.32)}h.1M${e(0.82, 0.32)}h.1`, '#ee8f80', n(hr * 0.32), ' opacity=".55"'));
	const cap = {
		m: `M${e(-0.98, 0.3)}Q${e(-1.25, -0.95)} ${e(-0.1, -1.15)}Q${e(1.05, -1.2)} ${e(1, -0.25)}Q${e(0.75, -0.65)} ${e(0.2, -0.6)}Q${e(-0.5, -0.6)} ${e(-0.6, 0)}Q${e(-0.7, 0.35)} ${e(-0.98, 0.3)}Z`,
		f: `M${e(-1.02, 0.75)}Q${e(-1.35, -1.1)} ${e(0, -1.17)}Q${e(1.25, -1.1)} ${e(1.02, 0.5)}Q${e(0.95, -0.35)} ${e(0.35, -0.72)}Q${e(-0.35, -0.25)} ${e(-0.62, -0.1)}Q${e(-0.72, 0.5)} ${e(-1.02, 0.75)}Z`,
		g: `M${e(-1.02, 0.4)}Q${e(-1.25, -1.1)} ${e(0, -1.15)}Q${e(1.2, -1.1)} ${e(1.02, 0.35)}Q${e(0.95, -0.35)} ${e(0.35, -0.68)}Q${e(-0.3, -0.3)} ${e(-0.7, -0.2)}Q${e(-0.8, 0.3)} ${e(-1.02, 0.4)}Z`,
		b: `M${e(-1.02, 0.3)}Q${e(-1.3, -0.7)} ${e(-0.7, -1.1)}L${e(-0.45, -1.02)}L${e(-0.15, -1.32)}L${e(0.1, -1.08)}L${e(0.5, -1.25)}L${e(0.6, -0.98)}Q${e(1.1, -0.8)} ${e(1, -0.15)}L${e(0.72, -0.55)}L${e(0.45, -0.4)}L${e(0.15, -0.62)}L${e(-0.2, -0.35)}Q${e(-0.65, -0.3)} ${e(-0.68, 0.1)}Z`
	}[k];
	g += P(cap, hair);
	if (o.scarf)
		g +=
			L(
				`M${n(-hw * 0.55)} ${n(sh + 0.5)}Q0 ${n(sh + 4)} ${n(hw * 0.6)} ${n(sh + 0.5)}`,
				o.scarf,
				5.5
			) + L(`M${n(hw * 0.25)} ${n(sh + 3)}l1.500 12`, o.scarf, 4.5);
	const H = o.hat,
		C = o.hatc ?? '#d9566a';
	if (H === 'beanie')
		g +=
			P(
				`M${e(-1.1, -0.25)}Q${e(-1.1, -1.45)} ${e(0, -1.45)}Q${e(1.1, -1.45)} ${e(1.08, -0.3)}Q${e(0, -0.7)} ${e(-1.1, -0.25)}Z`,
				C
			) +
			L(`M${e(-1.02, -0.34)}Q${e(0, -0.78)} ${e(1, -0.4)}`, '#fff', n(hr * 0.3), ' opacity=".85"') +
			`<circle cy="${n(hc - hr * 1.5)}" r="${n(hr * 0.3)}" fill="#fff"/>`;
	if (H === 'straw')
		g +=
			`<ellipse cx="0" cy="${n(hc - hr * 0.55)}" rx="${n(hr * 1.75)}" ry="${n(hr * 0.36)}" fill="#e2b45c"/>` +
			P(
				`M${e(-0.95, -0.6)}Q${e(-0.9, -1.5)} ${e(0, -1.5)}Q${e(0.9, -1.5)} ${e(0.95, -0.6)}Q${e(0, -0.35)} ${e(-0.95, -0.6)}Z`,
				'#f2cd7c'
			) +
			L(`M${e(-0.92, -0.68)}Q${e(0, -0.42)} ${e(0.92, -0.68)}`, C, n(hr * 0.22));
	if (H === 'cap')
		g +=
			P(
				`M${e(-1.05, -0.3)}Q${e(-1.05, -1.3)} ${e(0, -1.3)}Q${e(1.02, -1.3)} ${e(1.05, -0.4)}Z`,
				C
			) + L(`M${e(0.6, -0.38)}L${e(1.6, -0.3)}`, C, n(hr * 0.24));
	if (H === 'tyrol')
		g +=
			L(`M${e(-1.3, -0.55)}Q${e(0, -0.35)} ${e(1.35, -0.6)}`, '#3f5a3a', n(hr * 0.28)) +
			P(
				`M${e(-0.9, -0.55)}L${e(-0.55, -1.5)}Q${e(0, -1.3)} ${e(0.5, -1.5)}L${e(0.9, -0.6)}Z`,
				'#4c6b45'
			) +
			L(`M${e(0.6, -0.9)}L${e(1, -1.9)}`, '#fff', 2) +
			L(`M${e(-0.85, -0.7)}Q${e(0, -0.52)} ${e(0.85, -0.75)}`, '#c9a45a', 1.6);
	if (H === 'pirate')
		g +=
			P(
				`M${e(-1.6, -0.45)}Q${e(-1.2, -1.75)} ${e(0, -1.75)}Q${e(1.2, -1.75)} ${e(1.65, -0.5)}Q${e(0, -0.95)} ${e(-1.6, -0.45)}Z`,
				'#262b45'
			) +
			L(`M${e(-1.55, -0.5)}Q${e(0, -1)} ${e(1.6, -0.55)}`, '#ffd057', 1.6) +
			`<circle cy="${n(hc - hr * 1.28)}" r="2.200" fill="#fff"/>` +
			L(`M-3 ${n(hc - hr * 1.02)}l6-1.500M-3 ${n(hc - hr * 1.17)}l6 1.500`, '#fff', 1) +
			L(`M${e(-1, -0.35)}L${e(0.9, 0.02)}`, '#262b45', 1) +
			`<circle cx="${n(hr * 0.62)}" cy="${n(hc - hr * 0.06)}" r="${n(hr * 0.25)}" fill="#262b45"/>`;
	if (H === 'witch')
		g +=
			P(
				`M${e(-0.85, -0.6)}Q${e(-0.3, -1.6)} ${e(-0.75, -2.7)}Q${e(0.55, -2)} ${e(0.9, -0.65)}Z`,
				C
			) +
			`<ellipse cy="${n(hc - hr * 0.6)}" rx="${n(hr * 1.75)}" ry="${n(hr * 0.32)}" fill="${C}"/>` +
			L(`M${e(-0.75, -0.85)}Q${e(0, -0.68)} ${e(0.8, -0.9)}`, '#ffc34d', 2.4);
	if (H === 'crown')
		g +=
			P(
				`M${e(-0.75, -0.75)}L${e(-0.85, -1.65)}L${e(-0.4, -1.25)}L${e(0, -1.85)}L${e(0.4, -1.25)}L${e(0.85, -1.65)}L${e(0.75, -0.75)}Q${e(0, -0.55)} ${e(-0.75, -0.75)}Z`,
				'#ffd04d'
			) + L(`M${e(0, -1.05)}h.1`, '#ff5d6c', 3);
	if (H === 'clown')
		g +=
			P(
				`M${e(-0.65, -0.85)}L${e(0.1, -2.4)}L${e(0.75, -0.85)}Q${e(0, -0.65)} ${e(-0.65, -0.85)}Z`,
				'#4fc3b0'
			) +
			L(`M${e(0.1, -2.4)}h.1M${e(-0.1, -1.2)}h.1M${e(0.25, -1.55)}h.1`, '#ffe07a', 4) +
			L(
				`M${e(-1, -0.15)}h.1M${e(-1.05, 0.25)}h.1M${e(1, -0.2)}h.1M${e(1.02, 0.2)}h.1`,
				'#ff8a3a',
				n(hr * 0.55)
			) +
			`<circle cx="${n(hr * 0.34)}" cy="${n(hc + hr * 0.2)}" r="${n(hr * 0.22)}" fill="#ff3b3b"/>`;
	if (H === 'hood')
		g += P(
			`M${e(-1.15, 0.85)}Q${e(-1.45, -1.35)} ${e(0.1, -1.42)}Q${e(1.35, -1.3)} ${e(1.12, 0.4)}Q${e(1.05, -0.85)} ${e(0.2, -0.85)}Q${e(-0.7, -0.8)} ${e(-0.72, 0.3)}Q${e(-0.7, 0.8)} ${e(-0.3, 1.05)}Z`,
			C
		);
	g += (o.mid ?? '') + arm(1) + (o.front ?? '');
	const z = r2((h / 100) * 100) / 100;
	if (o.shadow !== null)
		s.add(
			`<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(h * 0.2)}" ry="${n(h * 0.035)}" fill="${o.shadow ?? '#1f2f3f'}" opacity=".28"/>`
		);
	s.add(
		`<g transform="translate(${n(x)} ${n(y)})${o.rot ? `rotate(${o.rot})` : ''}scale(${n(0) === '0' ? r3(f * z) : 1} ${r3(z)})">${g}</g>`
	);
	return hands.map((q) => [x + f * z * q[0], y + z * q[1]]);
}
const r3 = (v) => Math.round(v * 1000) / 1000;
export function dog(s, x, y, z, pose = 'stand', o = {}) {
	const f = o.flip ? -1 : 1,
		A = '#c98544',
		B = '#a5662f',
		W = '#fff3e2',
		E = '#7a4524';
	let g;
	const head = (hx, hy) =>
		`<g transform="translate(${hx} ${hy})">${`<circle r="8" fill="${A}"/>`}${P('M3-7.500Q9-5 9 0Q14 0 14 3Q13 7 5 7Q0 6 1 0Z', W)}${L('M8 6.500q.5 4 2 4', '#f0707a', 3)}<ellipse cx="13" cy="1" rx="2.200" ry="1.800" fill="#2c2230"/>${L('M4-2h.1', '#2c2230', 2.4)}${P('M-3-7Q-10-6-10 5Q-8 10-4 6Q-1 0 0-6Z', E)}</g>`;
	const lgs = (a, c) => L(a, c, 5, ' stroke-linejoin="round"');
	if (pose === 'sit')
		g =
			L('M-13-4Q-23-3-25-12', A, 5) +
			P('M-15 0Q-18-14-4-24Q4-32 11-28Q14-14 10 0Z', A) +
			P('M6-28Q14-26 12-10L7-9Z', W) +
			`<ellipse cx="-6" cy="-8" rx="9" ry="8.500" fill="${B}"/>` +
			lgs('M8-14L9-2h4', A) +
			L('M-5-1.500h7', W, 4) +
			L('M11.500-1.800h2', W, 4.4) +
			L('M4-28Q9-25 14-28', '#e0383f', 3.4) +
			head(11, -36);
	else {
		const run = pose === 'run';
		g =
			L(run ? 'M-19-24Q-28-26-33-36' : 'M-19-25Q-29-27-29-39', A, 5) +
			L(run ? 'M-31.500-33L-33-36' : 'M-29-36V-39', W, 4) +
			lgs(
				run ? 'M-13-17L-22-12L-29-5M12-17L22-14L28-8' : 'M-11-16L-13-8L-10-1.500M8-15L8-1.500',
				B
			) +
			P('M-20-27Q-8-31 8-30Q18-31 20-22Q18-12 8-13Q-4-17-11-12Q-23-11-20-27Z', A) +
			P('M17-28Q22-20 14-13Q8-12 5-14Q14-18 12-28Z', W) +
			lgs(
				run ? 'M-15-17L-18-9L-26-2M14-17L25-19L32-14' : 'M-16-17L-19-8L-16-1.500M14-16L14-1.500',
				A
			) +
			L(run ? 'M-27-2h3M31-14.500l2 1' : 'M-16-1.500h2.500M14-1.500h2.500', W, 4.6) +
			L('M13-26L19-35', A, 11) +
			L('M9.500-29Q16-24 20-27', '#e0383f', 3.4) +
			head(21, -39);
	}
	if (o.scarf) g += P(`M6-30Q14-24 20-28L15-17Z`, o.scarf);
	if (o.front) g += o.front;
	if (o.shadow !== null)
		s.add(
			`<ellipse cx="${n(x)}" cy="${n(y + (o.lift ?? 0))}" rx="${n(25 * z)}" ry="${n(3 * z)}" fill="${o.shadow ?? '#1f2f3f'}" opacity=".28"/>`
		);
	s.add(`<g transform="translate(${n(x)} ${n(y)})scale(${r3(f * z)} ${r3(z)})">${g}</g>`);
}
// Schirm, Griff bei 0,0
export const umbrella = (c1, c2) =>
	L('M0 6V-52', '#5a4a4a', 2) +
	P(
		'M-38-44Q-34-74 0-76Q34-74 38-44Q31-50 25-44Q19-50 12.500-44Q6-50 0-44Q-6-50-12.500-44Q-19-50-25-44Q-31-50-38-44Z',
		c1
	) +
	P('M-12.500-44Q-12-68 0-76Q12-68 12.500-44Q6-50 0-44Q-6-50-12.500-44Z', c2) +
	L('M0-76v-4', '#5a4a4a', 2);
