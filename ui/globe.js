/* =========================================================
   DesktopHub — photoreal orbital Earth (WebGL, one fullscreen shader)

   Low-resource design
   - Two 4K textures only: day surface (RGB) + packed (R clouds, G city lights)
   - Stars + Milky Way are procedural (no texture)
   - Renders at 80% resolution while animating, capped frame rate
   - STILL mode / DEEP SLEEP: render one full-res frame, keep it as a plain
     image, then destroy the WebGL context so its GPU memory is released.
     The still is re-rendered every 15 min so day/night stays accurate.
   ========================================================= */
(() => {
  const host = document.getElementById('globe');            // <canvas id="globe"> placeholder
  const still = document.createElement('img');               // shown while the GL context is released
  still.id = 'globeStill'; still.alt = '';
  still.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;object-fit:cover;z-index:0;display:none;pointer-events:none';
  host.after(still);

  const VS = `attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }`;
  const FS = `
precision highp float;
uniform vec2  uRes;
uniform float uTime;
uniform vec3  uCam;
uniform mat3  uRot;
uniform vec3  uSun;
uniform float uTanH;
uniform sampler2D uDay, uPack;
uniform float uCloudOff;
uniform vec2  uSunScr;
uniform float uFlare;
uniform vec3  uFlareCol;
uniform vec3  uTint;
uniform float uSat, uExpo, uMono, uContrast, uStarAmt, uAurora;
uniform vec3  uMonoCol;
const float PI = 3.14159265;

vec2 llUV(vec3 n){ return vec2((atan(-n.z, n.x) + PI) / (2.*PI), .5 - asin(clamp(n.y,-1.,1.)) / PI); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float hash3(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.03; a*=.5; } return v; }

// procedural star layer: one candidate star per 3D grid cell on the view sphere
vec3 starLayer(vec3 rd, float scale, float density){
  vec3 p = rd * scale, c = floor(p), f = fract(p) - .5;
  float h = hash3(c);
  if (h > density) return vec3(0.);
  vec3 o = vec3(hash3(c + 1.7), hash3(c + 3.1), hash3(c + 5.3)) - .5;
  float d = length(f - o * .7);
  float m = pow(hash3(c + 9.9), 6.);                         // magnitude: mostly faint
  float s = smoothstep(.06 + m * .06, 0., d) * (.25 + m * 2.2);
  vec3 tint = mix(vec3(.75,.85,1.), vec3(1.,.88,.72), hash3(c + 7.7));
  return tint * s;
}

void main(){
  vec2 uv = (gl_FragCoord.xy * 2. - uRes) / uRes.y;
  vec3 rd = normalize(uRot * vec3(uv * uTanH, -1.));
  vec3 ro = uCam;

  // ---- deep space: procedural stars + Milky Way band ----
  vec3 gN = normalize(vec3(.35, .82, .45));
  float gb = dot(rd, gN);
  float band = exp(-gb * gb / .045);
  vec2 gp = vec2(atan(rd.z, rd.x) * 3., gb * 9.);
  float dust = fbm(gp * 2.2) * fbm(gp * 5.1 + 3.);
  vec3 col = vec3(.55, .6, .8) * band * dust * .10 + vec3(.9, .75, .6) * band * smoothstep(.45, .8, fbm(gp * 1.3)) * .05;
  col += starLayer(rd, 180., .18 + band * .35) + starLayer(rd, 420., .10 + band * .5) * .6;
  col *= uStarAmt;

  float b = dot(ro, rd), c = dot(ro, ro) - 1., h = b*b - c;
  float tHit = -b - sqrt(max(h, 0.));
  bool hit = h > 0. && tHit > 0.;
  float sd = max(dot(rd, uSun), 0.);
  if (!hit) {
    col += vec3(1., .96, .9) * pow(sd, 2400.) * 40.;
    col += vec3(1., .85, .7) * pow(sd, 90.) * .35;
  }

  if (hit) {
    vec3 p = ro + rd * tHit, n = normalize(p), V = -rd;
    vec2 tuv = llUV(n);
    vec3 dayS = texture2D(uDay, tuv).rgb;
    vec3 day  = pow(dayS, vec3(2.2));
    vec2 coff = vec2(uCloudOff, 0.);
    float cl  = smoothstep(.10, .85, texture2D(uPack, tuv + coff).r);
    float lights = texture2D(uPack, tuv).g;

    float NL  = dot(n, uSun);
    vec3 sunT = uSun - n * NL;
    float cs  = smoothstep(.12, .85, texture2D(uPack, llUV(normalize(n - sunT * .006)) + coff).r);
    float ocean = clamp((dayS.b - dayS.r) * 5. - .15, 0., 1.) * (1. - smoothstep(.30, .45, dayS.g));

    float lightW = clamp(NL * 1.1 + .06, 0., 1.);
    vec3 sunCol  = mix(vec3(1., .42, .16), vec3(1., .98, .95), smoothstep(-.02, .32, NL));
    vec3 ground  = day * (1. - .5 * cs * (1. - cl));
    vec3 surf    = mix(ground, vec3(.92, .94, .97), cl);
    vec3 lit     = surf * sunCol * pow(lightW, 1.15) * 1.3;

    vec3 H = normalize(uSun + V);
    float nh = max(dot(n, H), 0.);
    float dayAmt = smoothstep(-.05, .2, NL);
    lit += vec3(1., .88, .7) * (pow(nh, 260.) * 4. + pow(nh, 22.) * .10) * ocean * (1. - cl) * dayAmt;

    float nightAmt = 1. - smoothstep(-.18, .04, NL);
    lit += pow(lights, 1.8) * vec3(1., .72, .42) * 2.4 * nightAmt * (1. - cl * .85);

    float lat = asin(n.y), lon = atan(-n.z, n.x);
    float aband = exp(-pow((abs(lat) - 1.16 - .02 * sin(lon * 5. + uTime * .02)) / .035, 2.));
    float cur  = smoothstep(.45, .9, fbm(vec2(lon * 38. + uTime * .03, abs(lat) * 10. - uTime * .05))) * .7;
    float hiBand = exp(-pow((abs(lat) - 1.22) / .05, 2.));
    lit += (vec3(.15, 1., .5) * aband + vec3(.55, .2, 1.) * hiBand * .6) * cur * 1.6 * nightAmt * uAurora;

    float mu   = max(dot(n, V), 0.);
    float fres = pow(1. - mu, 2.6);
    vec3 atm = vec3(.30, .55, 1.) * fres * smoothstep(-.25, .45, NL) * 1.25
             + vec3(1., .45, .2) * fres * exp(-pow(NL / .14, 2.)) * .7;
    col = lit * (1. - fres * .55) + atm;
  }

  if (-b > 0.) {
    vec3 pc = ro - rd * b;
    float r = length(pc), alt = r - 1.;
    vec3 nc = pc / r;
    float NLc = dot(nc, uSun);
    float dens = exp(-max(alt, 0.) / .011) * (hit ? 0. : 1.);
    float rim  = exp(-abs(alt) / .0022) * (hit ? .35 : 1.);
    vec3 sky = vec3(.28, .56, 1.) * smoothstep(-.28, .35, NLc) + vec3(1., .40, .12) * exp(-pow(NLc / .16, 2.)) * 1.4;
    float mie = pow(sd, 10.) * smoothstep(-.4, .05, NLc);
    col += (sky * 1.5 + vec3(1., .78, .55) * mie * 4.) * dens;
    col += (vec3(.6, .82, 1.) * smoothstep(-.2, .3, NLc) + vec3(1., .55, .3) * exp(-pow(NLc / .12, 2.))) * rim * .9;
    float ag = exp(-pow((alt - .014) / .0028, 2.)) * (1. - smoothstep(-.3, .05, NLc));
    col += vec3(.35, 1., .55) * ag * .12 * (hit ? 0. : 1.);
  }

  if (uFlare > .001) {
    vec2 d = uv - uSunScr;
    float streak = exp(-abs(d.y) * 120.) * exp(-abs(d.x) * .9);
    float streak2 = exp(-abs(d.y) * 30.) * exp(-abs(d.x) * 3.5) * .35;
    col += uFlareCol * (streak + streak2) * uFlare * 1.4;
    col += vec3(1., .9, .78) * exp(-length(d) * 5.) * .45 * uFlare;
    for (int k = 0; k < 4; k++) {
      float f = k == 0 ? -.45 : k == 1 ? -.9 : k == 2 ? .35 : -1.4;
      float sz = k == 0 ? .05 : k == 1 ? .12 : k == 2 ? .03 : .22;
      float dist = length(uv - uSunScr * f);
      float disk = smoothstep(sz, sz * .7, dist) * .05 + smoothstep(sz * .08, 0., abs(dist - sz)) * .05;
      col += mix(uFlareCol, vec3(1., .7, .4), float(k) / 3.) * disk * uFlare;
    }
  }

  col = 1. - exp(-col * uExpo);
  col = pow(col, vec3(1. / 2.2));
  float lum = dot(col, vec3(.299, .587, .114));
  col = mix(vec3(lum), col, uSat) * uTint;
  col = mix(col, uMonoCol * pow(lum, .9) * 1.35, uMono);
  col = (col - .5) * uContrast + .5;
  col *= mix(.55, 1., smoothstep(1.9, .55, length(uv * vec2(.8, 1.))));
  col += (hash(gl_FragCoord.xy + fract(uTime)) - .5) / 255.;
  gl_FragColor = vec4(clamp(col, 0., 1.), 1.);
}`;

  /* ---------- math + orbit ---------- */
  const D2R = Math.PI / 180;
  const v = {
    ll: (lat, lon) => [Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon)],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  };
  const toLL = n => ({ lat: Math.asin(Math.max(-1, Math.min(1, n[1]))) / D2R, lon: Math.atan2(-n[2], n[0]) / D2R });
  function sunDir(date) {
    const doy = (date - Date.UTC(date.getUTCFullYear(), 0, 0)) / 864e5;
    const decl = -23.44 * Math.cos(2 * Math.PI / 365 * (doy + 10));
    const b = 2 * Math.PI * (doy - 81) / 364;
    const eot = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
    const utcH = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
    return v.ll(decl * D2R, -15 * (utcH - 12 + eot / 60) * D2R);
  }

  const params = new URLSearchParams(location.search);
  const tzLon = -new Date().getTimezoneOffset() / 4;
  const home = { lat: +(params.get('lat') ?? 38), lon: +(params.get('lon') ?? tzLon) };
  const S = {
    fps: 30, period: 40 * 60, alt: 1.25, tanH: 0.47, scale: 0.7,
    grade: { tint: [1, 1, 1], sat: 1, expo: 1.35, mono: 0, monoCol: [1, 1, 1], contrast: 1.04, stars: .9, flareCol: [.35, .55, 1], aurora: 1, flare: 1 },
    mouse: [0, 0], mouseS: [0, 0], still: false, timeWarp: +(params.get('warp') || 1), t0: performance.now(),
  };
  const H0 = v.ll(home.lat * D2R, home.lon * D2R);
  const east0 = v.norm(v.cross([0, 1, 0], H0)), north0 = v.cross(H0, east0);
  const B0 = v.norm(v.add(v.mul(east0, Math.cos(52 * D2R)), v.mul(north0, Math.sin(52 * D2R))));
  const phase0 = +(params.get('phase') || 0) * D2R;

  function camera(tSec) {
    const a = phase0 + 2 * Math.PI / S.period * tSec;
    const g = v.add(v.mul(H0, Math.cos(a)), v.mul(B0, Math.sin(a)));
    const head = v.add(v.mul(H0, -Math.sin(a)), v.mul(B0, Math.cos(a)));
    const beta = Math.asin(1 / S.alt) - 0.42 * Math.atan(S.tanH) + S.mouseS[1] * 1.2 * D2R;
    const right0 = v.norm(v.cross(head, g)), yaw = S.mouseS[0] * 1.6 * D2R;
    const headY = v.norm(v.add(v.mul(head, Math.cos(yaw)), v.mul(right0, -Math.sin(yaw))));
    const fwd = v.norm(v.add(v.mul(g, -Math.cos(beta)), v.mul(headY, Math.sin(beta))));
    const right = v.norm(v.cross(fwd, g));
    return { pos: v.mul(g, S.alt), g, right, up: v.cross(right, fwd), back: v.mul(fwd, -1) };
  }
  function project(cam, dir) {
    const lz = v.dot(dir, cam.back); if (lz >= 0) return null;
    return [v.dot(dir, cam.right) / -lz / S.tanH, v.dot(dir, cam.up) / -lz / S.tanH];
  }

  /* ---------- GL lifecycle (created on demand, fully destroyed when idle) ---------- */
  let G = null;            // { gl, canvas, prog, U, tex[], buf }
  let loading = null;      // in-flight init promise

  const loadImg = src => new Promise((ok, no) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = no; i.src = src; });

  async function initGL(preserve) {
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block;z-index:0;pointer-events:none';
    // graphics driver reset (sleep, lid close, driver update): rebuild instead of going black
    canvas.addEventListener('webglcontextlost', e => {
      e.preventDefault();
      if (canvas._intentional) return;                     // we released it ourselves (Still mode)
      clearTimeout(timer);
      if (G && G.canvas === canvas) { G = null; canvas.replaceWith(host); }
      setTimeout(() => { S.still || mode !== 'anim' ? snapshot() : startAnim(); }, 1500);
    });
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power', preserveDrawingBuffer: !!preserve });
    if (!gl) throw new Error('WebGL unavailable');
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const prog = gl.createProgram();
    const vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS);
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog); gl.useProgram(prog);
    gl.deleteShader(vs); gl.deleteShader(fs);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = {};
    ['uRes','uTime','uCam','uRot','uSun','uTanH','uDay','uPack','uCloudOff','uSunScr','uFlare','uFlareCol','uTint','uSat','uExpo','uMono','uContrast','uStarAmt','uAurora','uMonoCol']
      .forEach(n => U[n] = gl.getUniformLocation(prog, n));
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    const [day, pack] = await Promise.all([loadImg('assets/earth_day_4k.jpg'), loadImg('assets/earth_pack_4k.png')]);
    const tex = [day, pack].map((img, unit) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      img.src = '';                      // drop the decoded copy in RAM; the GPU has it now
      return t;
    });
    gl.uniform1i(U.uDay, 0); gl.uniform1i(U.uPack, 1);
    host.replaceWith(canvas); canvas.id = 'globe';
    return { gl, canvas, prog, U, tex, buf, preserve: !!preserve };
  }

  function destroyGL() {
    if (!G) return;
    const { gl, canvas, prog, tex, buf } = G;
    tex.forEach(t => gl.deleteTexture(t)); gl.deleteBuffer(buf); gl.deleteProgram(prog);
    canvas._intentional = true;
    gl.getExtension('WEBGL_lose_context')?.loseContext();       // releases GPU memory now, not at GC time
    canvas.width = canvas.height = 1;
    canvas.replaceWith(host);
    G = null;
  }

  async function ensureGL(preserve) {
    if (G && G.preserve === !!preserve) return G;
    if (loading) await loading;
    if (G && G.preserve !== !!preserve) destroyGL();
    if (!G) { loading = initGL(preserve); try { G = await loading; } finally { loading = null; } }
    return G;
  }

  function sizeTo(scale) {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.25) * scale;
    const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    if (G.canvas.width !== w || G.canvas.height !== h) { G.canvas.width = w; G.canvas.height = h; G.gl.viewport(0, 0, w, h); }
  }

  /* ---------- draw one frame ---------- */
  const state = { lat: 0, lon: 0, day: true, flare: 0 };
  function draw() {
    const { gl, U, canvas } = G;
    const now = performance.now();
    const tSec = (now - S.t0) / 1000 * S.timeWarp;
    const date = new Date(Date.now() + (S.timeWarp - 1) * (now - S.t0));
    const sun = sunDir(date);
    S.mouseS[0] += (S.mouse[0] - S.mouseS[0]) * .08; S.mouseS[1] += (S.mouse[1] - S.mouseS[1]) * .08;
    const cam = camera(tSec);
    const W = canvas.width, Hh = canvas.height;
    let flare = 0, scr = [9, 9];
    const p = project(cam, sun);
    if (p) {
      scr = p;
      const bb = v.dot(cam.pos, sun), pc = v.add(cam.pos, v.mul(sun, -bb));
      const altC = bb < 0 ? Math.hypot(...pc) - 1 : 1;
      const on = Math.max(0, 1 - Math.max(0, Math.abs(p[0]) - W / Hh) * 2) * Math.max(0, 1 - Math.max(0, Math.abs(p[1]) - 1) * 2);
      flare = Math.min(1, Math.max(0, (altC + .004) / .02)) * on;
    }
    const Gr = S.grade;
    gl.uniform2f(U.uRes, W, Hh); gl.uniform1f(U.uTime, tSec);
    gl.uniform3fv(U.uCam, cam.pos); gl.uniformMatrix3fv(U.uRot, false, [...cam.right, ...cam.up, ...cam.back]);
    gl.uniform3fv(U.uSun, sun); gl.uniform1f(U.uTanH, S.tanH);
    gl.uniform1f(U.uCloudOff, -tSec / 86400 * 0.6);
    gl.uniform2fv(U.uSunScr, scr); gl.uniform1f(U.uFlare, flare * Gr.flare); gl.uniform3fv(U.uFlareCol, Gr.flareCol);
    gl.uniform3fv(U.uTint, Gr.tint); gl.uniform1f(U.uSat, Gr.sat); gl.uniform1f(U.uExpo, Gr.expo); gl.uniform1f(U.uMono, Gr.mono);
    gl.uniform3fv(U.uMonoCol, Gr.monoCol); gl.uniform1f(U.uContrast, Gr.contrast); gl.uniform1f(U.uStarAmt, Gr.stars); gl.uniform1f(U.uAurora, Gr.aurora);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const ll = toLL(cam.g);
    Object.assign(state, { lat: ll.lat, lon: ll.lon, day: v.dot(cam.g, sun) > 0, flare, cam, sun, date });
    window.dispatchEvent(new CustomEvent('globe:frame'));
  }

  /* ---------- modes ---------- */
  let timer = null, stillTimer = null, sleepTimer = null, mode = 'idle';   // 'anim' | 'still' | 'idle'
  let lastStillUrl = null, lastBlurUrl = null;

  // frame pacing locked to the display's refresh: draw on every Nth vsync (60 Hz → 30 fps = every 2nd)
  // so frames are evenly spaced. setTimeout-based timing drifts against vsync and looks stuttery.
  let rafId = 0, lastDraw = 0;
  function loop() {
    clearTimeout(timer); cancelAnimationFrame(rafId);
    if (mode !== 'anim' || document.hidden || !G || S.covered) return;
    const frame = t => {
      if (mode !== 'anim' || !G || document.hidden || S.covered) return;
      const interval = 1000 / S.fps;
      if (t - lastDraw >= interval - 4) { lastDraw = t; draw(); }
      rafId = requestAnimationFrame(frame);
    };
    rafId = requestAnimationFrame(frame);
  }

  async function startAnim() {
    if (S.off) return;
    mode = 'anim'; clearTimeout(stillTimer);
    await ensureGL(false);
    if (S.off) { destroyGL(); return; }                         // switched off while the GL context was loading
    if (mode !== 'anim') return;
    sizeTo(S.scale);
    still.style.display = 'none'; G.canvas.style.display = 'block';
    document.documentElement.classList.remove('still-bg');
    document.documentElement.style.removeProperty('--bl');
    document.body.classList.add('globe-ready');
    loop();
  }

  // render one full-res frame → image → release GL entirely
  async function snapshot() {
    if (S.off) return;
    mode = 'still'; clearTimeout(timer);
    await ensureGL(true);
    if (S.off) { destroyGL(); return; }                         // switched off while the GL context was loading
    if (mode !== 'still') return;
    sizeTo(1);
    draw();
    const blob = await new Promise(r => G.canvas.toBlob(r, 'image/jpeg', .92));
    if (S.off) { destroyGL(); return; }                         // switched off while rendering
    if (mode !== 'still') return;
    if (lastStillUrl) URL.revokeObjectURL(lastStillUrl);
    lastStillUrl = URL.createObjectURL(blob);
    await new Promise(r => { still.onload = r; still.src = lastStillUrl; });
    still.style.display = 'block';
    document.body.classList.add('globe-ready');
    destroyGL();
    // one small pre-blurred copy: panels paint it as a fixed background instead of a live blur
    const bc = document.createElement('canvas');
    bc.width = 480; bc.height = Math.round(480 * innerHeight / innerWidth);
    const x = bc.getContext('2d');
    x.filter = 'blur(6px) saturate(1.4)';
    x.drawImage(still, -18, -18, bc.width + 36, bc.height + 36);
    const bb = await new Promise(r => bc.toBlob(r, 'image/jpeg', .9));
    if (lastBlurUrl) URL.revokeObjectURL(lastBlurUrl);
    lastBlurUrl = URL.createObjectURL(bb);
    document.documentElement.style.setProperty('--bl', `url("${lastBlurUrl}")`);
    document.documentElement.classList.add('still-bg');
    clearTimeout(stillTimer);
    stillTimer = setTimeout(() => { if (mode === 'still') snapshot(); }, 15 * 60 * 1000);   // keep day/night current
  }

  // hidden for a minute → freeze to an image and free the GPU; wake on return
  document.addEventListener('visibilitychange', () => {
    clearTimeout(sleepTimer);
    if (document.hidden) {
      if (S.still) return;
      sleepTimer = setTimeout(() => { if (document.hidden && mode === 'anim') snapshot().then(() => { mode = 'sleep'; }); }, 60 * 1000);
    } else if (!S.still && mode !== 'anim') startAnim();
    else loop();
  });

  addEventListener('mousemove', e => { S.mouse = [(e.clientX / innerWidth - .5) * 2, -(e.clientY / innerHeight - .5) * 2]; });
  let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { S.still ? snapshot() : (G && sizeTo(S.scale)); }, 200); });

  /* ---------- public API ---------- */
  let started = false;
  window.Globe = {
    state,
    setGrade(g) { Object.assign(S.grade, g); if (started && (S.still || mode !== 'anim')) snapshot(); },
    setFps(f) { S.fps = f; loop(); },
    setStill(b) { S.still = b; started = true; if (!S.off) b ? snapshot() : startAnim(); },
    // another background (Deep Field) is showing: release the GPU completely and draw nothing
    setOff(b) {
      b = !!b; started = true;
      if (b === !!S.off) return;
      S.off = b;
      clearTimeout(timer); clearTimeout(stillTimer); clearTimeout(sleepTimer); cancelAnimationFrame(rafId);
      if (b) {
        mode = 'off';
        destroyGL();
        still.style.display = 'none';
        host.style.display = 'none';
        document.documentElement.classList.remove('still-bg');
        document.documentElement.style.removeProperty('--bl');
      } else {
        host.style.display = '';
        mode = 'idle';
        S.still ? snapshot() : startAnim();
      }
    },
    // the desktop app reports when a maximized / full-screen window covers this monitor:
    // stop drawing at once, and after a minute freeze to an image and free the GPU
    setCovered(c) {
      S.covered = c; clearTimeout(sleepTimer); clearTimeout(timer);
      if (c) { if (!S.still) sleepTimer = setTimeout(() => { if (S.covered && mode === 'anim') snapshot().then(() => { mode = 'sleep'; }); }, 60 * 1000); }
      else if (!S.still && mode !== 'anim') startAnim();
      else loop();
    },
    get mode() { return mode; },
    toScreen(lat, lon, altR = 0) {
      if (!state.cam) return null;
      const wp = v.mul(v.ll(lat * D2R, lon * D2R), 1 + altR);
      const d = v.add(wp, v.mul(state.cam.pos, -1)), dist = Math.hypot(...d), dir = v.mul(d, 1 / dist);
      const b = v.dot(state.cam.pos, dir), c = v.dot(state.cam.pos, state.cam.pos) - 1, hh = b * b - c;
      if (hh > 0 && -b - Math.sqrt(hh) < dist - 1e-3) return null;
      const p = project(state.cam, dir); if (!p) return null;
      return [(p[0] * innerHeight + innerWidth) / 2, (innerHeight - p[1] * innerHeight) / 2];
    },
  };
  // if the page never chooses a mode, animate
  setTimeout(() => { if (!started) window.Globe.setStill(false); }, 0);
})();
