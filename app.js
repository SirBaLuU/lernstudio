"use strict";
/* Lernstudio – kurze Lektionen (Vortest → Lesen → Abfrage), Wiederholung nach Plan, freies Üben, Prüfungsmodus.
   Alles statisch; Fortschritt nur im localStorage dieses Browsers. */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const TYPES = { mc: 'Multiple Choice', tf: 'Richtig/Falsch', cloze: 'Lückentext', order: 'Reihenfolge', match: 'Zuordnen', open: 'Offene Frage' };
const RECALL = { cloze: 0, open: 1, order: 2, match: 3, tf: 4, mc: 5 }; // Abruf vor Wiedererkennen
const DAY = 864e5, STEP = [0, 1, 3, 7, 14, 30];
const LEVEL = ['Neu', 'Versucht', 'Vertraut', 'Sicher', 'Gemeistert'];
const dayKey = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } } };

/* ---------- Zustand ---------- */
const G = Object.assign({ days: {} }, store.get('lernstudio:g', {}));
G.opt = Object.assign({ theme: 'system', motion: true, vib: true, big: false, conf: false, tutor: 'mira', ret: .9 }, G.opt || {});
const saveG = () => store.set('lernstudio:g', G);
let TOPICS = [], T = null, CH = [], Q = [], QBY = {}, SEC = {}, CHBY = {}, LESSONS = [], LBY = {}, S = null;
const tkey = slug => 'lernstudio:t:' + slug;
const saveS = () => T && store.set(tkey(T.slug), S);

var loadIndex = async function () { if (TOPICS.length) return; const r = await fetch('themen/index.json'); TOPICS = (await r.json()).topics; };
var loadTopic = async function (slug) {
  const r = await fetch('themen/' + encodeURIComponent(slug) + '.json'); if (!r.ok) throw new Error('nicht gefunden');
  T = await r.json(); CH = T.chapters; Q = []; QBY = {}; SEC = {}; CHBY = {}; LESSONS = []; LBY = {};
  const figQ = typeof figQuestions === 'function' ? figQuestions(T.slug) : []; // Bildfragen aus figuren.js
  CH.forEach(c => { CHBY[c.id] = c; c.sections.forEach(s => SEC[c.id + '|' + s.id] = s); c.questions.concat(figQ.filter(q => q.ch === c.id)).forEach(q => { Q.push(q); QBY[q.id] = q; }); });
  // Lektionen: aufeinanderfolgende Abschnitte, bis genug Fragen für eine kurze Einheit beisammen sind
  CH.forEach(c => { let cur = null; c.sections.forEach((s, i) => {
    if (!cur) cur = { ch: c.id, secs: [], qs: [] };
    cur.secs.push(s.id); cur.qs.push(...c.questions.filter(q => q.sec === s.id).map(q => q.id));
    if (cur.qs.length >= 5 || cur.secs.length >= 3 || i === c.sections.length - 1) { cur.id = c.id + '~' + LESSONS.filter(l => l.ch === c.id).length; cur.title = SEC[c.id + '|' + cur.secs[0]].title.replace(/^Folie \d+: /, ''); LESSONS.push(cur); LBY[cur.id] = cur; cur = null; }
  }); });
  S = Object.assign({ q: {}, done: {}, read: {}, exam: '' }, store.get(tkey(slug), {}));
  LS = null; R = null; G.last = slug; saveG(); EX.id = null; PR.i = null;
};
const chName = c => c.label || 'Kapitel ' + c.nr;
const chTitle = c => c.label ? c.title.replace(c.label, '').replace(/^[\s–-]+/, '') || c.title : c.title;

/* ---------- Lernlogik ---------- */
function daysToExam() { if (!S || !S.exam) return null; const d = Math.ceil((new Date(S.exam + 'T00:00') - new Date(dayKey() + 'T00:00')) / DAY); return d; }
// Mit Testdatum: nächster Abruf spätestens nach ≈ 30 % der Restzeit (Cepeda 2008)
function examCap(due) { const left = daysToExam(); return left != null && left > 0 ? Math.min(due, Date.now() + Math.max(1, Math.round(left * .3)) * DAY) : due; }
// Wiederholungsplan FSRS-6 (fsrs.js, übernommen aus dem Online-Stand 12.11.); alte Stufen 0–5 werden beim nächsten Abruf übernommen
const LEGACY_DAYS = [0, 1, 3, 7, 14, 30];
function memory(st) {
  if (st.s) return { s: st.s, d: st.d, last: st.t };
  if (!st.t) return null;
  return { s: Math.max(LEGACY_DAYS[st.b || 0], FSRS.W[0]), d: FSRS.initDifficulty(st.w > st.c ? 2 : 3), last: st.t };
}
function record(id, score, bonus) {
  if (G.opt.vib && navigator.vibrate) try { navigator.vibrate(score >= 1 ? 12 : score > 0 ? [10, 40, 10] : [30, 50, 30]); } catch (e) { }   // kurzes Handy-Feedback (Video „How I Make Apps FEEL 10x Better“), in Optionen abschaltbar
  const st = S.q[id] || (S.q[id] = { c: 0, w: 0 });
  const g = score >= 1 ? (bonus ? 4 : 3) : score > 0 ? 2 : 1; // FSRS-Bewertung: Nochmal/Schwer/Gut/Leicht
  const mem = FSRS.review(memory(st), g, Date.now(), G.opt.ret);
  st.c += score; st.w += 1 - score; st.ok = score >= 1; st.t = mem.last; st.s = mem.s; st.d = mem.d; st.due = examCap(mem.due);
  delete st.b;
  G.days[dayKey()] = (G.days[dayKey()] || 0) + 1; saveS(); saveG(); gainXP(score >= 1 ? 10 : score > 0 ? 5 : 2);
}
// Sicher/gemeistert: richtig und Stabilität ≥ 2 Tage (früher Stufe ≥ 2)
const solid = s => !!(s && s.ok && ((s.s || 0) >= 2 || (s.b || 0) >= 2));
/* ---------- Belohnung: XP, Level, Tagesziel-Feier ---------- */
const lvlOf = xp => Math.floor(Math.sqrt((xp || 0) / 60)) + 1;
const xpFor = l => (l - 1) * (l - 1) * 60;
function gainXP(n) {
  const before = lvlOf(G.xp); G.xp = (G.xp || 0) + n; saveG();
  const after = lvlOf(G.xp), td = G.days[dayKey()] || 0;
  if (after > before) { celebrate(); toast('Level ' + after + ' erreicht!'); }
  else if (td >= 10 && G.goalDay !== dayKey()) { G.goalDay = dayKey(); saveG(); celebrate(); toast('Tagesziel geschafft – stark!'); }
  updPill();
}
function updPill() { const p = document.getElementById('streakPill'); if (!p) return; const n = streak(), l = lvlOf(G.xp), a = xpFor(l), b = xpFor(l + 1);
  p.innerHTML = `<b>Lv ${l}</b><i class="xpbar"><i style="width:${Math.round(((G.xp || 0) - a) / (b - a) * 100)}%"></i></i>${n ? `<span>${n} ${n === 1 ? 'Tag' : 'Tage'}</span>` : ''}`; p.title = `${G.xp || 0} XP · Lernserie ${n} ${n === 1 ? 'Tag' : 'Tage'}`; }
function celebrate() {
  if (!motionOK()) return; const c = document.createElement('canvas'); c.className = 'confetti'; c.width = innerWidth; c.height = innerHeight; document.body.appendChild(c);
  const x = c.getContext('2d'), col = ['#8EC2AE', '#E3AE63', '#F3A393', '#B6E0AC', '#F2E8DD'], P = Array.from({ length: 120 }, () => ({ x: innerWidth / 2, y: innerHeight * .35, vx: (Math.random() - .5) * 14, vy: Math.random() * -13 - 4, r: Math.random() * 6 + 3, c: col[Math.random() * col.length | 0], a: Math.random() * 6 }));
  let f = 0; (function tick() { x.clearRect(0, 0, c.width, c.height); P.forEach(p => { p.vy += .38; p.x += p.vx; p.y += p.vy; p.a += .2; x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.fillStyle = p.c; x.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); x.restore(); }); if (++f < 110) requestAnimationFrame(tick); else c.remove(); })();
}
const mastered = id => solid(S.q[id]);
const isDue = id => { const s = S.q[id]; return !!(s && s.due <= Date.now()); };
function lessonLevel(l) {
  const sts = l.qs.map(id => S.q[id]); const ans = sts.filter(Boolean);
  if (!ans.length) return S.done[l.id] ? 1 : 0;
  const acc = ans.reduce((a, s) => a + s.c / (s.c + s.w), 0) / ans.length;
  if (ans.length === sts.length && ans.every(s => s.ok)) return ans.every(solid) ? 4 : 3;
  return acc >= .7 ? 2 : 1;
}
function streak() { let n = 0; const d = new Date(); if (!G.days[dayKey(d)]) d.setDate(d.getDate() - 1); while (G.days[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); } return n; }
function dueIds() { return Q.filter(q => isDue(q.id)).sort((a, b) => S.q[a.id].due - S.q[b.id].due).map(q => q.id); }
function nextAction() {
  const due = dueIds(); const next = LESSONS.find(l => !S.done[l.id]);
  if (due.length >= 5 || (due.length && !next)) return { kind: 'review', n: Math.min(8, due.length), label: 'Wiederholen', sub: `${Math.min(8, due.length)} fällige Fragen, etwa ${Math.max(2, Math.round(Math.min(8, due.length) * .4))} Minuten` };
  if (next) return { kind: 'lesson', l: next, label: S.done[next.id] ? 'Lektion wiederholen' : 'Nächste Lektion', sub: `${chName(CHBY[next.ch])}: ${next.title}, etwa 5 Minuten` };
  return { kind: 'mixed', label: 'Gemischte Prüfungsrunde', sub: '10 Fragen quer durch alle Kapitel' };
}
function runAction(a) {
  if (a.kind === 'review') startSession({ ids: dueIds().slice(0, a.n), mode: 'ueben', title: 'Wiederholung' });
  if (a.kind === 'lesson') startLesson(a.l.id);
  if (a.kind === 'mixed') startSession({ ids: pick(Q.filter(q => q.type !== 'open'), 10), mode: 'ueben', title: 'Gemischte Runde' });
}
function pick(pool, n) {
  const sc = q => { const s = S.q[q.id]; if (!s) return Math.random() + .8; if (!s.ok) return Math.random() + 1.3; return Math.random() + Math.min(1, (Date.now() - s.t) / (7 * DAY)) - .5; };
  const sorted = pool.map(q => [sc(q), q]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  return shuffle(n ? sorted.slice(0, n) : sorted).map(q => q.id);
}

/* ---------- Darstellung ---------- */
const ROOT = document.documentElement;
function applyOpt() { if (G.opt.theme === 'system') ROOT.removeAttribute('data-theme'); else ROOT.setAttribute('data-theme', G.opt.theme); ROOT.classList.toggle('no-motion', !G.opt.motion); ROOT.classList.toggle('big', !!G.opt.big); }
const motionOK = () => G.opt.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200); }
function animateBars(el) { requestAnimationFrame(() => requestAnimationFrame(() => el.querySelectorAll('.bar>i').forEach(i => i.style.width = i.style.getPropertyValue('--w')))); }
function countUp(el) { el.querySelectorAll('[data-count]').forEach(b => { const n = +b.dataset.count; if (!motionOK() || !n) { b.textContent = n; return; } const t0 = performance.now(); const f = t => { const k = Math.min(1, (t - t0) / 900); b.textContent = Math.round(n * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }); }
const ICON = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  start: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5"/>',
  lernen: '<path d="M4 4h6a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4zM20 4h-6a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h7z"/>',
  karten: '<rect x="3" y="6" width="14" height="14" rx="2"/><path d="M7 3h12a2 2 0 0 1 2 2v12"/>',
  quiz: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01"/>',
  statistik: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  pruefung: '<path d="M9 3h6l1 3h3a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h3z"/><path d="M9 13l2 2 4-4"/>',
  erklaeren: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4M7 9l3 3 4-5 3 3"/>'
};
const TVIEWS = [['start', 'Lernpfad'], ['erklaeren', 'Erklären'], ['pruefung', 'SRDP'], ['lernen', 'Lesen'], ['karten', 'Karten'], ['quiz', 'Üben'], ['statistik', 'Statistik']];
function drawNav(view) {
  const items = T ? TVIEWS.filter(([v]) => v !== 'pruefung' || (T.srdp && T.srdp.length)).map(([v, n]) => [T.slug + '/' + v, v, n]) : [['home', 'home', 'Bibliothek']];
  const html = items.map(([href, v, n]) => `<a href="#${href}" ${v === view ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[v]}</svg><span>${n}</span></a>`).join('');
  $('#tabs').innerHTML = html; $('#tabsMob').innerHTML = html; $('#tabsMob').hidden = !T;
  const p = $('#topicPill'); p.hidden = !T; if (T) { p.href = '#home'; p.title = 'Zur Bibliothek'; p.querySelector('span').textContent = T.title; }
  $('#optLink').toggleAttribute('aria-current', view === 'optionen');
  updPill();
}

/* ---------- Navigation ---------- */
let current = '';
let WANT = location.hash.slice(1);
function parse() { const h = decodeURIComponent(WANT); if (!h || h === 'home') return { view: 'home' }; if (h === 'optionen') return { view: 'optionen' }; if (h === 'neu') return { view: 'neu' }; const [slug, v] = h.split('/'); return { slug, view: ['start', 'lektion', 'erklaeren', 'pruefung', 'lernen', 'karten', 'quiz', 'spiele', 'statistik'].includes(v) ? v : 'start' }; }
function go(path) { WANT = path; let moved = false; try { if (location.hash !== '#' + path) { location.hash = path; moved = location.hash === '#' + path; } } catch (e) { } if (!moved) route(); }
const tgo = v => go(T.slug + '/' + v);
/* Themenbilder: eigene Linienzeichnungen aus dem jeweiligen Fach (kein Fremdbild), zeichnen sich beim Erscheinen */
const TART = {
  strahlentherapie: '<path d="M40 86a120 120 0 0 1 240 0"/><path d="M160 14v18"/><rect x="138" y="2" width="44" height="14" rx="4"/><path class="tl" d="M160 32 132 78M160 32l28 46M160 32v50"/><circle cx="160" cy="80" r="7"/><path d="M110 86h100"/>',
  chromatographie: '<path d="M8 86h304"/><path class="tl" d="M8 84c30 0 34-2 44-2s10-56 18-56 8 56 18 56 18 0 28 0 8-34 14-34 6 34 14 34 22 0 30 0 6-70 14-70 8 70 16 70 30 0 40 0 6-22 12-22 6 22 12 22h40"/>',
  elektrotechnik: '<path d="M40 20h80m40 0h120v62H40V20"/><path d="M120 10v20M128 14v12"/><path class="tl" d="M150 82l8-12 10 24 10-24 10 24 10-24 10 24 8-12"/><circle cx="280" cy="51" r="14"/><path d="M270 41l20 20M290 41l-20 20"/><path d="M40 20v62"/>',
  'deutsch-textsorten': '<path d="M30 30c-10 4-14 12-14 22h14v16H14V52M64 30c-10 4-14 12-14 22h14v16H48V52"/><path class="tl" d="M92 30h200M92 46h176M92 62h200M92 78h120"/>',
  wahrscheinlichkeit: '<path d="M8 88h304"/><path d="M60 88V70h24v18M84 88V48h24v40M108 88V24h24v64M132 88V14h24v74M156 88V24h24v64M180 88V48h24v40M204 88V70h24v18"/><path class="tl" d="M20 86c40 0 60-4 80-30s30-46 60-46 40 20 60 46 40 30 80 30"/>'
};
const tart = slug => `<svg viewBox="0 0 320 96" fill="none" stroke-linecap="round" stroke-linejoin="round">${TART[slug] || '<path d="M40 20h110v66H40zM170 20h110v66H170z"/><path class="tl" d="M58 40h74M58 56h60M188 40h74M188 56h52"/>'}</svg>`;
// Einblenden beim Scrollen (wie Produktseiten): nur Elemente unterhalb des sichtbaren Bereichs, nur mit Bewegung erlaubt
let RIO = null;
function reveal(root) {
  if (!root || !motionOK() || !('IntersectionObserver' in window)) return;
  RIO = RIO || new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); RIO.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
  root.querySelectorAll('.topic, .sec, .card, .sp-card, .ls-links, .figure').forEach((el, i) => { if (el.getBoundingClientRect().top < innerHeight) return; el.classList.add('rv'); el.style.setProperty('--rv-d', (i % 3) * 60 + 'ms'); RIO.observe(el); });
}
async function route() {
  const r = parse();
  try { await loadIndex(); if (r.slug && (!T || T.slug !== r.slug)) { show('home'); $('#v-home').innerHTML = '<div class="loading">Lade Thema …</div>'; await loadTopic(r.slug); } }
  catch (e) { toast('Thema konnte nicht geladen werden.'); if (r.slug) return go('home'); }
  if (r.view === 'lektion' && !LS) return tgo('start');
  if (r.view !== 'spiele' && typeof spStop === 'function') spStop();
  if (r.view !== 'erklaeren') { exStop(); document.body.classList.remove('ex-focus'); }
  const draw = () => { show(r.view); RENDER[r.view]($('#v-' + r.view)); drawNav(r.view); reveal($('#v-' + r.view)); };
  if (current && current !== r.view && document.startViewTransition && motionOK()) document.startViewTransition(draw); else draw();
  if (current !== r.view) window.scrollTo(0, 0);
  current = r.view;
}
function show(v) { document.querySelectorAll('.view').forEach(el => el.hidden = el.id !== 'v-' + v); }
const RENDER = {};

/* ---------- Bibliothek ---------- */
RENDER.home = el => {
  const prog = t => { const s = store.get(tkey(t.slug), { q: {} }); const m = Object.values(s.q || {}).filter(solid).length; return { m, p: t.count ? m / t.count : 0 }; };
  el.innerHTML = `
  <section class="room" aria-label="Lernzimmer">
    <div class="window" aria-hidden="true"><div class="rain"></div><div class="hills"></div></div>
    <div class="lights" aria-hidden="true">${Array.from({ length: 11 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div>
    <div class="glow" aria-hidden="true"></div>
    <div class="room-tutor"><a class="tutor-av big" href="#optionen" title="Lehrerin wählen" aria-label="Lehrerin wählen">${AV()}</a><span>Hallo, ich bin ${TUTOR()}.<br>Ich erklär dir den Stoff.</span></div>
    <div class="room-text"><h1>Deine Unterlagen,<br>ruhig erklärt.</h1><p>Die Tafel zeichnet mit, eine Stimme erklärt Schritt für Schritt. Danach fragt dich das Lernstudio ab – kurz, ohne Stress.</p>
      <div class="row"><button class="btn primary big" id="roomGo">Erklärstunde starten</button><button class="btn big ghost-light" id="roomPath">Zum Lernpfad</button></div></div>
  </section>
  <div class="topics">${TOPICS.map(t => { const p = prog(t); return `
    <button class="topic" style="--tc:${esc(t.accent)}" data-t="${esc(t.slug)}">
      <span class="tart" aria-hidden="true">${tart(t.slug)}</span>
      <span class="fach">${esc(t.fach)}</span><h2>${esc(t.title)}</h2><p>${esc(t.desc)}</p>
      <div class="foot"><span class="num">${t.chapters} Kapitel, ${t.count} Fragen</span><span class="num">${Math.round(p.p * 100)} % gemeistert</span></div>
      <div class="bar"><i style="--w:${p.p * 100}%"></i></div>
    </button>`; }).join('')}
    <a class="topic add" href="#neu"><span class="fach">Neues Thema</span><h3>Eigene Unterlagen hochladen</h3><p>PDF, Folien, Fotos deiner Mitschrift oder Text – die KI macht daraus Abschnitte, Fragen und Spiele.</p><span class="btn primary">Hochladen</span></a>
  </div>
  <section class="panel" style="display:grid;gap:16px">
    <h2>Warum das funktioniert</h2>
    <div class="principles">
      <div><h3>Abfragen statt Wiederlesen</h3><p class="muted">Wer sich selbst testet, behält nach einer Woche deutlich mehr als jemand, der den Stoff nochmal liest (61 % gegen 40 %).</p><a href="https://source.washu.edu/2006/03/repeated-testtaking-better-for-retention-than-repeated-studying-research-shows/" target="_blank" rel="noopener">Roediger & Karpicke 2006</a></div>
      <div><h3>Verteilt wiederholen</h3><p class="muted">Der beste Abstand wächst mit der Zeit bis zum Test. Mit Prüfungsdatum plant das Lernstudio die Wiederholungen danach.</p><a href="https://pubmed.ncbi.nlm.nih.gov/19076480/" target="_blank" rel="noopener">Cepeda et al. 2008</a></div>
      <div><h3>Bis es sitzt</h3><p class="muted">Falsche Fragen kommen in derselben Runde wieder, bis sie richtig sind, und an späteren Tagen nochmal.</p><a href="https://www.retrievalpractice.org/archive/2018/successive-relearning" target="_blank" rel="noopener">Rawson & Dunlosky</a></div>
      <div><h3>Erst raten, dann lesen</h3><p class="muted">Jede Lektion startet mit zwei Vortestfragen. Auch falsche Versuche helfen danach beim Merken.</p><a href="https://pubmed.ncbi.nlm.nih.gov/19751074/" target="_blank" rel="noopener">Richland et al. 2009</a></div>
    </div>
  </section>`;
  animateBars(el);
  const lastT = G.last && TOPICS.some(t => t.slug === G.last) ? G.last : TOPICS[0].slug;
  el.onclick = e => { if (e.target.closest('#roomGo')) return go(lastT + '/erklaeren'); if (e.target.closest('#roomPath')) return go(lastT + '/start'); const b = e.target.closest('[data-t]'); if (b) go(b.dataset.t + '/start'); };
};

/* ---------- Lernpfad (Themen-Start) ---------- */
function braggSVG() {
  const W = 600, H = 230, x0 = 46, y0 = 196, w = 530, h = 165, px = t => x0 + t * w, py = v => y0 - v * h; let ph = [], pr = [];
  for (let i = 0; i <= 120; i++) { const t = i / 120; const vph = t < .08 ? .35 + .65 * (t / .08) ** .7 : Math.exp(-(t - .08) * 1.9); ph.push([px(t), py(vph * .92)]);
    const tp = .78; const vp = t < tp ? .26 + .2 * (t / tp) ** 3 + .62 * Math.exp(-(((t - tp) / .035) ** 2)) : 1.08 * Math.exp(-(((t - tp) / .022) ** 2)); pr.push([px(t), py(Math.min(1, vp))]); }
  const d = a => 'M' + a.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Tiefendosiskurven von Photonen und Protonen mit Bragg-Peak im Tumor">
  <rect x="${px(.72)}" y="${py(1.04)}" width="${.12 * w}" height="${1.04 * h}" rx="8" fill="var(--dose-soft)"/><text x="${px(.78)}" y="${py(1.04) - 6}" text-anchor="middle" font-size="13" font-weight="700" fill="var(--dose)">Tumor</text>
  <path d="M${x0} ${y0 - h - 6}V${y0}H${x0 + w}" fill="none" stroke="var(--line)" stroke-width="1.5"/><text x="${x0 + w}" y="${y0 + 22}" text-anchor="end" font-size="13" fill="var(--muted)">Gewebetiefe</text>
  <text x="${x0 - 12}" y="${y0 - h + 4}" text-anchor="end" font-size="13" fill="var(--muted)" transform="rotate(-90 ${x0 - 12} ${y0 - h + 4})">Dosis</text>
  <path class="curve draw" d="${d(ph)}" stroke="var(--muted)" style="--len:900"/><path class="curve draw late" d="${d(pr)}" stroke="var(--accent)" style="--len:1100"/>
  <circle class="peak-dot" cx="${px(.78)}" cy="${py(.88)}" r="6" fill="var(--accent)" style="transform-origin:${px(.78)}px ${py(.88)}px"/>
  <text x="${px(.16)}" y="${py(.84)}" font-size="14" font-weight="700" fill="var(--muted)">Photonen</text><text x="${px(.5)}" y="${py(.62)}" font-size="14" font-weight="700" fill="var(--accent)">Protonen: Bragg-Peak</text></svg>`;
}
function ringSVG(p, label) { const C = 2 * Math.PI * 86; return `<svg class="ring" viewBox="0 0 200 200" role="img" aria-label="${Math.round(p * 100)} Prozent ${label}"><circle class="bg" cx="100" cy="100" r="86"/><circle class="fg" cx="100" cy="100" r="86" stroke-dasharray="${C}" stroke-dashoffset="${C}" data-off="${C * (1 - p)}"/><text x="100" y="104" text-anchor="middle" font-size="42">${Math.round(p * 100)}%</text><text x="100" y="132" text-anchor="middle" font-size="14" style="font-family:var(--body);font-weight:400;fill:var(--muted)">${label}</text></svg>`; }
const ringGo = el => requestAnimationFrame(() => requestAnimationFrame(() => el.querySelectorAll('.ring .fg').forEach(r => r.style.strokeDashoffset = r.dataset.off)));
RENDER.start = el => {
  const a = nextAction(), m = Q.filter(q => mastered(q.id)).length, due = dueIds().length, left = daysToExam();
  const open = LESSONS.filter(l => !S.done[l.id]).length, perDay = left && left > 0 ? Math.ceil(open / Math.max(1, left - 1)) : 2;
  const nextId = a.kind === 'lesson' ? a.l.id : null, done = LESSONS.length - open, pct = Q.length ? Math.round(m / Q.length * 100) : 0;
  const today = open ? `Heute ${due ? 'Wiederholung und ' : ''}${Math.min(perDay, open)} ${Math.min(perDay, open) === 1 ? 'Lektion' : 'Lektionen'}${left > 0 ? ` – dann bist du in ${left} ${left === 1 ? 'Tag' : 'Tagen'} durch.` : '.'}` : 'Alles geschafft. Jetzt hält dich die Wiederholung fit.';
  const iso = d => { const z = new Date(d); z.setMinutes(z.getMinutes() - z.getTimezoneOffset()); return z.toISOString().slice(0, 10); };
  const plus = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
  let lessonNo = 0; const td = G.days[dayKey()] || 0;
  el.innerHTML = `
  <section class="st-hero">
    <div class="st-head">
      <p class="lx-eyebrow">${esc(T.fach)}</p>
      <h1>${esc(T.title)}</h1>
      <p class="st-sub">${esc(T.desc || '')}</p>
      <div class="st-next">
        <div class="st-next-t"><small>${esc(a.label)}</small><strong>${esc(a.sub.replace(/^Kapitel [^:]+: /, "").replace(/, etwa .*$/, ""))}</strong><span>${esc((a.sub.match(/^(Kapitel [^:]+)/) || [""])[0])}${/etwa/.test(a.sub) ? " · " + esc(a.sub.replace(/^.*, (etwa .*)$/, "$1")) : ""}</span></div>
        <button class="lx-play st-go" id="goNext" aria-label="Weiterlernen">${IPLAY}</button>
      </div>
    </div>
    <div class="st-mira">
      <div class="mira-card tutor-av"><div class="mira-wrap">${AV()}</div></div>
      <div class="st-bubble"><strong>${TUTOR()}</strong><span>${esc(today)}</span><div class="st-goal"><small>Tagesziel: ${Math.min(td, 10)} von 10 Antworten${td >= 10 ? ' – geschafft!' : ''}</small><div class="bar"><i style="--w:${Math.min(100, td * 10)}%"></i></div></div>${(T.explain || []).length ? `<button class="st-link" id="goEx">Erklärstunde ansehen →</button>` : ''}</div>
    </div>
  </section>
  <section class="st-tiles">
    <div class="st-tile"><small>Gemeistert</small><div class="st-ring">${ringSVG(m / Math.max(1, Q.length), 'gemeistert')}<b class="num">${pct}<i>%</i></b></div><span>${m} von ${Q.length} Fragen</span></div>
    <div class="st-tile"><small>Fällig heute</small><b class="num big" data-count="${due}">0</b><span>${due ? 'Fragen zum Wiederholen' : 'Gerade nichts fällig'}</span></div>
    <div class="st-tile"><small>Lektionen</small><b class="num big"><span data-count="${done}">0</span><i> / ${LESSONS.length}</i></b><div class="bar"><i style="--w:${done / Math.max(1, LESSONS.length) * 100}%"></i></div></div>
    <div class="st-tile"><small>Test am</small><input type="date" id="exam" value="${esc(S.exam)}" aria-label="Datum des Tests">
      <span>${left == null ? '<button class="st-chip" data-d="1">Morgen</button><button class="st-chip" data-d="7">In 1 Woche</button>' : left > 0 ? `Noch <b>${left}</b> ${left === 1 ? 'Tag' : 'Tage'}` : left === 0 ? 'Heute ist Test – viel Erfolg!' : 'Test ist vorbei.'}</span></div>
  </section>
  <section class="st-path">
    <div class="st-path-head"><h2>Lernpfad</h2><span>2 Vortestfragen · kurz lesen · abfragen, bis es sitzt</span></div>
    ${CH.map(c => `<div class="st-ch"><h3><span>${esc(c.badge || c.nr)}</span>${esc(chTitle(c))}</h3>
      ${LESSONS.filter(l => l.ch === c.id).map(l => { const lv = lessonLevel(l); lessonNo++; return `
      <button class="lx-card st-lesson lv${lv} ${l.id === nextId ? 'next' : ''}" data-l="${esc(l.id)}">
        <span class="st-dot" aria-hidden="true">${lv >= 4 ? '✓' : String(lessonNo).padStart(2, '0')}</span>
        <span class="lx-ct"><strong>${esc(l.title)}</strong><small>${l.qs.length} Fragen · <em class="lvl">${LEVEL[lv]}</em></small></span>
        ${l.id === nextId ? '<span class="st-badge">Als Nächstes</span>' : ''}
        <span class="lx-go" aria-hidden="true">${IPLAY}</span></button>`; }).join('')}</div>`).join('')}
  </section>`;
  animateBars(el); countUp(el); ringGo(el);
  $('#exam', el).onchange = e => { S.exam = e.target.value; saveS(); RENDER.start(el); toast(S.exam ? 'Testdatum gespeichert' : 'Testdatum entfernt'); };
  el.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'goNext') runAction(a); if (b.id === 'goEx') tgo('erklaeren'); if (b.dataset.d) { S.exam = plus(+b.dataset.d); saveS(); RENDER.start(el); toast('Testdatum gespeichert'); } if (b.dataset.l) startLesson(b.dataset.l); };
};

/* ---------- Lektion: Vortest → Lesen → Abfrage ---------- */
let LS = null;
function startLesson(id) {
  const l = LBY[id]; const qs = l.qs.map(x => QBY[x]);
  const pre = shuffle(qs.filter(q => q.type === 'tf' || q.type === 'mc')).slice(0, 2).map(q => q.id);
  const main = qs.filter(q => !pre.includes(q.id)).sort((a, b) => (mastered(a.id) - mastered(b.id)) || (RECALL[a.type] - RECALL[b.type])).slice(0, 6).map(q => q.id);
  LS = { id, stage: pre.length ? 'pre' : 'read', pre, main: main.length ? main : pre };
  if (LS.stage === 'pre') R = newRun({ ids: pre, mode: 'pre', el: 'lektion', onDone: () => { LS.stage = 'read'; R = null; RENDER.lektion($('#v-lektion')); } });
  tgo('lektion');
}
function blockHTML(b) {
  if (b.t === 'p') return `<p>${esc(b.text)}</p>`;
  if (b.t === 'ul') return `<ul>${b.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`;
  if (b.t === 'steps') return `<ol class="steps">${b.items.map(i => `<li><span>${esc(i)}</span></li>`).join('')}</ol>`;
  if (b.t === 'table') return `<div class="tablewrap"><table><thead><tr>${(b.head || []).map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  if (b.t === 'merke') return `<div class="merke"><strong>Merke</strong>${esc(b.text)}</div>`;
  return '';
}
const linksHTML = (links, label = 'Zum Nachlesen') => links && links.length ? `<div class="links"><strong>${label}</strong><ul>${links.map(x => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a> <span class="muted">${esc(x.src || '')}</span></li>`).join('')}</ul></div>` : '';
// Abbildungen aus den Unterrichtsfolien (bilder.js, aus dem Online-Stand), lazy geladen; Tippen vergrößert
const photosHTML = k => ((typeof IMG !== 'undefined' && T && IMG[T.slug] && IMG[T.slug][k]) || []).map(([src, cap, from, w, h]) =>
  `<figure class="photo"><button class="zoom" data-zoom="${esc(src)}" aria-label="Abbildung vergrößern: ${esc(cap)}"><img src="${esc(src)}" alt="${esc(cap)}" width="${w}" height="${h}" loading="lazy" decoding="async"></button><figcaption class="cap">${esc(cap)} <span class="src">Quelle: ${esc(from)}</span></figcaption></figure>`).join('');
function zoom(src, alt) {
  const d = document.createElement('dialog'); d.className = 'zoombox';
  d.innerHTML = `<img src="${esc(src)}" alt="${esc(alt)}"><button class="btn" autofocus>Schließen</button>`;
  d.onclick = () => d.close(); d.onclose = () => d.remove(); document.body.append(d); d.showModal();
}
document.addEventListener('click', e => { const b = e.target.closest('[data-zoom]'); if (b) zoom(b.dataset.zoom, b.querySelector('img').alt); });
function secHTML(chId, s, withRead = true) {
  const k = chId + '|' + s.id;
  return `<article class="sec" id="s-${esc(s.id.replace(/\./g, '-'))}"><header><span class="id">${esc(/^[\d.]+$/.test(s.id) ? s.id : '')}</span><h3>${esc(s.title)}</h3>${withRead ? `<button class="btn sm read-toggle" aria-pressed="${!!S.read[k]}" data-readk="${esc(k)}">${S.read[k] ? 'Gelesen' : 'Als gelesen markieren'}</button>` : ''}</header>${s.blocks.map(blockHTML).join('')}${typeof FIG !== 'undefined' ? Object.keys(FIG).filter(k => FIG[k].topic === T.slug && FIG[k].ch === chId && FIG[k].sec === s.id).map(k => figHTML(k)).join('') : ''}${photosHTML(k)}${linksHTML(s.links)}</article>`;
}
RENDER.lektion = el => {
  const l = LBY[LS.id], c = CHBY[l.ch];
  const steps = ['Vortest', 'Lesen', 'Abfrage'], idx = { pre: 0, read: 1, quiz: 2, done: 3 }[LS.stage];
  const head = `<div class="lesson-head"><button class="btn sm ghost" id="lback">Zum Lernpfad</button><ol class="stepper">${steps.map((s, i) => `<li class="${i < idx ? 'done' : i === idx ? 'on' : ''}">${s}</li>`).join('')}</ol></div>
    <div><span class="fach-label">${esc(chName(c))}</span><h2>${esc(l.title)}</h2></div>`;
  if (LS.stage === 'pre' || LS.stage === 'quiz') { el.innerHTML = head + '<div id="runbox"></div>' + (LS.stage === 'pre' ? '<p class="muted">Vortest: einfach raten, das zählt nicht. Es macht dein Gehirn neugierig auf die Antwort.</p>' : ''); renderQ($('#runbox', el)); }
  if (LS.stage === 'read') {
    el.innerHTML = head + `<div class="content">${l.secs.map(sid => secHTML(c.id, SEC[c.id + '|' + sid], false)).join('')}</div><div class="qactions"><span class="muted">Fertig? Dann frag ich dich ab, ohne dass du nachsiehst.</span><button class="btn primary big" id="toQuiz">Zur Abfrage</button></div>`;
  }
  if (LS.stage === 'done') {
    const lv = lessonLevel(l); const nx = nextAction();
    el.innerHTML = head + `<div class="panel done-card"><div class="lvl-big lv${lv}"><span class="node"></span></div><h2>Lektion geschafft</h2><p class="muted">Stand: <strong>${LEVEL[lv]}</strong>. Die Fragen kommen in ein paar Tagen zur Wiederholung, damit sie hängen bleiben.</p><div class="row" style="justify-content:center"><button class="btn primary big" id="lnext">${esc(nx.label)}</button><button class="btn" id="lback2">Zum Lernpfad</button></div></div>`;
    if (!LS.cel) { LS.cel = true; confetti(); }
    $('#lnext', el).onclick = () => runAction(nx);
  }
  el.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'lback' || b.id === 'lback2') { R = null; LS = null; tgo('start'); }
    if (b.id === 'toQuiz') { l.secs.forEach(sid => S.read[c.id + '|' + sid] = true); saveS(); if (!LS.main.length) { S.done[l.id] = true; saveS(); LS.stage = 'done'; return RENDER.lektion(el); } LS.stage = 'quiz'; R = newRun({ ids: LS.main, mode: 'ueben', el: 'lektion', onDone: () => { S.done[l.id] = true; saveS(); LS.stage = 'done'; R = null; RENDER.lektion(el); } }); RENDER.lektion(el); window.scrollTo(0, 0); }
  };
};


/* ---------- Erklärstunden: Tafel zeichnet mit, Stimme erklärt ---------- */
const EX = { id: null, step: 0, playing: false, rate: 1, voice: true, token: 0, timer: null, qa: [], qaFor: null, asking: false };
// Claude-Fähigkeiten im Artifact: echte Claude-Stimme (tts) und Fragen an Mira (sample). Außerhalb von Claude: Browser-Stimme und Puter als Gratis-KI.
const CAP = { sample: null, tts: null, ready: false };
(async () => {
  try { if (window.claude && typeof window.claude.use === 'function') {
    const [smp, tts] = await Promise.all([window.claude.use('sample').catch(() => null), window.claude.use('tts').catch(() => null)]);
    CAP.sample = smp; CAP.tts = tts;
    if (tts) tts.onState(({ state }) => exTalk(state === 'speaking'));
  } } catch (e) { }
  CAP.ready = true;
  if (current === 'erklaeren' && EX.id && !EX.playing) RENDER.erklaeren(document.querySelector('#v-erklaeren'));
})();
let puterP = null;
function loadPuter() { if (window.puter) return Promise.resolve(); return puterP || (puterP = new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'https://js.puter.com/v2/'; sc.onload = res; sc.onerror = () => { puterP = null; rej(new Error('Puter nicht erreichbar')); }; document.head.appendChild(sc); })); }
async function askMira(q, l, step, onText) {
  const prompt = `Du bist ${TUTOR()}, eine freundliche Nachhilfelehrerin für HTL-Schüler in Österreich (Matura-Niveau). Antworte auf Deutsch, kurz (höchstens 120 Wörter), konkret und Schritt für Schritt. Bei Rechnungen: Formel, eingesetzte Werte, Ergebnis mit Einheit. Erfinde nichts; wenn du unsicher bist, sag es. Kein Markdown, nur einfacher Text.
Thema: ${T.title}. Erklärstunde: ${l.title}.
Aktueller Schritt der Erklärung: ${l.steps[step].say}

Frage: ${q}`;
  if (CAP.sample) { const r = await CAP.sample(prompt, { onText: ({ text }) => onText(text), modelTier: 'default', cache: false }); return r.text; }
  await loadPuter();
  const r = await window.puter.ai.chat(prompt);
  const c = r && r.message && r.message.content;
  const t = typeof r === 'string' ? r : Array.isArray(c) ? c.map(x => x.text || '').join('') : (c || (r && r.text) || String(r));
  onText(t); return t;
}
function exStop() { EX.playing = false; EX.token++; clearTimeout(EX.timer); try { speechSynthesis.cancel(); } catch (e) { } if (CAP.tts && EX.ttsOn) { EX.ttsOn = false; CAP.tts.stop().catch(() => { }); } exTalk(false); }
function exVoice() { try { const vs = speechSynthesis.getVoices().filter(v => /^de/i.test(v.lang)); const t = tutor();
  for (const n of t.voice) { const hit = vs.find(v => v.name.includes(n) && /natural|online|neural/i.test(v.name)) || vs.find(v => v.name.includes(n)); if (hit) return hit; }
  return vs.find(v => /de-AT/i.test(v.lang)) || vs.find(v => /female|katja|anna|hedda|vicki|petra|google/i.test(v.name)) || vs[0]; } catch (e) { return null; } }
function exSpeak(text, done) {
  const tok = ++EX.token; const fin = () => { if (tok === EX.token) { exTalk(false); done(); } };
  const fallback = () => { EX.timer = setTimeout(fin, Math.max(2500, text.length * 62 / EX.rate)); };
  if (EX.voice && CAP.tts) { EX.ttsOn = true; CAP.tts.speak(text, { voice: 'airy', rate: EX.rate, language: 'de' }).then(fin).catch(e => { if (tok !== EX.token) return; const c = e && e.code; if (c === 'not_granted' || c === 'unavailable') CAP.tts = null; if (c === 'stopped' && e.reason === 'viewer_stopped') { exStop(); const v = document.querySelector('#v-erklaeren'); v && RENDER.erklaeren(v); return; } fallback(); }); return; }
  if (!EX.voice || !('speechSynthesis' in window)) return fallback();
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'de-DE'; u.rate = tutor().rate * EX.rate; u.pitch = tutor().pitch; const v = exVoice(); if (v) u.voice = v; u.onstart = () => { if (tok === EX.token) exTalk(true); }; u.onend = fin; u.onerror = () => { if (tok === EX.token) fallback(); }; speechSynthesis.speak(u); }
  catch (e) { fallback(); }
}
const sub = s => s.replace(/([A-Za-zÄÖÜäöüͰ-Ͽ])_([A-Za-z0-9,]+)/g, '$1<tspan baseline-shift="sub" font-size="72%">$2</tspan>');
function exComp(e, st) {
  // Schaltzeichen nach IEC 60617: R = Rechteck, V = Kreis mit Strich in Leitungsrichtung, L = Kreis mit Kreuz, C = zwei Platten
  const [x1, y1] = e.a, [x2, y2] = e.b, hz = Math.abs(y2 - y1) < Math.abs(x2 - x1), mx = (x1 + x2) / 2, my = (y1 + y2) / 2, k = 'k-' + (e.c || 'ink');
  const half = e.k === 'C' ? 7 : e.k === 'R' ? 28 : 20, ux = hz ? Math.sign(x2 - x1) : 0, uy = hz ? 0 : Math.sign(y2 - y1);
  const p1 = [mx - ux * half, my - uy * half], p2 = [mx + ux * half, my + uy * half];
  const ln = (a, b) => `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" pathLength="1" class="shape ${k}"${st}/>`;
  let s = ln([x1, y1], p1) + ln(p2, [x2, y2]);
  if (e.k === 'R') { const w = hz ? 56 : 20, h = hz ? 20 : 56; s += `<rect x="${mx - w / 2}" y="${my - h / 2}" width="${w}" height="${h}" pathLength="1" class="shape ${k}"${st}/>`; }
  if (e.k === 'V' || e.k === 'L') {
    s += `<circle cx="${mx}" cy="${my}" r="20" pathLength="1" class="shape ${k}"${st}/>`;
    if (e.k === 'V') s += ln(p1, p2); else { const d = 14; s += ln([mx - d, my - d], [mx + d, my + d]) + ln([mx - d, my + d], [mx + d, my - d]); }
  }
  if (e.k === 'C') { const q = 22; s += hz ? ln([p1[0], my - q], [p1[0], my + q]) + ln([p2[0], my - q], [p2[0], my + q]) : ln([mx - q, p1[1]], [mx + q, p1[1]]) + ln([mx - q, p2[1]], [mx + q, p2[1]]); }
  return s;
}
function exEl(e, i, anim) {
  const dl = Math.min(i * .45, 5).toFixed(2), st = anim ? ` style="--dl:${dl}s"` : '';
  const k = 'k-' + (e.c || 'ink');
  if (e.t === 'text') return `<text x="${e.x}" y="${e.y}" font-size="${e.size || 24}" class="${k}"${st}>${sub(esc(e.s))}</text>`;
  if (e.t === 'tex') { const s = e.s || 9, svg = e.svg.replace(/width="[^"]+"/, `width="${(e.w * s).toFixed(1)}"`).replace(/height="[^"]+"/, `height="${(e.h * s).toFixed(1)}"`).replace(/style="[^"]*"/, '');
    return `<g transform="translate(${e.x} ${e.y})"><g class="tex ${k}"${st}>${svg}</g></g>`; }
  if (e.t === 'comp') return exComp(e, st);
  const cls = `shape ${k}${e.fill ? ' fill' : ''}${e.dash ? ' dash' : ''}`;
  if (e.t === 'line') return `<line x1="${e.p[0]}" y1="${e.p[1]}" x2="${e.p[2]}" y2="${e.p[3]}" pathLength="1" class="${cls}"${e.arrow ? ` marker-end="url(#ar-${e.c || 'ink'})"` : ''}${st}/>`;
  if (e.t === 'circle') return `<circle cx="${e.x}" cy="${e.y}" r="${e.r}" pathLength="1" class="${cls}"${st}/>`;
  if (e.t === 'rect') return `<rect x="${e.x}" y="${e.y}" width="${e.w}" height="${e.h}" rx="6" pathLength="1" class="${cls}"${st}/>`;
  if (e.t === 'path') return `<path d="${e.d}" pathLength="1" class="${cls}" style="--d:1.6s${anim ? `;--dl:${dl}s` : ''}"/>`;
  return '';
}
function exBoard(l, n) {
  let first = 0; for (let i = 0; i <= n; i++) if (l.steps[i].clear) first = i;
  const old = l.steps.slice(first, n).flatMap(s => s.draw).map((e, i) => exEl(e, i, false)).join('');
  const nd = l.steps[n].draw.length, now = l.steps[n].draw.map((e, i) => exEl(e, i * Math.min(1, 9 / Math.max(1, nd)), true)).join('');
  const marks = ['ink', 'accent', 'dose', 'good', 'bad', 'muted'].map(c => `<marker id="ar-${c}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="k-${c}" style="stroke:none"/></marker>`).join('');
  const grid = '';
  return `<svg viewBox="0 0 800 450" role="img" aria-label="Tafelbild: ${esc(l.title)}, Schritt ${n + 1}"><defs>${marks}</defs><rect class="paper" width="800" height="450"/>${grid}<g>${old}</g><g class="new" key="${n}">${now}</g></svg>`;
}
function exQuizIds(l) {
  const pool = Q.filter(q => l.secs.includes(q.ch + '|' + q.sec) && q.type !== 'open');
  return pick(pool, 3);
}
/* Lehrerinnen zur Auswahl (wie bei Study With Mommy, eigene Figuren). Bilder: img/tutors/<id>_ruhig|_spricht|_zu.webp */
const TUTORS = [
  { id: 'mira', name: 'Mira', look: 'Braune Haare, Brille, grüne Strickjacke', base: 'img/mira_ruhig.webp', mouth: true, voice: ['Ingrid', 'Katja', 'Seraphina', 'Amala'], pitch: 1, rate: .95 },
  { id: 'nora', name: 'Nora', look: 'Rote Locken, weißer Laborkittel', voice: ['Seraphina', 'Katja', 'Amala'], pitch: 1.02, rate: .97 },
  { id: 'sofia', name: 'Sofia', look: 'Dunkle Locken, cremefarbener Pullover', voice: ['Amala', 'Katja', 'Seraphina'], pitch: 1, rate: .95 },
  { id: 'lena', name: 'Lena', look: 'Blonder Zopf, Brille, blauer Hoodie', voice: ['Katja', 'Ingrid', 'Amala'], pitch: 1.05, rate: 1 },
  { id: 'raven', name: 'Raven', look: 'Goth: schwarze Haare, dunkler Lippenstift, Samtpullover', voice: ['Seraphina', 'Amala', 'Katja'], pitch: .9, rate: .92 }
];
TUTORS.forEach(t => { if (!t.base) { t.base = `img/tutors/${t.id}_ruhig.webp`; t.talk = `img/tutors/${t.id}_spricht.webp`; t.blink = `img/tutors/${t.id}_zu.webp`; } });
let TREADY = ['mira'];
fetch('img/tutors/ready.json').then(r => r.ok ? r.json() : []).then(a => { TREADY = ['mira', ...a]; }).catch(() => { });
const tutor = () => TUTORS.find(t => t.id === G.opt.tutor && TREADY.includes(t.id)) || TUTORS[0];
const AV = () => { const t = tutor(); return t.mouth
  ? `<span class="mira" aria-hidden="true"><img class="mira-base" src="${t.base}" alt="" decoding="async"><img class="mira-mouth" src="img/mira_mund.png" alt=""></span>`
  : `<span class="mira t-${t.id}" aria-hidden="true"><img class="mira-base" src="${t.base}" alt="" decoding="async"><img class="t-talk" src="${t.talk}" alt="" decoding="async"><img class="t-blink" src="${t.blink}" alt="" decoding="async"></span>`; };
const TUTOR = () => tutor().name;
const exMin = l => Math.max(2, Math.round(l.steps.reduce((a, s) => a + s.say.length, 0) / 900));
const ICX = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const IPLAY = '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>';
const IPAUSE = '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><rect x="6" y="5" width="4.2" height="14" rx="1.3"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.3"/></svg>';
const IPREV = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M17 6.2v11.6a.9.9 0 0 1-1.4.75L7.3 12.75a.9.9 0 0 1 0-1.5l8.3-5.8A.9.9 0 0 1 17 6.2z"/><rect x="5" y="6" width="2.2" height="12" rx="1"/></svg>';
const INEXT = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M7 6.2v11.6a.9.9 0 0 0 1.4.75l8.3-5.8a.9.9 0 0 0 0-1.5L8.4 5.45A.9.9 0 0 0 7 6.2z"/><rect x="16.8" y="6" width="2.2" height="12" rx="1"/></svg>';
const IVOICE = on => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" fill="currentColor"/>${on ? '<path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>' : '<path d="M16 9.5l5 5M21 9.5l-5 5"/>'}</svg>`;
function exTalk(on) { document.querySelectorAll('.tutor-av').forEach(e => e.classList.toggle('talk', on)); }
RENDER.erklaeren = el => {
  const list = T.explain || [];
  const l = list.find(x => x.id === EX.id);
  document.body.classList.toggle('ex-focus', !!l);
  if (!l) {
    el.innerHTML = `<div class="lx-intro"><div class="tutor-av big">${AV()}</div><div><p class="lx-eyebrow">${esc(T.title)}</p><h2>Erklärstunden mit ${TUTOR()}</h2><p class="muted">Lehn dich zurück: ${TUTOR()} erklärt, die Tafel zeichnet mit. Danach festigst du alles mit 3 Fragen.</p></div></div>
    ${list.length ? `<div class="lx-list">${list.map((x, i) => `<button class="lx-card" data-ex="${esc(x.id)}"><span class="lx-num">${String(i + 1).padStart(2, '0')}</span><span class="lx-ct"><strong>${esc(x.title)}</strong><small>${x.steps.length} Schritte · ca. ${exMin(x)} min${S.ex && S.ex[x.id] ? ' · <b>angesehen</b>' : ''}</small></span><span class="lx-go" aria-hidden="true">${IPLAY}</span></button>`).join('')}</div>`
      : '<div class="panel"><p class="muted">Für dieses Thema gibt es noch keine Erklärstunden.</p></div>'}`;
    el.onclick = e => { const b = e.target.closest('[data-ex]'); if (b) { EX.id = b.dataset.ex; EX.step = 0; window.scrollTo(0, 0); RENDER.erklaeren(el); } };
    return;
  }
  const n = EX.step, last = l.steps.length - 1, end = n > last, cur = Math.min(n, last);
  if (EX.qaFor !== l.id) { EX.qa = []; EX.qaFor = l.id; }
  const aiOK = CAP.ready && (CAP.sample || !window.claude);
  EX.chk = EX.chk || {}; const ck = !end && l.steps[cur].check, ckey = l.id + ':' + cur, ans = EX.chk[ckey];
  const chkHTML = ck ? `<div class="chk"><small>Was glaubst du?</small><strong>${esc(ck.q)}</strong>${ans == null ? `<div class="chk-opts">${ck.options.map((o, i) => `<button class="chk-o" data-ck="${i}">${esc(o)}</button>`).join('')}</div>` : `<p class="chk-fb ${ans === ck.answer ? 'ok' : 'no'}">${ans === ck.answer ? 'Richtig! ' : 'Nicht ganz – richtig ist: ' + esc(ck.options[ck.answer]) + '. '}${esc(ck.explain)}</p><button class="btn primary sm" id="exCont">Weiter</button>`}</div>` : '';
  el.innerHTML = `<div class="lx">
  <div class="lx-top"><button class="lx-icon" id="exBack" aria-label="Erklärstunde schließen">${ICX}</button>
    <div class="lx-title"><small>${esc(T.title)}</small><strong>${esc(l.title)}</strong></div>
    <div class="lx-seg" aria-label="Fortschritt">${l.steps.map((s, i) => `<i class="${i < n || end ? 'done' : i === n ? 'cur' : ''}"></i>`).join('')}</div>
    <span class="lx-count num">${end ? 'Fertig' : `${n + 1} von ${l.steps.length}`}</span></div>
  <div class="lx-stage">
    <div class="board" id="board">${exBoard(l, cur)}</div>
    <aside class="lx-side">
      <div class="mira-card tutor-av"><div class="mira-wrap">${AV()}</div><div class="mira-name"><strong>${TUTOR()}</strong><small>${EX.asking ? 'denkt nach …' : end ? 'Stunde beendet' : EX.playing ? (EX.voice ? 'erklärt gerade …' : 'liest mit …') : 'pausiert – drück Play'}</small></div></div>
      <div class="transcript" id="tr">${l.steps.slice(0, cur + 1).map((s, i) => `<p class="${i === cur && !end && !EX.qa.length ? 'now' : ''}">${esc(s.say)}</p>`).join('')}${EX.qa.map(x => `<div class="qa"><p class="qa-q">${esc(x.q)}</p><p class="qa-a" ${x.live ? 'id="qaLive"' : ''}>${x.a ? esc(x.a).replace(/\n/g, '<br>') : '<span class="dots"><i></i><i></i><i></i></span>'}</p></div>`).join('')}</div>
      ${chkHTML}
      ${aiOK ? `<form class="ask" id="exAsk"><input id="exQ" type="text" autocomplete="off" placeholder="Frag ${TUTOR()} zu diesem Schritt …" aria-label="Frage an ${TUTOR()}" ${EX.asking ? 'disabled' : ''}><button class="ask-btn" ${EX.asking ? 'disabled' : ''} aria-label="Frage senden"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></form>${CAP.sample ? '' : '<p class="ask-note">Gratis-KI über Puter – beim ersten Mal kurz anmelden.</p>'}` : ''}
      ${end ? `<div class="ex-done"><strong>Gut gemacht!</strong><span class="muted">Jetzt aus dem Kopf abrufen – 3 Fragen festigen es am besten.</span><button class="btn primary" id="exQuiz">3 Fragen beantworten</button><button class="btn sm ghost" id="exAgain">Nochmal ansehen</button></div>` : ''}
    </aside>
  </div>
  ${end ? '' : `<div class="lx-bar" role="toolbar" aria-label="Steuerung">
    <div class="seg lx-rate" id="exRate">${[[.8, '0,8×'], [1, '1×'], [1.25, '1,25×']].map(([v, t]) => `<button aria-pressed="${EX.rate === v}" data-v="${v}">${t}</button>`).join('')}</div>
    <div class="lx-main"><button class="lx-icon" id="exPrev" ${n ? '' : 'disabled'} aria-label="Schritt zurück">${IPREV}</button>
    <button class="lx-play" id="exPlay" aria-label="${EX.playing ? 'Pause' : 'Abspielen'}">${EX.playing ? IPAUSE : IPLAY}</button>
    <button class="lx-icon" id="exNext" aria-label="Nächster Schritt">${INEXT}</button></div>
    <button class="lx-icon lx-voice" id="exVoice" aria-pressed="${EX.voice}" aria-label="Stimme ${EX.voice ? 'aus' : 'ein'}schalten">${IVOICE(EX.voice)}</button>
  </div><p class="lx-keys">Leertaste Start/Pause · ← → Schritt</p>`}
  </div>`;
  const tr = $('#tr', el); if (tr) tr.scrollTop = tr.scrollHeight;
  const go2 = i => { exStop(); EX.step = i; if (i > last) { S.ex = S.ex || {}; if (!S.ex[l.id]) { S.ex[l.id] = true; saveS(); gainXP(40); celebrate(); } } RENDER.erklaeren(el); };
  const playFrom = i => { EX.playing = true; EX.step = i; RENDER.erklaeren(el); exSpeak(l.steps[i].say, () => { if (!EX.playing) return; if (l.steps[i].check && (EX.chk || {})[l.id + ':' + i] == null) { EX.playing = false; RENDER.erklaeren(el); return; } if (i < last) playFrom(i + 1); else { EX.playing = false; go2(last + 1); } }); };
  const form = $('#exAsk', el);
  if (form) form.onsubmit = async e => {
    e.preventDefault(); const q = $('#exQ', el).value.trim(); if (!q || EX.asking) return;
    exStop(); EX.asking = true; const item = { q, a: '', live: true }; EX.qa.push(item); RENDER.erklaeren(el);
    const show = t => { item.a = t; const p = document.getElementById('qaLive'); if (p) { p.innerHTML = esc(t).replace(/\n/g, '<br>'); const t2 = $('#tr', el); if (t2) t2.scrollTop = t2.scrollHeight; } };
    try { const t = await askMira(q, l, cur, show); item.a = t || item.a || '(keine Antwort)'; }
    catch (err) { item.a = err && err.code === 'not_granted' ? 'Du hast die Fragen an ' + TUTOR() + ' nicht erlaubt. Du kannst das im Menü „Berechtigungen“ des Artifacts ändern.' : err && err.code === 'rate_limited' ? 'Gerade zu viele Fragen – probier es in einer Minute nochmal.' : 'Das hat nicht geklappt: ' + ((err && err.message) || 'unbekannter Fehler'); }
    item.live = false; EX.asking = false; RENDER.erklaeren(el);
    if (EX.voice && CAP.tts && item.a) { EX.ttsOn = true; CAP.tts.speak(item.a.slice(0, 1900), { voice: 'airy', rate: EX.rate, language: 'de' }).catch(() => { }); }
    const qi = $('#exQ', el); qi && qi.focus();
  };
  el.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'exBack') { exStop(); EX.id = null; RENDER.erklaeren(el); }
    if (b.id === 'exPlay') { if (EX.playing) { exStop(); RENDER.erklaeren(el); } else playFrom(n); }
    if (b.id === 'exNext') { const p = EX.playing; exStop(); if (p && n < last) playFrom(n + 1); else go2(n + 1); }
    if (b.id === 'exPrev') { const p = EX.playing; exStop(); if (p) playFrom(n - 1); else go2(n - 1); }
    if (b.dataset.v && b.closest('#exRate')) { EX.rate = +b.dataset.v; const p = EX.playing; exStop(); if (p) playFrom(n); else RENDER.erklaeren(el); }
    if (b.id === 'exVoice') { EX.voice = !EX.voice; const p = EX.playing; exStop(); if (p) playFrom(n); else RENDER.erklaeren(el); }
    if (b.dataset.ck != null && ck) { EX.chk[ckey] = +b.dataset.ck; exStop(); RENDER.erklaeren(el); G.days[dayKey()] = (G.days[dayKey()] || 0) + 1; saveG(); gainXP(+b.dataset.ck === ck.answer ? 10 : 3); }
    if (b.id === 'exCont') { if (n < last) playFrom(n + 1); else go2(last + 1); }
    if (b.id === 'exAgain') { Object.keys(EX.chk).forEach(k => k.startsWith(l.id + ':') && delete EX.chk[k]); go2(0); }
    if (b.id === 'exQuiz') { const ids = exQuizIds(l); exStop(); EX.id = null; document.body.classList.remove('ex-focus'); startSession({ ids, mode: 'ueben', title: 'Festigen: ' + l.title }); }
  };
};

/* ---------- SRDP-Aufgaben (BMBWF-Aufgabenpool, aus deinen Übungsblättern) ---------- */
const PR = { i: null, hint: 0, sol: false, qa: [], asking: false };
const PR_RATE = { ok: ['Richtig', 'good'], part: ['Teilweise', 'dose'], no: ['Nochmal', 'bad'] };
RENDER.pruefung = el => {
  const L = T.srdp || []; S.srdp = S.srdp || {};
  if (!L.length) { el.innerHTML = '<div class="panel"><p class="muted">Für dieses Thema gibt es noch keine SRDP-Aufgaben.</p></div>'; return; }
  if (PR.i == null) {
    const cnt = k => L.filter(x => S.srdp[x.code] === k).length, done = cnt('ok') + cnt('part') + cnt('no');
    const firstOpen = L.findIndex(x => S.srdp[x.code] !== 'ok');
    let g = '';
    el.innerHTML = `<div class="lx-intro"><div class="tutor-av big">${AV()}</div><div><p class="lx-eyebrow">BMBWF-Aufgabenpool · aus deinen Übungsblättern</p><h2>SRDP-Training</h2><p class="muted">${L.length} echte Maturaaufgaben. Erst selbst rechnen, dann Tipp holen, dann die offizielle Lösung vergleichen und ehrlich bewerten.</p></div></div>
    <div class="pr-stats"><span><b>${cnt('ok')}</b> richtig</span><span><b>${cnt('part')}</b> teilweise</span><span><b>${cnt('no')}</b> nochmal</span><span><b>${L.length - done}</b> offen</span>${firstOpen >= 0 ? `<button class="btn primary" data-pi="${firstOpen}">${done ? 'Weitermachen' : 'Mit Aufgabe 1 starten'}</button>` : ''}${cnt('no') + cnt('part') ? `<button class="btn" id="prRedo">Nur Fehler üben</button>` : ''}</div>
    <div class="lx-list">${L.map((x, i) => { const head = x.group !== g ? `<h3 class="pr-group">${esc(x.group)}</h3>` : ''; g = x.group; const r = S.srdp[x.code];
      return head + `<button class="lx-card pr-card" data-pi="${i}"><span class="st-dot ${r ? 'r-' + r : ''}">${r === 'ok' ? '✓' : String(x.nr).padStart(2, '0')}</span><span class="lx-ct"><strong>${esc(x.name)}</strong><small>${esc(x.code.replace('_', ' '))}${r ? ' · ' + PR_RATE[r][0] : ''}</small></span><span class="lx-go" aria-hidden="true">${IPLAY}</span></button>`; }).join('')}</div>
    <p class="muted small pr-src">Quelle: BMBWF, Aufgabenpool für die SRDP in Angewandter Mathematik (<a href="https://aufgabenpool.srdp.at/" target="_blank" rel="noopener">aufgabenpool.srdp.at</a>). Tipps und Kurzlösungen: Lernstudio, nachgerechnet. Videolösungen zu vielen Pool-Aufgaben (GeoGebra und Taschenrechner): <a href="https://www.mathago.at/" target="_blank" rel="noopener">mathago.at</a>.</p>`;
    el.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.pi) { PR.i = +b.dataset.pi; PR.hint = 0; PR.sol = false; PR.qa = []; window.scrollTo(0, 0); RENDER.pruefung(el); } if (b.id === 'prRedo') { const i = L.findIndex(x => S.srdp[x.code] === 'no' || S.srdp[x.code] === 'part'); PR.i = i; PR.hint = 0; PR.sol = false; PR.qa = []; RENDER.pruefung(el); } };
    return;
  }
  const x = L[PR.i], img = (a, alt) => `<img src="img/srdp/${a[0]}" width="${a[1]}" height="${a[2]}" alt="${esc(alt)}" loading="lazy">`;
  const fsvg = x.f.svg.replace(/width="[^"]+"/, `width="${(x.f.w * 1.25).toFixed(2)}ex"`).replace(/height="[^"]+"/, `height="${(x.f.h * 1.25).toFixed(2)}ex"`);
  const aiOK = CAP.ready && (CAP.sample || !window.claude);
  el.innerHTML = `<div class="pr">
    <div class="lx-top"><button class="lx-icon" id="prBack" aria-label="Zur Übersicht">${ICX}</button>
      <div class="lx-title"><small>${esc(x.group)} · ${esc(x.code.replace('_', ' '))}</small><strong>Aufgabe ${x.nr}: ${esc(x.name)}</strong></div>
      <div class="lx-seg">${L.map((y, i) => `<i class="${i === PR.i ? 'cur' : S.srdp[y.code] ? 'done' : ''}"></i>`).join('')}</div><span class="lx-count num">${PR.i + 1} von ${L.length}</span></div>
    <div class="pr-stage">
      <div class="pr-paper">${x.task.map(a => img(a, 'Aufgabe ' + x.name)).join('')}</div>
      <aside class="lx-side pr-side">
        <div class="pr-steps">
          <p class="pr-lead">1. Rechne selbst auf Papier.</p>
          ${x.hints.map((h, i) => i < PR.hint ? `<div class="pr-hint"><small>${/^Technologie/.test(h) ? 'GeoGebra / TI' : 'Tipp ' + (i + 1)}</small><p>${esc(h.replace(/^Technologie: /, ''))}</p></div>` : '').join('')}
          ${PR.hint < x.hints.length && !PR.sol ? `<button class="btn" id="prHint">${/^Technologie/.test(x.hints[PR.hint]) ? 'Rechner-Befehl zeigen' : 'Tipp ' + (PR.hint + 1) + ' zeigen'}</button>` : ''}
          ${PR.sol ? `<div class="pr-kurz"><small>Ergebnis</small><p>${esc(x.kurz)}</p><div class="pr-f">${fsvg}</div></div>
            <p class="pr-lead">Wie ist es gelaufen?</p><div class="pr-rate">${Object.entries(PR_RATE).map(([k, [t, c]]) => `<button class="btn rate-${c} ${S.srdp[x.code] === k ? 'on' : ''}" data-r="${k}">${t}</button>`).join('')}</div>`
          : `<button class="btn primary" id="prSol">Lösung zeigen</button>`}
        </div>
        ${PR.qa.map(q => `<div class="qa"><p class="qa-q">${esc(q.q)}</p><p class="qa-a" ${q.live ? 'id="qaLive"' : ''}>${q.a ? esc(q.a).replace(/\n/g, '<br>') : '<span class="dots"><i></i><i></i><i></i></span>'}</p></div>`).join('')}
        ${aiOK ? `<form class="ask" id="prAsk"><input id="prQ" type="text" autocomplete="off" placeholder="Frag ${TUTOR()} zu dieser Aufgabe …" ${PR.asking ? 'disabled' : ''}><button class="ask-btn" ${PR.asking ? 'disabled' : ''} aria-label="Frage senden"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></form>` : ''}
      </aside>
    </div>
    ${PR.sol ? `<div class="pr-sol"><h3>Offizielle Lösung</h3>${x.sol.map(a => img(a, 'Lösung ' + x.name)).join('')}</div>` : ''}
    <div class="pr-nav"><button class="btn" id="prPrev" ${PR.i ? '' : 'disabled'}>← Vorige</button><button class="btn primary" id="prNext">${PR.i < L.length - 1 ? 'Nächste Aufgabe →' : 'Zur Übersicht'}</button></div>
  </div>`;
  const f = $('#prAsk', el);
  if (f) f.onsubmit = async e => {
    e.preventDefault(); const q = $('#prQ', el).value.trim(); if (!q || PR.asking) return;
    PR.asking = true; const it = { q, a: '', live: true }; PR.qa.push(it); RENDER.pruefung(el);
    const ctx = { title: 'SRDP-Aufgabe ' + x.name + ' (' + x.code + ')', steps: [{ say: 'Tipps: ' + x.hints.join(' ') + (PR.sol ? ' Offizielle Kurzlösung: ' + x.kurz : ' (Lösung noch nicht aufgedeckt – verrate das Endergebnis nicht, gib nur Hilfe zum nächsten Schritt.)') }] };
    try { it.a = await askMira(q, ctx, 0, t => { it.a = t; const p = document.getElementById('qaLive'); if (p) p.innerHTML = esc(t).replace(/\n/g, '<br>'); }) || it.a; }
    catch (err) { it.a = err && err.code === 'not_granted' ? 'Fragen an ' + TUTOR() + ' sind nicht erlaubt (Menü „Berechtigungen“ des Artifacts).' : 'Das hat nicht geklappt: ' + ((err && err.message) || 'Fehler'); }
    it.live = false; PR.asking = false; RENDER.pruefung(el);
  };
  el.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'prBack') { PR.i = null; RENDER.pruefung(el); }
    if (b.id === 'prHint') { PR.hint++; RENDER.pruefung(el); }
    if (b.id === 'prSol') { PR.sol = true; PR.hint = x.hints.length; RENDER.pruefung(el); requestAnimationFrame(() => { const s = $('.pr-sol', el); s && s.scrollIntoView({ behavior: motionOK() ? 'smooth' : 'auto', block: 'start' }); }); }
    if (b.dataset.r) { const was = S.srdp[x.code]; S.srdp[x.code] = b.dataset.r; saveS(); G.days[dayKey()] = (G.days[dayKey()] || 0) + 1; saveG(); if (!was) gainXP(b.dataset.r === 'ok' ? 30 : b.dataset.r === 'part' ? 15 : 8); RENDER.pruefung(el); toast(PR_RATE[b.dataset.r][0] + ' gespeichert'); }
    if (b.id === 'prPrev') { PR.i--; PR.hint = 0; PR.sol = false; PR.qa = []; RENDER.pruefung(el); window.scrollTo(0, 0); }
    if (b.id === 'prNext') { if (PR.i < L.length - 1) { PR.i++; PR.hint = 0; PR.sol = false; PR.qa = []; } else PR.i = null; RENDER.pruefung(el); window.scrollTo(0, 0); }
  };
};

/* ---------- Lesen ---------- */
const L = { ch: null, q: '' };
const secText = s => s.title + ' ' + s.blocks.map(b => [b.text, ...(b.items || []), ...(b.head || []), ...((b.rows || []).flat())].join(' ')).join(' ');
RENDER.lernen = el => {
  if (!L.ch || !CHBY[L.ch]) L.ch = CH[0].id; const c = CHBY[L.ch];
  el.innerHTML = `
  <div class="section-head"><h2>${esc(chName(c))}: ${esc(chTitle(c))}</h2><input class="search" id="lsearch" type="search" placeholder="Im ganzen Thema suchen" value="${esc(L.q)}" style="max-width:380px" aria-label="Im Stoff suchen"></div>
  <div class="learn">
    <nav class="toc" aria-label="Inhalt">${CH.map(k => `<button class="${k.id === c.id ? 'on' : ''}" data-ch="${k.id}"><span>${esc(chName(k))}</span></button>` + (k.id === c.id ? k.sections.map(s => `<button class="sub" data-sec="${esc(s.id)}"><span>${esc(s.title)}</span>${S.read[k.id + '|' + s.id] ? '<span class="tick">✓</span>' : ''}</button>`).join('') : '')).join('')}</nav>
    <div class="content"><select class="toc-select" id="chsel" aria-label="Kapitel wählen">${CH.map(k => `<option value="${k.id}" ${k.id === c.id ? 'selected' : ''}>${esc(chName(k))}: ${esc(chTitle(k))}</option>`).join('')}</select><div id="lbody" class="content"></div></div>
  </div>`;
  const body = $('#lbody', el);
  const draw = () => {
    const q = L.q.trim().toLowerCase();
    if (q.length >= 2) { const hits = []; CH.forEach(k => k.sections.forEach(s => { const tx = secText(s), i = tx.toLowerCase().indexOf(q); if (i >= 0) hits.push({ k, s, snip: tx.slice(Math.max(0, i - 60), i + 90) }); }));
      const hl = h => h.replace(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), m => `<mark>${m}</mark>`);
      body.innerHTML = `<div class="hits"><p class="muted">${hits.length} Treffer</p>${hits.map(h => `<button class="hit" data-goto="${h.k.id}|${esc(h.s.id)}"><strong>${esc(chName(h.k))}, ${esc(h.s.title)}</strong><small>…${hl(esc(h.snip))}…</small></button>`).join('')}</div>`; return; }
    body.innerHTML = linksHTML(c.links, 'Zum Nachlesen im Internet') + c.sections.map(s => secHTML(c.id, s)).join('');
  };
  draw();
  $('#lsearch', el).oninput = e => { L.q = e.target.value; draw(); };
  $('#chsel', el).onchange = e => { L.ch = e.target.value; L.q = ''; RENDER.lernen(el); window.scrollTo(0, 0); };
  if (L.focus) { const t = $('#s-' + L.focus.replace(/\./g, '-'), el); L.focus = null; t && requestAnimationFrame(() => t.scrollIntoView()); }
  el.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.ch) { L.ch = b.dataset.ch; L.q = ''; RENDER.lernen(el); window.scrollTo(0, 0); }
    if (b.dataset.sec) { const t = $('#s-' + b.dataset.sec.replace(/\./g, '-'), el); t && t.scrollIntoView({ behavior: motionOK() ? 'smooth' : 'auto' }); }
    if (b.dataset.goto) { const [ch, sec] = b.dataset.goto.split('|'); L.ch = ch; L.q = ''; L.focus = sec; RENDER.lernen(el); }
    if (b.dataset.readk) { const k = b.dataset.readk; if (S.read[k]) delete S.read[k]; else S.read[k] = true; saveS(); b.setAttribute('aria-pressed', !!S.read[k]); b.textContent = S.read[k] ? 'Gelesen' : 'Als gelesen markieren'; }
  };
};

/* ---------- Karteikarten ---------- */
const K = { chapters: null, list: null, flipped: false };
function buildDeck() { const pool = Q.filter(q => (q.type === 'open' || q.type === 'cloze') && K.chapters.includes(q.ch)); const due = pool.filter(q => isDue(q.id)); const fresh = shuffle(pool.filter(q => !S.q[q.id])); return due.concat(fresh).slice(0, 12).map(q => q.id); }
RENDER.karten = el => {
  if (!K.chapters || !K.chapters.every(c => CHBY[c])) { K.chapters = CH.map(c => c.id); K.list = null; }
  if (!K.list) K.list = buildDeck();
  const id = K.list[0], q = id && QBY[id];
  el.innerHTML = `
  <div class="section-head"><div><h2>Karteikarten</h2><p class="muted">Erst selbst antworten, dann umdrehen (Leertaste). Runden haben höchstens 12 Karten.</p></div><span class="tag num">${K.list.length} übrig</span></div>
  <div class="chips">${CH.map(c => `<button class="chip" aria-pressed="${K.chapters.includes(c.id)}" data-c="${c.id}">${esc(chName(c))}</button>`).join('')}</div>
  ${q ? `<div class="flash-wrap"><button class="flash ${K.flipped ? 'flipped' : ''}" id="flash" aria-label="Karte umdrehen"><div class="flash-inner">
    <div class="face front"><small>${esc(chName(CHBY[q.ch]))}</small><div class="q">${q.type === 'cloze' ? esc(q.q).replace('___', '<span style="color:var(--accent)">_____</span>') : esc(q.q)}</div><small>Antwort laut sagen oder denken, dann umdrehen</small></div>
    <div class="face back"><div class="a">${q.type === 'cloze' ? `<p class="big-answer">${esc(q.answers[0])}</p>` : `<p>${esc(q.answer)}</p>`}${q.explain ? `<p class="muted" style="margin-top:10px">${esc(q.explain)}</p>` : ''}</div></div></div></button>
    <div class="rate" id="rate" ${K.flipped ? '' : 'hidden'}><button class="btn" data-r="0">Nochmal<small>gleich wieder</small></button><button class="btn" data-r="1">Schwer<small>bald</small></button><button class="btn" data-r="2">Gut<small>in ein paar Tagen</small></button><button class="btn" data-r="3">Leicht<small>viel später</small></button></div></div>`
    : `<div class="panel" style="text-align:center;display:grid;gap:12px;justify-items:center"><h3>Runde geschafft</h3><p class="muted">Gerade ist nichts mehr fällig.</p><button class="btn primary" id="knew">Neue Runde</button></div>`}`;
  el.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.c) { const c = b.dataset.c; K.chapters = K.chapters.includes(c) ? K.chapters.filter(x => x !== c) : K.chapters.concat(c); if (!K.chapters.length) K.chapters = [c]; K.list = null; K.flipped = false; RENDER.karten(el); }
    if (b.id === 'flash') flip(); if (b.id === 'knew') { K.list = null; RENDER.karten(el); } if (b.dataset.r) rateCard(+b.dataset.r);
  };
};
function flip() { if (current !== 'karten' || !K.list || !K.list.length) return; K.flipped = !K.flipped; $('#flash').classList.toggle('flipped', K.flipped); $('#rate').hidden = !K.flipped; }
function rateCard(r) { const id = K.list.shift(); record(id, [0, .5, 1, 1][r], r === 3); if (r === 0) K.list.splice(Math.min(3, K.list.length), 0, id); K.flipped = false; RENDER.karten($('#v-karten')); }

/* ---------- Üben (freies Quiz und Test) ---------- */
const QS = { chapters: null, types: Object.keys(TYPES), count: 10, mode: 'ueben', time: 0, weak: false };
let R = null;
const poolFor = o => Q.filter(q => o.chapters.includes(q.ch) && o.types.includes(q.type) && (!o.weak || (S.q[q.id] && !S.q[q.id].ok)));
function newRun(o) { return { list: o.ids.slice(), i: 0, mode: o.mode, time: o.time || 0, first: {}, rep: {}, t0: Date.now(), state: null, el: o.el || 'quiz', onDone: o.onDone, title: o.title || '' }; }
function startSession(o) { if (!o.ids.length) return toast('Keine Fragen für diese Auswahl.'); R = newRun(o); LS = null; tgo('quiz'); }
RENDER.quiz = el => { if (!QS.chapters || !QS.chapters.every(c => CHBY[c])) QS.chapters = CH.map(c => c.id); if (R && R.el === 'quiz') { if (R.done) return renderResult(el); el.onclick = null; el.innerHTML = '<div id="runbox"></div>'; return renderQ($('#runbox', el)); } renderSetup(el); };
function renderSetup(el) {
  const n = poolFor(QS).length;
  const seg = (k, vals) => `<div class="seg" data-key="${k}">${vals.map(([v, l]) => `<button aria-pressed="${QS[k] === v}" data-v="${v}">${l}</button>`).join('')}</div>`;
  el.innerHTML = `
  <div class="section-head"><div><h2>Frei üben</h2><p class="muted">Für den Alltag reicht „Weiterlernen“ im Lernpfad. Hier stellst du dir eine eigene Runde oder eine Testsimulation zusammen.</p></div></div>
  <div class="panel setup">
    <div><span class="label">Kapitel</span><div class="chips" data-multi="chapters">${CH.map(c => `<button class="chip" aria-pressed="${QS.chapters.includes(c.id)}" data-v="${c.id}">${esc(chName(c))}</button>`).join('')}</div></div>
    <div><span class="label">Fragetypen</span><div class="chips" data-multi="types">${Object.entries(TYPES).map(([t, l]) => `<button class="chip" aria-pressed="${QS.types.includes(t)}" data-v="${t}">${l}</button>`).join('')}</div></div>
    <div class="row" style="gap:28px;align-items:flex-start">
      <div><span class="label">Anzahl</span>${seg('count', [[5, '5'], [10, '10'], [20, '20'], [40, '40']])}</div>
      <div><span class="label">Modus</span>${seg('mode', [['ueben', 'Üben mit Lösung'], ['test', 'Testsimulation']])}</div>
      <div><span class="label">Zeit pro Frage</span>${seg('time', [[0, 'Ohne'], [30, '30 s'], [60, '60 s']])}</div>
    </div>
    <div class="row"><button class="chip" aria-pressed="${QS.weak}" id="weak">Nur Fragen, die zuletzt falsch waren</button></div>
    <div class="qactions"><span class="muted num">${n} passende Fragen</span><button class="btn primary" id="go" ${n ? '' : 'disabled'}>Runde starten</button></div>
  </div>`;
  el.onclick = e => { const b = e.target.closest('button'); if (!b) return; const multi = b.closest('[data-multi]'), seg = b.closest('[data-key]');
    if (multi) { const k = multi.dataset.multi, v = b.dataset.v; QS[k] = QS[k].includes(v) ? QS[k].filter(x => x !== v) : QS[k].concat(v); if (!QS[k].length) QS[k] = [v]; }
    else if (seg) { const k = seg.dataset.key; QS[k] = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v; }
    else if (b.id === 'weak') QS.weak = !QS.weak;
    else if (b.id === 'go') return startSession({ ids: pick(poolFor(QS), QS.count), mode: QS.mode, time: QS.time, title: QS.mode === 'test' ? 'Testsimulation' : 'Übungsrunde' });
    renderSetup(el); };
}
const norm = s => String(s).toLowerCase().normalize('NFKC').replace(/[„“”"'’()]/g, '').replace(/(\d),(\d)/g, '$1.$2').replace(/\s+/g, ' ').replace(/[.!?;:]+$/, '').replace(/^(der|die|das|ein|eine|einen|ca\.?) /, '').trim();
function lev(a, b) { const m = a.length, n = b.length; if (Math.abs(m - n) > 2) return 9; let p = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[n]; }
// Zahlen tolerant prüfen: Komma/Punkt, Tausender-Leerzeichen, Einheiten, %, anders gerundet oder ungerundet
function numParse(t) { const m = String(t).replace(/[−–]/g, '-').replace(/(\d)[\s  ](?=\d{3}\b)/g, '$1').replace(',', '.').match(/-?\d+(?:\.\d+)?/); if (!m) return null; return { v: parseFloat(m[0]), dec: (m[0].split('.')[1] || '').length, pct: /%/.test(t) }; }
function numClose(a, b) { // a = Eingabe, b = erwartete Lösung
  const c = [a.v]; if (a.pct && !b.pct) c.push(a.v / 100); if (!a.pct && Math.abs(a.v) < 1 && Math.abs(b.v) >= 1) c.push(a.v * 100); if (!a.pct && Math.abs(b.v) < 1 && Math.abs(a.v) >= 1 && Math.abs(a.v) <= 100) c.push(a.v / 100);
  const dec = (v, d) => Math.round(v * Math.pow(10, d) + 1e-9) / Math.pow(10, d);
  return c.some(v => {
    if (Math.abs(v - b.v) < 0.5 * Math.pow(10, -b.dec) - 1e-12) return true;            // genauer oder gleich gerundet
    const d = Math.max(0, a.dec + (v === a.v ? 0 : v > a.v ? -2 : 2));                  // gröber gerundet
    return d < b.dec && Math.abs(dec(b.v, d) - v) < 1e-9 && Math.abs(v - b.v) <= Math.abs(b.v) * 0.03;
  });
}
function clozeOK(inp, answers) { const a = norm(inp); if (!a) return false; return answers.some(x => { const b = norm(x); if (a === b || a.replace(/ /g, '') === b.replace(/ /g, '')) return true; const pa = numParse(inp), pb = numParse(x); if (pa && pb && /^[\s\d.,%+\-−a-zäöüµ/²³]*$/i.test(String(inp).trim()) && numClose(pa, pb)) return true; return b.length >= 6 && lev(a, b) <= 1; }); }
function correctText(q) { if (q.type === 'mc') return q.options[q.answer]; if (q.type === 'tf') return q.answer ? 'Richtig' : 'Falsch'; if (q.type === 'cloze') return q.answers[0]; if (q.type === 'order') return q.items.join(' → '); if (q.type === 'match') return q.pairs.map(p => p[0] + ' → ' + p[1]).join('; '); return q.answer; }
const PC = ['#2C55E0', '#D9791E', '#18865B', '#9B4DCA', '#C63B31', '#0E8A9A'];
let timerId = null;
function shuffleNot(a) { if (a.length < 2) return a; let s; do s = shuffle(a); while (s.every((v, i) => v === i)); return s; }
function renderQ(box) {
  clearInterval(timerId);
  const id = R.list[R.i], q = QBY[id], c = CHBY[q.ch], sec = q.sec && SEC[q.ch + '|' + q.sec];
  if (!R.state || R.state.id !== id || R.state.pos !== R.i) R.state = { id, pos: R.i, done: false, mcOrder: shuffle([0, 1, 2, 3]), seq: [], pool: q.type === 'order' ? shuffleNot(q.items.map((_, i) => i)) : null, right: q.type === 'match' ? shuffle(q.pairs.map((_, i) => i)) : null, pairs: {}, selL: null, txt: '', left: R.time, pend: null };
  const st = R.state, test = R.mode === 'test';
  box.innerHTML = `
  <div class="qtop">${R.el === 'quiz' ? '<button class="btn sm ghost" id="quit">Beenden</button>' : ''}<div class="bar"><i style="width:${R.i / R.list.length * 100}%"></i></div><span class="num muted">${Math.min(R.i + 1, R.list.length)} / ${R.list.length}</span>${R.time ? `<span class="timer" id="timer">${st.left} s</span>` : ''}</div>
  <div class="qcard"><div class="qmeta"><span class="tag">${TYPES[q.type]}</span><span>${esc(chName(c))}${sec ? ', ' + esc(sec.title) : ''}</span>${R.rep[id] ? '<span class="tag rep">Nochmal</span>' : ''}</div>
    ${q.type === 'cloze' ? '' : `<div class="qtext">${esc(q.q)}</div>`}${q.fig && typeof figHTML === 'function' ? figHTML(q.fig, q.mark) : ''}<div id="qbody"></div><div id="fb"></div><div class="qactions" id="qact"></div></div>`;
  const body = $('#qbody', box), act = $('#qact', box), key = (i, t) => `<span class="k">${i}</span><span>${esc(t)}</span>`;
  if (q.type === 'mc') body.innerHTML = `<div class="opts">${st.mcOrder.map((o, i) => `<button class="opt" data-o="${o}">${key(i + 1, q.options[o])}</button>`).join('')}</div>`;
  if (q.type === 'tf') body.innerHTML = `<div class="tf"><button class="opt" data-tf="1">${key(1, 'Richtig')}</button><button class="opt" data-tf="0">${key(2, 'Falsch')}</button></div>`;
  if (q.type === 'cloze') { const [a, b] = q.q.split('___'); body.innerHTML = `<div class="qtext cloze">${esc(a)}<input id="cz" autocomplete="off" spellcheck="false" aria-label="Lücke ausfüllen" value="${esc(st.txt)}">${esc(b || '')}</div>`; act.innerHTML = `<span class="muted">Enter zum Prüfen</span><button class="btn primary" id="check">Prüfen</button>`; const i = $('#cz', box); i.oninput = () => st.txt = i.value; setTimeout(() => i.focus({ preventScroll: true }), 30); }
  if (q.type === 'order') { body.innerHTML = `<div style="display:grid;gap:14px"><div class="order-seq" id="seq"></div><div class="order-pool" id="pool"></div></div>`; act.innerHTML = `<button class="btn ghost" id="reset">Zurücksetzen</button><button class="btn primary" id="check" disabled>Prüfen</button>`; drawOrder(box, q); }
  if (q.type === 'match') { body.innerHTML = `<p class="muted" style="margin-bottom:10px">Links antippen, dann rechts das Passende.</p><div class="match"><div class="col left" id="ml"></div><div class="col right" id="mr"></div></div>`; act.innerHTML = `<button class="btn ghost" id="reset">Zurücksetzen</button><button class="btn primary" id="check" disabled>Prüfen</button>`; drawMatch(box, q); }
  if (q.type === 'open') { body.innerHTML = `<textarea id="ta" placeholder="Antworte in Stichworten aus dem Kopf. Danach vergleichst du mit der Musterantwort.">${esc(st.txt)}</textarea>`; act.innerHTML = `<span></span><button class="btn primary" id="show">Musterantwort zeigen</button>`; const t = $('#ta', box); t.oninput = () => st.txt = t.value; }
  if (R.time) timerId = setInterval(() => { if (st.done) return clearInterval(timerId); st.left--; const t = $('#timer'); if (t) { t.textContent = st.left + ' s'; t.classList.toggle('low', st.left <= 5); } if (st.left <= 0) { clearInterval(timerId); finishQ(box, 0, 'Zeit abgelaufen'); } }, 1000);
  box.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'quit') { clearInterval(timerId); if (Object.keys(R.first).length) { R.done = true; renderResult($('#v-quiz')); } else { R = null; renderSetup($('#v-quiz')); } return; }
    if (b.id === 'next') return nextQ();
    if (b.dataset.look) { L.ch = q.ch; L.focus = q.sec; L.q = ''; return tgo('lernen'); }
    if (b.dataset.conf) { const p = st.pend; st.pend = null; return choose(box, q, p.b, p.ok, p.right, p.given, b.dataset.conf === '1'); }
    if (st.done && !b.dataset.self) return;
    if (b.dataset.o) { const ok = +b.dataset.o === q.answer; return choose(box, q, b, ok, () => box.querySelector(`[data-o="${q.answer}"]`), q.options[+b.dataset.o]); }
    if (b.dataset.tf) { const ok = (b.dataset.tf === '1') === q.answer; return choose(box, q, b, ok, () => box.querySelector(`[data-tf="${q.answer ? 1 : 0}"]`), b.dataset.tf === '1' ? 'Richtig' : 'Falsch'); }
    if (b.id === 'check' && q.type === 'cloze') { const ok = clozeOK(st.txt, q.answers); const i = $('#cz', box); i.disabled = true; if (!test) i.classList.add(ok ? 'ok' : 'no'); return finishQ(box, ok ? 1 : 0, st.txt || '(leer)'); }
    if (q.type === 'order') { if (b.dataset.pi != null) { st.seq.push(+b.dataset.pi); drawOrder(box, q); } if (b.dataset.si != null) { st.seq.splice(+b.dataset.si, 1); drawOrder(box, q); } if (b.id === 'reset') { st.seq = []; drawOrder(box, q); } if (b.id === 'check') { const ok = st.seq.every((v, i) => v === i); if (!test) box.querySelectorAll('#seq .opt').forEach((o, i) => { o.disabled = true; o.classList.add(st.seq[i] === i ? 'ok' : 'no'); }); finishQ(box, ok ? 1 : 0, st.seq.map(i => q.items[i]).join(' → ')); } }
    if (q.type === 'match') { if (b.dataset.l != null) { const l = +b.dataset.l; if (st.pairs[l] != null) delete st.pairs[l]; st.selL = l; drawMatch(box, q); } if (b.dataset.r != null && st.selL != null) { const r = +b.dataset.r; for (const k in st.pairs) if (st.pairs[k] === r) delete st.pairs[k]; st.pairs[st.selL] = r; st.selL = null; drawMatch(box, q); } if (b.id === 'reset') { st.pairs = {}; st.selL = null; drawMatch(box, q); } if (b.id === 'check') { const n = q.pairs.length, k = q.pairs.filter((_, i) => st.pairs[i] === i).length; if (!test) { box.querySelectorAll('.match .opt').forEach(o => o.disabled = true); box.querySelectorAll('#ml .opt').forEach((o, i) => { o.removeAttribute('data-p'); o.classList.add(st.pairs[i] === i ? 'ok' : 'no'); }); } finishQ(box, k === n ? 1 : k / n >= .5 ? .5 : 0, q.pairs.map((p, i) => p[0] + ' → ' + (q.pairs[st.pairs[i]] || ['', '?'])[1]).join('; ')); } }
    if (b.id === 'show') { $('#ta', box).readOnly = true; $('#fb', box).innerHTML = `<div class="feedback part"><h3>Musterantwort</h3><p>${esc(q.answer)}</p></div>`; act.innerHTML = `<span class="muted">Wie gut war deine Antwort?</span><div class="row"><button class="btn" data-self="0">Nicht gewusst</button><button class="btn" data-self="0.5">Teilweise</button><button class="btn primary" data-self="1">Gewusst</button></div>`; }
    if (b.dataset.self) finishQ(box, +b.dataset.self, st.txt || '(selbst bewertet)', true);
  };
}
// Auswahl mit optionaler Sicherheitsabfrage (Hyperkorrektur: sichere Fehler werden besonders gut korrigiert)
function choose(box, q, b, ok, right, given, sure) {
  const st = R.state, test = R.mode === 'test';
  box.querySelectorAll('.opts .opt, .tf .opt').forEach(o => o.disabled = true);
  if (sure === undefined && G.opt.conf && R.mode !== 'pre') { b.classList.add('sel'); st.pend = { b, ok, right, given }; $('#qact', box).innerHTML = `<span class="muted">Wie sicher bist du?</span><div class="row"><button class="btn" data-conf="0">Geraten</button><button class="btn primary" data-conf="1">Sicher</button></div>`; return; }
  b.classList.remove('sel');
  if (test) b.classList.add('sel'); else { b.classList.add(ok ? 'ok' : 'no'); if (!ok) { b.classList.add('shake'); right().classList.add('ok'); } else b.classList.add('popin'); }
  st.sure = sure; finishQ(box, ok ? 1 : 0, given);
}
function drawOrder(box, q) { const st = R.state; $('#seq', box).innerHTML = st.seq.map((v, i) => `<button class="opt" data-si="${i}"><span class="k"></span><span>${esc(q.items[v])}</span></button>`).join(''); $('#pool', box).innerHTML = st.pool.filter(v => !st.seq.includes(v)).map(v => `<button class="opt" data-pi="${v}"><span class="k">+</span><span>${esc(q.items[v])}</span></button>`).join(''); $('#check', box).disabled = st.seq.length !== q.items.length; }
function drawMatch(box, q) { const st = R.state, rightOf = {}; for (const l in st.pairs) rightOf[st.pairs[l]] = +l; const col = l => PC[Object.keys(st.pairs).map(Number).sort((a, b) => a - b).indexOf(l) % PC.length];
  $('#ml', box).innerHTML = q.pairs.map((p, i) => `<button class="opt ${st.selL === i ? 'sel' : ''}" data-l="${i}" ${st.pairs[i] != null ? `data-p style="--pc:${col(i)}"` : ''}>${esc(p[0])}</button>`).join('');
  $('#mr', box).innerHTML = st.right.map(r => `<button class="opt" data-r="${r}" ${rightOf[r] != null ? `data-p style="--pc:${col(rightOf[r])}"` : ''}>${esc(q.pairs[r][1])}</button>`).join('');
  $('#check', box).disabled = Object.keys(st.pairs).length !== q.pairs.length; }
function finishQ(box, score, given, self) {
  const st = R.state; if (st.done) return; st.done = true; clearInterval(timerId);
  const id = st.id, q = QBY[id], test = R.mode === 'test', pre = R.mode === 'pre';
  if (!pre) record(id, score);
  if (st.sure && score < 1 && !pre) { S.q[id].hc = (S.q[id].hc || 0) + 1; saveS(); }
  if (!(id in R.first)) R.first[id] = { score, given };
  if (!pre && !test) { R.combo = score >= 1 ? (R.combo || 0) + 1 : 0; if (score >= 1 && R.combo >= 3) gainXP(R.combo >= 5 ? 5 : 2); }
  const fb = $('#fb', box), act = $('#qact', box);
  if (!test && !(q.type === 'open' && self)) {
    const cls = score >= 1 ? 'ok' : score > 0 ? 'part' : 'no';
    const title = pre ? (score >= 1 ? 'Gut geraten' : 'Gleich lernst du es') : score >= 1 ? 'Richtig' : score > 0 ? 'Teilweise richtig' : given === 'Zeit abgelaufen' ? 'Zeit abgelaufen' : st.sure ? 'Sicher, aber falsch. Genau das merkst du dir jetzt.' : 'Leider falsch';
    fb.innerHTML = `<div class="feedback ${cls}"><h3>${title}${!pre && score >= 1 && R.combo >= 3 ? ` <span class="combo">${R.combo} in Folge · +XP</span>` : ''}</h3>${score < 1 ? `<p><strong>Lösung:</strong> ${esc(correctText(q))}</p>` : ''}${q.explain ? `<p>${esc(q.explain)}</p>` : ''}</div>`;
  }
  if (!test && !pre && score < 1 && (R.rep[id] || 0) < 2) { R.rep[id] = (R.rep[id] || 0) + 1; R.list.splice(Math.min(R.i + (st.sure ? 2 : 3), R.list.length), 0, id); }
  const look = !pre && !test && q.sec && score < 1 ? `<button class="btn sm ghost" data-look="1">Im Stoff nachlesen</button>` : '<span></span>';
  act.innerHTML = `${look}<button class="btn primary" id="next">${R.i + 1 >= R.list.length ? (R.onDone ? 'Weiter' : 'Ergebnis ansehen') : 'Weiter'}</button>`;
  if (test && q.type !== 'open') setTimeout(() => { if (R && R.state === st) nextQ(); }, 350);
  else setTimeout(() => { const n = $('#next', box); n && n.focus({ preventScroll: true }); }, 20);
}
function nextQ() { R.i++; if (R.i >= R.list.length) { R.done = true; if (R.onDone) return R.onDone(); } RENDER[R.el]($('#v-' + R.el)); window.scrollTo({ top: 0 }); }
const grade = p => p >= .89 ? [1, 'Sehr gut'] : p >= .76 ? [2, 'Gut'] : p >= .63 ? [3, 'Befriedigend'] : p >= .5 ? [4, 'Genügend'] : [5, 'Nicht genügend'];
function renderResult(el) {
  clearInterval(timerId);
  const ids = Object.keys(R.first), n = ids.length, p = n ? ids.reduce((a, id) => a + R.first[id].score, 0) / n : 0, [g, gt] = grade(p), wrong = ids.filter(id => R.first[id].score < 1);
  el.innerHTML = `
  <div class="panel result">${ringSVG(p, 'richtig')}
    <div style="display:grid;gap:12px"><h2>${R.title}: ${p >= .89 ? 'ausgezeichnet' : p >= .63 ? 'gut gemacht' : 'dranbleiben'}</h2>
      ${R.mode === 'test' ? `<p class="grade">Note ${g}: ${gt} <span class="muted" style="font-size:.9rem;font-weight:400;font-family:var(--body)">(Richtwert)</span></p>` : ''}
      <p class="muted num">${n} Fragen, ${ids.filter(i => R.first[i].score >= 1).length} richtig, ${wrong.length} mit Fehlern, etwa ${Math.max(1, Math.round((Date.now() - R.t0) / 60000))} min</p>
      <div class="row">${wrong.length ? `<button class="btn primary" id="again">${wrong.length} Fehler nochmal</button>` : ''}<button class="btn" id="newq">Neue Runde</button><button class="btn ghost" id="toPath">Zum Lernpfad</button></div></div></div>
  ${wrong.length ? `<h3>Das solltest du dir nochmal ansehen</h3><div class="review">${wrong.map(id => { const q = QBY[id], f = R.first[id]; return `<details class="rv"><summary><span class="dot" style="background:${f.score > 0 ? 'var(--part)' : 'var(--bad)'}"></span><span>${esc(q.q)}</span></summary><div><p><strong>Deine Antwort:</strong> ${esc(f.given)}</p><p><strong>Lösung:</strong> ${esc(correctText(q))}</p>${q.explain ? `<p class="muted">${esc(q.explain)}</p>` : ''}</div></details>`; }).join('')}</div>` : ''}`;
  ringGo(el); if (p >= .76 && !R.cel) { R.cel = true; confetti(); }
  el.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'again') startSession({ ids: shuffle(wrong), mode: 'ueben', title: 'Fehlerrunde' }); if (b.id === 'newq') { R = null; renderSetup(el); } if (b.id === 'toPath') { R = null; tgo('start'); } };
}
function confetti() {
  if (!motionOK()) return; const cv = document.createElement('canvas'); cv.id = 'fx'; document.body.appendChild(cv); const x = cv.getContext('2d'), dpr = devicePixelRatio || 1;
  const W = cv.width = innerWidth * dpr, H = cv.height = innerHeight * dpr; cv.style.width = innerWidth + 'px'; cv.style.height = innerHeight + 'px';
  const cs = getComputedStyle(ROOT), cols = ['--accent', '--dose', '--good', '--part'].map(v => cs.getPropertyValue(v).trim());
  const ps = Array.from({ length: 120 }, () => ({ x: W / 2 + (Math.random() - .5) * W * .2, y: H * .35, vx: (Math.random() - .5) * 26 * dpr, vy: (-Math.random() * 22 - 8) * dpr, r: (4 + Math.random() * 5) * dpr, a: Math.random() * 6, c: cols[Math.random() * cols.length | 0] }));
  const t0 = performance.now(); (function f(t) { const k = (t - t0) / 1800; x.clearRect(0, 0, W, H); ps.forEach(p => { p.vy += .9 * dpr; p.vx *= .985; p.x += p.vx; p.y += p.vy; p.a += .2; x.save(); x.globalAlpha = Math.max(0, 1 - k); x.translate(p.x, p.y); x.rotate(p.a); x.fillStyle = p.c; x.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); x.restore(); }); if (k < 1) requestAnimationFrame(f); else cv.remove(); })(t0);
}

/* ---------- Statistik ---------- */
RENDER.statistik = el => {
  const ans = Object.values(S.q), tot = ans.reduce((a, s) => a + s.c + s.w, 0), cor = ans.reduce((a, s) => a + s.c, 0), m = Q.filter(q => mastered(q.id)).length, hc = ans.reduce((a, s) => a + (s.hc || 0), 0);
  const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 13 + i); return [d, G.days[dayKey(d)] || 0]; }), max = Math.max(5, ...days.map(d => d[1]));
  const lv = [0, 0, 0, 0, 0]; LESSONS.forEach(l => lv[lessonLevel(l)]++);
  const weak = LESSONS.map(l => [l, l.qs.map(id => S.q[id]).filter(Boolean)]).filter(([, s]) => s.length >= 2).map(([l, s]) => [l, s.reduce((a, x) => a + x.c, 0) / s.reduce((a, x) => a + x.c + x.w, 0)]).sort((a, b) => a[1] - b[1]).slice(0, 5);
  el.innerHTML = `
  <h2>Statistik</h2>
  <div class="statgrid">
    <div class="panel stat"><small>Antworten</small><b class="num" data-count="${Math.round(tot)}">0</b></div>
    <div class="panel stat"><small>Trefferquote</small><b class="num">${tot ? Math.round(cor / tot * 100) : 0}%</b></div>
    <div class="panel stat"><small>Gemeistert</small><b class="num" data-count="${m}">0</b><small>von ${Q.length} Fragen</small></div>
    <div class="panel stat"><small>Sicher, aber falsch</small><b class="num">${hc}</b><small>Fehleinschätzungen</small></div>
  </div>
  <div class="panel" style="display:grid;gap:14px"><h3>Lektionen nach Stand</h3><div class="levels">${LEVEL.map((n, i) => `<div class="lv${i}"><span class="node"></span><b class="num">${lv[i]}</b><small>${n}</small></div>`).join('')}</div><p class="muted">Gemeistert heißt: alle Fragen richtig, auch bei einer späteren Wiederholung.</p></div>
  <div class="panel" style="display:grid;gap:14px"><h3>Letzte 14 Tage</h3><div class="days">${days.map(([d, n]) => `<div title="${n} Antworten"><i style="height:${n / max * 100}%"></i><small>${d.getDate()}.</small></div>`).join('')}</div></div>
  <div class="panel" style="display:grid;gap:12px"><h3>Hier wackelt es noch</h3>${weak.length ? `<div class="weak">${weak.map(([l, a]) => `<div class="w"><span><strong>${esc(chName(CHBY[l.ch]))}</strong>, ${esc(l.title)} <span class="muted num">(${Math.round(a * 100)}% richtig)</span></span><button class="btn sm primary" data-wl="${esc(l.id)}">Lektion üben</button></div>`).join('')}</div>` : '<p class="muted">Beantworte ein paar Fragen, dann siehst du hier deine Lücken.</p>'}</div>`;
  countUp(el);
  el.onclick = e => { const b = e.target.closest('button'); if (b && b.dataset.wl) startLesson(b.dataset.wl); };
};

/* ---------- Optionen ---------- */
RENDER.optionen = el => {
  const seg = (k, vals) => `<div class="seg" data-key="${k}">${vals.map(([v, l]) => `<button aria-pressed="${String(G.opt[k]) === String(v)}" data-v="${v}">${l}</button>`).join('')}</div>`;
  el.innerHTML = `
  <h2>Optionen</h2>
  <div class="panel opts-list">
    <div class="opt-row tutor-pick"><div><h3>Deine Lehrerin</h3><p class="muted">Sie erklärt, zeichnet mit und spricht mit eigener Stimme. Die Stimme hängt vom Browser ab, am natürlichsten klingt sie in Microsoft Edge.${TREADY.length < TUTORS.length ? ' Weitere Lehrerinnen erscheinen, sobald ihre Bilder da sind.' : ''}</p></div>
      <div class="tp-grid">${TUTORS.filter(t => TREADY.includes(t.id)).map(t => `<button class="tp" data-tutor="${t.id}" aria-pressed="${tutor().id === t.id}"><img src="${t.base}" alt="" loading="lazy"><b>${t.name}</b><small>${esc(t.look)}</small></button>`).join('')}</div></div>
    <div class="opt-row"><div><h3>Erscheinungsbild</h3></div>${seg('theme', [['system', 'System'], ['light', 'Hell'], ['dark', 'Dunkel']])}</div>
    <div class="opt-row"><div><h3>Animationen</h3></div>${seg('motion', [[true, 'An'], [false, 'Aus']])}</div>
    <div class="opt-row"><div><h3>Vibration</h3><p class="muted">Kurzes Feedback am Handy bei richtig und falsch.</p></div>${seg('vib', [[true, 'An'], [false, 'Aus']])}</div>
    <div class="opt-row"><div><h3>Schriftgröße</h3></div>${seg('big', [[false, 'Normal'], [true, 'Groß']])}</div>
    <div class="opt-row"><div><h3>Ziel-Behaltensrate</h3><p class="muted">Wie sicher du Fragen bei der nächsten Wiederholung noch weißt (FSRS). Höher = öfter wiederholen.</p></div>${seg('ret', [['0.85', '85 %'], ['0.9', '90 %'], ['0.95', '95 %']])}</div>
    <div class="opt-row"><div><h3>Sicherheit abfragen</h3><p class="muted">Nach Multiple Choice und Richtig/Falsch fragst du dich: sicher oder geraten? Sichere Fehler kommen früher wieder.</p></div>${seg('conf', [[false, 'Aus'], [true, 'An']])}</div>
    <div class="opt-row"><div><h3>Fortschritt sichern</h3><p class="muted">Dein Lernstand liegt nur in diesem Browser. Als Datei sichern und auf einem anderen Gerät laden.</p></div><div class="row"><button class="btn" id="exp">Sichern</button><label class="btn" for="imp">Laden</label><input type="file" id="imp" accept="application/json" hidden></div></div>
    <div class="opt-row"><div><h3>Alles zurücksetzen</h3><p class="muted">Löscht Fortschritt in allen Themen auf diesem Gerät.</p></div><div class="row" id="resetBox"><button class="btn" id="reset1">Zurücksetzen</button></div></div>
  </div>`;
  el.onclick = e => {
    const b = e.target.closest('button'); if (!b) return; const seg = b.closest('[data-key]');
    if (b.dataset.tutor) { G.opt.tutor = b.dataset.tutor; saveG(); RENDER.optionen(el); toast(TUTOR() + ' ist jetzt deine Lehrerin'); if ('speechSynthesis' in window) { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance('Hallo, ich bin ' + TUTOR() + '. Lass uns loslegen.'); u.lang = 'de-DE'; const v = exVoice(); if (v) u.voice = v; u.rate = tutor().rate; u.pitch = tutor().pitch; speechSynthesis.speak(u); } catch (er) { } } return; }
    if (seg) { const k = seg.dataset.key, v = b.dataset.v; G.opt[k] = v === 'true' ? true : v === 'false' ? false : k === 'ret' ? +v : v; saveG(); applyOpt(); RENDER.optionen(el); toast('Gespeichert'); }
    if (b.id === 'exp') { const data = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('lernstudio:')) data[k] = localStorage.getItem(k); } const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' })); a.download = 'lernstudio-fortschritt-' + dayKey() + '.json'; a.click(); }
    if (b.id === 'reset1') $('#resetBox', el).innerHTML = `<button class="btn ghost" id="reset0">Abbrechen</button><button class="btn danger" id="reset2">Ja, alles löschen</button>`;
    if (b.id === 'reset0') RENDER.optionen(el);
    if (b.id === 'reset2') { Object.keys(localStorage).filter(k => k.startsWith('lernstudio:t:')).forEach(k => localStorage.removeItem(k)); G.days = {}; saveG(); if (T) S = { q: {}, done: {}, read: {}, exam: '' }; toast('Zurückgesetzt'); RENDER.optionen(el); drawNav('optionen'); }
  };
  $('#imp', el).onchange = async e => { try { const d = JSON.parse(await e.target.files[0].text()); Object.entries(d).forEach(([k, v]) => k.startsWith('lernstudio:') && localStorage.setItem(k, v)); toast('Fortschritt geladen'); setTimeout(() => location.reload(), 600); } catch (err) { toast('Die Datei ist keine Lernstudio-Sicherung.'); } };
};

/* ---------- Tastatur ---------- */
document.addEventListener('keydown', e => {
  if (e.target.matches('input,textarea') && e.key !== 'Enter') return;
  if (current === 'erklaeren' && EX.id) { const k = { ' ': '#exPlay', ArrowRight: '#exNext', ArrowLeft: '#exPrev' }[e.key]; if (k) { e.preventDefault(); const b = $(k); b && !b.disabled && b.click(); } return; }
  if (current === 'karten') { if (e.key === ' ') { e.preventDefault(); flip(); } if (K.flipped && /^[1-4]$/.test(e.key)) rateCard(+e.key - 1); return; }
  if (!R || R.done) return; const box = $('#v-' + R.el); if (!box || box.hidden) return;
  if (e.key === 'Enter') { if (e.target.matches('textarea')) return; const b = $('#next', box) || $('#check:not(:disabled)', box) || $('#show', box); if (b) { e.preventDefault(); b.click(); } return; }
  if (/^[1-4]$/.test(e.key)) { const o = box.querySelectorAll('.opts .opt, .tf .opt')[+e.key - 1]; if (o && !o.disabled) o.click(); }
});

/* ---------- Lernspiele (29.11.2026): kurze Abruf-Runden, jede Antwort zählt für die Wiederholung ---------- */
ICON.spiele = '<rect x="2.5" y="7" width="19" height="11" rx="5.5"/><path d="M7 10.5v4M5 12.5h4"/><circle cx="15.5" cy="11.5" r="1"/><circle cx="18" cy="13.5" r="1"/>';
TVIEWS.splice(TVIEWS.findIndex(v => v[0] === 'quiz') + 1, 0, ['spiele', 'Spiele']);
const SP = { g: null, timer: null };
const spBest = (k, v) => { G.spBest = G.spBest || {}; const key = T.slug + ':' + k; if (v != null && v > (G.spBest[key] || 0)) { G.spBest[key] = v; saveG(); return true; } return G.spBest[key] || 0; };
const spStop = () => { clearInterval(SP.timer); clearTimeout(SP.to); SP.timer = null; };
const short = (s, n = 140) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const GAMES = [
  { k: 'blitz', name: 'Blitzrunde', d: '60 Sekunden, so viele Fragen wie möglich. Richtig/Falsch und Auswahl.', icon: '⚡', pool: () => Q.filter(q => q.type === 'tf' || q.type === 'mc') },
  { k: 'paare', name: 'Paare finden', d: 'Begriff und Erklärung zusammenbringen. Sechs Paare pro Runde.', icon: '⇄', pool: () => spPairs().length >= 4 ? [1] : [] },
  { k: 'detektiv', name: 'Detektiv', d: 'Die Frage erscheint Wort für Wort. Wer früher richtig tippt, holt mehr Punkte.', icon: '◎', pool: () => Q.filter(q => q.type === 'mc') },
  { k: 'kette', name: 'Reihenfolge', d: 'Schritte in die richtige Reihenfolge tippen.', icon: '↧', pool: () => Q.filter(q => q.type === 'order' && q.items.length >= 3) }
];
function spPairs() {
  const out = [];
  Q.filter(q => q.type === 'match').forEach(q => q.pairs.forEach(p => out.push({ a: p[0], b: p[1], id: q.id })));
  Q.filter(q => q.type === 'mc' && q.q.length < 90 && q.options[q.answer].length < 90).forEach(q => out.push({ a: q.q, b: q.options[q.answer], id: q.id }));
  return out;
}
const spWeak = pool => { const w = pool.filter(q => S.q[q.id] && !S.q[q.id].ok), rest = pool.filter(q => !w.includes(q)); return shuffle(w).concat(shuffle(rest)); };
function spFX(node, ok) { if (!node) return; node.classList.remove('sp-ok', 'sp-no'); void node.offsetWidth; node.classList.add(ok ? 'sp-ok' : 'sp-no'); }
RENDER.spiele = el => {
  spStop(); SP.g = null;
  el.innerHTML = `<div class="sp-head"><h1>Lernspiele</h1><p class="muted">Kurze Runden für zwischendurch. Jede Antwort fließt in deine Wiederholung ein, falsche Fragen kommen später wieder.</p></div>
  <div class="sp-grid">${GAMES.map(g => { const n = g.pool().length, b = spBest(g.k); return `
    <button class="sp-card" data-g="${g.k}" ${n ? '' : 'disabled'}><span class="sp-ic" aria-hidden="true">${g.icon}</span><h2>${g.name}</h2><p>${g.d}</p>
      <span class="sp-meta">${n ? (b ? 'Bestwert ' + b : 'Noch nicht gespielt') : 'In diesem Thema nicht verfügbar'}</span></button>`; }).join('')}</div>
  <p class="muted sp-note">Warum Spiele? Abrufen unter leichtem Zeitdruck und gemischte Fragen (Interleaving) festigen Wissen besser als Wiederlesen. Neue Inhalte lernst du trotzdem zuerst im Lernpfad.</p>`;
  el.onclick = e => { const b = e.target.closest('[data-g]'); if (b && !b.disabled) spStart(b.dataset.g, el); };
};
function spShell(el, title, extra = '') {
  el.innerHTML = `<div class="sp-bar"><button class="btn sm ghost" data-x>← Spiele</button><b>${title}</b><span class="sp-stat num" id="spStat">${extra}</span></div><div class="sp-stage" id="spStage"></div>`;
  el.querySelector('[data-x]').onclick = () => { spStop(); RENDER.spiele(el); };
  return el.querySelector('#spStage');
}
function spEnd(el, game, score, lines, best) {
  spStop(); const rec = spBest(game.k, score) === true;
  if (rec && score > 0) celebrate();
  el.querySelector('#spStage').innerHTML = `<div class="sp-end"><div class="sp-score num">${score}</div><p>${rec && score > 0 ? 'Neuer Bestwert!' : 'Bestwert ' + spBest(game.k)}</p>
    ${lines.length ? `<div class="sp-miss"><strong>Nochmal anschauen</strong><ul>${lines.map(l => `<li>${l}</li>`).join('')}</ul></div>` : '<p class="muted">Alles richtig – stark.</p>'}
    <div class="row"><button class="btn primary big" data-again>Nochmal</button><button class="btn big ghost" data-menu>Andere Spiele</button></div></div>`;
  el.querySelector('[data-again]').onclick = () => spStart(game.k, el);
  el.querySelector('[data-menu]').onclick = () => RENDER.spiele(el);
}
function spStart(k, el) {
  const game = GAMES.find(g => g.k === k); SP.g = k; spStop();
  ({ blitz: spBlitz, paare: spPaare, detektiv: spDetektiv, kette: spKette, erklaer: spErklaer })[k](el, game);
}
/* Blitzrunde: 60 s, Zeit pausiert während der Erklärung */
function spBlitz(el, game) {
  const st = spShell(el, game.name), stat = el.querySelector('#spStat');
  const pool = spWeak(game.pool()); let i = 0, ok = 0, combo = 0, left = 60, paused = false; const miss = [];
  const tick = () => { stat.innerHTML = `${ok} richtig · <b>${left}s</b>${combo >= 3 ? ` · ${combo}er-Serie` : ''}`; };
  SP.timer = setInterval(() => { if (paused || document.hidden) return; left--; tick(); if (left <= 0) spEnd(el, game, ok, miss); }, 1000);
  const next = () => {
    if (i >= pool.length) return spEnd(el, game, ok, miss);
    const q = pool[i++]; const opts = q.type === 'tf' ? [['Richtig', true], ['Falsch', false]] : shuffle(q.options.map((o, j) => [o, j === q.answer]));
    st.innerHTML = `<div class="sp-q" id="spQ"><span class="sp-type">${TYPES[q.type]}</span><p>${esc(q.q)}</p></div><div class="sp-opts ${q.type === 'tf' ? 'two' : ''}">${opts.map((o, j) => `<button class="sp-opt" data-j="${j}">${esc(o[0])}</button>`).join('')}</div><div id="spEx"></div>`;
    st.querySelectorAll('[data-j]').forEach(b => b.onclick = () => {
      const right = opts[+b.dataset.j][1]; st.querySelectorAll('[data-j]').forEach(x => { x.disabled = true; if (opts[+x.dataset.j][1]) x.classList.add('right'); });
      record(q.id, right ? 1 : 0); spFX(b, right);
      if (right) { ok++; combo++; tick(); SP.to = setTimeout(next, 450); }
      else { combo = 0; b.classList.add('wrong'); miss.push(`${esc(short(q.q, 90))} → <b>${esc(q.type === 'tf' ? (q.answer ? 'Richtig' : 'Falsch') : q.options[q.answer])}</b>`); paused = true; tick();
        st.querySelector('#spEx').innerHTML = `${q.explain ? `<p class="sp-explain">${esc(q.explain)}</p>` : ''}<button class="btn primary" id="spGo">Weiter</button>`;
        st.querySelector('#spGo').onclick = () => { paused = false; next(); }; st.querySelector('#spGo').focus(); }
    });
  };
  tick(); next();
}
/* Paare: links Begriffe, rechts Erklärungen – antippen und verbinden */
function spPaare(el, game) {
  const st = spShell(el, game.name), stat = el.querySelector('#spStat');
  const all = shuffle(spPairs()), set = []; const seenA = new Set(), seenB = new Set();
  for (const p of all) { if (set.length >= 6) break; if (seenA.has(p.a) || seenB.has(p.b)) continue; seenA.add(p.a); seenB.add(p.b); set.push(p); }
  const L = shuffle(set.map((p, i) => ({ t: p.a, i }))), R = shuffle(set.map((p, i) => ({ t: p.b, i })));
  let sel = null, done = 0, err = 0; const errById = {}; const t0 = Date.now();
  st.innerHTML = `<p class="muted sp-hint">Tippe links einen Begriff und rechts die passende Erklärung.</p><div class="sp-pairs"><div>${L.map(x => `<button class="sp-pa" data-l="${x.i}">${esc(short(x.t, 90))}</button>`).join('')}</div><div>${R.map(x => `<button class="sp-pa b" data-r="${x.i}">${esc(short(x.t, 160))}</button>`).join('')}</div></div>`;
  const upd = () => stat.textContent = `${done}/${set.length} · ${err} Fehler`; upd();
  st.onclick = e => {
    const l = e.target.closest('[data-l]'), r = e.target.closest('[data-r]');
    if (l && !l.disabled) { st.querySelectorAll('[data-l]').forEach(x => x.classList.remove('sel')); l.classList.add('sel'); sel = +l.dataset.l; return; }
    if (r && !r.disabled) {
      if (sel == null) { spFX(r, false); return; }
      const lb = st.querySelector(`[data-l="${sel}"]`);
      if (+r.dataset.r === sel) { [lb, r].forEach(x => { x.disabled = true; x.classList.remove('sel'); x.classList.add('done'); spFX(x, true); }); done++; record(set[sel].id, errById[set[sel].id] ? .5 : 1); sel = null; upd();
        if (done === set.length) { const sec = Math.round((Date.now() - t0) / 1000); SP.to = setTimeout(() => spEnd(el, game, Math.max(0, 600 - err * 60 - sec), err ? [`${err} falsche Verbindung${err === 1 ? '' : 'en'} – die betroffenen Paare kommen in der Wiederholung wieder.`] : []), 500); } }
      else { err++; errById[set[sel].id] = 1; spFX(r, false); spFX(lb, false); upd(); }
    }
  };
}
/* Detektiv: Frage erscheint Wort für Wort, früher richtig = mehr Punkte (5 Fälle) */
function spDetektiv(el, game) {
  const st = spShell(el, game.name), stat = el.querySelector('#spStat');
  const pool = spWeak(game.pool()).slice(0, 5); let n = 0, pts = 0; const miss = [];
  const round = () => {
    if (n >= pool.length) return spEnd(el, game, pts, miss);
    const q = pool[n++], words = q.q.split(' '), opts = shuffle(q.options.map((o, j) => [o, j === q.answer])); let shown = 1;
    stat.textContent = `Fall ${n}/${pool.length} · ${pts} Punkte`;
    st.innerHTML = `<div class="sp-q det" id="spQ"><span class="sp-type">Fall ${n}</span><p id="spW"></p><i class="sp-fuse"><i id="spFuse"></i></i></div><div class="sp-opts">${opts.map((o, j) => `<button class="sp-opt" data-j="${j}">${esc(o[0])}</button>`).join('')}</div><div id="spEx"></div>`;
    const draw = () => { st.querySelector('#spW').innerHTML = words.map((w, i) => i < shown ? `<span class="w">${esc(w)}</span>` : '<span class="w hid">▒▒▒</span>').join(' '); st.querySelector('#spFuse').style.transform = `scaleX(${1 - shown / words.length})`; };
    draw(); clearInterval(SP.timer); SP.timer = setInterval(() => { if (document.hidden) return; if (shown < words.length) { shown++; draw(); } }, 650);
    st.querySelectorAll('[data-j]').forEach(b => b.onclick = () => {
      clearInterval(SP.timer); const right = opts[+b.dataset.j][1]; const gain = right ? 10 + Math.round(40 * (1 - shown / words.length)) : 0; pts += gain;
      shown = words.length; draw(); st.querySelectorAll('[data-j]').forEach(x => { x.disabled = true; if (opts[+x.dataset.j][1]) x.classList.add('right'); });
      if (!right) { b.classList.add('wrong'); miss.push(`${esc(short(q.q, 90))} → <b>${esc(q.options[q.answer])}</b>`); }
      spFX(b, right); record(q.id, right ? 1 : 0);
      st.querySelector('#spEx').innerHTML = `<p class="sp-explain">${right ? `+${gain} Punkte. ` : ''}${esc(q.explain || '')}</p><button class="btn primary" id="spGo">${n >= pool.length ? 'Ergebnis' : 'Nächster Fall'}</button>`;
      st.querySelector('#spGo').onclick = round; st.querySelector('#spGo').focus();
    });
  };
  round();
}
/* Reihenfolge: richtige Reihenfolge antippen, Fehler wackeln */
function spKette(el, game) {
  const st = spShell(el, game.name), stat = el.querySelector('#spStat');
  const pool = spWeak(game.pool()).slice(0, 3); let n = 0, total = 0; const miss = [];
  const round = () => {
    if (n >= pool.length) return spEnd(el, game, total, miss);
    const q = pool[n++]; const mix = shuffle(q.items.map((t, i) => ({ t, i }))); let pos = 0, err = 0;
    stat.textContent = `Runde ${n}/${pool.length}`;
    st.innerHTML = `<div class="sp-q"><span class="sp-type">Reihenfolge</span><p>${esc(q.q)}</p></div><ol class="sp-chain" id="spChain"></ol><div class="sp-opts">${mix.map(x => `<button class="sp-opt" data-i="${x.i}">${esc(x.t)}</button>`).join('')}</div><div id="spEx"></div>`;
    st.querySelectorAll('[data-i]').forEach(b => b.onclick = () => {
      if (+b.dataset.i === pos) { b.disabled = true; b.classList.add('done'); spFX(b, true); st.querySelector('#spChain').insertAdjacentHTML('beforeend', `<li class="sp-li">${esc(q.items[pos])}</li>`); pos++;
        if (pos === q.items.length) { const s = Math.max(0, 100 - err * 25); total += s; record(q.id, err === 0 ? 1 : err === 1 ? .5 : 0); if (err) miss.push(esc(short(q.q, 90)));
          st.querySelector('#spEx').innerHTML = `<p class="sp-explain">${err ? err + ' Fehlversuch' + (err === 1 ? '' : 'e') : 'Fehlerfrei'} · +${s}</p><button class="btn primary" id="spGo">${n >= pool.length ? 'Ergebnis' : 'Weiter'}</button>`;
          st.querySelector('#spGo').onclick = round; st.querySelector('#spGo').focus(); } }
      else { err++; spFX(b, false); }
    });
  };
  round();
}
/* Erklär es laut (Voice Recall, Idee aus Knowunity): Stoff in eigenen Worten erklären, dann mit den Kernpunkten vergleichen.
   Lernforschung: Selbsterklärung und freier Abruf festigen Wissen (Chi et al. 1994; Roediger & Karpicke 2006). */
GAMES.push({ k: 'erklaer', name: 'Erklär es laut', d: 'Erkläre einen Abschnitt in eigenen Worten – laut oder getippt. Danach vergleichst du mit den Kernpunkten.', icon: '🎙', pool: () => Object.values(SEC).filter(s => spPoints(s).length >= 2) });
function spPoints(s) {
  const pts = [];
  (s.blocks || []).forEach(b => { if (b.t === 'merke') pts.unshift(b.text); else if ((b.t === 'ul' || b.t === 'steps') && b.items) pts.push(...b.items); else if (b.t === 'table' && b.rows) b.rows.forEach(r => pts.push(r.join(': '))); });
  return pts.filter(p => p && p.length < 220).slice(0, 6);
}
function spErklaer(el, game) {
  const st = spShell(el, game.name), stat = el.querySelector('#spStat');
  const done = new Set(G.spSaid && G.spSaid[T.slug] || []);
  const pool = game.pool(); const fresh = pool.filter(s => !done.has(s.title));
  const s = shuffle(fresh.length ? fresh : pool)[0], pts = spPoints(s);
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition; let rec = null, on = false;
  stat.textContent = `${done.size} Abschnitte erklärt`;
  st.innerHTML = `<div class="sp-q"><span class="sp-type">Erkläre in eigenen Worten</span><p>${esc(s.title)}</p><small class="muted">Stell dir vor, du erklärst es einer Mitschülerin. 1–2 Minuten reichen.</small></div>
    <textarea class="sp-say" id="spSay" rows="6" placeholder="${SR ? 'Tippe auf das Mikrofon und sprich – oder schreib hier.' : 'Schreib deine Erklärung hier.'}"></textarea>
    <div class="row">${SR ? '<button class="btn" id="spMic">🎙 Sprechen</button>' : ''}<button class="btn primary" id="spCheck">Vergleichen</button></div><div id="spEx"></div>`;
  const ta = st.querySelector('#spSay');
  if (SR) st.querySelector('#spMic').onclick = () => {
    const b = st.querySelector('#spMic');
    if (on) { rec && rec.stop(); return; }
    rec = new SR(); rec.lang = 'de-AT'; rec.continuous = true; rec.interimResults = true; const base = ta.value ? ta.value + ' ' : '';
    rec.onresult = e => { let t = ''; for (const r of e.results) t += r[0].transcript; ta.value = base + t; };
    rec.onend = () => { on = false; b.textContent = '🎙 Sprechen'; b.classList.remove('on'); };
    rec.onerror = e => { toast(e.error === 'not-allowed' ? 'Mikrofon nicht erlaubt – du kannst auch tippen.' : 'Spracherkennung nicht verfügbar – bitte tippen.'); };
    try { rec.start(); on = true; b.textContent = '■ Stopp'; b.classList.add('on'); } catch (er) { toast('Spracherkennung nicht verfügbar – bitte tippen.'); }
  };
  st.querySelector('#spCheck').onclick = () => {
    rec && on && rec.stop();
    const said = ta.value.toLowerCase(); if (said.trim().length < 15) { spFX(ta, false); toast('Erklär erst ein paar Sätze.'); return; }
    const words = p => (p.toLowerCase().match(/[a-zäöüß0-9]{5,}/g) || []);
    st.querySelector('#spEx').innerHTML = `<div class="sp-miss"><strong>Kernpunkte – hast du sie erwähnt?</strong><p class="muted" style="margin:6px 0 0">Hake ab, was du erklärt hast. Vorschlag: grün markiert wurde in deinem Text gefunden.</p>
      <ul class="sp-pts">${pts.map((p, i) => { const w = words(p), hit = w.length && w.filter(x => said.includes(x)).length / w.length >= .4; return `<li><label><input type="checkbox" data-p="${i}" ${hit ? 'checked' : ''}> <span class="${hit ? 'sp-hit' : ''}">${esc(p)}</span></label></li>`; }).join('')}</ul></div>
      <button class="btn primary" id="spDone">Fertig</button>`;
    st.querySelector('#spDone').onclick = () => {
      const n = st.querySelectorAll('[data-p]:checked').length;
      G.spSaid = G.spSaid || {}; G.spSaid[T.slug] = [...new Set([...(G.spSaid[T.slug] || []), s.title])]; saveG();
      const missed = [...st.querySelectorAll('[data-p]:not(:checked)')].map(x => esc(pts[+x.dataset.p]));
      spEnd(el, game, Math.round(n / pts.length * 100), missed);
      const rq = Q.filter(q => q.sec === s.id).slice(0, 3); rq.forEach(q => { if (!S.q[q.id]) S.q[q.id] = { c: 0, w: 0, b: 0, due: Date.now() }; else S.q[q.id].due = Math.min(S.q[q.id].due || Date.now(), Date.now() + DAY); }); saveS();
    };
  };
}

/* ---------- Eigene Unterlagen hochladen (Idee aus Knowunity): PDF/Text/Foto → KI erstellt Thema mit Abschnitten und Fragen ----------
   Speicherung nur im Browser (localStorage). KI: Claude (im Artifact) oder Puter (gratis, Text geht an deren KI-Anbieter). */
const CUSTOM_KEY = 'lernstudio:custom';
const customList = () => store.get(CUSTOM_KEY, []);
const saveCustom = (slug, data) => { store.set(CUSTOM_KEY + ':' + slug, data); const l = customList().filter(x => x.slug !== slug); l.unshift({ slug, title: data.title, fach: data.fach, desc: data.desc, accent: data.accent, count: data.chapters.reduce((a, c) => a + c.questions.length, 0), chapters: data.chapters.length, custom: true }); store.set(CUSTOM_KEY, l); TOPICS = TOPICS.filter(t => t.slug !== slug); TOPICS.unshift(l[0]); };
const _loadIndex = loadIndex;
loadIndex = async function () { const first = !TOPICS.length; await _loadIndex(); if (first) TOPICS = [...customList(), ...TOPICS.filter(t => !customList().some(c => c.slug === t.slug))]; };
const _loadTopic = loadTopic;
loadTopic = async function (slug) {
  const c = store.get(CUSTOM_KEY + ':' + slug, null); if (!c) return _loadTopic(slug);
  const realFetch = window.fetch; window.fetch = async (u, o) => (String(u).startsWith('themen/' + encodeURIComponent(slug) + '.json') ? new Response(JSON.stringify(c), { status: 200 }) : realFetch(u, o));
  try { return await _loadTopic(slug); } finally { window.fetch = realFetch; }
};
async function askAI(prompt, image) {
  if (window.__mockAI) return window.__mockAI(prompt);
  if (CAP.sample) { const r = await CAP.sample(prompt, { modelTier: 'default', cache: false, ...(image ? { images: [image] } : {}) }); return r.text; }
  await loadPuter(); const r = await (image ? window.puter.ai.chat(prompt, image) : window.puter.ai.chat(prompt));
  const c = r && r.message && r.message.content; return typeof r === 'string' ? r : Array.isArray(c) ? c.map(x => x.text || '').join('') : (c || (r && r.text) || String(r));
}
let pdfP = null;
const loadPdf = () => pdfP || (pdfP = new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'vendor/pdfjs/pdf.min.js'; sc.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js'; res(window.pdfjsLib); }; sc.onerror = () => { pdfP = null; rej(new Error('PDF-Leser nicht ladbar')); }; document.head.appendChild(sc); }));
async function fileText(f) {
  if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
    const lib = await loadPdf(); const doc = await lib.getDocument({ data: await f.arrayBuffer() }).promise; let out = '';
    for (let i = 1; i <= Math.min(doc.numPages, 120); i++) { const pg = await doc.getPage(i); const tc = await pg.getTextContent(); out += tc.items.map(x => x.str).join(' ') + '\n\n'; }
    return out;
  }
  if (/^image\//.test(f.type)) { const url = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); }); return await askAI('Schreibe den gesamten Text auf diesem Foto von Unterrichtsunterlagen wörtlich ab (Deutsch). Formeln in einfacher Textschreibweise. Nur den abgeschriebenen Text ausgeben.', url); }
  return await f.text();
}
const chunk = (t, n = 9000) => { t = t.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim(); const out = []; while (t.length) { let cut = t.length <= n ? t.length : t.lastIndexOf('\n', n); if (cut < n * .5) cut = n; out.push(t.slice(0, cut)); t = t.slice(cut).trim(); } return out; };
const genPrompt = (fach, part, idx, total) => `Du erstellst für eine Lernseite (HTL, Österreich) ein Lernkapitel aus Unterrichtsmaterial (Teil ${idx} von ${total}, Fach: ${fach || 'unbekannt'}).
Regeln: Nur Inhalte aus dem Material, nichts erfinden. Deutsch, HTL-Niveau, kurze Sätze. Dezimalkomma, SI-Einheiten, europäische Normen und Schreibweisen.
Gib NUR gültiges JSON aus, ohne Markdown, in genau diesem Format:
{"title":"Kapiteltitel","sections":[{"title":"Abschnittstitel","blocks":[{"t":"p","text":"…"},{"t":"ul","items":["…"]},{"t":"merke","text":"wichtigster Satz"}]}],
"questions":[{"type":"mc","sec":1,"q":"…","options":["richtig","falsch","falsch","falsch"],"answer":0,"explain":"…"},{"type":"tf","sec":1,"q":"…","answer":true,"explain":"…"},{"type":"cloze","sec":2,"q":"Satz mit genau einer Lücke ___ .","answers":["Lösung"],"explain":"…"},{"type":"open","sec":2,"q":"…","answer":"Musterantwort"}]}
2 bis 4 Abschnitte, je Abschnitt 1 Merke-Satz. 8 bis 12 Fragen, gemischte Typen, sec = Nummer des Abschnitts (1-basiert). Bei mc steht die richtige Antwort an beliebiger Stelle, answer = ihr Index.
MATERIAL:
${part}`;
function parseJSON(t) { t = String(t || '').replace(/^```(json)?/m, '').replace(/```\s*$/m, ''); const a = t.indexOf('{'), b = t.lastIndexOf('}'); return JSON.parse(t.slice(a, b + 1)); }
function normChapter(raw, n) {
  const id = 'u' + n, secs = (raw.sections || []).slice(0, 6).map((s, i) => ({ id: n + '.' + (i + 1), title: String(s.title || 'Abschnitt ' + (i + 1)), blocks: (s.blocks || []).filter(b => b && ['p', 'ul', 'steps', 'merke', 'table'].includes(b.t)).map(b => b.t === 'ul' || b.t === 'steps' ? { t: b.t, items: (b.items || []).map(String) } : b.t === 'table' ? { t: 'table', head: (b.head || []).map(String), rows: (b.rows || []).map(r => r.map(String)) } : { t: b.t, text: String(b.text || '') }) }));
  if (!secs.length) throw new Error('keine Abschnitte');
  const qs = (raw.questions || []).map((q, i) => { const sec = secs[Math.min(secs.length, Math.max(1, +q.sec || 1)) - 1].id; const base = { id: id + '-' + i, ch: id, sec, q: String(q.q || ''), explain: q.explain ? String(q.explain) : '' };
    if (q.type === 'mc' && Array.isArray(q.options) && q.options.length >= 2 && q.answer >= 0 && q.answer < q.options.length) return { ...base, type: 'mc', options: q.options.map(String), answer: +q.answer };
    if (q.type === 'tf' && typeof q.answer === 'boolean') return { ...base, type: 'tf', answer: q.answer };
    if (q.type === 'cloze' && /___/.test(q.q) && Array.isArray(q.answers) && q.answers.length) return { ...base, type: 'cloze', answers: q.answers.map(String) };
    if (q.type === 'open' && q.answer) return { ...base, type: 'open', answer: String(q.answer) };
    return null; }).filter(q => q && q.q);
  return { id, nr: String(n), title: String(raw.title || 'Kapitel ' + n), sections: secs, questions: qs, links: [] };
}
RENDER.neu = el => {
  el.innerHTML = `<div class="sp-head"><h1>Eigene Unterlagen</h1><p class="muted">Lade ein Skript, Folien als PDF, Fotos deiner Mitschrift oder füge Text ein. Die KI macht daraus ein Thema mit Abschnitten und Fragen – mit Lernpfad, Wiederholung und Spielen.</p></div>
  <form class="panel up-form" id="upForm">
    <label>Titel<input id="upTitle" required maxlength="60" placeholder="z. B. Biochemie – Enzyme"></label>
    <label>Fach<input id="upFach" maxlength="40" placeholder="z. B. Biochemie"></label>
    <label class="up-drop" id="upDrop"><input type="file" id="upFile" accept=".pdf,.txt,.md,image/*" multiple><b>Dateien wählen oder hierher ziehen</b><span class="muted">PDF, TXT, MD oder Fotos · mehrere möglich</span><span id="upList"></span></label>
    <label>oder Text einfügen<textarea id="upText" rows="5" placeholder="Text aus deinen Unterlagen …"></textarea></label>
    <p class="up-note">Hinweis: Der Text wird zur Verarbeitung an einen KI-Dienst geschickt (${CAP.sample ? 'Claude' : 'Puter, ggf. mit Anmeldung'}). Lade keine persönlichen Daten hoch. Das fertige Thema bleibt nur in diesem Browser. KI kann sich irren – prüf die Fakten mit deinen Unterlagen.</p>
    <button class="btn primary big" id="upGo">Thema erstellen</button><div id="upState" class="up-state" aria-live="polite"></div>
  </form>
  ${customList().length ? `<section class="panel up-mine"><h2>Deine eigenen Themen</h2>${customList().map(t => `<div class="up-row"><a href="#${t.slug}/start"><b>${esc(t.title)}</b><small>${t.count} Fragen</small></a><button class="btn sm ghost" data-exp="${t.slug}">Als Datei</button><button class="btn sm ghost" data-del="${t.slug}">Löschen</button></div>`).join('')}</section>` : ''}`;
  const files = []; const list = $('#upList', el);
  const addFiles = fl => { [...fl].forEach(f => files.push(f)); list.textContent = files.map(f => f.name).join(', '); };
  $('#upFile', el).onchange = e => addFiles(e.target.files);
  const drop = $('#upDrop', el); ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); })); ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => addFiles(e.dataTransfer.files));
  el.onclick = e => {
    const d = e.target.closest('[data-del]'), x = e.target.closest('[data-exp]');
    if (d) { if (d.dataset.sure) { localStorage.removeItem(CUSTOM_KEY + ':' + d.dataset.del); localStorage.removeItem(tkey(d.dataset.del)); store.set(CUSTOM_KEY, customList().filter(t => t.slug !== d.dataset.del)); TOPICS = TOPICS.filter(t => t.slug !== d.dataset.del); toast('Gelöscht'); RENDER.neu(el); } else { d.dataset.sure = 1; d.textContent = 'Wirklich löschen?'; d.classList.add('danger'); } }
    if (x) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(store.get(CUSTOM_KEY + ':' + x.dataset.exp), null, 1)], { type: 'application/json' })); a.download = x.dataset.exp + '.json'; a.click(); }
  };
  $('#upForm', el).onsubmit = async e => {
    e.preventDefault(); const btn = $('#upGo', el), stt = $('#upState', el), title = $('#upTitle', el).value.trim(), fach = $('#upFach', el).value.trim();
    btn.disabled = true; const say = m => stt.innerHTML = `<span class="up-spin" aria-hidden="true"></span>${esc(m)}`;
    try {
      let text = $('#upText', el).value;
      for (const f of files) { say('Lese ' + f.name + ' …'); text += '\n\n' + await fileText(f); }
      if (text.trim().length < 200) throw new Error('Zu wenig Text gefunden (mindestens ein paar Absätze).');
      const parts = chunk(text).slice(0, 6), chapters = [];
      for (let i = 0; i < parts.length; i++) { say(`KI erstellt Kapitel ${i + 1} von ${parts.length} … (dauert ca. 20–60 s)`); let ch = null;
        for (let a = 0; a < 2 && !ch; a++) { try { ch = normChapter(parseJSON(await askAI(genPrompt(fach, parts[i], i + 1, parts.length))), i + 1); } catch (er) { if (a) throw new Error('Die KI hat kein gültiges Kapitel geliefert. Bitte nochmal versuchen.'); } }
        chapters.push(ch); }
      const slug = 'eigen-' + (title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'thema') + '-' + Date.now().toString(36);
      const data = { slug, title, fach: fach || 'Eigene Unterlagen', desc: 'Aus deinen Unterlagen erstellt (KI) – Fakten mit dem Original prüfen.', accent: '#7A5AA8', ai: true, chapters };
      saveCustom(slug, data); celebrate(); toast('Thema erstellt'); go(slug + '/start');
    } catch (er) { stt.innerHTML = `<span class="up-err">${esc(er.message || 'Fehler')}</span>`; btn.disabled = false; }
  };
};

/* Bibliothek: sinnvolle Links zum Weiterlernen */
const LINKS = [
  ['Super Daily: Rare Med', 'https://sirbaluu.github.io/super-daily/rare-med/', 'Tägliche Patientenfälle raten – passend zu Medizintechnik.'],
  ['Super Daily: Super Rare', 'https://sirbaluu.github.io/super-daily/super-rare/', 'Quiz-Modi mit Schulthemen, Strahlentherapie und AYCQ.'],
  ['SRDP-Aufgabenpool', 'https://www.matura.gv.at/', 'Offizielle Maturaaufgaben und Lösungen (BMBWF).'],
  ['serlo', 'https://de.serlo.org/', 'Freie Erklärungen und Übungen für Mathematik.'],
  ['GeoGebra', 'https://www.geogebra.org/', 'Funktionen, Statistik und Wahrscheinlichkeit interaktiv.'],
  ['LEIFIphysik', 'https://www.leifiphysik.de/', 'Physik verständlich erklärt, auch Strahlung und Elektrizität.'],
  ['Krebsinformationsdienst', 'https://www.krebsinformationsdienst.de/', 'Seriöse Infos zur Strahlentherapie (DKFZ).'],
  ['Duden', 'https://www.duden.de/', 'Rechtschreibung und Grammatik für Deutsch.']
];
const _home = RENDER.home;
RENDER.home = el => {
  _home(el);
  el.insertAdjacentHTML('beforeend', `<section class="panel ls-links" aria-label="Mehr zum Lernen"><h2>Mehr zum Lernen</h2><div class="ls-lgrid">${LINKS.map(([n, u, d]) => `<a href="${u}" target="_blank" rel="noopener"><b>${esc(n)}</b><span>${esc(d)}</span></a>`).join('')}</div></section>`);
};

applyOpt(); addEventListener('hashchange', () => { WANT = location.hash.slice(1); route(); }); route();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
