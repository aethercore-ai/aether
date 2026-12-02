/* AETHER 3D coin for the $AETHER section. Real WebGL (three.js, vendored), loaded only when the section comes near.
   Chrome body with a raised rim and a reeded edge, a face with fine concentric rings, the embossed A mark and
   AETHER / $AETHER lettering, reflections taken from the site's own liquid-chrome background.
   Falls back to a still render without WebGL; holds still with reduced motion; only animates while visible. */
const box = document.getElementById("coin3d");
if (box) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const still = () => box.classList.add("coin-is-still");
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); start().catch(still); } }, { rootMargin: "900px 0px" });
  io.observe(box);

  async function start() {
    const c = document.createElement("canvas");
    if (!c.getContext("webgl2") && !c.getContext("webgl")) return still();
    const T = await import("/assets/vendor/three.module.min.js");
    const { SVGLoader } = await import("/assets/vendor/SVGLoader.js");
    const { RoomEnvironment } = await import("/assets/vendor/RoomEnvironment.js");
    const svg = await (await fetch("/assets/logo-a.svg")).text();
    const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
    const bg = await load("/assets/chrome-bg.jpg");

    const renderer = new T.WebGLRenderer({ canvas: c, antialias: true, alpha: true, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
    const scene = new T.Scene(), cam = new T.PerspectiveCamera(26, 1, 0.1, 50);
    cam.position.set(0, 0, 6.2);

    // environment: the liquid-chrome background, so the coin reflects the page it sits on
    const envTex = new T.Texture(bg); envTex.mapping = T.EquirectangularReflectionMapping; envTex.colorSpace = T.SRGBColorSpace; envTex.needsUpdate = true;
    // studio light for the chrome (like the product render), with the page's liquid chrome blended in as the backdrop it mirrors
    const pm = new T.PMREMGenerator(renderer); const room = new RoomEnvironment(); scene.environment = pm.fromScene(room, .035).texture; room.dispose?.(); envTex.dispose(); pm.dispose();
    const key = new T.DirectionalLight(0xffffff, 2.2); key.position.set(-2, 3, 4); scene.add(key);
    const rimL = new T.DirectionalLight(0xc9d6ff, 1.4); rimL.position.set(3, -1, -2); scene.add(rimL);
    const fill = new T.PointLight(0xffffff, 6, 12); fill.position.set(.6, .8, 3.2); scene.add(fill);

    // ---- face texture (color) and bump (relief), drawn once on canvases ----
    const S = 1024, mk = () => { const k = document.createElement("canvas"); k.width = k.height = S; return [k, k.getContext("2d")]; };
    const [fc, f] = mk(), [bc, b] = mk(), C = S / 2;
    // field: brushed silver with fine concentric rings
    const g = f.createRadialGradient(C * .75, C * .65, 30, C, C, C); g.addColorStop(0, "#c9ced4"); g.addColorStop(.55, "#7f868e"); g.addColorStop(1, "#4e545b");
    f.fillStyle = g; f.fillRect(0, 0, S, S);
    b.fillStyle = "#5a5a5a"; b.fillRect(0, 0, S, S);
    for (let r = 8; r < C * .74; r += 3.2) { f.strokeStyle = `rgba(255,255,255,${Math.round(r / 3.2) % 2 ? .035 : .09})`; f.lineWidth = 1.2; f.beginPath(); f.arc(C, C, r, 0, 7); f.stroke(); }
    // inner ring (raised) and lettering band
    const ring = (ctx, r, w, col) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(C, C, r, 0, 7); ctx.stroke(); };
    ring(f, C * .755, 9, "#dfe3e8"); ring(f, C * .74, 2, "#2c3036"); ring(b, C * .755, 12, "#d2d2d2");
    const band = (ctx, txt, mid, flip, col) => {
      ctx.save(); ctx.translate(C, C); ctx.fillStyle = col; ctx.font = "700 46px 'Segoe UI', Arial, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const letters = [...txt], step = .155, r = C * .86;
      letters.forEach((ch, i) => { const o = (i - (letters.length - 1) / 2) * step; ctx.save(); if (flip) { ctx.rotate(-o); ctx.translate(0, r); } else { ctx.rotate(o); ctx.translate(0, -r); } ctx.fillText(ch, 0, 0); ctx.restore(); });
      ctx.restore();
    };
    for (const [ctx, col] of [[f, "#f4f6f8"], [b, "#e6e6e6"]]) { band(ctx, "AETHER", 0, false, col); band(ctx, "$AETHER", 0, true, col); }
    // a soft recessed bed under the mark, so the raised logo seems to come out of the face
    const bed = f.createRadialGradient(C, C, 0, C, C, C * .5); bed.addColorStop(0, "rgba(0,0,0,.28)"); bed.addColorStop(1, "rgba(0,0,0,0)"); f.fillStyle = bed; f.fillRect(0, 0, S, S);
    const tex = (k, srgb) => { const t = new T.CanvasTexture(k); if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t; };
    const faceMap = tex(fc, true), bump = tex(bc, false);

    // reeded edge: fine vertical grooves as a bump map wrapped around the side
    const [ec, e] = mk(); for (let x = 0; x < S; x += 8) { e.fillStyle = "#fff"; e.fillRect(x, 0, 4, S); e.fillStyle = "#333"; e.fillRect(x + 4, 0, 4, S); }
    const edgeBump = tex(ec, false); edgeBump.wrapS = edgeBump.wrapT = T.RepeatWrapping; edgeBump.repeat.set(14, 1);

    const chrome = (o = {}) => new T.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: .2, clearcoat: .7, clearcoatRoughness: .12, envMapIntensity: 1.25, ...o });
    const coin = new T.Group();
    const R = 1, H = .12;
    // body: rim profile turned on a lathe (outer wall, bevels, raised lip around each face)
    const p = [[.9, H], [.94, H + .045], [.985, H + .035], [1, H - .01], [1, -H + .01], [.985, -H - .035], [.94, -H - .045], [.9, -H]].map(([x, y]) => new T.Vector2(x * R, y));
    const body = new T.Mesh(new T.LatheGeometry(p, 160), chrome({ bumpMap: edgeBump, bumpScale: 1.1, roughness: .14, envMapIntensity: 1.4, side: T.DoubleSide }));
    const side = new T.Mesh(new T.CylinderGeometry(R * .9, R * .9, H * 2, 160, 1, true), chrome({ side: T.DoubleSide, roughness: .3 }));
    const faceMat = chrome({ map: faceMap, bumpMap: bump, bumpScale: 3, roughness: .32, metalness: .85, clearcoat: .4, envMapIntensity: .8 });
    const front = new T.Mesh(new T.CircleGeometry(R * .9, 160), faceMat); front.position.z = H;
    const back = new T.Mesh(new T.CircleGeometry(R * .9, 160), faceMat); back.position.z = -H; back.rotation.y = Math.PI;
    const shell = new T.Group(); shell.add(body, side); shell.rotation.x = Math.PI / 2;
    coin.add(shell, front, back);
    // the A mark as real geometry: extruded from the logo outline, bevelled, polished chrome, on both faces
    const sp = new SVGLoader().parse(svg).paths[0]; sp.userData.style.fillRule = "evenodd";   // the holes inside the A stay open
    const shapes = SVGLoader.createShapes(sp);
    const mg = new T.ExtrudeGeometry(shapes, { depth: 26, bevelEnabled: true, bevelThickness: 10, bevelSize: 5, bevelSegments: 4, curveSegments: 24 });
    mg.computeBoundingBox(); const bb = mg.boundingBox, sc = (R * 1.02) / (bb.max.y - bb.min.y);
    mg.translate(-(bb.min.x + bb.max.x) / 2, -(bb.min.y + bb.max.y) / 2 - 20, -bb.min.z); mg.scale(sc, -sc, sc); mg.computeVertexNormals();
    const markMat = chrome({ roughness: .06, clearcoat: 1, clearcoatRoughness: .03, envMapIntensity: 1.5 });
    const m1 = new T.Mesh(mg, markMat); m1.position.z = H + .002;
    const m2 = new T.Mesh(mg, markMat); m2.rotation.y = Math.PI; m2.position.z = -H - .002;
    coin.add(m1, m2);
    coin.rotation.set(-.42, -.7, .2);        // the same three-quarter angle as the hero render
    scene.add(coin);

    box.prepend(c); box.classList.add("coin-is-live");
    const fit = () => { const w = box.clientWidth, h = box.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
    new ResizeObserver(fit).observe(box); fit();

    let tx = 0, ty = 0, mx = 0, my = 0, on = true, t0 = performance.now();
    addEventListener("pointermove", (ev) => { const r = box.getBoundingClientRect(); tx = Math.max(-1, Math.min(1, (ev.clientX - (r.left + r.width / 2)) / innerWidth * 2)); ty = Math.max(-1, Math.min(1, (ev.clientY - (r.top + r.height / 2)) / innerHeight * 2)); }, { passive: true });
    new IntersectionObserver((es) => { on = es[0].isIntersecting; if (on && !reduce) requestAnimationFrame(loop); }).observe(box);
    function frame(t) {
      renderer.setClearColor(0x000000, 0);
      mx += (tx - mx) * .05; my += (ty - my) * .05;
      coin.rotation.y = -.7 + Math.sin(t * .45) * .32 + mx * .35;
      coin.rotation.x = -.42 + Math.sin(t * .31) * .06 + my * .2;
      coin.position.y = Math.sin(t * .8) * .06;
      renderer.render(scene, cam);
    }
    function loop(now) { if (!on || document.hidden) return; frame((now - t0) / 1000); requestAnimationFrame(loop); }
    document.addEventListener("visibilitychange", () => { if (!document.hidden && on && !reduce) requestAnimationFrame(loop); });
    if (reduce) frame(0); else requestAnimationFrame(loop);
  }
}
