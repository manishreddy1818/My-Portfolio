(() => {
  const gallery = document.querySelector('#gallery');
  if (!gallery) return;

  const list = gallery.querySelector('.project-list');
  const cards = [...list.querySelectorAll('.project-card')];
  const links = new Map(cards.map((card) => [card, card.querySelector('.project-link')]));
  const filters = [...gallery.querySelectorAll('[data-filter]')];
  const views = [...gallery.querySelectorAll('.view-options [data-view]')];
  const stripControls = gallery.querySelector('.strip-controls');
  const stepButtons = [...stripControls.querySelectorAll('[data-step]')];
  const status = gallery.querySelector('#gallery-status');
  const narrow = window.matchMedia('(max-width: 760px)');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const { gsap, Flip } = window;
  if (gsap && Flip) gsap.registerPlugin(Flip);

  let category = 'All';
  let preferredView;
  let visibleCards = cards;
  let active = 0;
  let animation;
  let pointer;
  let suppressClick = false;
  let wheelDelta = 0;
  let lastWheelEvent = -Infinity;
  let lastWheelStep = -Infinity;

  function showGallery(animate = false) {
    animation?.progress(1);
    animation = undefined;
    const first = animate && !reduced.matches && gsap && Flip ? Flip.getState(cards) : null;
    const view = preferredView ?? (narrow.matches || reduced.matches ? 'grid' : 'strip');
    const strip = view === 'strip';
    gallery.dataset.view = view;
    stripControls.hidden = !strip;

    for (const button of filters) {
      button.setAttribute('aria-pressed', String(button.dataset.filter === category));
    }
    for (const button of views) {
      button.setAttribute('aria-pressed', String(button.dataset.view === view));
    }

    visibleCards = cards.filter((card) => category === 'All' || card.dataset.category === category);
    const count = visibleCards.length;
    const centered = visibleCards[active];
    const previous = visibleCards[(active + count - 1) % count];
    const next = visibleCards[(active + 1) % count];

    for (const card of cards) {
      let position;
      if (strip) {
        if (card === centered) position = 'current';
        else if (card === next) position = 'next';
        else if (card === previous) position = 'previous';
      }
      if (position) card.dataset.position = position;
      else delete card.dataset.position;
      card.hidden = strip ? !position : !visibleCards.includes(card);

      const side = strip && !card.hidden && card !== centered;
      const link = links.get(card);
      if (side) {
        link.tabIndex = -1;
        link.setAttribute('aria-hidden', 'true');
      } else {
        link.removeAttribute('tabindex');
        link.removeAttribute('aria-hidden');
      }
    }

    if (centered && strip) {
      const title = centered.querySelector('h3').textContent;
      status.textContent = (active + 1) + ' / ' + count + ' — ' + title;
    } else {
      status.textContent = count + (count === 1 ? ' project' : ' projects');
    }
    for (const button of stepButtons) button.disabled = count < 2;

    if (first) {
      animation = Flip.from(first, {
        duration: strip ? .42 : .5,
        ease: 'power3.out',
        scale: true,
        prune: true,
        onEnter: (entering) => gsap.fromTo(entering, { opacity: 0 }, {
          opacity: (index, element) => element.dataset.position && element.dataset.position !== 'current' ? .78 : 1,
          duration: .28,
          clearProps: 'opacity',
        }),
      });
    }
  }

  function isStrip() {
    return gallery.dataset.view === 'strip';
  }

  function canStep() {
    return isStrip() && visibleCards.length > 1;
  }

  function selectProject(index) {
    if (index === active) return;
    const focusedCard = document.activeElement?.closest('.project-card');
    active = index;
    showGallery(true);
    if (focusedCard) links.get(visibleCards[active]).focus({ preventScroll: true });
  }

  function move(direction) {
    const count = visibleCards.length;
    if (count > 1) selectProject((active + direction + count) % count);
  }

  for (const button of filters) {
    button.addEventListener('click', () => {
      if (category === button.dataset.filter) {
        if (isStrip() && active !== 0) selectProject(0);
        return;
      }
      category = button.dataset.filter;
      active = 0;
      showGallery(true);
    });
  }

  for (const button of views) {
    button.addEventListener('click', () => {
      preferredView = button.dataset.view;
      if (preferredView !== gallery.dataset.view) showGallery(true);
    });
  }
  for (const button of stepButtons) {
    button.addEventListener('click', () => move(Number(button.dataset.step)));
  }

  gallery.addEventListener('keydown', (event) => {
    if (!canStep() || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    move(event.key === 'ArrowLeft' ? -1 : 1);
  });

  list.addEventListener('click', (event) => {
    if (!isStrip()) return;
    if (suppressClick && event.detail > 0) {
      suppressClick = false;
      event.preventDefault();
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const card = event.target.closest('.project-card');
    if (!card || card.dataset.position === 'current') return;
    event.preventDefault();
    selectProject(visibleCards.indexOf(card));
  });

  list.addEventListener('wheel', (event) => {
    if (!canStep() || event.ctrlKey || event.metaKey || event.altKey || !event.cancelable) return;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (!delta) return;
    event.preventDefault();
    const now = performance.now();
    if (now - lastWheelEvent > 140 || Math.sign(wheelDelta) !== Math.sign(delta)) wheelDelta = 0;
    lastWheelEvent = now;
    const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? list.clientHeight : 1;
    wheelDelta += delta * scale;
    if (Math.abs(wheelDelta) < 36 || now - lastWheelStep < 225) return;
    move(Math.sign(wheelDelta));
    wheelDelta = 0;
    lastWheelStep = now;
  }, { passive: false });

  list.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick = false;
    if (!canStep() || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false };
  });

  list.addEventListener('pointermove', (event) => {
    if (pointer?.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    if (!pointer.dragging) {
      if (Math.abs(dx) < 9 || Math.abs(dx) < Math.abs(dy) * 1.15) return;
      pointer.dragging = true;
      list.setPointerCapture(event.pointerId);
      list.toggleAttribute('data-dragging', true);
    }
    if (!reduced.matches) {
      const offset = Math.max(-38, Math.min(38, dx * .22));
      list.style.setProperty('--gallery-drag', offset + 'px');
    }
  });

  function clearPointer() {
    pointer = undefined;
    list.removeAttribute('data-dragging');
    list.style.removeProperty('--gallery-drag');
  }

  list.addEventListener('pointerup', (event) => {
    if (pointer?.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x;
    const dragged = pointer.dragging;
    clearPointer();
    if (!dragged) return;
    suppressClick = true;
    if (Math.abs(dx) >= Math.min(48, innerWidth * .1)) move(dx < 0 ? 1 : -1);
  });
  list.addEventListener('pointercancel', clearPointer);
  list.addEventListener('lostpointercapture', clearPointer);
  list.addEventListener('pointerleave', () => {
    if (pointer && !pointer.dragging) clearPointer();
  });
  list.addEventListener('dragstart', (event) => {
    if (isStrip()) event.preventDefault();
  });

  for (const element of gallery.querySelectorAll('[data-enhanced]')) element.hidden = false;
  narrow.addEventListener('change', () => showGallery());
  reduced.addEventListener('change', () => showGallery());
  showGallery();
})();
