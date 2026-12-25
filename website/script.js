// Website des Familienplaners: Menü, Einblenden beim Scrollen, Monatsband und Bildergalerie.
// Ohne JavaScript bleibt alles lesbar; das hier ist nur Komfort.

document.addEventListener('DOMContentLoaded', () => {
	// Menü auf dem Handy
	const toggle = document.querySelector('.menu-toggle');
	const nav = document.querySelector('#nav');
	toggle?.addEventListener('click', () => {
		const open = nav.classList.toggle('open');
		toggle.setAttribute('aria-expanded', String(open));
	});
	nav?.addEventListener('click', (event) => {
		if (event.target instanceof HTMLAnchorElement) {
			nav.classList.remove('open');
			toggle?.setAttribute('aria-expanded', 'false');
		}
	});

	// Abschnitte beim Scrollen einblenden
	const reveal = document.querySelectorAll('.reveal');
	if ('IntersectionObserver' in window) {
		const observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (!entry.isIntersecting) continue;
					entry.target.classList.add('visible');
					observer.unobserve(entry.target);
				}
			},
			{ rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
		);
		reveal.forEach((el) => observer.observe(el));
	} else {
		reveal.forEach((el) => el.classList.add('visible'));
	}

	// Monatsband: Bilder verdoppeln, damit die Laufschrift nahtlos weiterläuft
	const row = document.querySelector('.month-row');
	if (row) {
		for (const img of [...row.children]) row.append(img.cloneNode(true));
	}

	// Vollbild für alle Screenshots: Galerie und Bilder in den Geräterahmen.
	// Geblättert wird innerhalb der Gruppe, aus der das Bild geöffnet wurde.
	const dialog = document.querySelector('.lightbox');
	const big = dialog?.querySelector('img');
	const caption = dialog?.querySelector('.lightbox-caption');
	const gallery = [...document.querySelectorAll('.gallery-grid button')].map((button) => ({
		trigger: button,
		src: button.dataset.full,
		alt: button.querySelector('img').alt,
		caption: button.querySelector('span').textContent
	}));
	const framed = [
		...document.querySelectorAll('main .phone img, main .browser img, main .tablet img')
	].map((img) => {
		img.tabIndex = 0;
		img.setAttribute('role', 'button');
		img.classList.add('zoomable');
		img.title = 'Vergrößern';
		return { trigger: img, src: img.getAttribute('src'), alt: img.alt, caption: img.alt };
	});
	let items = gallery;
	let current = 0;

	function show(index) {
		current = (index + items.length) % items.length;
		const item = items[current];
		big.src = item.src;
		big.alt = item.alt;
		caption.textContent = item.caption;
	}

	if (dialog && typeof dialog.showModal === 'function') {
		for (const group of [gallery, framed]) {
			group.forEach((item, index) => {
				const open = () => {
					items = group;
					show(index);
					dialog.showModal();
				};
				item.trigger.addEventListener('click', open);
				item.trigger.addEventListener('keydown', (event) => {
					if (event.target !== item.trigger) return;
					if (event.key === 'Enter' || event.key === ' ') {
						event.preventDefault();
						open();
					}
				});
			});
		}
		dialog.querySelector('.lightbox-close').addEventListener('click', () => dialog.close());
		dialog.querySelector('.lightbox-prev').addEventListener('click', () => show(current - 1));
		dialog.querySelector('.lightbox-next').addEventListener('click', () => show(current + 1));
		dialog.addEventListener('click', (event) => {
			if (event.target === dialog) dialog.close();
		});
		dialog.addEventListener('keydown', (event) => {
			if (event.key === 'ArrowLeft') show(current - 1);
			if (event.key === 'ArrowRight') show(current + 1);
		});
		// Wischen auf dem Handy
		let startX = null;
		dialog.addEventListener('touchstart', (event) => (startX = event.touches[0].clientX), {
			passive: true
		});
		dialog.addEventListener('touchend', (event) => {
			if (startX === null) return;
			const dx = event.changedTouches[0].clientX - startX;
			if (Math.abs(dx) > 50) show(current + (dx < 0 ? 1 : -1));
			startX = null;
		});
	}
});
