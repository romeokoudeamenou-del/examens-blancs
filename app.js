'use strict';
/* Examens blancs : interface. Les données sont stockées par le serveur Java (/api/state). */

// ============================================================ utilitaires
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => (v === '' || v == null || isNaN(+v)) ? null : +v;
const f = (v, d = 2) => v == null ? '–' : v.toFixed(d).replace('.', ',');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const median = a => { const o = a.slice().sort((x, y) => x - y), n = o.length; return n % 2 ? o[(n - 1) / 2] : (o[n / 2 - 1] + o[n / 2]) / 2 };
const stdev = a => { const m = mean(a); return Math.sqrt(mean(a.map(v => (v - m) ** 2))) };
const lines = t => t.split('\n').map(x => x.trim()).filter(Boolean);
const matricule = id => 'ELV-' + String(id).slice(-8).toUpperCase();
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

let S = null;                                   // état de l'application
const UI = { tab: 'home', cls: '', subSel: '', docT: 'admis', q: '', editId: '', unlocked: false, serverDown: '' };

// ============================================================ état par défaut et migration
function defaultState() {
  return {
    v: 2,
    cfg: {
      school: 'Mon établissement', year: '2026-2027', max: 20, pass: 10, head: '', logo: '', lock: '',
      subjects: [{ n: 'Français', c: 4 }, { n: 'Mathématiques', c: 4 }, { n: 'Anglais', c: 2 }, { n: 'SVT', c: 2 }, { n: 'PCT', c: 2 }, { n: 'Histoire-Géo', c: 2 }],
      cs: {}, classes: ['3e A', '3e B'], teachers: {}, tit: {},
      mentions: [{ min: 16, l: 'Très bien' }, { min: 14, l: 'Bien' }, { min: 12, l: 'Assez bien' }, { min: 10, l: 'Passable' }, { min: 0, l: 'Insuffisant' }]
    },
    exams: [{ id: 'e1', name: 'Examen blanc n° 1' }], cur: 'e1',
    students: [], log: [], ui: { theme: 'auto' }
  };
}

/** Accepte le format actuel (v2) ou l'ancienne version du site (notes dans student.all[indexExamen]). */
function migrate(d) {
  const base = defaultState();
  if (!d || typeof d !== 'object') return base;
  if (d.v === 2) {
    d.cfg = Object.assign({}, base.cfg, d.cfg);
    if (!Array.isArray(d.exams) || !d.exams.length) d.exams = base.exams;
    if (!d.exams.some(e => e.id === d.cur)) d.cur = d.exams[0].id;
    d.students = Array.isArray(d.students) ? d.students : [];
    d.log = Array.isArray(d.log) ? d.log : [];
    d.ui = Object.assign({}, base.ui, d.ui);
    d.students.forEach(s => { s.marks = s.marks || {}; s.ap = s.ap || {}; if (!s.matricule) s.matricule = matricule(s.id) });
    return d;
  }
  const cfg = Object.assign({}, base.cfg, d.cfg || {});
  const names = Array.isArray(d.exams) && d.exams.length ? d.exams : [(d.cfg && d.cfg.exam) || 'Examen blanc n° 1'];
  const exams = names.map((n, i) => ({ id: 'e' + (i + 1), name: String(n) }));
  const cur = exams[Math.min(Math.max(+d.cur || 0, 0), exams.length - 1)].id;
  delete cfg.exam;
  const students = (Array.isArray(d.students) ? d.students : []).map(o => {
    const s = { id: String(o.id || uid()), matricule: o.matricule || '', nom: String(o.nom || ''), classe: String(o.classe || ''), marks: {}, ap: {} };
    if (!s.matricule) s.matricule = matricule(s.id);
    const put = (eid, notes) => {
      for (const [k, v] of Object.entries(notes || {})) {
        if (k.startsWith('ap:')) (s.ap[eid] = s.ap[eid] || {})[k.slice(3)] = String(v);
        else (s.marks[eid] = s.marks[eid] || {})[k] = String(v);
      }
    };
    if (o.all && typeof o.all === 'object') for (const [i, n] of Object.entries(o.all)) { const ex = exams[+i]; if (ex) put(ex.id, n) }
    else if (o.notes && typeof o.notes === 'object') put(cur, o.notes);
    return s;
  });
  return Object.assign(base, { cfg, exams, cur, students, log: Array.isArray(d.log) ? d.log : [] });
}

// ============================================================ API et sauvegarde
async function api(path, opt = {}) {
  const r = await fetch(path, Object.assign({}, opt, { headers: Object.assign({ 'X-App': 'examens' }, opt.headers || {}) }));
  if (!r.ok) {
    let m = 'Erreur ' + r.status;
    try { m = (await r.json()).error || m } catch (e) { /* corps vide */ }
    throw new Error(m);
  }
  return r;
}

let saveTimer = 0, saving = false, dirty = false;
function setStatus(kind, msg) {
  const el = $('#sv'); if (!el) return;
  el.className = 'pill ' + kind;
  el.lastElementChild.textContent = { saved: 'Enregistré', pending: 'Modifications…', saving: 'Enregistrement…', error: msg || 'Erreur d’enregistrement' }[kind];
}
function save() { dirty = true; setStatus('pending'); clearTimeout(saveTimer); saveTimer = setTimeout(flush, 350) }
async function flush() {
  if (saving) { saveTimer = setTimeout(flush, 200); return }
  if (!dirty) return;
  dirty = false; saving = true; setStatus('saving');
  try {
    await api('/api/state', { method: 'PUT', body: JSON.stringify(S), headers: { 'Content-Type': 'application/json' } });
    setStatus(dirty ? 'pending' : 'saved');
  } catch (e) {
    dirty = true; setStatus('error', 'Échec : ' + e.message); saveTimer = setTimeout(flush, 3000);
  } finally { saving = false }
}
addEventListener('pagehide', () => {
  if (dirty && S) fetch('/api/state', { method: 'PUT', body: JSON.stringify(S), keepalive: true, headers: { 'X-App': 'examens', 'Content-Type': 'application/json' } });
});

function logit(t) {
  const k = t.split(' : ')[0], L = S.log[0];
  if (L && L[1].split(' : ')[0] === k) S.log.shift();
  S.log.unshift([new Date().toISOString().slice(0, 16).replace('T', ' '), t]);
  S.log.length = Math.min(S.log.length, 300);
}

// ============================================================ calculs
const curExam = () => S.exams.find(e => e.id === S.cur) || S.exams[0];
const subs = c => (S.cfg.cs && S.cfg.cs[c]) || S.cfg.subjects;
const inCls = c => S.students.filter(s => s.classe === c);
const byId = id => S.students.find(s => s.id === id);
const rawMark = (s, n, e = S.cur) => s.marks[e] && s.marks[e][n];
/** Note valide (entre 0 et la note maximale) ; null si vide, « abs » ou hors barème. */
function mk(s, n, e = S.cur) { const v = num(rawMark(s, n, e)); return v != null && v >= 0 && v <= S.cfg.max ? v : null }
function avg(s, e = S.cur) {
  let t = 0, w = 0;
  for (const x of subs(s.classe)) { const v = mk(s, x.n, e); if (v != null) { t += v * x.c; w += x.c } }
  return w ? t / w : null;
}
function ranked(c, e = S.cur) {
  const l = inCls(c).map(s => ({ s, a: avg(s, e), r: null }));
  const o = l.filter(x => x.a != null).sort((a, b) => b.a - a.a);
  o.forEach((x, i) => x.r = i && Math.abs(x.a - o[i - 1].a) < 1e-9 ? o[i - 1].r : i + 1);
  return o.concat(l.filter(x => x.a == null).sort((a, b) => a.s.nom.localeCompare(b.s.nom)));
}
const mention = a => a == null ? '' : (S.cfg.mentions.slice().sort((x, y) => y.min - x.min).find(m => a >= m.min) || { l: '' }).l;
const decision = a => a == null ? 'Non noté' : a >= S.cfg.pass ? 'Admis' : 'Ajourné';
const vals = (c, n) => inCls(c).map(s => mk(s, n)).filter(v => v != null);
const teacher = (c, n) => (S.cfg.teachers && S.cfg.teachers[c + '|' + n]) || '';
const rk = r => r ? r + (r === 1 ? 'er' : 'e') : '–';
function allRanked() {
  const o = [];
  S.cfg.classes.forEach(c => ranked(c).forEach(x => { if (x.a != null) o.push(Object.assign(x, { c })) }));
  o.sort((a, b) => b.a - a.a);
  o.forEach((x, i) => x.g = i && Math.abs(x.a - o[i - 1].a) < 1e-9 ? o[i - 1].g : i + 1);
  return o;
}
function gradeClass(v) {
  if (v == null) return '';
  const m = S.cfg.max;
  return v < S.cfg.pass ? 'g-bad' : v >= 0.8 * m ? 'g-top' : v >= 0.7 * m ? 'g-good' : 'g-mid';
}

// ============================================================ petits composants
function toast(msg, kind = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + kind; t.textContent = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320) }, 3200);
}
function bars(L, max = S.cfg.max) {
  if (!L.length) return '';
  return `<div class="bars">${L.map(([l, v], i) => `<div><span>${esc(l)}</span><u><i class="${v < S.cfg.pass ? 'low' : ''}" style="--w:${Math.min(100, Math.round(100 * v / max))}%;--i:${i}"></i><s style="left:${100 * S.cfg.pass / max}%"></s></u><b>${f(v)}</b></div>`).join('')}</div><p class="mut np" style="margin:6px 0 0;font-size:.85rem">Le trait marque le seuil de réussite.</p>`;
}
function hist(A) {
  const step = S.cfg.max / 10, bins = Array(10).fill(0);
  A.forEach(a => bins[Math.max(0, Math.min(9, Math.floor(a / step)))]++);
  const mx = Math.max(...bins, 1);
  return `<div class="hist">${bins.map((b, i) => `<div title="${b} élève(s)">${b || ''}<i style="--h:${Math.round(100 * b / mx)}%;--i:${i}"></i><span>${Math.round(i * step)}</span></div>`).join('')}</div>`;
}
const kpi = (i, label, value, sub, attrs = '') => `<div class="kpi" style="--i:${i}"><div class="l">${label}</div><div class="v" ${attrs}>${value}</div><div class="s">${sub}</div></div>`;
const donut = (i, pct, label, sub) => `<div class="kpi donut" style="--i:${i}"><svg viewBox="0 0 120 120"><circle class="bg" cx="60" cy="60" r="48"/><circle class="fg" cx="60" cy="60" r="48" style="--len:${(pct * 3.016).toFixed(1)}"/></svg><div><div class="l">${label}</div><div class="v" data-count="${pct}" data-dec="0" data-suffix=" %">${Math.round(pct)} %</div><div class="s">${sub}</div></div></div>`;
const tb = (h, rows, cls = '') => `<div class="scroll"><table class="${cls}"><thead><tr>${h.map(x => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.map((r, i) => `<tr style="--i:${i}">${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

function animateCounts() {
  $$('[data-count]').forEach(el => {
    const to = +el.dataset.count, dec = +(el.dataset.dec || 0), suf = el.dataset.suffix || '';
    const fmt = v => v.toFixed(dec).replace('.', ',') + suf;
    if (reduced || !isFinite(to)) { el.textContent = fmt(to); return }
    const t0 = performance.now(), dur = 800;
    const tick = now => {
      const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt(to * e);
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

function confetti() {
  if (reduced) return;
  const cv = $('#fx'), ctx = cv.getContext('2d');
  cv.width = innerWidth; cv.height = innerHeight;
  const cols = ['#4f46e5', '#06b6d4', '#f59e0b', '#ec4899', '#22c55e', '#a855f7'];
  const P = Array.from({ length: 140 }, () => ({
    x: innerWidth / 2 + (Math.random() - .5) * 200, y: innerHeight * .35, vx: (Math.random() - .5) * 14, vy: -Math.random() * 13 - 4,
    w: 6 + Math.random() * 7, h: 4 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: cols[(Math.random() * cols.length) | 0]
  }));
  const t0 = performance.now();
  (function frame(now) {
    const t = now - t0;
    ctx.clearRect(0, 0, cv.width, cv.height);
    P.forEach(p => {
      p.vy += .32; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.vx *= .99;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.globalAlpha = Math.max(0, 1 - t / 2600);
      ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
    });
    if (t < 2600) requestAnimationFrame(frame); else ctx.clearRect(0, 0, cv.width, cv.height);
  })(t0);
}

// ============================================================ en-tête, navigation, sélecteurs
const TABS = [['home', '🏠', 'Accueil'], ['notes', '✏️', 'Notes'], ['rang', '🏆', 'Classement'], ['gen', '🌍', 'Général'], ['stats', '📊', 'Statistiques'], ['bul', '🧾', 'Bulletins'], ['doc', '📄', 'Documents'], ['eleves', '👥', 'Élèves'], ['cfg', '⚙️', 'Paramètres']];

function applyTheme() { document.documentElement.dataset.theme = S.ui.theme || 'auto' }
const isDark = () => S.ui.theme === 'dark' || (S.ui.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);

function renderHeader() {
  const ex = curExam();
  $('#t1').textContent = ex.name;
  $('#t2').textContent = S.cfg.school + ' · ' + S.cfg.year;
  $('#logo').src = S.cfg.logo || 'icon.png';
  const fav = $('link[rel=icon]'); if (fav) fav.href = S.cfg.logo || 'icon.png';
  $('#tools').innerHTML = `<select data-a="exam" aria-label="Examen">${S.exams.map(e => `<option value="${esc(e.id)}" ${e.id === S.cur ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select>
    <button data-a="newex" title="Créer un nouvel examen">＋ Nouvel examen</button>
    <span class="pill saved" id="sv"><i></i><span>Enregistré</span></span>
    <button data-a="theme" title="Changer de thème" aria-label="Changer de thème">${isDark() ? '☀️' : '🌙'}</button>`;
}
function renderNav() {
  $('#nav').innerHTML = TABS.map(([k, i, l]) => `<button role="tab" data-t="${k}" class="${k === UI.tab ? 'on' : ''}" aria-selected="${k === UI.tab}"><span>${i}</span>${l}</button>`).join('');
}
function sel(extra = '') {
  if (!S.cfg.classes.includes(UI.cls)) UI.cls = S.cfg.classes[0] || '';
  return `<div class="row np"><label class="sel">Classe <select data-a="cls">${S.cfg.classes.map(c => `<option ${c === UI.cls ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>${extra}</div>`;
}
const printBtn = (extra = '') => `<button class="btn sec" data-a="print">🖨️ Imprimer / PDF</button>${extra}`;
const none = '<p class="empty">Aucun élève dans cette classe. Ajoutez-les dans l’onglet <b>Élèves</b>.</p>';
const header2 = () => `<h2 style="margin-top:0">${esc(S.cfg.school)} · ${esc(curExam().name)} · ${esc(S.cfg.year)} · ${esc(UI.cls)}</h2>`;

// ============================================================ vues
function vHome() {
  const ex = curExam(), all = allRanked(), total = S.students.length, A = all.map(x => x.a);
  const h = new Date().getHours();
  const hero = `<section class="hero"><div><h2>${h < 18 ? 'Bonjour' : 'Bonsoir'} 👋</h2><div class="mut">${esc(S.cfg.school)} · ${esc(ex.name)} · ${esc(S.cfg.year)}</div></div>
    <div class="row np" style="margin:0"><button class="btn pri" data-t="notes">✏️ Saisir les notes</button><button class="btn sec" data-t="rang">🏆 Classement</button><button class="btn sec" data-t="bul">🧾 Bulletins</button></div></section>`;
  if (!total) {
    return hero + `<h2 style="margin-top:6px">Bienvenue, voici comment démarrer</h2><div class="steps">
      <div class="step"><b class="n">1</b><b>Régler l’établissement</b><p class="mut">Nom, classes, matières, coefficients et mentions.</p><button class="btn sec" data-t="cfg">⚙️ Paramètres</button></div>
      <div class="step"><b class="n">2</b><b>Ajouter les élèves</b><p class="mut">À la main, en collant une liste ou en important un fichier Excel/CSV.</p><button class="btn sec" data-t="eleves">👥 Élèves</button></div>
      <div class="step"><b class="n">3</b><b>Saisir les notes</b><p class="mut">Tout se calcule en direct : moyennes, rangs, mentions.</p><button class="btn sec" data-t="notes">✏️ Notes</button></div>
      <div class="step"><b class="n">4</b><b>Éditer les documents</b><p class="mut">Bulletins, procès-verbal, listes d’admis, exports Excel.</p><button class="btn sec" data-t="doc">📄 Documents</button></div></div>`;
  }
  const pass = A.filter(a => a >= S.cfg.pass).length, rate = A.length ? 100 * pass / A.length : 0, best = all[0];
  const kp = `<div class="kpis">
    ${kpi(0, 'Élèves', total, S.cfg.classes.length + ' classe(s)', `data-count="${total}" data-dec="0"`)}
    ${kpi(1, 'Élèves notés', A.length, 'sur ' + total, `data-count="${A.length}" data-dec="0"`)}
    ${A.length ? kpi(2, 'Moyenne générale', f(mean(A)), 'sur ' + S.cfg.max, `data-count="${mean(A)}" data-dec="2"`) : kpi(2, 'Moyenne générale', '–', 'pas encore de notes')}
    ${A.length ? donut(3, rate, 'Réussite', pass + ' admis sur ' + A.length) : ''}
    ${best ? kpi(4, 'Meilleure moyenne', f(best.a), esc(best.s.nom) + ' · ' + esc(best.c), `data-count="${best.a}" data-dec="2"`) : ''}</div>`;

  const prog = S.cfg.classes.map((c, i) => {
    const L = inCls(c), sb = subs(c), exp = L.length * sb.length;
    const got = L.reduce((n, s) => n + sb.filter(x => String(rawMark(s, x.n) ?? '').trim() !== '').length, 0);
    const p = exp ? Math.round(100 * got / exp) : 0;
    return `<div style="margin:10px 0"><div class="row" style="margin:0 0 4px;justify-content:space-between"><b>${esc(c)}</b><span class="mut">${got}/${exp} notes · <b>${p} %</b></span></div><div class="prog"><i style="--w:${p}%"></i></div></div>`;
  }).join('');
  const top = all.slice(0, 5).map((x, i) => `<li style="--i:${i}"><span class="rk">${x.g}</span><span class="nm">${esc(x.s.nom)} <small>${esc(x.c)}</small></span><b>${f(x.a)}</b></li>`).join('');
  const low = all.filter(x => x.a < S.cfg.pass).slice(-5).reverse().map((x, i) => `<li style="--i:${i}"><span class="rk" style="background:var(--badb);color:var(--bad)">!</span><span class="nm">${esc(x.s.nom)} <small>${esc(x.c)}</small></span><b class="ko">${f(x.a)}</b></li>`).join('');
  const names = [...new Set(S.cfg.classes.flatMap(c => subs(c).map(x => x.n)))];
  const sm = names.map(n => { const v = S.cfg.classes.flatMap(c => subs(c).some(x => x.n === n) ? vals(c, n) : []); return v.length ? [n, mean(v)] : null }).filter(Boolean);
  return hero + kp +
    `<div class="two"><div><h2>Avancement de la saisie</h2><div class="card">${prog || '<span class="mut">Aucune classe.</span>'}</div></div>
     <div><h2>🏅 Meilleures moyennes</h2><div class="card">${top ? `<ul class="list">${top}</ul>` : '<span class="mut">Saisissez des notes pour voir le palmarès.</span>'}</div></div></div>
    <div class="two"><div><h2>Moyenne par matière</h2><div class="card">${sm.length ? bars(sm) : '<span class="mut">Pas encore de notes.</span>'}</div></div>
     <div><h2>🤝 À accompagner</h2><div class="card">${low ? `<ul class="list">${low}</ul>` : `<span class="mut">${A.length ? 'Aucun élève sous le seuil, bravo !' : 'Pas encore de notes.'}</span>`}</div></div></div>`;
}

function vNotes() {
  const q = UI.q.trim().toLowerCase();
  const L = inCls(UI.cls), V = q ? L.filter(s => s.nom.toLowerCase().includes(q)) : L, sb = subs(UI.cls);
  const search = `<input class="search" type="search" data-a="q" placeholder="🔎 Rechercher un élève" aria-label="Rechercher un élève" value="${esc(UI.q)}">`;
  if (!L.length) return sel() + none;
  const exp = L.length * sb.length, got = L.reduce((n, s) => n + sb.filter(x => String(rawMark(s, x.n) ?? '').trim() !== '').length, 0);
  return sel(search + `<span class="mut" id="cmp">${got}/${exp} notes saisies</span>`) +
    `<div class="scroll"><table class="rows"><thead><tr><th class="sticky">Élève</th>${sb.map(x => `<th>${esc(x.n)}<small>coef. ${x.c}</small></th>`).join('')}<th>Moyenne</th></tr></thead><tbody>
    ${V.map((s, r) => `<tr style="--i:${r}"><td class="sticky">${esc(s.nom)}</td>${sb.map((x, c) => {
      const raw = rawMark(s, x.n), v = num(raw);
      const out = v != null && (v < 0 || v > S.cfg.max);
      return `<td><input class="n ${out ? 'bad' : gradeClass(mk(s, x.n))}" inputmode="decimal" autocomplete="off" aria-label="${esc(s.nom)} – ${esc(x.n)}" data-id="${esc(s.id)}" data-sub="${esc(x.n)}" data-r="${r}" data-c="${c}" value="${esc(raw ?? '')}"></td>`;
    }).join('')}<td class="b" id="m${esc(s.id)}">${f(avg(s))}</td></tr>`).join('')}</tbody></table></div>
    ${V.length ? '' : '<p class="empty" style="margin-top:12px">Aucun élève ne correspond à la recherche.</p>'}
    <p class="mut" style="margin-top:12px">Notes sur ${S.cfg.max}. Utilisez <b>Entrée</b> ou les flèches ↑ ↓ pour passer d’un élève à l’autre. Laissez vide ou écrivez « abs » pour un absent : la matière est ignorée dans sa moyenne. Les notes hors barème sont signalées en rouge et ignorées.</p>`;
}

function vRang() {
  const R = ranked(UI.cls);
  if (!R.length) return sel() + none;
  const P = R.filter(x => x.a != null).slice(0, 3);
  const medal = ['🥇', '🥈', '🥉'];
  const podium = P.length ? `<div class="podium np">${[1, 0, 2].filter(i => P[i]).map(i => `<div class="pod p${i + 1}" style="--d:${(2 - i) * 180}ms"><div class="medal">${medal[i]}</div><div class="pn" title="${esc(P[i].s.nom)}">${esc(P[i].s.nom)}</div><div class="pa">${f(P[i].a)}</div><div class="blk" style="--h:${[130, 96, 70][i]}px;--d:${(2 - i) * 180}ms">${P[i].r}</div></div>`).join('')}</div>` : '';
  return sel(printBtn(`<button class="btn sec" data-a="dlrx">⬇️ Excel</button><button class="btn sec" data-a="dlrc">⬇️ CSV</button><button class="btn sec" data-a="fx">🎉</button>`)) + header2() + podium +
    `<div class="scroll"><table class="rows"><thead><tr><th>Rang</th><th>Élève</th><th>Moyenne</th><th>Mention</th></tr></thead><tbody>${R.map((x, i) => `<tr style="--i:${i}"><td class="b">${rk(x.r)}</td><td>${esc(x.s.nom)}</td><td class="b ${x.a != null ? (x.a >= S.cfg.pass ? 'ok' : 'ko') : ''}">${f(x.a)}</td><td>${x.a != null ? `<span class="tag ${x.a >= S.cfg.pass ? 'ok' : 'ko'}">${esc(mention(x.a))}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
}

function vGen() {
  const o = allRanked();
  if (!o.length) return '<p class="empty">Saisissez des notes pour voir le classement général.</p>';
  const cmp = S.cfg.classes.map(c => { const A = ranked(c).filter(x => x.a != null).map(x => x.a); return A.length ? [c, A.length, f(mean(A)), f(Math.max(...A)), Math.round(100 * A.filter(a => a >= S.cfg.pass).length / A.length) + ' %'] : null }).filter(Boolean);
  return `<div class="row np">${printBtn('<button class="btn sec" data-a="dlx">⬇️ Excel</button><button class="btn sec" data-a="dlc">⬇️ CSV</button>')}</div>
    <h2 style="margin-top:0">${esc(curExam().name)} : classement général</h2>
    <div class="scroll"><table class="rows"><thead><tr><th>Rang</th><th>Élève</th><th>Classe</th><th>Rang en classe</th><th>Moyenne</th><th>Mention</th></tr></thead><tbody>${o.map((x, i) => `<tr style="--i:${i}"><td class="b">${x.g}</td><td>${esc(x.s.nom)}</td><td>${esc(x.c)}</td><td>${x.r}</td><td class="b ${x.a >= S.cfg.pass ? 'ok' : 'ko'}">${f(x.a)}</td><td><span class="tag ${x.a >= S.cfg.pass ? 'ok' : 'ko'}">${esc(mention(x.a))}</span></td></tr>`).join('')}</tbody></table></div>
    <h2>Comparaison des classes</h2>${tb(['Classe', 'Notés', 'Moyenne', 'Meilleure', 'Admis'], cmp, 'rows')}`;
}

function genRows() {
  return [['Rang', 'Élève', 'Classe', 'Rang en classe', 'Moyenne', 'Mention']].concat(allRanked().map(x => [x.g, x.s.nom, x.c, x.r, Math.round(x.a * 100) / 100, mention(x.a)]));
}
function clsRows() {
  return [['Rang', 'Élève', 'Moyenne', 'Mention']].concat(ranked(UI.cls).filter(x => x.a != null).map(x => [x.r, x.s.nom, Math.round(x.a * 100) / 100, mention(x.a)]));
}

function vSub(n) {
  const L = inCls(UI.cls).map(s => ({ s, v: mk(s, n) })).filter(x => x.v != null).sort((a, b) => b.v - a.v);
  if (!L.length) return '<p class="empty">Aucune note dans cette matière.</p>';
  const V = L.map(x => x.v), m = mean(V), p = V.filter(v => v >= S.cfg.pass).length;
  let r = 0;
  return header2() + `<h3>Statistiques : ${esc(n)}</h3>
    <dl><div><dt>Notes</dt><dd>${V.length}</dd></div><div><dt>Moyenne</dt><dd>${f(m)}</dd></div><div><dt>Médiane</dt><dd>${f(median(V))}</dd></div><div><dt>Min / Max</dt><dd>${f(Math.min(...V))} / ${f(Math.max(...V))}</dd></div><div><dt>Écart-type</dt><dd>${f(stdev(V))}</dd></div><div><dt>≥ ${S.cfg.pass}</dt><dd>${p} sur ${V.length} (${Math.round(100 * p / V.length)} %)</dd></div></dl>
    ${hist(V)}<div style="margin-top:14px">${tb(['Rang', 'Élève', 'Note'], L.map((x, i) => { if (!i || x.v !== L[i - 1].v) r = i + 1; return [r, x.s.nom, f(x.v)] }), 'rows')}</div>
    <p style="margin-top:24px;break-inside:avoid">Enseignant de ${esc(n)} : <b>${esc(teacher(UI.cls, n))}</b><br><br>Signature : ____________________</p>${sig2(UI.cls)}`;
}
const sig2 = (c, par) => `<div style="display:flex;justify-content:space-between;gap:12px;margin-top:32px;break-inside:avoid">${par ? '<span>Les parents<br><br><br>Signature</span>' : ''}<span>Le titulaire de classe<br>${esc((S.cfg.tit && S.cfg.tit[c]) || '')}<br><br>Signature</span><span>Le chef d’établissement<br>${esc(S.cfg.head || '')}<br><br>Signature</span></div>`;
const pick = () => `<label class="sel np">Matière <select data-a="sub"><option value="">Toutes</option>${subs(UI.cls).map(m => `<option ${m.n === UI.subSel ? 'selected' : ''}>${esc(m.n)}</option>`).join('')}</select></label>`;

function vStats() {
  if (UI.subSel && subs(UI.cls).some(m => m.n === UI.subSel)) return sel(pick() + printBtn()) + vSub(UI.subSel);
  const R = ranked(UI.cls).filter(x => x.a != null);
  if (!R.length) return sel() + '<p class="empty">Saisissez des notes pour voir les statistiques de cette classe.</p>';
  const A = R.map(x => x.a), p = A.filter(a => a >= S.cfg.pass).length, n = inCls(UI.cls).length;
  const rows = subs(UI.cls).map((x, i) => {
    const v = vals(UI.cls, x.n);
    if (!v.length) return `<tr style="--i:${i}"><td>${esc(x.n)}</td><td>${x.c}</td><td colspan="7" class="mut">Aucune note saisie</td></tr>`;
    const ok = v.filter(z => z >= S.cfg.pass).length;
    return `<tr style="--i:${i}"><td><button class="btn sec" data-a="subquick" data-subject="${esc(x.n)}">${esc(x.n)}</button></td><td>${x.c}</td><td>${v.length}/${n}</td><td class="b">${f(mean(v))}</td><td>${f(median(v))}</td><td>${f(Math.min(...v))}</td><td>${f(Math.max(...v))}</td><td>${ok} (${Math.round(100 * ok / v.length)} %)</td><td>${f(stdev(v))}</td></tr>`;
  }).join('');
  const byCls = S.cfg.classes.map(c => [c, ranked(c).filter(x => x.a != null).map(x => x.a)]).filter(q => q[1].length).map(q => [q[0], mean(q[1])]);
  return sel(pick() + printBtn()) + header2() +
    `<div class="kpis"><div class="kpi" style="--i:0"><div class="l">Élèves notés</div><div class="v" data-count="${A.length}" data-dec="0">${A.length}</div></div>
     <div class="kpi" style="--i:1"><div class="l">Moyenne de classe</div><div class="v" data-count="${mean(A)}" data-dec="2">${f(mean(A))}</div></div>
     <div class="kpi" style="--i:2"><div class="l">Meilleure</div><div class="v">${f(Math.max(...A))}</div></div>
     <div class="kpi" style="--i:3"><div class="l">Plus faible</div><div class="v">${f(Math.min(...A))}</div></div>
     ${donut(4, 100 * p / A.length, 'Admis (≥ ' + S.cfg.pass + ')', p + ' sur ' + A.length)}</div>
    <h2>Statistiques détaillées par matière</h2><p class="mut np" style="margin-top:0">Cliquez sur une matière pour voir sa médiane, son écart-type, son classement et la répartition des notes.</p>
    <div class="scroll"><table class="rows"><thead><tr><th>Matière</th><th>Coef.</th><th>Notes saisies</th><th>Moyenne</th><th>Médiane</th><th>Min</th><th>Max</th><th>Admis</th><th>Écart-type</th></tr></thead><tbody>${rows}</tbody></table></div>
    <h2>Répartition des moyennes générales</h2>${hist(A)}
    <h2>Moyenne par matière</h2><div class="card">${bars(subs(UI.cls).map(x => [x.n, vals(UI.cls, x.n)]).filter(q => q[1].length).map(q => [q[0], mean(q[1])]))}</div>
    <h2>Moyenne par classe</h2><div class="card">${bars(byCls)}</div>`;
}

function bul(x, n) {
  const { s, a, r } = x, sb = subs(s.classe);
  const logo = S.cfg.logo ? `<img src="${S.cfg.logo}" alt="" style="height:56px;float:left;margin-right:12px">` : '';
  const evo = S.exams.length > 1 ? `<p>Évolution des moyennes</p>${bars(S.exams.map(e => [e.name, avg(s, e.id)]).filter(p => p[1] != null))}` : '';
  return `<section class="bul" data-student-id="${esc(s.id)}"><div class="top"><div>${logo}<h3>${esc(S.cfg.school)}</h3><div>${esc(curExam().name)} · ${esc(S.cfg.year)}</div></div>
    <div style="text-align:right"><h3>${esc(s.nom)}</h3><div>Classe : ${esc(s.classe)} · Matricule : ${esc(s.matricule || matricule(s.id))}</div><button class="btn sec np" data-print-one="${esc(s.id)}" style="margin-top:6px">🖨️ Imprimer ce bulletin</button></div></div>
    <div class="scroll" style="box-shadow:none"><table><thead><tr><th>Matière</th><th>Coef.</th><th>Note</th><th>Moy. classe</th><th>Min</th><th>Max</th><th>Rang</th><th>Appréciation</th><th>Visa enseignant</th></tr></thead><tbody>${sb.map(m => {
      const v = vals(s.classe, m.n), t = mk(s, m.n), ap = s.ap[S.cur] && s.ap[S.cur][m.n];
      return `<tr style="height:46px"><td>${esc(m.n)}<small>${esc(teacher(s.classe, m.n))}</small></td><td>${m.c}</td><td class="b">${t == null ? 'abs.' : f(t)}</td><td>${v.length ? f(mean(v)) : '–'}</td><td>${v.length ? f(Math.min(...v)) : '–'}</td><td>${v.length ? f(Math.max(...v)) : '–'}</td><td>${t == null ? '–' : 1 + v.filter(z => z > t).length + '/' + v.length}</td><td><input class="obs" data-ap="${esc(s.id)}" data-aps="${esc(m.n)}" aria-label="Appréciation ${esc(m.n)}" value="${esc(ap || mention(t))}"></td><td style="min-width:90px"></td></tr>`;
    }).join('')}</tbody></table></div>
    <dl style="margin-top:12px"><div><dt>Moyenne générale</dt><dd>${f(a)} / ${S.cfg.max}</dd></div><div><dt>Rang</dt><dd>${r ? r + ' / ' + n : '–'}</dd></div><div><dt>Mention</dt><dd>${mention(a) || '–'}</dd></div></dl>${evo}
    <div style="margin-top:18px;break-inside:avoid"><div style="font-weight:700;margin-bottom:4px">Observation :</div><div style="height:58px;border-bottom:1px solid #777"></div>
    <div style="margin-top:12px;display:flex;justify-content:space-between;gap:24px;flex-wrap:wrap"><div style="flex:1;min-width:220px">Nom et prénom du parent ou tuteur :<div style="height:28px;border-bottom:1px solid #777"></div></div><div style="width:190px">Signature du parent ou tuteur :<div style="height:28px;border-bottom:1px solid #777"></div></div></div></div>${sig2(s.classe, 0)}</section>`;
}
function vBul() {
  const R = ranked(UI.cls);
  if (!R.length) return sel() + none;
  const n = R.filter(x => x.a != null).length;
  return sel('<button class="btn pri" data-a="print">🖨️ Imprimer tous les bulletins</button><button class="btn sec" data-a="dlb">⬇️ Télécharger (HTML)</button>') + R.map(x => bul(x, n)).join('');
}

function docRows() {
  const R = ranked(UI.cls), sb = subs(UI.cls);
  if (UI.docT === 'releve' || UI.docT === 'rel1') return [['Élève', ...sb.map(m => m.n), 'Moyenne']].concat(R.map(x => [x.s.nom, ...sb.map(m => { const v = mk(x.s, m.n); return v == null ? '' : v }), x.a == null ? '' : Math.round(x.a * 100) / 100]));
  return [['Rang', 'Élève', 'Moyenne', 'Décision']].concat(R.map(x => [x.r || '', x.s.nom, x.a == null ? '' : Math.round(x.a * 100) / 100, decision(x.a)]));
}
function vDoc() {
  const R = ranked(UI.cls);
  if (!R.length) return sel() + none;
  const A = R.filter(x => x.a != null), ad = A.filter(x => x.a >= S.cfg.pass), sb = subs(UI.cls);
  const tools = `<label class="sel">Document <select data-a="doc">${[['admis', 'Admis et ajournés'], ['pv', 'Procès-verbal'], ['releve', 'Relevé de notes'], ['rel1', 'Relevés individuels']].map(([k, l]) => `<option value="${k}" ${k === UI.docT ? 'selected' : ''}>${l}</option>`).join('')}</select></label>${printBtn('<button class="btn sec" data-a="dldx">⬇️ Excel</button><button class="btn sec" data-a="dldc">⬇️ CSV</button>')}`;
  const line = x => [x.r || '–', x.s.nom, f(x.a), mention(x.a)], H = ['Rang', 'Élève', 'Moyenne', 'Mention'];
  let b;
  if (UI.docT === 'rel1') b = R.map(x => `<section class="bul"><div class="top"><div><h3>${esc(S.cfg.school)}</h3><div>${esc(curExam().name)} · ${esc(S.cfg.year)}</div></div><div style="text-align:right"><h3>Relevé de notes</h3><div>${esc(x.s.nom)} · ${esc(UI.cls)}</div></div></div>${tb(['Matière', 'Coef.', 'Note'], sb.map(m => { const v = mk(x.s, m.n); return [m.n, m.c, v == null ? 'abs.' : f(v)] }))}<p>Moyenne générale : <b>${f(x.a)}</b> / ${S.cfg.max}</p></section>`).join('');
  else if (UI.docT === 'releve') b = '<h3>Relevé de notes</h3>' + tb(['Élève', ...sb.map(m => m.n), 'Moyenne'], R.map(x => [x.s.nom, ...sb.map(m => { const v = mk(x.s, m.n); return v == null ? '–' : f(v) }), f(x.a)]), 'rows');
  else if (UI.docT === 'pv') b = `<h3>Procès-verbal des délibérations</h3><p>Classe ${esc(UI.cls)} : ${A.length} élève(s) noté(s), moyenne de classe ${A.length ? f(mean(A.map(x => x.a))) : '–'}, ${ad.length} admis, ${A.length - ad.length} ajourné(s) (seuil ${S.cfg.pass}/${S.cfg.max}).</p>` + tb(['Rang', 'Élève', 'Moyenne', 'Décision'], R.map(x => [x.r || '–', x.s.nom, f(x.a), decision(x.a)]), 'rows') + sig2(UI.cls);
  else b = `<h3>Admis (${ad.length})</h3>` + tb(H, ad.map(line), 'rows') + `<h3 style="margin-top:18px">Ajournés (${A.length - ad.length})</h3>` + tb(H, A.filter(x => x.a < S.cfg.pass).map(line), 'rows');
  return sel(tools) + header2() + b;
}

function vEleves() {
  const ed = byId(UI.editId);
  const profile = ed ? `<div class="profile"><div class="row"><h2 style="margin:0;flex:1">Modifier la fiche de ${esc(ed.nom)}</h2><button class="btn sec" data-a="close-profile">Fermer</button></div>
    <div class="grid"><label class="f">Matricule<input data-pf="matricule" value="${esc(ed.matricule)}"></label><label class="f">Nom et prénom<input data-pf="nom" value="${esc(ed.nom)}"></label>
    <label class="f">Classe<select data-pf="classe">${S.cfg.classes.map(c => `<option ${c === ed.classe ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label></div>
    <p class="mut">Seules les informations nécessaires à la gestion scolaire sont conservées : matricule, nom et prénom, classe.</p></div>` : '';
  const list = S.students.slice().sort((a, b) => a.classe.localeCompare(b.classe) || a.nom.localeCompare(b.nom));
  return `<h2 style="margin-top:0">Ajouter un élève</h2><div class="row np"><input id="nn" placeholder="Nom et prénom" aria-label="Nom et prénom"><select id="nc">${S.cfg.classes.map(c => `<option>${esc(c)}</option>`).join('')}</select><button class="btn pri" data-a="add">＋ Ajouter</button></div>${profile}
    <h2>Importer un fichier Excel ou CSV</h2><p class="mut" style="margin-top:0">Colonnes attendues : <b>Nom</b>, <b>Classe</b>, puis une colonne par matière (mêmes noms que dans Paramètres) pour importer aussi les notes. Formats : .xlsx et .csv.</p><input type="file" id="xl" accept=".xlsx,.csv,.txt" aria-label="Fichier Excel ou CSV">
    <h2>Ou coller une liste</h2><textarea id="imp" placeholder="Un élève par ligne : Nom;Classe&#10;Awa Diallo;3e A"></textarea><div class="row" style="margin-top:8px"><button class="btn sec" data-a="imp">Importer la liste</button></div>
    <h2>Élèves (${S.students.length})</h2>${list.length ? `<div class="scroll"><table class="rows"><tbody>${list.map((s, i) => `<tr style="--i:${i}"><td class="mut">${esc(s.matricule)}</td><td class="b">${esc(s.nom)}</td><td><span class="tag">${esc(s.classe)}</span></td><td><div class="actions"><button class="btn sec" data-edit="${esc(s.id)}">Modifier</button><button class="btn sec" data-print-one="${esc(s.id)}">Bulletin</button><button class="btn del" data-del="${esc(s.id)}">Supprimer</button></div></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Aucun élève pour le moment.</p>'}`;
}

function vCfg() {
  const c = S.cfg;
  return `<div class="grid"><label class="f">Établissement<input data-k="school" value="${esc(c.school)}"></label><label class="f">Intitulé de l’examen affiché<input data-k="exam" value="${esc(curExam().name)}"></label><label class="f">Année scolaire<input data-k="year" value="${esc(c.year)}"></label><label class="f">Note maximale<input data-k="max" inputmode="numeric" value="${c.max}"></label><label class="f">Seuil de réussite<input data-k="pass" inputmode="decimal" value="${c.pass}"></label><label class="f">Chef d’établissement<input data-k="head" value="${esc(c.head || '')}"></label></div>
    <h2>Matières et coefficients</h2><p class="mut" style="margin-top:0">Une ligne par matière : Matière;coefficient</p><textarea data-k="subjects" aria-label="Matières">${esc(c.subjects.map(x => x.n + ';' + x.c).join('\n'))}</textarea>
    <h2>Matières propres à une classe</h2><p class="mut" style="margin-top:0">Une ligne par classe : Classe|Matière;coef|Matière;coef. Les autres classes gardent la liste ci-dessus.</p><textarea data-k="cs" aria-label="Matières par classe">${esc(Object.entries(c.cs || {}).map(([k, v]) => k + '|' + v.map(x => x.n + ';' + x.c).join('|')).join('\n'))}</textarea>
    <h2>Enseignants par matière</h2><p class="mut" style="margin-top:0">Une ligne par matière : Classe|Matière|Nom de l’enseignant</p><textarea data-k="teachers" aria-label="Enseignants">${esc(Object.entries(c.teachers || {}).map(([k, v]) => k + '|' + v).join('\n'))}</textarea>
    <h2>Titulaires de classe</h2><p class="mut" style="margin-top:0">Une ligne par classe : Classe|Nom du titulaire</p><textarea data-k="tit" aria-label="Titulaires">${esc(Object.entries(c.tit || {}).map(([k, v]) => k + '|' + v).join('\n'))}</textarea>
    <h2>Logo</h2><div class="row"><input type="file" id="lg" accept="image/*" aria-label="Logo">${c.logo ? `<img src="${c.logo}" alt="Logo" style="height:48px;border-radius:8px"><button class="btn del" data-a="rmlogo">Retirer</button>` : ''}</div>
    <h2>Classes</h2><textarea data-k="classes" aria-label="Classes">${esc(c.classes.join('\n'))}</textarea>
    <h2>Mentions (note minimale ; libellé)</h2><textarea data-k="mentions" aria-label="Mentions">${esc(c.mentions.map(x => x.min + ';' + x.l).join('\n'))}</textarea>
    <h2>Accès</h2><p class="mut" style="margin-top:0">Un code d’accès verrouille l’affichage sur cet ordinateur. Ce n’est pas un chiffrement : il ne remplace pas de vrais comptes.</p><div class="row"><input type="password" id="np" placeholder="Nouveau code" aria-label="Nouveau code"><button class="btn sec" data-a="setlock">Enregistrer le code</button>${c.lock ? '<button class="btn sec" data-a="unsetlock">Retirer le code</button>' : ''}</div>
    <h2>Examens</h2><div class="row"><button class="btn sec" data-a="delex">🗑️ Supprimer l’examen affiché</button></div>
    <h2>Sauvegardes</h2><div class="card"><p class="mut" style="margin-top:0">Les données sont enregistrées automatiquement sur cet ordinateur (<span id="ddir">…</span>). Une sauvegarde automatique est créée à chaque démarrage et toutes les 30 minutes de travail.</p>
    <div class="row"><button class="btn sec" data-a="bkmake">💾 Créer une sauvegarde maintenant</button><button class="btn sec" data-a="bkdl">⬇️ Télécharger (JSON)</button><button class="btn sec" data-a="opendir">📂 Ouvrir le dossier des données</button></div>
    <label class="f" style="max-width:420px">Charger un fichier de sauvegarde (nouvelle ou ancienne version du site)<input type="file" id="bkf" accept=".json" aria-label="Fichier de sauvegarde"></label>
    <h3 style="margin-top:18px">Sauvegardes disponibles</h3><div id="bklist" class="mut">Chargement…</div></div>
    <h2>Historique des modifications</h2><div class="scroll"><table><tbody>${S.log.slice(0, 50).map(l => `<tr><td class="mut">${esc(l[0])}</td><td>${esc(l[1])}</td></tr>`).join('') || '<tr><td>Aucune modification enregistrée.</td></tr>'}</tbody></table></div>
    <div class="row" style="margin-top:22px"><button class="btn del" data-a="quit">⏻ Quitter l’application</button><span class="mut" id="ver"></span></div>`;
}

async function afterCfg() {
  try {
    const info = await (await api('/api/info')).json();
    if ($('#ddir')) $('#ddir').textContent = info.dataDir;
    if ($('#ver')) $('#ver').textContent = 'Version ' + info.version + ' · Java ' + info.java;
  } catch (e) { /* ignoré */ }
  loadBackups();
}
async function loadBackups() {
  const box = $('#bklist'); if (!box) return;
  try {
    const l = (await (await api('/api/backups')).json()).backups;
    box.innerHTML = l.length ? l.slice(0, 15).map(b => `<div class="bk-item"><span>${esc(b.name)} <span class="mut">· ${new Date(b.modified).toLocaleString('fr-FR')} · ${Math.max(1, Math.round(b.size / 1024))} Ko</span></span><button class="btn sec" data-restore="${esc(b.name)}">Restaurer</button></div>`).join('') : 'Aucune sauvegarde pour le moment.';
  } catch (e) { box.textContent = 'Impossible de lister les sauvegardes : ' + e.message }
}

// ============================================================ pied de page (fixe, fourni avec l'application)
const CODER_SVG = `<svg class="coder" viewBox="0 0 140 110" role="img" aria-label="Illustration : un développeur devant son ordinateur">
  <ellipse cx="70" cy="104" rx="60" ry="5" fill="rgba(0,0,0,.12)"/>
  <rect x="8" y="88" width="124" height="7" rx="3.5" fill="#8b5e3c"/>
  <rect x="14" y="94" width="6" height="12" rx="2" fill="#6b4529"/><rect x="120" y="94" width="6" height="12" rx="2" fill="#6b4529"/>
  <path d="M34 88 C34 62 46 56 60 56 C74 56 86 62 86 88 Z" fill="#4f46e5"/>
  <rect x="54" y="48" width="12" height="10" rx="4" fill="#f1c9a5"/>
  <circle cx="60" cy="38" r="15" fill="#f6d3b3"/>
  <path d="M44 36 C44 22 56 20 62 22 C72 20 77 28 76 37 C70 31 58 31 44 36 Z" fill="#2b2b3a"/>
  <rect x="48" y="36" width="10" height="8" rx="3" fill="none" stroke="#2b2b3a" stroke-width="1.6"/><rect x="62" y="36" width="10" height="8" rx="3" fill="none" stroke="#2b2b3a" stroke-width="1.6"/>
  <path d="M58 40 H62" stroke="#2b2b3a" stroke-width="1.6"/>
  <path d="M55 47 Q60 50 65 47" stroke="#a0603a" stroke-width="1.6" fill="none" stroke-linecap="round"/>
  <path d="M40 66 C52 80 70 82 92 78" stroke="#4338ca" stroke-width="9" fill="none" stroke-linecap="round"/>
  <path d="M82 90 L88 62 L128 62 L128 90 Z" fill="#1f2937"/>
  <rect x="90" y="66" width="34" height="20" rx="2" fill="#0f172a"/>
  <rect x="94" y="70" width="14" height="2.6" rx="1.3" fill="#22d3ee"/><rect x="94" y="75" width="22" height="2.6" rx="1.3" fill="#a78bfa"/>
  <rect x="98" y="80" width="12" height="2.6" rx="1.3" fill="#4ade80"/><rect class="cursor" x="112" y="80" width="3" height="3" fill="#fff"/>
  <rect x="78" y="88" width="56" height="3" rx="1.5" fill="#374151"/>
</svg>`;
function footerBio() {
  return `<footer class="bio np"><div class="bio-in">${CODER_SVG}<div class="bio-txt"><h3>KOUDEAMENOU K.R</h3><p class="role">Développeur Junior</p><p>Contacts : <a href="tel:90575623">90575623</a></p></div></div></footer>`;
}

// ============================================================ rendu
const VIEWS = { home: vHome, notes: vNotes, rang: vRang, gen: vGen, stats: vStats, bul: vBul, doc: vDoc, eleves: vEleves, cfg: vCfg };
async function sha(t) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
function draw() {
  applyTheme(); renderHeader(); renderNav();
  const v = $('#v');
  if (UI.serverDown) { $('#tools').innerHTML = ''; v.innerHTML = `<div class="banner">${esc(UI.serverDown)}</div>`; return }
  if (S.cfg.lock && !UI.unlocked) {
    $('#nav').innerHTML = ''; $('#tools').innerHTML = '';
    v.innerHTML = `<div class="card lock"><div class="big">🔒</div><h2>Accès protégé</h2><div class="row" style="justify-content:center"><input type="password" id="pw" placeholder="Code d’accès" aria-label="Code d’accès"><button class="btn pri" data-a="unlock">Ouvrir</button></div><p id="pwe" class="ko"></p></div>`;
    $('#pw').focus(); return;
  }
  if (!S.cfg.classes.includes(UI.cls)) UI.cls = S.cfg.classes[0] || '';
  v.classList.remove('enter'); v.innerHTML = VIEWS[UI.tab]() + footerBio(); void v.offsetWidth; v.classList.add('enter');
  animateCounts();
  if (UI.tab === 'cfg') afterCfg();
  setStatus(dirty ? 'pending' : 'saved');
}
function go(tab) {
  const was = UI.tab; UI.tab = tab; draw(); scrollTo({ top: 0 });
  if (tab === 'rang' && was !== 'rang' && ranked(UI.cls).some(x => x.a != null)) setTimeout(confetti, 650);
}

// ============================================================ téléchargements
function saveBlob(name, blob) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('Fichier enregistré : ' + name, 'good');
}
async function dlTable(fmt, rows, base) {
  if (rows.length < 2) { toast('Aucune donnée à exporter', 'warn'); return }
  const nm = (base + '-' + curExam().name).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\-]+/g, '-');
  try {
    if (fmt === 'csv') {
      const csv = '﻿' + rows.map(r => r.map(v => '"' + (typeof v === 'number' ? String(v).replace('.', ',') : String(v ?? '')).replace(/"/g, '""') + '"').join(';')).join('\r\n');
      saveBlob(nm + '.csv', new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    } else {
      const r = await api('/api/export/xlsx', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sheet: base, rows }) });
      saveBlob(nm + '.xlsx', await r.blob());
    }
  } catch (e) { toast('Export impossible : ' + e.message, 'err') }
}
async function dlBul() {
  const R = ranked(UI.cls); if (!R.length) return;
  const n = R.filter(x => x.a != null).length;
  const css = await (await fetch('/style.css')).text();
  const h = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Bulletins ${esc(UI.cls)}</title><style>${css}</style></head><body><main>${R.map(x => bul(x, n)).join('')}</main></body></html>`;
  saveBlob(('bulletins-' + UI.cls + '-' + curExam().name).replace(/[^\w\-]+/g, '-') + '.html', new Blob([h], { type: 'text/html;charset=utf-8' }));
}
function printOne(id) {
  if (!$(`.bul[data-student-id="${CSS.escape(id)}"]`)) {
    const st = byId(id); if (!st) return;
    UI.tab = 'bul'; UI.cls = st.classe; draw(); setTimeout(() => printOne(id), 120); return;
  }
  $$('.bul').forEach(b => b.classList.toggle('chosen', b.dataset.studentId === id));
  document.body.classList.add('print-one');
  const done = () => document.body.classList.remove('print-one');
  addEventListener('afterprint', done, { once: true });
  print(); setTimeout(done, 6000);
}

// ============================================================ import
async function importFile(file) {
  if (!file) return;
  try {
    const r = await api('/api/import', { method: 'POST', headers: { 'X-Filename': encodeURIComponent(file.name) }, body: file });
    const rows = (await r.json()).rows;
    if (rows.length < 2) { toast('Fichier vide ou sans élève', 'warn'); return }
    const head = rows[0].map(h => String(h).trim().toLowerCase());
    const ci = head.findIndex(h => ['nom', 'élève', 'eleve', 'nom et prénom', 'nom et prenom'].includes(h)), cc = head.indexOf('classe');
    if (ci < 0 || cc < 0) { toast('Le fichier doit avoir les colonnes Nom et Classe', 'err'); return }
    let n = 0;
    for (const row of rows.slice(1)) {
      const nom = String(row[ci] ?? '').trim(), c = String(row[cc] ?? '').trim();
      if (!nom || !c) continue;
      if (!S.cfg.classes.includes(c)) S.cfg.classes.push(c);
      let s = S.students.find(x => x.nom === nom && x.classe === c);
      if (!s) { const id = uid(); s = { id, matricule: matricule(id), nom, classe: c, marks: {}, ap: {} }; S.students.push(s) }
      subs(c).forEach(m => {
        const k = head.indexOf(m.n.toLowerCase());
        if (k >= 0 && String(row[k] ?? '').trim() !== '') (s.marks[S.cur] = s.marks[S.cur] || {})[m.n] = String(row[k]).replace(',', '.').trim();
      });
      n++;
    }
    logit('Import Excel : ' + n + ' ligne(s)'); save(); draw();
    toast(n ? n + ' ligne(s) importée(s)' : 'Aucune ligne importée', n ? 'good' : 'warn');
  } catch (e) { toast(e.message, 'err') }
}
function setLogo(file) {
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, 240 / im.width), c = document.createElement('canvas');
      c.width = im.width * k; c.height = im.height * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      S.cfg.logo = c.toDataURL('image/png'); logit('Logo modifié'); save(); draw();
    };
    im.onerror = () => toast('Image illisible', 'err');
    im.src = r.result;
  };
  r.readAsDataURL(file);
}
function loadBackupObject(d, label) {
  if (!d || typeof d !== 'object' || !d.cfg || !Array.isArray(d.students)) { toast('Fichier de sauvegarde invalide', 'err'); return false }
  S = migrate(d); logit(label); save(); draw(); toast('Sauvegarde restaurée', 'good'); return true;
}

// ============================================================ événements
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.t) { go(d.t); return }
  if (d.edit) { UI.editId = d.edit; if (UI.tab !== 'eleves') UI.tab = 'eleves'; draw(); return }
  if (d.printOne) { printOne(d.printOne); return }
  if (d.del) {
    const s = byId(d.del); if (!s || !confirm('Supprimer l’élève « ' + s.nom + ' » et toutes ses notes ?')) return;
    logit('Élève supprimé : ' + s.nom); S.students = S.students.filter(x => x.id !== d.del); save(); draw(); return;
  }
  if (d.restore) {
    if (!confirm('Restaurer « ' + d.restore + ' » ? Les données actuelles seront d’abord sauvegardées.')) return;
    try { const r = await api('/api/backups/restore', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: d.restore }) }); S = migrate(await r.json()); UI.unlocked = false; draw(); toast('Sauvegarde restaurée', 'good') }
    catch (x) { toast(x.message, 'err') }
    return;
  }
  switch (d.a) {
    case 'print': print(); break;
    case 'theme': S.ui.theme = isDark() ? 'light' : 'dark'; save(); draw(); break;
    case 'fx': confetti(); break;
    case 'close-profile': UI.editId = ''; draw(); break;
    case 'subquick': UI.subSel = d.subject || ''; draw(); break;
    case 'dlrx': dlTable('xlsx', clsRows(), 'classement-' + UI.cls.replace(/\s+/g, '-')); break;
    case 'dlrc': dlTable('csv', clsRows(), 'classement-' + UI.cls.replace(/\s+/g, '-')); break;
    case 'dlx': dlTable('xlsx', genRows(), 'classement-general'); break;
    case 'dlc': dlTable('csv', genRows(), 'classement-general'); break;
    case 'dldx': dlTable('xlsx', docRows(), UI.docT + '-' + UI.cls.replace(/\s+/g, '-')); break;
    case 'dldc': dlTable('csv', docRows(), UI.docT + '-' + UI.cls.replace(/\s+/g, '-')); break;
    case 'dlb': dlBul(); break;
    case 'newex': {
      const name = 'Examen blanc n° ' + (S.exams.length + 1), id = 'e' + uid();
      S.exams.push({ id, name }); S.cur = id; logit('Nouvel examen créé'); save(); draw(); toast('« ' + name + ' » créé', 'good'); break;
    }
    case 'delex': {
      if (S.exams.length < 2) { toast('Il faut garder au moins un examen', 'warn'); break }
      const ex = curExam();
      if (!confirm('Supprimer « ' + ex.name + ' » et toutes les notes saisies pour cet examen ?')) break;
      logit('Examen supprimé : ' + ex.name);
      S.students.forEach(s => { delete s.marks[ex.id]; delete s.ap[ex.id] });
      S.exams = S.exams.filter(x => x.id !== ex.id); S.cur = S.exams[0].id; save(); draw(); break;
    }
    case 'add': {
      const n = $('#nn').value.trim(); if (!n) { $('#nn').focus(); break }
      const id = uid(); logit('Élève ajouté : ' + n);
      S.students.push({ id, matricule: matricule(id), nom: n, classe: $('#nc').value, marks: {}, ap: {} }); save(); draw();
      toast(n + ' ajouté(e)', 'good'); $('#nn').focus(); break;
    }
    case 'imp': {
      let n = 0;
      lines($('#imp').value).forEach(l => {
        const [p, c] = l.split(/[;\t]/).map(x => x.trim());
        if (p && c) { if (!S.cfg.classes.includes(c)) S.cfg.classes.push(c); const id = uid(); S.students.push({ id, matricule: matricule(id), nom: p, classe: c, marks: {}, ap: {} }); n++ }
      });
      logit('Import de liste d’élèves'); save(); draw(); toast(n + ' élève(s) importé(s)', n ? 'good' : 'warn'); break;
    }
    case 'unlock': {
      const h = await sha($('#pw').value);
      if (h === S.cfg.lock) { UI.unlocked = true; draw() } else { $('#pwe').textContent = 'Code incorrect.'; $('#pw').select() }
      break;
    }
    case 'setlock': {
      const p = $('#np').value; if (p.length < 4) { toast('Le code doit avoir au moins 4 caractères', 'warn'); break }
      S.cfg.lock = await sha(p); UI.unlocked = true; logit('Code d’accès défini'); save(); draw(); toast('Code enregistré', 'good'); break;
    }
    case 'unsetlock': S.cfg.lock = ''; logit('Code d’accès retiré'); save(); draw(); break;
    case 'rmlogo': S.cfg.logo = ''; save(); draw(); break;
    case 'bkdl': saveBlob('sauvegarde-examens-blancs-' + new Date().toISOString().slice(0, 10) + '.json', new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' })); break;
    case 'bkmake':
      try { await flush(); const r = await (await api('/api/backups/create', { method: 'POST' })).json(); toast('Sauvegarde créée : ' + r.name, 'good'); loadBackups() }
      catch (x) { toast(x.message, 'err') }
      break;
    case 'opendir': try { await api('/api/open-data-dir', { method: 'POST' }) } catch (x) { toast(x.message, 'warn') } break;
    case 'quit':
      if (!confirm('Quitter Examens Blancs ? Vos données sont déjà enregistrées.')) break;
      await flush(); try { await api('/api/quit', { method: 'POST' }) } catch (x) { /* le serveur s'arrête */ }
      UI.serverDown = 'L’application est fermée. Vous pouvez fermer cette fenêtre.'; draw(); try { close() } catch (x) { /* ignoré */ }
      break;
  }
});

document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.a === 'q') { UI.q = t.value; const pos = t.selectionStart; draw(); const n = $('[data-a=q]'); if (n) { n.focus(); n.setSelectionRange(pos, pos) } return }
  if (t.dataset.pf) {
    const s = byId(UI.editId); if (!s) return;
    s[t.dataset.pf] = t.value; if (t.dataset.pf !== 'matricule') logit('Fiche élève modifiée : ' + s.nom); save(); return;
  }
  if (t.dataset.ap) {
    const s = byId(t.dataset.ap); if (!s) return;
    ((s.ap[S.cur] = s.ap[S.cur] || {}))[t.dataset.aps] = t.value;
    logit('Appréciation ' + s.nom + ' – ' + t.dataset.aps + ' : ' + t.value.slice(0, 30)); save(); return;
  }
  if (t.dataset.sub) {
    const s = byId(t.dataset.id); if (!s) return;
    const v = t.value.replace(',', '.').trim();
    (s.marks[S.cur] = s.marks[S.cur] || {})[t.dataset.sub] = v;
    logit('Note ' + s.nom + ' – ' + t.dataset.sub + ' : ' + v);
    const n = num(v), out = n != null && (n < 0 || n > S.cfg.max);
    t.className = 'n ' + (out ? 'bad' : gradeClass(mk(s, t.dataset.sub)));
    $('#m' + CSS.escape(s.id)).textContent = f(avg(s));
    const L = inCls(UI.cls), sb = subs(UI.cls);
    $('#cmp').textContent = L.reduce((c, x) => c + sb.filter(y => String(rawMark(x, y.n) ?? '').trim() !== '').length, 0) + '/' + L.length * sb.length + ' notes saisies';
    save();
  }
});

document.addEventListener('keydown', e => {
  const t = e.target;
  if (t.matches && t.matches('input.n') && ['Enter', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
    e.preventDefault();
    const r = +t.dataset.r + (e.key === 'ArrowUp' ? -1 : 1), nx = $(`input.n[data-r="${r}"][data-c="${t.dataset.c}"]`);
    if (nx) { nx.focus(); nx.select() }
  }
  if (e.key === 'Enter' && t.id === 'nn') $('[data-a=add]').click();
  if (e.key === 'Enter' && (t.id === 'pw')) $('[data-a=unlock]').click();
});

document.addEventListener('change', async e => {
  const t = e.target, d = t.dataset;
  if (d.pf) { draw(); return }
  if (d.a === 'cls') { UI.cls = t.value; UI.subSel = ''; draw(); return }
  if (d.a === 'sub') { UI.subSel = t.value; draw(); return }
  if (d.a === 'doc') { UI.docT = t.value; draw(); return }
  if (d.a === 'exam') { S.cur = t.value; save(); draw(); return }
  if (t.id === 'xl') { await importFile(t.files[0]); t.value = ''; return }
  if (t.id === 'lg') { setLogo(t.files[0]); return }
  if (t.id === 'bkf') {
    const r = new FileReader();
    r.onload = () => { try { loadBackupObject(JSON.parse(r.result), 'Sauvegarde restaurée') } catch (x) { toast('Fichier illisible', 'err') } };
    r.readAsText(t.files[0]); return;
  }
  const k = d.k; if (!k) return;
  const c = S.cfg, parseCoef = (v) => num((v || '').replace(',', '.')) || 1;
  if (k === 'subjects') c.subjects = lines(t.value).map(l => { const [n, v] = l.split(/[;\t:]/); return { n: n.trim(), c: parseCoef(v) } }).filter(x => x.n);
  else if (k === 'cs') { c.cs = {}; lines(t.value).forEach(l => { const p = l.split('|').map(x => x.trim()); if (p.length > 1) c.cs[p[0]] = p.slice(1).map(q => { const [n, v] = q.split(';'); return { n: n.trim(), c: parseCoef(v) } }).filter(x => x.n) }) }
  else if (k === 'classes') c.classes = lines(t.value);
  else if (k === 'mentions') c.mentions = lines(t.value).map(l => { const [m, n] = l.split(';'); return { min: num((m || '').replace(',', '.')) || 0, l: (n || '').trim() } });
  else if (k === 'teachers') { c.teachers = {}; lines(t.value).forEach(l => { const p = l.split('|').map(x => x.trim()); if (p.length > 2) c.teachers[p[0] + '|' + p[1]] = p[2] }) }
  else if (k === 'tit') { c.tit = {}; lines(t.value).forEach(l => { const p = l.split('|').map(x => x.trim()); if (p.length > 1) c.tit[p[0]] = p[1] }) }
  else if (k === 'max' || k === 'pass') c[k] = num(t.value.replace(',', '.')) || c[k];
  else if (k === 'exam') curExam().name = t.value.trim() || curExam().name;
  else c[k] = t.value;
  logit('Paramètre modifié : ' + k); save(); draw(); toast('Paramètre enregistré', 'good');
});

// ============================================================ démarrage
async function boot() {
  S = defaultState(); applyTheme();
  try {
    const r = await fetch('/api/state', { headers: { 'X-App': 'examens' } });
    if (r.status === 200) S = migrate(await r.json());
    else if (r.status === 204) {
      // Première ouverture : on récupère d'éventuelles données de l'ancienne version (navigateur).
      try { const old = JSON.parse(localStorage.getItem('examens-blancs-v1')); if (old && old.cfg) { S = migrate(old); save(); toast('Anciennes données reprises', 'good') } } catch (e) { /* aucune */ }
    } else throw new Error('Erreur ' + r.status);
  } catch (e) {
    UI.serverDown = 'Impossible de joindre le serveur local (' + e.message + '). Relancez l’application Examens Blancs.';
  }
  draw();
}
boot();
