(() => {
  const gsap = window.gsap;
  const scrollTrigger = window.ScrollTrigger;
  const scrollTo = window.ScrollToPlugin;
  const hero = document.querySelector('.hero');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  if (gsap && scrollTrigger) gsap.registerPlugin(scrollTrigger);
  if (gsap && scrollTo) gsap.registerPlugin(scrollTo);

  function transitionCover(url, transition) {
    if (!transition) return;
    // The browser can cancel a cross-document transition after dispatching either event.
    for (const phase of [transition.ready, transition.updateCallbackDone, transition.finished]) phase.catch(() => {});
    if (!url || reduce.matches) return;
    const destination = new URL(url, location.href);
    const card = [...document.querySelectorAll('.project-link')].find((link) => (
      new URL(link.href).pathname === destination.pathname && !link.closest('[hidden]')
    ));
    const cover = card?.querySelector('.project-cover');
    if (!cover) return;
    cover.style.viewTransitionName = 'case-cover';
    const clear = () => cover.style.removeProperty('view-transition-name');
    transition.finished.then(clear, clear);
  }

  window.addEventListener('pageswap', (event) => transitionCover(event.activation?.entry?.url, event.viewTransition));
  window.addEventListener('pagereveal', (event) => transitionCover(window.navigation?.activation?.from?.url, event.viewTransition));

  function revealOnScroll(section, elements) {
    if (!elements.length || section.getBoundingClientRect().top < innerHeight * .88) return;
    gsap.from(elements, {
      y: 34,
      opacity: 0,
      duration: .75,
      ease: 'power3.out',
      stagger: .075,
      scrollTrigger: { trigger: section, start: 'top 88%', once: true }
    });
  }

  if (!hero) {
    const caseMain = document.querySelector('.case-main');
    if (!gsap || !caseMain) return;
    gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
      gsap.from('.case-intro > *', { opacity: 0, y: 24, duration: .72, ease: 'power3.out', stagger: .075, clearProps: 'opacity,transform' });
      if (scrollTrigger) {
        for (const part of caseMain.querySelectorAll('.case-details > section, .case-next')) {
          revealOnScroll(part, [...part.children]);
        }
      }
    });
    return;
  }

  const header = document.querySelector('.site-header');
  const stage = document.querySelector('.scene');
  const portrait = stage.querySelector('.hero-portrait');
  const canvas = stage.querySelector('.scene-canvas');
  const work = document.querySelector('#projects');
  const gallery = document.querySelector('#gallery');
  const pointer = window.matchMedia('(min-width: 761px) and (hover: hover) and (pointer: fine)');
  const pose = { x: 0, y: 0, recede: 0, intro: 1 };
  let renderer = null;
  let drawFrame = 0;
  let generating = false;
  let introPlayed = false;
  let motionVersion = 0;
  let scrollTween;
  let wheelHandoffUntil = 0;
  let backdropVisible = true;
  let pointerTween;
  let openingTween;
  let introTween;
  let effects;
  let cachedHeroBounds;

  header.setAttribute('data-ready', '');
  const updateHeader = () => {
    header.toggleAttribute('data-scrolled', window.scrollY > header.offsetHeight);
    header.toggleAttribute('data-light', document.querySelector('#about').getBoundingClientRect().top <= header.offsetHeight * .5);
    const visible = work.getBoundingClientRect().bottom > 0;
    if (visible && !backdropVisible) queueDraw();
    backdropVisible = visible;
    stage.toggleAttribute('data-offscreen', !visible);
    if (!gsap || !scrollTrigger || reduce.matches) {
      const receded = hero.getBoundingClientRect().bottom < innerHeight * .65;
      stage.toggleAttribute('data-still-receded', receded);
    } else stage.removeAttribute('data-still-receded');
  };
  window.addEventListener('scroll', updateHeader, { passive: true });

  function stopRenderer() {
    stage.removeAttribute('data-webgl');
    renderer?.destroy();
    renderer = null;
  }

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    introTween?.kill();
    pose.intro = 1;
    stopRenderer();
  });

  function drawScene() {
    drawFrame = 0;
    if (!backdropVisible || document.hidden) return;
    stage.style.setProperty('--scene-progress', pose.recede.toFixed(3));
    stage.style.setProperty('--hero-x', (pose.x * 12).toFixed(2) + 'px');
    stage.style.setProperty('--hero-y', (pose.y * 8).toFixed(2) + 'px');
    if (!renderer) return;
    if (renderer.render(pose)) stage.setAttribute('data-webgl', '');
    else stopRenderer();
  }

  function queueDraw() {
    if (!drawFrame) drawFrame = requestAnimationFrame(drawScene);
  }

  window.addEventListener('resize', () => {
    cachedHeroBounds = undefined;
    updateHeader();
    queueDraw();
  }, { passive: true });
  document.addEventListener('visibilitychange', queueDraw);

  async function startRenderer(version) {
    if (!window.createPortfolioScene || generating || renderer) return;
    generating = true;
    try {
      await portrait.decode();
    } catch {
      return;
    } finally {
      generating = false;
    }
    if (version !== motionVersion || reduce.matches || !backdropVisible) return;
    renderer = window.createPortfolioScene(canvas, portrait);
    if (!renderer) return;
    if (scrollY < 24 && !introPlayed) {
      introPlayed = true;
      pose.intro = 0;
      introTween = gsap.to(pose, { intro: 1, duration: 2.65, ease: 'none', onUpdate: queueDraw });
    }
    queueDraw();
  }

  function startScroll(target, hash, fromWheel) {
    scrollTween?.kill();
    const headerOffset = target === hero ? 0 : Math.ceil(header.getBoundingClientRect().height);
    target.focus({ preventScroll: true });
    if (location.hash !== hash) {
      try {
        history.pushState(null, '', hash);
      } catch {
        location.hash = hash;
      }
    }
    if (fromWheel) wheelHandoffUntil = performance.now() + 420;
    scrollTween = gsap.to(window, {
      duration: target === work && scrollY < 32 ? 1.33 : 1.05,
      ease: 'power2.inOut',
      scrollTo: { y: target, offsetY: headerOffset, autoKill: true }
    });
  }

  if (gsap && scrollTo) {
    document.addEventListener('click', (event) => {
      if (reduce.matches || event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const href = event.target.closest('a[href^="#"]')?.getAttribute('href');
      const target = href && document.getElementById(href.slice(1));
      if (!target || target.id === 'main') return;
      event.preventDefault();
      startScroll(target, href, false);
    });

    window.addEventListener('wheel', (event) => {
      if (reduce.matches || !pointer.matches || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !event.cancelable || event.deltaY <= Math.abs(event.deltaX)) return;
      if (performance.now() < wheelHandoffUntil && scrollTween?.isActive()) {
        event.preventDefault();
        event.stopPropagation();
      } else if (scrollY < 24 && !scrollTween?.isActive() && hero.contains(event.target)) {
        event.preventDefault();
        startScroll(work, '#projects', true);
      }
    }, { passive: false, capture: true });

    window.addEventListener('popstate', () => {
      scrollTween?.kill();
      wheelHandoffUntil = 0;
    });
  }

  if (gsap) {
    effects = gsap.matchMedia();
    effects.add('(prefers-reduced-motion: no-preference)', () => {
      const version = ++motionVersion;
      document.documentElement.toggleAttribute('data-motion-scroll', Boolean(scrollTo));
      const title = hero.querySelectorAll('.hero-word');
      if (scrollY < 24 && !location.hash.replace(/^#home$/, '')) {
        openingTween = gsap.timeline({ defaults: { ease: 'power3.out', duration: .92 } })
          .from(header.children, { y: -10, opacity: 0, stagger: .09 }, 0)
          .from(title, { yPercent: 35, opacity: 0, stagger: .105 }, .26)
          .from('.hero-name, .hero-summary, .hero-cta', { y: 13, opacity: 0, stagger: .13 }, .57);
      }

      if (scrollTrigger) {
        const sceneScroll = gsap.timeline({
          scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: .4, invalidateOnRefresh: true }
        });
        sceneScroll.to(pose, { recede: 1, ease: 'none', onUpdate: queueDraw }, 0)
          .to(hero.querySelector('.hero-content'), { y: -60, opacity: .12, ease: 'power1.in' }, 0)
          .to(hero.querySelector('.hero-cta'), { y: -28, opacity: 0, ease: 'power2.in' }, 0);
        if (work.getBoundingClientRect().top > innerHeight * .6) {
          gsap.from(gallery, {
            opacity: .2, y: 62, scale: .95, ease: 'power2.out',
            scrollTrigger: { trigger: work, start: 'top 94%', end: 'top 18%', scrub: .32 }
          });
        }
        for (const section of document.querySelectorAll('.about-intro, .about-notes, .certificates, .contact-grid')) {
          const elements = section.querySelectorAll('.about-list > div, .certificate-list > li, .leadership-list > li, .contact-links > li');
          revealOnScroll(section, elements.length ? [...elements] : [...section.children]);
        }
      }

      startRenderer(version);
      updateHeader();
      queueDraw();
      return () => {
        motionVersion++;
        document.documentElement.removeAttribute('data-motion-scroll');
        introTween?.kill();
        openingTween?.kill();
        pointerTween?.kill();
        scrollTween?.kill();
        stopRenderer();
        Object.assign(pose, { x: 0, y: 0, recede: 0, intro: 1 });
        updateHeader();
        queueDraw();
      };
    });

    hero.addEventListener('pointermove', (event) => {
      if (reduce.matches || !pointer.matches || event.pointerType !== 'mouse') return;
      const bounds = cachedHeroBounds ??= hero.getBoundingClientRect();
      pose.x = Math.max(-1, Math.min(1, (event.clientX - bounds.left) / bounds.width * 2 - 1));
      pose.y = Math.max(-1, Math.min(1, event.clientY / innerHeight * 2 - 1));
      pointerTween?.kill();
      queueDraw();
    });
    hero.addEventListener('pointerleave', () => {
      if (reduce.matches) return;
      cachedHeroBounds = undefined;
      pointerTween?.kill();
      pointerTween = gsap.to(pose, { x: 0, y: 0, duration: .65, ease: 'power2.out', onUpdate: queueDraw });
    });
  }
  updateHeader();
})();
