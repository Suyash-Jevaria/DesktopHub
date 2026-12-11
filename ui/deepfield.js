/* =========================================================
   DesktopHub — "Deep Field" space backgrounds (photo-real)
   Four scenes, each rendered ONCE by a detailed GPU shader, then frozen into a plain image
   and the GPU context is destroyed. While you use the desktop it costs exactly what a
   wallpaper costs; nothing animates.
     deepfield  Hubble Deep Field: thousands of galaxies of every type, spiked foreground stars
     milkyway   the Milky Way core over a dark ridge line, dust lanes, airglow
     blackhole  a ray-traced black hole: lensed accretion disk, photon ring, bent starlight
     andromeda  a great spiral galaxy with dust lanes, blue star-forming arms and two satellites
   Rendering runs in thin horizontal slices (one per frame) so the desktop never stutters
   and the graphics driver never sees one long job.
   ========================================================= */
(() => {
  const SCENES = { deepfield: 0, milkyway: 1, blackhole: 2, andromeda: 3 };
  let canvas = null, shown = false, scene = 'deepfield', lastKey = '', job = 0, blurUrl = '';

  const VS = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }';
  const FS = `
precision highp float;
uniform vec2 uRes;
uniform float uDpr;
uniform float uScene;

/* ---------- noise ---------- */
float h21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 h22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1., 0.)), f.x), mix(h21(i + vec2(0., 1.)), h21(i + vec2(1., 1.)), f.x), f.y); }
const mat2 M = mat2(1.6, 1.2, -1.2, 1.6);
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 6; i++){ s += a * vn(p); p = M * p + vec2(3.1, 1.7); a *= .5; } return s / .984; }
float fbm3(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 3; i++){ s += a * vn(p); p = M * p + vec2(3.1, 1.7); a *= .5; } return s / .875; }
float ridge(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++){ s += a * (1. - abs(2. * vn(p) - 1.)); p = M * p + vec2(5.2, 1.3); a *= .5; } return s / .969; }
float sersic(float r, float re, float n){ float b = 1.9992 * n - .3271; return exp(-b * (pow(max(r, 1e-4) / re, 1. / n) - 1.)); }

/* star colour by temperature: 0 = cool red dwarf ... 1 = hot blue */
vec3 bb(float t){
  vec3 c = mix(vec3(1., .5, .24), vec3(1., .85, .64), smoothstep(0., .35, t));
  c = mix(c, vec3(1., .97, .93), smoothstep(.35, .62, t));
  return mix(c, vec3(.68, .79, 1.), smoothstep(.62, 1., t));
}

/* one layer of point stars: a seeing-blurred core, a faint sensor halo, optional Hubble spikes */
vec3 stars(vec2 px, float cell, float prob, float gain, float seed, float spikes){
  vec3 acc = vec3(0.); vec2 g = floor(px / cell);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){
    vec2 id = g + vec2(float(i), float(j));
    vec2 r2 = h22(id + seed * 17.13);
    if (r2.x > prob) continue;
    vec2 pos = (id + .1 + .8 * h22(id * 1.37 + seed * 7.1 + 3.3)) * cell;
    float m = h21(id + seed * 2.3 + 1.9);
    float lum = exp(mix(-3.2, 2.3, pow(m, 5.))) * gain;          // magnitude spread: mostly faint, a few bright
    vec2 d = px - pos; float d2 = dot(d, d);
    float s = .5 + .22 * min(lum, 5.);
    float v = lum * (exp(-d2 / (2. * s * s)) + .025 * exp(-sqrt(d2) / (2. * s)));
    if (spikes > 0. && lum > 1.6){
      vec2 q = mat2(.7071, .7071, -.7071, .7071) * d; float L = min(7. * lum, 26.);
      v += spikes * lum * .22 * (exp(-abs(q.x) * 2.) * exp(-abs(q.y) / L) + exp(-abs(q.y) * 2.) * exp(-abs(q.x) / L));
    }
    acc += v * bb(r2.y);
  }
  return acc;
}

/* ================= HUBBLE DEEP FIELD ================= */
vec3 galaxy(vec2 d, float size, float type, float h, float seed){
  float r = length(d) / size;
  if (r > 3.2) return vec3(0.);
  if (type < .28){                                              // elliptical: smooth, golden
    return sersic(r, .45, 3.5) * mix(vec3(1., .78, .5), vec3(1., .9, .76), h) * .8;
  } else if (type < .72){                                       // spiral: bulge + clumpy blue arms
    float th = atan(d.y, d.x);
    float arm = .5 + .5 * cos(2. * (th - log(max(r, .02)) / .32) + seed * 6.28);
    float I = exp(-r / .42) * (.35 + .9 * arm);
    if (size > 5.) I *= .55 + .9 * vn(d / size * 7. + seed * 31.);
    vec3 c = I * mix(vec3(.7, .82, 1.), vec3(1., .86, .66), exp(-r * 3.)) * .85;
    c += sersic(r, .14, 2.) * vec3(1., .84, .6) * .7;
    c += I * smoothstep(.72, .95, vn(d / size * 13. + seed * 17.)) * vec3(1., .4, .55) * .6;   // pink HII knots
    return c;
  } else if (type < .88){                                       // irregular: clumpy starburst
    float I = exp(-r / .5) * (.25 + .9 * pow(fbm3(d / size * 1.8 + seed * 40.), 2.));
    return I * (vec3(.62, .74, 1.) * 1.1 + vec3(1., .45, .6) * .25);
  }
  return exp(-r * r * 1.8) * mix(vec3(1., .48, .32), vec3(1., .66, .42), h) * .8;   // distant red smudge
}
vec3 galLayer(vec2 px, float cell, float prob, float sMin, float sMax, float seed){
  vec3 acc = vec3(0.); vec2 g = floor(px / cell);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){
    vec2 id = g + vec2(float(i), float(j));
    vec2 a = h22(id + seed * 11.7);
    if (a.x > prob) continue;
    vec2 b = h22(id * 1.91 + seed * 3.7 + 5.);
    vec2 c = h22(id * .77 + seed * 9.1 + 2.);
    vec2 pos = (id + .15 + .7 * b) * cell;
    float size = sMin * pow(sMax / sMin, pow(a.y, 2.6));
    float ang = c.x * 6.2832, q = .22 + .78 * c.y;
    vec2 d = px - pos; d = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * d; d.y /= q;
    float type = h21(id + seed * 5.3);
    float amp = (.35 + .9 * h21(id + seed * 8.8)) * (1. + .5 * (1. - q));
    acc += amp * galaxy(d, size, type, b.y, h21(id + 4.4));
  }
  return acc;
}
vec3 deepfield(vec2 p, vec2 px){
  vec3 c = vec3(.0025, .0028, .0045);
  c += galLayer(px, 11., .6, .5, 1.8, 1.) * 1.5;              // the countless faint ones
  c += galLayer(px, 38., .6, 1.6, 6.5, 2.) * 1.3;
  c += galLayer(px, 140., .55, 5., 22., 3.);
  c += galLayer(px, 520., .45, 16., 52., 4.);                  // a few big nearby galaxies
  c += stars(px, 360., .4, 3.2, 9., 1.);                      // Milky Way foreground stars with spikes
  c += stars(px, 60., .12, .5, 10., .6);
  return c;
}

/* ================= MILKY WAY ================= */
vec3 milkyway(vec2 p, vec2 px){
  vec2 dir = normalize(vec2(1., -.42)), nrm = vec2(-dir.y, dir.x);
  vec2 o = vec2(-.05, .04);
  vec2 q = vec2(dot(p - o, dir), dot(p - o, nrm));
  float al = q.x;
  float ac = q.y + (fbm(q * 2.4 + 3.) - .5) * .12;
  float w = .13 + .07 * fbm(vec2(al * 1.8, 1.7));
  float band = exp(-ac * ac / (2. * w * w));
  float core = exp(-pow((al - .4) / .24, 2.) - pow(ac / .1, 2.));
  float n1 = fbm(q * vec2(4., 8.) + vec2(1.3, 7.7));
  float n2 = fbm(q * vec2(13., 22.) + vec2(9.1, 2.4));
  float n3 = fbm3(q * vec2(40., 60.) + 4.);
  // star clouds: mottled at every scale, like the real band
  float glow = band * (.1 + 1.7 * pow(n1, 2.2)) * (.45 + .9 * n2) * (.65 + .7 * n3);
  // dark dust: the Great Rift plus many thin filaments
  float rift = smoothstep(.56, .84, ridge(q * vec2(3.2, 9.) + vec2(fbm(q * 3.) * 1.6, 0.))) * exp(-pow(ac / (w * .5), 2.));
  float fil = smoothstep(.7, .9, ridge(q * vec2(9., 22.) + vec2(fbm(q * 6. + 1.) * 2., 3.))) * band;
  float lanes = smoothstep(.55, .8, fbm(q * vec2(9., 18.) + 5.)) * band;
  float ext = clamp(rift * .9 + fil * .7 + lanes * .45, 0., .96);
  vec3 col = glow * mix(vec3(.58, .68, 1.), vec3(1., .84, .64), clamp(band * 1.3 - .15, 0., 1.)) * .42;
  col += core * vec3(1., .76, .44) * (.4 + .9 * n2 * n1) * 1.25;
  col += vec3(1., .36, .48) * smoothstep(.6, .8, fbm(q * 20. + 2.)) * band * .14;   // hydrogen-alpha glow
  col *= 1. - ext * vec3(.92, .95, .98);
  float dens = band * (1. - ext * .85);
  vec3 st = stars(px, 2.2, .02 + .75 * dens, .13, 1., 0.)     // unresolved star clouds
          + stars(px, 6., .1 + .5 * dens, .3, 2., 0.)
          + stars(px, 22., .38, .55, 3., 0.)
          + stars(px, 110., .45, 1.6, 4., 0.);
  col += st * (1. - ext * .75);
  // sky: deep blue up high, warm airglow on the horizon
  col += vec3(.012, .02, .045) * smoothstep(.6, -.4, p.y);
  col += vec3(.09, .06, .035) * exp(-(p.y + .37) * 10.);
  // dark ridge line in the foreground
  float hz = -.4 + .06 * fbm(vec2(p.x * 1.8, 4.)) + .012 * vn(vec2(p.x * 22., 2.)) + .035 * smoothstep(.2, .9, p.x);
  float ground = smoothstep(hz + 1.5 / uRes.y, hz - 1.5 / uRes.y, p.y);
  return mix(col, vec3(.0035, .0045, .007) + .004 * vn(px * .5), ground);
}

/* ================= BLACK HOLE (ray traced) ================= */
vec3 sky(vec3 dir){
  vec2 uv = vec2(atan(dir.x, dir.z), asin(clamp(dir.y, -1., 1.)));
  vec2 px = uv * 1100.;
  vec3 c = stars(px, 3.4, .06, .22, 21., 0.) + stars(px, 13., .25, .45, 22., 0.) + stars(px, 60., .4, 1.3, 23., 0.);
  float neb = fbm(uv * 2.6 + 4.);
  c += vec3(.5, .34, .28) * smoothstep(.45, .85, neb) * .045 * smoothstep(-.3, .7, uv.x);
  return c + vec3(.002, .0025, .004);
}
vec3 blackhole(vec2 p){
  vec3 cam = vec3(0., 1.05, -24.);
  vec3 fw = normalize(-cam), rt = normalize(cross(vec3(0., 1., 0.), fw)), up = cross(fw, rt);
  float roll = -.14; vec3 rt2 = rt * cos(roll) + up * sin(roll), up2 = up * cos(roll) - rt * sin(roll);
  vec3 pos = cam, v = normalize(fw + (p.x * rt2 + (p.y - .02) * up2) * .92);
  float h2 = dot(cross(pos, v), cross(pos, v));
  vec3 col = vec3(0.); float alpha = 0., minR = 1e3; bool fell = false;
  for (int i = 0; i < 320; i++){
    float r = length(pos);
    minR = min(minR, r);
    if (r < 1.) { fell = true; break; }
    float dt = clamp(.055 * r, .025, 1.2);
    v += -1.5 * h2 * pos / pow(r, 5.) * dt;                     // Schwarzschild light bending (Rs = 1)
    vec3 np = pos + v * dt;
    // thin glowing haze above and below the disk (the soft light around it)
    float hr = length(pos.xz);
    if (hr > 2.8 && hr < 15.) col += (1. - alpha) * exp(-abs(pos.y) * 5.) * pow(3. / hr, 1.6) * smoothstep(15., 6., hr) * vec3(1., .66, .36) * .028 * dt;
    if (pos.y * np.y < 0.){                                     // crossed the disk plane
      vec3 hp = mix(pos, np, pos.y / (pos.y - np.y));
      float rr = length(hp.xz);
      if (rr > 2.8 && rr < 15.){
        float ang = atan(hp.z, hp.x);
        float T = pow(3. / rr, .75) * pow(max(1. - sqrt(2.8 / rr), 0.), .25) * 2.;
        vec3 ov = normalize(vec3(-hp.z, 0., hp.x));
        float beta = sqrt(.5 / rr) * .7;
        float g = sqrt(1. - beta * beta) / (1. - beta * dot(ov, -normalize(v))) * sqrt(1. - 1. / rr);
        float streak = (.65 + .6 * fbm(vec2(log(rr) * 16., ang * 2.5))) * (.85 + .3 * vn(vec2(rr * 7., ang * 45.)));
        float edge = smoothstep(2.8, 3.4, rr) * smoothstep(15., 6., rr);
        float I = T * streak * edge * pow(g, 3.) * 3.4;
        vec3 dc = mix(vec3(1., .42, .12), vec3(1., .88, .72), smoothstep(.2, 1., T * g));
        dc = mix(dc, vec3(.86, .93, 1.), smoothstep(.95, 1.5, T * g) * .6);          // hottest inner edge: blue-white
        float a = clamp(edge * (.3 + .4 * streak), 0., .9);
        col += (1. - alpha) * a * I * dc;
        alpha += (1. - alpha) * a;
        if (alpha > .985) break;
      }
    }
    pos = np;
    if (r > 70. && dot(pos, v) > 0.) break;
  }
  if (!fell) col += (1. - alpha) * sky(normalize(v));
  float ring = abs(minR - 1.5);
  if (!fell) col += vec3(1., .82, .62) * (.55 * exp(-ring * 16.) + .05 / (1. + ring * 2.5))    // photon ring + bloom
                  + vec3(.7, .82, 1.) * .1 * exp(-ring * 1.1);                                   // cool halo around the shadow
  return col;
}

/* ================= ANDROMEDA-STYLE SPIRAL ================= */
vec3 andromeda(vec2 p, vec2 px){
  vec2 c = vec2(.02, -.01);
  float a = .6; mat2 R = mat2(cos(a), -sin(a), sin(a), cos(a));
  vec2 g = R * (p - c);
  vec2 gd = vec2(g.x, g.y / .3);
  float r = length(gd), th = atan(gd.y, gd.x);
  float sp = th - log(max(r, .01)) / .42;
  float arm = .5 + .5 * cos(2. * sp + (fbm(gd * 5.) - .5) * 3.);
  float disk = exp(-r / .16) * (.5 + .7 * arm) * (.72 + .55 * fbm(gd * vec2(9., 14.) + 3.));
  float bulge = sersic(length(vec2(g.x, g.y / .72)), .045, 3.2);
  float nucleus = exp(-dot(g, g) / .00005);
  vec3 col = disk * mix(vec3(1., .84, .62), vec3(.48, .64, 1.), smoothstep(.05, .3, r)) * 1.1;
  col += bulge * vec3(1., .8, .56) * .75 + nucleus * vec3(1., .95, .86) * 2.;
  col += smoothstep(.66, .9, fbm(gd * 52. + 11.)) * arm * smoothstep(.1, .22, r) * exp(-r / .34) * vec3(.55, .7, 1.) * 1.3;   // young blue clusters
  col += smoothstep(.76, .95, fbm(gd * 78. + 4.)) * arm * exp(-r / .3) * vec3(1., .38, .52) * .7;                          // HII regions
  float lane = .5 + .5 * cos(2. * sp + 1. + (fbm(gd * 7. + 2.) - .5) * 3.2);
  float dust = smoothstep(.5, .85, lane * (.6 + .7 * fbm(gd * vec2(10., 16.) + 6.))) * smoothstep(.03, .08, r) * exp(-r / .34);
  float near = .45 + .55 * smoothstep(-.03, .05, g.y);
  col *= 1. - clamp(dust * near * 1.25, 0., .92) * vec3(.8, .88, .95);          // brown dust lanes
  col += exp(-r / .5) * vec3(.5, .56, .78) * .035;                                                                           // faint stellar halo
  // satellites: a compact elliptical and an elongated dwarf
  vec2 s1 = p - (c + vec2(-.2, .19));
  col += sersic(length(s1 * vec2(1., 1.3)), .011, 3.5) * vec3(1., .85, .66) * .55;
  vec2 s2 = mat2(cos(1.1), -sin(1.1), sin(1.1), cos(1.1)) * (p - (c + vec2(.36, -.27)));
  col += sersic(length(s2 * vec2(1., 1.9)), .05, 1.5) * vec3(1., .88, .74) * .1;
  col += stars(px, 5.5, .28, .32, 31., 0.) + stars(px, 19., .5, .75, 32., 0.) + stars(px, 80., .55, 2.1, 33., 0.);
  return col + vec3(.003, .0035, .006);
}

void main(){
  vec2 fc = gl_FragCoord.xy;
  vec2 p = (fc - .5 * uRes) / uRes.y;
  vec2 px = fc / uDpr;
  // only the chosen scene is referenced, so the other three are dropped before compiling (much faster compile)
#if SCENE == 0
  vec3 col = deepfield(p, px); float expo = 1.7;
#elif SCENE == 1
  vec3 col = milkyway(p, px); float expo = 1.5;
#elif SCENE == 2
  vec3 col = blackhole(p); float expo = 1.25;
#else
  vec3 col = andromeda(p, px); float expo = 1.45;
#endif
  col = 1. - exp(-max(col, 0.) * expo);                        // filmic roll-off: bright cores never clip harshly
  vec2 q = fc / uRes;
  col *= .78 + .22 * pow(16. * q.x * q.y * (1. - q.x) * (1. - q.y), .22);   // lens vignette
  col += (vec3(h21(fc), h21(fc + 7.), h21(fc + 13.)) - .5) * .012;           // sensor grain
  gl_FragColor = vec4(col, 1.);
}`;

  // let the page breathe between slices (a message, not a timer: timers are slowed to 1 s on hidden pages)
  const yieldNow = () => new Promise(r => { const ch = new MessageChannel(); ch.port1.onmessage = () => r(); ch.port2.postMessage(0); });

  // render the scene into an offscreen WebGL canvas, slice by slice; returns the canvas (or null)
  async function renderGL(id, W, H, dpr, myJob) {
    const off = document.createElement('canvas'); off.width = W; off.height = H;
    const gl = off.getContext('webgl', { preserveDrawingBuffer: true, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power' });
    if (!gl) return null;
    const lose = () => { gl.getExtension('WEBGL_lose_context')?.loseContext(); off.width = off.height = 1; };
    const start0 = performance.now();
    try {
      const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
        if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `#define SCENE ${SCENES[id]}\n` + FS));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(gl.getUniformLocation(prog, 'uRes'), W, H);
      gl.uniform1f(gl.getUniformLocation(prog, 'uDpr'), dpr);
      gl.uniform1f(gl.getUniformLocation(prog, 'uScene'), SCENES[id]);
      gl.viewport(0, 0, W, H);
      gl.enable(gl.SCISSOR_TEST);
      const px = new Uint8Array(4);
      // force the (lazy) shader compile now, so it's timed separately from drawing
      gl.scissor(0, 0, 1, 1); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const compiled = performance.now();
      let y = 0, rows = 24, slices = 0, gpu = 0;
      while (y < H) {
        if (myJob !== job || gl.isContextLost()) { lose(); return null; }
        const h = Math.min(rows, H - y);
        gl.scissor(0, y, W, h);
        const t0 = performance.now();
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.readPixels(0, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);   // waits for this slice: honest timing
        const dt = performance.now() - t0;
        y += h;
        // ~30 ms of GPU work per slice: smooth for everything else, far from the driver's watchdog
        rows = Math.max(4, Math.min(rows * 2, Math.round(h * 30 / Math.max(dt, 1))));
        slices++; gpu += dt;
        await yieldNow();
      }
      const msg = `sky "${id}" ${W}x${H}: compile ${Math.round(compiled - start0)} ms, ${slices} slices, ${Math.round(gpu)} ms GPU, ${Math.round(performance.now() - start0)} ms total`;
      console.info(msg);
      window.chrome?.webview?.postMessage({ type: 'log', text: msg });
      return { off, lose };
    } catch (e) { console.warn('sky render failed', e); lose(); return null; }
  }

  // A sky pre-rendered at (about) this size (assets/sky/<scene>-<W>x<H>.jpg, sizes listed in sizes.json) is shown
  // as a plain image: no WebGL, no canvas memory, so the hub can run without the graphics card.
  // Any other size is drawn live as before.
  let pic = null;                                                 // the <img> in use, or null when the canvas is
  const el = () => pic || canvas;
  const loadPic = src => new Promise(ok => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  let sizes = null;
  async function preSize(W, H) {
    if (!sizes) sizes = await fetch('assets/sky/sizes.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : []).catch(() => []);
    return sizes.find(s => { const [w, h] = s.split('x').map(Number); return Math.abs(w / W - 1) < .03 && Math.abs(h / H - 1) < .03; });
  }

  async function paint() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.round(innerWidth * dpr), H = Math.round(innerHeight * dpr);
    const key = `${scene}:${W}x${H}`;
    if (key === lastKey) return;
    const myJob = ++job;
    const size = await preSize(W, H);
    const pre = size ? await loadPic(`assets/sky/${scene}-${size}.jpg`) : null;
    if (myJob !== job) return;
    if (pre) {
      lastKey = key;
      pre.id = 'deepfield-img'; pre.alt = '';
      pre.style.cssText = canvas.style.cssText + ';object-fit:cover';
      canvas.style.display = 'none'; canvas.width = canvas.height = 1;   // drop the canvas' pixels
      (pic || canvas).after(pre); if (pic) pic.remove(); pic = pre;
      blurCopy();
      if (shown) { pic.style.display = 'block'; document.body.classList.add('globe-ready'); }
      return;
    }
    const r = await renderGL(scene, W, H, dpr, myJob);
    if (myJob !== job) return;
    lastKey = key;
    if (pic) { pic.remove(); pic = null; }
    canvas.width = W; canvas.height = H;
    const g = canvas.getContext('2d');
    if (r) { g.drawImage(r.off, 0, 0); r.lose(); }                 // GPU context released right here
    else { g.fillStyle = '#020205'; g.fillRect(0, 0, W, H); }
    blurCopy();
    if (shown) { canvas.style.display = 'block'; document.body.classList.add('globe-ready'); }
  }

  // one small pre-blurred copy for the panels to paint as their background (no live backdrop blur)
  function blurCopy() {
    const canvas = el();
    const bc = document.createElement('canvas');
    bc.width = 480; bc.height = Math.round(480 * innerHeight / innerWidth);
    const x = bc.getContext('2d');
    x.filter = 'blur(5px) saturate(1.3) brightness(1.25)';
    x.drawImage(canvas, -16, -16, bc.width + 32, bc.height + 32);
    bc.toBlob(b => {
      if (!shown || !b) return;
      if (blurUrl) URL.revokeObjectURL(blurUrl);
      blurUrl = URL.createObjectURL(b);
      document.documentElement.style.setProperty('--bl', `url("${blurUrl}")`);
      document.documentElement.classList.add('still-bg');
    }, 'image/jpeg', .9);
  }

  function ensure() {
    if (canvas) return;
    canvas = document.createElement('canvas');
    canvas.id = 'deepfield';
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:none;z-index:0;pointer-events:none';
    document.body.prepend(canvas);
  }

  let rz;
  addEventListener('resize', () => { if (!shown) return; clearTimeout(rz); rz = setTimeout(paint, 400); });

  window.DeepField = {
    scenes: Object.keys(SCENES),
    show(id) {
      ensure(); shown = true;
      if (SCENES[id] != null) scene = id;
      if (lastKey) {                                              // show what's rendered (a new scene replaces it when ready)
        el().style.display = 'block';
        if (blurUrl) { document.documentElement.style.setProperty('--bl', `url("${blurUrl}")`); document.documentElement.classList.add('still-bg'); }
        document.body.classList.add('globe-ready');
      }
      paint();
    },
    hide() {
      if (!shown) return;
      shown = false; job++;                                       // cancels a render in progress
      if (canvas) el().style.display = 'none';
      document.documentElement.classList.remove('still-bg');
      document.documentElement.style.removeProperty('--bl');
    },
    get shown() { return shown; },
    get scene() { return scene; },
  };
})();
