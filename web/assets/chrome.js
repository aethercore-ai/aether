/* AETHER chrome layer: liquid-chrome backgrounds and a living reflection on the mark (WebGL), the intro that draws
   the mark, and the scroll choreography (GSAP + ScrollTrigger + Lenis). Everything degrades: without WebGL the
   static mark and a still background stay; with reduced motion nothing moves. */
(() => {
  'use strict';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = matchMedia('(max-width:760px)').matches;
  const fine = matchMedia('(pointer:fine)').matches;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener('pointermove', e => { mouse.tx = e.clientX / innerWidth * 2 - 1; mouse.ty = -(e.clientY / innerHeight * 2 - 1); }, { passive: true });

  // a software renderer (no GPU: SwiftShader, llvmpipe) would run the shaders on the CPU; use the still instead
  // probed lazily (only on desktop, or when the shaders are about to start): creating a context costs time without a GPU
  let softMemo = null;
  const softGL = () => softMemo !== null ? softMemo : (softMemo = (() => { try { const c = document.createElement('canvas'), g = c.getContext('webgl'); if (!g) return true; const ext = g.getExtension('WEBGL_debug_renderer_info'); const r = ext ? String(g.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : ''; return /swiftshader|llvmpipe|software|basic render/i.test(r); } catch (e) { return true; } })());
  const lightMode = () => small || softGL();
  // ---------- WebGL helpers ----------
  function program(gl, fs) {
    const vs = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    gl.useProgram(pr);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    return pr;
  }
  // runs a draw loop only while the canvas is on screen and the tab is visible, capped at `fps`
  function loop(canvas, fps, draw) {
    let vis = false, raf = 0, last = 0;
    const tick = t => { raf = 0; if (!vis || document.hidden) return; if (t - last >= 1000 / fps - 2) { last = t; draw(t / 1000); } raf = requestAnimationFrame(tick); };
    const kick = () => { if (!raf && vis && !document.hidden) raf = requestAnimationFrame(tick); };
    new IntersectionObserver(([e]) => { vis = e.isIntersecting; kick(); }, { rootMargin: '100px' }).observe(canvas);
    document.addEventListener('visibilitychange', kick);
    return kick;
  }

  // ---------- liquid chrome: a domain-warped height field lit like polished metal ----------
  const LIQUID = `precision highp float;uniform vec2 r;uniform float t;uniform vec2 m;uniform float k;
float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1.,0.)),u.x),mix(hs(i+vec2(0.,1.)),hs(i+vec2(1.,1.)),u.x),u.y);}
float fb(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*ns(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
float H(vec2 p){vec2 q=vec2(fb(p+vec2(0.,t*.03)),fb(p+vec2(5.2,1.3)-t*.024));return fb(p+1.9*q+vec2(t*.012,0.));}
void main(){vec2 uv=gl_FragCoord.xy/r;vec2 p=(gl_FragCoord.xy-.5*r)/r.y*.95;
float e=.006;float c=H(p);vec3 n=normalize(vec3(H(p+vec2(e,0.))-c,H(p+vec2(0.,e))-c,e*.9));
vec3 rf=reflect(vec3(0.,0.,-1.),n);
float band=pow(.5+.5*sin(rf.y*6.5+rf.x*1.6+t*.12),7.);
float band2=pow(.5+.5*sin(rf.x*4.0-rf.y*2.+t*.07+1.3),12.);
float key=pow(max(dot(rf,normalize(vec3(m.x*.9,m.y*.7+.35,1.))),0.),48.);
float fres=pow(1.-max(n.z,0.),2.5);
vec3 col=vec3(.022,.023,.027)+vec3(.78,.8,.86)*band*.42+vec3(.9,.92,.96)*band2*.22+vec3(1.)*key*.75+vec3(.55,.6,.68)*fres*.18;
col*=.5+.6*c;col*=smoothstep(1.3,.15,length((uv-vec2(.5,.55))*vec2(1.25,1.)))*k;
gl_FragColor=vec4(col,1.);}`;
  function liquid(canvas, strength) {
    if (!canvas) return false;
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' }); if (!gl) return false;
    let pr; try { pr = program(gl, LIQUID); } catch (e) { return false; }
    const u = { r: gl.getUniformLocation(pr, 'r'), t: gl.getUniformLocation(pr, 't'), m: gl.getUniformLocation(pr, 'm'), k: gl.getUniformLocation(pr, 'k') };
    const scale = small ? .4 : .55;
    const size = () => { const w = Math.max(2, Math.round(canvas.clientWidth * scale)), h = Math.max(2, Math.round(canvas.clientHeight * scale)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); } };
    const draw = s => { size(); mouse.x += (mouse.tx - mouse.x) * .05; mouse.y += (mouse.ty - mouse.y) * .05; gl.uniform2f(u.r, canvas.width, canvas.height); gl.uniform1f(u.t, reduce ? 8 : s); gl.uniform2f(u.m, mouse.x, mouse.y); gl.uniform1f(u.k, strength); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
    if (reduce) { requestAnimationFrame(() => draw(0)); addEventListener('resize', () => draw(0)); } else loop(canvas, small ? 24 : 30, draw);
    canvas.classList.add('on'); return true;
  }

  // ---------- the mark: its own chrome catches a moving studio light ----------
  const MARK = `precision highp float;uniform sampler2D tx;uniform vec2 r;uniform float t;uniform vec2 m;uniform vec2 px;
float L(vec2 u){vec4 c=texture2D(tx,u);return dot(c.rgb,vec3(.3,.59,.11))*c.a;}
void main(){vec2 u=vec2(gl_FragCoord.x/r.x,1.-gl_FragCoord.y/r.y);vec4 c=texture2D(tx,u);if(c.a<.004){gl_FragColor=vec4(0.);return;}
float dx=L(u+vec2(px.x,0.))-L(u-vec2(px.x,0.)),dy=L(u+vec2(0.,px.y))-L(u-vec2(0.,px.y));
vec3 n=normalize(vec3(-dx*3.2,dy*3.2,.55));vec3 rf=reflect(vec3(0.,0.,-1.),n);
float sweep=pow(max(0.,1.-abs(u.x*.8+u.y*.6-fract(t*.11)*2.6+.5)*3.2),3.);
float band=pow(.5+.5*sin(rf.y*5.+rf.x*2.2+t*.6),9.);
float key=pow(max(dot(rf,normalize(vec3(m.x*.8,m.y*.8,1.))),0.),26.);
vec3 base=c.rgb/max(c.a,.001);
vec3 col=base*(.82+band*.55)+vec3(1.)*(key*.9+sweep*.55)*smoothstep(.15,.6,dot(base,vec3(.33)));
gl_FragColor=vec4(min(col,vec3(1.))*c.a,c.a);}`;
  function markGL() {
    const wrap = $('#mark'), canvas = $('#markGL'); if (!wrap || !canvas) return;
    const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: true }); if (!gl) return;
    let pr; try { pr = program(gl, MARK); } catch (e) { return; }
    const img = new Image(); img.src = '/assets/logo-a-512.webp';
    img.onload = () => {
      const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const u = { r: gl.getUniformLocation(pr, 'r'), t: gl.getUniformLocation(pr, 't'), m: gl.getUniformLocation(pr, 'm'), px: gl.getUniformLocation(pr, 'px'), tx: gl.getUniformLocation(pr, 'tx') };
      gl.uniform1i(u.tx, 0);
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const draw = s => {
        const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(u.r, w, h); gl.uniform2f(u.px, 1.5 / 512, 1.5 / 512); gl.uniform1f(u.t, reduce ? 2 : s); gl.uniform2f(u.m, mouse.x, mouse.y);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      };
      if (reduce) requestAnimationFrame(() => draw(0)); else loop(canvas, 40, draw);
      wrap.classList.add('gl');
      // the mark tilts toward the pointer
      if (fine && !reduce) addEventListener('pointermove', e => { if (scrollY > innerHeight) return; const tf = `perspective(900px) rotateY(${((e.clientX / innerWidth) - .5) * 14}deg) rotateX(${(.5 - e.clientY / innerHeight) * 10}deg)`; canvas.style.transform = tf; wrap.querySelector('img').style.transform = tf; }, { passive: true });
    };
  }

  // ---------- intro: draw the outline, then light the chrome ----------
  function intro(done) {
    const el = $('#intro'); let seen = false; try { seen = sessionStorage.getItem('aeIntro') === '1'; } catch (e) {}
    if (!el || reduce || seen || small || location.hash.startsWith('#/')) { if (el) el.remove(); done(); return; }
    try { sessionStorage.setItem('aeIntro', '1'); } catch (e) {}
    const path = $('#introPath'); const L = path.getTotalLength();
    path.style.strokeDasharray = L; path.style.strokeDashoffset = L;
    path.getBoundingClientRect();
    path.style.transition = 'stroke-dashoffset 1.05s cubic-bezier(.65,0,.35,1)'; path.style.strokeDashoffset = 0;
    setTimeout(() => el.classList.add('lit'), 1000);
    setTimeout(() => { el.classList.add('done'); done(); }, 1700);
    setTimeout(() => el.remove(), 2600);
    el.addEventListener('click', () => { el.classList.add('done'); done(); }, { once: true });
  }

  // ---------- light choreography: phones and low-power devices ----------
  function lightChoreo() {
    if (reduce) return;
    $$('section.band h2, .closing h2').forEach(h => h.classList.add('lines'));
    document.documentElement.classList.add('io');
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -10% 0px' });
    $$('.lines, .surface').forEach(n => io.observe(n));
    // the story plays its four stages once the screen is on view; the liquid dims below the hero
    const sc = document.querySelector('.screen');
    if (sc && window.AE_story) { let played = false; new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && !played) { played = true; let k = 0; const t = setInterval(() => { k++; window.AE_story(Math.min(3, Math.floor(k / 5)), Math.min(1, k / 20)); if (k >= 20) clearInterval(t); }, 260); } }), { threshold: .4 }).observe(sc); }
    const lq = document.getElementById('liquid'), hero = document.querySelector('.hero'), close = document.querySelector('.closing');
    if (lq && hero) { const set = () => { const hv = hero.getBoundingClientRect().bottom > innerHeight * .35, cv = close && close.getBoundingClientRect().top < innerHeight * .6; lq.style.setProperty('--lq', hv || cv ? 1 : .26); }; addEventListener('scroll', set, { passive: true }); set(); }
  }
  // ---------- scroll choreography ----------
  function choreograph(go) {
    const G = window.gsap, ST = window.ScrollTrigger;
    if (!G || !ST || reduce || lightMode()) { lightChoreo(); go(); return null; }
    document.documentElement.classList.add('gsap');
    G.registerPlugin(ST);
    let lenis = null;
    if (window.Lenis && !small) {
      lenis = new window.Lenis({ lerp: .09, wheelMultiplier: 1 });
      lenis.on('scroll', ST.update); G.ticker.add(t => lenis.raf(t * 1000)); G.ticker.lagSmoothing(0);
      document.addEventListener('click', e => { const a = e.target.closest('a[href^="#"]'); if (!a) return; const h = a.getAttribute('href'); if (h.startsWith('#/') || h === '#') return; const t = h === '#top' ? 0 : document.querySelector(h); if (t == null) return; e.preventDefault(); lenis.scrollTo(t, { offset: -76, duration: 1.4 }); });
      new MutationObserver(() => document.documentElement.classList.contains('view-open') ? lenis.stop() : lenis.start()).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    }
    // hero entrance (after the intro)
    // hide the hero for its entrance only while the intro still covers it; if the page is already showing, never blink it
    const animateIn = !introDone;
    if (animateIn) { G.set('.hero h1 .ln>span', { yPercent: 115 }); G.set('.h-in', { opacity: 0, y: 26 }); G.set('#mark', { opacity: 0, scale: .86, y: 20 }); }
    const enter = () => { if (!animateIn) return;
      const tl = G.timeline({ defaults: { ease: 'expo.out' } });
      tl.to('#mark', { opacity: 1, scale: 1, y: 0, duration: 1.6 })
        .to('.hero h1 .ln>span', { yPercent: 0, duration: 1.3, stagger: .1 }, '-=1.2')
        .to('.h-in', { opacity: 1, y: 0, duration: 1.1, stagger: .08 }, '-=1.0');
    };
    // the hero recedes as you scroll
    G.fromTo('#mark .mk-in', { yPercent: 0, scale: 1, opacity: 1 }, { scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: .6 }, yPercent: -28, scale: .74, opacity: .25, ease: 'none', immediateRender: false });
    G.fromTo('.hero h1', { y: 0, opacity: 1 }, { scrollTrigger: { trigger: '.hero', start: 'top top', end: '60% top', scrub: .6 }, y: -50, opacity: .2, ease: 'none', immediateRender: false });
    // the liquid behind the whole page: bright in the hero, dim under the content, bright again at the close
    const lq = document.getElementById('liquid');
    G.fromTo(lq, { '--lq': 1 }, { scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true }, '--lq': .26, ease: 'none', immediateRender: false });
    G.fromTo(lq, { '--lq': .26 }, { scrollTrigger: { trigger: '.closing', start: 'top bottom', end: 'center center', scrub: true }, '--lq': .9, ease: 'none', immediateRender: false });
    // the scan story pins while its four stages play
    const st = document.getElementById('story');
    if (st && window.AE_story) ST.create({ trigger: st, start: 'center center', end: '+=2200', pin: true, scrub: true, onUpdate: s => { const p = s.progress, stage = Math.min(3, Math.floor(p * 4)); window.AE_story(stage, p); } });
    // outline marquees slide with the scroll; section numbers drift
    $$('.mq').forEach((m, i) => { m.classList.add('on'); G.fromTo($('.mq-in', m), { xPercent: i % 2 ? -22 : 0 }, { xPercent: i % 2 ? 0 : -22, ease: 'none', scrollTrigger: { trigger: m, start: 'top bottom', end: 'bottom top', scrub: .5 } }); });
    $$('.head[data-n]').forEach(h => G.fromTo(h, { '--np': '60px' }, { '--np': '-60px', ease: 'none', scrollTrigger: { trigger: h, start: 'top bottom', end: 'bottom top', scrub: true } }));
    // pulse tiles rise in a wave once the data lands
    ST.create({ trigger: '#pulse', start: 'top 75%', once: true, onEnter: () => G.from('#pSectors .tile, #pChains', { y: 40, opacity: 0, duration: 1, stagger: .06, ease: 'expo.out' }) });
    // headings: lines rise out of a mask
    $$('section.band h2, .closing h2').forEach(h => G.from($$('.ln>span', h), { scrollTrigger: { trigger: h, start: 'top 86%' }, yPercent: 115, duration: 1.25, ease: 'expo.out', stagger: .1 }));
    $$('.eyebrow').filter(e => !e.closest('.hero') && !e.closest('.tk')).forEach(e => G.from(e, { scrollTrigger: { trigger: e, start: 'top 90%' }, opacity: 0, x: -16, duration: 1, ease: 'expo.out' }));
    // the generic reveal
    $$('.reveal').forEach(el => G.fromTo(el, { opacity: 0, y: 30 }, { scrollTrigger: { trigger: el, start: 'top 88%' }, opacity: 1, y: 0, duration: 1.1, ease: 'expo.out' }));
    // chrome surfaces rise in batches with a slight tilt
    ST.batch('.agent, .rtable, .tk, .term, .facts, .sources, .bcard, .screen', { start: 'top 88%', onEnter: els => G.fromTo(els, { opacity: 0, y: 70, rotateX: 9, transformPerspective: 1100, clipPath: 'inset(0% 0% 100% 0% round 20px)' }, { opacity: 1, y: 0, rotateX: 0, clipPath: 'inset(0% 0% 0% 0% round 20px)', duration: 1.4, ease: 'expo.out', stagger: .1, overwrite: true, clearProps: 'clipPath' }) });
    G.set('.agent, .rtable, .tk, .term, .facts, .sources, .bcard, .screen', { opacity: 0 });
    // thorn dividers draw outward from the spark
    $$('.tdraw').forEach(s => { G.from($$('path:not(.spk)', s), { scrollTrigger: { trigger: s, start: 'top 92%' }, scaleX: 0, transformOrigin: '50% 50%', duration: 1.6, ease: 'expo.inOut' }); G.from($('.spk', s), { scrollTrigger: { trigger: s, start: 'top 92%' }, scale: 0, rotate: 90, transformOrigin: '50% 50%', duration: 1.2, delay: .5, ease: 'back.out(2)' }); });
    // manifesto lights up word by word with the scroll
    const man = $('#manifesto');
    if (man) {
      man.innerHTML = man.textContent.trim().split(/\s+/).map(w => `<span class="w">${w}</span> `).join('');
      const ws = $$('.w', man);
      ST.create({ trigger: man, start: 'top 82%', end: 'bottom 42%', scrub: true, onUpdate: s => { const n = Math.round(s.progress * ws.length); ws.forEach((w, i) => { const on = i < n; w.style.opacity = on ? 1 : .14; w.classList.toggle('hl', on); }); } });
    }
    // fact counters
    $$('[data-count]').forEach(b => { const to = +b.dataset.count, suf = b.dataset.suffix || ''; const o = { v: 0 }; G.to(o, { v: to, duration: 1.6, ease: 'power3.out', scrollTrigger: { trigger: b, start: 'top 90%' }, onUpdate: () => { b.textContent = Math.round(o.v) + suf; } }); });
    // footer wordmark rises with the last scroll
    G.from('.bigword', { scrollTrigger: { trigger: 'footer', start: 'top bottom', end: 'bottom bottom', scrub: .8 }, yPercent: 40, opacity: 0, letterSpacing: '.3em', ease: 'none' });
    // nav hides on the way down, returns on the way up
    let lastY = 0; ST.create({ start: 0, end: 'max', onUpdate: s => { const y = s.scroll(); $('#nav').style.transform = y > 200 && y > lastY ? 'translateY(-100%)' : ''; lastY = y; } });
    addEventListener('load', () => ST.refresh());
    go(enter); return lenis;
  }

  // ---------- boot ----------
  // shaders compile after first paint, when the browser is idle, so they never hold up the page
  const startGL = () => { if (softGL()) { $('.hero').style.background = '#020203 url(/assets/chrome-bg.jpg) center/cover'; return; } const okBg = liquid($('#liquid'), 1.35); if (!okBg) $('.hero').style.background = '#020203 url(/assets/chrome-bg.jpg) center/cover'; markGL(); };
  const idle = cb => (window.requestIdleCallback ? requestIdleCallback(cb, { timeout: 700 }) : setTimeout(cb, 150));
  if (document.readyState === 'complete') idle(startGL); else addEventListener('load', () => idle(startGL), { once: true });
  let enterFn = null, introDone = false;
  const start = () => { introDone = true; if (enterFn) enterFn(); };
  const wire = () => choreograph(enter => { enterFn = enter || null; if (introDone && enterFn) enterFn(); });
  // GSAP, ScrollTrigger and Lenis are fetched only for the full choreography (desktop with a GPU); phones never pay for them
  const load = (src) => new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
  if (reduce || lightMode()) wire();
  else load("/assets/vendor/gsap.min.js").then(() => Promise.all([load("/assets/vendor/ScrollTrigger.min.js"), load("/assets/vendor/lenis.min.js")])).then(wire, () => { lightChoreo(); start(); });
  intro(start);
})();
