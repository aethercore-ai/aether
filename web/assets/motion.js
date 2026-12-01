/* AETHER motion layer, on top of chrome.js:
   1 zoom-through into the terminal, 2 light beams from the mark to the four agents, 3 decoding numbers,
   4 magnetic chrome buttons, 5 a wordmark that catches the light, 6 a sheen across headings, 7 thorn glints.
   Nothing here runs with reduced motion; the heavy parts skip phones and coarse pointers. */
(() => {
  'use strict';
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const fine = matchMedia('(pointer:fine)').matches;
  const wide = () => innerWidth > 1000;
  const once = (el, cb, opts) => { const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.disconnect(); cb(); } }), opts || { threshold: .35 }); io.observe(el); };

  // ---------- 1 · zoom-through: the mark grows past the camera and the terminal opens behind it ----------
  const zt = document.createElement('div'); zt.id = 'zt'; zt.setAttribute('aria-hidden', 'true');
  zt.innerHTML = '<img src="/assets/logo-a-512.webp" alt=""><i></i>'; document.body.appendChild(zt);
  let zooming = false;
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href="#/terminal"]'); if (!a || zooming || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); zooming = true;
    zt.classList.remove('out'); zt.classList.add('go');
    setTimeout(() => { location.hash = '#/terminal'; }, 640);
    setTimeout(() => { zt.classList.add('out'); }, 860);
    setTimeout(() => { zt.classList.remove('go', 'out'); zooming = false; }, 1500);
  }, true);

  // ---------- 2 · beams: four lines of light leave the mark, reach the agents and meet at RISK-04 ----------
  function beams() {
    const grid = $('.agents'); if (!grid || !wide()) return;
    const box = document.createElement('div'); box.className = 'beams'; box.setAttribute('aria-hidden', 'true');
    box.innerHTML = '<img src="/assets/logo-a-160.png" alt=""><svg><defs><linearGradient id="bmG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#9aa1ad" stop-opacity=".35"/></linearGradient><radialGradient id="bmP"><stop offset="0" stop-color="#fff"/><stop offset=".4" stop-color="#e9edf5" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs></svg>';
    grid.parentNode.insertBefore(box, grid);
    const svg = $('svg', box), NS = 'http://www.w3.org/2000/svg';
    const draw = () => {
      $$('path,circle', svg).forEach(n => n.remove());
      const g = grid.getBoundingClientRect(), b = box.getBoundingClientRect(), W = b.width, H = b.height;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      const ox = W / 2, oy = 34;
      $$('.agent', grid).forEach((card, i) => {
        const r = card.getBoundingClientRect(), tx = r.left - g.left + r.width / 2, ty = H;
        const d = `M${ox} ${oy} C ${ox} ${H * .62}, ${tx} ${H * .38}, ${tx} ${ty}`;
        const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('class', 'bm'); p.style.setProperty('--len', 900); p.style.transitionDelay = (i * .12) + 's'; svg.appendChild(p);
        const c = document.createElementNS(NS, 'circle'); c.setAttribute('r', 5); c.setAttribute('fill', 'url(#bmP)'); c.setAttribute('class', 'pulse');
        const m = document.createElementNS(NS, 'animateMotion'); m.setAttribute('dur', '2.4s'); m.setAttribute('repeatCount', 'indefinite'); m.setAttribute('begin', (1 + i * .3) + 's'); m.setAttribute('path', d); m.setAttribute('keyPoints', '0;1'); m.setAttribute('keyTimes', '0;1'); m.setAttribute('calcMode', 'spline'); m.setAttribute('keySplines', '.5 0 .5 1');
        c.appendChild(m); svg.appendChild(c);
      });
    };
    draw(); let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (!wide()) { box.remove(); return; } draw(); }, 200); });
    once(box, () => { box.classList.add('on'); grid.classList.add('linked'); }, { threshold: .4 });
    new IntersectionObserver(([e]) => { try { e.isIntersecting ? svg.unpauseAnimations() : svg.pauseAnimations(); } catch (err) {} }).observe(box);
  }

  // ---------- 3 · decode: digits spin briefly before they lock on the real value ----------
  const DIG = '0123456789';
  function decode(el, ms = 520) {
    // only when the value really changed: the observers below would otherwise re-trigger on our own frames
    if (!el || el._dec || el._last === el.textContent) return;
    const nodes = []; const walk = n => { if (n.nodeType === 3) { if (/\d/.test(n.nodeValue)) nodes.push([n, n.nodeValue]); } else n.childNodes.forEach(walk); }; walk(el);
    if (!nodes.length) { el._last = el.textContent; return; } el._dec = true; el._last = nodes.map(x => x[1]).join('') && el.textContent;
    const t0 = performance.now();
    (function f(t) {
      const k = Math.min(1, (t - t0) / ms);
      nodes.forEach(([n, final]) => { n.nodeValue = k >= 1 ? final : final.replace(/\d/g, (d, i) => (i / final.length < k ? d : DIG[(Math.random() * 10) | 0])); });
      if (k < 1) requestAnimationFrame(f); else { el._dec = false; el._last = el.textContent; }
    })(t0);
  }
  window.AE_decode = decode;
  const rows = $('#lvRows'), sym = $('#lvSym');
  if (rows) new MutationObserver(() => { $$('.fd', rows).forEach(n => decode(n, 620)); decode(sym, 520); }).observe(rows, { childList: true });
  ['#sScans', '#sTokens', '#sUsers', '#sTotal', '#inv', '#top10'].forEach(id => { const n = $(id); if (n) new MutationObserver(() => decode(n, 420)).observe(n, { childList: true, characterData: true, subtree: true }); });

  // ---------- 4 · magnetic chrome buttons ----------
  if (fine) $$('.btn, .ico').forEach(b => {
    b.addEventListener('pointermove', e => { const r = b.getBoundingClientRect(); b.style.setProperty('--tx', ((e.clientX - r.left) / r.width - .5) * 10 + 'px'); b.style.setProperty('--ty', ((e.clientY - r.top) / r.height - .5) * 8 + 'px'); });
    b.addEventListener('pointerleave', () => { b.style.setProperty('--tx', '0px'); b.style.setProperty('--ty', '0px'); });
  });

  // ---------- 5 · the footer wordmark catches the light ----------
  const word = $('.bigword');
  if (word && fine) $('footer').addEventListener('pointermove', e => { const r = word.getBoundingClientRect(); word.style.setProperty('--wx', ((e.clientX - r.left) / r.width * 100).toFixed(1) + '%'); word.style.setProperty('--wy', ((e.clientY - r.top) / r.height * 100).toFixed(1) + '%'); word.classList.add('lit'); });
  if (word) $('footer').addEventListener('pointerleave', () => word.classList.remove('lit'));

  // ---------- 6 · a sheen crosses each heading once it has risen ----------
  $$('section.band h2, .closing h2, .hero h1').forEach(h => once(h, () => setTimeout(() => h.classList.add('sheen'), h.closest('.hero') ? 1900 : 900), { threshold: .6 }));

  // ---------- 7 · thorn dividers: light runs from the spark to both tips ----------
  $$('.tdraw').forEach(svg => {
    $$('path:not(.spk)', svg).forEach(p => { const r = p.cloneNode(); r.setAttribute('class', 'run'); svg.appendChild(r); });
    once(svg, () => setTimeout(() => svg.classList.add('glint'), 900), { threshold: .9 });
  });

  if (document.readyState === 'complete') beams(); else addEventListener('load', beams, { once: true });
})();
