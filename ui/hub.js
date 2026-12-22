/* DesktopHub — hub.js
   Inside the desktop app, real data comes from the host (window.chrome.webview messages) and your
   preferences are saved by the host in DesktopHub\data\prefs.json. Opened in a normal browser it runs as a
   design preview with sample data. */
(() => {
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const root = document.documentElement;
  const pad = n => String(n).padStart(2, '0');
  const params = new URLSearchParams(location.search);
  const host = window.chrome && window.chrome.webview;
  const send = m => host && host.postMessage(m);
  const attr = s => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const DAY = 864e5;
  const t12 = d => { const h = d.getHours(), m = d.getMinutes(); return `${h % 12 || 12}${m ? ':' + pad(m) : ''}${h < 12 ? 'a' : 'p'}`; };
  const LAYOUT_VERSION = 5;              // bump to reset saved panel positions when the default layout changes

  /* ================= PREFERENCES =================
     Kept in localStorage for speed and mirrored to the app (prefs.json) so they survive anything. */
  const store = JSON.parse(localStorage.getItem('dh.hub') || '{}');
  let saveTimer = null;
  const save = () => {
    localStorage.setItem('dh.hub', JSON.stringify(store));
    clearTimeout(saveTimer); saveTimer = setTimeout(() => send({ type: 'prefs:save', prefs: store }), 400);
  };
  function migrate() {
    if (store.layoutVersion !== LAYOUT_VERSION) { store.layouts = {}; store.collapsed = []; store.layoutVersion = LAYOUT_VERSION; }
    delete store.todo; delete store.folder;
    store.siteProfile = store.siteProfile || {};
  }
  migrate();

  /* ================= THEMES ================= */
  const THEMES = {
    glass: { name: 'Orbital Glass', desc: 'Smoked bridge glass · flares', sw: 'linear-gradient(135deg,#9cc8ff,#28406e 55%,#0a1024)',
      grade: { tint: [1, 1, 1.02], sat: 1.08, expo: 1.5, mono: 0, contrast: 1.02, stars: 1, flareCol: [.3, .5, 1], aurora: 1, flare: 1.4 } },
    fire: { name: 'Engine Fire', desc: 'Orange on black · plasma', sw: 'radial-gradient(ellipse at 50% 120%,#fff,#6f95ff 18%,#ff7a2a 40%,#200a04 75%)',
      grade: { tint: [1.16, .94, .78], sat: 1.05, expo: 1.35, mono: 0, contrast: 1.1, stars: .8, flareCol: [1, .55, .2], aurora: .6, flare: 1.2 } },
    deepfield: { name: 'Deep Field', desc: 'Photo-real space · 4 backgrounds', sw: 'radial-gradient(circle at 30% 35%,#ffe2a8 0 2px,transparent 3px),radial-gradient(circle at 70% 60%,#9fc0ff 0 1.5px,transparent 3px),radial-gradient(ellipse at 55% 30%,rgba(255,170,120,.5),transparent 18%),radial-gradient(ellipse at 40% 70%,rgba(140,170,255,.35),transparent 22%),#020206',
      grade: {} },
  };
  const ORDER = Object.keys(THEMES);
  function setTheme(id) {
    if (!THEMES[id]) id = 'glass';
    root.dataset.theme = id;
    if (store.theme !== id) { store.theme = id; save(); }
    $('#themeName').textContent = THEMES[id].name;
    $$('.dr-card').forEach(c => c.classList.toggle('on', c.dataset.t === id));
    const deep = id === 'deepfield';
    if (!deep && window.DeepField) DeepField.hide();
    if (window.Globe) {
      if (!deep) Globe.setGrade({ monoCol: [1, 1, 1], ...THEMES[id].grade });
      if (Globe.setOff) Globe.setOff(deep);          // Earth fully off (GPU released) under Deep Field
    }
    if (deep && window.DeepField) DeepField.show(SKIES[store.sky] ? store.sky : 'deepfield');
    const sk = SKIES[store.sky] ? store.sky : 'deepfield';
    $$('.seg[data-k="sky"] button').forEach(b => b.classList.toggle('on', deep && b.dataset.v === sk));
  }
  // the Deep Field theme's background: four photo-real space scenes
  const SKIES = { deepfield: 'Hubble Deep Field', milkyway: 'Milky Way', blackhole: 'Black Hole', andromeda: 'Andromeda' };
  function setSky(id) {
    if (!SKIES[id]) id = 'deepfield';
    if (store.sky !== id) { store.sky = id; save(); }
    $$('.seg[data-k="sky"] button').forEach(b => b.classList.toggle('on', b.dataset.v === id));
    setTheme('deepfield');
  }
  $('#drGrid').innerHTML = ORDER.map((id, i) =>
    `<button class="dr-card" data-t="${id}"><div class="sw" style="background:${THEMES[id].sw}"><kbd>${i + 1}</kbd></div><b>${THEMES[id].name.toUpperCase()}</b><span>${THEMES[id].desc}</span></button>`).join('');
  $$('.dr-card').forEach(c => c.onclick = () => setTheme(c.dataset.t));

  /* ================= DATA (sample until the app sends the real thing) ================= */
  const GLYPH = { claude: '✳', chatgpt: '◎', localsend: '⇄', 'wispr flow': '〰', spotify: '♪', 'visual studio code': '{}', 'vs code': '{}', discord: '◆', steam: '▣' };
  const glyph = n => GLYPH[(n || '').toLowerCase()] || (n || '?').trim()[0].toUpperCase();
  const D = {
    apps: ['Claude', 'ChatGPT', 'LocalSend', 'Wispr Flow', 'Spotify', 'VS Code', 'Discord', 'Steam'].map(name => ({ name, id: name })),
    dock: ['Claude', 'ChatGPT', 'LocalSend', 'Wispr Flow', 'Spotify'].map(name => ({ name, id: name })),
    profiles: [{ dir: 'Default', name: 'Personal', color: '#3a6df0', initial: 'P' }, { dir: 'Profile 1', name: 'School', color: '#1f9d6a', initial: 'S' }, { dir: 'Profile 2', name: 'Work', color: '#c2410c', initial: 'W' }],
    sites: [['Gmail', 'M', 'https://mail.google.com'], ['YouTube', '▶', 'https://www.youtube.com'], ['Drive', 'D', 'https://drive.google.com'], ['Calendar', 'C', 'https://calendar.google.com'],
      ['Docs', '≡', 'https://docs.google.com'], ['Claude', '✳', 'https://claude.ai'], ['ChatGPT', '◎', 'https://chatgpt.com'], ['Reddit', 'R', 'https://www.reddit.com']].map(([name, icon, url]) => ({ name, icon, url })),
    profileSites: {},
    folders: [{ name: 'Downloads', path: '' }, { name: 'Documents', path: '' }, { name: 'Physics', path: '' }],
    cal: { state: host ? 'loading' : 'sample', message: '', events: [] },
    launches: [],
    places: [{ name: 'Home', path: '' }, { name: 'Desktop', path: '' }, { name: 'Documents', path: '' }, { name: 'Downloads', path: '' }, { name: 'Pictures', path: '' }],
  };

  /* ================= TOAST ================= */
  let tt;
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 1800); }

  /* ================= LAUNCHERS (apps, Chrome sites, dock) ================= */
  const sitesFor = p => (p && D.profileSites[p.dir]) || D.sites;
  const appIcon = a => a.icon ? `<img src="${attr(a.icon)}" alt="">` : attr(glyph(a.name));
  const favicon = s => {
    let u = null; try { u = new URL(s.url); } catch { }
    const fb = attr(s.icon || s.name[0]);
    return u ? `<img src="${attr(u.origin)}/favicon.ico" alt="" onerror="this.replaceWith(document.createTextNode('${fb}'))">` : fb;
  };
  const avatar = p => p.avatar ? `<i style="background:${attr(p.color)} url('${attr(p.avatar)}') center/cover"></i>` : `<i style="background:${attr(p.color)}">${attr(p.initial)}</i>`;
  function siteProfile(s) { return D.profiles.find(p => p.dir === store.siteProfile[s.url]) || D.profiles[0]; }

  function renderLaunchers() {
    $('#apps').innerHTML = D.apps.map(a => `<div class="tile" draggable="true" data-sort="${attr(a.name)}" data-kind="app" data-id="${attr(a.id)}" data-name="${attr(a.name)}" title="${attr(a.name)}"><span class="ic ${a.icon ? 'img' : ''}">${appIcon(a)}</span><span class="nm">${attr(a.name)}</span><button class="t-rm" data-rm-app="${attr(a.name)}" title="Remove">✕</button></div>`).join('')
      + `<div class="tile add" id="appAdd" title="Add an app"><span class="ic">+</span><span class="nm">Add app</span></div>`;
    $('#profiles').innerHTML = `<span class="pr-l">OPEN</span>` + D.profiles.map(p => `<button class="profile" data-kind="profile" data-profile="${attr(p.dir)}" data-name="Chrome · ${attr(p.name)}" title="Open Chrome · ${attr(p.name)}">${avatar(p)}<span>${attr(p.name)}</span></button>`).join('');
    $('#sites').innerHTML = sitesFor(D.profiles[0]).map(s => {
      const p = siteProfile(s);
      return `<div class="tile site" draggable="true" data-sort="${attr(s.url)}" data-kind="site" data-url="${attr(s.url)}" data-name="${attr(s.name)}" data-profile="${attr(p?.dir)}" title="${attr(s.name)} · opens in ${attr(p?.name)}">
        <span class="ic img">${favicon(s)}</span><span class="nm">${attr(s.name)}</span>
        ${p ? `<span class="t-badge">${avatar(p)}</span>` : ''}        <button class="t-rm" data-rm-site="${attr(s.url)}" title="Remove">✕</button>
        <button class="t-dd" data-dd="${attr(s.url)}" title="Choose profile">▾</button></div>`;
    }).join('');
    $('#siteProf').innerHTML = D.profiles.map(p => `<option value="${attr(p.dir)}">${attr(p.name)}</option>`).join('');
    renderDock();
    $('#sumApps').textContent = `${D.apps.length} apps`;
    $('#sumChrome').textContent = `${D.profiles.length} profiles · ${D.sites.length} sites`;
  }

  /* ================= WINDOWS TASKBAR IN THE DOCK =================
     DesktopHub\taskbar\taskbar-sync.ps1 (started with no window from "Taskbar sync.lnk") writes your Windows taskbar
     pins and the running tray apps to taskbar.json next to this page, with icons in tbicons\. It also carries out the
     Start button and tray clicks: the page can't run anything itself, so it saves { tbCmd } with its settings
     (data\prefs.json) and the script acts on it. The page can't see its own folder on disk, so the first time it looks
     for DesktopHub under Home / Documents / Desktop / Downloads and remembers it. */
  const TB = { pins: [], tray: [], sig: '', tried: 0, attempts: 0 };
  const tbKey = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const tbScript = name => store.hubDir ? `${store.hubDir}\\taskbar\\${name}` : null;
  function tbProbe() {
    const bases = D.places.map(p => p.path).filter(Boolean);
    const cands = [...new Set(bases.flatMap(b => [b + '\\DesktopHub', b.replace(/\\[^\\]+$/, '') + '\\DesktopHub']))];
    if (!cands.length) { TB.tried = 0; return; }          // folders not known yet: try again on the next check
    cands.forEach((p, i) => send({ type: 'fs:list', path: p, req: 'tb' + i }));
  }
  function tbProbeResult(m) {
    if (store.hubDir || !m.items) return;
    const names = new Set(m.items.map(i => String(i.n).toLowerCase()));
    if (names.has('taskbar') && names.has('dist')) { store.hubDir = m.path; save(); TB.tried = 0; tbStart(); }
  }
  function tbStart() {                                     // start the sync script (it refuses to run twice)
    if (!host || Date.now() - TB.tried < 60e3) return;
    TB.tried = Date.now();
    if (store.hubDir && ++TB.attempts <= 2) { send({ type: 'launch', kind: 'file', path: tbScript('Taskbar sync.lnk') }); return; }
    if (store.hubDir) { delete store.hubDir; save(); }     // the remembered folder didn't work (moved PC?): look again
    TB.attempts = 0; tbProbe();
  }
  function tbCmd(action, extra = {}) {                    // ask the sync script to do something (see above)
    store.tbCmd = { id: Date.now() + '-' + Math.random().toString(36).slice(2, 7), ts: Date.now(), action, ...extra };
    localStorage.setItem('dh.hub', JSON.stringify(store));
    send({ type: 'prefs:save', prefs: store });            // straight away, not after save()'s short delay
    if (!TB.fresh) { tbStart(); toast('Starting the taskbar helper… one moment'); }
  }
  async function loadTaskbar() {
    let j = null;
    try { j = await (await fetch('taskbar.json?t=' + Date.now(), { cache: 'no-store' })).json(); } catch { }
    TB.fresh = !!j && Date.now() - (j.updated || 0) <= 30e3;
    if (!TB.fresh) tbStart();
    else { TB.attempts = 0; if (j.hubDir && j.hubDir !== store.hubDir) { store.hubDir = j.hubDir; save(); } }
    if (!j) return;
    const pins = [].concat(j.pins || []), tray = [].concat(j.tray || []), sig = JSON.stringify([pins, tray]);
    if (sig !== TB.sig) { TB.sig = sig; TB.pins = pins; TB.tray = tray; renderDock(); }
  }
  function renderDock() {
    const running = new Set(TB.pins.filter(p => p.running).concat(TB.tray).map(p => tbKey(p.name)));
    const iconOf = a => a.icon && !String(a.icon).startsWith('tbicons/') ? a.icon
      : ((D.apps.find(x => x.icon && tbKey(x.name) === tbKey(a.name)) || {}).icon || a.icon);   // the hub's own icons look sharper
    const btn = (a, cls = '') => {
      const ic = iconOf(a);
      return `<button class="dk${ic ? ' img' : ''}${running.has(tbKey(a.name)) ? ' run' : ''}${cls}" data-tip="${attr(a.name)}" data-kind="${attr(a.kind || 'app')}"` +
        `${a.id ? ` data-id="${attr(a.id)}"` : ''}${a.path ? ` data-path="${attr(a.path)}"` : ''} data-name="${attr(a.name)}">${ic ? `<img src="${attr(ic)}" alt="">` : attr(glyph(a.name))}</button>`;
    };
    const have = new Set(D.dock.map(a => tbKey(a.name)));
    const pins = TB.pins.filter(p => !have.has(tbKey(p.name)));
    $('#dock').innerHTML =
      '<button class="dk dk-win" data-tip="Start" id="dkStart"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M3 3h8.4v8.4H3zM12.6 3H21v8.4h-8.4zM3 12.6h8.4V21H3zM12.6 12.6H21V21h-8.4z"/></svg></button><button class="dk" data-tip="Windows desktop" id="dkDesk"><svg viewBox="0 0 24 24" width="18" height="18"><rect x="3" y="4" width="18" height="12.5" rx="1.5"/><path d="M9 20h6M12 16.5V20"/></svg></button><span class="dk-sep"></span>' +
      D.dock.map(a => btn(a)).join('') + pins.map(a => btn(a)).join('') +
      '<span class="dk-sep"></span>' + D.profiles.slice(0, 4).map(p => `<button class="dk prof" data-tip="Chrome · ${attr(p.name)}" data-kind="profile" data-profile="${attr(p.dir)}" data-name="Chrome · ${attr(p.name)}" style="background:${attr(p.color)}${p.avatar ? ` url('${attr(p.avatar)}') center/cover` : ''}">${p.avatar ? '' : attr(p.initial)}</button>`).join('') +
      '<span class="dk-sep"></span><button class="dk" data-tip="Files" id="dkFiles"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H10l2 2h7.5A1.5 1.5 0 0 1 21 8.5v9A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5z"/></svg></button><button class="dk dk-gem" data-tip="Gemini" id="dkGem">✦</button><button class="dk" data-tip="Search" id="dkSearch">⌕</button>' +
      (TB.tray.length ? '<span class="dk-sep"></span><span class="dk-tray">' + TB.tray.map(a => {
        const ic = iconOf(a);
        return `<button class="dk tray${ic ? ' img' : ''}" data-tip="${attr(a.name)}" data-tray="${attr(a.name)}">${ic ? `<img src="${attr(ic)}" alt="">` : attr(glyph(a.name))}</button>`;
      }).join('') + '</span>' : '');
  }

  /* ================= FILES PAGE (full screen: pinned folders + places, browse, filter, sort) ================= */
  const FIC = {
    dir: ['#8ab4ff', '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H10l2 2h7.5A1.5 1.5 0 0 1 21 8.5v9A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5z"/>'],
    img: ['#7dd3a8', '<rect x="4" y="4" width="16" height="16" rx="2"/><circle cx="9" cy="9.5" r="1.8"/><path d="m20 16-5-5-8 8"/>'],
    pdf: ['#ff7b72', '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><text x="8.3" y="17.5" font-size="5" stroke="none" fill="currentColor" font-family="Segoe UI" font-weight="700">PDF</text>'],
    doc: ['#79b8ff', '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M9.5 12h6M9.5 15h6M9.5 18h4"/>'],
    sheet: ['#56d364', '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M9 12h8v6H9zM13 12v6M9 15h8"/>'],
    slide: ['#ffa657', '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><rect x="9" y="12" width="7" height="5"/>'],
    video: ['#d2a8ff', '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3z"/>'],
    audio: ['#f778ba', '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>'],
    zip: ['#e3b341', '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M12 3v9M10.5 5.5h3M10.5 8.5h3M10.5 11.5h3"/>'],
    code: ['#a5d6ff', '<path d="m9 8-4 4 4 4M15 8l4 4-4 4"/>'],
    exe: ['#c9d1d9', '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h18M7 13l2 2-2 2"/>'],
    file: ['#c9d1d9', '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>'],
  };
  const EXT = { img: 'png jpg jpeg gif webp heic bmp svg tif tiff', pdf: 'pdf', doc: 'doc docx txt rtf odt md', sheet: 'xls xlsx csv ods', slide: 'ppt pptx key odp',
    video: 'mp4 mov mkv avi webm m4v', audio: 'mp3 wav flac m4a aac ogg', zip: 'zip 7z rar tar gz tgz iso', code: 'py js ts json html css cs cpp c java ipynb sh ps1', exe: 'exe msi msix appx' };
  const kindOf = it => it.d ? 'dir' : Object.keys(EXT).find(k => EXT[k].split(' ').includes(it.x)) || 'file';
  const ficon = k => `<svg class="fi" viewBox="0 0 24 24" style="color:${FIC[k][0]}">${FIC[k][1]}</svg>`;
  const fsize = s => s < 0 ? '' : s < 1024 ? `${s} B` : s < 1048576 ? `${(s / 1024).toFixed(0)} KB` : s < 1073741824 ? `${(s / 1048576).toFixed(1)} MB` : `${(s / 1073741824).toFixed(1)} GB`;
  const fdate = ms => { const d = new Date(ms), n = new Date(); return d.toDateString() === n.toDateString() ? `Today ${t12(d)}` : d.getFullYear() === n.getFullYear() ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
  const FP = { path: store.fpPath || '', data: null, back: [], req: 0 };
  function renderFolders() {
    const cur = (FP.data && FP.data.path || '').toLowerCase();
    const row = (f, pinned) => `<button class="fp-item ${f.path && f.path.toLowerCase() === cur ? 'on' : ''}" data-go="${attr(f.path)}" title="${attr(f.path)}">${ficon('dir')}<span>${attr(f.name)}</span>${pinned && f.name !== 'Downloads' ? `<i class="fp-unpin" data-rm-folder="${attr(f.path)}" title="Unpin">✕</i>` : ''}</button>`;
    $('#fpPinned').innerHTML = D.folders.map(f => row(f, true)).join('');
    $('#fpPlaces').innerHTML = D.places.map(f => row(f, false)).join('');
  }
  function fsGo(path, push = true) {
    if (push && FP.data && FP.data.path && FP.data.path !== path) FP.back.push(FP.data.path);
    FP.path = path; store.fpPath = path; save();
    $('#fpSearch').value = '';
    if (!host) { FP.data = sampleFolder(path); renderFiles(); return; }
    $('#fpList').innerHTML = '<div class="fp-empty">Loading…</div>';
    send({ type: 'fs:list', path, req: String(++FP.req) });
  }
  function sampleFolder(path) {   // browser preview only
    const now = Date.now();
    const items = [['Images', 1], ['Documents', 1], ['Physics', 1], ['booster-catch.png', 0, 'png', 4200000], ['Physics_HW_7.pdf', 0, 'pdf', 1100000], ['Budget 2027.xlsx', 0, 'xlsx', 52000],
      ['Lecture notes.docx', 0, 'docx', 230000], ['LocalSend-Setup.exe', 0, 'exe', 14000000], ['project-assets.zip', 0, 'zip', 88000000], ['launch.mp4', 0, 'mp4', 310000000]]
      .map(([n, d, x, s], i) => ({ n, p: (path || 'C:\\Users\\you\\Downloads') + '\\' + n, d: !!d, x: x || '', s: s || -1, m: now - i * 3.6e6 * 7 }));
    return { path: path || 'C:\\Users\\you\\Downloads', name: (path || 'Downloads').split('\\').pop(), parent: 'C:\\Users\\you', items, total: items.length };
  }
  function renderFiles() {
    const d = FP.data; if (!d) return;
    if (d.error) { $('#fpList').innerHTML = `<div class="fp-empty">${attr(d.error)}</div>`; $('#fpFoot').textContent = ''; return; }
    // breadcrumbs
    const parts = d.path.split('\\').filter(Boolean);
    let acc = '';
    $('#fpCrumbs').innerHTML = parts.map((p, i) => { acc += (i === 0 ? p + '\\' : (i > 1 ? '\\' : '') + p); return `<button data-go="${attr(acc)}">${attr(p.replace(/:$/, ':'))}</button>`; }).join('<span>›</span>');
    const q = $('#fpSearch').value.trim().toLowerCase();
    const sort = $('#fpSort').value;
    let items = d.items.filter(it => !q || it.n.toLowerCase().includes(q));
    const cmp = { date: (a, b) => b.m - a.m, name: (a, b) => a.n.localeCompare(b.n, undefined, { numeric: true }), size: (a, b) => b.s - a.s, type: (a, b) => (a.x || '').localeCompare(b.x || '') || a.n.localeCompare(b.n) }[sort];
    items = items.filter(i => i.d).sort(cmp).concat(items.filter(i => !i.d).sort(cmp));
    const grid = store.fpView !== 'list';
    $('#fpList').className = 'fp-list ' + (grid ? 'grid' : 'list');
    $('#fpView').textContent = grid ? '☰' : '▦';
    $('#fpList').innerHTML = items.map(it => grid
      ? `<div class="fp-f" data-fp="${attr(it.p)}" data-dir="${it.d ? 1 : 0}" title="${attr(it.n)}\n${it.d ? 'Folder' : fsize(it.s)} · ${fdate(it.m)}">${ficon(kindOf(it))}<span>${attr(it.n)}</span></div>`
      : `<div class="fp-f" data-fp="${attr(it.p)}" data-dir="${it.d ? 1 : 0}">${ficon(kindOf(it))}<span class="fn">${attr(it.n)}</span><span class="fd">${fdate(it.m)}</span><span class="fs">${it.d ? '' : fsize(it.s)}</span></div>`).join('')
      || `<div class="fp-empty">${q ? 'Nothing matches' : 'This folder is empty'}</div>`;
    $('#fpFoot').textContent = `${items.length}${items.length !== d.total ? ` of ${d.total}` : ''} items · folders open with one click, files with a double-click`;
    const pinned = D.folders.some(f => f.path && f.path.toLowerCase() === d.path.toLowerCase());
    $('#fpPin').textContent = pinned ? '★ Pinned' : '☆ Pin';
    $('#fpUp').disabled = !d.parent; $('#fpBack').disabled = !FP.back.length;
    renderFolders();
  }
  function openFiles(on = true, path) {
    $('#filesPage').classList.toggle('on', on); $('#filesBtn').classList.toggle('on', on);
    if (on) { closeDD(); fsGo(path || FP.path || (D.folders[0] && D.folders[0].path) || '', !!path); setTimeout(() => $('#fpSearch').focus(), 50); }
  }
  $('#filesBtn').onclick = () => openFiles(!$('#filesPage').classList.contains('on'));
  $('#fpClose').onclick = () => openFiles(false);
  $('#fpBack').onclick = () => { const p = FP.back.pop(); if (p) fsGo(p, false); };
  $('#fpUp').onclick = () => { if (FP.data && FP.data.parent) fsGo(FP.data.parent); };
  $('#fpSearch').oninput = renderFiles;
  $('#fpSort').onchange = () => { store.fpSort = $('#fpSort').value; save(); renderFiles(); };
  $('#fpView').onclick = () => { store.fpView = store.fpView === 'list' ? 'grid' : 'list'; save(); renderFiles(); };
  $('#fpExplorer').onclick = () => { if (FP.data) { send({ type: 'launch', kind: 'file', path: FP.data.path }); toast('Opening in File Explorer'); } };
  $('#fpPin').onclick = () => {
    if (!FP.data) return;
    const p = D.folders.find(f => f.path && f.path.toLowerCase() === FP.data.path.toLowerCase());
    if (p) { if (p.name === 'Downloads' && D.folders[0] === p) return; D.folders = D.folders.filter(f => f !== p); send({ type: 'folders:remove', path: p.path }); toast('Unpinned'); }
    else { D.folders.push({ name: FP.data.name, path: FP.data.path }); send({ type: 'folders:pin', path: FP.data.path }); toast('Pinned'); }
    renderFiles();
  };
  $('#fpAddPin').onclick = () => host ? send({ type: 'folders:add' }) : toast('Available in the desktop app');
  $('#filesPage').addEventListener('click', e => {
    const go = e.target.closest('[data-go]');
    if (go && !e.target.closest('[data-rm-folder]')) { fsGo(go.dataset.go); return; }
    const f = e.target.closest('.fp-f');
    if (f && f.dataset.dir === '1') fsGo(f.dataset.fp);
    else if (f) { $$('.fp-f.sel').forEach(x => x.classList.remove('sel')); f.classList.add('sel'); }
  });
  $('#filesPage').addEventListener('dblclick', e => {
    const f = e.target.closest('.fp-f');
    if (f && f.dataset.dir !== '1') { send({ type: 'launch', kind: 'file', path: f.dataset.fp }); toast(`Opening ${f.querySelector('span').textContent}`); }
  });
  $('#filesPage').addEventListener('keydown', e => {
    if (e.key === 'Enter') { const s = $('.fp-f.sel'); if (s) { send({ type: 'launch', kind: 'file', path: s.dataset.fp }); toast('Opening'); } }
    if (e.key === 'Backspace' && !e.target.closest('input')) $('#fpBack').click();
  });
  if (store.fpSort) $('#fpSort').value = store.fpSort;

  /* ================= NOTES (several notes, each with an optional reminder) ================= */
  let notes = [];
  if (!host) notes = store.notesLocal || [];
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const noteTitle = n => ((n.text || '').split('\n').find(l => l.trim()) || '').trim().slice(0, 32) || 'New note';
  const curNote = () => notes.find(n => n.id === store.curNote) || notes[0];
  const fmtWhen = iso => { const d = new Date(iso), n = new Date(); const day = d.toDateString() === n.toDateString() ? 'today' : d.toDateString() === new Date(n.getTime() + DAY).toDateString() ? 'tomorrow' : d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); return `${day} ${t12(d)}`; };
  let noteSaveTimer = null;
  function saveNotes() {
    clearTimeout(noteSaveTimer);
    noteSaveTimer = setTimeout(() => { if (host) send({ type: 'notes:save', notes }); else { store.notesLocal = notes; save(); } }, 500);
  }
  function renderNotes(keepText) {
    if (!notes.length) notes = [{ id: newId(), text: '', remind: null, fired: false }];
    const cur = curNote();
    store.curNote = cur.id;
    $('#noteTabs').innerHTML = notes.map(n => {
      const ringing = n.remind && !n.fired;
      return `<button class="note-tab ${n === cur ? 'on' : ''}" data-note="${attr(n.id)}" title="${attr(noteTitle(n))}${ringing ? ' · reminder ' + fmtWhen(n.remind) : ''}">${ringing ? '<i>⏰</i>' : ''}${attr(noteTitle(n))}</button>`;
    }).join('');
    const ta = $('#noteText');
    if (!keepText || ta.dataset.id !== cur.id) { ta.value = cur.text || ''; ta.dataset.id = cur.id; }
    $('#noteWhen').textContent = cur.remind ? (cur.fired ? `Rang ${fmtWhen(cur.remind)}` : fmtWhen(cur.remind)) : 'Remind me';
    $('#noteRemind').classList.toggle('set', !!cur.remind && !cur.fired);
    const pending = notes.filter(n => n.remind && !n.fired).length;
    $('#sumNotes').textContent = `${notes.length} note${notes.length === 1 ? '' : 's'}${pending ? ` · ${pending} reminder${pending === 1 ? '' : 's'}` : ''}`;
    $('#noteDel').textContent = 'Delete'; $('#noteDel').classList.remove('confirm');
  }
  $('#noteText').oninput = () => { const c = curNote(); c.text = $('#noteText').value; saveNotes(); renderNotes(true); };
  $('#noteNew').onclick = () => { const n = { id: newId(), text: '', remind: null, fired: false }; notes.unshift(n); store.curNote = n.id; save(); saveNotes(); renderNotes(); $('#noteText').focus(); };
  $('#noteTabs').onclick = e => { const b = e.target.closest('[data-note]'); if (!b) return; store.curNote = b.dataset.note; save(); renderNotes(); $('#remindPop').classList.remove('on'); };
  $('#noteDel').onclick = () => {
    const b = $('#noteDel');
    if (!b.classList.contains('confirm')) { b.classList.add('confirm'); b.textContent = 'Delete this note?'; setTimeout(() => { b.classList.remove('confirm'); b.textContent = 'Delete'; }, 3000); return; }
    const c = curNote(); notes = notes.filter(n => n !== c); store.curNote = notes[0]?.id; save(); saveNotes(); renderNotes();
  };
  // reminder picker
  const toLocalInput = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  $('#noteRemind').onclick = () => {
    const pop = $('#remindPop'), c = curNote();
    pop.classList.toggle('on');
    $('#rpWhen').value = toLocalInput(c.remind && !c.fired ? new Date(c.remind) : new Date(Date.now() + 36e5));
    $('#rpClear').style.display = c.remind ? '' : 'none';
  };
  function setReminder(d) {
    const c = curNote();
    if (!(d instanceof Date) || isNaN(d)) { toast('Pick a valid time'); return; }
    if (!c.text.trim()) { toast('Write the note first'); return; }
    c.remind = d.toISOString(); c.fired = false;
    saveNotes(); renderNotes(true); $('#remindPop').classList.remove('on');
    toast(`Reminder set for ${fmtWhen(c.remind)}`);
  }
  $('#remindPop').onclick = e => {
    const q = e.target.closest('[data-rq]'); if (!q) return;
    const n = new Date(), d = new Date(n);
    if (q.dataset.rq === '10m') d.setTime(n.getTime() + 10 * 60e3);
    if (q.dataset.rq === '1h') d.setTime(n.getTime() + 60 * 60e3);
    if (q.dataset.rq === 'tonight') { d.setHours(20, 0, 0, 0); if (d <= n) d.setDate(d.getDate() + 1); }
    if (q.dataset.rq === 'tomorrow') { d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); }
    setReminder(d);
  };
  $('#rpSet').onclick = () => setReminder(new Date($('#rpWhen').value));
  $('#rpClear').onclick = () => { const c = curNote(); c.remind = null; c.fired = false; saveNotes(); renderNotes(true); $('#remindPop').classList.remove('on'); toast('Reminder removed'); };
  $('#rpClose').onclick = () => $('#remindPop').classList.remove('on');

  /* ---- the alarm when a reminder is due (rung by the app; shown on every monitor) ---- */
  const alarms = [];
  function showAlarm() {
    const a = alarms[0];
    $('#alarm').classList.toggle('on', !!a);
    if (!a) return;
    const lines = (a.text || '').split('\n').filter(l => l.trim());
    $('#alT').textContent = lines[0] || 'Reminder';
    $('#alB').textContent = lines.slice(1).join(' · ');
  }
  $('#alarm').onclick = e => {
    const a = alarms[0]; if (!a) return;
    const sn = e.target.closest('[data-snooze]');
    if (sn) { send({ type: 'reminder:snooze', id: a.id, minutes: +sn.dataset.snooze }); if (!host) { const n = notes.find(x => x.id === a.id); if (n) { n.remind = new Date(Date.now() + sn.dataset.snooze * 60e3).toISOString(); n.fired = false; saveNotes(); } } alarms.shift(); showAlarm(); renderNotes(true); toast(`Snoozed ${sn.dataset.snooze} min`); }
    if (e.target.closest('#alDone')) { send({ type: 'reminder:done', id: a.id }); alarms.shift(); showAlarm(); }
  };
  if (!host) setInterval(() => {                         // browser preview: ring due reminders here (no sound)
    const now = Date.now();
    notes.forEach(n => { if (n.remind && !n.fired && new Date(n.remind) <= now) { n.fired = true; alarms.push(n); showAlarm(); saveNotes(); renderNotes(true); } });
  }, 5000);

  function launch(el) {
    const k = el.dataset.kind, name = el.dataset.name || '';
    send({ type: 'launch', kind: k, id: el.dataset.id, url: el.dataset.url, path: el.dataset.path, profile: el.dataset.profile || D.profiles[0]?.dir });
    if (k === 'event') return;
    toast(k === 'site' ? `Opening ${name} · ${D.profiles.find(p => p.dir === el.dataset.profile)?.name || ''}` : `Opening ${name}`);
  }

  /* ---- the ▾ profile picker on website tiles ---- */
  const dd = document.createElement('div'); dd.className = 'dd-menu'; document.body.appendChild(dd);
  function closeDD() { dd.classList.remove('on'); }
  function openDD(btn) {
    const s = D.sites.concat(...Object.values(D.profileSites)).find(x => x.url === btn.dataset.dd); if (!s) return;
    const def = siteProfile(s);
    dd.innerHTML = `<div class="dd-h">OPEN ${attr(s.name.toUpperCase())} IN…</div>` + D.profiles.map(p =>
      `<div class="dd-row ${p === def ? 'def' : ''}" data-open="${attr(p.dir)}">${avatar(p)}<span>${attr(p.name)}</span>
        <button class="dd-pin" data-pin="${attr(p.dir)}" title="${p === def ? 'Default for this site' : 'Make default for this site'}">${p === def ? '★' : '☆'}</button></div>`).join('') +
      `<div class="dd-f">Click a profile to open once · ☆ to make it the default</div>`;
    dd.dataset.for = s.url;
    const r = btn.getBoundingClientRect();
    dd.classList.add('on');
    const w = dd.offsetWidth, h = dd.offsetHeight;
    dd.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
    dd.style.top = (r.bottom + h + 8 < innerHeight ? r.bottom + 4 : Math.max(8, r.top - h - 4)) + 'px';
    dd.onclick = e => {
      e.stopPropagation();
      const pin = e.target.closest('[data-pin]'), row = e.target.closest('[data-open]');
      if (pin) {
        store.siteProfile[s.url] = pin.dataset.pin; save(); renderLaunchers();
        const nb = $(`.t-dd[data-dd="${CSS.escape(s.url)}"]`); if (nb) openDD(nb);
        toast(`${s.name} now opens in ${D.profiles.find(p => p.dir === pin.dataset.pin)?.name}`); return;
      }
      if (row) { const p = D.profiles.find(x => x.dir === row.dataset.open); send({ type: 'launch', kind: 'site', url: s.url, profile: p.dir }); toast(`Opening ${s.name} · ${p.name}`); closeDD(); }
    };
  }

  /* ---- one click handler for the whole page (capture phase, so it runs first) ---- */
  document.addEventListener('click', e => {
    const t = e.target;
    if (t.closest('.t-dd')) {
      e.stopPropagation();
      if (document.body.classList.contains('editing')) return;
      const b = t.closest('.t-dd');
      dd.classList.contains('on') && dd.dataset.for === b.dataset.dd ? closeDD() : openDD(b);
      return;
    }
    if (!t.closest('.dd-menu')) closeDD();
    const ra = t.closest('[data-rm-app]'), rs = t.closest('[data-rm-site]'), rf = t.closest('[data-rm-folder]');
    if (ra || rs || rf) {
      e.stopPropagation(); e.preventDefault();
      if (ra) { D.apps = D.apps.filter(a => a.name !== ra.dataset.rmApp); D.dock = D.apps.slice(0, 5); send({ type: 'apps:remove', name: ra.dataset.rmApp }); toast(`Removed ${ra.dataset.rmApp}`); renderLaunchers(); }
      if (rs) { D.sites = D.sites.filter(s => s.url !== rs.dataset.rmSite); send({ type: 'sites:remove', url: rs.dataset.rmSite }); toast('Site removed'); renderLaunchers(); }
      if (rf) { D.folders = D.folders.filter(f => f.path !== rf.dataset.rmFolder); send({ type: 'folders:remove', path: rf.dataset.rmFolder }); toast('Folder removed'); renderFolders(); }
      return;
    }
    if (t.closest('#appAdd')) { e.stopPropagation(); openPicker(); return; }
    if (t.closest('#dkStart')) { e.stopPropagation(); tbCmd('start'); return; }
    if (t.closest('#dkDesk')) { e.stopPropagation(); tbCmd('desktop'); return; }
    if (t.closest('[data-tray]')) { e.stopPropagation(); tbCmd('tray-click', { name: t.closest('[data-tray]').dataset.tray }); return; }
    if (t.closest('#dkFiles')) { e.stopPropagation(); openFiles(!$('#filesPage').classList.contains('on')); return; }
    if (t.closest('#dkSearch')) { e.stopPropagation(); openPal(true); return; }
    if (t.closest('#dkGem')) { e.stopPropagation(); gemToggle(); return; }
    if (t.closest('[data-webcast]')) { e.stopPropagation(); send({ type: 'launch', kind: 'webcast', id: t.closest('[data-webcast]').dataset.webcast }); toast('Opening the webcast'); return; }
    if (t.closest('[data-layout]')) { store.layout = t.closest('[data-layout]').dataset.layout; save(); applyLayout(); toast(`Layout · ${store.layout}`); return; }
  }, true);

  // ordinary clicks on launchable things (bubble phase)
  document.addEventListener('click', e => {
    if (document.body.classList.contains('editing')) return;
    const l = e.target.closest('[data-kind]');
    if (l) launch(l);
  });

  /* ---- drag a tile onto another to move it (apps, sites, folders) ---- */
  let dragEl = null;
  document.addEventListener('dragstart', e => {
    const t = e.target.closest && e.target.closest('.tile[data-sort]');
    if (!t || document.body.classList.contains('editing')) { e.preventDefault(); return; }
    dragEl = t; t.classList.add('drag-src');
    e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', '');
  });
  const clearDrop = () => $$('.drop-before, .drop-after').forEach(x => x.classList.remove('drop-before', 'drop-after'));
  document.addEventListener('dragover', e => {
    if (!dragEl) return;
    const t = e.target.closest && e.target.closest('.tile[data-sort]');
    clearDrop();
    if (!t || t === dragEl || t.parentElement !== dragEl.parentElement) return;
    e.preventDefault();
    const r = t.getBoundingClientRect();
    t.classList.add(e.clientX < r.left + r.width / 2 ? 'drop-before' : 'drop-after');
  });
  document.addEventListener('drop', e => {
    if (!dragEl) return;
    const t = $('.drop-before, .drop-after');
    if (!t) return;
    e.preventDefault();
    t.classList.contains('drop-before') ? t.before(dragEl) : t.after(dragEl);
    const box = dragEl.parentElement.id;
    const order = [...dragEl.parentElement.querySelectorAll('.tile[data-sort]')].map(x => x.dataset.sort);
    if (box === 'apps') { D.apps = order.map(n => D.apps.find(a => a.name === n)).filter(Boolean); D.dock = D.apps.slice(0, 5); send({ type: 'apps:order', names: order }); renderLaunchers(); }
    else if (box === 'sites') { D.sites = order.map(u => D.sites.find(s => s.url === u)).filter(Boolean); send({ type: 'sites:order', urls: order }); renderLaunchers(); }
    else if (box === 'folders') { D.folders = order.map(p => D.folders.find(f => (f.path || f.name) === p)).filter(Boolean); send({ type: 'folders:order', paths: order }); renderFolders(); }
  });
  document.addEventListener('dragend', () => { if (dragEl) dragEl.classList.remove('drag-src'); dragEl = null; clearDrop(); });

  /* ---- + SITE ---- */
  let pendingSiteProfile = null;
  $('#siteAdd').onclick = () => { const f = $('#siteForm'); f.classList.toggle('on'); if (f.classList.contains('on')) { $('#siteProf').value = D.profiles[0]?.dir || ''; $('#siteUrl').focus(); } };
  $('#siteCancel').onclick = () => $('#siteForm').classList.remove('on');
  $('#siteForm').onsubmit = e => {
    e.preventDefault();
    let url = $('#siteUrl').value.trim(); if (!url) return;
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    pendingSiteProfile = $('#siteProf').value;
    if (host) send({ type: 'sites:add', url, name: $('#siteName').value.trim() });
    else { try { const u = new URL(url); D.sites.push({ name: $('#siteName').value.trim() || u.hostname.replace(/^www\./, '').split('.')[0], url: u.href, icon: '' }); store.siteProfile[u.href] = pendingSiteProfile; save(); renderLaunchers(); } catch { } }
    $('#siteUrl').value = ''; $('#siteName').value = ''; $('#siteForm').classList.remove('on');
    toast('Site added');
  };

  /* ---- + Add app ---- */
  let allApps = host ? null : ['Claude', 'ChatGPT', 'LocalSend', 'Wispr Flow', 'Spotify', 'Discord', 'Steam', 'Notion', 'Obsidian', 'Figma', 'Zoom', 'Slack'].map(name => ({ name, id: name }));
  function renderPicker() {
    const q = $('#appQ').value.trim().toLowerCase(), have = new Set(D.apps.map(a => a.name));
    if (!allApps) { $('#appList').innerHTML = '<div class="faint">Loading your apps…</div>'; return; }
    $('#appList').innerHTML = allApps.filter(a => !q || a.name.toLowerCase().includes(q)).slice(0, 120).map(a =>
      `<div class="tile ${have.has(a.name) ? 'have' : ''}" data-add-app="${attr(a.name)}"><span class="ic ${a.icon ? 'img' : ''}">${appIcon(a)}</span><span class="nm">${attr(a.name)}</span></div>`).join('') || '<div class="faint">No matches</div>';
  }
  function openPicker() { $('#appWrap').classList.add('on'); $('#appQ').value = ''; renderPicker(); send({ type: 'apps:all' }); setTimeout(() => $('#appQ').focus(), 30); }
  $('#appQ').oninput = renderPicker;
  $('#appList').onclick = e => {
    const t = e.target.closest('[data-add-app]'); if (!t) return;
    const a = allApps.find(x => x.name === t.dataset.addApp); if (!a) return;
    D.apps.push(a); D.dock = D.apps.slice(0, 5); send({ type: 'apps:add', name: a.name }); renderLaunchers(); renderPicker(); toast(`Added ${a.name}`);
  };
  $('#appClose').onclick = () => $('#appWrap').classList.remove('on');
  $('#appWrap').onclick = e => { if (e.target.id === 'appWrap') $('#appWrap').classList.remove('on'); };

  /* ================= CALENDAR ================= */
  const monday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; };
  function sampleEvents() {   // browser preview only
    const m = monday();
    const ev = [[0, 9, 1.5, 'Calculus', 'Room 204'], [1, 13, 1, 'Gym', ''], [1, 16, 1.5, 'Study group', 'Library'], [2, 10, 2, 'Bio lab', 'Bio 3'], [2, 10.5, .5, 'Quick sync', ''],
      [3, 9, 1.5, 'Calculus', 'Room 204'], [3, 15, 1, 'Dentist', ''], [4, 12, .25, '15 Minute Meeting', ''], [5, 11, 3, 'Launch watch party', 'Online'], [6, 18, 1.5, 'Call home', '']];
    const cols = ['#7986cb', '#33b679', '#f6bf26', '#e67c73'];
    return ev.map(([d, h, len, title, location], i) => {
      const s = new Date(m.getTime() + d * DAY + h * 36e5);
      return { id: 's' + i, title, location, start: s, end: new Date(s.getTime() + len * 36e5), allDay: false, color: cols[i % 4] };
    });
  }
  const events = () => D.cal.state === 'sample' ? sampleEvents()
    : (D.cal.events || []).map(e => ({ ...e, start: e.allDay ? new Date(e.start + 'T00:00') : new Date(e.start), end: e.allDay ? new Date(e.end + 'T00:00') : new Date(e.end) }));

  function renderCalBar() {
    const c = D.cal, bar = $('#calBar');
    let html = '';
    if (c.state === 'unconfigured') html = `<span>Google Calendar isn't set up yet.</span><button class="pri" id="calSetup">Show me how</button>`;
    else if (c.state === 'disconnected' || c.state === 'error') html = `<span>${c.state === 'error' ? attr(c.message || 'Sign-in failed') : 'Google Calendar not connected'}</span><button class="pri" id="calConnect">Connect</button>`;
    else if (c.state === 'connecting') html = `<span>${attr(c.message || 'Finish signing in in your browser…')}</span>`;
    else if (c.state === 'loading') html = '<span class="faint">Loading calendar…</span>';
    else if (c.state === 'connected' && c.message) html = `<span class="faint">Couldn't refresh: ${attr(c.message)}. Retrying…</span>`;
    bar.innerHTML = html; bar.style.display = html ? '' : 'none';
    const s1 = $('#calSetup'); if (s1) s1.onclick = () => send({ type: 'cal:setup' });
    const s2 = $('#calConnect'); if (s2) s2.onclick = () => send({ type: 'cal:connect' });
    $('#drCal').innerHTML = c.state === 'connected' ? `<span>Connected</span><button id="calDisc">Disconnect</button>`
      : c.state === 'sample' ? '<span>Sample events (browser preview)</span>' : `<span>${attr(c.state)}</span>`;
    const s3 = $('#calDisc'); if (s3) s3.onclick = () => send({ type: 'cal:disconnect' });
  }
  $('#calAdd').onclick = () => {
    if (D.cal.state !== 'connected') { toast(D.cal.state === 'sample' ? 'Available in the desktop app' : 'Connect Google Calendar first'); return; }
    const bar = $('#calBar');
    bar.innerHTML = `<form id="calForm" style="display:flex;gap:8px;flex:1"><input id="calIn" placeholder="e.g. Lunch with Sam Friday 1pm" autocomplete="off"><button class="pri">Add</button></form>`;
    bar.style.display = '';
    const inp = $('#calIn'); inp.focus();
    $('#calForm').onsubmit = e => { e.preventDefault(); if (inp.value.trim()) { send({ type: 'cal:add', text: inp.value }); toast('Adding to Google Calendar…'); } renderCalBar(); };
    inp.onkeydown = e => { if (e.key === 'Escape') renderCalBar(); };
  };

  function buildWeek() {
    const m = monday();
    const days = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
    const n = new Date(), todayIdx = Math.floor((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - m) / DAY);
    const evs = events().filter(e => e.end > m && e.start < new Date(m.getTime() + 7 * DAY));
    // fit the visible hours to this week's events (at least 8a–6p)
    const timed = evs.filter(e => !e.allDay);
    const hrs = d => d.getHours() + d.getMinutes() / 60;
    // always include the current time so the "now" line is visible, early morning or late night
    const nowHr = hrs(n);
    const H0 = Math.max(0, Math.min(8, Math.floor(nowHr), ...timed.map(e => Math.floor(hrs(e.start)))));
    const H1 = Math.min(24, Math.max(18, Math.ceil(nowHr + .01), ...timed.map(e => Math.ceil(e.end.getDate() !== e.start.getDate() ? 24 : hrs(e.end)))));
    const span = H1 - H0, step = span > 12 ? 3 : 2;
    let html = '<div></div>';
    for (let i = 0; i < 7; i++) {
      const d = new Date(m.getTime() + i * DAY);
      const allDay = evs.filter(e => e.allDay && e.start <= d && e.end > d);
      html += `<div class="dh ${i === todayIdx ? 'today' : ''}" style="grid-row:1;grid-column:${i + 2}">${days[i]}<b>${d.getDate()}</b>${allDay.map(e => `<em class="ad" style="--c:${attr(e.color)}" data-kind="event" data-id="${attr(e.id)}" title="${attr(e.title)}">${attr(e.title)}</em>`).join('')}</div>`;
    }
    const lab = h => `${h % 12 || 12}${h < 12 || h === 24 ? 'a' : 'p'}`;
    const marks = []; for (let h = Math.ceil(H0 / step) * step; h < H1; h += step) if (h > H0) marks.push(h);
    html += '<div class="hours">' + marks.map(h => `<span style="top:${(h - H0) / span * 100}%">${lab(h)}</span>`).join('') + '</div>';
    for (let i = 0; i < 7; i++) {
      const d0 = new Date(m.getTime() + i * DAY), d1 = new Date(d0.getTime() + DAY);
      const list = evs.filter(e => !e.allDay && e.start < d1 && e.end > d0).sort((a, b) => a.start - b.start || b.end - a.end);
      // only events that truly overlap share the width: clusters of overlapping events, lanes within each
      const clusters = []; let cl = [], clEnd = 0;
      list.forEach(e => { if (cl.length && e.start >= clEnd) { clusters.push(cl); cl = []; clEnd = 0; } cl.push(e); clEnd = Math.max(clEnd, +e.end); });
      if (cl.length) clusters.push(cl);
      clusters.forEach(c => { const lanes = []; c.forEach(e => { let l = lanes.findIndex(end => end <= e.start); if (l < 0) { l = lanes.length; lanes.push(0); } lanes[l] = e.end; e.lane = l; }); c.forEach(e => e.nl = lanes.length); });
      let inner = list.map(e => {
        const nl = e.nl || 1;
        const sh = Math.max(H0, (Math.max(e.start, d0) - d0) / 36e5), eh = Math.min(H1, (Math.min(e.end, d1) - d0) / 36e5);
        if (eh <= H0 || sh >= H1) return '';
        return `<div class="evt" data-kind="event" data-id="${attr(e.id)}" data-name="${attr(e.title)}" style="--c:${attr(e.color || 'var(--accent)')};top:calc(${(sh - H0) / span * 100}% + 1px);height:max(calc(${(eh - sh) / span * 100}% - 2px), 18px);left:calc(${e.lane / nl * 100}% + 2px);width:calc(${100 / nl}% - 4px)" title="${attr(e.title)} · ${t12(e.start)}–${t12(e.end)}${e.location ? ' · ' + attr(e.location) : ''}"><span class="et">${attr(e.title)}</span><small>${t12(e.start)}<span class="lc">${e.location ? ' · ' + attr(e.location) : ''}</span></small></div>`;
      }).join('');
      const nh = n.getHours() + n.getMinutes() / 60;
      if (i === todayIdx && nh >= H0 && nh <= H1) inner += `<div class="now-line" style="top:${(nh - H0) / span * 100}%"></div>`;
      html += `<div class="col ${i === todayIdx ? 'today' : ''}" style="grid-row:2;grid-column:${i + 2};background-size:100% calc(100% / ${span / step}); background-position: 0 ${((Math.ceil(H0 / step) * step - H0) / span * 100).toFixed(2)}%">${inner}</div>`;
    }
    // the current time as a line across the whole week, labelled in the hour column
    const nowH = n.getHours() + n.getMinutes() / 60;
    if (todayIdx >= 0 && todayIdx < 7 && nowH >= H0 && nowH <= H1)
      html += `<div class="now-row"><div class="now-wide" style="top:${((nowH - H0) / span * 100).toFixed(3)}%"><b>${t12(n)}</b></div></div>`;
    $('#week').innerHTML = html;
    // fit each event's text to its real size: one line when short, clamp the title when tall
    requestAnimationFrame(() => $$('#week .evt').forEach(el => {
      const h = el.offsetHeight;
      el.classList.toggle('short', h < 36);
      el.style.setProperty('--lc', Math.max(1, Math.floor((h - 18) / 14)));
    }));
    const today = evs.filter(e => e.start < new Date(m.getTime() + (todayIdx + 1) * DAY) && e.end > new Date(m.getTime() + todayIdx * DAY)).length;
    $('#sumCal').textContent = `${today} event${today === 1 ? '' : 's'} today`;
  }

  function nextUp(n) {
    const list = events().filter(e => !e.allDay && e.end > n).sort((a, b) => a.start - b.start);
    const cur = $('#nCur');
    if (!list.length) {
      $('#nIn').textContent = D.cal.state === 'connected' ? 'CLEAR' : '—'; $('#nAt').textContent = '';
      $('#nTitle').textContent = D.cal.state === 'connected' ? 'Nothing scheduled' : D.cal.state === 'loading' ? 'Loading…' : 'Connect your calendar';
      $('#nWhere').textContent = D.cal.state === 'connected' ? '' : D.cal.state === 'loading' ? '' : 'Use the button in the calendar panel';
      $('#nBar').style.width = '0'; $('#nList').innerHTML = ''; delete cur.dataset.id;
      $('#sumNext').textContent = 'Nothing scheduled'; return;
    }
    const c = list[0], s = c.start, end = c.end, mins = Math.round((s - n) / 6e4);
    const when = mins <= 0 ? 'NOW' : mins < 60 ? `IN ${mins} MIN` : mins < 1440 ? `IN ${Math.floor(mins / 60)}H ${pad(mins % 60)}M` : s.toLocaleDateString('en-US', { weekday: 'long' }).toUpperCase();
    $('#nIn').textContent = when;
    $('#nAt').textContent = `${t12(s)} – ${t12(end)}`;
    $('#nTitle').textContent = c.title;
    $('#nWhere').textContent = c.location || '';
    cur.dataset.id = c.id;
    $('#nBar').style.width = mins <= 0 ? `${Math.min(100, (n - s) / (end - s) * 100)}%` : `${Math.max(4, 100 - Math.min(100, mins / 120 * 100))}%`;
    const today = new Date(n.getFullYear(), n.getMonth(), n.getDate());
    const dayLabel = d => { const k = Math.floor((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - today) / DAY); return k === 0 ? 'Today' : k === 1 ? 'Tomorrow' : d.toLocaleDateString('en-US', { weekday: 'short' }); };
    $('#nList').innerHTML = list.slice(1, 9).map(o => `<li data-kind="event" data-id="${attr(o.id)}" style="--c:${attr(o.color || 'var(--accent)')}"><i></i><span class="nl-t">${attr(o.title)}</span><span class="nl-d">${dayLabel(o.start)} ${t12(o.start)}</span></li>`).join('');
    $('#sumNext').textContent = `${c.title} · ${when.toLowerCase()}`;
  }

  /* ================= LAUNCH (small corner countdown + launch-day view) ================= */
  const sampleLaunch = { id: 'sample', mission: 'Flight Test', rocket: 'Starship', provider: 'SpaceX', net: new Date(Date.now() + (2 * 86400 + 14 * 3600 + 27 * 60) * 1000).toISOString(), status: 'Go', location: 'Starbase, TX, USA', webcast: false };
  const launches = () => D.launches.length ? D.launches : host ? [] : [sampleLaunch];
  function nextLaunch() { const now = Date.now(); return launches().find(l => new Date(l.net).getTime() > now - 30 * 60e3); }
  function renderLaunch() {
    const L = nextLaunch();
    $('#lmini').style.display = L ? '' : 'none';
    if (!L) return;
    $('#lmN').textContent = `${L.mission} · ${L.rocket.replace(/ Block \d+/i, '')}`;
    $('#lmini').title = `${L.provider} · ${L.mission} · ${L.rocket} · ${L.location || ''} · click for launch-day view`;
    $('#ldmM').textContent = `${L.mission} · ${L.rocket} · ${L.location || ''}`.toUpperCase();
    $('#ldmWatch').style.display = L.webcast ? '' : 'none';
    $('#ldmWatch').dataset.id = L.id;
  }
  const ldm = on => {
    const was = document.body.classList.contains('ldm-on');
    const v = on ?? !was;
    document.body.classList.toggle('ldm-on', v);
    if (!v && was) { const L = nextLaunch(); if (L) { store.ldmSeen = L.id; save(); } }
  };
  $('#lmini').onclick = () => ldm(true);
  $('#ldmClose').onclick = () => ldm(false);
  $('#ldmWatch').onclick = () => { send({ type: 'launch', kind: 'webcast', id: $('#ldmWatch').dataset.id }); toast('Opening the webcast'); };

  /* ================= CLOCK + COUNTDOWN (1 Hz) ================= */
  let lastMinute = -1;
  function tick() {
    const n = new Date();
    $('#hm').textContent = `${n.getHours() % 12 || 12}:${pad(n.getMinutes())}`;
    $('#date').textContent = n.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
    const L = nextLaunch();
    if (L) {
      const diff = Math.floor((new Date(L.net) - n) / 1000), s = Math.abs(diff), plus = diff < 0;
      const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), mi = Math.floor(s % 3600 / 60), sec = s % 60;
      $('#lmT').textContent = `${plus ? 'T+' : 'T−'} ${d ? d + 'd ' : ''}${pad(h)}:${pad(mi)}:${pad(sec)}`;
      $('#ldmT').textContent = `${plus ? 'T+' : 'T−'}${d ? pad(d) + ':' : ''}${pad(h)}:${pad(mi)}:${pad(sec)}`;
      $('#lmini').classList.toggle('soon', diff < 3600 && diff > -600);
      const prog = Math.min(1, Math.max(0, (3600 - diff) / 4200));                   // T−60 min → T+10 min
      $('#ldmRail').style.width = (prog * 100).toFixed(1) + '%';
      const at = [-3600, -2400, -600, 0, 70, 540];
      $$('#ldmPh span').forEach((sp, i) => { sp.className = -diff >= at[i] ? 'ok' : (i && -diff >= at[i - 1] ? 'now' : ''); });
      if (diff < 3600 && diff > -600 && (L.status || '').toLowerCase() === 'go' && store.ldmSeen !== L.id && !document.body.classList.contains('ldm-on')) ldm(true);
    }
    if (n.getMinutes() !== lastMinute) { lastMinute = n.getMinutes(); nextUp(n); buildWeek(); renderLaunch(); }
  }

  /* ================= WEATHER (Open-Meteo, no key) ================= */
  const WMO = { 0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Rime fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle',
    61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Showers', 81: 'Showers', 82: 'Heavy showers',
    85: 'Snow showers', 86: 'Snow showers', 95: 'Thunderstorm', 96: 'Thunderstorm, hail', 99: 'Thunderstorm, hail' };
  const fahrenheit = () => store.units ? store.units === 'F' : /-(US|LR|MM)$/i.test(navigator.language);
  const SUN = '<circle cx="12" cy="12" r="4.2" fill="#ffd166" stroke="none"/><g stroke="#ffd166" stroke-width="1.8" stroke-linecap="round"><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></g>';
  const MOON = '<path d="M15.5 3.5a8.5 8.5 0 1 0 5 13.5 7 7 0 0 1-5-13.5z" fill="#cfe0ff" stroke="none"/>';
  const CLOUD = (y = 0, c = '#e9eef5') => `<path transform="translate(0 ${y})" d="M7 18.5h10.2a4.3 4.3 0 0 0 .4-8.6A6 6 0 0 0 6.1 11.6 3.5 3.5 0 0 0 7 18.5z" fill="${c}" stroke="none"/>`;
  const DROPS = '<g stroke="#5fb4ff" stroke-width="1.9" stroke-linecap="round"><path d="M8.5 19.5l-1 2.3M12.5 19.5l-1 2.3M16.5 19.5l-1 2.3"/></g>';
  const FLAKES = '<g fill="#fff" stroke="none"><circle cx="8" cy="21" r="1.1"/><circle cx="12" cy="22" r="1.1"/><circle cx="16" cy="21" r="1.1"/></g>';
  const BOLT = '<path d="M12.5 17l-2.5 4h2.2l-1 3.2 3.6-4.6h-2.3l1.4-2.6z" fill="#ffd166" stroke="none"/>';
  function wxIcon(code, day = true) {
    const sky = day ? SUN : MOON;
    let body;
    if (code === 0) body = sky;
    else if (code <= 2) body = `<g transform="translate(-3 -3) scale(.85)">${sky}</g>${CLOUD(1)}`;
    else if (code === 3) body = CLOUD(0, '#c9d2de');
    else if (code === 45 || code === 48) body = `${CLOUD(-2, '#c9d2de')}<g stroke="#c9d2de" stroke-width="1.6" stroke-linecap="round"><path d="M5 20h14M7 22.5h10"/></g>`;
    else if (code >= 95) body = CLOUD(-3, '#9aa6b5') + BOLT;
    else if ((code >= 71 && code <= 77) || code === 85 || code === 86) body = CLOUD(-3) + FLAKES;
    else body = CLOUD(-3, '#b8c4d4') + DROPS;
    return `<svg class="wxi" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  }
  const isWet = c => (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95;
  async function loadWeather() {
    const loc = store.wx;
    $('#wxSetup').style.display = loc ? 'none' : '';
    $('#wxSugg').style.display = loc ? 'none' : '';
    $('#wxNow').style.display = loc ? '' : 'none'; $('#wxDays').style.display = loc ? '' : 'none';
    $('#wxMeta').textContent = loc ? `${loc.name.toUpperCase()} · CHANGE` : 'SET LOCATION';
    if (!loc) { $('#sumWx').textContent = 'Set your city'; return; }
    try {
      const F = fahrenheit();
      const u = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m,is_day&hourly=precipitation_probability,weather_code&forecast_hours=12&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=6${F ? '&temperature_unit=fahrenheit&wind_speed_unit=mph' : ''}`;
      const j = await (await fetch(u)).json();
      const c = j.current, dd = j.daily, hh = j.hourly;
      $('#wxT').textContent = Math.round(c.temperature_2m) + '°';
      $('#wxIcon').innerHTML = wxIcon(c.weather_code, !!c.is_day);
      let rain = '';
      if (isWet(c.weather_code)) rain = `<b class="wet">Raining now</b>`;
      else if (hh) {
        const pr = hh.precipitation_probability;
        const i = pr.findIndex(p => p >= 50);                       // "likely" means at least a 50% chance
        const mx = Math.max(...pr);
        if (i >= 0) { const t = new Date(hh.time[i]); rain = `<b class="wet">Rain likely ~${t12(t)}</b> (${pr[i]}%)`; }
        else if (mx >= 25) { const t = new Date(hh.time[pr.indexOf(mx)]); rain = `Chance of rain ~${t12(t)} (${mx}%)`; }
        else rain = 'No rain next 12h';
      }
      $('#wxC').innerHTML = `${attr(WMO[c.weather_code] || '—')}<span class="wx-rain">${rain}</span>`;
      $('#wxS').textContent = `H ${Math.round(dd.temperature_2m_max[0])}°  L ${Math.round(dd.temperature_2m_min[0])}°  ·  ${Math.round(c.wind_speed_10m)} ${F ? 'mph' : 'km/h'}`;
      $('#wxS').title = `Wind ${Math.round(c.wind_speed_10m)} ${F ? 'mph' : 'km/h'} · humidity ${c.relative_humidity_2m}%`;
      $('#wxDays').innerHTML = dd.time.slice(1, 6).map((t, k) => {
        const i = k + 1, p = (dd.precipitation_probability_max && dd.precipitation_probability_max[i]) || 0;
        return `<div title="${attr(WMO[dd.weather_code[i]] || '')}${p ? ` · ${p}% chance of rain` : ''}"><span>${new Date(t + 'T12:00').toLocaleDateString('en-US', { weekday: 'short' })}</span><span class="wd-ic">${wxIcon(dd.weather_code[i])}${p >= 20 ? `<em class="${p >= 50 ? 'wet' : ''}">${p}%</em>` : ''}</span><span class="wd-t"><b>${Math.round(dd.temperature_2m_max[i])}°</b><i>${Math.round(dd.temperature_2m_min[i])}°</i></span></div>`;
      }).join('');
      $('#sumWx').textContent = `${Math.round(c.temperature_2m)}° · ${WMO[c.weather_code] || ''}`;
    } catch { $('#wxC').textContent = 'Weather unavailable right now'; }
  }
  $('#wxSetup').onsubmit = async e => {
    e.preventDefault();
    const raw = $('#wxCity').value.trim(); if (!raw) return;
    const [city, ...rest] = raw.split(',').map(s => s.trim());
    const hint = rest.join(' ').toLowerCase();
    $('#wxSugg').innerHTML = '<span class="faint" style="font-size:12px">Searching…</span>';
    try {
      const j = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=8&language=en`)).json();
      let res = j.results || [];
      if (hint) { const ranked = res.filter(r => [r.admin1, r.country, r.country_code].some(x => x && (x.toLowerCase().includes(hint) || hint.includes(x.toLowerCase())))); if (ranked.length) res = ranked; }
      if (!res.length) { $('#wxSugg').innerHTML = '<span class="faint" style="font-size:12px">No match. Try just the city name.</span>'; return; }
      $('#wxSugg').innerHTML = res.slice(0, 4).map((r, i) => `<button type="button" data-i="${i}">${attr(r.name)} <span>${attr([r.admin1, r.country].filter(Boolean).join(', '))}</span></button>`).join('');
      $$('#wxSugg button').forEach(b => b.onclick = () => {
        const r = res[+b.dataset.i];
        store.wx = { name: r.name, lat: +r.latitude.toFixed(3), lon: +r.longitude.toFixed(3) }; save();
        $('#wxSugg').innerHTML = ''; $('#wxCity').value = ''; loadWeather();
      });
    } catch { $('#wxSugg').innerHTML = '<span class="faint" style="font-size:12px">Couldn\'t reach the weather service.</span>'; }
  };
  $('#wxMeta').onclick = () => { if (store.wx) { delete store.wx; save(); } loadWeather(); setTimeout(() => $('#wxCity').focus(), 50); };
  $('#wxT').onclick = () => { store.units = fahrenheit() ? 'C' : 'F'; save(); loadWeather(); };

  /* ================= BERKELEY DINING =================
     Today's Cal Dining menus. dining.berkeley.edu has no API and doesn't let other sites read its pages, but its
     WordPress REST API does, and it returns the Menus page with today's menu already rendered in it (today only). */
  const DN_URL = 'https://dining.berkeley.edu/wp-json/wp/v2/pages?slug=menus&_fields=content';
  const DN_SITE = 'https://dining.berkeley.edu/menus/';
  const DN_HALLS = ['Crossroads', 'Cafe 3', 'Foothill', 'Clark Kerr Campus'];   // the site's location keys
  let DN = { locs: [], day: '', err: '' }, dnMeal = null;
  const dnMin = s => { const m = /(\d{1,2})(?::(\d{2}))?\s*([ap])/i.exec(s || ''); return m ? (m[1] % 12 + (m[3].toLowerCase() === 'p' ? 12 : 0)) * 60 + +(m[2] || 0) : null; };
  const dnAt = min => { const d = new Date(); d.setHours(Math.floor(min / 60), min % 60, 0, 0); return d; };
  function dnParse(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return [...doc.querySelectorAll('li.location-name')].map(li => {
      const key = li.className.trim().split(/\s+/).slice(1, -1).join(' ');            // "location-name Cafe 3 20261203"
      const times = [...li.querySelectorAll('.times span')].map(s => s.textContent.trim()).filter(t => t.includes('-'));
      const periods = [...li.querySelectorAll('li.preiod-name')].map(p => ({            // (sic) the site's spelling
        name: ((p.querySelector(':scope > span') || {}).firstChild?.textContent || '').trim().replace(/^(fall|spring|summer|winter)\s*-\s*/i, ''),
        cats: [...p.querySelectorAll('.cat-name')].map(c => ({
          name: c.querySelector(':scope > span')?.textContent.trim() || '',
          items: [...c.querySelectorAll('li.recip')].map(r => ({
            name: r.querySelector(':scope > span')?.textContent.trim() || '',
            tags: [...r.querySelectorAll('img[alt]')].map(i => i.alt).filter(a => a !== 'co2') })).filter(x => x.name) })),
      }));
      if (times.length === periods.length) periods.forEach((p, i) => { p.time = times[i]; const [a, b] = times[i].split('-'); p.from = dnMin(a); p.to = dnMin(b); });
      return { key, name: li.querySelector('.cafe-title')?.textContent.trim() || key, periods };
    });
  }
  function dnStatus(l) {
    const now = new Date(), m = now.getHours() * 60 + now.getMinutes();
    const cur = l.periods.find(p => p.from != null && p.to != null && p.from <= m && m < p.to);
    if (cur) return { open: true, per: cur, text: `${cur.name} till ${t12(dnAt(cur.to))}` };
    const nx = l.periods.find(p => p.from != null && p.from > m);
    if (nx) return { open: false, per: nx, text: `${nx.name} at ${t12(dnAt(nx.from))}` };
    return { open: false, per: null, text: l.periods.length ? 'Closed for today' : 'No menu today' };
  }
  async function loadDining() {
    try {
      const j = await (await fetch(DN_URL, { cache: 'no-store' })).json();
      DN = { locs: dnParse((j[0] && j[0].content && j[0].content.rendered) || ''), day: new Date().toDateString(), err: '' };
    } catch { DN.err = 'Couldn\'t reach Cal Dining right now'; }
    renderDining();
  }
  function renderDining() {
    const dn = store.dining || {};
    const halls = DN_HALLS.map(k => DN.locs.find(l => l.key === k)).filter(Boolean);
    const others = DN.locs.filter(l => !DN_HALLS.includes(l.key) && l.periods.some(p => p.cats.some(c => c.items.length > 1)));
    const loc = DN.locs.find(l => l.key === dn.hall) || halls.find(l => dnStatus(l).open) || halls[0] || DN.locs[0];
    if (!loc) {
      $('#dnBar').innerHTML = '';
      $('#dnList').innerHTML = `<span class="faint">${attr(DN.err || (DN.day ? 'No menus are posted for today.' : 'Loading today\'s menus…'))}</span>`;
      $('#sumDining').textContent = DN.err ? 'Unavailable' : 'No menus today'; return;
    }
    const st = dnStatus(loc);
    const per = loc.periods.find(p => p.name === dnMeal) || st.per || loc.periods[loc.periods.length - 1];
    const diet = dn.diet || 'All';
    const chip = l => { const s = dnStatus(l); return `<button class="dn-hall${l === loc ? ' on' : ''}" data-dnh="${attr(l.key)}" title="${attr(s.text)}"><i class="${s.open ? 'open' : ''}"></i>${attr(l.name)}</button>`; };
    $('#dnBar').innerHTML =
      `<div class="dn-row">${halls.map(chip).join('')}` +
      (others.length ? `<select class="dn-more" id="dnMore" title="Cafés"><option value="">More…</option>${others.map(l => `<option value="${attr(l.key)}"${l === loc ? ' selected' : ''}>${attr(l.name)}</option>`).join('')}</select>` : '') + `</div>` +
      `<div class="dn-row"><span class="dn-st${st.open ? ' open' : ''}">${st.open ? 'OPEN · ' : ''}${attr(st.text)}</span>` +
      `<span class="dn-seg">${loc.periods.map(p => `<button class="${p === per ? 'on' : ''}" data-dnm="${attr(p.name)}" title="${attr(p.time || '')}">${attr(p.name)}</button>`).join('')}</span>` +
      `<span class="dn-seg">${['All', 'Veg', 'Vegan'].map(d => `<button class="${diet === d ? 'on' : ''}" data-dnd="${d}" title="${d === 'Veg' ? 'Vegetarian or vegan' : d === 'Vegan' ? 'Vegan only' : 'Everything'}">${d}</button>`).join('')}</span></div>`;
    const ok = it => diet === 'Vegan' ? it.tags.includes('Vegan Option') : diet === 'Veg' ? it.tags.some(t => t === 'Vegan Option' || t === 'Vegetarian Option') : true;
    const badge = t => t === 'Vegan Option' ? '<em class="vg">VG</em>' : t === 'Vegetarian Option' ? '<em class="vg">V</em>' : t === 'Halal' ? '<em class="h">H</em>' : '';
    const groups = ((per && per.cats) || []).map(c => ({ name: c.name, items: c.items.filter(ok) })).filter(c => c.items.length);
    $('#dnList').innerHTML = groups.length
      ? groups.map(c => `<div class="dn-cat"><b>${attr(c.name)}</b>${c.items.map(it => `<div class="dn-it" title="${attr(it.tags.join(' · '))}">${attr(it.name)}${it.tags.map(badge).join('')}</div>`).join('')}</div>`).join('')
      : `<span class="faint">${per ? 'Nothing matches this filter.' : 'No menu posted here today.'}</span>`;
    $('#sumDining').textContent = `${loc.name} · ${st.text}`;
  }
  $('#dnBar').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.dnh) { store.dining = { ...store.dining, hall: b.dataset.dnh }; dnMeal = null; save(); }
    else if (b.dataset.dnm) dnMeal = b.dataset.dnm;
    else if (b.dataset.dnd) { store.dining = { ...store.dining, diet: b.dataset.dnd }; save(); }
    renderDining();
  });
  $('#dnBar').addEventListener('change', e => {
    if (e.target.id === 'dnMore' && e.target.value) { store.dining = { ...store.dining, hall: e.target.value }; dnMeal = null; save(); renderDining(); }
  });
  $('#dnFull').onclick = () => {
    if (host) { send({ type: 'launch', kind: 'site', url: DN_SITE, profile: D.profiles[0]?.dir }); toast('Opening Cal Dining menus'); }
    else open(DN_SITE, '_blank');
  };

  /* ================= DECORATIVE MOTION (advances only when the globe draws a frame) ================= */
  const fxT0 = performance.now();
  addEventListener('globe:frame', () => {
    if (!window.Globe || Globe.mode !== 'anim') return;
    const t = (performance.now() - fxT0) / 1000 * (root.dataset.motion === 'calm' ? .35 : 1);
    const th = root.dataset.theme;
    if (th === 'glass') $$('.panel').forEach((p, i) => p.style.setProperty('--fx', (50 + 35 * Math.sin(t / 7 + i * 1.3)).toFixed(1) + '%'));
    if (th === 'fire') $('.fx-plume').style.setProperty('--pl', (.82 + .18 * Math.sin(t * 2.1) * Math.sin(t * .7)).toFixed(3));
  });

  /* ================= LAYOUT: edit mode, drag / resize, saved layouts ================= */
  const desk = $('#desk');
  const panels = $$('.panel');
  const W = el => el.dataset.w;
  const parseArea = el => { const mm = el.style.gridArea.match(/(\d+)\s*\/\s*(\d+)\s*\/\s*span\s*(\d+)\s*\/\s*span\s*(\d+)/); return mm ? mm.slice(1).map(Number) : [1, 1, 2, 3]; };
  const setArea = (el, [r, c, rs, cs]) => { el.style.gridArea = `${r} / ${c} / span ${rs} / span ${cs}`; };
  const DEFAULT = Object.fromEntries(panels.map(p => [W(p), parseArea(p)]));

  /* ---- monitors: the app opens one hub window per monitor, and each window shows its own choice of panels ----
     store.screens[id] = { hide: [panels], dock: bool, collapsed: [panels] }; id = 'main' or the monitor's size. */
  const PANEL_NAMES = { next: 'Next up', weather: 'Weather', calendar: 'This week', dining: 'Dining', chrome: 'Chrome', apps: 'Apps', notes: 'Notes' };
  const isMain = () => params.has('screen') ? params.get('screen') === 'main' : Math.abs(screen.availLeft || 0) < 300 && Math.abs(screen.availTop || 0) < 300;
  const screenId = () => isMain() ? 'main' : `${screen.width}x${screen.height}`;
  const screenCfg = id => {
    const c = (store.screens || {})[id] || {};
    return { hide: c.hide || (id === 'main' ? [] : ['dining', 'chrome', 'apps']), dock: c.dock !== false,
      collapsed: c.collapsed || (id === 'main' ? store.collapsed || [] : []) };
  };
  const setScreenCfg = (id, change) => { store.screens = { ...store.screens, [id]: { ...screenCfg(id), ...change } }; save(); };
  const tall = () => innerHeight > innerWidth * 1.1;
  const rows = () => tall() ? 22 : 11;
  // share `total` grid lines between items by weight; the last one takes the rounding
  function share(weights, total) {
    const sum = weights.reduce((a, b) => a + b, 0); let used = 0;
    return weights.map((w, i) => { const n = i === weights.length - 1 ? total - used : Math.max(1, Math.round(w / sum * total)); used += n; return n; });
  }
  // the standard arrangement for whichever panels are on: stacked rows on a tall monitor, columns on a wide one
  function arrange(on) {
    if (!tall() && on.length === panels.length) return DEFAULT;
    const out = {}, has = k => on.includes(k);
    if (tall()) {
      const rs = [[['next', 'weather'], 5], [['calendar'], 8], [['dining'], 5], [['chrome', 'apps'], 4], [['notes'], 4]].map(([k, w]) => [k.filter(has), w]).filter(r => r[0].length);
      let r = 1;
      share(rs.map(x => x[1]), 22).forEach((h, i) => { const ks = rs[i][0], w = 12 / ks.length; ks.forEach((k, j) => { out[k] = [r, 1 + j * w, h, w]; }); r += h; });
    } else {
      const cols = [[['next', 'weather'], 3], [['calendar', 'dining'], 6], [['chrome', 'apps', 'notes'], 3]].map(([k, w]) => [k.filter(has), w]).filter(c => c[0].length);
      let c = 1;
      share(cols.map(x => x[1]), 12).forEach((w, i) => { const ks = cols[i][0]; let r = 1; share(ks.map(k => DEFAULT[k][2]), 11).forEach((h, j) => { out[ks[j]] = [r, c, h, w]; r += h; }); c += w; });
    }
    return out;
  }
  const LAYOUTS = ['Main', 'School', 'Gaming'];
  // a hand-made arrangement is remembered per monitor size and per set of panels, so switching a panel off and on keeps it
  const screenKey = () => {
    const size = `${Math.round(innerWidth / 10) * 10}x${Math.round(innerHeight / 10) * 10}`, hide = screenCfg(screenId()).hide;
    return (tall() ? 'tall ' : '') + size + (hide.length ? ' -' + [...hide].sort().join('-') : '');
  };
  function applyLayout() {
    if (!LAYOUTS.includes(store.layout)) store.layout = 'Main';
    const saved = ((store.layouts || {})[store.layout] || {})[screenKey()] || {};
    const cfg = screenCfg(screenId()), std = arrange(panels.map(W).filter(k => !cfg.hide.includes(k)));
    root.classList.toggle('tall', tall());
    root.classList.toggle('no-dock', !cfg.dock);
    root.style.setProperty('--rows', rows());
    panels.forEach(p => {
      const k = W(p), off = cfg.hide.includes(k);
      p.classList.toggle('off', off); p.classList.toggle('collapsed', cfg.collapsed.includes(k));
      if (!off) setArea(p, saved[k] || std[k]);
    });
    renderMonitors();
    $$('[data-layout]').forEach(b => b.classList.toggle('on', b.dataset.layout === store.layout));
  }
  function saveLayout() {
    store.layouts = store.layouts || {};
    const L = store.layouts[store.layout] = store.layouts[store.layout] || {};
    L[screenKey()] = Object.fromEntries(panels.filter(p => !p.classList.contains('off')).map(p => [W(p), parseArea(p)])); save();
  }
  /* the Monitors section of the settings drawer. Every hub window reports its monitor every few seconds in localStorage
     (shared by the windows), so each one can list them all and change any of them. */
  let monSel = null, monSig = '';
  const beat = () => { const id = screenId(); localStorage.setItem('dh.screen.' + id, JSON.stringify({ id, w: screen.width, h: screen.height, ts: Date.now() })); };
  function monitors() {
    const list = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i); if (!k.startsWith('dh.screen.')) continue;
      try { const m = JSON.parse(localStorage.getItem(k)); if (Date.now() - m.ts < 20e3) list.push(m); } catch { }
    }
    return list.sort((a, b) => (b.id === 'main') - (a.id === 'main') || a.id.localeCompare(b.id));
  }
  function renderMonitors() {
    const list = monitors(), here = screenId();
    if (!list.some(m => m.id === monSel)) monSel = here;
    const c = screenCfg(monSel), sig = JSON.stringify([list.map(m => [m.id, m.w, m.h]), monSel, here, c]);
    if (sig === monSig) return; monSig = sig;
    $('#monTabs').innerHTML = list.map(m => `<button data-mon="${attr(m.id)}" class="${m.id === monSel ? 'on' : ''}">${m.id === 'main' ? 'Main' : m.h > m.w ? 'Vertical' : 'Second'}<small>${m.w}×${m.h}${m.id === here ? ' · this one' : ''}</small></button>`).join('');
    $('#monShow').innerHTML = Object.entries(PANEL_NAMES).map(([k, n]) => `<button data-mp="${k}" class="${c.hide.includes(k) ? '' : 'on'}">${n}</button>`).join('')
      + `<button data-mp="dock" class="${c.dock ? 'on' : ''}">Dock</button>`;
  }
  $('#monTabs').onclick = e => { const b = e.target.closest('[data-mon]'); if (b) { monSel = b.dataset.mon; renderMonitors(); } };
  $('#monShow').onclick = e => {
    const b = e.target.closest('[data-mp]'); if (!b) return;
    const k = b.dataset.mp, c = screenCfg(monSel);
    setScreenCfg(monSel, k === 'dock' ? { dock: !c.dock } : { hide: c.hide.includes(k) ? c.hide.filter(x => x !== k) : [...c.hide, k] });
    applyLayout(); buildWeek();
  };
  beat(); setInterval(() => { beat(); if ($('#drawer').classList.contains('open')) renderMonitors(); }, 5e3);
  // the dock wraps on a narrow monitor: leave it as much room as it really takes
  new ResizeObserver(() => root.style.setProperty('--dock-h', $('#dock').offsetHeight + 'px')).observe($('#dock'));
  const layoutButtons = () => LAYOUTS.map(n => `<button data-layout="${n}">${n}</button>`).join('');
  $('#drLayouts').innerHTML = layoutButtons(); $('#ebLayouts').innerHTML = layoutButtons();
  const editing = () => document.body.classList.contains('editing');
  function setEditing(on) { document.body.classList.toggle('editing', on); $('#editBtn').classList.toggle('on', on); }
  $('#editBtn').onclick = () => setEditing(!editing());
  $('#editDone').onclick = () => setEditing(false);
  $('#editReset').onclick = () => { const L = (store.layouts || {})[store.layout]; if (L) delete L[screenKey()]; save(); applyLayout(); buildWeek(); toast('Layout reset'); };
  const ghost = document.createElement('div'); ghost.className = 'ghost'; desk.appendChild(ghost);
  panels.forEach(p => { const h = document.createElement('i'); h.className = 'rz'; p.appendChild(h); });
  function gridMetrics() {
    const r = desk.getBoundingClientRect(), cs = getComputedStyle(desk);
    const gx = parseFloat(cs.columnGap) || 10, gy = parseFloat(cs.rowGap) || 10;
    return { r, cw: (r.width + gx) / 12, ch: (r.height + gy) / rows() };
  }
  panels.forEach(p => p.addEventListener('pointerdown', e => {
    if (!editing() || e.button !== 0) return;
    e.preventDefault(); p.setPointerCapture(e.pointerId);
    const resize = !!e.target.closest('.rz');
    const G = gridMetrics(), pr = p.getBoundingClientRect(), [r0, c0, rs0, cs0] = parseArea(p), sx = e.clientX, sy = e.clientY;
    let target = [r0, c0, rs0, cs0];
    p.classList.add('dragging'); ghost.style.display = 'block'; setArea(ghost, target);
    const move = ev => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (resize) {
        const cs = Math.max(2, Math.min(13 - c0, Math.round((pr.width + dx) / G.cw)));
        const rs = Math.max(1, Math.min(rows() + 1 - r0, Math.round((pr.height + dy) / G.ch)));
        p.style.width = pr.width + dx + 'px'; p.style.height = pr.height + dy + 'px';
        target = [r0, c0, rs, cs];
      } else {
        p.style.transform = `translate(${dx}px, ${dy}px)`;
        const c = Math.max(1, Math.min(13 - cs0, Math.round((pr.left + dx - G.r.left) / G.cw) + 1));
        const r = Math.max(1, Math.min(rows() + 1 - rs0, Math.round((pr.top + dy - G.r.top) / G.ch) + 1));
        target = [r, c, rs0, cs0];
      }
      setArea(ghost, target);
    };
    const up = () => {
      p.removeEventListener('pointermove', move); p.removeEventListener('pointerup', up); p.removeEventListener('pointercancel', up);
      p.classList.remove('dragging'); p.style.transform = ''; p.style.width = ''; p.style.height = ''; ghost.style.display = 'none';
      setArea(p, target); saveLayout(); buildWeek();
    };
    p.addEventListener('pointermove', move); p.addEventListener('pointerup', up); p.addEventListener('pointercancel', up);
  }));
  $$('.p-col').forEach(b => b.onclick = e => {
    e.stopPropagation();
    const p = b.closest('.panel'); p.classList.toggle('collapsed');
    setScreenCfg(screenId(), { collapsed: panels.filter(x => x.classList.contains('collapsed')).map(W) });
  });

  /* ================= GEMINI PANEL =================
     The app docks a real Gemini window (one private browser profile per Chrome profile) into #gemBody.
     That native window sits above the page, so it's hidden whenever a menu or overlay needs the space. */
  const gem = $('#gem');
  let covered = false;
  const gemProfile = () => D.profiles.find(p => p.dir === store.gemProfile) || D.profiles[0];
  let gemShown = null;
  function renderGemProfiles() {
    const cur = gemProfile();
    $('#gemProfs').innerHTML = D.profiles.map(p => `<button class="gem-p ${p === cur ? 'on' : ''}" data-gp="${attr(p.dir)}" title="Gemini · ${attr(p.name)}" style="background:${attr(p.color)}${p.avatar ? ` url('${attr(p.avatar)}') center/cover` : ''}">${p.avatar ? '' : attr(p.initial)}</button>`).join('');
    $('#gemPh').textContent = host ? `Loading Gemini · ${cur?.name || ''}…` : 'Gemini opens here in the desktop app.';
  }
  $('#gemProfs').onclick = e => { const b = e.target.closest('[data-gp]'); if (!b) return; store.gemProfile = b.dataset.gp; save(); renderGemProfiles(); gemSync(true); };
  const overlayOpen = () => $('#palWrap').classList.contains('on') || $('#drawer').classList.contains('open') || document.body.classList.contains('ldm-on')
    || editing() || $$('.modal-wrap.on').length > 0 || dd.classList.contains('on') || covered
    || $('#filesPage').classList.contains('on') || $('#alarm').classList.contains('on') || $('#remindPop').classList.contains('on');
  function gemSync(force) {
    if (!host) return;
    let want = '';
    if (gem.classList.contains('on') && !overlayOpen()) {
      const r = $('#gemBody').getBoundingClientRect();
      want = `${gemProfile()?.dir}|${[r.left + 1, r.top + 1, r.width - 2, r.height - 2].map(Math.round).join(',')}`;
    }
    if (want === gemShown && !force) return;
    gemShown = want;
    if (!want) send({ type: 'gemini:hide' });
    else { const [dir, rect] = want.split('|'); const [x, y, w, h] = rect.split(',').map(Number); send({ type: 'gemini:show', profile: dir, rect: { x, y, w, h } }); }
  }
  function gemToggle(on) {
    on = on ?? !gem.classList.contains('on');
    gem.classList.toggle('on', on); $('#gemBtn').classList.toggle('on', on);
    if (on) { renderGemProfiles(); closeDD(); setTimeout(() => gemSync(true), 360); } else gemSync(true);
  }
  $('#gemBtn').onclick = () => gemToggle();
  $('#gemClose').onclick = () => gemToggle(false);
  $('#gemReload').onclick = () => send({ type: 'gemini:reload' });
  $('#gemChrome').onclick = () => { send({ type: 'gemini:chrome', profile: gemProfile()?.dir }); toast(`Gemini · ${gemProfile()?.name} in Chrome`); };
  setInterval(() => { if (gem.classList.contains('on') || gemShown) gemSync(); }, 250);
  addEventListener('resize', () => { gemSync(); applyLayout(); buildWeek(); });

  /* right-click empty space → the real Windows desktop menu */
  document.addEventListener('contextmenu', e => {
    if (e.target.closest('input, textarea')) return;
    e.preventDefault();
    if (e.target.closest('.panel, .dock, .topbar, .drawer, .palette-wrap, .modal-wrap, .dd-menu, .ldm, .editbar, .gem, .lmini, .files-page, .alarm')) return;
    send({ type: 'desktopMenu' });
  });

  /* ================= COMMAND PALETTE ================= */
  const fake = data => { const el = document.createElement('i'); Object.assign(el.dataset, data); return el; };
  const items = () => [
    ...D.apps.map(a => ({ ic: appIcon(a), t: a.name, k: 'App', run: () => launch(fake({ kind: 'app', id: a.id, name: a.name })) })),
    ...D.profiles.flatMap(p => D.sites.map(s => ({ ic: attr(p.initial), t: `${s.name} · ${p.name}`, k: 'Site',
      run: () => { send({ type: 'launch', kind: 'site', url: s.url, profile: p.dir }); toast(`Opening ${s.name} · ${p.name}`); } }))),
    ...D.profiles.map(p => ({ ic: attr(p.initial), t: `Chrome · ${p.name}`, k: 'Profile', run: () => launch(fake({ kind: 'profile', profile: p.dir, name: `Chrome · ${p.name}` })) })),
    ...D.folders.concat(D.places.filter(p => !D.folders.some(f => f.path === p.path))).map(f => ({ ic: '▱', t: f.name, k: 'Folder', run: () => openFiles(true, f.path) })),
    ...notes.filter(n => (n.text || '').trim()).map(n => ({ ic: '✎', t: noteTitle(n), k: 'Note', run: () => { store.curNote = n.id; save(); renderNotes(); $('#noteText').focus(); } })),
    { ic: '▱', t: 'Files', k: 'Command', run: () => openFiles(true) },
    { ic: '✎', t: 'New note', k: 'Command', run: () => $('#noteNew').click() },
    ...events().filter(e => e.end > Date.now()).slice(0, 40).map(e => ({ ic: '◷', t: `${e.title} · ${e.start.toLocaleDateString('en-US', { weekday: 'short' })} ${e.allDay ? '' : t12(e.start)}`, k: 'Event', run: () => send({ type: 'launch', kind: 'event', id: e.id }) })),
    ...D.profiles.map(p => ({ ic: '✦', t: `Gemini · ${p.name}`, k: 'Gemini', run: () => { store.gemProfile = p.dir; save(); gemToggle(true); } })),
    ...ORDER.map(id => ({ ic: '◐', t: `Theme: ${THEMES[id].name}`, k: 'Command', run: () => setTheme(id) })),
    ...Object.keys(SKIES).map(id => ({ ic: '✧', t: `Background: ${SKIES[id]}`, k: 'Command', run: () => setSky(id) })),
    ...LAYOUTS.map(n => ({ ic: '▦', t: `Layout: ${n}`, k: 'Command', run: () => { store.layout = n; save(); applyLayout(); } })),
    { ic: '▭', t: 'Windows desktop', k: 'Command', run: () => tbCmd('desktop') },
    { ic: '▯', t: 'Monitors: choose what each one shows', k: 'Command', run: () => { monSel = screenId(); renderMonitors(); $('#drawer').classList.add('open'); } },
    { ic: '▲', t: 'Launch-day view', k: 'Command', run: () => ldm(true) },
    { ic: '✎', t: 'Edit layout', k: 'Command', run: () => setEditing(true) },
    { ic: '+', t: 'Add calendar event', k: 'Command', run: () => $('#calAdd').click() },
  ];
  let sel = 0, shown = [];
  const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  function renderPal() {
    const q = $('#palIn').value.trim().toLowerCase(), all = items();
    shown = (q ? all.filter(i => i.t.toLowerCase().includes(q)).sort((a, b) => a.t.toLowerCase().indexOf(q) - b.t.toLowerCase().indexOf(q)) : all.filter(i => i.k === 'App' || i.k === 'Command').slice(0, 9)).slice(0, 9);
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    $('#palList').innerHTML = shown.map((it, i) => {
      let t = esc(it.t); if (q) { const ix = it.t.toLowerCase().indexOf(q); t = esc(it.t.slice(0, ix)) + '<mark>' + esc(it.t.slice(ix, ix + q.length)) + '</mark>' + esc(it.t.slice(ix + q.length)); }
      return `<div class="pal-row ${i === sel ? 'on' : ''}" data-i="${i}"><span class="ic">${it.ic}</span><span>${t}</span><small>${it.k}</small></div>`;
    }).join('') || '<div class="pal-row" style="color:var(--faint)">No matches</div>';
    $$('.pal-row[data-i]').forEach(r => { r.onmouseenter = () => { if (sel !== +r.dataset.i) { sel = +r.dataset.i; renderPal(); } }; r.onclick = () => runSel(); });
  }
  function openPal(on = true) { $('#palWrap').classList.toggle('on', on); if (on) { $('#palIn').value = ''; sel = 0; renderPal(); setTimeout(() => $('#palIn').focus(), 10); } }
  function runSel() { const it = shown[sel]; openPal(false); if (it) it.run(); }
  $('#palIn').oninput = () => { sel = 0; renderPal(); };
  $('#openPalette').onclick = () => openPal(true);
  $('#palWrap').onclick = e => { if (e.target.id === 'palWrap') openPal(false); };

  /* ================= KEYS ================= */
  document.addEventListener('keydown', e => {
    const palOn = $('#palWrap').classList.contains('on');
    if (e.ctrlKey && e.code === 'Space') { e.preventDefault(); openPal(!palOn); return; }
    if (e.ctrlKey && (e.key === 'g' || e.key === 'G')) { e.preventDefault(); gemToggle(); return; }
    if (e.ctrlKey && (e.key === 'e' || e.key === 'E')) { e.preventDefault(); openFiles(!$('#filesPage').classList.contains('on')); return; }
    if (palOn) {
      if (e.key === 'Escape') openPal(false);
      else if (e.key === 'ArrowDown') { sel = Math.min(shown.length - 1, sel + 1); renderPal(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); renderPal(); e.preventDefault(); }
      else if (e.key === 'Enter') runSel();
      return;
    }
    if (e.key === 'Escape') {
      if ($('#remindPop').classList.contains('on')) { $('#remindPop').classList.remove('on'); return; }
      if ($('#sysPop').classList.contains('on')) { sysToggle(false); return; }
      if ($('#heat').classList.contains('on')) { $('#heat').classList.remove('on'); return; }
      if ($('#filesPage').classList.contains('on')) { openFiles(false); return; }
      closeDD(); ldm(false); setEditing(false); gemToggle(false); $('#drawer').classList.remove('open'); $('#appWrap').classList.remove('on'); return;
    }
    if (e.target.closest && e.target.closest('input, select, textarea')) return;
    if ($('#filesPage').classList.contains('on')) return;
    if (e.key >= '1' && e.key <= String(ORDER.length) && e.key.length === 1) setTheme(ORDER[+e.key - 1]);
    if (e.key === 'l' || e.key === 'L') ldm();
  });

  /* ================= DRAWER / MOTION ================= */
  $('#themeBtn').onclick = () => { renderMonitors(); $('#drawer').classList.toggle('open'); };
  $('#drClose').onclick = () => $('#drawer').classList.remove('open');
  function setMotion(mo) {
    if (!['full', 'calm', 'still'].includes(mo)) mo = 'full';
    root.dataset.motion = mo;
    if (store.motion !== mo) { store.motion = mo; save(); }
    if (window.Globe) { Globe.setStill(mo === 'still'); Globe.setFps(mo === 'calm' ? 15 : 30); }
    $$('.seg[data-k="motion"] button').forEach(b => b.classList.toggle('on', b.dataset.v === mo));
  }
  $$('.seg[data-k="motion"] button').forEach(b => b.onclick = () => setMotion(b.dataset.v));
  $$('.seg[data-k="sky"] button').forEach(b => b.onclick = () => setSky(b.dataset.v));

  /* ================= SYSTEM TEMPERATURES ================= */
  // the app's sensor helper reads every CPU / GPU / drive / RAM / board sensor; the host sends a summary every 3 s
  let SYS = null;
  const LIMIT_NAMES = { cpu: 'CPU', gpu: 'GPU core', storage: 'Drives', memory: 'RAM', board: 'Motherboard' };
  const heatCls = (v, lim) => !lim ? '' : v >= lim ? 'hot' : v >= lim - 10 ? 'warm' : '';
  const deg = v => Math.round(v) + '°';
  function renderSys() {
    const s = SYS, devs = (s && s.devices) || [];
    // top bar: CPU temperature next to CPU load, then one readout per GPU
    const cpu = devs.find(d => d.kind === 'cpu'), cw = cpu && cpu.watched[0];
    const ct = $('#tCpuT'); ct.textContent = cw ? deg(cw.v) : ''; ct.className = 'tt ' + (cw ? heatCls(cw.v, cw.limit) : '');
    $('#tGpus').innerHTML = devs.filter(d => d.kind === 'gpu').map(d => {
      const w = d.watched.find(x => x.key === 'gpu') || d.watched[0];
      const hottest = d.watched.reduce((a, x) => (x.v / (x.limit || 999)) > (a.v / (a.limit || 999)) ? x : a, w || { v: 0, limit: 999 });
      return `<div title="${esc(d.name || '')}"><span>${esc(d.tag)}</span><b class="${!s.ok ? 'off' : w ? heatCls(hottest.v, hottest.limit) : ''}">${w ? deg(w.v) : (d.load != null ? Math.round(d.load) + '%' : '—')}</b></div>`;
    }).join('');
    if (!$('#sysPop').classList.contains('on')) return;
    $('#spState').textContent = !s || !devs.length ? 'Waiting for sensors…' : !s.ok ? 'Sensors offline' :
      s.admin ? 'All sensors' : 'GPU only · run Install.cmd for CPU, drive and board temps';
    $('#spList').innerHTML = devs.length ? devs.map(d => {
      const meta = [d.load != null ? Math.round(d.load) + '% load' : '', d.power != null ? Math.round(d.power) + ' W' : ''].filter(Boolean).join(' · ');
      const rows = d.watched.map(w => {
        const pct = Math.max(3, Math.min(100, w.v / (w.limit || 100) * 100)), c = heatCls(w.v, w.limit);
        return `<div class="sp-w"><span>${esc(w.label)}</span><div class="sp-bar"><i class="${c}" style="width:${pct.toFixed(0)}%"></i></div><b class="${c}">${deg(w.v)} <small>/ ${Math.round(w.limit)}</small></b></div>`;
      }).join('');
      const extra = (d.temps || []).filter(t => !d.watched.some(w => Math.abs(w.v - t.v) < .05)).slice(0, 10).map(t => `${esc(t.n)} ${deg(t.v)}`);
      const fans = (d.fans || []).slice(0, 6).map(f => `${esc(f.n)} ${Math.round(f.v)} rpm`);
      const all = extra.concat(fans).join(' · ');
      return `<div class="sp-dev"><div class="sp-top"><span class="sp-tag">${esc(d.tag)}</span><span class="sp-name" title="${esc(d.name || '')}">${esc(d.name || '')}</span><span class="sp-meta">${meta}</span></div>${rows}${all ? `<div class="sp-all">${all}</div>` : ''}</div>`;
    }).join('') : `<div class="sp-empty">No sensor data yet. The sensor helper starts a few seconds after DesktopHub.<br>For CPU, drive and motherboard temperatures, run <b>Install.cmd</b> once (it asks for admin).</div>`;
    const lim = (s && s.limits) || {};
    if (!$('#spLims').dataset.built || document.activeElement.closest('#spLims') == null) {
      $('#spLims').innerHTML = Object.keys(LIMIT_NAMES).map(k => `<label for="lim-${k}">${LIMIT_NAMES[k]}</label><input id="lim-${k}" data-k="${k}" type="number" min="30" max="130" step="1" value="${lim[k] != null ? Math.round(lim[k]) : ''}">`).join('');
      $('#spLims').dataset.built = '1';
      $$('#spLims input').forEach(i => i.onchange = () => {
        const v = +i.value; if (!(v >= 30 && v <= 130)) return;
        send({ type: 'temps:limits', limits: { [i.dataset.k]: v } });
      });
    }
    recDraw();
  }

  /* ---------- temperature recorder: log every watched sensor for a set time, then chart it ---------- */
  const REC_COLORS = ['#7fe3ff', '#ffb35c', '#b48cff', '#7dffb2', '#ff6f91', '#f4e36b', '#6fa8ff', '#ff8a5c'];
  let REC = null;   // { t0, dur, end, done, series: [{ key, name, color, pts: [[sec, °C]] }], rows: [csv rows] }
  const recName = (d, w) => w.label.toLowerCase() === d.tag.toLowerCase() ? d.tag : `${d.tag} ${w.label}`;
  /* Names for sensors the sensor library only numbers. This board isn't in its list; the names come from its close
     relatives AX370-Gaming 5 / K7 (same sensor chip). Numbers that start over belong to the board's second sensor chip. */
  const BOARD_NAMES = [{ board: /AX370-Gaming K5/i, names: { 1: 'Case', 2: 'Chipset', 3: 'CPU socket', 4: 'PCIe slot', 5: 'VRM (likely)' } }];
  function nameSensors(d) {
    const temps = d.temps || [];
    if (d.kind === 'cpu') temps.forEach(t => { if (/^Core \(Tctl\)$/.test(t.n)) t.n = 'Fan-control value (Tctl, not the real temperature)'; });
    if (d.kind === 'storage') d.temps = temps.filter(t => !/^(Warning|Critical) Temperature$/.test(t.n));   // the drive's limits, not readings
    const known = d.kind === 'board' && BOARD_NAMES.find(b => b.board.test(d.name || ''));
    if (!known) return;
    let last = 0, chip = 1;
    temps.forEach(t => {
      const m = /^Temperature #(\d+)$/.exec(t.n); if (!m) return;
      const n = +m[1]; if (n <= last) chip++; last = n;
      t.n = chip === 1 ? known.names[n] || `Unknown #${n}` : `Unknown ${String.fromCharCode(63 + chip)}${n}`;
    });
    (d.watched || []).forEach(w => {                       // the headline is the hottest board sensor: say which one it is
      const same = temps.filter(t => Math.abs(t.v - w.v) < .05), t = same.find(x => x.n === known.names[5]) || same[0];
      if (t) w.label = t.n;
    });
  }
  // every sensor update comes through here (hides unreliable GPU hot spot / memory readings, records, redraws)
  function ingestSys(m) {
    (m.devices || []).forEach(d => { if (d.watched) d.watched = d.watched.filter(w => w.key !== 'gpuHotspot' && w.key !== 'gpuMemory'); nameSensors(d); });
    SYS = m;
    if (REC && !REC.done) {
      const now = Date.now(), t = (now - REC.t0) / 1000, row = [new Date(now).toLocaleTimeString(), t.toFixed(0)];
      (m.devices || []).forEach(d => (d.watched || []).forEach(w => {
        const id = d.tag + '|' + w.key;
        let s = REC.series.find(x => x.id === id);
        if (!s) { s = { id, name: recName(d, w), color: REC_COLORS[REC.series.length % REC_COLORS.length], pts: [], load: [] }; REC.series.push(s); }
        s.pts.push([t, w.v]); s.load.push(d.load);
      }));
      REC.series.forEach(s => { const p = s.pts[s.pts.length - 1]; row.push(p && p[0] === t ? p[1].toFixed(1) : ''); });
      REC.rows.push(row);
      if (now >= REC.end) recStop();
    }
    recStatus();
    renderSys();
  }
  function recStart() {
    const dur = +$('#recDur').value;
    REC = { t0: Date.now(), dur, end: Date.now() + dur * 1000, done: false, series: [], rows: [] };
    recStatus(); renderSys();
  }
  function recStop() { if (REC) { REC.done = true; REC.end = Math.min(REC.end, Date.now()); } recStatus(); renderSys(); }
  const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  function recStatus() {
    const on = !!(REC && !REC.done);
    $('#recGo').textContent = on ? '■ Stop' : '● Start'; $('#recGo').classList.toggle('on', on);
    $('#recDur').disabled = on; $('#recDot').hidden = !on;
    $('#recCsv').hidden = !(REC && REC.done && REC.rows.length);
    $('#recState').textContent = !REC ? 'start a benchmark, then press Start' :
      on ? `recording ${mmss((Date.now() - REC.t0) / 1000)} / ${mmss(REC.dur)}` :
      `done · ${mmss((REC.end - REC.t0) / 1000)} · ${REC.rows.length} samples`;
  }
  function recDraw() {
    const has = REC && REC.series.some(s => s.pts.length);
    $('#recOut').hidden = !has;
    if (!has || !$('#sysPop').classList.contains('on')) return;
    const cv = $('#recChart'), dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    if (!W) return;
    cv.width = W * dpr; cv.height = H * dpr;
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const all = REC.series.flatMap(s => s.pts.map(p => p[1]));
    const lo = Math.floor((Math.min(...all) - 3) / 10) * 10, hi = Math.ceil((Math.max(...all) + 3) / 10) * 10;
    const tMax = Math.max(REC.done ? (REC.end - REC.t0) / 1000 : REC.dur, 10);
    const L = 30, R = 6, T = 6, B = 18, x = t => L + t / tMax * (W - L - R), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    const css = getComputedStyle(document.documentElement);
    g.font = '10px ' + css.getPropertyValue('--font'); g.lineWidth = 1;
    // horizontal grid every 10 °C
    for (let v = lo; v <= hi; v += 10) {
      g.strokeStyle = css.getPropertyValue('--divider') || 'rgba(255,255,255,.12)'; g.beginPath(); g.moveTo(L, y(v) + .5); g.lineTo(W - R, y(v) + .5); g.stroke();
      g.fillStyle = css.getPropertyValue('--faint') || '#999'; g.textAlign = 'right'; g.fillText(v + '°', L - 5, y(v) + 3);
    }
    // time labels
    const step = [30, 60, 120, 300, 600, 900, 1200].find(s => tMax / s <= 6) || 1800;
    g.textAlign = 'center';
    for (let t = 0; t <= tMax + .1; t += step) g.fillText(t ? mmss(t) : '0', Math.min(x(t), W - R - 12), H - 4);
    // one line per sensor
    REC.series.forEach(s => {
      g.strokeStyle = s.color; g.lineWidth = 1.6; g.lineJoin = 'round'; g.beginPath();
      s.pts.forEach((p, i) => i ? g.lineTo(x(p[0]), y(p[1])) : g.moveTo(x(p[0]), y(p[1])));
      g.stroke();
    });
    // legend: peak, average, latest
    const st = s => { const v = s.pts.map(p => p[1]); return { max: Math.max(...v), avg: v.reduce((a, b) => a + b, 0) / v.length, last: v[v.length - 1] }; };
    $('#recLeg').innerHTML = '<span></span><span class="h">PEAK</span><span class="h">AVG</span><span class="h">' + (REC.done ? 'END' : 'NOW') + '</span>' +
      REC.series.map(s => { const k = st(s); return `<span><i style="background:${s.color}"></i>${esc(s.name)}</span><b>${deg(k.max)}</b><em>${deg(k.avg)}</em><em>${deg(k.last)}</em>`; }).join('');
  }
  function recCsv() {
    if (!REC || !REC.rows.length) return;
    const head = ['time', 'seconds'].concat(REC.series.map(s => s.name + ' (°C)'));
    const csv = [head].concat(REC.rows).map(r => r.map(c => /[",]/.test(c) ? `"${String(c).replace(/"/g, '""')}"` : c).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
    a.download = `temps-${new Date(REC.t0).toISOString().slice(0, 16).replace(/[T:]/g, '-')}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  $('#recGo').onclick = () => (REC && !REC.done) ? recStop() : recStart();
  $('#recCsv').onclick = recCsv;
  setInterval(() => { if (REC && !REC.done) { recStatus(); if (Date.now() >= REC.end) recStop(); } }, 1000);
  recStatus();
  function sysToggle(on) { $('#sysPop').classList.toggle('on', on ?? !$('#sysPop').classList.contains('on')); renderSys(); }
  $('#sysBtn').onclick = e => { e.stopPropagation(); sysToggle(); };
  $('#spClose').onclick = () => sysToggle(false);
  document.addEventListener('mousedown', e => { if ($('#sysPop').classList.contains('on') && !e.target.closest('#sysPop, #sysBtn')) sysToggle(false); });

  let heatTimer;
  function showHeat(m) {
    $('#htT').textContent = (m.title || 'Hot').replace(/^🔥\s*/u, ''); $('#htB').textContent = m.body || '';
    $('#heat').classList.add('on');
    clearTimeout(heatTimer); heatTimer = setTimeout(() => $('#heat').classList.remove('on'), m.critical ? 120e3 : 45e3);
  }
  $('#htX').onclick = () => { clearTimeout(heatTimer); $('#heat').classList.remove('on'); };
  $('#heat').addEventListener('click', e => { if (!e.target.closest('button')) sysToggle(true); });

  /* ================= MESSAGES FROM THE DESKTOP APP ================= */
  function applyPrefs(p) {
    // the app's saved copy wins (it survives anything)
    const wxBefore = JSON.stringify(store.wx), unitsBefore = store.units;
    Object.keys(p || {}).forEach(k => { store[k] = p[k]; });
    migrate();
    localStorage.setItem('dh.hub', JSON.stringify(store));
    showPrefs(wxBefore, unitsBefore);
  }
  function showPrefs(wxBefore, unitsBefore) {
    setTheme(store.theme); setMotion(store.motion || 'full'); applyLayout();
    renderLaunchers(); renderFolders(); buildWeek(); renderNotes(document.activeElement === $('#noteText')); renderDining();
    if (JSON.stringify(store.wx) !== wxBefore || store.units !== unitsBefore || !$('#wxDays').innerHTML) loadWeather();   // only refetch when it changed
  }
  // The hub window on another monitor saved something: take it over, so the windows stay in step and never overwrite
  // each other's settings. (Nothing is written back here, or the windows would answer each other forever.)
  addEventListener('storage', e => {
    if (e.key !== 'dh.hub' || !e.newValue) return;
    const look = () => JSON.stringify({ ...store, tbCmd: 0, fpPath: 0, hubDir: 0 });
    const before = look(), wxBefore = JSON.stringify(store.wx), unitsBefore = store.units;
    let p; try { p = JSON.parse(e.newValue); } catch { return; }
    Object.keys(store).forEach(k => { if (!(k in p)) delete store[k]; });
    Object.assign(store, p);
    if (look() !== before) showPrefs(wxBefore, unitsBefore);
  });
  if (host) host.addEventListener('message', e => {
    const m = e.data;
    switch (m.type) {
      case 'prefs': if (m.prefs && Object.keys(m.prefs).length) applyPrefs(m.prefs); else save(); break;
      case 'init':
        if (m.profiles && m.profiles.length) D.profiles = m.profiles;
        D.apps = m.apps || []; D.dock = m.dock || [];
        if (m.sites && m.sites.length) D.sites = m.sites;
        D.profileSites = m.profileSites || {};
        renderLaunchers(); break;
      case 'folders': D.folders = m.folders || []; if (m.places) D.places = m.places; renderFolders(); if (FP.data) renderFiles(); break;
      case 'sites:added': if (pendingSiteProfile) { store.siteProfile[m.url] = pendingSiteProfile; save(); pendingSiteProfile = null; renderLaunchers(); } break;
      case 'apps:all': allApps = m.items || []; renderPicker(); break;
      case 'cal': D.cal = m; renderCalBar(); nextUp(new Date()); buildWeek(); break;
      case 'notes': {
        const typing = document.activeElement === $('#noteText');
        notes = Array.isArray(m.notes) ? m.notes : [];
        if (typing) { const c = notes.find(n => n.id === $('#noteText').dataset.id); if (c) c.text = $('#noteText').value; }   // never clobber what you're typing
        renderNotes(typing); break;
      }
      case 'reminder': if (m.note && !alarms.some(a => a.id === m.note.id)) { alarms.push(m.note); showAlarm(); } break;
      case 'reminder:clear': { const i = alarms.findIndex(a => a.id === m.id); if (i >= 0) { alarms.splice(i, 1); showAlarm(); } break; }
      case 'fs': if (String(m.req).startsWith('tb')) { tbProbeResult(m); break; } if (m.req === String(FP.req)) { FP.data = m; renderFiles(); } break;
      case 'launches': D.launches = m.items || []; renderLaunch(); tick(); break;
      case 'stats': $('#tCpu').textContent = m.cpu + '%'; $('#tMem').textContent = m.mem + '%'; break;
      case 'sensors':
        // silence heat alerts for the hidden GPU hot spot / memory readings (unreliable on this PC)
        if (m.limits && (m.limits.gpuHotspot < 130 || m.limits.gpuMemory < 130)) send({ type: 'temps:limits', limits: { gpuHotspot: 130, gpuMemory: 130 } });
        ingestSys(m); break;
      case 'heat': showHeat(m); break;
      case 'insets': ['top', 'bottom', 'left', 'right'].forEach(k => root.style.setProperty(`--inset-${k}`, Math.max(0, Math.round(m[k])) + 'px')); break;
      case 'theme': setTheme(m.id); break;
      case 'sky': setSky(m.id); break;
      case 'motion': setMotion(m.id); break;
      case 'edit': setEditing(true); break;
      case 'covered': covered = !!m.value; if (window.Globe && Globe.setCovered) Globe.setCovered(covered); break;
    }
  });

  /* ================= BOOT ================= */
  if (params.has('sky')) setSky(params.get('sky'));
  else setTheme(THEMES[params.get('theme')] ? params.get('theme') : store.theme);
  setMotion(params.get('motion') || store.motion || 'full');
  applyLayout();
  renderLaunchers(); renderFolders(); renderCalBar(); renderLaunch(); renderNotes(); loadWeather();
  if (params.has('drawer')) $('#drawer').classList.add('open');
  if (params.has('edit')) setEditing(true);
  tick(); setInterval(tick, 1000);
  setInterval(loadWeather, 30 * 60e3);
  loadDining();
  loadTaskbar(); setInterval(loadTaskbar, 5e3);
  // right-click a tray icon in the dock = right-click it in the Windows tray (the app's own menu, moved up next to the dock)
  $('#dock').addEventListener('contextmenu', e => {
    const b = e.target.closest('[data-tray]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const r = b.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    tbCmd('tray-menu', { name: b.dataset.tray, x: Math.round((screenX + r.left + r.width / 2) * dpr), y: Math.round((screenY + r.top) * dpr) });
  });                         // Windows taskbar pins + tray apps in the dock
  setInterval(loadDining, 30 * 60e3);                                    // menus change during the day
  setInterval(() => { if (DN.day && DN.day !== new Date().toDateString()) loadDining(); else renderDining(); }, 60e3);   // open/closed + midnight
  if (host) {
    root.classList.add('in-app');
    send({ type: 'ready' });
    const painted = () => setTimeout(() => { root.classList.remove('in-app'); send({ type: 'painted' }); }, 1900);
    if (document.body.classList.contains('globe-ready')) painted();
    else new MutationObserver((_, o) => { if (document.body.classList.contains('globe-ready')) { o.disconnect(); painted(); } }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  } else {
    let cpu = 12, mem = 46;
    const sys = () => { cpu = Math.max(2, Math.min(90, cpu + (Math.random() - .5) * 10)); mem = Math.max(30, Math.min(85, mem + (Math.random() - .5) * 2)); $('#tCpu').textContent = Math.round(cpu) + '%'; $('#tMem').textContent = Math.round(mem) + '%'; };
    sys(); setInterval(sys, 3000);
    // preview: a sample two-GPU desktop so the System panel can be seen in a browser
    const sample = () => {
      const j = (b, r) => +(b + (Math.random() - .5) * r).toFixed(1);
      const L = { cpu: 95, gpu: 87, gpuHotspot: 105, gpuMemory: 105, storage: 70, board: 90, memory: 85 };
      SYS = { ok: true, admin: true, limits: L, devices: [
        { kind: 'cpu', tag: 'CPU', name: 'AMD Ryzen 7 7800X3D', load: j(18, 8), power: j(48, 6), watched: [{ key: 'cpu', label: 'CPU', v: j(62, 3), limit: L.cpu }], temps: [{ n: 'CCD1 (Tdie)', v: j(58, 3) }], fans: [] },
        { kind: 'gpu', tag: 'GPU 1', name: 'NVIDIA GeForce RTX 4080 SUPER', load: j(34, 10), power: j(140, 20), watched: [{ key: 'gpu', label: 'core', v: j(84, 3), limit: L.gpu }, { key: 'gpuHotspot', label: 'hot spot', v: j(95, 3), limit: L.gpuHotspot }, { key: 'gpuMemory', label: 'memory', v: j(78, 2), limit: L.gpuMemory }], temps: [], fans: [{ n: 'GPU Fan 1', v: 1620 }] },
        { kind: 'gpu', tag: 'GPU 2', name: 'AMD Radeon RX 7600', load: j(4, 3), power: j(12, 2), watched: [{ key: 'gpu', label: 'core', v: j(41, 2), limit: L.gpu }, { key: 'gpuHotspot', label: 'hot spot', v: j(48, 2), limit: L.gpuHotspot }], temps: [], fans: [] },
        { kind: 'memory', tag: 'RAM', name: 'DDR5 32 GB', load: j(46, 2), power: null, watched: [{ key: 'memory', label: 'RAM', v: j(44, 1), limit: L.memory }], temps: [], fans: [] },
        { kind: 'storage', tag: 'Drive', name: 'Samsung SSD 990 PRO 2TB', load: null, power: null, watched: [{ key: 'storage', label: 'drive', v: j(46, 2), limit: L.storage }], temps: [{ n: 'Temperature 2', v: 52 }], fans: [] },
        { kind: 'board', tag: 'Board', name: 'ASUS ROG STRIX B650E-F', load: null, power: null, watched: [{ key: 'board', label: 'board', v: j(38, 1), limit: L.board }], temps: [{ n: 'Motherboard', v: 36 }, { n: 'VRM MOS', v: 44 }], fans: [{ n: 'CPU Fan', v: 980 }, { n: 'Chassis Fan #1', v: 760 }] },
      ] };
      ingestSys(SYS);
    };
    sample(); setInterval(sample, 3000);
    if (params.has('heat')) setTimeout(() => showHeat({ title: '🔥 GPU 1 core is hot: 89°C', body: 'NVIDIA GeForce RTX 4080 SUPER — your limit is 87°C.', critical: false }), 800);
    if (params.has('sys')) setTimeout(() => sysToggle(true), 500);
  }
  panels.forEach((p, i) => { p.classList.add('boot'); setTimeout(() => p.classList.remove('boot'), 150 + i * 90); });
})();
