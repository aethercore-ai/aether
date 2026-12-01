<script>
{
  const $ = (s, r = document) => r.querySelector(s);
  const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NA = '[DATA_UNAVAILABLE]';
  const fp = v => v == null ? NA : (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1)) + '%';
  const fu = v => v == null ? NA : '$' + (v >= 1e12 ? (v / 1e12).toFixed(2) + 'T' : v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : v >= 1 ? v.toFixed(2) : v.toPrecision(3));
  const TC = { LOW: 'var(--pos)', MODERATE: 'var(--text)', HIGH: 'var(--warn)', CRITICAL: 'var(--neg)' };
  const SC = s => /BULL|VERIFIED|ACCUM/.test(s) ? 'var(--pos)' : /BEAR|CRITICAL|DISTRIB/.test(s) ? 'var(--neg)' : /WARN/.test(s) ? 'var(--warn)' : 'var(--muted)';
  requestAnimationFrame(() => document.body.classList.add('loaded'));
  const lite = matchMedia('(max-width:760px)').matches || (navigator.hardwareConcurrency || 8) <= 4;
  const saveData = !!(navigator.connection && navigator.connection.saveData);

  /* cursor spotlight on cards */
  document.addEventListener('pointermove', e => { const c = e.target.closest && e.target.closest('.surface.glow'); if (!c) return; const r = c.getBoundingClientRect(); c.style.setProperty('--mx', (e.clientX - r.left) + 'px'); c.style.setProperty('--my', (e.clientY - r.top) + 'px'); }, { passive: true });

  /* nav */
  const nav = $('#nav'); addEventListener('scroll', () => nav.classList.toggle('scrolled', scrollY > 30), { passive: true });
  const mm = $('#mmenu'), bg = $('#burger');
  bg.addEventListener('click', () => { const o = mm.classList.toggle('open'); bg.setAttribute('aria-expanded', o); });
  mm.addEventListener('click', e => { if (e.target.closest('a')) { mm.classList.remove('open'); bg.setAttribute('aria-expanded', false); } });

  /* reveal */
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('.reveal').forEach(n => io.observe(n));

  const countUp = (node, to, suffix, ms) => { if (reduce) { node.textContent = to + suffix; return; } const t0 = performance.now(), dec = String(to).includes('.') ? 1 : 0; (function f(n) { const k = Math.min(1, (n - t0) / ms), e = 1 - Math.pow(1 - k, 3); node.textContent = (to * e).toFixed(dec) + suffix; if (k < 1) requestAnimationFrame(f); })(t0); };
  const SAMPLES = { WIF: ['EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', 'Solana'], DEGEN: ['0x4ed4E862860beD51a9570b96d89aF5E1B0Efefed', 'Base'], PEPE: ['0x6982508145454Ce325dDbE47a25d4ec3d2311933', 'Ethereum'], ANT: ['0xbbb6c29bcc3a1028a2b54310df73f4f7a3bcb373', 'Robinhood'] };
  const memo = {};
  const get1 = k => fetch('/api/sample?addr=' + encodeURIComponent(SAMPLES[k][0])).then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j.r; });
  const sample = k => memo[k] || (memo[k] = get1(k).catch(() => new Promise(r => setTimeout(r, 1500)).then(() => get1(k))).catch(e => { delete memo[k]; throw e; }));
  const yn = (v, a, b) => v == null ? NA : v ? a : b;

  /* hero live card */
  const tabs = $('#liveTabs'); let liveKey = 'WIF', liveAuto = true;
  Object.keys(SAMPLES).forEach(k => { const b = el('button', k === liveKey ? 'on' : '', k); b.type = 'button'; b.addEventListener('click', () => { liveAuto = false; showLive(k); }); tabs.appendChild(b); });
  async function showLive(k) {
    liveKey = k; [...tabs.children].forEach(b => b.classList.toggle('on', b.textContent === k)); $('#lvRows').classList.add('loading'); $('.live').classList.add('scanning');
    let r; try { r = await sample(k); } catch (e) { $('#lvSrc').textContent = 'Live data did not answer: ' + e.message; return; }
    if (k !== liveKey) return;
    const q = r.q, f = r.f, w = r.sentinel.wallets;
    $('#lvArc').setAttribute('stroke-dasharray', (402.1 * r.score / 100).toFixed(1) + ' 403'); $('#lvArc').setAttribute('stroke', r.score < 30 ? '#f07a6e' : r.score < 50 ? '#f0b35a' : 'url(#iriG)');
    countUp($('#lvScore'), r.score, '', 900);
    $('#lvSym').innerHTML = esc(q.symbol || k) + '<small>' + esc(r.chainLabel) + (q.price != null ? ' · ' + esc(fu(q.price)) : '') + '</small>';
    const t = $('#lvTier'); t.textContent = r.tier + ' RISK'; t.style.color = TC[r.tier];
    const flow = w ? (w.source === 'groups' ? `smart money net ${fu(w.smart.netUsd)} · whales net ${fu(w.whale.netUsd)}` : (w.largeBuyUsd + w.largeSellUsd ? `large wallets net ${w.largeNetUsd >= 0 ? '+' : '−'}${fu(Math.abs(w.largeNetUsd))} · ${w.wallets} wallets` : `${w.wallets} wallets in the last ${w.trades} trades, none ≥ ${fu(w.threshold)}`)) : 'wallet-level flow ' + NA;
    const rows = [
      ['QUANT-01', 'Microstructure', `Liquidity ${fu(q.liqUsd)} (${fp(q.liqPct)} of mcap) · 24h volume ${fu(q.vol24)} · 1h Δ ${q.delta1 == null ? NA : (q.delta1 > 0 ? '+' : '') + q.delta1.toFixed(1) + '%'}`, r.quantSig],
      ['FORENSICS-02', 'Contract · holders', `Mint ${yn(f.mint, 'revoked', 'ACTIVE')} · ${r.chain === 'solana' ? 'freeze ' + yn(f.freeze, 'revoked', 'ACTIVE') : 'pausable ' + yn(f.freeze, 'no', 'YES')} · sell tax ${fp(f.sellTax)} · top-10 non-LP ${fp(f.top10)}`, r.foreSig],
      ['SENTINEL-03', 'Wallet flow', `Flow ${r.sentinel.flow.toLowerCase()} · ${flow}`, r.sentinel.flow],
      ['RISK-04', 'Synthesis', `${r.flags.length ? r.flags.length + ' red flag' + (r.flags.length > 1 ? 's' : '') + ': ' + r.flags[0] : 'No red flags'} · regime ${r.regime}`, r.tier]
    ];
    $('#lvRows').classList.remove('loading'); $('.live').classList.remove('scanning'); $('#lvRows').innerHTML = rows.map(([a, s, d, g]) => `<div class="row"><div class="ag">${a}<small>${s}</small></div><div class="fd">${esc(d)}</div><span class="sig" style="color:${g in TC ? TC[g] : SC(g)}">${esc(g)}</span></div>`).join('');
    $('#lvSrc').textContent = 'Sources: ' + (r.sources.join(' · ') || NA) + ' · ' + r.status;
    $('#liveAt').textContent = new Date(r.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  showLive(liveKey);
  setInterval(() => { if (liveAuto && !document.hidden && scrollY < innerHeight) { const ks = Object.keys(SAMPLES); showLive(ks[(ks.indexOf(liveKey) + 1) % ks.length]); } }, 9000);

  /* ticker from the server's macro feed */
  (async () => {
    try { const r = await fetch('/api/macro'); const m = await r.json(); if (!r.ok) throw 0;
      const pc = v => v == null ? '' : `<em class="${v >= 0 ? 'up' : 'dn'}" style="font-style:normal">${v >= 0 ? '▲' : '▼'} ${Math.abs(v).toFixed(2)}%</em>`;
      const items = [...Object.entries(m.prices).filter(([, v]) => v).map(([k, v]) => `${k} <b>${fu(v.usd)}</b> ${pc(v.ch24)}`), `CRYPTO MCAP <b>${fu(m.mcap)}</b> ${pc(m.change)}`, `BTC.D <b>${m.btc.toFixed(1)}%</b>`, `REGIME <b>${esc(m.regime)}</b>`, ...m.sectors.slice(0, 3).map(s => `${esc(s.name.toUpperCase())} ${pc(s.ch24)}`)];
      const one = items.map(x => `<span>${x}</span>`).join(''); $('#ticker').innerHTML = one + one + one;
    } catch (e) { const one = '<span>SOLANA</span><span>BASE</span><span>ETHEREUM</span><span>ROBINHOOD CHAIN</span><span>FOUR AGENTS · ONE VERDICT</span>'; $('#ticker').innerHTML = one + one + one; }
  })();

  /* terminal preview */
  const ids = ['QUANT-01', 'FORENSICS-02', 'SENTINEL-03', 'RISK-04'];
  const pills = ids.map(id => { const p = el('span', 'pill', `<span class="sp"></span><svg class="ck" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>${id}`); $('#pills').appendChild(p); return p; });
  const cmdIn = $('#cmd'), logEl = $('#log');
  const preBtns = Object.keys(SAMPLES).map((k, i) => { const b = el('button', 'preset' + (i === 0 ? ' on' : ''), k + ' · ' + SAMPLES[k][1]); b.type = 'button'; b.addEventListener('click', () => { preBtns.forEach(x => x.classList.remove('on')); b.classList.add('on'); cmdIn.value = '/scan ' + k; run(); }); $('#presets').appendChild(b); return b; });
  $('#bars').innerHTML = Array.from({ length: 10 }, (_, i) => `<div class="b"><span>${String(i + 1).padStart(2, '0')}</span><span class="tr"><i></i></span><span data-v>—</span></div>`).join('');
  let timer = null;
  function reset() {
    clearInterval(timer); pills.forEach(p => p.className = 'pill');
    logEl.innerHTML = '<div style="color:var(--dim)">Press Run or Enter to start the four-agent pipeline.</div><span class="caret"></span>';
    $('#gv').setAttribute('stroke-dasharray', '0 340'); $('#gt').textContent = '—'; $('#tier').textContent = '—'; $('#tier').style.color = ''; $('#regime').textContent = '—'; $('#top10').textContent = '—'; $('#inv').textContent = '—';
    document.querySelectorAll('#bars .b').forEach(b => { b.classList.remove('hot'); b.querySelector('i').style.width = '0'; b.querySelector('[data-v]').textContent = '—'; });
  }
  reset();
  const addLines = arr => { const caret = logEl.querySelector('.caret'); arr.forEach(([t, c]) => { const d = el('div'); d.textContent = t; d.style.color = c; logEl.insertBefore(d, caret); }); };
  const LOG = (cmd, r) => { const q = r.q, f = r.f, w = r.sentinel.wallets, warn = 'var(--warn)';
    return [
      [[`› ${cmd}`, 'var(--text)'], ['[AETHER-CORE // TELEMETRY LOG]', 'var(--text)'], [`> TARGET      : ${q.symbol || r.addr.slice(0, 6)}`, 'var(--muted)'], [`> NETWORK     : ${r.chainLabel}`, 'var(--muted)'], [`> DATA STATUS : ${r.status}`, r.status === 'VERIFIED' ? 'var(--pos)' : warn]],
      [[`QUANT-01      liq/mcap ${fp(q.liqPct)}${q.liqPct != null && q.liqPct < 5 ? '   ▲ below 5%' : ''}`, q.liqPct != null && q.liqPct < 5 ? warn : 'var(--text)'], [`QUANT-01      1h buy/sell Δ ${q.delta1 == null ? NA : (q.delta1 > 0 ? '+' : '') + q.delta1.toFixed(1) + '%'} · 24h vol ${fu(q.vol24)}`, 'var(--muted)']],
      [[`FORENSICS-02  mint ${yn(f.mint, 'revoked', 'ACTIVE')} · ${r.chain === 'solana' ? 'freeze ' + yn(f.freeze, 'revoked', 'ACTIVE') : 'pausable ' + yn(f.freeze, 'no', 'YES')}`, f.mint === false || f.freeze === false ? warn : 'var(--text)'], [`FORENSICS-02  LP locked/burned ${fp(f.lpLockedPct)}`, f.lpLockedPct == null ? 'var(--dim)' : f.lpLockedPct < 80 ? warn : 'var(--text)'], [`FORENSICS-02  top-10 non-LP ${fp(f.top10)}${f.top10 > 20 ? '   ▲ above 20%' : ''}`, f.top10 > 20 ? warn : 'var(--text)']],
      [[`SENTINEL-03   flow ${r.sentinel.flow.toLowerCase()}`, 'var(--text)'], [w ? (w.source === 'groups' ? `SENTINEL-03   smart money net ${fu(w.smart.netUsd)} · whales ${fu(w.whale.netUsd)}` : w.largeBuyUsd + w.largeSellUsd ? `SENTINEL-03   large wallets net ${w.largeNetUsd >= 0 ? '+' : '−'}${fu(Math.abs(w.largeNetUsd))} · ${w.wallets} wallets` : `SENTINEL-03   no trade ≥ ${fu(w.threshold)} · ${w.wallets} wallets traded`) : `SENTINEL-03   wallet flow ${NA}`, 'var(--muted)']],
      [[`RISK-04       conviction ${r.score}% · ${r.tier} · ${r.regime}`, '#fff']]
    ]; };
  async function run() {
    reset(); logEl.innerHTML = '<span class="caret"></span>';
    const key = (cmdIn.value.trim().split(/\s+/)[1] || 'WIF').replace(/^\$/, '').toUpperCase(); const k = SAMPLES[key] ? key : 'WIF';
    pills[0].classList.add('run'); $('#pvStatus').textContent = 'RUNNING';
    let r; try { r = await sample(k); }
    catch (e) { pills[0].className = 'pill'; logEl.innerHTML = `<div style="color:var(--warn)">Live data did not answer: ${esc(e.message)}. Open the full terminal to retry.</div><span class="caret"></span>`; $('#pvStatus').textContent = 'UNAVAILABLE'; return; }
    const L = LOG(cmdIn.value || '/scan', r); let step = 0;
    addLines(L[0]); $('#pvStatus').textContent = 'LIVE · ' + r.status;
    timer = setInterval(() => {
      step++; addLines(L[step]);
      pills.forEach((p, i) => { p.className = 'pill' + (i < step ? ' ok' : i === step ? ' run' : ''); });
      if (step >= 4) {
        clearInterval(timer);
        $('#gv').setAttribute('stroke-dasharray', `${(339.3 * r.score / 100).toFixed(1)} 340`); $('#gv').setAttribute('stroke', r.score < 30 ? '#f07a6e' : r.score < 50 ? '#f0b35a' : '#9fb7ff'); countUp($('#gt'), r.score, '%', 1100);
        $('#tier').textContent = r.tier; $('#tier').style.color = TC[r.tier]; $('#regime').textContent = r.regime;
        $('#top10').textContent = fp(r.f.top10); $('#inv').textContent = r.invalidation;
        const top = r.f.top || [], mx = top.length ? top[0].p : 1;
        document.querySelectorAll('#bars .b').forEach((b, i) => { const h = top[i]; b.classList.toggle('hot', !!h && i < 2 && r.f.top10 > 20); setTimeout(() => { b.querySelector('i').style.width = h ? (h.p / mx * 100).toFixed(1) + '%' : '0'; }, i * 50); b.querySelector('[data-v]').textContent = h ? h.p.toFixed(1) + '%' : '—'; });
      }
    }, reduce ? 0 : 650);
  }
  $('#run').addEventListener('click', run);
  cmdIn.addEventListener('keydown', e => { if (e.key === 'Enter') run(); });
  { const term = $('.term'); let done = false; const ob = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && !done) { done = true; ob.disconnect(); run(); } }), { threshold: .4 }); ob.observe(term); }

  /* token, driven by the owner panel */
  const CFG = window.AETHER_CONFIG || {}; const TK = CFG.token || {};
  const TIERS = (CFG.tiers && CFG.tiers.length) ? CFG.tiers : [];
  const CMDS = [['/scan · /macro', '/scan'], ['/forensics', '/forensics'], ['/flow', '/flow'], ['/watch alerts', '/watch']];
  const fmtN = v => { const n = parseFloat(v); return Number.isFinite(n) ? n.toLocaleString('en-US') : 'TBA'; };
  const segBtns = TIERS.map((t, i) => { const b = el('button', ''); b.type = 'button'; b.textContent = t.name; b.addEventListener('click', () => setTier(i)); $('#seg').appendChild(b); return b; });
  function setTier(i) { const t = TIERS[i]; if (!t) return; segBtns.forEach((b, j) => { b.classList.toggle('on', j === i); b.setAttribute('aria-pressed', j === i); }); $('#tHold').textContent = t.hold !== '' ? fmtN(t.hold) : 'TBA'; $('#tScans').textContent = t.scans !== '' ? fmtN(t.scans) : 'TBA'; $('#tierList').innerHTML = CMDS.map(([l, c]) => `<li><span>${l}</span><b style="color:${t.commands.includes(c) ? 'var(--pos)' : 'var(--dim)'}">${t.commands.includes(c) ? 'Included' : '—'}</b></li>`).join(''); }
  setTier(Math.min(1, TIERS.length - 1));
  if (TK.symbol) $('#tkSym').textContent = TK.symbol;
  if (TK.address) $('#caText').textContent = TK.address;
  if (TK.buyUrl) { const bb = $('#buyBtn'); bb.href = TK.buyUrl; bb.textContent = 'Get ' + (TK.symbol || '$AETHER'); bb.style.display = 'inline-flex'; bb.target = '_blank'; bb.rel = 'noopener'; }
  const L = CFG.links || {}; [['#lnX', L.x], ['#lnTg', L.telegram], ['#lnGh', L.github], ['#lnDocs', L.docs]].forEach(([id, u]) => { const a = $(id); if (u) { a.href = u; if (/^https?:/.test(u)) { a.target = '_blank'; a.rel = 'noopener'; } } else a.remove(); });
  $('#copy').addEventListener('click', async () => { const lab = $('#copy span'); if (!TK.address) { lab.textContent = 'At launch'; setTimeout(() => lab.textContent = 'Copy', 1600); return; } try { await navigator.clipboard.writeText(TK.address); lab.textContent = 'Copied ✓'; } catch (e) { lab.textContent = 'Select & copy'; } setTimeout(() => lab.textContent = 'Copy', 1600); });

  /* live usage counters: shown only once real scans exist (no zeros on day one, no invented numbers) */
  const statsBox = $('#liveStats');
  const loadStats = async () => { try { const r = await fetch('/api/stats'); if (!r.ok) return; const s = await r.json(); if (s.total < 10) return;
      const set = (id, v) => { const n = $(id); const from = parseInt(n.textContent.replace(/D/g, '')) || 0; if (from === v) return; countUp(n, v, '', 900); };
      statsBox.hidden = false; set('#sScans', s.today.scans); set('#sTokens', s.today.tokens); set('#sUsers', s.today.users); set('#sTotal', s.total);
    } catch (e) {} };
  loadStats(); setInterval(() => { if (!document.hidden) loadStats(); }, 30000);

  /* copy buttons (CLI & MCP) */
  document.addEventListener('click', async e => { const b = e.target.closest('.cp'); if (!b) return; try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied ✓'; } catch (err) { b.textContent = 'Select & copy'; } setTimeout(() => { b.textContent = 'Copy'; }, 1600); });

  /* the scan story: a real WIF scan, revealed line by line as the stages advance */
  const story = { lines: [], stage: 0, ready: false };
  (async () => {
    let r; try { r = await sample('WIF'); } catch (e) { return; }
    const q = r.q, f = r.f, w = r.sentinel.wallets, ynx = (v, a, b) => v == null ? NA : v ? a : b;
    const L = [
      [0, 'hd', '› /scan ' + (q.symbol || 'WIF')], [0, '', 'ingest   DexScreener · ' + (q.pairCount ?? NA) + ' pools · price ' + fu(q.price)], [0, '', 'ingest   GoPlus · holders ' + (f.holderCount != null ? f.holderCount.toLocaleString('en-US') : NA)], [0, '', 'ingest   GeckoTerminal · last ' + (w ? w.trades : NA) + ' trades'],
      [1, 'hd', 'route    chain ' + r.chainLabel + ' · ' + String(q.dexId || '').toUpperCase()], [1, '', 'route    QUANT-01 · FORENSICS-02 · SENTINEL-03 → RISK-04'],
      [2, q.liqPct != null && q.liqPct < 5 ? 'w' : '', 'QUANT-01      liq/mcap ' + fp(q.liqPct) + ' · 1h Δ ' + (q.delta1 == null ? NA : (q.delta1 > 0 ? '+' : '') + q.delta1.toFixed(1) + '%')],
      [2, f.top10 > 20 ? 'w' : '', 'FORENSICS-02  mint ' + ynx(f.mint, 'revoked', 'ACTIVE') + ' · top-10 non-LP ' + fp(f.top10)],
      [2, '', 'SENTINEL-03   flow ' + r.sentinel.flow.toLowerCase()],
      [3, 'r', 'RISK-04       conviction ' + r.score + '% · ' + r.tier + ' · ' + r.regime], [3, 'ok', 'invalidation  ' + r.invalidation]
    ];
    const log = $('#storyLog'); log.innerHTML = L.map(([s, c, t]) => `<span class="${c}" data-s="${s}">${esc(t)}</span>`).join('');
    $('#storyTitle').textContent = 'TELEMETRY · ' + (q.symbol || 'WIF') + ' · ' + r.chainLabel;
    story.r = r; story.ready = true; window.AE_story(story.stage, story.p || 0);
  })();
  window.AE_story = (stage, p) => {
    story.stage = stage; story.p = p;
    document.querySelectorAll('.step').forEach((s, i) => s.classList.toggle('on', i === stage));
    document.querySelectorAll('.scr-pills span').forEach((s, i) => { s.classList.toggle('on', i === stage); s.classList.toggle('done', i < stage); });
    $('#storyStage').textContent = String(stage + 1).padStart(2, '0') + ' / 04'; $('#storyBar').style.width = Math.round(p * 100) + '%';
    if (!story.ready) return;
    // lines of the stages already passed, plus the current stage filling in; everything shown before the pin lets go
    const spans = [...document.querySelectorAll('#storyLog span')], local = (p * 4) % 1, cur = spans.filter(x => +x.dataset.s === stage);
    const before = spans.filter(x => +x.dataset.s < stage).length, shownCur = p >= .8 ? cur.length : Math.ceil(Math.min(1, local * 1.6) * cur.length);
    spans.forEach((s, i) => s.classList.toggle('in', i < before + shownCur));
    const done = p >= .8, r = story.r;
    $('#storyScore').textContent = done ? r.score + '%' : '—'; $('#storyTier').textContent = done ? r.tier : '—'; $('#storyTier').style.color = done ? TC[r.tier] : '';
    $('#storyRegime').textContent = done ? r.regime : '—';
  };

  /* market pulse: sector rotation and trending pools, from the same macro feed as /macro */
  const renderPulse = (m) => {
    const pc = v => v == null ? NA : (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
    const secs = (m.sectors || []).slice(0, 6);
    if (secs.length) $('#pSectors').innerHTML = secs.map((s, i) => { const up = (s.ch24 || 0) >= 0, a = Math.min(.42, .1 + Math.abs(s.ch24 || 0) / 25); return `<div class="tile${i === 0 ? ' big' : ''}" style="--c:${up ? '#5fd39a' : '#f07a6e'};--a:${a.toFixed(2)}"><b>${esc(s.name)}</b><div><div class="ch" style="color:${up ? 'var(--pos)' : 'var(--neg)'}">${pc(s.ch24)}</div><small>mcap ${fu(s.mcap)}</small></div></div>`; }).join('');
    const row = (list) => list && list.length ? list.slice(0, 4).map(t => `<em>${esc(t.name)}<b style="color:${(t.ch24 || 0) >= 0 ? 'var(--pos)' : 'var(--neg)'}">${pc(t.ch24)}</b></em>`).join('') : '<em>' + NA + '</em>';
    $('#pChainRows').innerHTML = Object.entries(m.chains || {}).map(([k, list]) => `<div class="crow" data-chain="${k}"><span>${({ solana: 'SOLANA', base: 'BASE', ethereum: 'ETHEREUM', robinhood: 'ROBINHOOD CHAIN' })[k] || k.toUpperCase()}</span><div>${row(list)}</div></div>`).join('');
    // a chain the server could not refresh (its shared IP is rate-limited by GeckoTerminal) is read straight from
    // GeckoTerminal by this browser instead; if that fails too, the row keeps its [DATA_UNAVAILABLE] marker
    const GT = { solana: 'solana', base: 'base', ethereum: 'eth' };
    Object.entries(m.chains || {}).filter(([k, list]) => GT[k] && !(list && list.length)).forEach(([k], i) => setTimeout(async () => {
      try {
        const r = await fetch(`https://api.geckoterminal.com/api/v2/networks/${GT[k]}/trending_pools`, { headers: { accept: 'application/json' } }); if (!r.ok) return;
        const list = ((await r.json()).data || []).map(p => ({ name: p.attributes.name, ch24: Number(p.attributes.price_change_percentage && p.attributes.price_change_percentage.h24) }));
        const el = document.querySelector(`#pChainRows .crow[data-chain="${k}"] > div`); if (el && list.length) el.innerHTML = row(list);
      } catch (e) {}
    }, i * 700));
    $('#pulseAt').textContent = (m.stale ? 'Cached ' : 'Updated ') + new Date(m.stale ? m.staleAt : m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };
  const loadPulse = async () => { try { const r = await fetch('/api/macro'); if (r.ok) renderPulse(await r.json()); } catch (e) {} };
  { const pz = $('#pulse'); if (pz) { const io2 = new IntersectionObserver(es => { if (es[0].isIntersecting) { io2.disconnect(); loadPulse(); setInterval(() => { if (!document.hidden) loadPulse(); }, 180000); } }, { rootMargin: '400px' }); io2.observe(pz); } }

  /* faq */
  const FAQ = [
    ['What does AETHER check?', 'Liquidity depth, volume and order flow (QUANT-01); contract permissions, honeypot behaviour, tax, LP lock and holder concentration (FORENSICS-02); wallet-level buying and selling from real trades (SENTINEL-03). RISK-04 weighs all three into one score with an invalidation level.'],
    ['Which chains are supported?', 'Solana, Base, Ethereum and Robinhood Chain. Paste an address and the engine finds the chain it trades on.'],
    ['Where does the data come from?', 'DexScreener, GoPlus and GeckoTerminal trades for Solana, Base and Ethereum; the GOD\'S EYE index for Robinhood Chain; CoinGecko for the macro view. Claude writes the prose of each log from the numbers the agents computed, and a guard rejects any sentence with a number that is not in the data.'],
    ['What happens when data is missing?', 'The field prints as [DATA_UNAVAILABLE]. AETHER never fills a gap with a guessed or simulated number, and it keeps verified facts apart from inferences.'],
    ['Is the conviction score a buy signal?', 'No. It summarises structural risk and evidence. A high score does not mean a token will go up, and every decision stays yours.'],
    ['How do I get scans?', 'Every visitor gets a few live scans a day. Connect a wallet holding $AETHER and sign one free message: your balance sets your tier, your daily quota and which commands open.']
  ];
  FAQ.forEach(([q, a], i) => { const d = el('div', 'qa' + (i === 0 ? ' open' : ''), `<button aria-expanded="${i === 0}">${q}<span>+</span></button><div class="a"><div><p>${a}</p></div></div>`); d.querySelector('button').addEventListener('click', () => { const o = d.classList.toggle('open'); d.querySelector('button').setAttribute('aria-expanded', o); }); $('#faqList').appendChild(d); });
}
</script>
