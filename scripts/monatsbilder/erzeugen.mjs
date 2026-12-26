// Erzeugt die zwölf Monatsbilder des Kalenders (App und Website). Zufall mit festem Startwert,
// das Ergebnis ist also bei jedem Lauf gleich.
import { writeFileSync } from 'node:fs';
import * as l from './zeichnen.mjs';
import { person, dog, umbrella } from './familie.mjs';
const { Svg, hill, rng, n, i, P, L, dot } = l;
const S = {};
const W1 = {
	m: {
		coat: 1,
		top: '#2f6f9f',
		leg: '#3a4257',
		hat: 'beanie',
		hatc: '#d8573f',
		scarf: '#f0b64a',
		mitten: '#5a3b30',
		boots: 1
	},
	f: {
		coat: 1,
		top: '#c8456a',
		leg: '#4a4668',
		hat: 'beanie',
		hatc: '#3f8f8a',
		scarf: '#3f8f8a',
		mitten: '#3f8f8a',
		boots: 1
	},
	g: {
		coat: 1,
		top: '#8a5cc0',
		leg: '#5a3f7f',
		hat: 'beanie',
		hatc: '#f07a9a',
		scarf: '#f07a9a',
		mitten: '#f07a9a',
		boots: 1
	},
	b: {
		coat: 1,
		top: '#e58a2f',
		leg: '#35507a',
		hat: 'beanie',
		hatc: '#3f86c9',
		scarf: '#3f86c9',
		mitten: '#3f86c9',
		boots: 1
	}
};

S['01'] = (s) => {
	s.sky([0, '#7fa6d6'], [0.35, '#b9c9e8'], [0.58, '#f6d3cf'], [0.75, '#ffe6c9']);
	s.glow(815, 170, 330, '#ffe2ae', 0.95);
	s.add('<circle cx="815" cy="150" r="17" fill="#fffaf0"/>');
	l.streaks(
		s,
		[
			[330, 58, 420, 7],
			[620, 84, 300, 5],
			[980, 66, 380, 8],
			[140, 96, 240, 5]
		],
		'#fff',
		0.5
	);
	l.mountains(
		s,
		[
			[-30, 170],
			[60, 128],
			[130, 160],
			[235, 108],
			[320, 158],
			[420, 125],
			[530, 170],
			[660, 140],
			[760, 182],
			[900, 150],
			[990, 172],
			[1090, 112],
			[1230, 175]
		],
		230,
		s.lin([
			[0, '#e9d3df'],
			[1, '#c6cfe8']
		]),
		'#a9b6db',
		5,
		{ dir: -1, noGully: 1 }
	);
	l.mountains(
		s,
		[
			[60, 215],
			[180, 140],
			[225, 158],
			[345, 62],
			[415, 128],
			[470, 92],
			[560, 168],
			[660, 215]
		],
		232,
		s.lin([
			[0, '#fff6ef'],
			[0.45, '#f7dcd8'],
			[1, '#c9d3ec']
		]),
		s.lin([
			[0, '#8299cc'],
			[1, '#a9bbe0']
		]),
		11,
		{ dir: -1 }
	);
	l.mountains(
		s,
		[
			[880, 215],
			[985, 122],
			[1025, 146],
			[1105, 84],
			[1240, 190]
		],
		232,
		s.lin([
			[0, '#fff3ea'],
			[0.5, '#f3d9da'],
			[1, '#c9d3ec']
		]),
		s.lin([
			[0, '#8299cc'],
			[1, '#a9bbe0']
		]),
		8,
		{ dir: 1 }
	);
	s.mist(160, 70, '#fff1e6', 0.75);
	const a = hill(206, 8, 170, 3),
		b = hill(218, 9, 230, 9),
		c = hill(240, 9, 330, 14),
		d = hill(280, 8, 420, 20);
	l.forest(s, a, 95, 14, 30, '#93a9cd', 4);
	s.hill(
		a,
		s.lin([
			[0, '#d5def1'],
			[1, '#e9eef9']
		])
	);
	s.mist(180, 44, '#f7ecf0', 0.7);
	l.forest(s, b, 70, 22, 44, '#5f7fa8', 7, -10, 1210, '', (x) => (x > 450 && x < 860 ? 0 : 1));
	s.hill(
		b,
		s.lin([
			[0, '#e6ecf8'],
			[0.4, '#d3def1'],
			[1, '#f2f5fc']
		])
	);
	s.hill(
		c,
		s.lin([
			[0, '#fff8f1'],
			[0.25, '#e4ebf8'],
			[1, '#c9d7ee']
		])
	);
	s.add('<g transform="translate(-190 0)">');
	l.house(s, 668, 246, 58, { wall: '#9a5540', side: '#74392f', snow: '#eef3fb', glow: '#ffcf7a' });
	s.line('M711 186c-9-10 9-15 1-27c-7-10 8-16 5-30', '#fff', 6, ' opacity=".55"');
	s.path(
		'M690 250C700 262 640 268 600 282S520 306 500 330H640C640 300 700 285 716 268Q722 256 706 249Z',
		'#c3d2ec',
		' opacity=".7"'
	);
	s.add('</g>');
	const f = [1, 2, 3].map((q) => l.snowFir(s, q).id);
	for (const [x, y, z, v] of [
		[392, 252, 0.55, 0],
		[425, 258, 0.7, 1],
		[900, 250, 0.6, 2],
		[936, 256, 0.82, 0],
		[560, 250, 0.55, 1]
	])
		s.use(f[v], x, y, z, v === 1);
	s.hill(
		d,
		s.lin([
			[0, '#ffffff'],
			[0.4, '#dfe8f7'],
			[1, '#c4d3ec']
		])
	);
	const near = [
		[70, 288, 1.2, 0],
		[140, 296, 1.65, 1],
		[212, 292, 1.15, 2],
		[960, 288, 1.15, 1],
		[1030, 298, 1.75, 2],
		[1105, 292, 1.35, 0],
		[1165, 300, 1.7, 1]
	];
	for (const [x, y, z] of near)
		s.add(
			`<ellipse cx="${n(x - 22 * z)}" cy="${y}" rx="${n(40 * z)}" ry="5" fill="#9fb4da" opacity=".5"/>`
		);
	for (const [x, y, z, v] of near) s.use(f[v], x, y, z);
	s.add('<g transform="translate(135 0)">');
	{
		const y = 272,
			sh = { shadow: '#7f97cc' };
		s.add('<ellipse cx="482" cy="273" rx="36" ry="4" fill="#7f97cc" opacity=".4"/>');
		s.line('M452 271H508Q518 270 517 259M462 271V261M480 271V261M498 271V261', '#8a5230', 3);
		s.line('M454 260H507', '#c98a4a', 5);
		person(s, 'b', 474, 262, 49, {
			...W1.b,
			drop: 36,
			feet: [
				[36, 0],
				[40, 2]
			],
			hands: [
				[22, -6],
				[26, -8]
			],
			shadow: null
		});
		const [, r] = [
			0,
			person(s, 'm', 566, y, 74, {
				...W1.m,
				...sh,
				feet: [
					[-15, -1],
					[13, 0]
				],
				hands: [
					[-24, -48],
					[15, -48]
				]
			})
		];
		s.line(`M516 261Q535 254 ${n(r[0][0])} ${n(r[0][1])}`, '#5a4033', 1.4);
		person(s, 'g', 604, y + 2, 50, {
			...W1.g,
			...sh,
			feet: [
				[-11, 0],
				[10, 0]
			],
			hands: [
				[-20, -42],
				[22, -52]
			]
		});
		person(s, 'f', 638, y, 69, {
			...W1.f,
			...sh,
			feet: [
				[-12, 0],
				[11, 0]
			],
			hands: [
				[-20, -42],
				[17, -48]
			]
		});
		dog(s, 700, y + 1, 0.8, 'run', { ...sh, scarf: '#d8573f' });
	}
	s.add('</g>');
	l.dots(s, 60, '#fff', 3.4, 5, [0, 0, 1200, 300], ' opacity=".9"');
	l.dots(s, 90, '#fff', 2, 6, [0, 0, 1200, 300], ' opacity=".8"');
	s.glow(815, 160, 420, '#ffd9a0', 0.22);
};

S['02'] = (s) => {
	s.sky([0, '#4b4f94'], [0.35, '#8a7fc0'], [0.6, '#e0a9c6'], [0.78, '#ffd3b8']);
	l.dots(s, 40, '#fff', 1.6, 3, [0, 0, 1200, 100], ' opacity=".7"');
	s.glow(420, 105, 130, '#fff3e2', 0.65);
	s.add(
		'<circle cx="420" cy="105" r="21" fill="#fffaf2"/><path d="M412 97h.1M427 111h.1M418 114h.1" stroke="#ead9d6" stroke-width="6" stroke-linecap="round"/>'
	);
	l.streaks(
		s,
		[
			[760, 118, 420, 7],
			[240, 138, 360, 6],
			[1040, 150, 360, 6]
		],
		'#ffd9d6',
		0.5
	);
	const a = hill(196, 14, 210, 5),
		b = hill(214, 9, 200, 8),
		c = hill(240, 9, 300, 2),
		d = hill(282, 7, 400, 7);
	s.hill(hill(176, 26, 190, 21, 3), '#b896c6', 20);
	l.forest(s, a, 110, 14, 28, '#8d7db8', 14);
	s.hill(a, '#cdb6db');
	s.mist(170, 50, '#ffdcd6', 0.65);
	l.forest(s, b, 70, 26, 52, '#625c9e', 17, -10, 1210, '', (x) => (x > 410 && x < 670 ? 0 : 1));
	s.hill(
		b,
		s.lin([
			[0, '#f3dfee'],
			[0.5, '#d5cbe8'],
			[1, '#e9e4f5']
		])
	);
	// Dorf
	s.add('<g transform="translate(-175 0)">');
	l.church(s, 742, 226, 92, '#7a6b9f', '#4a4279', '#ffd98a', '#f1e8f6');
	l.house(s, 610, 230, 42, { wall: '#c07a86', side: '#8a5272', snow: '#f3ecf8', glow: '#ffc27a' });
	l.house(s, 672, 238, 50, { wall: '#d19a6e', side: '#8f5f6b', snow: '#f3ecf8', glow: '#ffc27a' });
	l.house(s, 802, 236, 46, { wall: '#7f8fc2', side: '#5a649c', snow: '#f3ecf8', glow: '#ffc27a' });
	s.add('</g>');
	s.hill(
		c,
		s.lin([
			[0, '#fff3f1'],
			[0.3, '#e3daf0'],
			[1, '#c3bce2']
		])
	);
	const f = [4, 5].map((q) => l.snowFir(s, q, ['#2f3a72', '#4b5796'], ['#fdf2f4', '#c6c0e4']).id);
	for (const [x, y, z, v] of [
		[330, 254, 0.75, 0],
		[372, 258, 0.95, 1],
		[930, 254, 0.8, 1],
		[975, 258, 1, 0]
	])
		s.use(f[v], x, y, z);
	s.hill(
		d,
		s.lin([
			[0, '#fff9f7'],
			[0.4, '#e4dcf2'],
			[1, '#c4bde4']
		])
	);
	// Birken
	const r = rng(9);
	for (const [x, y, h, q] of [
		[96, 296, 250, 3],
		[150, 290, 210, 5],
		[1062, 292, 230, 8],
		[1130, 298, 270, 12]
	]) {
		s.add(
			l.branches(x, y - h * 0.5, h * 0.17, h * 0.02, 4, q, 0.42).svg('#6b5f8c', ' opacity=".85"')
		);
		s.path(
			`M${x - 6} ${y}Q${x - 4} ${y - h / 2} ${x - 1.5} ${y - h}h3Q${x + 4} ${y - h / 2} ${x + 7} ${y}Z`,
			s.lin(
				[
					[0, '#fff'],
					[0.5, '#f4eef6'],
					[1, '#a59bc6']
				],
				false
			)
		);
		let k = '';
		for (let j = 0; j < 13; j++)
			k += `M${n(x + r.r(-5, 1))} ${n(y - r.r(8, h * 0.8))}h${n(r.r(2, 5))}`;
		s.line(k, '#4d446f', 2.2);
	}
	s.use(f[0], 32, 300, 1.5);
	s.use(f[1], 1185, 302, 1.7);
	s.add('<g transform="translate(165 0)">');
	{
		const y = 270,
			sh = { shadow: '#8a7fc0' };
		person(s, 'm', 468, y, 73, {
			...sh,
			coat: 1,
			top: '#a8323f',
			leg: '#2f3350',
			hat: 'pirate',
			boots: 1,
			shoe: '#262b45',
			hands: [
				[-17, -44],
				[25, -98]
			],
			deco: (w, a, b) =>
				L(`M-5 ${a + 2}L0 ${a + 14}L5 ${a + 2}`, '#fff', 3) +
				L(`M${-w} ${b - 6}H${w}`, '#ffd057', 3)
		});
		person(s, 'g', 505, y + 2, 51, {
			...sh,
			dress: 1,
			top: '#ff8fb8',
			leg: '#fff',
			hat: 'crown',
			cape: '#c65a9a',
			hands: [
				[-20, -44],
				[24, -74]
			],
			front:
				L('M24-74L31-94', '#ffe9a8', 2.4) +
				P('M31-106l3 7 7 .5-5.500 4.500 2 7-6.500-4-6.500 4 2-7-5.500-4.500 7-.5Z', '#ffd84d')
		});
		person(s, 'b', 543, y + 2, 49, {
			...sh,
			top: '#ffc34d',
			leg: '#4f7fe0',
			hat: 'clown',
			shoe: '#e0383f',
			hands: [
				[-22, -74],
				[24, -72]
			],
			feet: [
				[-8, 0],
				[9, -3]
			],
			deco: (w, a, b) =>
				L(`M-5 ${a + 11}h.1M5 ${a + 17}h.1M-4 ${b - 3}h.1`, '#ff5d6c', 5) +
				L(`M${-w * 0.7} ${a + 1}H${w * 0.7}`, '#fff', 5)
		});
		person(s, 'f', 582, y, 68, {
			...sh,
			flip: 1,
			dress: 1,
			top: '#6a3f9f',
			leg: '#ff9a56',
			hat: 'witch',
			hatc: '#4a2a7a',
			hands: [
				[-17, -46],
				[24, -96]
			],
			deco: (w, a, b) => L(`M${-w * 0.8} ${b - 6}H${w * 0.8}`, '#ffc34d', 3)
		});
		dog(s, 628, y + 3, 0.8, 'sit', {
			...sh,
			flip: 1,
			front:
				L('M4-28Q9-23 16-28', '#4fc3b0', 6) +
				L('M5-27h.1M10-25h.1M15-27h.1', '#ffd84d', 3.4) +
				P('M6-43L9-56L15-44Z', '#ff6f7d') +
				L('M9-56h.1', '#ffd84d', 4)
		});
	}
	s.add('</g>');
	// Wimpelketten
	const cols = ['#ff6f7d', '#ffc34d', '#4fc3b0', '#7f8cff', '#ff9a56'];
	const chain = (x1, y1, x2, y2, sag, m, off) => {
		const q = (t) => {
			const u = 1 - t;
			return [
				u * u * x1 + (2 * u * t * (x1 + x2)) / 2 + t * t * x2,
				u * u * y1 + 2 * u * t * sag + t * t * y2
			];
		};
		s.line(`M${x1} ${y1}Q${(x1 + x2) / 2} ${sag} ${x2} ${y2}`, '#fff4ea', 1.8);
		const g = cols.map(() => '');
		for (let j = 0; j < m; j++) {
			const a = q((j + 0.12) / m),
				b = q((j + 0.88) / m),
				len = 17;
			g[(j + off) % 5] +=
				`M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}L${n((a[0] + b[0]) / 2 + 1.5)} ${n((a[1] + b[1]) / 2 + len)}Z`;
		}
		g.forEach((d, j) => s.path(d, cols[j]));
	};
	chain(150, 88, 640, 40, 175, 22, 0);
	chain(640, 40, 1064, 86, 165, 19, 2);
	s.glow(720, 220, 380, '#ffb98a', 0.2);
	const k = cols.map(() => '');
	for (let j = 0; j < 90; j++) {
		const a = r() * 3;
		k[j % 5] +=
			`M${i(r.r(180, 1050))} ${i(r.r(20, 270))}l${n(Math.cos(a) * 3.5)} ${n(Math.sin(a) * 3.5)}`;
	}
	k.forEach((d, j) => s.line(d, cols[j], 3.2, ' opacity=".9"'));
	cols.slice(0, 4).forEach((c, j) => {
		const x = [505, 585, 905, 850][j],
			y = [120, 98, 100, 118][j];
		s.line(`M${x} ${y}q9 6 0 12t0 12t0 12t0 12`, c, 3);
	});
	l.dots(s, 50, '#fff', 2.4, 8, [0, 0, 1200, 300], ' opacity=".8"');
};

S['03'] = (s) => {
	s.sky([0, '#7dbde4'], [0.4, '#bfe2ee'], [0.68, '#fdf3d3']);
	s.glow(480, 120, 300, '#fff3bf', 0.95);
	s.add('<circle cx="480" cy="112" r="22" fill="#fffdf0"/>');
	l.cloud(s, 250, 100, 150, 3, '#fff', '#cfe0ee', 0.95);
	l.cloud(s, 690, 78, 120, 5, '#fff', '#d5e4ee', 0.9);
	l.cloud(s, 1085, 108, 170, 8, '#fff', '#c9dcec', 0.95);
	l.mountains(
		s,
		[
			[560, 205],
			[690, 140],
			[740, 158],
			[850, 118],
			[930, 160],
			[1010, 136],
			[1120, 180],
			[1220, 160],
			[1240, 170]
		],
		215,
		s.lin([
			[0, '#f4f8fb'],
			[0.6, '#b9d3e2'],
			[1, '#bcd9d8']
		]),
		'#93b7d0',
		7,
		{ dir: 1 }
	);
	const a = hill(196, 12, 200, 6),
		b = hill(212, 12, 260, 12),
		c = hill(236, 10, 330, 5),
		d = hill(270, 7, 400, 9);
	s.mist(160, 50, '#fffbe6', 0.7);
	l.forest(s, a, 90, 10, 22, '#7fae9f', 3);
	s.hill(a, '#a9cf9f');
	s.hill(
		b,
		s.lin([
			[0, '#c3dd8e'],
			[0.6, '#8fc076']
		])
	);
	l.patch(s, 235, 222, 120);
	l.patch(s, 560, 214, 90);
	l.patch(s, 1040, 222, 130);
	s.hill(
		c,
		s.lin([
			[0, '#b5d877'],
			[0.5, '#7fb560'],
			[1, '#5a9a4c']
		])
	);
	l.patch(s, 330, 249, 110);
	l.patch(s, 1010, 254, 110);
	// Bach
	// Weide mit Kätzchen
	const t = l.branches(880, 262, 46, 13, 5, 23, 0.5, 0.1);
	s.add(`<ellipse cx="905" cy="262" rx="60" ry="6" fill="#4c8542" opacity=".5"/>`);
	s.add(t.svg('#6e5444'));
	s.add(t.svg('#9a7a5f', ' transform="translate(-1.2 0)" opacity=".35"'));
	const r = rng(3);
	let k1 = '',
		k2 = '';
	for (const [x, y] of t.tips)
		for (let j = 0; j < 2; j++) {
			const u = x + r.r(-5, 5),
				v = y + r.r(-4, 6);
			k1 += `M${n(u)} ${n(v)}l1-3`;
			k2 += dot(u - 0.6, v - 2.5);
		}
	s.line(k1, '#d9dfae', 5);
	s.line(k2, '#fffbe0', 2.6);
	s.hill(
		d,
		s.lin([
			[0, '#8cc45e'],
			[0.5, '#5fa146'],
			[1, '#3f7f39']
		])
	);
	l.grass(s, d, 260, 8, 18, '#76b44e', 5);
	s.path(
		'M668 233C630 240 706 250 676 262S560 284 500 330H690C700 300 790 280 764 262S664 244 682 233Z',
		'#4b8a44'
	);
	s.path(
		'M670 233C636 241 712 250 682 263S572 286 516 330H676C688 298 778 280 756 263S660 243 680 233Z',
		s.lin([
			[0, '#eefaf9'],
			[0.45, '#8ccbe2'],
			[1, '#4b9cc9']
		])
	);
	s.line(
		'M690 252q20 4 34 10M672 276q-24 9-46 20M722 274q-18 9-30 18M620 304q-14 7-24 14M660 300q-8 6-12 14',
		'#fff',
		2,
		' opacity=".75"'
	);
	s.add('<g transform="translate(17 0)">');
	{
		const y = 266,
			sh = { shadow: '#2f6a35' };
		person(s, 'm', 478, y, 73, {
			...sh,
			top: '#3f7a9a',
			leg: '#5a5148',
			scarf: '#e0a53a',
			feet: [
				[-12, 0],
				[11, 0]
			],
			hands: [
				[-17, -46],
				[18, -44]
			]
		});
		person(s, 'f', 510, y, 68, {
			...sh,
			coat: 1,
			top: '#e2707a',
			leg: '#41527a',
			scarf: '#fff1d6',
			boots: 1,
			shoe: '#7a4a35',
			feet: [
				[-11, 0],
				[11, 0]
			],
			hands: [
				[-19, -44],
				[18, -46]
			]
		});
		person(s, 'g', 551, y + 2, 50, {
			...sh,
			coat: 1,
			top: '#ffce3a',
			leg: '#4f74b0',
			boots: 1,
			shoe: '#e5516a',
			hands: [
				[-16, -40],
				[20, -52]
			],
			front:
				L('M20-46Q19-56 15-66M20-46Q21-58 21-69M20-46Q23-56 28-64', '#4f9a45', 1.8) +
				L('M15-68v-3M28-66v-3', '#9a6be0', 7) +
				L('M21-71v-3', '#ffcb3d', 7)
		});
		person(s, 'b', 589, y - 6, 49, {
			shadow: null,
			coat: 1,
			top: '#4f9a6a',
			leg: '#35507a',
			boots: 1,
			shoe: '#e0632f',
			hands: [
				[-24, -70],
				[24, -72]
			],
			feet: [
				[-10, -3],
				[12, -6]
			]
		});
		s.add('<ellipse cx="590" cy="269" rx="21" ry="3.500" fill="#8ccbe2"/>');
		s.line('M572 264l-5-6M578 263l-2-7M602 263l3-7M608 265l6-5', '#d9f2fa', 2.4);
		dog(s, 735, y + 1, 0.8, 'run', { ...sh, flip: 1 });
	}
	s.add('</g>');
	const croc = (a, b, c) =>
		s.sym(
			L('M0 0Q-1-8 0-16', '#8fbf6a', 2.4) +
				L('M-2 1Q-6-9-10-15M2 1Q5-9 11-14M1 1Q2-10 5-19', '#3f8a3c', 1.6) +
				P(
					'M-5.500-16C-9-24-8-32-5-37C-1-33 1-28 0-16ZM5.500-16C9-24 8-32 5-37C1-33-1-28 0-16Z',
					b
				) +
				L('M0-22V-33', '#ff9a2e', 2.6) +
				P('M0-12C-8-15-7-27 0-36C7-27 8-15 0-12Z', a) +
				L('M0-15V-29M-2.500-16Q-4-22-2.500-27M2.500-16Q4-22 2.500-27', c, 0.7, ' opacity=".7"')
		);
	const v = croc('#9a6be0', '#7647c4', '#5a2fa8'),
		v2 = croc('#c3a0f2', '#a279e2', '#7e55c8'),
		w = croc('#ffffff', '#dfe0f4', '#b9b4dc'),
		g = croc('#ffcb3d', '#f2a91c', '#d88a10');
	const snow = s.sym(
		L('M0 0Q-1-18 3-26Q7-31 9-25', '#4f9a45', 1.7) +
			L('M-1 0Q-5-12-8-18M1 0Q4-12 4-17', '#3f8a3c', 2) +
			P('M9-26C4-22 4-15 6-12L9-16L12-12C14-15 14-22 9-26Z', '#fff') +
			P('M9-27a2.500 2.500 0 0 1 2.500 3h-5a2.500 2.500 0 0 1 2.500-3Z', '#6fb457')
	);
	const gr = (ids, m, sd, x1, x2, z1, z2) =>
		l.flowers(s, ids, m, sd, (x, t) => d(x) + 4 + t * 30, z1, z2, x1, x2);
	gr([v, v2, w], 34, 3, 40, 400, 0.6, 1.25);
	gr([g, v, snow], 22, 5, 760, 1180, 0.6, 1.25);
	gr([w, v2, snow, v], 20, 8, 960, 1190, 0.6, 1.2);
	gr([snow, g], 9, 12, 340, 400, 0.7, 1.1);
	l.birds(s, [
		[560, 96, 1],
		[590, 106, 0.8],
		[625, 92, 0.7]
	]);
	s.glow(480, 130, 460, '#fff0b0', 0.22);
};

S['04'] = (s) => {
	s.sky([0, '#6f9cc6'], [0.4, '#a9cbe2'], [0.7, '#f4eee6']);
	const rb = ['#f08a8a', '#f6b26b', '#f7e07a', '#9fd796', '#86c5ea', '#a99ae0'];
	s.add(
		`<g fill="none" stroke-width="7" opacity=".62">${rb.map((c, j) => `<circle cx="470" cy="300" r="${232 - j * 7}" stroke="${c}"/>`).join('')}</g>`
	);
	s.glow(470, 300, 190, '#fff', 0.35);
	l.cloud(s, 190, 104, 300, 5, '#a9b9cf', '#6d83a4', 0.95);
	l.cloud(s, 60, 84, 220, 9, '#c4d0df', '#8094b3', 0.95);
	l.cloud(s, 1060, 96, 190, 2, '#fff', '#d3dfec', 0.95);
	l.cloud(s, 640, 82, 100, 6, '#fff', '#dbe6f0', 0.8);
	const r = rng(5);
	let q = '';
	for (let j = 0; j < 75; j++) {
		const z = r.r(7, 15);
		q += `M${i(r.r(30, 320))} ${i(r.r(112, 205))}l${n(-z * 0.3)} ${n(z)}`;
	}
	s.line(q, '#6c8fb5', 1.4, ' opacity=".6"');
	const a = hill(194, 14, 190, 16),
		b = hill(210, 10, 230, 6),
		c = hill(232, 10, 300, 10),
		d = hill(276, 8, 420, 3);
	s.hill(hill(178, 18, 170, 31), '#a6c4cd');
	l.forest(s, a, 80, 8, 18, '#7faf95', 9);
	s.hill(a, '#a5cf90');
	s.mist(170, 40, '#fdf6ec', 0.6);
	s.hill(
		b,
		s.lin([
			[0, '#c9e28c'],
			[0.7, '#96c974']
		])
	);
	l.church(s, 560, 214, 58, '#fbf4ea', '#b5563f', '#8aa4b8');
	[
		[520, 220, 24],
		[612, 219, 26],
		[650, 222, 22],
		[486, 222, 20]
	].forEach(([x, y, w], j) =>
		l.house(s, x, y, w, {
			wall: ['#fff3dc', '#f6dfc6'][j % 2],
			side: '#dcc4a8',
			roof: '#c4644a',
			win: '#7f94a6',
			chim: false
		})
	);
	s.hill(
		c,
		s.lin([
			[0, '#b8dc7c'],
			[0.5, '#83be63'],
			[1, '#5fa54e']
		])
	);
	const pk = ['#c96a96', '#e58fb2', '#f4aec8', '#fbcfdd', '#fff0f4'];
	const small = s.sym(
		L('M0 0Q1-14 0-26M0-16L-8-26M0-18L8-28', '#6a4a44', 3.4) +
			l.crown(
				[
					[0, -40, 16],
					[-13, -32, 11],
					[13, -33, 12]
				],
				pk,
				110,
				5,
				4
			)
	);
	[
		[380, 1],
		[440, 0.85],
		[300, 0.8],
		[250, 0.95],
		[1110, 1.25],
		[1170, 1.1],
		[80, 1.05],
		[140, 0.9]
	].forEach(([x, z], j) => {
		s.add(
			`<ellipse cx="${x + 6}" cy="${n(c(x) + 6)}" rx="${n(22 * z)}" ry="3" fill="#4d8f45" opacity=".45"/>`
		);
		s.use(small, x, c(x) + 6, z, j % 2);
	});
	s.hill(
		d,
		s.lin([
			[0, '#93cc63'],
			[0.5, '#62a94a'],
			[1, '#3f873b']
		])
	);
	s.add('<ellipse cx="905" cy="288" rx="150" ry="13" fill="#3a7a3a" opacity=".45"/>');
	s.path(
		'M868 292C884 270 880 240 876 214L858 176L870 172L888 204L900 160L912 162L904 212L944 176L952 184L910 232C906 256 910 276 926 292Q898 286 868 292Z',
		s.lin([
			[0, '#5c3d38'],
			[1, '#8a6252']
		])
	);
	s.line('M888 284Q892 250 888 222M900 280Q900 255 902 236', '#4a302d', 2, ' opacity=".6"');
	s.add(
		l.crown(
			[
				[890, 128, 50],
				[835, 152, 40],
				[948, 146, 44],
				[800, 178, 25],
				[992, 172, 27],
				[862, 108, 32],
				[925, 104, 32],
				[900, 165, 28]
			],
			pk,
			950,
			9,
			7,
			[-0.55, -0.83]
		)
	);
	l.grass(s, d, 230, 7, 16, '#7fc055', 5);
	const da = s.sym(
		L('M0 0V-10', '#3f8a3c', 1.5) +
			L(
				'M0-14l0-3.500M0-10l0 3.500M-2-12l-3.500 0M2-12l3.500 0M-1.400-13.400l-2.400-2.400M1.400-13.400l2.400-2.400M-1.400-10.600l-2.400 2.400M1.400-10.600l2.400 2.400',
				'#fff',
				2.4
			) +
			`<circle cy="-12" r="2.600" fill="#ffc83a"/>`
	);
	l.flowers(s, [da], 46, 12, (x, t) => d(x) + 6 + t * 34, 0.7, 1.4);
	{
		const y = 270,
			sh = { shadow: '#2a5f30' };
		person(s, 'f', 628, y, 68, {
			...sh,
			coat: 1,
			top: '#3f9a9a',
			leg: '#41527a',
			boots: 1,
			shoe: '#c8456a',
			hands: [
				[-15, -44],
				[18, -58]
			]
		});
		person(s, 'm', 657, y, 73, {
			...sh,
			flip: 1,
			coat: 1,
			top: '#4a6a9f',
			leg: '#4a4a58',
			boots: 1,
			shoe: '#3a3f4a',
			hands: [
				[-16, -44],
				[16, -62]
			],
			mid: `<g transform="translate(16 -66)scale(1.180)">${umbrella('#e2504a', '#ff8a72')}</g>`
		});
		person(s, 'g', 706, y + 2, 50, {
			...sh,
			coat: 1,
			top: '#ffce3a',
			leg: '#5a7fc0',
			hat: 'hood',
			hatc: '#ffce3a',
			boots: 1,
			shoe: '#e5516a',
			hands: [
				[-20, -44],
				[20, -54]
			]
		});
		person(s, 'b', 746, y - 7, 49, {
			shadow: null,
			coat: 1,
			top: '#f08a3a',
			leg: '#35507a',
			hat: 'hood',
			hatc: '#f08a3a',
			boots: 1,
			shoe: '#3f7f5a',
			hands: [
				[-25, -72],
				[25, -74]
			],
			feet: [
				[-11, -3],
				[12, -6]
			]
		});
		s.add('<ellipse cx="747" cy="271" rx="25" ry="4" fill="#a9d6e8"/>');
		s.line('M726 266l-6-7M733 264l-3-8M761 264l3-8M768 266l7-6', '#e6f6fb', 2.4);
		dog(s, 800, y + 4, 0.8, 'stand', { ...sh, flip: 1 });
	}
	let pt = '',
		p2 = '';
	for (let j = 0; j < 60; j++) pt += `M${i(r.r(740, 1190))} ${i(r.r(150, 300))}l2.500 1.500`;
	for (let j = 0; j < 70; j++) p2 += `M${i(r.r(780, 1040))} ${i(r.r(283, 300))}l3 .5`;
	s.line(pt, '#ffd9e5', 3.2);
	s.line(p2, '#f9c3d5', 2.8, ' opacity=".9"');
	s.glow(1000, 60, 420, '#fff3cf', 0.3);
};

S['05'] = (s) => {
	s.sky([0, '#3f97dc'], [0.45, '#93cdf0'], [0.7, '#eaf7f3']);
	s.glow(900, 70, 260, '#fffbd6', 0.9);
	s.add('<circle cx="900" cy="98" r="22" fill="#fffef0"/>');
	l.cloud(s, 330, 118, 190, 4, '#fff', '#c5dcf0');
	l.cloud(s, 1080, 136, 150, 12, '#fff', '#cfe2f1', 0.95);
	l.cloud(s, 640, 96, 110, 15, '#fff', '#d3e6f3', 0.9);
	l.cloud(s, 90, 100, 130, 7, '#fff', '#cfe2f1', 0.9);
	const a = hill(188, 14, 200, 11),
		b = hill(202, 10, 240, 4),
		c = hill(226, 9, 300, 13),
		d = hill(262, 7, 420, 6);
	s.hill(hill(170, 16, 180, 41), '#9fcadb');
	s.hill(a, '#8fc48f');
	l.forest(s, a, 60, 8, 16, '#6fae85', 19);
	s.mist(166, 36, '#f4fbef', 0.5);
	s.hill(
		b,
		s.lin([
			[0, '#a9d978'],
			[0.8, '#80c160']
		])
	);
	// Rapsfelder
	s.path(
		`M30 ${n(b(30) + 4)}Q180 ${n(b(180) - 4)} 330 ${n(b(330) + 5)}L390 226Q200 222 -20 232V214Z`,
		s.lin([
			[0, '#ffe25a'],
			[1, '#f3c321']
		])
	);
	s.path(
		`M880 ${n(b(880) + 5)}Q1020 ${n(b(1020))} 1220 ${n(b(1220) + 4)}V236Q1040 226 820 230Z`,
		s.lin([
			[0, '#ffe25a'],
			[1, '#f3c321']
		])
	);
	const gr = ['#3a7d3c', '#4f9a46', '#6db653', '#93d066', '#bfe583'];
	const tr = s.sym(
		L('M0 0V-22', '#6a4c3a', 4) +
			l.crown(
				[
					[0, -38, 17],
					[-13, -29, 12],
					[13, -30, 12]
				],
				gr,
				120,
				5,
				8
			)
	);
	[
		[60, 0.7],
		[98, 0.9],
		[420, 0.8],
		[452, 1],
		[812, 0.85],
		[850, 0.7],
		[1150, 1],
		[1185, 0.8]
	].forEach(([x, z]) => s.use(tr, x, b(x) + 12, z));
	l.church(s, 596, 222, 66, '#fffaf0', '#c0583e', '#8aa4b8');
	[
		[540, 226, 28],
		[652, 226, 30],
		[698, 229, 26],
		[502, 229, 24]
	].forEach(([x, y, w], j) =>
		l.house(s, x, y, w, {
			wall: ['#fff6e4', '#fde4c4'][j % 2],
			side: '#dfc9ab',
			roof: '#cf6a4b',
			win: '#7f94a6',
			chim: false
		})
	);
	s.hill(
		c,
		s.lin([
			[0, '#b4e070'],
			[0.5, '#7dc255'],
			[1, '#55a342']
		])
	);
	// Maibaum
	{
		const x = 760,
			y = 250;
		s.add(`<ellipse cx="${x - 22}" cy="${y + 1}" rx="34" ry="3" fill="#3f8a3c" opacity=".45"/>`);
		s.line(`M${x} ${y}V104`, '#fff', 6);
		let sp = '';
		for (let j = 0; j < 14; j++) sp += `M${x - 2.6} ${y - 4 - j * 9}l5.200-5`;
		s.line(sp, '#3f7fd0', 3.6);
		s.path(l.conifer(x, 112, 34, rng(4), 6), '#2f7a43');
		const wr = (cy, w) => {
			s.line(
				`M${x - w} ${cy}a${w} ${n(w * 0.26)} 0 1 0 ${2 * w} 0a${w} ${n(w * 0.26)} 0 1 0 ${-2 * w} 0M${x - w} ${cy}L${x} ${cy - w * 0.8}L${x + w} ${cy}`,
				'#3b8a45',
				4.4
			);
			['#ff5d6c', '#ffd34d', '#fff'].forEach((co, j) => {
				let q = '';
				for (let k = 0; k < 4; k++) {
					const an = ((k * 3 + j) / 12) * 6.283;
					q += dot(x + Math.cos(an) * w, cy + Math.sin(an) * w * 0.26);
				}
				s.line(q, co, 4);
			});
			['#ff5d6c', '#4aa0ea', '#ffd34d', '#ff8fb3'].forEach((co, j) => {
				const u = x - w + j * ((2 * w) / 3);
				s.line(`M${n(u)} ${cy + 2}q5 8 1 15t2 14`, co, 2.6);
			});
		};
		wr(152, 24);
		wr(126, 14);
	}
	s.hill(
		d,
		s.lin([
			[0, '#8bd052'],
			[0.5, '#5cae40'],
			[1, '#378836']
		])
	);
	l.grass(s, d, 300, 8, 20, '#84cc50', 5);
	l.grass(s, (x) => d(x) + 26, 200, 10, 24, '#3f9338', 6);
	{
		const y = 262,
			sh = { shadow: '#2a6a30' };
		person(s, 'm', 672, y, 73, {
			...sh,
			top: '#fff',
			leg: '#7a5233',
			shorts: 1,
			braces: '#6a4428',
			hat: 'tyrol',
			hands: [
				[-17, -46],
				[22, -56]
			]
		});
		person(s, 'f', 710, y, 68, {
			...sh,
			flip: 1,
			dress: 1,
			top: '#2f7a5a',
			sleeve: '#fff',
			short: 1,
			apron: '#f3a5b8',
			hands: [
				[-20, -50],
				[20, -58]
			],
			deco: (w, a) => P(`M${-w * 0.7} ${a}H${w * 0.7}L${w * 0.4} ${a + 9}H${-w * 0.4}Z`, '#fff')
		});
		person(s, 'g', 800, y + 1, 51, {
			...sh,
			flip: 1,
			dress: 1,
			top: '#d8455a',
			sleeve: '#fff',
			short: 1,
			apron: '#fff1d6',
			feet: [
				[-10, 0],
				[12, -5]
			],
			hands: [
				[-22, -52],
				[22, -74]
			]
		});
		person(s, 'b', 842, y + 2, 49, {
			...sh,
			flip: 1,
			top: '#fff',
			leg: '#7a5233',
			shorts: 1,
			braces: '#6a4428',
			feet: [
				[-9, 0],
				[12, -5]
			],
			hands: [
				[-24, -70],
				[22, -48]
			]
		});
		s.line('M789 225Q776 190 768 156', '#ff8fb3', 2.4);
		dog(s, 892, y + 3, 0.8, 'run', { ...sh, flip: 1, scarf: '#4aa0ea' });
	}
	const rays = (m, r1, r2, o = 0) => {
		let q = '';
		for (let j = 0; j < m; j++) {
			const a = ((j + o) / m) * 6.283;
			q += `M${n(Math.cos(a) * r1)} ${n(-26 + Math.sin(a) * r1 * 0.8)}L${n(Math.cos(a) * r2)} ${n(-26 + Math.sin(a) * r2 * 0.8)}`;
		}
		return q;
	};
	const dan = s.sym(
		L('M0 0Q2-14 0-24', '#6dae4a', 2) +
			L(rays(16, 3, 9.5), '#f2a90f', 2.3) +
			L(rays(14, 2, 7, 0.5), '#ffce26', 2.2) +
			L(rays(8, 0, 3.5), '#ffe777', 2.2)
	);
	const pu = s.sym(
		L('M0 0Q2-14 0-24', '#8cb86c', 1.6) +
			`<circle cy="-28" r="12.500" fill="#fff" opacity=".38"/>` +
			`<g transform="translate(0 -7)scale(1 1.050)">${L(rays(18, 1, 11), '#fff', 0.7)}</g>` +
			`<circle cy="-28" r="2" fill="#a58a63"/>` +
			L(
				Array.from({ length: 20 }, (_, j) =>
					dot(Math.cos((j / 20) * 6.283) * 12, -28 + Math.sin((j / 20) * 6.283) * 12)
				).join(''),
				'#fff',
				2.6
			)
	);
	l.flowers(s, [dan], 78, 4, (x, t) => d(x) + 8 + t * 38, 0.45, 1.2);
	[
		[230, 288, 1.5],
		[290, 296, 1.9],
		[985, 290, 1.7],
		[1045, 300, 2.1],
		[470, 292, 1.3]
	].forEach(([x, y, z]) => s.use(pu, x, y, z));
	const sd = s.sym(
		L('M0 0l3 9', '#8b7a5c', 0.9) + L('M0 0l-5-4M0 0l0-6M0 0l5-3M0 0l-3-6M0 0l3-5.500', '#fff', 1)
	);
	[
		[380, 196, 1],
		[420, 172, 1.2],
		[470, 186, 0.9],
		[1090, 200, 1.1],
		[1130, 172, 1.2],
		[350, 222, 1.2],
		[1010, 206, 0.9]
	].forEach(([x, y, z]) => s.use(sd, x, y, z));
	l.birds(s, [
		[480, 132, 0.9],
		[505, 140, 0.7]
	]);
};

S['06'] = (s) => {
	s.sky([0, '#5aa5dc'], [0.4, '#a8d3ea'], [0.6, '#ffe9bd'], [0.75, '#ffd798']);
	s.glow(380, 150, 320, '#fff0b5', 1);
	s.add('<circle cx="380" cy="138" r="23" fill="#fffbe6"/>');
	l.streaks(
		s,
		[
			[200, 100, 360, 7],
			[620, 128, 420, 7],
			[1020, 112, 380, 9]
		],
		'#fff6e2',
		0.7
	);
	l.cloud(s, 1090, 100, 150, 4, '#fffaf0', '#e6cfc0', 0.9);
	const a = hill(190, 14, 210, 23),
		b = hill(204, 9, 260, 8),
		c = hill(220, 7, 330, 4),
		d = hill(286, 6, 420, 2);
	s.hill(hill(172, 18, 200, 14), '#a9c3c4');
	s.hill(a, '#8db788');
	l.forest(s, a, 50, 7, 15, '#739f80', 3);
	s.mist(168, 40, '#fff0c8', 0.75);
	s.hill(
		b,
		s.lin([
			[0, '#b5d06f'],
			[0.7, '#84b257']
		])
	);
	const gr = ['#3b6f38', '#4f8a3f', '#73a848', '#a3c75a', '#d8e07d'];
	const tr = s.sym(
		L('M0 0V-22', '#6a4c3a', 4.5) +
			l.crown(
				[
					[0, -40, 18],
					[-15, -30, 13],
					[14, -31, 13]
				],
				gr,
				130,
				5,
				8,
				[-0.8, -0.6]
			)
	);
	[
		[90, 1],
		[130, 0.75],
		[250, 0.7],
		[285, 0.9],
		[1000, 1.2],
		[1045, 0.85],
		[1160, 0.8]
	].forEach(([x, z]) => s.use(tr, x, b(x) + 9, z));
	// Heißluftballons
	const bal = (x, y, z, A, B) => {
		const e = [
			[-22, A],
			[-14, B],
			[-5, A],
			[5, B],
			[14, A],
			[22, 0]
		];
		let g = '';
		for (let j = 0; j < 5; j++) {
			const [x1, co] = e[j],
				x2 = e[j + 1][0];
			g += P(
				`M0-58C${x1 * 1.6}-58 ${x1 * 1.6}-22 ${n(x1 * 0.28)} 0H${n(x2 * 0.28)}C${x2 * 1.6}-22 ${x2 * 1.6}-58 0-58Z`,
				co
			);
		}
		g +=
			P('M0-58C35-58 35-22 6 0H2C22-22 22-52 0-58Z', '#5a2d3a', ' opacity=".16"') +
			L('M-5 1L-4 11M5 1L4 11', '#7a5a42', 1) +
			P('M-5 10h10l-1 8h-8Z', '#9a6a42');
		s.add(`<g transform="translate(${x} ${y})scale(${z})">${g}</g>`);
	};
	bal(770, 168, 1.15, '#ef5b4c', '#ffd56b');
	bal(905, 142, 0.62, '#4a94cf', '#fff3da');
	bal(610, 140, 0.45, '#4fae8f', '#fff3da');
	// Kornfeld
	s.hill(
		c,
		s.lin([
			[0, '#ffe08a'],
			[0.3, '#f2bd52'],
			[1, '#cf8f33']
		])
	);
	for (let j = 0; j < 4; j++)
		l.grass(
			s,
			(x) => c(x) + 8 + j * 16,
			230,
			8 + j * 3,
			14 + j * 5,
			['#f9d781', '#dba444', '#f6cc6c', '#c98a30'][j],
			30 + j,
			-10,
			1210,
			1.6 + j * 0.2
		);
	let ears = '';
	const r = rng(8);
	for (let j = 0; j < 150; j++) {
		const x = r.r(0, 1200);
		ears += `M${i(x)} ${i(c(x) + r.r(18, 60))}l${n(r.r(-1.5, 1.5))}-7`;
	}
	s.line(ears, '#ffe7a3', 3.2);
	s.hill(
		d,
		s.lin([
			[0, '#8fb84e'],
			[1, '#4d8638']
		])
	);
	l.grass(s, (x) => d(x) + 8, 330, 14, 34, '#6da344', 5);
	l.grass(s, (x) => d(x) + 28, 220, 14, 34, '#4a8a3a', 6);
	const pop = (A, B, C) =>
		s.sym(
			L('M0 0Q3-20 0-40', '#4f8a3a', 1.9) +
				L('M1-10q-7-2-9-9M1-16q6-2 8-8', '#4f8a3a', 1.6) +
				P('M0-38C-13-42-18-55-11-61Q-8-65-3-62Q0-67 5-63Q11-65 13-59C17-52 12-42 0-38Z', B) +
				P('M-6-50Q0-59 7-50Q4-44 0-44Q-4-44-6-50Z', '#34162a') +
				L('M-5-53h.1M-1.500-55.500h.1M2.500-55.500h.1M6-53h.1', '#f3c65a', 1.5) +
				P('M0-37C-12-37-19-46-16-56Q-11-55-8-51Q-3-50 1-45Q2-40 0-37Z', A) +
				P('M0-37C12-37 19-46 16-56Q12-56 9-52Q3-50-1-45Q-3-40 0-37Z', A) +
				P('M-15-54Q-15-46-8-41Q-11-47-10-51Q-12-54-15-54Z', C, ' opacity=".75"') +
				L('M0-38Q-1-42 1-45', B, 1)
		);
	const p1 = pop('#f0392f', '#c4211f', '#ff8268'),
		p2 = pop('#ff5a3c', '#d93022', '#ffa184');
	const bud = s.sym(
		L('M0 0Q4-20 2-34Q0-42-4-38', '#4f8a3a', 1.6) +
			P('M-4-39c-4 1-4 9-1 10c4 0 5-7 1-10Z', '#6fa04c')
	);
	const kb = s.sym(
		L('M0 0Q-2-16 0-30', '#5d8a4a', 1.5) +
			L(
				'M0-32l-6-5M0-32l-3-8M0-32l1.500-8.500M0-32l5.500-6.500M0-32l7-2M0-32l-7-1',
				'#3f63d6',
				2.8
			) +
			L('M0-32l-2.500-3.500M0-32l2.500-3.500', '#26389c', 2) +
			P('M-2.500-31h5l-1 5h-3Z', '#4a7a3a')
	);
	const ma = s.sym(
		L('M0 0Q-2-16 0-28', '#4f8a3a', 1.5) +
			L(
				'M0-29l-7-2M0-29l-6-6M0-29l-2-7M0-29l3-7M0-29l7-4M0-29l7 1M0-29l-5 3M0-29l5 4M0-29v4',
				'#fff',
				2.6
			) +
			`<ellipse cy="-30" rx="3.200" ry="2.600" fill="#ffc531"/>`
	);
	const big = (x) => x > 440 && x < 690;
	{
		const y = 268;
		person(s, 'f', 488, y, 68, {
			shadow: null,
			dress: 1,
			top: '#fff1d6',
			short: 1,
			leg: '#f3c6a0',
			hat: 'straw',
			hatc: '#e2504a',
			hands: [
				[-16, -44],
				[24, -98]
			]
		});
		person(s, 'b', 537, 217, 48, {
			shadow: null,
			top: '#ffc23d',
			short: 1,
			shorts: 1,
			leg: '#3f6fa8',
			feet: [
				[-9, 0],
				[9, 0]
			],
			hands: [
				[-25, -84],
				[26, -88]
			],
			drop: 12
		});
		person(s, 'm', 537, y, 74, {
			shadow: null,
			top: '#4a94cf',
			short: 1,
			leg: '#6a6a58',
			hands: [
				[-10, -62],
				[11, -62]
			],
			elbow: [1, -1]
		});
		s.line('M530.5 210V221M544 210V221', '#f3c6a0', 3.4);
		s.line('M530.5 209V213M544 209V213', '#3f6fa8', 4.6);
		s.line('M530.5 224h1.500M544 224h1.500', '#4a3428', 3.6);
		person(s, 'g', 585, y, 52, {
			shadow: null,
			dress: 1,
			top: '#ff8fa8',
			short: 1,
			leg: '#f3c6a0',
			hands: [
				[-18, -44],
				[26, -84]
			]
		});
		dog(s, 640, y - 9, 0.85, 'run', { shadow: null });
	}
	l.flowers(s, [p1, p1, p2, kb], 34, 3, (x, t) => (big(x) ? 284 : 258) + t * 18, 0.4, 0.6);
	l.flowers(
		s,
		[p1, p2, p1, kb, ma, bud, p2],
		66,
		9,
		(x, t) => d(x) + (big(x) ? 26 : 4) + t * (big(x) ? 14 : 34),
		0.65,
		1.2
	);
	s.glow(380, 150, 520, '#ffe08a', 0.26);
};

S['07'] = (s) => {
	s.sky([0, '#2f8fd8'], [0.35, '#7cc4ee'], [0.6, '#e2f5f8']);
	s.glow(560, 90, 260, '#fffbe0', 0.95);
	s.add('<circle cx="560" cy="100" r="22" fill="#fffef2"/>');
	l.cloud(s, 300, 112, 180, 6, '#fff', '#c3dff2');
	l.cloud(s, 960, 98, 200, 3, '#fff', '#c3dff2');
	l.cloud(s, 720, 124, 90, 9, '#fff', '#d4e8f4', 0.9);
	l.cloud(s, 70, 96, 130, 14, '#fff', '#cfe4f3', 0.9);
	const t = new Svg();
	t.defs = s.defs;
	t.cache = s.cache;
	t.id = () => s.id();
	l.mountains(
		t,
		[
			[-30, 176],
			[90, 138],
			[160, 160],
			[290, 120],
			[380, 164],
			[520, 178],
			[640, 160],
			[760, 176],
			[880, 126],
			[940, 148],
			[1050, 104],
			[1130, 146],
			[1240, 130]
		],
		192,
		s.lin([
			[0, '#d2e4ee'],
			[0.5, '#a3c6da'],
			[1, '#a9d0d4']
		]),
		'#7da9c8',
		9,
		{ dir: 1, noGully: 1 }
	);
	const a = hill(180, 8, 200, 5),
		b = hill(186, 5, 160, 9);
	t.hill(a, '#8cc08c');
	l.forest(t, a, 90, 8, 18, '#5f9f7c', 6);
	t.mist(160, 34, '#effaf6', 0.5);
	l.forest(
		t,
		b,
		90,
		12,
		26,
		s.lin([
			[0, '#5da35a'],
			[1, '#2f7a4c']
		]),
		8,
		-10,
		1210,
		'',
		(x) => (x > 380 && x < 740 ? 0.35 : 1)
	);
	t.path(l.hillPath(b, 40, 194), '#7dbb5a');
	const id = s.sym(t.out.join(''));
	s.add(`<use href="#${id}"/>`);
	s.path(
		'M0 192H1200V320H0Z',
		s.lin([
			[0, '#a5dbea'],
			[0.25, '#5ab4d6'],
			[1, '#1f79ae']
		])
	);
	s.defs.push('<clipPath id="cw"><path d="M0 192H1200V320H0Z"/></clipPath>');
	s.add(
		`<g clip-path="url(#cw)"><g transform="translate(0 338)scale(1 -.76)" opacity=".34"><use href="#${id}"/></g></g>`
	);
	s.path(
		'M0 192H1200V320H0Z',
		s.lin([
			[0, '#bfe8f0', 0.15],
			[0.45, '#3fa0cc', 0.55],
			[1, '#1c71a6', 0.95]
		])
	);
	s.line('M0 192.500H1200', '#e9f8f4', 1.6, ' opacity=".7"');
	const r = rng(6);
	const rip = (m, y1, y2, c, o, x1 = 0, x2 = 1200) => {
		const g = { 1.2: '', 2: '' };
		for (let j = 0; j < m; j++) {
			const u = r(),
				y = y1 + (y2 - y1) * u * u,
				w = 8 + (y - 190) * 0.32 * r.r(0.6, 1.5);
			g[y > 235 ? 2 : 1.2] += `M${i(r.r(x1, x2))} ${n(y)}q${n(w / 2)} ${n(-w * 0.09)} ${n(w)} 0`;
		}
		for (const k in g) s.line(g[k], c, k, ` opacity="${o}"`);
	};
	rip(120, 196, 318, '#d9f4fb', 0.5);
	rip(90, 200, 318, '#1b6a9c', 0.35);
	let gl = '';
	for (let j = 0; j < 70; j++) {
		const y = 196 + r() * 122,
			w = 16 + (y - 196) * 0.55;
		gl += `M${i(560 + r.r(-w, w))} ${n(y)}h${n(r.r(4, 16))}`;
	}
	s.line(gl, '#fffbe0', 2.4, ' opacity=".85"');
	const boat = (x, y, z, A, B, H2) =>
		s.add(
			`<g transform="translate(${x} ${y})scale(${z})"><g opacity=".32" transform="scale(1 -.7)translate(0 -6)">${P('M3-74Q30-40 36-8H3Z', '#fff')}${P('M-3-64Q-22-34-26-8H-3Z', A)}</g>${P(
				'M3-78Q34-42 38-9Q20-13 3-9Z',
				s.lin(
					[
						[0, '#fff'],
						[1, '#dbe8f2']
					],
					false
				)
			)}${P('M20-49Q30-32 34-19L3-24V-36Z', A)}${P('M-3-68Q-24-36-28-9Q-15-12-3-9Z', B)}${L('M0 0V-82', '#6b4a35', 2.6)}${P('M0-83l-13 4l13 4Z', '#ff5b4d')}${P('M-40-5Q0 1 44-7Q38 8 26 11H-26Q-36 7-40-5Z', H2)}${P('M-40-5Q0 1 44-7l-2 4Q0 4-39-2Z', '#fff')}${L('M-44 12q22 4 44 0t46 0', '#e9fbff', 2, ' opacity=".8"')}</g>`
		);
	boat(395, 212, 0.42, '#4fae8f', '#fff', '#3f6fa8');
	boat(710, 240, 1.15, '#ff7a4d', '#ffd257', '#b8432f');
	boat(250, 208, 0.34, '#ffd257', '#ff9d7a', '#41607e');
	// Steg mit Handtuch und Eimer
	s.add('<g transform="translate(1200 0)scale(-1 1)">');
	s.path('M-10 262L250 250L322 268L60 292L-10 296Z', '#0f5580', ' opacity=".35"');
	s.line('M66 262V312M150 262V300M228 256V288M296 254V280M120 282V318', '#6f4b33', 7);
	s.path(
		'M-10 246L236 236L312 250L-10 278Z',
		s.lin([
			[0, '#d9a775'],
			[1, '#b67d4e']
		])
	);
	s.path('M-10 278L312 250V256L-10 286Z', '#7d5436');
	s.line(
		'M30 244L88 269M66 242.500L130 266M102 241L172 262M138 240L212 259M172 238.500L250 255.500M206 237L284 252.500',
		'#8d5f3d',
		1.4,
		' opacity=".8"'
	);
	s.path('M118 247L184 243L212 251L144 256Z', '#ff6f61');
	s.path(
		'M134 246L146 245.300L172 253.900L160 254.900ZM158 244.600L168 244L194 252.300L184 253Z',
		'#fff'
	);
	s.add('<g transform="translate(-150 9)">');
	s.path('M238 244l3-15h15l-2 16q-8 3-16-1Z', '#ffce3a');
	s.line('M241 229q7-14 14 0', '#e39a16', 1.6);
	s.add('</g></g>');
	person(s, 'm', 996, 256, 73, {
		top: '#fff',
		short: 1,
		shorts: 1,
		leg: '#2f7f9f',
		barefoot: 1,
		flip: 1,
		hat: 'cap',
		hatc: '#e2504a',
		hands: [
			[-16, -46],
			[25, -94]
		],
		deco: (w, a) =>
			L([10, 17, 24].map((q) => `M${-w * 0.8} ${a + q}H${w * 0.8}`).join(''), '#4a94cf', 2.6)
	});
	person(s, 'f', 1050, 253, 70, {
		drop: 41,
		flip: 1,
		top: '#ff8a6a',
		short: 1,
		shorts: 1,
		leg: '#fff1d6',
		barefoot: 1,
		hat: 'straw',
		hatc: '#3f9a9a',
		feet: [
			[34, 3],
			[38, 6]
		],
		hands: [
			[-19, -6],
			[22, -20]
		],
		shadow: null
	});
	person(s, 'g', 903, 251, 51, {
		drop: 36,
		flip: 1,
		top: '#ffce3a',
		short: 1,
		shorts: 1,
		leg: '#e5516a',
		barefoot: 1,
		feet: [
			[13, 30],
			[19, 28]
		],
		hands: [
			[-16, -4],
			[23, -46]
		],
		shadow: null
	});
	dog(s, 945, 256, 0.8, 'stand', { flip: 1 });
	person(s, 'b', 846, 214, 49, {
		drop: 8,
		rot: -14,
		flip: 1,
		top: '#3fae8f',
		short: 1,
		shorts: 1,
		leg: '#f08a2c',
		barefoot: 1,
		feet: [
			[18, -14],
			[24, -20]
		],
		hands: [
			[-26, -78],
			[24, -82]
		],
		shadow: null
	});
	s.line('M826 250q10 4 20 0t20 0M834 257q8 3 14 0', '#e9fbff', 2.2);
	s.add('<circle cx="800" cy="268" transform="translate(0 0)" r="15" fill="#fff"/>');
	s.path(
		'M640 262a15 15 0 0 1 13 7.500L640 277ZM655 277a15 15 0 0 1-7.500 13L640 277ZM632.500 290a15 15 0 0 1-7.500-13H640Z',
		'#ff5b4d',
		' transform="translate(160 -9)"'
	);
	s.line('M778 279q12 5 22 2t24 0', '#e9fbff', 2.4, ' opacity=".9"');
	// Schilf
	const reed = (x1, x2, sd) => {
		const q = rng(sd);
		let g1 = '',
			g2 = '',
			st = '',
			hd = '';
		for (let j = 0; j < 30; j++) {
			const x = q.r(x1, x2),
				h = q.r(50, 105),
				b = q.r(-16, 16);
			const blade = `M${i(x)} 325q${n(b * 0.1)} ${n(-h * 0.6)} ${n(b)} ${n(-h)}`;
			if (j % 2) g1 += blade;
			else g2 += blade;
		}
		for (let j = 0; j < 6; j++) {
			const x = q.r(x1 + 8, x2 - 8),
				h = q.r(80, 112);
			st += `M${i(x)} 325L${i(x + 2)} ${i(320 - h)}`;
			hd += `M${i(x + 2)} ${i(324 - h)}v15`;
		}
		s.line(g1, '#3f8648', 3.4);
		s.line(st, '#6f9a4a', 1.8);
		s.line(hd, '#7a4a2b', 6.5);
		s.line(g2, '#7dbb52', 2.8);
	};
	reed(10, 150, 4);
	l.birds(
		s,
		[
			[470, 140, 0.9],
			[500, 130, 1.1],
			[660, 146, 0.8]
		],
		'#3d5f7c'
	);
};

S['08'] = (s) => {
	s.sky([0, '#5f7fc0'], [0.25, '#c79ac0'], [0.45, '#ffab7c'], [0.62, '#ffd88a']);
	s.glow(640, 172, 380, '#fff0a8', 1);
	s.add('<circle cx="640" cy="166" r="32" fill="#fff8d6"/>');
	l.streaks(
		s,
		[
			[300, 96, 480, 11],
			[900, 108, 520, 12],
			[560, 76, 360, 8]
		],
		'#ffcfae',
		0.75
	);
	l.streaks(
		s,
		[
			[180, 128, 360, 7],
			[1040, 138, 380, 7],
			[820, 88, 260, 6]
		],
		'#fff0c4',
		0.7
	);
	l.streaks(
		s,
		[
			[380, 58, 420, 8],
			[1000, 66, 380, 9]
		],
		'#a583b4',
		0.45
	);
	const a = hill(192, 12, 210, 7),
		b = hill(204, 8, 260, 17),
		c = hill(214, 5, 330, 6);
	s.hill(hill(180, 16, 190, 12), '#e0a07c');
	s.hill(a, '#c39458');
	l.forest(s, a, 60, 7, 15, '#a97e54', 4);
	s.mist(166, 44, '#ffe9a8', 0.8);
	s.hill(
		b,
		s.lin([
			[0, '#e8c35c'],
			[1, '#b99a40']
		])
	);
	[
		[150, 1],
		[230, 0.8],
		[940, 0.9],
		[1050, 1.1]
	].forEach(([x, z]) => {
		const y = b(x) + 7;
		s.add(
			`<g transform="translate(${x} ${n(y)})scale(${z})">${P('M-12 0V-9Q-12-17-3-17H13V0Z', '#d49a3c')}<ellipse cx="13" cy="-8.500" rx="6" ry="8.500" fill="#f4cd6c"/>${L('M13-8.500a2 3 0 1 1 1 2a4 5.500 0 1 1 1-6', '#c08a30', 1)}</g>`
		);
	});
	s.hill(
		c,
		s.lin([
			[0, '#a8a23f'],
			[0.35, '#6f8a35'],
			[1, '#33602c']
		])
	);
	// Reihen
	let rows = '';
	for (let j = -14; j <= 14; j++) rows += `M${n(640 + j * 34)} 216L${640 + j * 150} 330`;
	s.line(rows, '#2f5a29', 5, ' opacity=".28"');
	const way = (x, y) => Math.abs(x - 640) < 16 + (y - 214) * 2.1;
	s.path(
		'M630 213H650Q690 262 800 330H480Q590 262 630 213Z',
		s.lin([
			[0, '#f3cf7a'],
			[1, '#a8783a']
		])
	);
	const petals = (m, r1, r2, w, o, c) => {
		let d = '';
		for (let j = 0; j < m; j++) {
			const a = ((j + o) / m) * 6.283,
				p = (rr, da) => `${n(Math.cos(a + da) * rr)} ${n(Math.sin(a + da) * rr)}`;
			d += `M${p(r1, -w)}Q${p(r2 * 0.8, -w * 0.75)} ${p(r2, 0)}Q${p(r2 * 0.8, w * 0.75)} ${p(r1, w)}Z`;
		}
		return P(d, c);
	};
	const seeds = () => {
		let d = '';
		for (let j = 4; j < 60; j++) {
			const rr = 1.55 * Math.sqrt(j),
				a = j * 2.39996;
			d += dot(Math.cos(a) * rr, Math.sin(a) * rr);
		}
		return L(d, '#a5682c', 1.3);
	};
	const head =
		petals(18, 10, 27, 0.2, 0.5, '#e58a0c') +
		petals(18, 10, 26, 0.19, 0, '#ffc21a') +
		petals(9, 9, 21, 0.16, 0.3, '#ffdd55') +
		`<circle r="13.500" fill="#5b3216"/><circle r="8" fill="#3c1f10"/>` +
		seeds();
	const stem = (h, k) =>
		L(`M0 0Q${k * 6} ${-h * 0.5} 0 ${-h}`, '#4c7a2e', 5) +
		P(
			`M${k * 2} ${-h * 0.3}C${k * 14} ${-h * 0.3 - 22} ${k * 34} ${-h * 0.3 - 18} ${k * 44} ${-h * 0.3 - 4}C${k * 32} ${-h * 0.3 + 8} ${k * 14} ${-h * 0.3 + 8} ${k * 2} ${-h * 0.3}Z`,
			'#5f9636'
		) +
		P(
			`M${k * 2} ${-h * 0.52}C${-k * 10} ${-h * 0.52 - 20} ${-k * 28} ${-h * 0.52 - 18} ${-k * 36} ${-h * 0.52 - 4}C${-k * 26} ${-h * 0.52 + 6} ${-k * 12} ${-h * 0.52 + 6} ${k * 2} ${-h * 0.52}Z`,
			'#7db045'
		) +
		L(
			`M${k * 4} ${-h * 0.3}Q${k * 22} ${-h * 0.3 - 9} ${k * 40} ${-h * 0.3 - 4}M${-k * 2} ${-h * 0.52}Q${-k * 18} ${-h * 0.52 - 9} ${-k * 32} ${-h * 0.52 - 4}`,
			'#b4d673',
			1,
			' opacity=".7"'
		);
	const hd = s.sym(head);
	const fl = [
		[92, 1, -12],
		[104, -1, 10],
		[84, 1, 6]
	].map(([h, k, rot]) =>
		s.sym(
			stem(h, k) +
				`<g transform="translate(0 ${-h})rotate(${rot})scale(1 .94)"><use href="#${hd}"/></g>`
		)
	);
	const far = s.sym(
		L('M0 0V-26', '#547d32', 3) +
			L('M0-10l-8-4M0-14l8-4', '#6f9a3c', 4) +
			`<circle cy="-30" r="9" fill="#f0a516"/><circle cy="-30.500" r="7" fill="#ffc832"/><circle cy="-30" r="3.800" fill="#5b3216"/>`
	);
	l.flowers(s, [far], 95, 3, (x, t) => (way(x, 222 + t * 22) ? 500 : 220 + t * 22), 0.32, 0.8);
	l.flowers(s, fl, 34, 7, (x, t) => (way(x, 262 + t * 26) ? 500 : 262 + t * 26), 0.36, 0.58);
	{
		const y = 272,
			sh = { shadow: '#5a3a1a', skin: '#eab98c' };
		person(s, 'g', 573, y + 1, 51, {
			...sh,
			dress: 1,
			top: '#e56a7f',
			short: 1,
			leg: '#eab98c',
			feet: [
				[-9, 0],
				[9, 0]
			],
			hands: [
				[-19, -54],
				[20, -46]
			],
			front:
				L('M-19-44V-86', '#4c7a2e', 3) +
				`<g transform="translate(-19 -92)scale(.62)"><use href="#${hd}"/></g>`
		});
		person(s, 'f', 607, y, 68, {
			...sh,
			dress: 1,
			top: '#f7e6c4',
			short: 1,
			leg: '#eab98c',
			hat: 'straw',
			hatc: '#3f8f8a',
			feet: [
				[-9, 0],
				[9, 0]
			],
			hands: [
				[-20, -42],
				[18, -44]
			]
		});
		person(s, 'm', 645, y, 74, {
			...sh,
			top: '#3f7a9a',
			short: 1,
			leg: '#6a5a48',
			feet: [
				[-10, 0],
				[10, 0]
			],
			hands: [
				[-19, -43],
				[18, -44]
			]
		});
		person(s, 'b', 681, y + 1, 49, {
			...sh,
			top: '#5fa05a',
			short: 1,
			shorts: 1,
			leg: '#41527a',
			hat: 'cap',
			hatc: '#d8573f',
			feet: [
				[-10, 0],
				[11, 0]
			],
			hands: [
				[-20, -42],
				[22, -56]
			]
		});
		dog(s, 730, y + 2, 0.82, 'stand', { shadow: '#5a3a1a' });
	}
	[
		[60, 330, 1.25, 0],
		[300, 322, 1.0, 2],
		[395, 338, 1.3, 1],
		[470, 326, 0.95, 0],
		[815, 326, 1.0, 1],
		[890, 336, 1.35, 0],
		[1000, 324, 1.05, 2],
		[1115, 336, 1.4, 1],
		[180, 332, 1.2, 1]
	]
		.sort((p, q) => p[2] - q[2])
		.forEach(([x, y, z, v]) => s.use(fl[v], x, y, z));
	s.glow(640, 172, 560, '#ffca6a', 0.3);
	l.birds(
		s,
		[
			[470, 120, 1],
			[500, 110, 0.8],
			[525, 124, 0.7]
		],
		'#7a5a78'
	);
};

S['09'] = (s) => {
	s.sky([0, '#74aee0'], [0.4, '#b9d9ea'], [0.65, '#fdebc6']);
	s.glow(560, 130, 300, '#fff1c0', 0.95);
	s.add('<circle cx="560" cy="116" r="22" fill="#fffbe8"/>');
	l.cloud(s, 380, 90, 140, 16, '#fff', '#dcdfe6', 0.9);
	l.cloud(s, 1100, 104, 160, 11, '#fff', '#d6dfe8', 0.95);
	l.streaks(
		s,
		[
			[720, 92, 300, 6],
			[200, 112, 300, 6]
		],
		'#fff',
		0.7
	);
	s.hill(hill(172, 20, 180, 9), '#a9c4cd');
	const a = hill(188, 12, 210, 3);
	s.hill(a, '#9dbb8a');
	l.forest(s, a, 60, 7, 15, '#7fa584', 5);
	s.mist(162, 42, '#fff3d6', 0.75);
	// Weinberge
	const vy = (p) => (x) => p + -62 * Math.exp(-Math.pow((x - 210) / 230, 2));
	const V = vy(212);
	s.hill(
		V,
		s.lin([
			[0, '#d3cf6c'],
			[1, '#8fae4c']
		])
	);
	const r = rng(3);
	const vc = ['#4f7a34', '#6f9a3e', '#a3b64a', '#d0a43c'];
	const vg = vc.map(() => '');
	for (let k = 0; k < 9; k++) {
		const p = 5 + k * k * 0.9 + k * 4.4;
		for (let x = -10; x < 640; x += 5.5 + k * 0.5) {
			const y = V(x) + p + (x - 210) * 0.02 * k;
			if (y > 262 || (x > 470 && y < 214)) continue;
			vg[Math.min(3, Math.floor(r() * 2.6 + (r() > 0.82 ? 1.4 : 0)))] +=
				`M${i(x)} ${n(y + r.r(-0.8, 0.8))}h${n(1.5 + k * 0.25)}`;
		}
	}
	s.add('<g transform="translate(0 1.500)">');
	s.line(vg.join(''), '#55702f', 4.6, ' opacity=".5"');
	s.add('</g>');
	vg.forEach((d, j) => s.line(d, vc[j], n(4.4 - j * 0.5)));
	s.path(
		'M196 152C204 180 176 200 196 226S230 250 222 262H252C258 246 214 232 216 214S226 178 206 152Z',
		'#ecd9a4',
		' opacity=".9"'
	);
	l.house(s, 178, 157, 30, { wall: '#fff3dc', side: '#e3c9a2', roof: '#b5563f', win: '#7f94a6' });
	{
		const p = rng(5);
		s.path(l.conifer(166, 157, 26, p, 5) + l.conifer(236, 158, 30, p, 5), '#4f7a48');
	}
	const c = hill(236, 7, 330, 11),
		d = hill(272, 7, 420, 15);
	s.hill(
		c,
		s.lin([
			[0, '#cfdb72'],
			[0.4, '#94bb52'],
			[1, '#6a9c42']
		])
	);
	// Obstwiese
	const gc = ['#2f6a35', '#457f38', '#64993d', '#8fb648', '#c5cf63'];
	const ap = (bl, m, sd, w) => {
		const q = rng(sd);
		let a1 = '',
			a2 = '';
		for (let j = 0; j < m; j++) {
			const b = q.p(bl),
				an = q() * 6.28,
				t = Math.sqrt(q()) * 0.85,
				x = b[0] + Math.cos(an) * b[2] * t,
				y = b[1] + Math.sin(an) * b[2] * t;
			a1 += dot(x, y);
			a2 += dot(x - w * 0.18, y - w * 0.2);
		}
		return L(a1, '#d8342c', w) + L(a2, '#ff9b7a', n(w * 0.32));
	};
	const sb = [
		[0, -40, 17],
		[-14, -31, 12],
		[14, -31, 12]
	];
	const st = s.sym(
		L('M0 0Q1-12 0-24M0-14L-8-24M0-16L8-26', '#6a4c3a', 4) +
			l.crown(sb, gc, 120, 5, 8) +
			ap(sb, 13, 4, 3.6)
	);
	[
		[590, 1],
		[660, 0.85],
		[724, 1.05],
		[1060, 1],
		[1130, 0.85],
		[1180, 1.1]
	].forEach(([x, z], j) => {
		s.add(
			`<ellipse cx="${x + 10}" cy="${n(c(x) + 8)}" rx="${n(24 * z)}" ry="3.500" fill="#4f7f38" opacity=".5"/>`
		);
		s.use(st, x, c(x) + 8, z, j % 2);
	});
	s.hill(
		d,
		s.lin([
			[0, '#a6cc58'],
			[0.5, '#6fa540'],
			[1, '#467f34']
		])
	);
	s.add('<ellipse cx="900" cy="287" rx="130" ry="11" fill="#3b6f2e" opacity=".45"/>');
	s.path(
		'M862 291C878 268 874 240 868 214L842 184L852 178L878 206L884 160L896 160L896 206L926 176L934 184L902 226C898 252 904 276 920 291Q890 284 862 291Z',
		s.lin([
			[0, '#5a4031'],
			[1, '#8c684c']
		])
	);
	s.line('M880 284Q884 252 880 224M892 282Q890 256 894 236', '#4a3428', 2, ' opacity=".6"');
	const bb = [
		[888, 126, 48],
		[836, 148, 38],
		[942, 146, 40],
		[808, 172, 22],
		[972, 172, 22],
		[862, 106, 30],
		[920, 106, 30],
		[888, 165, 26]
	];
	s.add(l.crown(bb, gc, 900, 9, 5, [-0.6, -0.8]) + ap(bb, 46, 12, 9));
	l.grass(s, d, 240, 7, 17, '#93c04c', 5);
	// Leiter, Korb, Äpfel
	s.line('M966 294L936 168M988 292L950 166', '#c79a5e', 4);
	s.line(
		'M963 280L984 278M959 263L979 261M955 246L974 244M951 229L969 227M947 212L963 210M943 195L958 193',
		'#b0824a',
		3
	);
	const app = s.sym(
		'<circle r="7" fill="#c9281f"/><circle cx="-1" cy="-1" r="5.500" fill="#e8463a"/><circle cx="-2.500" cy="-3" r="1.700" fill="#ffc2ae"/>' +
			L('M0-6q0-3 2-5', '#5a4031', 1.4)
	);
	s.add('<g transform="translate(782 275)scale(.6)translate(-790 -298)">');
	s.add('<ellipse cx="792" cy="298" rx="42" ry="6" fill="#3b6f2e" opacity=".5"/>');
	s.line('M762 268Q790 222 818 268', '#8a5a30', 4.5);
	[
		[772, 266],
		[786, 262],
		[800, 262],
		[810, 267],
		[779, 270],
		[795, 269]
	].forEach(([x, y]) => s.use(app, x, y, 1));
	s.path(
		'M756 270H824L816 298Q790 303 764 298Z',
		s.lin([
			[0, '#d09a58'],
			[1, '#97642f']
		])
	);
	s.line(
		'M758 278H822M761 287H820M770 272L775 299M784 272L786 300M798 272L796 300M811 272L806 299',
		'#7a4e24',
		1.6,
		' opacity=".7"'
	);
	s.line('M755 270H825', '#e3b678', 4.5);
	s.add('</g>');
	{
		const sh = { shadow: '#2f5f28' },
			ap1 = (x, y, z = 0.55) =>
				`<g transform="translate(${x} ${y})scale(${z})"><use href="#${app}"/></g>`;
		person(s, 'm', 963, 247, 72, {
			shadow: null,
			flip: 1,
			top: '#c8553f',
			leg: '#41527a',
			feet: [
				[-3, 0],
				[8, -14]
			],
			hands: [
				[14, -66],
				[25, -100]
			],
			front: ap1(26, -104, 0.55),
			deco: (w, a, b) =>
				L(
					[9, 18, 27].map((q) => `M${-w * 0.85} ${a + q}H${w * 0.85}`).join('') +
						`M-4 ${a + 2}V${b}M5 ${a + 2}V${b}`,
					'#7a2f2a',
					1.2
				)
		});
		person(s, 'f', 728, 272, 68, {
			...sh,
			top: '#3f8f8a',
			leg: '#5a5148',
			apron: '#fff1d6',
			dress: 1,
			hands: [
				[-14, -44],
				[23, -50]
			],
			front: ap1(25, -54)
		});
		person(s, 'g', 846, 274, 51, {
			...sh,
			dress: 1,
			top: '#f2b33d',
			leg: '#a8485a',
			hands: [
				[-17, -40],
				[20, -98]
			],
			front: ap1(21, -104, 0.7),
			feet: [
				[-6, 0],
				[7, -1]
			]
		});
		person(s, 'b', 690, 274, 49, {
			...sh,
			top: '#4a7fc0',
			leg: '#5a4a3a',
			braces: '#e0a53a',
			hands: [
				[-15, -38],
				[15, -58]
			],
			front: ap1(17, -62, 0.7)
		});
		dog(s, 1030, 276, 0.82, 'sit', { ...sh, flip: 1 });
	}
	[
		[815, 277, 0.5],
		[1000, 280, 0.5],
		[752, 279, 0.5],
		[885, 296, 0.55],
		[935, 292, 0.5],
		[826, 281, 0.5]
	].forEach(([x, y, z]) => s.use(app, x, y, z));
	l.birds(
		s,
		[
			[640, 88, 1],
			[664, 94, 0.9],
			[688, 100, 0.8],
			[618, 96, 0.9],
			[596, 104, 0.8],
			[712, 107, 0.7]
		],
		'#4a5d70'
	);
	s.glow(560, 130, 480, '#ffe3a0', 0.25);
};

S['10'] = (s) => {
	s.sky([0, '#5f8fbe'], [0.35, '#c9c8c8'], [0.55, '#ffd9a0'], [0.7, '#ffc078']);
	s.glow(400, 150, 320, '#fff0bd', 1);
	s.add('<circle cx="400" cy="138" r="25" fill="#fff9e0"/>');
	l.streaks(
		s,
		[
			[240, 88, 420, 8],
			[760, 104, 460, 9],
			[1060, 76, 340, 8]
		],
		'#fff2dc',
		0.75
	);
	const a = hill(186, 14, 200, 13),
		b = hill(202, 9, 250, 9),
		c = hill(230, 9, 320, 4),
		d = hill(272, 7, 420, 11);
	s.hill(hill(170, 20, 190, 6), '#c9a79a');
	s.hill(a, '#c78d5e');
	s.mist(162, 40, '#ffe6bd', 0.8);
	const pal = [
		['#8a3a1c', '#b8501f', '#d96a24', '#ee8f35', '#ffbe62'],
		['#8f5a14', '#bd7f1a', '#dfa327', '#f3c440', '#ffe383'],
		['#7a241d', '#a83224', '#cc452c', '#e4663b', '#ff9a66'],
		['#5f6424', '#7f8230', '#a39d3b', '#c6b84c', '#e8d873']
	];
	const tr = pal.map((p, j) =>
		s.sym(
			L('M0 0V-22M0-12L-7-24M0-14L7-25', '#5a3a2c', 3.6) +
				l.crown(
					[
						[0, -42, 16],
						[-12, -31, 12],
						[12, -32, 13],
						[2, -30, 12]
					],
					p,
					110,
					5,
					5 + j,
					[-0.8, -0.6]
				)
		)
	);
	const r = rng(12);
	const row = (fn, m, z1, z2, off, sd, skip = () => false) => {
		const q = rng(sd);
		for (let j = 0; j < m; j++) {
			const x = ((j + q.r(0.1, 0.9)) * 1200) / m;
			if (!skip(x)) s.use(q.p(tr), x, fn(x) + off, q.r(z1, z2), q() > 0.5);
		}
	};
	row(b, 34, 0.5, 0.75, 5, 4);
	s.mist(176, 40, '#ffe2b0', 0.5);
	s.hill(
		b,
		s.lin([
			[0, '#e8b457'],
			[1, '#b98a3c']
		])
	);
	row(c, 15, 0.95, 1.35, 6, 9, (x) => x > 480 && x < 830);
	s.hill(
		c,
		s.lin([
			[0, '#eac066'],
			[0.4, '#c4933f'],
			[1, '#94682c']
		])
	);

	s.hill(
		d,
		s.lin([
			[0, '#d6a548'],
			[0.5, '#a87431'],
			[1, '#6f4a22']
		])
	);
	l.grass(s, d, 200, 6, 14, '#e6bd62', 5);
	s.path(
		'M640 226C606 238 700 246 672 262S470 290 380 330H590C620 300 760 284 744 262S640 242 654 226Z',
		s.lin([
			[0, '#f8e2ae'],
			[1, '#d9ab66']
		])
	);
	// großer Baum
	s.add('<ellipse cx="955" cy="286" rx="140" ry="11" fill="#5f3c1c" opacity=".5"/>');
	s.path(
		'M914 291C930 268 926 240 920 212L894 180L904 174L930 202L938 156L950 156L950 204L984 172L992 180L956 224C952 250 958 276 974 291Q944 284 914 291Z',
		s.lin([
			[0, '#3f2a22'],
			[1, '#7a5440']
		])
	);
	s.add(
		l.crown(
			[
				[942, 124, 48],
				[888, 148, 38],
				[998, 146, 42],
				[858, 174, 24],
				[1032, 172, 25],
				[914, 104, 30],
				[976, 104, 30],
				[942, 165, 28]
			],
			['#8a2f1a', '#b8461f', '#dd6a24', '#f3953a', '#ffc766'],
			900,
			9,
			3,
			[-0.75, -0.65]
		)
	);
	// Drachen
	s.add('<g transform="translate(110 0)">');
	s.line('M668 128Q664 190 622 236', '#7a5a4a', 1, ' opacity=".7"');
	s.path('M694 84L668 128L642 108Z', '#e4463a');
	s.path('M694 84L712 128L668 128Z', '#ffd04d');
	s.path('M642 108L668 128L664 152Z', '#3f93c9');
	s.path('M712 128L664 152L668 128Z', '#4fae7f');
	s.line('M694 84L664 152M642 108L712 128', '#5a3a2c', 1.3);
	s.line('M664 152q-14 8-6 18t-8 18t-6 16', '#5a3a2c', 1.3);
	s.path('M660 166l-10-3v8ZM660 166l9-5v9ZM652 188l-10-3v8ZM652 188l9-5v9Z', '#ff7a4d');
	s.add('</g>');
	s.add('<g transform="translate(150 0)">');
	{
		const y = 272,
			sh = { shadow: '#4f2f16' };
		person(s, 'f', 462, y, 68, {
			...sh,
			coat: 1,
			top: '#2f7f7a',
			leg: '#5a3f3a',
			scarf: '#f2b33d',
			boots: 1,
			shoe: '#7a4a35',
			hands: [
				[-14, -44],
				[23, -88]
			]
		});
		person(s, 'g', 500, y + 1, 51, {
			...sh,
			coat: 1,
			top: '#c8456a',
			leg: '#4a4668',
			hat: 'beanie',
			hatc: '#f2b33d',
			hands: [
				[-20, -62],
				[24, -80]
			],
			feet: [
				[-9, 0],
				[11, -4]
			]
		});
		person(s, 'm', 540, y, 74, {
			...sh,
			top: '#3f5f8f',
			leg: '#5a4a3a',
			scarf: '#d8573f',
			hands: [
				[-16, -44],
				[24, -62]
			]
		});
		person(s, 'b', 573, y + 1, 49, {
			...sh,
			coat: 1,
			top: '#4f9a6a',
			leg: '#35507a',
			hat: 'beanie',
			hatc: '#d8573f',
			feet: [
				[-9, 0],
				[11, 0]
			],
			hands: [
				[17, -66],
				[22, -74]
			]
		});
		dog(s, 632, y + 4, 0.82, 'run', { ...sh });
	}
	s.add('</g>');
	// Kürbisse
	const pg = s.lin([
		[0, '#ffa23a'],
		[0.6, '#ec7420'],
		[1, '#b84a14']
	]);
	const pum = s.sym(
		`<ellipse cy="1" rx="37" ry="5" fill="#4f2f16" opacity=".5"/><ellipse cx="-19" cy="-19" rx="17" ry="19" fill="${pg}"/><ellipse cx="19" cy="-19" rx="17" ry="19" fill="${pg}"/><ellipse cx="-10" cy="-20" rx="15" ry="21" fill="${pg}"/><ellipse cx="10" cy="-20" rx="15" ry="21" fill="${pg}"/><ellipse cy="-20" rx="11" ry="22" fill="${pg}"/>` +
			L(
				'M-7-38Q-13-20-7-2M7-38Q13-20 7-2M-21-35Q-29-20-20-3M21-35Q29-20 20-3',
				'#a8430f',
				1.3,
				' opacity=".6"'
			) +
			L('M-15-33Q-20-26-19-18', '#ffd08a', 3, ' opacity=".7"') +
			P('M-4-39Q-3-48 5-54L10-50Q4-46 4-39Z', '#6b7a34') +
			L('M4-42q12-8 16 0t10 0', '#6b7a34', 1.5)
	);
	[
		[880, 290, 0.6],
		[1064, 292, 1],
		[1122, 298, 1.3],
		[392, 296, 0.5],
		[1175, 292, 0.8],
		[330, 292, 0.7],
		[1090, 304, 0.65],
		[858, 298, 0.8]
	].forEach(([x, y, z], j) => s.use(pum, x, y, z, j % 2));
	const cs = ['#d9472b', '#f08a2c', '#ffc445', '#a8391f'];
	const lf = cs.map(() => '');
	for (let j = 0; j < 190; j++) {
		const gr = j > 60,
			x = gr ? r.r(0, 1200) : r.r(560, 1190),
			y = gr ? d(x) + r.r(4, 46) : r.r(90, 265),
			an = r() * 6.28,
			z = gr ? 3.5 : 4.5;
		const cx = Math.cos(an) * z,
			sy = Math.sin(an) * z * (gr ? 0.4 : 1);
		lf[j % 4] +=
			`M${n(x)} ${n(y)}q${n(cx * 0.5 - sy * 0.6)} ${n(sy * 0.5 + cx * 0.6)} ${n(cx * 1.8)} ${n(sy * 1.8)}q${n(-cx * 0.5 + sy * 0.6)} ${n(-sy * 0.5 - cx * 0.6)} ${n(-cx * 1.8)} ${n(-sy * 1.8)}Z`;
	}
	lf.forEach((q, j) => s.path(q, cs[j]));
	s.glow(400, 150, 560, '#ffca7a', 0.25);
};

S['11'] = (s) => {
	s.sky([0, '#1f2c52'], [0.4, '#4a5f8c'], [0.62, '#9b93b0'], [0.76, '#d9b3a6']);
	l.dots(s, 55, '#fff', 1.6, 4, [0, 0, 1200, 120], ' opacity=".75"');
	s.glow(850, 100, 170, '#fdf0d2', 0.6);
	s.add(
		'<circle cx="850" cy="104" r="25" fill="#fff6e0"/><path d="M842 97h.1M859 110h.1M846 113h.1" stroke="#ecdcc2" stroke-width="7" stroke-linecap="round"/>'
	);
	l.streaks(
		s,
		[
			[930, 122, 360, 7],
			[300, 130, 420, 8],
			[640, 96, 280, 5]
		],
		'#b7afc9',
		0.5
	);
	const a = hill(188, 14, 200, 4),
		b = hill(206, 9, 230, 15),
		c = hill(232, 7, 320, 6),
		d = hill(258, 4, 420, 3);
	s.hill(hill(172, 18, 180, 8), '#8d89ab');
	l.forest(s, a, 80, 12, 26, '#6c7098', 3);
	s.hill(a, '#757aa0');
	s.mist(160, 56, '#d9c3c6', 0.7);
	l.forest(s, b, 50, 22, 44, '#474f7a', 6, -10, 1210, '', (x) => (x > 270 && x < 640 ? 0 : 1));
	s.hill(b, '#5a628c');
	l.church(s, 440, 218, 100, '#4a4f78', '#2c3259', '#ffd27a');
	[
		[310, 222, 40],
		[362, 226, 46],
		[535, 224, 44],
		[592, 228, 38]
	].forEach(([x, y, w], j) =>
		l.house(s, x, y, w, {
			wall: ['#5f5f86', '#6d6488'][j % 2],
			side: '#454a72',
			roof: '#2f355c',
			win: '#ffd27a',
			glow: '#ffb85a'
		})
	);
	s.mist(196, 52, '#c6b4c4', 0.6);
	s.hill(
		c,
		s.lin([
			[0, '#59608a'],
			[1, '#30375f']
		])
	);
	for (const [x, y, z, q] of [
		[90, 262, 52, 7],
		[205, 254, 34, 13],
		[980, 256, 38, 4],
		[1120, 262, 54, 21]
	])
		s.add(
			l.branches(x, y, z, z * 0.22, 5, q, 0.5, 0.08).svg('#252b4d') +
				P(
					`M${n(x - z * 0.24)} ${y + 5}Q${n(x - z * 0.1)} ${y} ${n(x - z * 0.1)} ${n(y - z * 0.3)}H${n(x + z * 0.1)}Q${n(x + z * 0.1)} ${y} ${n(x + z * 0.24)} ${y + 5}Z`,
					'#252b4d'
				)
		);
	s.mist(228, 46, '#a99fbe', 0.5);
	s.hill(
		d,
		s.lin([
			[0, '#454a70'],
			[0.4, '#2b3055'],
			[1, '#191d3a']
		])
	);
	s.path(
		'M-20 270Q300 257 620 266T1220 264V294Q900 284 600 290T-20 296Z',
		'#5b5a7c',
		' opacity=".7"'
	);
	// Laternenumzug
	const lan = {
		sun: (c) => {
			let q = '';
			for (let j = 0; j < 12; j++) {
				const a = (j / 12) * 6.283;
				q += `M${n(Math.cos(a) * 11)} ${n(Math.sin(a) * 11)}L${n(Math.cos(a) * 16)} ${n(Math.sin(a) * 16)}`;
			}
			return (
				L(q, c, 3) +
				`<circle r="11" fill="${s.rad([
					[0, '#fffbe0'],
					[1, c]
				])}"/>` +
				L('M-4-2h.1M4-2h.1', '#8a4a1a', 2.2) +
				L('M-4 3q4 4 8 0', '#8a4a1a', 1.4)
			);
		},
		ball: (c) =>
			`<circle r="12" fill="${s.rad([
				[0, '#fffbe0'],
				[1, c]
			])}"/>` +
			L('M0-12V12M-7-10Q-11 0-7 10M7-10Q11 0 7 10', '#fff', 1, ' opacity=".45"') +
			L('M-5-12H5M-5 12H5', '#3a2f3f', 2.6),
		moon: (c) =>
			P(
				'M4-14A14 14 0 1 0 12 9A11.500 11.500 0 0 1 4-14Z',
				s.rad([
					[0, '#fffbe0'],
					[1, c]
				])
			),
		house: (c) =>
			P(
				'M-9 12V-5L0-14L9-5V12Z',
				s.rad([
					[0, '#fffbe0'],
					[1, c]
				])
			) +
			L('M-9 12V-5L0-14L9-5V12Z', '#3a2f3f', 1.6) +
			P('M-5-3h4v5h-4ZM1-3h4v5h-4ZM-2 5h4v7h-4Z', '#fff', ' opacity=".7"'),
		star: (c) => {
			let q = '';
			for (let j = 0; j < 10; j++) {
				const a = (j / 10) * 6.283 - 1.571,
					z = j % 2 ? 7 : 16;
				q += (j ? 'L' : 'M') + n(Math.cos(a) * z) + ' ' + n(Math.sin(a) * z);
			}
			return P(
				q + 'Z',
				s.rad([
					[0, '#fffbe0'],
					[1, c]
				])
			);
		}
	};
	const kid = (x, y, z, coat, dark, hat, kind, lc, o = {}) => {
		y -= 19;
		const f = o.flip ? -1 : 1,
			lx = x + f * 27 * z,
			ly = y - 34 * z;
		s.glow(lx, ly, 62 * z, lc, 0.85);
		s.add(
			`<ellipse cx="${n(lx)}" cy="${n(y + 1)}" rx="${n(34 * z)}" ry="${n(4.5 * z)}" fill="${lc}" opacity=".35"/>`
		);
		s.add(
			`<g transform="translate(${x} ${y})scale(${n(f * z * 10) / 10} ${z})">${L('M-5 0L-4-14M5 0L4-14', '#20243f', 5)}${L('M-5 0h4M5 0h4', '#141730', 4.5)}${P('M-11-11L-8-36Q0-43 8-36L12-11Q0-7-11-11Z', coat)}${P('M-11-11L-8-36Q-4-40-1-40Q-4-24-2-9Q-7-9-11-11Z', dark)}${L('M4-33L14-31', dark, 5.5)}${L('M14-31L18-64', '#8a6a4a', 1.8)}${L('M18-64Q24-62 27-48', '#8a6a4a', 1)}<circle cx="15" cy="-31.500" r="2.600" fill="#f0c29c"/><circle cx="1" cy="-47" r="8" fill="#f2c7a2"/>${P('M-7-47A8 8 0 0 1-1-54.500Q-3-47-3-40Q-7-42-7-47Z', '#6b4638')}${P('M-8-48Q-7-58 1-58T9-49Q0-52-8-48Z', hat)}${`<circle cy="-59" r="2.800" fill="#fff" opacity=".9"/>`}${L('M-6-38.500Q1-35 7-38.500', hat, 4)}${L('M5-47h.1', '#3a2a2a', 1.8)}</g>`
		);
		s.add(`<g transform="translate(${n(lx)} ${n(ly)})scale(${z})">${lan[kind](lc)}</g>`);
	};
	kid(392, 292, 0.95, '#a83f4c', '#6b2a44', '#e2b04a', 'ball', '#ff8a4d');
	kid(462, 294, 0.92, '#8f4f96', '#57336b', '#f0d27a', 'moon', '#ffd65a');
	kid(535, 297, 1.0, '#4f8f5a', '#2f5a4a', '#d9566a', 'house', '#ff7f6a');
	kid(608, 294, 0.95, '#b8564a', '#6f3344', '#7fb4d9', 'ball', '#79b8f2');
	s.add('<g transform="translate(190 0)">');
	{
		const y = 275,
			sk = '#eab795',
			lt = (x, y, kind, c, z) => {
				s.glow(x, y, 66 * z, c, 0.9);
				s.add(`<ellipse cx="${x}" cy="277" rx="34" ry="4.500" fill="${c}" opacity=".35"/>`);
				return () => s.add(`<g transform="translate(${x} ${y})scale(${z})">${lan[kind](c)}</g>`);
			};
		const a = lt(545, 238, 'sun', '#ffc23d', 1.05),
			b = lt(655, 238, 'star', '#ffe063', 1.05),
			st = L('M19-54L27-100Q38-101 43-88', '#a07a52', 2.4);
		person(s, 'm', 478, y, 76, {
			...W1.m,
			skin: sk,
			feet: [
				[-11, 0],
				[11, 0]
			],
			hands: [
				[-16, -44],
				[17, -42]
			]
		});
		person(s, 'g', 517, y + 1, 53, {
			...W1.g,
			skin: sk,
			feet: [
				[-9, 0],
				[10, 0]
			],
			hands: [
				[-21, -44],
				[19, -54]
			],
			front: st
		});
		a();
		person(s, 'f', 588, y, 70, {
			...W1.f,
			skin: sk,
			feet: [
				[-10, 0],
				[11, 0]
			],
			hands: [
				[-15, -44],
				[19, -42]
			]
		});
		person(s, 'b', 627, y + 1, 51, {
			...W1.b,
			skin: sk,
			feet: [
				[-9, 0],
				[10, 0]
			],
			hands: [
				[-21, -44],
				[19, -54]
			],
			front: st
		});
		b();
		dog(s, 705, y + 1, 0.85, 'stand', { front: L('M12-22h.1', '#9bff9b', 5) });
	}
	s.add('</g>');
	const r = rng(4);
	let q = '';
	for (let j = 0; j < 60; j++) q += `M${i(r.r(0, 1200))} ${i(r.r(268, 312))}l3 1`;
	s.line(q, '#b0704a', 2.4, ' opacity=".6"');
};

S['12'] = (s) => {
	s.sky([0, '#0d1a40'], [0.4, '#234079'], [0.68, '#6c84b8'], [0.8, '#c7b6cf']);
	l.dots(s, 120, '#fff', 1.4, 5, [0, 0, 1200, 170], ' opacity=".75"');
	l.dots(s, 40, '#fff', 2.4, 9, [0, 0, 1200, 150], ' opacity=".95"');
	s.glow(330, 104, 170, '#e9f1ff', 0.55);
	s.add(
		'<circle cx="330" cy="104" r="24" fill="#fdfaee"/><path d="M322 97h.1M339 110h.1M326 113h.1" stroke="#e6e2d6" stroke-width="7" stroke-linecap="round"/>'
	);
	const star = (x, y, z) =>
		s.path(
			`M${x} ${y - z}L${n(x + z * 0.16)} ${n(y - z * 0.16)}L${x + z} ${y}L${n(x + z * 0.16)} ${n(y + z * 0.16)}L${x} ${y + z}L${n(x - z * 0.16)} ${n(y + z * 0.16)}L${x - z} ${y}L${n(x - z * 0.16)} ${n(y - z * 0.16)}Z`,
			'#fff'
		);
	star(590, 104, 8);
	star(985, 96, 9);
	star(465, 132, 6);
	star(860, 118, 6);
	l.mountains(
		s,
		[
			[-30, 175],
			[80, 128],
			[150, 156],
			[260, 176],
			[400, 146],
			[520, 178],
			[820, 180],
			[930, 140],
			[990, 158],
			[1090, 106],
			[1160, 144],
			[1240, 128]
		],
		225,
		s.lin([
			[0, '#a9bce0'],
			[1, '#7f95c6']
		]),
		'#5a72ab',
		6,
		{ dir: 1, noGully: 1 }
	);
	const a = hill(198, 10, 190, 5),
		b = hill(214, 8, 230, 9),
		c = hill(236, 8, 320, 2),
		d = hill(282, 6, 420, 8);
	l.forest(s, a, 100, 14, 28, '#4a639c', 3);
	s.hill(a, '#8ba1cf');
	s.mist(176, 46, '#c3cbe6', 0.5);
	l.forest(s, b, 70, 24, 48, '#2c4478', 8, -10, 1210, '', (x) => (x > 400 && x < 1000 ? 0 : 1));
	s.hill(
		b,
		s.lin([
			[0, '#c5d3ee'],
			[1, '#93a9d6']
		])
	);
	const o = (w, sd) => ({ wall: w, side: sd, snow: '#dfe8f8', glow: '#ffb84d', win: '#ffdc85' });
	l.church(s, 540, 226, 104, '#6f7db0', '#2f4377', '#ffdc85', '#e4ecfa');
	l.house(s, 432, 230, 44, o('#8f5a5a', '#5f3f58'));
	l.house(s, 484, 236, 48, o('#a87850', '#6a4a58'));
	l.house(s, 628, 234, 48, o('#6a78a8', '#48548a'));
	l.house(s, 905, 236, 50, o('#a05a4a', '#663a50'));
	s.hill(
		c,
		s.lin([
			[0, '#eef4fd'],
			[0.4, '#bccdec'],
			[1, '#8fa6d5']
		])
	);
	const f = [1, 2, 3].map(
		(q) => l.snowFir(s, q, ['#143a45', '#23585a'], ['#f4f8ff', '#a9bfe6']).id
	);
	for (const [x, y, z, v] of [
		[330, 254, 0.75, 0],
		[372, 260, 0.95, 1],
		[1040, 254, 0.8, 2],
		[1068, 260, 1, 0]
	])
		s.use(f[v], x, y, z);
	s.hill(
		d,
		s.lin([
			[0, '#f7faff'],
			[0.4, '#c6d5f0'],
			[1, '#93aad8']
		])
	);
	// Lichterbaum
	const T = l.snowFir(s, 7, ['#164a3c', '#2a7352'], ['#f4f8ff', '#b7caea'], 7, true);
	const tx = 780,
		ty = 292,
		z = 1.86;
	s.glow(tx, 205, 230, '#ffcf6a', 0.6, 170);
	s.add(`<ellipse cx="${tx}" cy="${ty}" rx="150" ry="13" fill="#ffd98a" opacity=".55"/>`);
	s.use(T.id, tx, ty, z);
	const bc = ['#ffe27a', '#ff6b5e', '#ffe27a', '#6fc8ff', '#ffe27a', '#8be08a'];
	const bg = bc.map(() => '');
	T.bulbs.forEach(([x, y], j) => (bg[j % 6] += dot(tx + x * z, ty + y * z)));
	s.line(bg.join(''), '#ffd66a', 13, ' opacity=".28"');
	bg.forEach((q, j) => s.line(q, bc[j], 5.4));
	s.line(T.bulbs.map(([x, y]) => dot(tx + x * z - 0.8, ty + y * z - 0.9)).join(''), '#fff', 1.7);
	s.glow(tx, 104, 46, '#fff0b0', 0.95);
	{
		let q = '';
		for (let j = 0; j < 10; j++) {
			const an = (j / 10) * 6.283 - 1.571,
				w = j % 2 ? 5.6 : 13;
			q += (j ? 'L' : 'M') + n(tx + Math.cos(an) * w) + ' ' + n(104 + Math.sin(an) * w);
		}
		s.path(q + 'Z', '#ffd84d');
	}
	const gift = (x, y, w, h, c1, c2) =>
		s
			.path(`M${x} ${y}v${-h}h${w}v${h}Z`, c1)
			.path(`M${n(x + w * 0.42)} ${y}v${-h}h${n(w * 0.16)}v${h}Z`, c2)
			.line(`M${n(x + w / 2)} ${y - h}q-9-9-9-2t9 2q9-9 9-2t-9 2`, c2, 2.4);
	gift(718, 299, 26, 19, '#d8433f', '#ffe08a');
	gift(748, 303, 20, 15, '#3f86c9', '#fff');
	gift(808, 302, 30, 20, '#3f9a6a', '#ffe08a');
	gift(842, 298, 19, 24, '#8f5ab8', '#ffd1e0');
	// Schneemann
	s.add(
		`<g transform="translate(655 288)"><ellipse cy="1" rx="30" ry="5" fill="#7f97cc" opacity=".6"/>${`<circle cy="-17" r="19" fill="${s.rad(
			[
				[0, '#fff'],
				[0.6, '#f1f6ff'],
				[1, '#b9cbeb']
			]
		)}"/><circle cy="-43" r="14" fill="${s.rad([
			[0, '#fff'],
			[0.6, '#f1f6ff'],
			[1, '#b9cbeb']
		])}"/><circle cy="-63" r="10.500" fill="${s.rad([
			[0, '#fff'],
			[0.6, '#f1f6ff'],
			[1, '#b9cbeb']
		])}"/>`}${L('M-12-45L-28-56M-24-53l-1-7M12-45L27-53M23-51l3-6', '#5a4033', 2.2)}${L('M-3.500-66h.1M4-66h.1M0-45h.1M0-38h.1M0-22h.1', '#26304f', 2.8)}${P('M0-64l13 3l-12 2Z', '#ff8a3a')}${L('M-9-54Q0-49 9-54M6-52L9-39', '#d8433f', 4.5)}${P('M-13-71h26v3h-26ZM-8-71v-14h16v14Z', '#26304f')}${P('M-8-74h16v3h-16Z', '#d8433f')}</g>`
	);
	{
		const y = 276,
			sh = { shadow: '#5f78b5', skin: '#f0c09a' };
		person(s, 'm', 1012, y, 74, {
			...W1.m,
			...sh,
			flip: 1,
			hands: [
				[-15, -44],
				[18, -50]
			]
		});
		person(s, 'f', 980, y, 69, {
			...W1.f,
			...sh,
			flip: 1,
			hands: [
				[-18, -48],
				[22, -92]
			]
		});
		person(s, 'g', 704, y + 2, 51, {
			...W1.g,
			...sh,
			flip: 1,
			hands: [
				[-17, -40],
				[25, -66]
			]
		});
		person(s, 'b', 876, y + 2, 50, {
			...W1.b,
			...sh,
			flip: 1,
			hands: [
				[10, -40],
				[22, -42]
			],
			feet: [
				[-9, 0],
				[10, 0]
			],
			front:
				P('M7-62h26v20h-26Z', '#d8433f') +
				P('M17.500-62h5v20h-5Z', '#ffe08a') +
				L('M20-62q-9-9-9-2t9 2q9-9 9-2t-9 2', '#ffe08a', 2.4)
		});
		dog(s, 926, y + 3, 0.85, 'run', {
			...sh,
			flip: 1,
			scarf: '#3f9a6a',
			front:
				P('M13-45Q13-58 22-60Q14-63 6-55Q3-52 2-48L5-47Q8-52 11-52Z', '#b8302c') +
				P('M13-45Q12-59 20-60Q28-57 28-46Z', '#e0383f') +
				L('M13.500-45.500Q20-48.500 27.500-46', '#fff', 4.6) +
				L('M3-46.500h.1', '#fff', 6.5)
		});
	}
	for (const [x, y, z, v] of [
		[60, 292, 1.35, 0],
		[132, 300, 1.75, 1],
		[205, 294, 1.2, 2],
		[1080, 296, 1.35, 1],
		[1150, 304, 1.85, 2]
	]) {
		s.add(
			`<ellipse cx="${x + 10}" cy="${y}" rx="${n(40 * z)}" ry="5" fill="#6f88c2" opacity=".5"/>`
		);
		s.use(f[v], x, y, z);
	}
	l.dots(s, 70, '#fff', 3.4, 15, [0, 0, 1200, 310], ' opacity=".85"');
	l.dots(s, 110, '#fff', 2, 16, [0, 0, 1200, 310], ' opacity=".75"');
};

// Aufruf: npm run monatsbilder [-- 03 12] – ohne Angabe alle Monate.
const only = process.argv.slice(2);
const targets = ['../../static/monatsbilder/', '../../website/img/monate/'];
for (const [month, draw] of Object.entries(S)) {
	if (only.length && !only.includes(month)) continue;
	const svg = new Svg();
	draw(svg);
	const text = svg.toString();
	if (/NaN|undefined/.test(text)) throw new Error(`Monat ${month}: ungültige Zahl im SVG`);
	for (const target of targets)
		writeFileSync(new URL(`${target}${month}.svg`, import.meta.url), text);
	console.log(`${month}.svg ${(text.length / 1024).toFixed(1)} KB`);
}
