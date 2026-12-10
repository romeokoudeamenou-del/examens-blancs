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
const UI = { tab: 'home', cls: '', noteSub: '', subSel: '', docT: 'admis', q: '', editId: '', unlocked: false, serverDown: '' };

// ============================================================ état par défaut et migration
function defaultState() {
  return {
    v: 2,
    cfg: {
      school: 'Mon établissement', next: {}, groups: [], dec: [], auto: { on: true, trav: [{ l: 'Félicitations', min: 16 }, { l: 'Encouragements', min: 14 }, { l: 'Tableau d’honneur', min: 12 }, { l: '-', min: 8 }, { l: 'Avertissement', min: 5 }, { l: 'Blâme', min: 0 }], cond: [{ l: 'Très Bonne', min: 16 }, { l: 'Bonne', min: 13 }, { l: 'Acceptable', min: 10 }, { l: 'Médiocre', min: 8 }, { l: 'Avertissement', min: 5 }, { l: 'Blâme', min: 0 }] }, hdr: 'MINISTÈRE DE L’ÉDUCATION NATIONALE', devise: '', addr: '', pays: 'RÉPUBLIQUE TOGOLAISE|Travail-Liberté-Patrie', year: '2026-2027', max: 20, pass: 10, head: '', logo: '', lock: '',
      subjects: [{ n: 'Français', c: 4, cat: 'Littéraires' }, { n: 'Mathématiques', c: 4, cat: 'Scientifiques' }, { n: 'Anglais', c: 2, cat: 'Littéraires' }, { n: 'SVT', c: 2, cat: 'Scientifiques' }, { n: 'PCT', c: 2, cat: 'Scientifiques' }, { n: 'Histoire-Géo', c: 2, cat: 'Littéraires' }],
      categories: [{ name: 'Littéraires', kind: 'normal' }, { name: 'Scientifiques', kind: 'normal' }, { name: 'Facultatives', kind: 'bonus', seuil: null, max: null }, { name: 'Autres', kind: 'normal' }],
      cs: {}, classes: ['3e A', '3e B'], teachers: {}, tit: {},
      mentions: [{ min: 16, l: 'Très bien' }, { min: 14, l: 'Bien' }, { min: 12, l: 'Assez bien' }, { min: 10, l: 'Passable' }, { min: 0, l: 'Insuffisant' }]
    },
    exams: [{ id: 'e1', name: 'Examen blanc n° 1', type: 'blanc', p: defaultP() }], cur: 'e1',
    students: [], log: [], ui: { theme: 'auto' }
  };
}

const defaultP = () => ({ nbI: 3, nbD: 2, compo: true, wI: 1, wD: 1, wCl: 1, wCo: 1 });
function normExam(e) { e.type = ['blanc', 'trimestre', 'semestre'].includes(e.type) ? e.type : 'blanc'; e.p = Object.assign(defaultP(), e.p || {}); return e }

/** Accepte le format actuel (v2) ou l'ancienne version du site (notes dans student.all[indexExamen]). */
function migrate(d) {
  const base = defaultState();
  if (!d || typeof d !== 'object') return base;
  if (d.v === 2) {
    d.cfg = Object.assign({}, base.cfg, d.cfg);
    if (!Array.isArray(d.cfg.groups)) d.cfg.groups = [];
    if (!d.cfg.next || typeof d.cfg.next !== 'object' || Array.isArray(d.cfg.next)) d.cfg.next = {};
    ['classes', 'subjects', 'categories'].forEach(k => { if (!Array.isArray(d.cfg[k])) d.cfg[k] = base.cfg[k] });
    d.cfg.classes = d.cfg.classes.map(String).filter(Boolean); if (!d.cfg.classes.length) d.cfg.classes = base.cfg.classes;
    ['tit', 'teachers', 'cs', 'sigs'].forEach(k => { if (d.cfg[k] && (typeof d.cfg[k] !== 'object' || Array.isArray(d.cfg[k]))) d.cfg[k] = base.cfg[k] });
    if (!(+d.cfg.max > 0)) d.cfg.max = base.cfg.max;
    if (!d.cfg.auto || typeof d.cfg.auto !== 'object') d.cfg.auto = base.cfg.auto;
    d.exams = Array.isArray(d.exams) ? d.exams.filter(e => e && typeof e === 'object' && e.id) : [];
    if (!d.exams.length) d.exams = base.exams;
    if (!d.exams.some(e => e.id === d.cur)) d.cur = d.exams[0].id;
    d.students = (Array.isArray(d.students) ? d.students : []).filter(z => z && typeof z === 'object');
    d.log = Array.isArray(d.log) ? d.log : [];
    d.ui = Object.assign({}, base.ui, d.ui);
    if (!Array.isArray(d.cfg.categories)) d.cfg.categories = base.cfg.categories;
    d.exams.forEach(normExam);
    d.students.forEach(s => { ['marks', 'ap', 'det', 'bc'].forEach(k => { if (!s[k] || typeof s[k] !== 'object' || Array.isArray(s[k])) s[k] = {} }); s.nom = String(s.nom ?? ''); s.classe = String(s.classe ?? ''); if (!s.id) s.id = uid(); if (!s.matricule) s.matricule = matricule(s.id) });
    return d;
  }
  const cfg = Object.assign({}, base.cfg, d.cfg || {});
  const names = Array.isArray(d.exams) && d.exams.length ? d.exams : [(d.cfg && d.cfg.exam) || 'Examen blanc n° 1'];
  const exams = names.map((n, i) => ({ id: 'e' + (i + 1), name: String(n) })).map(normExam);
  const cur = exams[Math.min(Math.max(+d.cur || 0, 0), exams.length - 1)].id;
  delete cfg.exam;
  const students = (Array.isArray(d.students) ? d.students : []).map(o => {
    const s = { id: String(o.id || uid()), matricule: o.matricule || '', nom: String(o.nom || ''), classe: String(o.classe || ''), marks: {}, ap: {}, det: {} };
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
    let j = {};
    try { j = await r.json(); m = j.error || m } catch (e) { /* corps vide */ }
    const err = new Error(m); err.status = r.status; err.conflict = !!j.conflict;
    if (r.status === 401 && !path.startsWith('/api/login') && !UI.login) { UI.login = true; try { draw() } catch (x) { /* ignoré */ } }
    throw err;
  }
  return r;
}

let saveTimer = 0, saving = false, dirty = false, REV = null, conflict = false, failCount = 0, mergeTries = 0, BASE = null, ME = null;
const clone = o => JSON.parse(JSON.stringify(o));
let ARCH = null, LIVE = null; // ARCH : année archivée consultée (lecture seule) ; LIVE : données de l'année en cours mises de côté
const isRO = () => !!ARCH || !!(ME && ME.role === 'lecture');
/** Limites du compte : matières modifiables (liste vide = toutes). */
const canSub = n => !ME || !ME.subjects || !ME.subjects.length || ME.subjects.includes(n);
let LAN_USERS = [];

/** Bandeau d'alerte persistant (ne disparaît pas tout seul) : erreurs d'enregistrement, conflit, réparation. */
let barKind = '';
function alertBar(kind, html, cls = 'err') {
  let b = $('#alertbar');
  if (!html) { if (b && (!kind || barKind === kind)) { b.hidden = true; barKind = '' } return }
  if (!b) { b = document.createElement('div'); b.id = 'alertbar'; b.className = 'alertbar np'; b.setAttribute('role', 'alert'); document.body.prepend(b) }
  barKind = kind; b.className = 'alertbar np ' + cls; b.innerHTML = html; b.hidden = false;
}

// ---------- plusieurs postes : fusion à trois voies (base = dernier état synchronisé, mine = ici, theirs = serveur)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObj = o => o && typeof o === 'object' && !Array.isArray(o);
function overlay(b, m, t, depth) {
  b = b || {};
  for (const k of Object.keys(m)) if (!same(m[k], b[k])) t[k] = depth > 0 && isObj(m[k]) && isObj(t[k]) ? overlay(b[k], m[k], t[k], depth - 1) : m[k];
  for (const k of Object.keys(b)) if (!(k in m) && same(t[k], b[k])) delete t[k];
  return t;
}
function mergeById(base, mine, theirs, onBoth) {
  const bM = new Map(base.map(x => [x.id, x])), mM = new Map(mine.map(x => [x.id, x])), tM = new Map(theirs.map(x => [x.id, x]));
  const out = []; let conflicts = 0;
  for (const [id, t] of tM) {
    const b = bM.get(id), m = mM.get(id);
    if (!m) { if (b && same(b, t)) continue; out.push(t); if (b) conflicts++; continue }
    if (!b || same(m, b)) { out.push(!b ? m : t); continue }
    if (same(t, b)) { out.push(m); continue }
    out.push(onBoth(b, m, clone(t))); conflicts++;
  }
  for (const [id, m] of mM) if (!tM.has(id)) { const b = bM.get(id); if (!b) out.push(m); else if (!same(b, m)) { out.push(m); conflicts++ } }
  return { list: out, conflicts };
}
function merge3(base, mine, theirs) {
  const out = clone(theirs); let conflicts = 0;
  if (!same(mine.cfg, base.cfg)) { out.cfg = clone(mine.cfg); if (!same(theirs.cfg, base.cfg)) conflicts++ }
  const ex = mergeById(base.exams, mine.exams, theirs.exams, (b, m, t) => overlay(b, m, t, 2));
  out.exams = ex.list; conflicts += ex.conflicts;
  const st = mergeById(base.students, mine.students, theirs.students, (b, m, t) => overlay(b, m, t, 4));
  out.students = st.list; conflicts += st.conflicts;
  out.cur = out.exams.some(e => e.id === mine.cur) ? mine.cur : (out.exams[0] || {}).id;
  out.ui = mine.ui;
  out.log = (mine.log || []).filter(l => !(base.log || []).some(x => same(x, l))).concat(theirs.log || []);
  return { state: out, conflicts };
}
async function mergeWithServer() {
  const r = await fetch('/api/state', { headers: { 'X-App': 'examens' } });
  if (r.status !== 200) throw new Error('Lecture impossible');
  const theirs = migrate(await r.json());
  const res = merge3(BASE || theirs, S, theirs);
  S = migrate(res.state); validateState(S);
  REV = +r.headers.get('X-Rev') || REV; BASE = clone(theirs);
  draw();
  toast(res.conflicts ? 'Fusionné avec un autre poste (' + res.conflicts + ' modification(s) en conflit : la vôtre a été gardée)' : 'Fusionné avec les modifications d’un autre poste', res.conflicts ? 'warn' : 'good');
}
async function poll() {
  if (!S || ARCH || conflict || dirty || saving || document.hidden || UI.serverDown || UI.login) return;
  const ae = document.activeElement, editing = ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName);
  if (editing && (ae.tagName === 'SELECT' || String(ae.value || '') !== '')) return;
  try {
    const { rev } = await (await api('/api/rev')).json();
    if (rev === REV) return;
    const r = await api('/api/state');
    if (r.status !== 200) return;
    S = migrate(await r.json()); validateState(S); REV = +r.headers.get('X-Rev') || rev; BASE = clone(S);
    draw(); toast('Données mises à jour par un autre poste', 'good');
    if (editing && ae.id) { const n = document.getElementById(ae.id); if (n) n.focus() }
  } catch (e) { /* réseau coupé : on réessaiera */ }
}
setInterval(poll, 8000);

/** Annuler : instantanés de l'état avant les actions destructrices (suppression, import). */
const UNDO = [];
function snap(label) { UNDO.push({ label, json: JSON.stringify(S) }); if (UNDO.length > 15) UNDO.shift() }
function undo() {
  const u = UNDO.pop(); if (!u) { toast('Rien à annuler', 'warn'); return }
  S = migrate(JSON.parse(u.json)); UI.editId = ''; save(); draw(); toast('Annulé : ' + u.label, 'good');
}
const toastUndo = msg => toast(msg, 'good', { label: '↩ Annuler', fn: undo });

/** Journal des erreurs de l'interface (fichier app.log dans le dossier des données). */
let logN = 0;
function clog(m) { if (logN++ > 20) return; try { fetch('/api/log', { method: 'POST', headers: { 'X-App': 'examens' }, body: String(m) }) } catch (e) { /* ignoré */ } }
addEventListener('error', e => clog('JS ' + e.message + ' @' + (e.filename || '') + ':' + (e.lineno || '')));
addEventListener('unhandledrejection', e => clog('Promesse rejetée : ' + ((e.reason && e.reason.message) || e.reason)));
function setStatus(kind, msg) {
  const el = $('#sv'); if (!el) return;
  el.className = 'pill ' + kind;
  el.lastElementChild.textContent = { saved: 'Enregistré', pending: 'Modifications…', saving: 'Enregistrement…', error: msg || 'Erreur d’enregistrement' }[kind];
}
function save() { if (isRO()) return; dirty = true; setStatus('pending'); clearTimeout(saveTimer); saveTimer = setTimeout(flush, 350) }
async function flush() {
  if (conflict) return;
  if (saving) { saveTimer = setTimeout(flush, 200); return }
  if (!dirty) return;
  dirty = false; saving = true; setStatus('saving');
  try {
    const r = await api('/api/state', { method: 'PUT', body: JSON.stringify(S), headers: Object.assign({ 'Content-Type': 'application/json' }, REV != null ? { 'X-Base-Rev': String(REV) } : {}) });
    const j = await r.json(); if (j.rev) REV = j.rev;
    failCount = 0; mergeTries = 0; BASE = clone(S); alertBar('save', '');
    setStatus(dirty ? 'pending' : 'saved');
  } catch (e) {
    if (e.conflict && mergeTries < 3) {
      mergeTries++;
      try { await mergeWithServer(); dirty = true; saveTimer = setTimeout(flush, 50) }
      catch (x) { conflict = true; dirty = false; setStatus('error', 'Conflit') }
    } else if (e.conflict) {
      conflict = true; dirty = false; setStatus('error', 'Conflit');
      alertBar('conflict', '⚠ Ces données ont été modifiées dans une autre fenêtre : <b>rien n’est enregistré ici</b> pour éviter d’écraser l’autre fenêtre. <button class="btn sec" data-a="reload">Recharger les données</button> <button class="btn del" data-a="force">Écraser avec cette fenêtre</button>');
    } else if (e.status === 403) {
      dirty = false; setStatus('error', 'Refusé');
      toast('Modification refusée : ' + e.message + '. Les données du serveur ont été rechargées.', 'err');
      try { const r = await fetch('/api/state', { headers: { 'X-App': 'examens' } }); if (r.status === 200) { S = migrate(await r.json()); REV = +r.headers.get('X-Rev') || REV; BASE = clone(S); draw() } } catch (x) { /* ignoré */ }
    } else {
      dirty = true; setStatus('error', 'Échec : ' + e.message); saveTimer = setTimeout(flush, 3000);
      if (++failCount >= 2) alertBar('save', '⚠ Vos dernières modifications <b>ne sont pas enregistrées</b> (' + esc(e.message) + '). Ne fermez pas l’application ; vérifiez l’espace disque ou fermez le programme qui verrouille le fichier. Nouvelle tentative automatique…');
    }
  } finally { saving = false }
}
addEventListener('pagehide', () => {
  if (dirty && S && !conflict) fetch('/api/state', { method: 'PUT', body: JSON.stringify(S), keepalive: true, headers: Object.assign({ 'X-App': 'examens', 'Content-Type': 'application/json' }, REV != null ? { 'X-Base-Rev': String(REV) } : {}) });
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
const examById = id => S.exams.find(e => e.id === id) || S.exams[0];
const rawMark = (s, n, e = S.cur) => s.marks[e] && s.marks[e][n];
/** Note valide (entre 0 et la note maximale) ; null si vide, « abs » ou hors barème. */
const okNote = v => { const x = num(v); return x != null && x >= 0 && x <= S.cfg.max ? x : null };
const detOf = (s, n, e = S.cur) => (s.det && s.det[e] && s.det[e][n]) || {};
/**
 * Trimestre / semestre : moyenne de classe = interrogations (leur moyenne compte pour un poids) + devoirs ;
 * moyenne de la matière = moyenne de classe et composition, selon leurs poids.
 */
function periodParts(s, n, e = S.cur) {
  const p = examById(e).p, D = detOf(s, n, e);
  const I = (D.i || []).map(okNote).filter(v => v != null), Dv = (D.d || []).map(okNote).filter(v => v != null), C = okNote(D.c);
  let t = 0, w = 0;
  if (I.length && p.wI > 0) { t += mean(I) * p.wI; w += p.wI }
  Dv.forEach(v => { if (p.wD > 0) { t += v * p.wD; w += p.wD } });
  const cl = w ? t / w : null;
  let mat = cl;
  if (p.compo) {
    if (cl != null && C != null && p.wCl + p.wCo > 0) mat = (cl * p.wCl + C * p.wCo) / (p.wCl + p.wCo);
    else if (cl == null) mat = C;
  }
  return { cl, c: C, mat, I, D: Dv };
}
/** Note d'une matière pour un élève, quel que soit le type d'examen. */
function mk(s, n, e = S.cur) { return examById(e).type === 'blanc' ? okNote(rawMark(s, n, e)) : periodParts(s, n, e).mat }
function filled(s, n, e = S.cur) {
  if (examById(e).type === 'blanc') return String(rawMark(s, n, e) ?? '').trim() !== '';
  const D = detOf(s, n, e);
  return [...(D.i || []), ...(D.d || []), D.c].some(v => String(v ?? '').trim() !== '');
}
// ----- catégories de matières
const catByName = nm => (S.cfg.categories || []).find(c => c.name.toLowerCase() === String(nm || '').trim().toLowerCase());
/** Moyenne d'une catégorie pour un élève (catégorie simple, bonus ou calculée à partir d'autres catégories). */
function catAvg(s, cat, e = S.cur, depth = 0) {
  if (cat.kind === 'derived') {
    if (depth > 3) return null;
    let t = 0, w = 0;
    for (const q of cat.parts || []) {
      const c = catByName(q.cat); if (!c || c === cat) continue;
      const v = catAvg(s, c, e, depth + 1); if (v != null) { t += v * q.w; w += q.w }
    }
    return w ? t / w : null;
  }
  let t = 0, w = 0;
  for (const x of subs(s.classe)) {
    if (catByName(x.cat) !== cat) continue;
    const v = mk(s, x.n, e); if (v != null) { t += v * x.c; w += x.c }
  }
  return w ? t / w : null;
}
/** Points bonus des matières facultatives : (note − seuil) × coefficient, plafonnés par catégorie. */
function bonusPts(s, e = S.cur) {
  const per = new Map();
  for (const x of subs(s.classe)) {
    const cat = catByName(x.cat); if (!cat || cat.kind !== 'bonus') continue;
    const v = mk(s, x.n, e); if (v == null) continue;
    per.set(cat, (per.get(cat) || 0) + Math.max(0, v - (cat.seuil ?? S.cfg.pass)) * x.c);
  }
  let tot = 0;
  per.forEach((pts, cat) => { tot += cat.max != null ? Math.min(pts, cat.max) : pts });
  return tot;
}
/** Moyenne générale : matières normales pondérées + points bonus des facultatives (le diviseur ne change pas). */
function avg(s, e = S.cur) {
  let t = 0, w = 0;
  for (const x of subs(s.classe)) {
    const v = mk(s, x.n, e); if (v == null) continue;
    const cat = catByName(x.cat); if (cat && cat.kind === 'bonus') continue;
    t += v * x.c; w += x.c;
  }
  return w ? (t + bonusPts(s, e)) / w : null;
}
function parseCats(text) {
  return lines(text).map(l => {
    const p = l.split(';').map(x => x.trim()), name = p[0]; if (!name) return null;
    const k = (p[1] || '').toLowerCase();
    if (k.startsWith('bonus') || k.startsWith('facult')) return { name, kind: 'bonus', seuil: num((p[2] || '').replace(',', '.')), max: num((p[3] || '').replace(',', '.')) };
    if (k.startsWith('calcul') || k.startsWith('formule')) return { name, kind: 'derived', parts: (p[2] || '').split('+').map(q => { const [c, w] = q.split('*'); return { cat: (c || '').trim(), w: num((w || '').replace(',', '.')) || 1 } }).filter(q => q.cat) };
    return { name, kind: 'normal' };
  }).filter(Boolean);
}
const catsText = () => (S.cfg.categories || []).map(c => c.kind === 'bonus' ? `${c.name};bonus;${c.seuil ?? ''};${c.max ?? ''}` : c.kind === 'derived' ? `${c.name};calcul;${(c.parts || []).map(q => q.cat + (q.w !== 1 ? '*' + q.w : '')).join('+')}` : c.name).join('\n');
function formulaText(p) {
  const g = v => String(Math.round(v * 100) / 100).replace('.', ','), wt = (w, t) => w === 1 ? t : g(w) + '×' + t;
  const parts = []; let den = 0;
  if (p.nbI > 0) { parts.push(wt(p.wI, p.nbI > 1 ? 'moy. des interros' : 'interro')); den += p.wI }
  for (let k = 1; k <= p.nbD; k++) { parts.push(wt(p.wD, 'D' + k)); den += p.wD }
  if (!parts.length || den <= 0) return 'Ajoutez au moins une interrogation ou un devoir (avec un poids supérieur à 0).';
  const cl = '(' + parts.join(' + ') + ') ÷ ' + g(den);
  if (!p.compo) return 'Moyenne de la matière = ' + cl;
  return 'Moyenne de classe = ' + cl + '.  Moyenne de la matière = (' + wt(p.wCl, 'moy. de classe') + ' + ' + wt(p.wCo, 'composition') + ') ÷ ' + g(p.wCl + p.wCo);
}
function ranked(c, e = S.cur) {
  const l = inCls(c).map(s => ({ s, a: avg(s, e), r: null }));
  const o = l.filter(x => x.a != null).sort((a, b) => b.a - a.a);
  o.forEach((x, i) => x.r = i && Math.abs(x.a - o[i - 1].a) < 1e-9 ? o[i - 1].r : i + 1);
  return o.concat(l.filter(x => x.a == null).sort((a, b) => a.s.nom.localeCompare(b.s.nom)));
}
const mention = a => a == null ? '' : (S.cfg.mentions.slice().sort((x, y) => y.min - x.min).find(m => a >= m.min) || { l: '' }).l;
/** Moyenne annuelle pondérée : chaque période compte selon son « poids » (réglable, 1 par défaut). */
const wOf = e => { const w = +(e.p && e.p.wA); return w >= 0 && isFinite(w) && e.p && e.p.wA !== undefined ? w : 1 };
function wAvg(s, E) {
  let t = 0, w = 0;
  E.forEach(e => { const a = avg(s, e.id); if (a != null && wOf(e) > 0) { t += a * wOf(e); w += wOf(e) } });
  return w ? t / w : null;
}
/** Décision de fin d'année d'après la moyenne annuelle et les seuils des Paramètres. */
function annDecision(m) {
  if (m == null) return '';
  const D = Array.isArray(S.cfg.dec) && S.cfg.dec.length ? S.cfg.dec : [{ l: 'Admis', min: S.cfg.pass }, { l: 'Redouble', min: 0 }];
  const k = S.cfg.max / 20, hit = D.slice().sort((u, v) => v.min - u.min).find(r => m >= r.min * (D === S.cfg.dec ? k : 1));
  return hit ? hit.l : '';
}
const decision = a => a == null ? 'Non noté' : a >= S.cfg.pass ? 'Admis' : 'Ajourné';
const vals = (c, n) => inCls(c).map(s => mk(s, n)).filter(v => v != null);
const teacher = (c, n) => (S.cfg.teachers && S.cfg.teachers[c + '|' + n]) || '';
const rk = r => r ? r + (r === 1 ? 'er' : 'e') : '–';
/** Classements généraux : groupes de classes définis dans les Paramètres (UI.grp = identifiant du groupe choisi, vide = toutes les classes). */
const genGroups = () => (Array.isArray(S.cfg.groups) ? S.cfg.groups : []).filter(g => g && g.name && Array.isArray(g.classes));
const genGroup = () => genGroups().find(g => g.id === UI.grp) || null;
const genClasses = () => { const g = genGroup(); return g ? g.classes.filter(c => S.cfg.classes.includes(c)) : S.cfg.classes };
const genName = () => { const g = genGroup(); return g ? g.name : 'Toutes les classes' };
const genSlug = () => { const g = genGroup(); return g ? '-' + norm(g.name).replace(/ /g, '-') : '' };
const grpPick = () => genGroups().length ? `<label class="sel np">Classement général <select data-a="grp"><option value="">Toutes les classes</option>${genGroups().map(g => `<option value="${esc(g.id)}" ${g.id === UI.grp ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>` : '';
function allRanked(cl = genClasses()) {
  const o = [];
  cl.forEach(c => ranked(c).forEach(x => { if (x.a != null) o.push(Object.assign(x, { c })) }));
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
function toast(msg, kind = '', act) {
  const t = document.createElement('div');
  t.className = 'toast ' + kind; t.textContent = msg;
  if (act) { const b = document.createElement('button'); b.className = 'tact'; b.textContent = act.label; b.onclick = () => { t.remove(); act.fn() }; t.appendChild(b) }
  $('#toasts').appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320) }, act ? 9000 : 3200);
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
  const cols = ['#1d4f9c', '#c99a12', '#0e7490', '#7c3aed', '#15803d', '#b45309'];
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
  $('#logo').src = 'icon.png';
  const fav = $('link[rel=icon]'); if (fav) fav.href = 'icon.png';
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
  const ex = curExam(), all = allRanked(S.cfg.classes), total = S.students.length, A = all.map(x => x.a);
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
    const got = L.reduce((n, s) => n + sb.filter(x => filled(s, x.n)).length, 0);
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

function vNotesBlanc() {
  const q = UI.q.trim().toLowerCase();
  const L = inCls(UI.cls), V = q ? L.filter(s => s.nom.toLowerCase().includes(q)) : L, sb = subs(UI.cls);
  const search = `<input class="search" type="search" data-a="q" placeholder="🔎 Rechercher un élève" aria-label="Rechercher un élève" value="${esc(UI.q)}">`;
  if (!L.length) return sel() + none;
  const exp = L.length * sb.length, got = L.reduce((n, s) => n + sb.filter(x => filled(s, x.n)).length, 0);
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

function vNotes() { return curExam().type === 'blanc' ? vNotesBlanc() : vNotesPeriod() }
function vNotesPeriod() {
  const p = curExam().p, sb = subs(UI.cls), L = inCls(UI.cls);
  if (!L.length) return sel() + none;
  if (!sb.some(m => m.n === UI.noteSub)) UI.noteSub = (sb.find(m => canSub(m.n)) || sb[0] || {}).n || '';
  const n = UI.noteSub, q = UI.q.trim().toLowerCase(), V = q ? L.filter(s => s.nom.toLowerCase().includes(q)) : L;
  const pickSub = `<label class="sel">Matière <select data-a="nsub">${sb.map(m => `<option ${m.n === n ? 'selected' : ''}>${esc(m.n)}</option>`).join('')}</select></label>`;
  const search = `<input class="search" type="search" data-a="q" placeholder="🔎 Rechercher un élève" aria-label="Rechercher un élève" value="${esc(UI.q)}">`;
  const exp = L.length * sb.length, got = L.reduce((c, s) => c + sb.filter(x => filled(s, x.n)).length, 0);
  const cols = [...Array.from({ length: p.nbI }, (_, k) => ['i', k, 'Interro ' + (k + 1)]), ...Array.from({ length: p.nbD }, (_, k) => ['d', k, 'Devoir ' + (k + 1)]), ...(p.compo ? [['c', 0, 'Composition']] : [])];
  const get = (s, pk, pi) => { const D = detOf(s, n); return pk === 'c' ? D.c : (D[pk] || [])[pi] };
  return sel(pickSub + search + `<span class="mut" id="cmp">${got}/${exp} matières renseignées</span>`) +
    `<p class="mut np" style="margin:0 0 10px">${esc(formulaText(p))}</p>
    <div class="scroll"><table class="rows"><thead><tr><th class="sticky">Élève</th>${cols.map(c => `<th>${c[2]}</th>`).join('')}<th>Moy. classe</th><th>Moy. matière</th><th>Moy. générale</th></tr></thead><tbody>
    ${V.map((s, r) => { const P = periodParts(s, n); return `<tr style="--i:${r}"><td class="sticky">${esc(s.nom)}</td>${cols.map((c, ci) => {
      const raw = get(s, c[0], c[1]), v = num(raw), out = v != null && (v < 0 || v > S.cfg.max);
      return `<td><input class="n ${out ? 'bad' : gradeClass(okNote(raw))}" inputmode="decimal" autocomplete="off" aria-label="${esc(s.nom)} – ${esc(n)} – ${c[2]}" data-sub="${esc(n)}" data-pid="${esc(s.id)}" data-pk="${c[0]}" data-pi="${c[1]}" data-r="${r}" data-c="${ci}" value="${esc(raw ?? '')}"></td>`;
    }).join('')}<td class="b" id="cl${esc(s.id)}">${f(P.cl)}</td><td class="b" id="mm${esc(s.id)}">${f(P.mat)}</td><td class="b" id="mg${esc(s.id)}">${f(avg(s))}</td></tr>` }).join('')}</tbody></table></div>
    ${V.length ? '' : '<p class="empty" style="margin-top:12px">Aucun élève ne correspond à la recherche.</p>'}
    <p class="mut" style="margin-top:12px">Choisissez la matière, puis saisissez les notes sur ${S.cfg.max}. Entrée ou ↑ ↓ passent à l’élève suivant. Laissez vide ou écrivez « abs » : la note est ignorée. Le nombre d’interrogations et de devoirs se règle dans <b>Paramètres</b>.</p>`;
}

function vRang() {
  const R = ranked(UI.cls);
  if (!R.length) return sel() + none;
  const P = R.filter(x => x.a != null).slice(0, 3);
  const medal = ['🥇', '🥈', '🥉'];
  const podium = P.length ? `<div class="podium np">${[1, 0, 2].filter(i => P[i]).map(i => `<div class="pod p${i + 1}" style="--d:${(2 - i) * 180}ms"><div class="medal">${medal[i]}</div><div class="pn" title="${esc(P[i].s.nom)}">${esc(P[i].s.nom)}</div><div class="pa">${f(P[i].a)}</div><div class="blk" style="--h:${[130, 96, 70][i]}px;--d:${(2 - i) * 180}ms">${P[i].r}</div></div>`).join('')}</div>` : '';
  return sel(printBtn(`<button class="btn pri" data-a="pdfc">📄 PDF</button><button class="btn sec" data-a="dlrx">⬇️ Excel</button><button class="btn sec" data-a="dlrc">⬇️ CSV</button><button class="btn sec" data-a="fx">🎉</button>`)) + header2() + podium +
    `<div class="scroll"><table class="rows"><thead><tr><th>Rang</th><th>Élève</th><th>Moyenne</th><th>Mention</th></tr></thead><tbody>${R.map((x, i) => `<tr style="--i:${i}"><td class="b">${rk(x.r)}</td><td>${esc(x.s.nom)}</td><td class="b ${x.a != null ? (x.a >= S.cfg.pass ? 'ok' : 'ko') : ''}">${f(x.a)}</td><td>${x.a != null ? `<span class="tag ${x.a >= S.cfg.pass ? 'ok' : 'ko'}">${esc(mention(x.a))}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
}

function vGen() {
  const o = allRanked();
  if (!o.length) return grpPick() + '<p class="empty">' + (genGroups().length && !genClasses().length ? 'Ce classement ne contient aucune classe existante : vérifiez les Paramètres.' : 'Saisissez des notes pour voir le classement général.') + '</p>';
  const cmp = genClasses().map(c => { const A = ranked(c).filter(x => x.a != null).map(x => x.a); return A.length ? [c, A.length, f(mean(A)), f(Math.max(...A)), Math.round(100 * A.filter(a => a >= S.cfg.pass).length / A.length) + ' %'] : null }).filter(Boolean);
  return `<div class="row np">${grpPick()}${printBtn('<button class="btn pri" data-a="pdfg">📄 PDF</button><button class="btn sec" data-a="dlx">⬇️ Excel</button><button class="btn sec" data-a="dlc">⬇️ CSV</button>')}</div>
    <h2 style="margin-top:0">${esc(curExam().name)} : classement général${genGroup() ? ' – ' + esc(genName()) : ''}</h2>${genGroup() ? '<p class="mut" style="margin-top:0">Classes : ' + esc(genClasses().join(', ')) + '</p>' : ''}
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
    ${catStatsTable()}<h2>Répartition des moyennes générales</h2>${hist(A)}
    <h2>Moyenne par matière</h2><div class="card">${bars(subs(UI.cls).map(x => [x.n, vals(UI.cls, x.n)]).filter(q => q[1].length).map(q => [q[0], mean(q[1])]))}</div>
    <h2>Moyenne par classe</h2><div class="card">${bars(byCls)}</div>`;
}

function detailText(s, n) {
  if (curExam().type === 'blanc') return '';
  const P = periodParts(s, n), parts = [];
  if (P.I.length) parts.push('Interros : ' + P.I.map(v => f(v, 1)).join(' ; '));
  if (P.D.length) parts.push('Devoirs : ' + P.D.map(v => f(v, 1)).join(' ; '));
  if (P.cl != null) parts.push('Moy. classe : ' + f(P.cl));
  if (curExam().p.compo && P.c != null) parts.push('Compo : ' + f(P.c));
  return parts.join(' · ');
}
function catTable(s) {
  const rows = (S.cfg.categories || []).filter(c => c.kind === 'derived' || subs(s.classe).some(x => catByName(x.cat) === c)).map(c => {
    const v = catAvg(s, c); if (v == null) return null;
    const A = inCls(s.classe).map(z => catAvg(z, c)).filter(z => z != null);
    return [c.name + (c.kind === 'bonus' ? ' (bonus)' : ''), f(v), A.length ? f(mean(A)) : '–'];
  }).filter(Boolean);
  return rows.length ? '<h3 style="margin-top:14px">Moyennes par catégorie</h3>' + tb(['Catégorie', 'Élève', 'Moy. classe'], rows) : '';
}
function catStatsTable() {
  const rows = (S.cfg.categories || []).map(c => {
    const A = inCls(UI.cls).map(s => catAvg(s, c)).filter(v => v != null);
    return A.length ? [c.name + (c.kind === 'bonus' ? ' (bonus)' : ''), A.length, f(mean(A)), f(Math.max(...A)), f(Math.min(...A))] : null;
  }).filter(Boolean);
  return rows.length ? '<h2>Moyennes par catégorie</h2>' + tb(['Catégorie', 'Élèves notés', 'Moyenne', 'Meilleure', 'Plus faible'], rows, 'rows') : '';
}
const ordF = i => i === 0 ? '1er' : (i + 1) + 'ème';
const rk1 = (arr, v) => v == null ? null : 1 + arr.filter(z => z > v + 1e-9).length;
/** Total des points d'un élève (matières normales × coef + bonus) pour un examen. */
function totalOf(s, e) {
  let t = 0, w = 0;
  for (const x of subs(s.classe)) {
    const v = mk(s, x.n, e); if (v == null) continue;
    const cat = catByName(x.cat); if (cat && cat.kind === 'bonus') continue;
    t += v * x.c; w += x.c;
  }
  return { t: t + bonusPts(s, e), w };
}
/** Groupes de matières pour le bulletin : catégories dans l'ordre, puis « Autres matières ». */
function bulGroups(s) {
  const sb = subs(s.classe), G = [], used = new Set();
  (S.cfg.categories || []).filter(c => c.kind !== 'derived').forEach(c => {
    const L = sb.filter(x => catByName(x.cat) === c); if (L.length) { G.push({ cat: c, name: c.name, bonus: c.kind === 'bonus', L }); L.forEach(x => used.add(x)) }
  });
  const rest = sb.filter(x => !used.has(x)); if (rest.length) G.push({ cat: null, name: 'Autres', bonus: false, L: rest });
  return G;
}
/** Case proposée automatiquement d'après la moyenne (travail / conduite), selon les seuils des Paramètres. */
function autoPick(key, a) {
  const A = S.cfg.auto; if (!A || !A.on || a == null || !A[key]) return '';
  if (!Array.isArray(A[key])) return ''; const k = S.cfg.max / 20, hit = A[key].slice().sort((u, v) => v.min - u.min).find(r => a >= r.min * k);
  return hit && hit.l !== '-' ? hit.l : '';
}
function bcVal(s, key) {
  const B = (s.bc && s.bc[S.cur]) || {};
  return B[key] !== undefined ? B[key] : autoPick(key === 'trav' ? 'trav' : key === 'cond' ? 'cond' : '', avg(s));
}
function ckRow(s, key, opts) {
  const cur = bcVal(s, key);
  return opts.map(o => `<button type="button" class="ck" data-bc="${key}" data-v="${esc(o)}" data-sid="${esc(s.id)}">${cur === o ? '☒' : '☐'} ${esc(o)}</button>`).join('');
}
function bul(x, n) {
  const { s, a, r } = x, ex = curExam(), per = ex.type !== 'blanc', p = ex.p, cl = s.classe, mx = S.cfg.max;
  const B = (s.bc && s.bc[S.cur]) || {}, cls = inCls(cl).slice().sort((u, v) => u.nom.localeCompare(v.nom));
  const nI = per ? p.nbI : 0, nD = per ? p.nbD : 0, compo = per && p.compo, nNotes = nI + nD;
  const ncol = 1 + (per ? nNotes + 1 + (compo ? 1 : 0) + 1 : 1) + 1 + 1 + 1 + 1 + 1 + 1; // disciplines … signature
  const G = bulGroups(s), derived = (S.cfg.categories || []).filter(c => c.kind === 'derived');
  const showHead = G.length > 1 || derived.length || G.some(g => g.bonus);
  const logo = S.cfg.logo ? `<img src="${S.cfg.logo}" alt="" class="lg">` : '';
  const ml = (t, sep = '|') => String(t || '').split(sep).map(z => z.trim()).filter(Boolean).map(z => esc(z)).join('<br>');
  const ordTxt = per ? ordF(Math.max(0, S.exams.filter(e => e.type === ex.type).findIndex(e => e.id === ex.id))) + ' ' + (ex.type === 'semestre' ? 'SEMESTRE' : 'TRIMESTRE') : '';
  const title = per ? 'BULLETIN DE NOTES DU ' + ordTxt : 'BULLETIN DE NOTES — ' + esc(ex.name.toUpperCase());
  const head = `<div class="bh"><div class="l">${ml(S.cfg.hdr)}</div><div class="c">${logo}<b>${esc(S.cfg.school)}</b>${S.cfg.devise ? '<i>Devise : ' + esc(S.cfg.devise) + '</i>' : ''}${S.cfg.addr ? '<small>' + ml(S.cfg.addr) + '</small>' : ''}</div><div class="r">${ml(S.cfg.pays)}</div></div>
    <div class="bt"><div class="ttl">${title}<div class="nm">Nom et prénoms : <b>${esc(s.nom)}</b></div></div><table class="ib"><tr><td>Année</td><td>${esc(S.cfg.year)}</td></tr><tr><td>Classe</td><td>${esc(cl)}</td></tr><tr><td>N° d’ordre</td><td>${cls.indexOf(s) + 1}</td></tr><tr><td>Matricule</td><td>${esc(s.matricule || matricule(s.id))}</td></tr><tr><td>Sexe</td><td>${esc(s.sexe || '')}</td></tr><tr><td>Statut</td><td>${esc(s.statut || '')}</td></tr><tr><td>Effectif</td><td>${cls.length}</td></tr></table></div>`;
  let th;
  if (per) th = `<tr><th rowspan="2" class="dis">DISCIPLINES</th>${nNotes ? `<th colspan="${nNotes}">Notes de classe</th>` : ''}<th rowspan="2">Moy de Classe</th>${compo ? '<th rowspan="2">Note de Compo</th>' : ''}<th rowspan="2">Moy sur ${mx}</th><th rowspan="2">Coef.</th><th rowspan="2">Moy Trimest.</th><th rowspan="2">Rang</th><th rowspan="2">Appréciation</th><th rowspan="2">Nom du Professeur</th><th rowspan="2">Signature</th></tr>` +
    (nNotes ? `<tr>${Array.from({ length: nI }, (_, i) => `<th>Interro${nI > 1 ? ' ' + (i + 1) : ''}</th>`).join('')}${Array.from({ length: nD }, (_, i) => `<th>Devoir${nD > 1 ? ' ' + (i + 1) : ''}</th>`).join('')}</tr>` : '');
  else th = `<tr><th class="dis">DISCIPLINES</th><th>Note /${mx}</th><th>Coef.</th><th>Note × Coef.</th><th>Rang</th><th>Appréciation</th><th>Nom du Professeur</th><th>Signature</th></tr>`;
  const num2 = v => v == null ? '' : f(v);
  const subRow = (m, bonus, cat) => {
    const v = mk(s, m.n), L = vals(cl, m.n), P = per ? periodParts(s, m.n) : null, ap = (s.ap[S.cur] && s.ap[S.cur][m.n]) || (v != null && !bonus ? mention(v) : '');
    const pts = v == null ? null : bonus ? Math.max(0, v - ((cat && cat.seuil) ?? S.cfg.pass)) * m.c : v * m.c;
    let c = `<td class="dis">${esc(m.n)}</td>`;
    if (per) {
      const D = detOf(s, m.n);
      for (let i = 0; i < nI; i++) c += `<td>${num2(okNote((D.i || [])[i]))}</td>`;
      for (let i = 0; i < nD; i++) c += `<td>${num2(okNote((D.d || [])[i]))}</td>`;
      c += `<td>${num2(P.cl)}</td>${compo ? `<td>${num2(P.c)}</td>` : ''}<td class="b">${num2(v)}</td>`;
    } else c += `<td class="b">${filled(s, m.n) && v == null ? 'abs.' : num2(v)}</td>`;
    c += `<td>${bonus ? '-' : m.c}</td><td>${pts == null ? '' : (bonus ? '+' : '') + f(pts)}</td><td>${v == null ? '' : rk1(L, v)}</td><td class="ap">${esc(ap)}</td><td class="pr">${esc(teacher(cl, m.n))}</td><td>${(S.cfg.sigs && S.cfg.sigs['t:' + teacher(cl, m.n)]) ? `<img src="${S.cfg.sigs['t:' + teacher(cl, m.n)]}" alt="" class="sgt">` : ''}</td>`;
    return `<tr>${c}</tr>`;
  };
  let body = '';
  G.forEach(g => {
    const up = g.name.toUpperCase();
    if (showHead) body += `<tr class="gh"><td colspan="${ncol}">Matières ${esc(up)}</td></tr>`;
    body += g.L.map(m => subRow(m, g.bonus, g.cat)).join('');
    if (showHead) {
      if (g.bonus) {
        let pts = 0; g.L.forEach(m => { const v = mk(s, m.n); if (v != null) pts += Math.max(0, v - ((g.cat.seuil) ?? S.cfg.pass)) * m.c });
        if (g.cat.max != null) pts = Math.min(pts, g.cat.max);
        body += `<tr class="gs"><td colspan="${ncol - 5}">Total des points des matières ${esc(g.name.toLowerCase())}</td><td>-</td><td>+${f(pts)}</td><td colspan="3"></td></tr>`;
      } else {
        let w = 0; g.L.forEach(m => { if (mk(s, m.n) != null) w += m.c });
        const ca = g.cat ? catAvg(s, g.cat) : (() => { let t = 0, ww = 0; g.L.forEach(m => { const v = mk(s, m.n); if (v != null) { t += v * m.c; ww += m.c } }); return ww ? t / ww : null })();
        const all = g.cat ? cls.map(z => catAvg(z, g.cat)).filter(z => z != null) : [];
        body += `<tr class="gs"><td colspan="${ncol - 7}">Moyenne des Matières ${esc(g.name)}</td><td>${w || ''}</td><td colspan="2">${num2(ca)}</td><td>${g.cat && ca != null ? rk1(all, ca) : ''}</td><td colspan="2"></td></tr>`;
      }
    }
  });
  derived.forEach(c => {
    const v = catAvg(s, c), all = cls.map(z => catAvg(z, c)).filter(z => z != null);
    body += `<tr class="gs"><td colspan="${ncol - 7}">Moyenne ${esc(c.name)}</td><td></td><td colspan="2">${num2(v)}</td><td>${v == null ? '' : rk1(all, v)}</td><td colspan="2"></td></tr>`;
  });
  const T = totalOf(s, S.cur), bp = bonusPts(s);
  const sameT = S.exams.filter(e => e.type === ex.type);
  const yrRows = sameT.map((e, i) => {
    const av = avg(s, e.id); if (av == null) return '';
    const R = ranked(cl, e.id), me = R.find(z => z.s === s);
    return `<tr><td>${per ? ordF(i) : esc(e.name)}</td><td>${f(totalOf(s, e.id).t)}</td><td>${f(av)}</td><td>${me && me.r ? me.r : ''}</td></tr>`;
  }).join('');
  let annual = '';
  if (per && sameT.length > 1) {
    const mine = sameT.filter(e => avg(s, e.id) != null);
    if (mine.length > 1) {
      const mv = wAvg(s, sameT), complete = mine.length === sameT.length;
      annual = `<tr class="gs"><td>Annuel</td><td></td><td>${f(mv)}</td><td>${rk1(cls.map(z => wAvg(z, sameT)).filter(v => v != null), mv)}</td></tr>` + (complete ? `<tr><td colspan="4" class="b">Décision de fin d’année : ${esc(annDecision(mv))}</td></tr>` : '');
    }
  }
  const A = ranked(cl).filter(z => z.a != null).map(z => z.a);
  const stats = `<table class="bx"><tr><th colspan="2">Statistiques de la classe</th></tr><tr><td>Moyenne la plus forte</td><td>${A.length ? f(Math.max(...A)) : ''}</td></tr><tr><td>Moyenne la plus faible</td><td>${A.length ? f(Math.min(...A)) : ''}</td></tr><tr><td>Moyenne ${per ? (ex.type === 'semestre' ? 'semestrielle' : 'trimestrielle') : 'de la classe'}</td><td>${A.length ? f(mean(A)) : ''}</td></tr></table>`;
  const res = `<table class="bx"><tr><th colspan="2">Résultat ${per ? 'du ' + (ex.type === 'semestre' ? 'semestre' : 'trimestre') : ''}</th></tr><tr><td>Total des points</td><td>${T.w ? f(T.t) : ''}</td></tr><tr><td>Total Coefficient</td><td>${T.w || ''}</td></tr><tr><td>Moyenne</td><td class="b">${f(a)}</td></tr><tr><td>Rang</td><td class="b">${r ? r + (r === 1 ? 'er' : 'ème') + ' / ' + n : ''}</td></tr>${bp > 0 ? `<tr><td>Dont points bonus</td><td>+${f(bp)}</td></tr>` : ''}</table>`;
  const yr = `<table class="bx"><tr><th colspan="4">Résultats de l’année</th></tr><tr><td class="b">${per ? (ex.type === 'semestre' ? 'SEMESTRE' : 'TRIMESTRE') : 'EXAMEN'}</td><td class="b">Total</td><td class="b">Moyenne</td><td class="b">Rang</td></tr>${yrRows}${annual}</table>`;
  const box = (t, k, o) => `<div class="cb"><b>${t}</b>${ckRow(s, k, o)}</div>`;
  const tit = (S.cfg.tit && S.cfg.tit[cl]) || '';
  const sg = k => (S.cfg.sigs && S.cfg.sigs[k]) ? `<img src="${S.cfg.sigs[k]}" alt="" class="sg">` : '';
  const wm = S.cfg.logo ? `<img src="${S.cfg.logo}" alt="" class="wm">` : '';
  return `<section class="bul bl" data-student-id="${esc(s.id)}">${wm}<div class="np bar"><button class="btn sec" data-bc="auto" data-sid="${esc(s.id)}" title="Recocher Travail et Conduite d’après la moyenne">↺ Cases automatiques</button> <button class="btn sec" data-print-one="${esc(s.id)}">🖨️ Imprimer ce bulletin</button></div>${head}
    <table class="mt"><thead>${th}</thead><tbody>${body}</tbody></table>
    <div class="sum">${res}${yr}${stats}</div>
    <div class="cbs">${box('Travail', 'trav', ['Félicitations', 'Encouragements', 'Tableau d’honneur', 'Avertissement', 'Blâme'])}${box('Conduite', 'cond', ['Très Bonne', 'Bonne', 'Acceptable', 'Médiocre', 'Avertissement', 'Blâme'])}${box('Assiduité', 'ass', ['Bonne', 'Acceptable'])}<div class="cb"><b>Régularité</b><label>Retards : <input class="obs sm" data-bcin="ret" data-sid="${esc(s.id)}" value="${esc(B.ret || '')}"></label><label>Absences : <input class="obs sm" data-bcin="abs" data-sid="${esc(s.id)}" value="${esc(B.abs || '')}"></label></div></div>
    <div class="ft"><div><b>Signature et nom du Titulaire</b><br>${sg(cl)}${esc(tit)}</div><div><b>Observations et décisions du conseil</b><br>${a != null ? 'Travail : ' + esc(mention(a)) : ''}<input class="obs" data-bcin="obs" data-sid="${esc(s.id)}" value="${esc(B.obs || '')}" aria-label="Observations du conseil"></div><div><b>Le Directeur</b><br>${sg('__dir')}${esc(S.cfg.head)}</div></div></section>`;
}
function vBul() {
  const R = ranked(UI.cls);
  if (!R.length) return sel() + none;
  const n = R.filter(x => x.a != null).length;
  return sel('<button class="btn pri" data-a="print">🖨️ Imprimer tous les bulletins</button><button class="btn sec" data-a="dlb">⬇️ Télécharger (HTML)</button>') + R.map(x => bul(x, n)).join('');
}

// ----- classement annuel
const perExams = () => { const P = S.exams.filter(e => e.type !== 'blanc'); return P.length ? P : S.exams };
const perLabel = (e, i) => (e.type === 'semestre' ? 'S' : e.type === 'trimestre' ? 'T' : 'E') + (i + 1);
/** Classement annuel : moyenne de chaque période, rang obtenu dans la classe à chaque période, moyenne annuelle (moyenne des périodes) et rang annuel. */
function annualData(general) {
  const E = perExams(), L = [];
  (general ? genClasses() : [UI.cls]).forEach(c => {
    const R = E.map(e => ranked(c, e.id));
    inCls(c).forEach(s => {
      const avs = E.map(e => avg(s, e.id)), rks = R.map(r => { const x = r.find(z => z.s === s); return x && x.a != null ? x.r : null });
      L.push({ s, c, avs, rks, m: wAvg(s, E), g: null, rc: null });
    });
  });
  const rankAll = (arr, key) => { const o = arr.filter(x => x.m != null).sort((a, b) => b.m - a.m); o.forEach((x, i) => x[key] = i && Math.abs(x.m - o[i - 1].m) < 1e-9 ? o[i - 1][key] : i + 1) };
  rankAll(L, 'g'); (general ? genClasses() : [UI.cls]).forEach(c => rankAll(L.filter(x => x.c === c), 'rc'));
  L.sort((a, b) => (a.m == null) - (b.m == null) || (a.g || 0) - (b.g || 0) || a.s.nom.localeCompare(b.s.nom));
  return { E, L };
}
function annualRows(general) {
  const { E, L } = annualData(general), r2 = v => v == null ? '' : Math.round(v * 100) / 100;
  const head = ['Rang', 'Élève', ...(general ? ['Classe', 'Rang cl.'] : []), ...E.flatMap((e, i) => [perLabel(e, i) + ' Moy.', perLabel(e, i) + ' Rang']), 'Moy. annuelle', 'Décision'];
  return [head].concat(L.map(x => [x.g || '', x.s.nom, ...(general ? [x.c, x.rc || ''] : []), ...x.avs.flatMap((a, i) => [r2(a), x.rks[i] || '']), r2(x.m), x.m == null ? '' : annDecision(x.m)]));
}
function annualFmt(rw, general) {
  const off = general ? 4 : 2, nP = rw[0].length - off - 2;
  return rw.slice(1).map(r => r.map((v, i) => v === '' ? '–' : typeof v !== 'number' ? String(v) : (i === 0 || (general && i === 3) || (i >= off && i < off + nP && (i - off) % 2 === 1)) ? String(v) : f(v)));
}
function annualPdf(general) {
  const { E, L } = annualData(general), R = L.filter(x => x.m != null);
  if (!R.length) { toast('Aucune moyenne à exporter', 'warn'); return }
  const rows = annualRows(general), head = rows[0], nP = E.length * 2, off = general ? 4 : 2;
  const columns = head.map((h, i) => i === 0 ? { h, w: 1.1, a: 'c' } : i === 1 ? { h, w: 3.3, a: 'l', b: true } : i < off ? { h, w: 1.3, a: 'c' } : i < off + nP ? { h, w: 1.15, a: 'c' } : i === off + nP ? { h: 'Moy. annuelle', w: 2.1, a: 'r', b: true } : { h, w: 1.6, a: 'c' });
  dlPdf({ title: general ? 'Classement annuel général' + (genGroup() ? ' – ' + genName() : '') : 'Classement annuel de la classe', subtitle: (general ? (genGroup() ? genClasses().join(', ') : 'Toutes les classes') : UI.cls) + ' · ' + E.map((e, i) => perLabel(e, i) + ' = ' + e.name).join(' · ') + ' · ' + S.cfg.year,
    columns, rows: annualFmt(rows, general).map(r => r.map(v => v === '–' ? '' : v)),
    vals: L.map(x => x.m), barCol: -1, pillCol: head.length - 1, toned: true, medals: true, stats: rankStats(R.map(x => x.m)),
    podium: R.slice(0, 3).map(x => ({ n: x.s.nom + (general ? ' (' + x.c + ')' : ''), a: f(x.m), v: x.m, r: String(x.g) })) }, 'classement-annuel-' + (general ? 'general' + genSlug() : UI.cls));
}
function docRows() {
  if (UI.docT === 'annuel' || UI.docT === 'annuelg') return annualRows(UI.docT === 'annuelg');
  const R = ranked(UI.cls), sb = subs(UI.cls);
  if (UI.docT === 'releve' || UI.docT === 'rel1') return [['Élève', ...sb.map(m => m.n), 'Moyenne']].concat(R.map(x => [x.s.nom, ...sb.map(m => { const v = mk(x.s, m.n); return v == null ? '' : v }), x.a == null ? '' : Math.round(x.a * 100) / 100]));
  return [['Rang', 'Élève', 'Moyenne', 'Décision']].concat(R.map(x => [x.r || '', x.s.nom, x.a == null ? '' : Math.round(x.a * 100) / 100, decision(x.a)]));
}
function vDoc() {
  const R = ranked(UI.cls);
  if (!R.length) return sel() + none;
  const A = R.filter(x => x.a != null), ad = A.filter(x => x.a >= S.cfg.pass), sb = subs(UI.cls);
  const tools = `<label class="sel">Document <select data-a="doc">${[['admis', 'Admis et ajournés'], ['pv', 'Procès-verbal'], ['releve', 'Relevé de notes'], ['rel1', 'Relevés individuels'], ['annuel', 'Classement annuel (classe)'], ['annuelg', 'Classement annuel général']].map(([k, l]) => `<option value="${k}" ${k === UI.docT ? 'selected' : ''}>${l}</option>`).join('')}</select></label>${printBtn('<button class="btn pri" data-a="pdfd">📄 PDF</button><button class="btn sec" data-a="dldx">⬇️ Excel</button><button class="btn sec" data-a="dldc">⬇️ CSV</button>')}`;
  const line = x => [x.r || '–', x.s.nom, f(x.a), mention(x.a)], H = ['Rang', 'Élève', 'Moyenne', 'Mention'];
  let b;
  if (UI.docT === 'rel1') b = R.map(x => `<section class="bul"><div class="top"><div><h3>${esc(S.cfg.school)}</h3><div>${esc(curExam().name)} · ${esc(S.cfg.year)}</div></div><div style="text-align:right"><h3>Relevé de notes</h3><div>${esc(x.s.nom)} · ${esc(UI.cls)}</div></div></div>${tb(['Matière', 'Coef.', 'Note'], sb.map(m => { const v = mk(x.s, m.n); return [m.n, m.c, v == null ? 'abs.' : f(v)] }))}<p>Moyenne générale : <b>${f(x.a)}</b> / ${S.cfg.max}</p></section>`).join('');
  else if (UI.docT === 'annuel' || UI.docT === 'annuelg') { const rw = annualRows(UI.docT === 'annuelg'); b = (UI.docT === 'annuelg' ? grpPick() : '') + `<h3>${UI.docT === 'annuelg' ? 'Classement annuel général' + (genGroup() ? ' – ' + esc(genName()) : '') : 'Classement annuel – ' + esc(UI.cls)}</h3><p class="mut">Moyenne annuelle = moyenne des moyennes des périodes (${perExams().map((e, i) => perLabel(e, i) + ' = ' + esc(e.name)).join(' · ')}). « Rang » d’une période = rang dans la classe.</p>` + tb(rw[0], annualFmt(rw, UI.docT === 'annuelg'), 'rows') }
  else if (UI.docT === 'releve') b = '<h3>Relevé de notes</h3>' + tb(['Élève', ...sb.map(m => m.n), 'Moyenne'], R.map(x => [x.s.nom, ...sb.map(m => { const v = mk(x.s, m.n); return v == null ? '–' : f(v) }), f(x.a)]), 'rows');
  else if (UI.docT === 'pv') b = `<h3>Procès-verbal des délibérations</h3><p>Classe ${esc(UI.cls)} : ${A.length} élève(s) noté(s), moyenne de classe ${A.length ? f(mean(A.map(x => x.a))) : '–'}, ${ad.length} admis, ${A.length - ad.length} ajourné(s) (seuil ${S.cfg.pass}/${S.cfg.max}).</p>` + tb(['Rang', 'Élève', 'Moyenne', 'Décision'], R.map(x => [x.r || '–', x.s.nom, f(x.a), decision(x.a)]), 'rows') + sig2(UI.cls);
  else b = `<h3>Admis (${ad.length})</h3>` + tb(H, ad.map(line), 'rows') + `<h3 style="margin-top:18px">Ajournés (${A.length - ad.length})</h3>` + tb(H, A.filter(x => x.a < S.cfg.pass).map(line), 'rows');
  return sel(tools) + header2() + b;
}

function vEleves() {
  const ed = byId(UI.editId);
  const profile = ed ? `<div class="profile"><div class="row"><h2 style="margin:0;flex:1">Modifier la fiche de ${esc(ed.nom)}</h2><button class="btn sec" data-a="close-profile">Fermer</button></div>
    <div class="grid"><label class="f">Matricule<input data-pf="matricule" value="${esc(ed.matricule)}"></label><label class="f">Nom et prénom<input data-pf="nom" value="${esc(ed.nom)}"></label>
    <label class="f">Sexe<select data-pf="sexe"><option value="">–</option>${['M', 'F'].map(v => `<option ${ed.sexe === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label><label class="f">Statut<select data-pf="statut"><option value="">–</option>${['Nouveau', 'Ancien'].map(v => `<option ${ed.statut === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label><label class="f">Classe<select data-pf="classe">${S.cfg.classes.map(c => `<option ${c === ed.classe ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label></div>
    <p class="mut">Seules les informations nécessaires à la gestion scolaire sont conservées : matricule, nom et prénom, classe.</p></div>` : '';
  const list = S.students.slice().sort((a, b) => a.classe.localeCompare(b.classe) || a.nom.localeCompare(b.nom));
  return `<h2 style="margin-top:0">Ajouter un élève</h2><div class="row np"><input id="nn" placeholder="Nom et prénom" aria-label="Nom et prénom"><select id="nc">${S.cfg.classes.map(c => `<option>${esc(c)}</option>`).join('')}</select><button class="btn pri" data-a="add">＋ Ajouter</button></div>${profile}
    <h2>Importer un fichier Excel ou CSV</h2><p class="mut" style="margin-top:0">${importHelp()}</p><div class="row"><label class="sel">Classe des élèves importés <select id="ic" aria-label="Classe par défaut">${S.cfg.classes.map(c => `<option ${c === UI.cls ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label></div><div class="row"><button class="btn sec" data-a="tplx">⬇️ Modèle Excel (avec vos élèves)</button><button class="btn sec" data-a="tplc">⬇️ Modèle CSV</button></div><input type="file" id="xl" accept=".xlsx,.csv,.txt" aria-label="Fichier Excel ou CSV">
    <h2>Ou coller une liste</h2><p class="mut" style="margin:0 0 6px">Vous pouvez coller directement un tableau copié depuis eSchool ou Excel : numéro, matricule, sexe et date sont ignorés, seuls le nom et le prénom sont gardés.</p><textarea id="imp" placeholder="Un élève par ligne : Nom et prénoms;Classe&#10;Awa Diallo;3e A&#10;(la classe est facultative : sans elle, la classe choisie plus haut est utilisée)"></textarea><div class="row" style="margin-top:8px"><button class="btn sec" data-a="imp">Importer la liste</button></div>
    <h2>Élèves (${S.students.length})</h2>${list.length ? `<div class="scroll"><table class="rows"><tbody>${list.map((s, i) => `<tr style="--i:${i}"><td class="mut">${esc(s.matricule)}</td><td class="b">${esc(s.nom)}</td><td><span class="tag">${esc(s.classe)}</span></td><td><div class="actions"><button class="btn sec" data-edit="${esc(s.id)}">Modifier</button><button class="btn sec" data-print-one="${esc(s.id)}">Bulletin</button><button class="btn del" data-del="${esc(s.id)}">Supprimer</button></div></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Aucun élève pour le moment.</p>'}`;
}

function examSection() {
  const ex = curExam(), p = ex.p, per = ex.type !== 'blanc';
  const inp = (k, label) => `<label class="f">${label}<input data-xk="${k}" inputmode="decimal" value="${p[k] ?? 1}"></label>`;
  const opt = (v, l) => `<option value="${v}" ${ex.type === v ? 'selected' : ''}>${l}</option>`;
  return `<h2>Type et calcul de « ${esc(ex.name)} »</h2><div class="grid"><label class="f">Type d’examen<select data-xk="type">${opt('blanc', 'Examen blanc')}${opt('trimestre', 'Trimestre (bulletin)')}${opt('semestre', 'Semestre (bulletin)')}</select></label>${per ? `${inp('wA', 'Poids dans la moyenne annuelle')}${inp('nbI', 'Nombre d’interrogations')}${inp('nbD', 'Nombre de devoirs')}<label class="f">Composition<select data-xk="compo"><option value="1" ${p.compo ? 'selected' : ''}>Oui</option><option value="0" ${!p.compo ? 'selected' : ''}>Non</option></select></label>${inp('wI', 'Poids de la moyenne des interrogations')}${inp('wD', 'Poids de chaque devoir')}${p.compo ? inp('wCl', 'Poids de la moyenne de classe') + inp('wCo', 'Poids de la composition') : ''}` : ''}</div>
    <p class="mut">${per ? '<b>Formule :</b> ' + esc(formulaText(p)) : 'Examen blanc : une note par matière. La moyenne générale utilise les coefficients des matières et les règles de catégories ci-dessous.'}</p>`;
}
function vCfg() {
  const c = S.cfg;
  return `<div class="grid"><label class="f">Établissement<input data-k="school" value="${esc(c.school)}"></label><label class="f">Devise de l’établissement<input data-k="devise" value="${esc(c.devise)}"></label><label class="f">Adresse / contacts (bulletin)<input data-k="addr" value="${esc(c.addr)}" placeholder="BP 12, Lomé | Tél : 90 00 00 00"></label><label class="f">En-tête gauche (séparer par |)<input data-k="hdr" value="${esc(c.hdr)}" placeholder="MINISTÈRE …|DRE …|IESG …"></label><label class="f">En-tête droit (séparer par |)<input data-k="pays" value="${esc(c.pays)}"></label><label class="f">Intitulé de l’examen affiché<input data-k="exam" value="${esc(curExam().name)}"></label><label class="f">Année scolaire<input data-k="year" value="${esc(c.year)}"></label><label class="f">Note maximale<input data-k="max" inputmode="numeric" value="${c.max}"></label><label class="f">Seuil de réussite<input data-k="pass" inputmode="decimal" value="${c.pass}"></label><label class="f">Chef d’établissement<input data-k="head" value="${esc(c.head || '')}"></label></div>
    ${examSection()}
    <h2>Matières et coefficients</h2><p class="mut" style="margin-top:0">Une ligne par matière : <b>Matière;coefficient;Catégorie</b> (la catégorie est facultative). Exemple : Français;4;Littéraires</p><textarea data-k="subjects" aria-label="Matières">${esc(c.subjects.map(x => x.n + ';' + x.c + (x.cat ? ';' + x.cat : '')).join('\n'))}</textarea>
    <h2>Catégories de matières</h2><p class="mut" style="margin-top:0">Une ligne par catégorie.<br>• Simple : <b>Littéraires</b><br>• Facultatives en bonus : <b>Facultatives;bonus;10;2</b> — seuls les points au-dessus de 10 comptent (multipliés par le coefficient), avec 2 points au maximum retenus. Laissez le seuil ou le maximum vide pour ne pas en mettre.<br>• Catégorie calculée : <b>Lettres et sciences;calcul;Littéraires*2+Scientifiques*1</b> — moyenne pondérée d’autres catégories.</p><textarea data-k="categories" aria-label="Catégories">${esc(catsText())}</textarea>
    <h2>Passage en classe supérieure</h2><p class="mut" style="margin-top:0">À la clôture de l’année, les élèves qui ont réussi passent dans la <b>classe suivante dans l’ordre de la liste des classes</b> (6e, puis 5e, puis 4e…). Les élèves de la dernière classe qui réussissent quittent la liste. Pour les cas particuliers (sections parallèles, filières), écrivez une ligne <b>Classe>Classe suivante</b>, par exemple <b>3e A>2nde A</b> ; <b>Tle A></b> (rien après) = la classe termine l’école. Classes actuelles, dans l’ordre : ${esc(c.classes.join(' → '))}</p><textarea data-k="next" rows="3" aria-label="Passages de classe" placeholder="3e A>2nde A">${esc(Object.entries(c.next || {}).map(([a, b]) => a + '>' + b).join('\n'))}</textarea>
    <h2>Classements généraux</h2><p class="mut" style="margin-top:0">Créez un classement, donnez-lui un nom (par exemple « Premier cycle ») et cochez les classes qui sont classées ensemble. Vous pourrez ensuite choisir le classement dans les onglets Général et Documents (classement annuel général). Sans définition, toutes les classes sont classées ensemble.</p><div id="grpbox">${(c.groups || []).map((g, i) => `<fieldset class="lims"><legend><input data-grn="${i}" value="${esc(g.name)}" aria-label="Nom du classement" style="font-weight:700"> <button class="btn del" data-a="delgrp" data-i="${i}">Supprimer</button></legend>${c.classes.map(k => `<label><input type="checkbox" data-grc="${i}" value="${esc(k)}" ${g.classes.includes(k) ? 'checked' : ''}> ${esc(k)}</label>`).join(' ')}</fieldset>`).join('')}<button class="btn sec" data-a="addgrp">➕ Ajouter un classement</button></div>
    <h2>Décision de fin d’année</h2><p class="mut" style="margin-top:0">Une ligne par décision : <b>libellé;moyenne annuelle minimale</b> (sur 20). La première décision dont le seuil est atteint (du plus haut au plus bas) est retenue. Exemple : Admis;10 puis Redouble;0. Elle apparaît dans le classement annuel et sur la ligne « Annuel » du bulletin.</p><textarea data-k="dec" rows="4" aria-label="Décisions de fin d’année">${esc(((c.dec && c.dec.length) ? c.dec : [{ l: 'Admis', min: c.pass }, { l: 'Redouble', min: 0 }]).map(r => r.l + ';' + r.min).join('\n'))}</textarea>
    <h2>Importer les matières et coefficients par classe</h2><p class="mut" style="margin-top:0">Fichier Excel ou CSV, deux présentations possibles :<br>• <b>Liste</b> : colonnes <b>Classe</b>, <b>Matière</b>, <b>Coef</b> (et facultativement <b>Catégorie</b>, <b>Professeur</b>). Une classe vide reprend la classe de la ligne précédente.<br>• <b>Tableau</b> : une colonne <b>Matière</b>, puis une colonne par classe contenant le coefficient (case vide ou 0 = matière non enseignée dans cette classe).<br>Facultatif : une colonne <b>Titulaire</b> renseigne aussi le titulaire de chaque classe. Un aperçu vous est montré avant de valider. Les classes présentes dans le fichier remplacent leur liste de matières ; les autres ne changent pas.</p>
    <div class="row"><button class="btn sec" data-a="subtpl">⬇️ Télécharger un modèle (avec votre configuration actuelle)</button>
    <label class="btn sec">📥 Importer matières et coefficients<input type="file" id="subimp" accept=".xlsx,.xlsm,.xls,.csv,.txt" hidden></label></div>
    <h2>Matières propres à une classe</h2><p class="mut" style="margin-top:0">Une ligne par classe : Classe|Matière;coef|Matière;coef. Les autres classes gardent la liste ci-dessus.</p><textarea data-k="cs" aria-label="Matières par classe">${esc(Object.entries(c.cs || {}).map(([k, v]) => k + '|' + v.map(x => x.n + ';' + x.c + (x.cat ? ';' + x.cat : '')).join('|')).join('\n'))}</textarea>
    <h2>Enseignants par matière</h2><p class="mut" style="margin-top:0">Une ligne par matière : Classe|Matière|Nom de l’enseignant</p><textarea data-k="teachers" aria-label="Enseignants">${esc(Object.entries(c.teachers || {}).map(([k, v]) => k + '|' + v).join('\n'))}</textarea>
    <h2>Titulaires de classe</h2><p class="mut" style="margin-top:0">Une ligne par classe : Classe|Nom du titulaire</p><textarea data-k="tit" aria-label="Titulaires">${esc(Object.entries(c.tit || {}).map(([k, v]) => k + '|' + v).join('\n'))}</textarea>
    <h2>Travail et conduite automatiques</h2><p class="mut" style="margin-top:0">Les cases Travail et Conduite du bulletin se cochent d’après la moyenne (sur 20, proportionnelle si le barème est différent). Une ligne par case : <b>libellé;moyenne minimale</b>. Le premier seuil atteint (du plus haut au plus bas) est coché ; le libellé « - » ne coche rien. Un clic sur une case reste possible pour corriger un élève.</p>
    <div class="grid"><label class="f">Cases automatiques<select data-k="autoOn"><option value="1" ${c.auto && c.auto.on ? 'selected' : ''}>Activées</option><option value="0" ${c.auto && c.auto.on ? '' : 'selected'}>Désactivées</option></select></label>
    <label class="f">Travail<textarea data-k="autoTrav" rows="6">${esc(((c.auto || {}).trav || []).map(r => r.l + ';' + r.min).join('\n'))}</textarea></label>
    <label class="f">Conduite<textarea data-k="autoCond" rows="6">${esc(((c.auto || {}).cond || []).map(r => r.l + ';' + r.min).join('\n'))}</textarea></label></div>
    <h2>Signatures (apposées automatiquement sur les bulletins)</h2><p class="mut" style="margin-top:0">Importez une image de la signature (PNG avec fond transparent de préférence, ou photo sur fond blanc).</p>
    ${[['__dir', 'Directeur' + (c.head ? ' : ' + c.head : '')]].concat((c.classes || []).map(k => [k, 'Titulaire ' + k + ((c.tit || {})[k] ? ' : ' + c.tit[k] : '')])).concat([...new Set(Object.values(c.teachers || {}).filter(Boolean))].map(t => ['t:' + t, 'Enseignant : ' + t])).map(([k, l]) => `<div class="row"><label class="sel">${esc(l)} <input type="file" accept="image/*" data-sig="${esc(k)}" aria-label="Signature ${esc(l)}"></label>${(c.sigs || {})[k] ? `<img src="${(c.sigs || {})[k]}" alt="" style="height:40px;background:#fff;border:1px solid #ccc;border-radius:6px"><button class="btn del" data-a="rmsig" data-cl="${esc(k)}">Retirer</button>` : ''}</div>`).join('')}
    <h2>Logo</h2><div class="row"><input type="file" id="lg" accept="image/*" aria-label="Logo">${c.logo ? `<img src="${c.logo}" alt="Logo" style="height:48px;border-radius:8px"><button class="btn del" data-a="rmlogo">Retirer</button>` : ''}</div>
    <h2>Classes</h2><p class="mut" style="margin-top:0">Une classe par ligne, <b>dans l’ordre, de la plus basse à la plus haute</b> (6e, 5e, 4e, 3e…) : cet ordre sert au passage en classe supérieure en fin d’année.</p><textarea data-k="classes" aria-label="Classes">${esc(c.classes.join('\n'))}</textarea>
    <h2>Mentions (note minimale ; libellé)</h2><textarea data-k="mentions" aria-label="Mentions">${esc(c.mentions.map(x => x.min + ';' + x.l).join('\n'))}</textarea>
    <h2>Accès</h2><p class="mut" style="margin-top:0">Un code d’accès verrouille l’affichage sur cet ordinateur. Ce n’est pas un chiffrement : il ne remplace pas de vrais comptes.</p><div class="row"><input type="password" id="np" placeholder="Nouveau code" aria-label="Nouveau code"><button class="btn sec" data-a="setlock">Enregistrer le code</button>${c.lock ? '<button class="btn sec" data-a="unsetlock">Retirer le code</button>' : ''}</div>
    <h2>Examens</h2><div class="row"><button class="btn sec" data-a="delex">🗑️ Supprimer l’examen affiché</button></div>
    <h2>Années scolaires</h2><div class="card"><p class="mut" style="margin-top:0">Année en cours : <b>${esc(c.year)}</b>. À la fin de l’année, « Clôturer » range une copie complète (élèves, notes, bulletins) dans les archives, puis prépare l’année suivante avec les mêmes classes, matières et réglages. Les archives se consultent à tout moment, en lecture seule.</p>
    <div class="row"><button class="btn pri" data-a="newyear">📦 Clôturer l’année et commencer la suivante</button></div>
    <h3 style="margin-top:14px">Années archivées</h3><div id="yrlist" class="mut">Chargement…</div>
    <h3 style="margin-top:14px">Historique d’un élève</h3><div class="row"><input id="hsearch" placeholder="Nom ou prénom de l’élève" aria-label="Rechercher un élève dans toutes les années"><button class="btn sec" data-a="hist">🔎 Rechercher dans toutes les années</button></div><div id="hres" class="mut"></div></div>
    <h2>Sauvegardes</h2><div class="card"><p class="mut" style="margin-top:0">Les données sont enregistrées automatiquement sur cet ordinateur (<span id="ddir">…</span>). Une sauvegarde automatique est créée à chaque démarrage et toutes les 30 minutes de travail.</p>
    <div class="row"><button class="btn sec" data-a="bkmake">💾 Créer une sauvegarde maintenant</button><button class="btn sec" data-a="bkdl">⬇️ Télécharger (JSON)</button>${(ME && ME.cloud) ? '' : '<button class="btn sec" data-a="opendir">📂 Ouvrir le dossier des données</button>'}</div>
    ${(ME && ME.cloud) ? '' : `    <h3 style="margin-top:18px">Copie de sécurité externe</h3>
    <p class="mut">Indiquez un dossier sur une clé USB, un disque externe ou un dossier synchronisé : chaque sauvegarde y sera aussi copiée, pour survivre à une panne de l’ordinateur.</p>
    <div class="row"><input id="extdir" placeholder="Ex. : E:\\Sauvegardes ExamensBlancs" aria-label="Dossier de copie externe" style="flex:1;min-width:240px"><button class="btn sec" data-a="extpick">Choisir…</button><button class="btn pri" data-a="extsave">Enregistrer</button><button class="btn sec" data-a="extnow">Copier maintenant</button></div><div id="extst" class="mut"></div>`}
    <label class="f" style="max-width:420px;margin-top:14px">Charger un fichier de sauvegarde (nouvelle ou ancienne version du site)<input type="file" id="bkf" accept=".json" aria-label="Fichier de sauvegarde"></label>
    <h3 style="margin-top:18px">Sauvegardes disponibles</h3><div id="bklist" class="mut">Chargement…</div></div>
    ${ME && ME.role === 'admin' ? '<h2>Réseau et comptes</h2><div class="card" id="lanbox">Chargement…</div>' : ''}
    <h2>Historique des modifications</h2><div class="scroll"><table><tbody>${S.log.slice(0, 50).map(l => `<tr><td class="mut">${esc(l[0])}</td><td>${esc(l[1])}</td></tr>`).join('') || '<tr><td>Aucune modification enregistrée.</td></tr>'}</tbody></table></div>
    <div class="row" style="margin-top:22px">${(ME && ME.cloud) ? '' : '<button class="btn del" data-a="quit">⏻ Quitter l’application</button>'}<span class="mut" id="ver"></span></div>`;
}

async function afterCfg() {
  try {
    const info = await (await api('/api/info')).json();
    if ($('#ddir')) $('#ddir').textContent = info.dataDir;
    if ($('#ver')) $('#ver').textContent = 'Version ' + info.version + ' · Java ' + info.java;
  } catch (e) { /* ignoré */ }
  try { showExt(await (await api('/api/settings')).json()) } catch (e) { /* ignoré */ }
  if ($('#lanbox')) { try { loadLan(await (await api('/api/lan')).json()) } catch (e) { $('#lanbox').textContent = e.message } }
  loadBackups(); loadYears();
}
let LAN_INFO = {};
function loadLan(o) {
  const box = $('#lanbox'); if (!box) return;
  o = LAN_INFO = Object.assign({}, LAN_INFO, o);
  const roleL = { admin: 'Administrateur', saisie: 'Saisie des notes', lecture: 'Lecture seule' };
  const users = o.users || []; LAN_USERS = users;
  const subjects = [...new Set(S.cfg.subjects.map(m => m.n))];
  const head = o.cloud
    ? '<p>☁️ <b>Serveur en ligne.</b> Les utilisateurs se connectent avec l’adresse de ce site, depuis un navigateur ou l’application Android, en utilisant le compte créé ci-dessous.</p>'
    : o.enabled
    ? `<p>✅ <b>Mode réseau actif.</b> Les autres ordinateurs du même réseau ouvrent l’adresse ci-dessous dans leur navigateur :</p><p>${(o.urls || []).map(u => `<code>${esc(u)}</code>`).join(' &nbsp; ') || '<span class="mut">(adresse introuvable : vérifiez la connexion réseau)</span>'}</p>${o.local !== false ? '<div class="row"><button class="btn sec" data-a="lanoff">Désactiver le mode réseau</button></div>' : ''}`
    : `<p>Le mode réseau permet à plusieurs ordinateurs de l’établissement (secrétariat, enseignants) de travailler sur les <b>mêmes données</b>, hébergées sur ce poste. Chaque personne a son compte ; les modifications se fusionnent automatiquement.</p><p class="mut">Au premier démarrage, Windows peut demander d’autoriser l’application dans le pare-feu : choisissez « Réseaux privés ». Ce poste doit rester allumé avec l’application ouverte.</p>${o.local !== false ? '<div class="row"><button class="btn pri" data-a="lanon">Activer le mode réseau</button></div>' : ''}`;
  box.innerHTML = head + `<h3 style="margin-top:14px">Comptes</h3>` +
    (users.length ? `<div class="scroll"><table><tbody>${users.map(u => `<tr><td><b>${esc(u.name)}</b></td><td>${esc(roleL[u.role] || u.role)}<small>${esc(limitsText(u))}</small></td><td style="text-align:right;white-space:nowrap"><button class="btn sec" data-useredit="${esc(u.name)}">Modifier</button> <button class="btn del" data-userdel="${esc(u.name)}">Supprimer</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="mut">Aucun compte pour le moment.</p>') +
    `<h3 style="margin-top:14px" id="uh">Nouveau compte</h3><div class="row"><input id="un" placeholder="Identifiant" aria-label="Identifiant" style="min-width:150px"><select id="ur" aria-label="Rôle"><option value="saisie">Saisie des notes</option><option value="lecture">Lecture seule</option><option value="admin">Administrateur</option></select><input id="up" type="password" placeholder="Mot de passe (6 car. min.)" aria-label="Mot de passe" style="min-width:200px"></div>
    <div class="lims"><fieldset><legend>Classes autorisées <small>(aucune cochée = toutes)</small></legend>${S.cfg.classes.map(c => `<label><input type="checkbox" class="uc" value="${esc(c)}"> ${esc(c)}</label>`).join('')}</fieldset>
    <fieldset><legend>Matières modifiables <small>(aucune cochée = toutes)</small></legend>${subjects.map(c => `<label><input type="checkbox" class="us" value="${esc(c)}"> ${esc(c)}</label>`).join('')}</fieldset></div>
    <div class="row" style="margin-top:8px"><button class="btn pri" data-a="useradd">Enregistrer le compte</button></div><p class="mut">Un compte limité ne voit que ses classes et ne peut modifier que ses matières ; les paramètres, les examens et les sauvegardes restent réservés à l’administrateur. Pour changer un mot de passe, utilisez « Modifier » et saisissez le nouveau. Laissez le mot de passe vide pour ne changer que les limites. Le poste qui héberge l’application est toujours administrateur, sans connexion.</p>`;
}
function showExt(o) {
  if ($('#extdir')) $('#extdir').value = o.externalDir || '';
  if ($('#extst')) $('#extst').innerHTML = !o.externalDir ? 'Copie externe désactivée.' : o.externalError ? '<span style="color:#b91c1c">⚠ Dernière copie impossible : ' + esc(o.externalError) + ' (clé débranchée ?)</span>' : '✅ Active : ' + esc(o.externalDir);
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
  <path d="M34 88 C34 62 46 56 60 56 C74 56 86 62 86 88 Z" fill="#1d4f9c"/>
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
const limitsText = u => u.role === 'admin' ? 'Accès complet' : (u.classes && u.classes.length ? 'Classes : ' + u.classes.join(', ') : 'Toutes les classes') + ' · ' + (u.subjects && u.subjects.length ? 'Matières : ' + u.subjects.join(', ') : 'Toutes les matières');
function renderWho() {
  let w = $('#who');
  if (!w) { w = document.createElement('div'); w.id = 'who'; w.className = 'who np'; $('.top-in').appendChild(w) }
  const ro = isRO(); document.body.classList.toggle('ro', ro);
  if (ARCH) alertBar('ro', `📚 Archive « ${esc(ARCH.label)} » : consultation en lecture seule. <button class="btn sec" data-a="archexit">↩ Revenir à l’année en cours</button>`, 'warn');
  else if (ro) alertBar('ro', '👁 Mode lecture seule : vous pouvez consulter et exporter, mais pas modifier.', 'warn'); else alertBar('ro', '');
  w.innerHTML = UI.login || !ME || (!ME.lan && ME.local) ? '' : ME.local
    ? '<span class="pill ok" title="Les autres postes se connectent à ce poste">🌐 Mode réseau actif</span>'
    : `<span class="pill" title="${esc(limitsText(ME))}">👤 ${esc(ME.user)} · ${esc({ admin: 'administrateur', saisie: 'saisie', lecture: 'lecture' }[ME.role] || ME.role)}</span><button class="btn sec" data-a="logout">Déconnexion</button>`;
  if (window.AndroidApp && window.AndroidApp.changeServer) w.innerHTML += '<button class="btn sec" data-a="srv" title="Changer l’adresse du PC">⚙️</button>';
}
function draw() {
  applyTheme(); renderHeader(); renderNav();
  const v = $('#v');
  if (UI.serverDown) { $('#tools').innerHTML = ''; v.innerHTML = `<div class="banner">${esc(UI.serverDown)}</div>`; return }
  renderWho();
  if (UI.login) {
    $('#nav').innerHTML = ''; $('#tools').innerHTML = '';
    v.innerHTML = `<div class="card lock"><div class="big">🔐</div><h2>Connexion</h2><p class="mut">Cette application est partagée sur le réseau de l’établissement. Entrez l’identifiant et le mot de passe donnés par l’administrateur.</p><div class="grid"><label class="f">Identifiant<input id="lgn" autocomplete="username"></label><label class="f">Mot de passe<input type="password" id="lgp" autocomplete="current-password"></label></div><div class="row" style="justify-content:center"><button class="btn pri" data-a="login">Se connecter</button></div><p class="err" id="lge" style="text-align:center"></p></div>`;
    const lg = $('#lgn'); if (lg) lg.focus(); return;
  }
  if (S.cfg.lock && !UI.unlocked) {
    $('#nav').innerHTML = ''; $('#tools').innerHTML = '';
    v.innerHTML = `<div class="card lock"><div class="big">🔒</div><h2>Accès protégé</h2><div class="row" style="justify-content:center"><input type="password" id="pw" placeholder="Code d’accès" aria-label="Code d’accès"><button class="btn pri" data-a="unlock">Ouvrir</button></div><p id="pwe" class="ko"></p></div>`;
    $('#pw').focus(); return;
  }
  if (!S.cfg.classes.includes(UI.cls)) UI.cls = S.cfg.classes[0] || '';
  v.classList.remove('enter'); v.innerHTML = VIEWS[UI.tab]() + footerBio(); void v.offsetWidth; v.classList.add('enter');
  animateCounts();
  if (ME && ME.subjects && ME.subjects.length) document.querySelectorAll('#v input[data-sub]').forEach(i => { if (!canSub(i.dataset.sub)) { i.disabled = true; i.title = 'Matière non autorisée pour votre compte' } });
  if (UI.tab === 'cfg') afterCfg();
  setStatus(dirty ? 'pending' : 'saved');
}
function go(tab) {
  const was = UI.tab; UI.tab = tab; draw(); scrollTo({ top: 0 });
  if (tab === 'rang' && was !== 'rang' && ranked(UI.cls).some(x => x.a != null)) setTimeout(confetti, 650);
}

// ============================================================ téléchargements
function saveBlob(name, blob) {
  // Application Android : le pont natif enregistre le fichier dans « Téléchargements »
  if (window.AndroidApp && window.AndroidApp.saveFile) {
    const fr = new FileReader();
    fr.onload = () => { window.AndroidApp.saveFile(name, blob.type || 'application/octet-stream', String(fr.result).split(',')[1] || '') };
    fr.readAsDataURL(blob); return;
  }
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
// ---------- PDF (classements et documents) : mise en page faite par le serveur Java
const fileName = base => (base + '-' + curExam().name).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\-]+/g, '-');
async function dlPdf(spec, base) {
  try {
    const r = await api('/api/export/pdf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ school: S.cfg.school, logo: S.cfg.logo || '', pass: S.cfg.pass, max: S.cfg.max, head: S.cfg.head || '', sig: (S.cfg.sigs && S.cfg.sigs.__dir) || '', sign: true, toned: true }, spec)) });
    saveBlob(fileName(base) + '.pdf', await r.blob());
  } catch (e) { toast('PDF impossible : ' + e.message, 'err') }
}
const rankStats = A => {
  if (!A.length) return [];
  const ad = A.filter(a => a >= S.cfg.pass).length;
  return [['Élèves classés', String(A.length)], ['Moyenne', f(mean(A))], ['Meilleure moyenne', f(Math.max(...A))], ['Admis', ad + ' (' + Math.round(100 * ad / A.length) + ' %)']];
};
const podiumOf = L => L.slice(0, 3).map(x => ({ n: x.s.nom, a: f(x.a), v: x.a, r: String(x.r ?? x.g) }));
function pdfClass() {
  const L = ranked(UI.cls).filter(x => x.a != null);
  if (!L.length) { toast('Aucune moyenne à exporter', 'warn'); return }
  dlPdf({ title: 'Classement de la classe', subtitle: curExam().name + ' · ' + UI.cls + ' · ' + S.cfg.year,
    columns: [{ h: 'Rang', w: .8, a: 'c' }, { h: 'Élève', w: 4, a: 'l', b: true }, { h: 'Moyenne /' + S.cfg.max, w: 2.4, a: 'r' }, { h: 'Mention', w: 2, a: 'c' }],
    rows: L.map(x => [String(x.r), x.s.nom, f(x.a), mention(x.a)]), vals: L.map(x => x.a), barCol: 2, pillCol: 3, medals: true,
    stats: rankStats(L.map(x => x.a)), podium: podiumOf(L) }, 'classement-' + UI.cls);
}
function pdfGeneral() {
  const L = allRanked();
  if (!L.length) { toast('Aucune moyenne à exporter', 'warn'); return }
  dlPdf({ title: 'Classement général' + (genGroup() ? ' – ' + genName() : ''), subtitle: curExam().name + ' · ' + (genGroup() ? genClasses().join(', ') : 'toutes les classes') + ' · ' + S.cfg.year,
    columns: [{ h: 'Rang', w: .8, a: 'c' }, { h: 'Élève', w: 3.6, a: 'l', b: true }, { h: 'Classe', w: 1.4, a: 'c' }, { h: 'Rang cl.', w: 1.4, a: 'c' }, { h: 'Moyenne /' + S.cfg.max, w: 2.4, a: 'r' }, { h: 'Mention', w: 1.9, a: 'c' }],
    rows: L.map(x => [String(x.g), x.s.nom, x.c, String(x.r), f(x.a), mention(x.a)]), vals: L.map(x => x.a), barCol: 4, pillCol: 5, medals: true,
    stats: rankStats(L.map(x => x.a)), podium: L.slice(0, 3).map(x => ({ n: x.s.nom + ' (' + x.c + ')', a: f(x.a), v: x.a, r: String(x.g) })) }, 'classement-general' + genSlug());
}
function pdfDoc() {
  if (UI.docT === 'annuel' || UI.docT === 'annuelg') { annualPdf(UI.docT === 'annuelg'); return }
  const rows = docRows(); if (rows.length < 2) { toast('Aucune donnée à exporter', 'warn'); return }
  const head = rows[0], body = rows.slice(1), rank = UI.docT === 'admis' || UI.docT === 'pv';
  const title = { admis: 'Admis et ajournés', pv: 'Procès-verbal des délibérations', releve: 'Relevé de notes', rel1: 'Relevé de notes' }[UI.docT];
  const A = body.filter(r => typeof r[2] === 'number').map(r => r[2]);
  dlPdf({ title, subtitle: curExam().name + ' · ' + UI.cls + ' · ' + S.cfg.year,
    columns: head.map((h, i) => ({ h, w: rank ? [.8, 4, 2.4, 2][i] : (i === 0 ? 2.2 : 1.15), a: rank ? ['c', 'l', 'r', 'c'][i] : (i === 0 ? 'l' : 'c'), b: rank ? i === 1 : i === 0 })),
    rows: body.map(r => r.map(v => typeof v === 'number' ? f(v) : String(v ?? ''))), vals: rank ? body.map(r => typeof r[2] === 'number' ? r[2] : null) : [],
    barCol: rank ? 2 : -1, pillCol: rank ? 3 : -1, toned: rank, stats: rank ? rankStats(A) : [] }, UI.docT + '-' + UI.cls);
}
async function dlBul() {
  const R = ranked(UI.cls); if (!R.length) return;
  const n = R.filter(x => x.a != null).length;
  const css = await (await fetch('/style.css')).text();
  const h = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Bulletins ${esc(UI.cls)}</title><style>${css}</style></head><body><main>${R.map(x => bul(x, n)).join('')}</main><script>(${fitSetup.toString()})();<\/script></body></html>`;
  saveBlob(('bulletins-' + UI.cls + '-' + curExam().name).replace(/[^\w\-]+/g, '-') + '.html', new Blob([h], { type: 'text/html;charset=utf-8' }));
}
/** Ajuste chaque bulletin pour qu'il tienne sur UNE page A4 à l'impression (réduction proportionnelle si nécessaire). */
fetch('/api/ping').then(r => r.json()).then(o => { const v = document.getElementById('verbadge'); if (v && o.version) v.textContent = 'v' + o.version }).catch(() => {});
function fitSetup() {
  var W = 190 / 25.4 * 96, H = 277 / 25.4 * 96;
  function fit() {
    document.querySelectorAll('.bl').forEach(function (b) {
      var bar = b.querySelector('.bar'), z = 1, i;
      b.style.zoom = ''; b.style.width = W + 'px';
      for (i = 0; i < 5; i++) {
        b.style.width = (W / z) + 'px'; b.style.zoom = z;
        var h = b.scrollHeight - (bar ? bar.offsetHeight : 0), w = b.scrollWidth;
        var nz = Math.min(z, H * 0.97 / h, W / Math.max(w, 1));
        if (Math.abs(nz - z) < 0.004) break;
        z = Math.max(0.4, nz);
      }
      b.style.zoom = z;
    });
  }
  function unfit() { document.querySelectorAll('.bl').forEach(function (b) { b.style.zoom = ''; b.style.width = '' }) }
  addEventListener('beforeprint', fit); addEventListener('afterprint', unfit);
  window.__fitBul = fit; window.__unfitBul = unfit;
}
fitSetup();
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
const norm = t => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/**
 * Repère les colonnes du nom des élèves : « Noms et prénoms » (une colonne) ou « Nom » + « Prénom » (deux colonnes).
 * Retourne { full } ou { nom, pre } ou null.
 */
function findNameCols(head) {
  const full = head.findIndex(h => /nom.*prenom|prenom.*nom/.test(h));
  if (full >= 0) return { full };
  const nom = head.findIndex(h => /^(noms?|nom de famille|patronyme)$/.test(h)), pre = head.findIndex(h => /^prenoms?$/.test(h));
  if (nom >= 0 || pre >= 0) return { nom, pre };
  const alt = head.findIndex(h => ['eleve', 'eleves', 'nom de l eleve', 'nom complet', 'identite', 'candidat', 'candidats'].includes(h));
  return alt >= 0 ? { full: alt } : null;
}
const nameOf = (row, nc) => String(nc.full !== undefined ? row[nc.full] ?? '' : [nc.nom >= 0 ? row[nc.nom] : '', nc.pre >= 0 ? row[nc.pre] : ''].map(x => String(x ?? '').trim()).filter(Boolean).join(' ')).replace(/\s+/g, ' ').trim();
/** Noms de colonnes acceptés pour une note de trimestre / semestre : « Français I1 », « Français Interro 1 », « Français D2 », « Français Compo »… */
function periodHeaders(m, kind, k) {
  const base = norm(m.n), n = k + 1;
  return ({ i: ['i' + n, 'interro ' + n, 'interrogation ' + n], d: ['d' + n, 'devoir ' + n], c: ['c', 'compo', 'composition'] })[kind].map(x => base + ' ' + x);
}
/** Colonnes du modèle d'import pour l'examen affiché, avec la façon de lire la valeur d'un élève. */
function importColumns() {
  const ex = curExam(), p = ex.p;
  const names = [...new Map(S.cfg.classes.flatMap(c => subs(c)).map(m => [m.n, m])).values()];
  if (ex.type === 'blanc') return names.map(m => ({ label: m.n, get: s => rawMark(s, m.n) }));
  return names.flatMap(m => [
    ...Array.from({ length: p.nbI }, (_, k) => ({ label: `${m.n} I${k + 1}`, get: s => (detOf(s, m.n).i || [])[k] })),
    ...Array.from({ length: p.nbD }, (_, k) => ({ label: `${m.n} D${k + 1}`, get: s => (detOf(s, m.n).d || [])[k] })),
    ...(p.compo ? [{ label: `${m.n} Compo`, get: s => detOf(s, m.n).c }] : [])]);
}
function templateRows() {
  const cols = importColumns(), L = S.students.slice().sort((a, b) => a.classe.localeCompare(b.classe) || a.nom.localeCompare(b.nom));
  const cell = v => { const x = num(v); return v == null || v === '' ? '' : x != null ? x : v };
  const body = L.length ? L.map(s => [s.nom, s.classe, ...cols.map(c => cell(c.get(s)))]) : [['Awa Diallo', S.cfg.classes[0] || '3e A', ...cols.map(() => '')]];
  return [['Nom', 'Classe', ...cols.map(c => c.label)], ...body];
}
function importHelp() {
  const ex = curExam(), p = ex.p, m = (subs(UI.cls)[0] || { n: 'Français' }).n;
  const base = 'Le fichier (.xlsx ou .csv) doit avoir une colonne <b>Nom et prénoms</b> (ou deux colonnes <b>Nom</b> et <b>Prénom</b>). La colonne <b>Classe</b> est facultative : sans elle, les élèves vont dans la classe choisie ci-dessous. Les autres colonnes (notes) sont facultatives aussi. Un élève déjà présent (même nom, même classe) est mis à jour, pas dupliqué.';
  if (ex.type === 'blanc') return base + ` Pour les notes : une colonne par matière, avec le même nom que dans Paramètres (ex. <b>${esc(m)}</b>).`;
  const ex2 = [p.nbI > 0 ? `${esc(m)} I1` : '', p.nbD > 0 ? `${esc(m)} D1` : '', p.compo ? `${esc(m)} Compo` : ''].filter(Boolean).join(', ');
  return base + ` Pour <b>${esc(ex.name)}</b> : une colonne par note et par matière, par exemple <b>${ex2}</b> (I = interrogation, D = devoir, Compo = composition). Le plus simple : téléchargez le modèle ci-dessous.`;
}
/**
 * Lit une liste copiée-collée (eSchool, Excel, Word, texte…). Détecte la ligne d'en-tête (« Nom et prénoms » ou « Nom » + « Prénom », « Classe » facultative) ;
 * sans en-tête, ignore les colonnes de numéro, matricule, sexe et date et garde le nom (et le prénom s'il est dans la colonne suivante).
 * Retourne [{ p: nom complet, c0: classe ou '' }].
 */
function parsePasted(text) {
  const rows = lines(text).map(l => (l.includes('\t') ? l.split('\t') : l.split(';')).map(x => x.trim()));
  let nc = null, cc = -1, start = 0;
  for (let r = 0; r < Math.min(rows.length, 12) && !nc; r++) { const h = rows[r].map(norm); nc = findNameCols(h); if (nc) { start = r + 1; cc = h.findIndex(x => /^(classe|classes|niveau|class)$/.test(x)) } }
  const isNamePart = x => /[a-zà-ÿ]{2}/i.test(x) && !/\d/.test(x) && !/^(m|f|masculin|feminin|féminin|garçon|fille|nouveau|ancien|redoublant|affecte|non affecte)$/i.test(x);
  const out = [];
  rows.slice(start).forEach(r => {
    if (nc) { const p = nameOf(r, nc); if (p) out.push({ p, c0: cc >= 0 ? (r[cc] || '') : '' }); return }
    if (r.length <= 2) { if (r[0]) out.push({ p: r[0], c0: r[1] || '' }); return }
    const i = r.findIndex(isNamePart); if (i < 0) return;
    const parts = [r[i]]; if (r[i + 1] && isNamePart(r[i + 1]) && !/^(classe|\d)/i.test(r[i + 1])) parts.push(r[i + 1]);
    out.push({ p: parts.join(' ').replace(/\s+/g, ' ').trim(), c0: '' });
  });
  return out;
}
function subTemplate() {
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"', rows = [['Classe', 'Matière', 'Coef', 'Catégorie', 'Professeur', 'Titulaire']];
  S.cfg.classes.forEach(c => subs(c).forEach((m, i) => rows.push([c, m.n, m.c, m.cat || '', teacher(c, m.n), i ? '' : ((S.cfg.tit && S.cfg.tit[c]) || '')])));
  if (rows.length === 1) rows.push(['6e', 'Français', 4, 'Littéraires', 'M. Dogbé', 'Mme Agbo']);
  saveBlob('matieres-par-classe.csv', new Blob(['\ufeff' + rows.map(r => r.map(q).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
}
/** Boîte de confirmation avec aperçu (HTML) ; renvoie true si l'utilisateur valide. */
function confirmBox(html, ok = 'Valider', read) {
  return new Promise(res => {
    const o = document.createElement('div'); o.className = 'cbox';
    o.innerHTML = `<div class="cbx" role="dialog" aria-modal="true">${html}<div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn sec" data-r="0">Annuler</button><button class="btn pri" data-r="1">${esc(ok)}</button></div></div>`;
    o.addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (b || e.target === o) { const yes = !!b && b.dataset.r === '1', val = yes ? (read ? read(o) : true) : false; o.remove(); res(val) } });
    document.body.appendChild(o); const p = o.querySelector('.pri'); if (p) p.focus();
  });
}
// ============================================================ années scolaires
const nextYear = y => { const m = String(y || '').match(/(\d{4})\D+(\d{4})/); return m ? (+m[1] + 1) + '-' + (+m[2] + 1) : '' };
async function loadYears() {
  const box = $('#yrlist'); if (!box) return;
  try {
    const l = (await (await api('/api/years')).json()).years;
    box.innerHTML = l.length ? l.map(b => `<div class="bk-item"><span><b>${esc(b.year || '?')}</b> <span class="mut">· ${b.students} élève(s) · archivée le ${new Date(b.modified).toLocaleDateString('fr-FR')}</span></span><button class="btn sec" data-a="archopen" data-n="${esc(b.name)}" data-y="${esc(b.year || '')}">👁 Consulter</button></div>`).join('') : 'Aucune année archivée pour le moment.';
  } catch (e) { box.textContent = 'Impossible de lister les archives : ' + e.message }
}
async function openArchive(name, label) {
  try {
    await flush();
    const r = await api('/api/years/read', { method: 'POST', body: JSON.stringify({ name }) });
    const d = migrate(await r.json()); validateState(d);
    if (!ARCH) LIVE = { S, UI: Object.assign({}, UI), REV, BASE };
    ARCH = { name, label: label || d.cfg.year }; S = d; BASE = clone(S);
    UI.tab = 'home'; UI.cls = S.cfg.classes[0] || ''; UI.grp = ''; draw(); scrollTo(0, 0);
  } catch (e) { toast('Archive illisible : ' + (e.message || e), 'err') }
}
function exitArchive() {
  if (!ARCH || !LIVE) return;
  S = LIVE.S; REV = LIVE.REV; BASE = LIVE.BASE; Object.assign(UI, LIVE.UI, { tab: 'cfg' }); ARCH = null; LIVE = null; draw();
}
/** Classe d'accueil d'un élève qui réussit : exception définie dans les Paramètres, sinon classe suivante dans l'ordre de la liste ; '' = quitte l'établissement. */
function nextClass(c) {
  const N = S.cfg.next || {};
  if (Object.prototype.hasOwnProperty.call(N, c)) return N[c];
  const i = S.cfg.classes.indexOf(c);
  return i >= 0 && i < S.cfg.classes.length - 1 ? S.cfg.classes[i + 1] : '';
}
async function newYear() {
  const v = await confirmBox(`<h3 style="margin-top:0">Clôturer l’année ${esc(S.cfg.year)}</h3><p class="mut">Une copie complète de l’année en cours (élèves, notes, appréciations, bulletins) est rangée dans les archives. Les classes, matières, coefficients, enseignants, signatures et réglages sont conservés pour la nouvelle année.</p>
    <label class="f">Nouvelle année scolaire<input id="nyy" value="${esc(nextYear(S.cfg.year))}"></label>
    <label style="display:flex;gap:6px;align-items:center;margin-top:8px"><input type="checkbox" id="nyk" checked> Garder la liste des élèves (sans leurs notes) : statut « Nouveau » s’ils ont réussi (moyenne annuelle ≥ seuil de réussite), « Ancien » s’ils ont échoué</label>
    <label style="display:flex;gap:6px;align-items:center;margin-top:8px"><input type="checkbox" id="nyp" checked> Faire passer en classe supérieure ceux qui ont réussi ; les redoublants restent dans leur classe</label>
    <p class="mut" style="margin:6px 0 0">Passages : ${S.cfg.classes.map(c => esc(c) + ' → ' + (nextClass(c) ? esc(nextClass(c)) : '<i>quitte l’établissement</i>')).join(' · ')}.<br>L’ordre vient de la liste des classes dans les Paramètres ; vous pouvez le corriger dans « Passage en classe supérieure ».</p>
    <p class="mut">Les élèves sans moyenne gardent leur statut actuel. Vous pourrez ensuite changer la classe de chaque élève (passage en classe supérieure) ou en supprimer dans l’onglet Élèves.</p>`, 'Clôturer et démarrer', o => ({ year: o.querySelector('#nyy').value.trim(), keep: o.querySelector('#nyk').checked, promo: o.querySelector('#nyp').checked }));
  if (!v) return;
  if (!v.year) { toast('Indiquez la nouvelle année scolaire', 'warn'); return }
  if (v.year === S.cfg.year && !confirm('La nouvelle année porte le même nom que l’année actuelle. Continuer ?')) return;
  try {
    await flush();
    const j = await (await api('/api/years/archive', { method: 'POST', body: JSON.stringify({ year: S.cfg.year }) })).json();
    const old = S.cfg.year;
    S.cfg.year = v.year;
    const E = perExams(), statut = s => { const m = wAvg(s, E); return m == null ? (s.statut || '') : m >= S.cfg.pass ? 'Nouveau' : 'Ancien' };
    let moved = 0, stayed = 0, left = 0;
    const carried = [];
    if (v.keep) S.students.forEach(s => {
      const st = statut(s); let cl = s.classe;
      if (v.promo && st === 'Nouveau') { cl = nextClass(s.classe); if (!cl) { left++; return } if (cl !== s.classe) moved++ } else if (st === 'Ancien') stayed++;
      if (cl && !S.cfg.classes.includes(cl)) S.cfg.classes.push(cl);
      carried.push({ id: s.id, matricule: s.matricule, nom: s.nom, classe: cl, sexe: s.sexe || '', statut: st, marks: {}, ap: {}, det: {}, bc: {} });
    });
    S.students = carried;
    S.log = []; S.cur = S.exams[0].id;
    logit('Nouvelle année scolaire ' + v.year + ' (archive de ' + old + ')'); save(); draw();
    toast('Année ' + old + ' archivée. Nouvelle année ' + v.year + (v.keep ? ' : ' + moved + ' élève(s) passé(s) en classe supérieure, ' + stayed + ' redoublant(s)' + (left ? ', ' + left + ' sortant(s) retiré(s) de la liste (conservés dans l’archive)' : '') : ''), 'good');
  } catch (e) { toast('Clôture impossible : ' + (e.message || e), 'err') }
}
/** Retrouve un élève dans l'année en cours et dans toutes les archives : moyennes et rangs de chaque période, moyenne annuelle. */
async function history() {
  const q = norm(($('#hsearch') || {}).value || ''), out = $('#hres'); if (!q || !out) return;
  out.textContent = 'Recherche…';
  try {
    const sets = [{ d: ARCH && LIVE ? LIVE.S : S, label: ((ARCH && LIVE ? LIVE.S : S).cfg.year || '') + ' (en cours)' }];
    for (const y of (await (await api('/api/years')).json()).years) {
      const d = migrate(await (await api('/api/years/read', { method: 'POST', body: JSON.stringify({ name: y.name }) })).json()); sets.push({ d, label: (d.cfg.year || y.year || '?') + ' (archive)' });
    }
    const keep = S, rows = [];
    try {
      sets.forEach(({ d, label }) => {
        S = d; validateState(S);
        const E = perExams();
        d.students.filter(s => norm(s.nom).includes(q)).forEach(s => {
          const per = E.map((e, i) => {
            const a = avg(s, e.id); if (a == null) return '';
            const R = ranked(s.classe, e.id), me = R.find(z => z.s === s), n = R.filter(z => z.a != null).length;
            return `${perLabel(e, i)} ${f(a)} (${me && me.r ? me.r : '–'}/${n})`;
          }).filter(Boolean).join(' · ');
          const m = wAvg(s, E), all = inCls(s.classe).map(z => wAvg(z, E)).filter(z => z != null);
          rows.push([label, s.nom, s.classe, per || '–', m == null ? '–' : f(m) + ' (' + rk1(all, m) + '/' + all.length + ')', m == null ? '' : annDecision(m)]);
        });
      });
    } finally { S = keep }
    out.innerHTML = rows.length ? tb(['Année', 'Élève', 'Classe', 'Périodes : moyenne (rang/effectif)', 'Moyenne annuelle (rang)', 'Décision'], rows.map(r => r.map(esc)), 'rows') : 'Aucun élève trouvé.';
  } catch (e) { out.textContent = 'Recherche impossible : ' + (e.message || e) }
}
/** Importe les matières, coefficients (et catégories / professeurs) par classe depuis un fichier en liste ou en tableau. */
async function importSubjects(file) {
  if (!file) return;
  try {
    const r = await api('/api/import', { method: 'POST', headers: { 'X-Filename': encodeURIComponent(file.name) }, body: file });
    const rows = (await r.json()).rows || [];
    let hr = -1, H = [];
    for (let i = 0; i < Math.min(rows.length, 12) && hr < 0; i++) { const h = rows[i].map(norm); if (h.some(x => /^(matieres?|disciplines?)$/.test(x))) { hr = i; H = h } }
    if (hr < 0) { toast('Colonne « Matière » introuvable dans la première ligne du fichier', 'err'); return }
    const col = re => H.findIndex(x => re.test(x)), cM = col(/^(matieres?|disciplines?)$/), cC = col(/^(classe|classes|class|niveau)$/), cK = col(/^(coef|coefs|coefficient|coefficients|coeff)$/),
      cG = col(/^(categorie|categories|groupe|type)$/), cP = col(/^(professeur|enseignant|prof|nom du professeur|nom de l enseignant)$/), cT = col(/^(titulaire|professeur principal|prof principal|titulaire de classe)$/);
    const out = {}, tch = {}, tit = {}; let n = 0, bad = 0;
    const add = (cl, m, k, cat, pr) => {
      if (!cl || !m) return;
      const v = num(String(k ?? '').replace(',', '.').trim());
      if (k !== undefined && String(k).trim() !== '' && v == null) bad++;
      if (v === 0 || (v == null && String(k ?? '').trim() === '' && cK < 0 && cC < 0)) return; // tableau : case vide = non enseignée
      const L = out[cl] = out[cl] || [];
      if (L.some(z => norm(z.n) === norm(m))) return;
      L.push({ n: m, c: v != null && v > 0 ? v : 1, cat: cat || '' }); if (pr) tch[cl + '|' + m] = pr; n++;
    };
    if (cC >= 0) {
      let cur = '';
      rows.slice(hr + 1).forEach(rw => { const cl = String(rw[cC] ?? '').trim() || cur; cur = cl; if (cT >= 0 && cl && String(rw[cT] ?? '').trim()) tit[cl] = String(rw[cT]).trim(); add(cl, String(rw[cM] ?? '').trim(), cK >= 0 ? rw[cK] : '', cG >= 0 ? String(rw[cG] ?? '').trim() : '', cP >= 0 ? String(rw[cP] ?? '').trim() : '') });
    } else {
      const skip = new Set([cM, cG, cP, cT]), cols = rows[hr].map((x, i) => [String(x ?? '').trim(), i]).filter(([x, i]) => x && !skip.has(i));
      if (!cols.length) { toast('Ajoutez une colonne « Classe », ou une colonne par classe contenant les coefficients', 'err'); return }
      rows.slice(hr + 1).forEach(rw => { const m = String(rw[cM] ?? '').trim(); cols.forEach(([cl, i]) => add(cl, m, rw[i] ?? '', cG >= 0 ? String(rw[cG] ?? '').trim() : '', cP >= 0 ? String(rw[cP] ?? '').trim() : '')) });
    }
    const names = Object.keys(out).filter(c => out[c].length);
    if (!names.length) { toast('Aucune matière trouvée dans le fichier', 'warn'); return }
    const pv = names.map(c => `<tr><td class="b">${esc(c)}${S.cfg.classes.includes(c) ? '' : ' <small>(nouvelle classe)</small>'}</td><td>${out[c].map(m => esc(m.n) + ' (' + m.c + ')').join(', ')}${tit[c] ? '<br><small>Titulaire : ' + esc(tit[c]) + '</small>' : ''}</td></tr>`).join('');
    if (!await confirmBox(`<h3 style="margin-top:0">Aperçu de l’import</h3><p class="mut">${n} matière(s) pour ${names.length} classe(s). Les classes ci-dessous verront leur liste de matières remplacée.${bad ? ' ' + bad + ' coefficient(s) illisible(s) seront mis à 1.' : ''}</p><div class="scroll" style="max-height:50vh"><table class="rows"><thead><tr><th>Classe</th><th>Matières (coefficient)</th></tr></thead><tbody>${pv}</tbody></table></div>`, 'Importer')) return;
    snap('import des matières');
    S.cfg.cs = S.cfg.cs || {}; S.cfg.teachers = S.cfg.teachers || {}; S.cfg.tit = S.cfg.tit || {}; Object.assign(S.cfg.tit, tit);
    names.forEach(c => {
      if (!S.cfg.classes.includes(c)) S.cfg.classes.push(c);
      S.cfg.cs[c] = out[c];
      out[c].forEach(m => { if (m.cat && !(S.cfg.categories || []).some(k => k.name === m.cat)) (S.cfg.categories = S.cfg.categories || []).push({ name: m.cat, kind: 'normal' }) });
    });
    Object.assign(S.cfg.teachers, tch);
    logit('Import des matières : ' + names.length + ' classe(s)'); save(); draw();
    toast(n + ' matière(s) importée(s) pour ' + names.length + ' classe(s)' + (bad ? ' · ' + bad + ' coefficient(s) illisible(s) mis à 1' : ''), bad ? 'warn' : 'good', { label: '↩ Annuler', fn: undo });
  } catch (e) { toast('Import impossible : ' + (e.message || e), 'err') }
}
async function importFile(file) {
  if (!file) return;
  try {
    const r = await api('/api/import', { method: 'POST', headers: { 'X-Filename': encodeURIComponent(file.name) }, body: file });
    const rows = (await r.json()).rows;
    if (rows.length < 2) { toast('Fichier vide ou sans élève', 'warn'); return }
    let hr = -1, nc = null;
    for (let r0 = 0; r0 < Math.min(rows.length, 12) && !nc; r0++) { nc = findNameCols(rows[r0].map(norm)); if (nc) hr = r0 }
    if (!nc) { toast('Colonne des noms introuvable : nommez-la « Nom et prénoms » (ou deux colonnes « Nom » et « Prénom »)', 'err'); return }
    const head = rows[hr].map(norm), cc = head.findIndex(h => h === 'classe' || h === 'class'), defCls = ($('#ic') && $('#ic').value) || UI.cls || S.cfg.classes[0] || 'Classe 1';
    const ex = curExam(), p = ex.p, val = v => String(v ?? '').replace(',', '.').trim();
    let n = 0, cells = 0, created = 0, bad = 0; snap('import du fichier');
    const outOf = v => { const x = num(v); return v !== '' && x != null && (x < 0 || x > S.cfg.max) };
    for (const row of rows.slice(hr + 1)) {
      const nom = nameOf(row, nc), c = (cc >= 0 ? String(row[cc] ?? '').trim() : '') || defCls;
      if (!nom || !c || norm(nom) === norm(nameOf(rows[hr], nc))) continue;
      if (!S.cfg.classes.includes(c)) S.cfg.classes.push(c);
      let s = S.students.find(x => x.nom === nom && x.classe === c);
      if (!s) { const id = uid(); s = { id, matricule: matricule(id), nom, classe: c, marks: {}, ap: {}, det: {} }; S.students.push(s); created++ }
      subs(c).forEach(m => {
        if (ex.type === 'blanc') {
          const k = head.indexOf(norm(m.n));
          if (k >= 0 && outOf(val(row[k]))) bad++;
          if (k >= 0 && val(row[k]) !== '') { (s.marks[S.cur] = s.marks[S.cur] || {})[m.n] = val(row[k]); cells++ }
          return;
        }
        const put = (kind, k) => {
          const idx = periodHeaders(m, kind, k).map(h => head.indexOf(h)).find(z => z >= 0);
          if (idx === undefined || val(row[idx]) === '') return;
          if (outOf(val(row[idx]))) bad++;
          s.det = s.det || {};
          const E = (s.det[S.cur] = s.det[S.cur] || {}), D = (E[m.n] = E[m.n] || { i: [], d: [], c: '' });
          if (kind === 'c') D.c = val(row[idx]);
          else { D[kind] = D[kind] || []; while (D[kind].length < k) D[kind].push(''); D[kind][k] = val(row[idx]) }
          cells++;
        };
        for (let k = 0; k < p.nbI; k++) put('i', k);
        for (let k = 0; k < p.nbD; k++) put('d', k);
        if (p.compo) put('c', 0);
      });
      n++;
    }
    logit('Import Excel : ' + n + ' ligne(s), ' + cells + ' note(s)'); save(); draw();
    const extra = bad ? ' · ' + bad + ' valeur(s) hors barème (0 à ' + S.cfg.max + ') ignorée(s) dans les calculs' : '';
    if (!n) { UNDO.pop(); toast('Aucune ligne importée', 'warn') }
    else if (!cells && head.length > 3) toast(n + ' élève(s) importé(s), mais aucune note reconnue : vérifiez les noms de colonnes (voir le modèle)', 'warn', { label: '↩ Annuler', fn: undo });
    else toast(created + ' nouveau(x), ' + (n - created) + ' mis à jour, ' + cells + ' note(s)' + extra, bad ? 'warn' : 'good', { label: '↩ Annuler', fn: undo });
  } catch (e) { toast(e.message, 'err') }
}
function setSig(file, key) {
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, 320 / im.width), c = document.createElement('canvas');
      c.width = im.width * k; c.height = im.height * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      S.cfg.sigs = S.cfg.sigs || {}; S.cfg.sigs[key] = c.toDataURL('image/png'); logit('Signature importée : ' + (key === '__dir' ? 'directeur' : key.replace(/^t:/, ''))); save(); draw(); toast('Signature importée', 'good');
    };
    im.onerror = () => toast('Image illisible', 'err');
    im.src = r.result;
  };
  r.readAsDataURL(file);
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

function askNewExam() {
  const names = { blanc: 'Examen blanc n° ', trimestre: 'Trimestre ', semestre: 'Semestre ' };
  const dlg = document.createElement('dialog'); dlg.className = 'dlg';
  dlg.innerHTML = `<form method="dialog"><h3>Nouvel examen</h3><label class="f">Type<select id="nxt"><option value="blanc">Examen blanc</option><option value="trimestre">Trimestre (bulletin)</option><option value="semestre">Semestre (bulletin)</option></select></label><label class="f" style="margin-top:10px">Nom<input id="nxn"></label><div class="row end" style="margin:16px 0 0"><button class="btn pri" value="ok" style="order:2">Créer</button><button class="btn sec" value="cancel" formnovalidate>Annuler</button></div></form>`;
  document.body.appendChild(dlg);
  const typeSel = $('#nxt', dlg), nameInp = $('#nxn', dlg); let edited = false;
  const fill = () => { if (!edited) nameInp.value = names[typeSel.value] + (S.exams.filter(e => e.type === typeSel.value).length + 1) };
  typeSel.addEventListener('change', fill); nameInp.addEventListener('input', () => { edited = true }); fill();
  dlg.addEventListener('close', () => {
    if (dlg.returnValue === 'ok') {
      const type = typeSel.value, name = nameInp.value.trim() || names[type] + (S.exams.length + 1), id = 'e' + uid();
      const base = curExam().type !== 'blanc' ? curExam().p : defaultP();
      S.exams.push({ id, name, type, p: Object.assign({}, base) }); S.cur = id; logit('Nouvel examen créé : ' + name); save(); draw(); toast('« ' + name + ' » créé', 'good');
    }
    dlg.remove();
  });
  dlg.showModal(); nameInp.focus();
}

// ============================================================ événements
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.t) { go(d.t); return }
  if (d.edit) { UI.editId = d.edit; if (UI.tab !== 'eleves') UI.tab = 'eleves'; draw(); return }
  if (d.printOne) { printOne(d.printOne); return }
  if (d.bc) { const s = byId(d.sid); if (!s) return; s.bc = s.bc || {}; const B = (s.bc[S.cur] = s.bc[S.cur] || {}); if (d.bc === 'auto') { delete B.trav; delete B.cond } else B[d.bc] = bcVal(s, d.bc) === d.v ? '' : d.v; save(); draw(); return }
  if (d.del) {
    const s = byId(d.del); if (!s || !confirm('Supprimer l’élève « ' + s.nom + ' » et toutes ses notes ?')) return;
    snap('suppression de ' + s.nom); logit('Élève supprimé : ' + s.nom); S.students = S.students.filter(x => x.id !== d.del); save(); draw(); toastUndo('Élève supprimé : ' + s.nom); return;
  }
  if (d.useredit) {
    const u = LAN_USERS.find(x => x.name === d.useredit); if (!u) return;
    $('#un').value = u.name; $('#ur').value = u.role; $('#up').value = '';
    document.querySelectorAll('.uc').forEach(x => { x.checked = (u.classes || []).includes(x.value) });
    document.querySelectorAll('.us').forEach(x => { x.checked = (u.subjects || []).includes(x.value) });
    $('#uh').textContent = 'Modifier le compte « ' + u.name + ' »'; $('#up').focus();
    return;
  }
  if (d.userdel) {
    if (!confirm('Supprimer le compte « ' + d.userdel + ' » ?')) return;
    try { loadLan(await (await api('/api/users/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: d.userdel }) })).json()) } catch (x) { toast(x.message, 'err') }
    return;
  }
  if (d.restore) {
    if (!confirm('Restaurer « ' + d.restore + ' » ? Les données actuelles seront d’abord sauvegardées.')) return;
    try { const r = await api('/api/backups/restore', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: d.restore }) }); S = migrate(await r.json()); REV = +r.headers.get('X-Rev') || REV; BASE = clone(S); UI.unlocked = false; draw(); toast('Sauvegarde restaurée', 'good') }
    catch (x) { toast(x.message, 'err') }
    return;
  }
  switch (d.a) {
    case 'print': print(); break;
    case 'reload': location.reload(); break;
    case 'srv': if (window.AndroidApp) window.AndroidApp.changeServer(); break;
    case 'login':
      try {
        await api('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: $('#lgn').value, password: $('#lgp').value }) });
        UI.login = false; await boot();
      } catch (x) { const el = $('#lge'); if (el) el.textContent = x.message; const pw = $('#lgp'); if (pw) pw.select() }
      break;
    case 'logout':
      try { await flush(); await api('/api/logout', { method: 'POST' }) } catch (x) { /* ignoré */ }
      ME = null; UI.login = true; draw(); break;
    case 'lanon': case 'lanoff':
      try {
        const r = await (await api('/api/lan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: d.a === 'lanon' }) })).json();
        ME.lan = r.enabled; toast(r.enabled ? 'Mode réseau activé' : 'Mode réseau désactivé', 'good');
        setTimeout(() => { draw() }, 1200);
      } catch (x) { toast(x.message, 'err') }
      break;
    case 'useradd':
      try {
        const r = await (await api('/api/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: $('#un').value, role: $('#ur').value, password: $('#up').value, classes: [...document.querySelectorAll('.uc:checked')].map(x => x.value), subjects: [...document.querySelectorAll('.us:checked')].map(x => x.value) }) })).json();
        toast('Compte enregistré', 'good'); loadLan(r);
      } catch (x) { toast(x.message, 'err') }
      break;
    case 'force': conflict = false; REV = null; dirty = true; alertBar('conflict', ''); flush(); break;
    case 'dismissbar': alertBar('', ''); break;
    case 'extpick':
      try { const r = await (await api('/api/pick-dir', { method: 'POST' })).json(); if (r.path) $('#extdir').value = r.path } catch (x) { toast(x.message, 'warn') }
      break;
    case 'extsave':
      try { const r = await (await api('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ externalDir: $('#extdir').value }) })).json(); toast(r.externalDir ? 'Copie externe activée' : 'Copie externe désactivée', 'good'); showExt(r) }
      catch (x) { toast(x.message, 'err') }
      break;
    case 'extnow':
      try { await flush(); const r = await (await api('/api/backups/external', { method: 'POST' })).json(); toast('Copie faite dans ' + r.dir, 'good') } catch (x) { toast(x.message, 'err') }
      break;
    case 'theme': S.ui.theme = isDark() ? 'light' : 'dark'; save(); draw(); break;
    case 'fx': confetti(); break;
    case 'close-profile': UI.editId = ''; draw(); break;
    case 'subquick': UI.subSel = d.subject || ''; draw(); break;
    case 'pdfc': pdfClass(); break;
    case 'pdfg': pdfGeneral(); break;
    case 'addgrp': S.cfg.groups = S.cfg.groups || []; S.cfg.groups.push({ id: 'g-' + uid(), name: 'Classement ' + (S.cfg.groups.length + 1), classes: [] }); save(); draw(); break;
    case 'delgrp': { const g = S.cfg.groups[+d.i]; if (g && confirm('Supprimer le classement « ' + g.name + ' » ?')) { snap('suppression classement'); S.cfg.groups.splice(+d.i, 1); if (UI.grp === g.id) UI.grp = ''; save(); draw() } break }
    case 'subtpl': subTemplate(); break;
    case 'newyear': newYear(); break;
    case 'archopen': openArchive(d.n, d.y); break;
    case 'archexit': exitArchive(); break;
    case 'hist': history(); break;
    case 'pdfd': pdfDoc(); break;
    case 'dlrx': dlTable('xlsx', clsRows(), 'classement-' + UI.cls.replace(/\s+/g, '-')); break;
    case 'dlrc': dlTable('csv', clsRows(), 'classement-' + UI.cls.replace(/\s+/g, '-')); break;
    case 'dlx': dlTable('xlsx', genRows(), 'classement-general' + genSlug()); break;
    case 'dlc': dlTable('csv', genRows(), 'classement-general' + genSlug()); break;
    case 'dldx': dlTable('xlsx', docRows(), UI.docT + '-' + UI.cls.replace(/\s+/g, '-')); break;
    case 'dldc': dlTable('csv', docRows(), UI.docT + '-' + UI.cls.replace(/\s+/g, '-')); break;
    case 'dlb': dlBul(); break;
    case 'tplx': dlTable('xlsx', templateRows(), 'modele-import'); break;
    case 'tplc': dlTable('csv', templateRows(), 'modele-import'); break;
    case 'newex': askNewExam(); break;
    case 'delex': {
      if (S.exams.length < 2) { toast('Il faut garder au moins un examen', 'warn'); break }
      const ex = curExam();
      const nn = S.students.filter(z => (z.marks[ex.id] && Object.keys(z.marks[ex.id]).length) || (z.det && z.det[ex.id])).length;
      if (!confirm('Supprimer « ' + ex.name + ' » et les notes de ' + nn + ' élève(s) pour cet examen ?')) break;
      snap('suppression de l’examen ' + ex.name); logit('Examen supprimé : ' + ex.name);
      S.students.forEach(s => { delete s.marks[ex.id]; delete s.ap[ex.id] });
      S.exams = S.exams.filter(x => x.id !== ex.id); S.cur = S.exams[0].id; save(); draw(); toastUndo('Examen supprimé : ' + ex.name); break;
    }
    case 'add': {
      const n = $('#nn').value.trim(); if (!n) { $('#nn').focus(); break }
      const id = uid(); logit('Élève ajouté : ' + n);
      S.students.push({ id, matricule: matricule(id), nom: n, classe: $('#nc').value, marks: {}, ap: {}, det: {} }); save(); draw();
      toast(n + ' ajouté(e)', 'good'); $('#nn').focus(); break;
    }
    case 'imp': {
      let n = 0; snap('import de liste');
      parsePasted($('#imp').value).forEach(({ p, c0 }) => {
        const c = c0 || ($('#ic') && $('#ic').value) || S.cfg.classes[0] || 'Classe 1';
        if (p && c && !S.students.some(z => z.nom === p && z.classe === c)) { if (!S.cfg.classes.includes(c)) S.cfg.classes.push(c); const id = uid(); S.students.push({ id, matricule: matricule(id), nom: p, classe: c, marks: {}, ap: {}, det: {} }); n++ }
      });
      logit('Import de liste d’élèves'); save(); draw(); if (n) toastUndo(n + ' élève(s) importé(s)'); else { UNDO.pop(); toast('Aucun nouvel élève (déjà présents ou lignes vides)', 'warn') } break;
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
    case 'rmsig': if (S.cfg.sigs) { delete S.cfg.sigs[d.cl]; save(); draw() } break;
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
  if (t.dataset.bcin) { const s = byId(t.dataset.sid); if (!s) return; s.bc = s.bc || {}; (s.bc[S.cur] = s.bc[S.cur] || {})[t.dataset.bcin] = t.value; save(); return }
  if (t.dataset.pf) {
    const s = byId(UI.editId); if (!s) return;
    s[t.dataset.pf] = t.value; if (t.dataset.pf !== 'matricule') logit('Fiche élève modifiée : ' + s.nom); save(); return;
  }
  if (t.dataset.ap) {
    const s = byId(t.dataset.ap); if (!s) return;
    ((s.ap[S.cur] = s.ap[S.cur] || {}))[t.dataset.aps] = t.value;
    logit('Appréciation ' + s.nom + ' – ' + t.dataset.aps + ' : ' + t.value.slice(0, 30)); save(); return;
  }
  if (t.dataset.pk) {
    const s = byId(t.dataset.pid); if (!s) return;
    const n = UI.noteSub, pk = t.dataset.pk, pi = +t.dataset.pi, v = t.value.replace(',', '.').trim();
    s.det = s.det || {}; const E = (s.det[S.cur] = s.det[S.cur] || {}), D = (E[n] = E[n] || { i: [], d: [], c: '' });
    if (pk === 'c') D.c = v; else { D[pk] = D[pk] || []; while (D[pk].length < pi) D[pk].push(''); D[pk][pi] = v }
    logit('Note ' + s.nom + ' – ' + n + ' (' + pk + (pi + 1) + ') : ' + v);
    const x = num(v), out = x != null && (x < 0 || x > S.cfg.max), P = periodParts(s, n);
    t.className = 'n ' + (out ? 'bad' : gradeClass(okNote(v)));
    $('#cl' + CSS.escape(s.id)).textContent = f(P.cl); $('#mm' + CSS.escape(s.id)).textContent = f(P.mat); $('#mg' + CSS.escape(s.id)).textContent = f(avg(s));
    const L = inCls(UI.cls), sb = subs(UI.cls);
    $('#cmp').textContent = L.reduce((c, z) => c + sb.filter(y => filled(z, y.n)).length, 0) + '/' + L.length * sb.length + ' matières renseignées';
    save(); return;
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
    $('#cmp').textContent = L.reduce((c, x) => c + sb.filter(y => filled(x, y.n)).length, 0) + '/' + L.length * sb.length + ' notes saisies';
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
  if (d.grn !== undefined) { const g = S.cfg.groups[+d.grn]; if (g && t.value.trim()) { g.name = t.value.trim(); save() } return }
  if (d.grc !== undefined) { const g = S.cfg.groups[+d.grc]; if (g) { g.classes = t.checked ? [...new Set([...g.classes, t.value])] : g.classes.filter(x => x !== t.value); save() } return }
  if (d.a === 'grp') { UI.grp = t.value; draw(); return }
  if (t.id === 'subimp') { const fl = t.files[0]; t.value = ''; importSubjects(fl); return }
  if (d.a === 'nsub') { UI.noteSub = t.value; draw(); return }
  if (d.a === 'doc') { UI.docT = t.value; draw(); return }
  if (d.a === 'exam') { S.cur = t.value; save(); draw(); return }
  if (t.id === 'xl') { await importFile(t.files[0]); t.value = ''; return }
  if (t.id === 'lg') { setLogo(t.files[0]); return }
  if (t.dataset.sig) { setSig(t.files[0], t.dataset.sig); return }
  if (t.id === 'bkf') {
    const r = new FileReader();
    r.onload = () => { try { loadBackupObject(JSON.parse(r.result), 'Sauvegarde restaurée') } catch (x) { toast('Fichier illisible', 'err') } };
    r.readAsText(t.files[0]); return;
  }
  if (d.xk) {
    const ex = curExam(), key = d.xk;
    if (key === 'type') { ex.type = t.value; normExam(ex) }
    else if (key === 'compo') ex.p.compo = t.value === '1';
    else { const v = num(t.value.replace(',', '.')); if (v != null && v >= 0) ex.p[key] = key === 'nbI' || key === 'nbD' ? Math.min(10, Math.round(v)) : v }
    logit('Paramètre modifié : ' + key); save(); draw(); toast('Paramètre enregistré', 'good'); return;
  }
  const k = d.k; if (!k) return;
  const c = S.cfg, parseCoef = (v) => num((v || '').replace(',', '.')) || 1;
  if (k === 'subjects') c.subjects = lines(t.value).map(l => { const [n, v, cat] = l.split(/[;\t:]/); return { n: n.trim(), c: parseCoef(v), cat: (cat || '').trim() } }).filter(x => x.n);
  else if (k === 'cs') { c.cs = {}; lines(t.value).forEach(l => { const p = l.split('|').map(x => x.trim()); if (p.length > 1) c.cs[p[0]] = p.slice(1).map(q => { const [n, v, cat] = q.split(';'); return { n: n.trim(), c: parseCoef(v), cat: (cat || '').trim() } }).filter(x => x.n) }) }
  else if (k === 'groups') { const seen = new Set(); c.groups = lines(t.value).map(l => { const [n, cl] = l.split('|'); const name = (n || '').trim(); let id = 'g-' + norm(name).replace(/ /g, '-'); while (seen.has(id)) id += '-'; seen.add(id); return { id, name, classes: (cl || '').split(/[;,]/).map(x => x.trim()).filter(Boolean) } }).filter(g => g.name && g.classes.length); if (UI.grp && !c.groups.some(g => g.id === UI.grp)) UI.grp = '' }
  else if (k === 'next') { c.next = {}; lines(t.value).forEach(l => { const i = l.indexOf('>'); if (i > 0) c.next[l.slice(0, i).trim()] = l.slice(i + 1).trim() }) }
  else if (k === 'dec') c.dec = lines(t.value).map(l => { const [n, m] = l.split(';'); return { l: (n || '').trim(), min: num((m || '').replace(',', '.')) || 0 } }).filter(r => r.l)
  else if (k === 'autoOn') { c.auto = c.auto || {}; c.auto.on = t.value === '1' }
  else if (k === 'autoTrav' || k === 'autoCond') { c.auto = c.auto || {}; c.auto[k === 'autoTrav' ? 'trav' : 'cond'] = lines(t.value).map(l => { const [n, m] = l.split(';'); return { l: (n || '').trim(), min: num((m || '').replace(',', '.')) || 0 } }).filter(r => r.l) }
  else if (k === 'categories') c.categories = parseCats(t.value);
  else if (k === 'classes') c.classes = lines(t.value);
  else if (k === 'mentions') c.mentions = lines(t.value).map(l => { const [m, n] = l.split(';'); return { min: num((m || '').replace(',', '.')) || 0, l: (n || '').trim() } });
  else if (k === 'teachers') { c.teachers = {}; lines(t.value).forEach(l => { const p = l.split('|').map(x => x.trim()); if (p.length > 2) c.teachers[p[0] + '|' + p[1]] = p[2] }) }
  else if (k === 'tit') { c.tit = {}; lines(t.value).forEach(l => { const p = l.split('|').map(x => x.trim()); if (p.length > 1) c.tit[p[0]] = p[1] }) }
  else if (k === 'max' || k === 'pass') c[k] = num(t.value.replace(',', '.')) || c[k];
  else if (k === 'exam') curExam().name = t.value.trim() || curExam().name;
  else c[k] = t.value;
  logit('Paramètre modifié : ' + k); save(); draw(); toast('Paramètre enregistré', 'good');
});

// ============================================================ contrôle de validité au chargement
/** Répare les incohérences (identifiants en double, élèves sans nom, classes manquantes) et retourne la liste des corrections. */
function validateState(st) {
  const fix = [], ids = new Set(), mats = new Set();
  const before = st.students.length;
  st.students = st.students.filter(z => z && String(z.nom || '').trim());
  if (st.students.length < before) fix.push((before - st.students.length) + ' ligne(s) sans nom supprimée(s)');
  let dupId = 0, dupMat = 0, cls = 0;
  st.students.forEach(z => {
    z.nom = String(z.nom).trim(); z.marks = z.marks || {}; z.ap = z.ap || {}; z.det = z.det || {};
    if (!z.id || ids.has(z.id)) { z.id = uid(); dupId++ }
    ids.add(z.id);
    if (!z.matricule || mats.has(z.matricule)) { if (z.matricule) dupMat++; z.matricule = matricule(z.id) }
    mats.add(z.matricule);
    if (!z.classe) z.classe = st.cfg.classes[0] || 'Classe 1';
    if (!st.cfg.classes.includes(z.classe)) { st.cfg.classes.push(z.classe); cls++ }
  });
  if (dupId) fix.push(dupId + ' identifiant(s) en double corrigé(s)');
  if (dupMat) fix.push(dupMat + ' matricule(s) en double corrigé(s)');
  if (cls) fix.push(cls + ' classe(s) manquante(s) recréée(s)');
  return fix;
}

// ============================================================ démarrage
async function boot() {
  S = defaultState(); BASE = clone(S); applyTheme();
  let recovered = null;
  try {
    ME = await (await fetch('/api/whoami')).json();
    if (ME.lan && !ME.role) { UI.login = true; draw(); return }
    const r = await fetch('/api/state', { headers: { 'X-App': 'examens' } });
    if (r.status === 401) { UI.login = true; draw(); return }
    REV = +r.headers.get('X-Rev') || null; recovered = r.headers.get('X-Recovered');
    if (r.status === 200) {
      const j = await r.json();
      // Ancien format : sauvegarde de sécurité avant la migration.
      if (j && j.v !== 2 && j.cfg) { try { await api('/api/backups/create', { method: 'POST' }) } catch (e) { /* ignoré */ } }
      S = migrate(j); BASE = clone(S);
      const fx = validateState(S);
      if (fx.length) { save(); setTimeout(() => toast('Contrôle des données : ' + fx.join(', '), 'warn'), 600) }
    }
    else if (r.status === 204) {
      // Première ouverture : on récupère d'éventuelles données de l'ancienne version (navigateur).
      try { const old = JSON.parse(localStorage.getItem('examens-blancs-v1')); if (old && old.cfg) { S = migrate(old); save(); toast('Anciennes données reprises', 'good') } } catch (e) { /* aucune */ }
    } else throw new Error('Erreur ' + r.status);
  } catch (e) {
    UI.serverDown = 'Impossible de joindre le serveur local (' + e.message + '). Relancez l’application Examens Blancs.';
  }
  draw();
  if (recovered) alertBar('rec', recovered === 'aucune'
    ? '⚠ Le fichier de données était abîmé et aucune sauvegarde valide n’a été trouvée : l’application démarre à vide. Le fichier abîmé est conservé dans le dossier des sauvegardes (« corrompu-… »). <button class="btn sec" data-a="dismissbar">OK</button>'
    : '⚠ Le fichier de données était abîmé : il a été <b>réparé automatiquement</b> à partir de la sauvegarde « ' + esc(recovered) + ' ». Les dernières modifications avant l’incident ont pu être perdues. <button class="btn sec" data-a="dismissbar">OK</button>', 'warn');
}
boot();

document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target.tagName || ''))) { e.preventDefault(); undo() }
});

document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'lgp') { const b = document.querySelector('[data-a=login]'); if (b) b.click() } });
