(() => {
  'use strict';
  window.LCNImages?.apply(document);
  const menu = document.getElementById('nd-main-menu');
  const toggle = document.querySelector('.nd-detail .detail-menu-toggle');
  if (toggle && menu) {
    menu.classList.add('detail-main-menu');
    fetch('components/header.html?v=two-add-links-20261105').then(response => {
      if (!response.ok) throw new Error('Navigation konnte nicht geladen werden');
      return response.text();
    }).then(html => {
      const list = new DOMParser().parseFromString(html, 'text/html').querySelector('.main-nav > ul');
      if (!list) return;
      list.querySelectorAll('[class]').forEach(node => node.removeAttribute('class'));
      menu.replaceChildren(list);
    }).catch(() => {});
    document.addEventListener('click', event => {
      if ((!menu.contains(event.target) && !toggle.contains(event.target)) || event.target.closest('#nd-main-menu a')) {
        menu.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
    toggle.addEventListener('click', () => { menu.hidden = !menu.hidden; toggle.setAttribute('aria-expanded', String(!menu.hidden)); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { menu.hidden = true; toggle.setAttribute('aria-expanded', 'false'); toggle.focus(); } });
    new ResizeObserver(() => document.documentElement.style.setProperty('--detail-header-height', document.getElementById('header-placeholder').getBoundingClientRect().height + 'px')).observe(document.getElementById('header-placeholder'));
  }
  const links = [...document.querySelectorAll('.nd-detail .side-nav [data-view]')];
  if (!links.length) return;
  const chapters = links[0].closest('.side-nav');
  const mobile = matchMedia('(max-width: 600px)');
  const backToTop = document.getElementById('therapy-back-to-top');
  if (backToTop) {
    let previousY = Math.max(0, window.scrollY);
    let hideTimer;
    let returningToTop = false;
    window.addEventListener('scroll', () => {
      const y = Math.max(0, window.scrollY);
      if (y === previousY) return;
      const movingUp = y < previousY;
      previousY = y;
      clearTimeout(hideTimer);
      returningToTop = returningToTop && movingUp && y > 0;
      if (returningToTop) {
        hideTimer = setTimeout(() => { returningToTop = false; }, 150);
        return;
      }
      const show = movingUp && mobile.matches && chapters.getBoundingClientRect().bottom <= 0;
      backToTop.hidden = !show;
      if (show) hideTimer = setTimeout(() => { backToTop.hidden = true; }, 1400);
    }, {passive: true});
    backToTop.addEventListener('click', () => {
      (chapters.querySelector('[aria-current]') || links[0]).focus({preventScroll: true});
      backToTop.hidden = true;
      returningToTop = !matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({top: 0, behavior: returningToTop ? 'smooth' : 'instant'});
    });
  }
  const panels = links.map(link => document.getElementById(link.dataset.view));
  const aliases = { '#ablauf': 'termin', '#fuer-wen': 'ueberblick' };
  function show(hash, scroll = false) {
    const target = document.getElementById(aliases[hash] || hash.slice(1));
    const panel = target?.closest('.nd-panel') || panels[0];
    panels.forEach(p => { p.hidden = p !== panel; });
    links.forEach(link => { if (link.dataset.view === panel.id) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current'); });
    document.dispatchEvent(new Event('lcn-treatment-view-changed'));
    if (scroll) {
      const context = document.querySelector('.ux-detail #view-content');
      const destination = target?.matches('#anbieter, #community-bewertung') ? target : context || target || document.getElementById('view-content');
      destination.scrollIntoView({ block: 'start' });
    }
  }
  document.addEventListener('click', event => {
    if (event.defaultPrevented) return;
    const link = event.target.closest('a[href^="#"]');
    if (!link || !document.querySelector('.nd-detail .detail-layout').contains(link)) return;
    const hash = link.getAttribute('href');
    // Map controls also use href="#"; only route actual content links.
    if (!hash || hash === '#') return;
    const aliases = { '#ablauf': 'termin', '#fuer-wen': 'ueberblick' };
    const target = document.getElementById(aliases[hash] || hash.slice(1));
    if (!target?.closest('.nd-panel')) return;
    event.preventDefault();
    history.replaceState(history.state, '', hash);
    const fromMobileTab = backToTop && mobile.matches && chapters.contains(link);
    show(hash, !fromMobileTab);
    if (fromMobileTab) window.scrollTo({top: 0, behavior: 'instant'});
  });
  links.forEach((link, index) => link.addEventListener('keydown', event => {
    let next;
    if (event.key === 'ArrowDown') next = (index + 1) % links.length;
    if (event.key === 'ArrowUp') next = (index + links.length - 1) % links.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = links.length - 1;
    if (next !== undefined) { event.preventDefault(); links[next].click(); links[next].focus(); }
  }));
  show(location.hash);
  window.addEventListener('hashchange', () => show(location.hash));
  window.addEventListener('popstate', () => show(location.hash));
})();
