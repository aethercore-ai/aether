<script>
/* single-file router: #/terminal and #/docs open the terminal and the handbook full screen */
(() => {
  const SRC = { app: '/frame/terminal', docs: '/frame/docs' };
  const titles = { app: 'AETHER Terminal', docs: 'AETHER Docs' }, home = document.title, frames = {};
  function frame(page) {
    if (frames[page]) return frames[page];
    const f = document.createElement('iframe'); f.className = 'aview'; f.title = titles[page];
    f.setAttribute('allow', 'clipboard-write'); f.src = SRC[page]; document.body.appendChild(f);
    return frames[page] = f;
  }
  function render() {
    const h = location.hash; let page = null, sub = '';
    if (h.startsWith('#/terminal')) page = 'app'; else if (h.startsWith('#/docs')) { page = 'docs'; sub = h.slice(7); }
    Object.entries(frames).forEach(([k, f]) => f.classList.toggle('on', k === page));
    document.documentElement.classList.toggle('view-open', !!page);
    document.title = page ? titles[page] : home;
    if (!page) return;
    const f = frame(page); requestAnimationFrame(() => requestAnimationFrame(() => f.classList.add('on')));
    const go = () => { try { const d = f.contentDocument; if (sub) { const t = d.getElementById(sub); t && t.scrollIntoView(); } else if (page === 'docs') f.contentWindow.scrollTo(0, 0); f.contentWindow.focus(); } catch (e) {} };
    if (f.contentDocument && f.contentDocument.readyState === 'complete' && f.dataset.ready) go(); else f.addEventListener('load', () => { f.dataset.ready = 1; go(); }, { once: true });
  }
  window.AETHER_NAV = (page, hash) => {
    if (page === 'app') location.hash = '#/terminal';
    else if (page === 'docs') location.hash = '#/docs' + (hash ? '/' + hash.slice(1) : '');
    else { if (hash) location.hash = hash; else history.pushState('', home, location.pathname + location.search); render(); if (hash) { const t = document.querySelector(hash); t && t.scrollIntoView(); } }
  };
  addEventListener('hashchange', render); render();
  const pre = () => Object.values(SRC).forEach(h => { const l = document.createElement('link'); l.rel = 'prefetch'; l.href = h; document.head.appendChild(l); });
  addEventListener('load', () => { if (window.requestIdleCallback) requestIdleCallback(pre, { timeout: 2500 }); else setTimeout(pre, 1500); });
})();
</script>
