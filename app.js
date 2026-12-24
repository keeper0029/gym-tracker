/* Gym tracker v1 — plain JS, data in localStorage on the phone. */
(() => {
'use strict';

// ---------- storage ----------
const KEY = 'gymtracker.v1';
const CATS = ['Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Core', 'Cardio'];
const KINDS = { weighted: 'Weighted', bodyweight: 'Bodyweight', assisted: 'Assisted', timed: 'Timed', cardio: 'Cardio' };
const EFFORT = ['Easy', 'OK', 'Hard', 'Very hard', 'All out'];
const IDLE_MS = 2 * 60 * 60 * 1000;
const LB_PER_KG = 2.20462, KM_PER_MI = 1.60934;

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function freshDb() {
  return {
    v: 1,
    exercises: window.STARTER_EXERCISES.map(([name, kind, cat, fav], i) =>
      ({ id: 'x' + i, name, kind, cat, fav: !!fav, hidden: false, order: i })),
    sessions: [], sets: [], cardio: [],
    settings: { wUnit: 'lb', dUnit: 'mi', step: 5, week: 'rolling' },
    lastExport: 0, created: Date.now(),
  };
}
// Saved workouts came after the first version: older data and older backups get the ready-made days once
function addPlans(d) {
  if (!Array.isArray(d.plans)) {
    const idOf = name => 'x' + window.STARTER_EXERCISES.findIndex(e => e[0] === name);
    d.plans = window.STARTER_WORKOUTS.map(([name, list], i) => ({ id: 'p' + i, name, ex: list.map(idOf).filter(id => d.exercises.some(e => e.id === id)) }));
  }
  return d;
}
function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && d.v === 1) return addPlans(d); } catch (e) {}
  return addPlans(freshDb());
}
let db = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { toast('Could not save! Export a backup now.'); }
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// ---------- helpers ----------
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ex = id => db.exercises.find(e => e.id === id);
const dayKey = t => { const d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
const sameDay = (a, b) => dayKey(a) === dayKey(b);
const round = (n, p = 1) => Math.round(n / p) * p;
const wUnit = () => db.settings.wUnit;
const toDispW = lb => wUnit() === 'kg' ? lb / LB_PER_KG : lb;
const fromDispW = v => wUnit() === 'kg' ? v * LB_PER_KG : v;
const fmtW = lb => { const v = toDispW(lb); return (Math.round(v * 10) / 10) + ' ' + wUnit(); };
const toDispD = mi => db.settings.dUnit === 'km' ? mi * KM_PER_MI : mi;
const fromDispD = v => db.settings.dUnit === 'km' ? v / KM_PER_MI : v;
const fmtD = mi => (Math.round(toDispD(mi) * 100) / 100) + ' ' + db.settings.dUnit;
const fmtTime = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
const fmtDate = t => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const fmtDateLong = t => new Date(t).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

function fmtSet(s) {
  const e = ex(s.eid); const k = e ? e.kind : 'weighted';
  if (k === 'timed') return fmtTime(s.t);
  if (k === 'bodyweight') return (s.w ? 'BW+' + fmtW(s.w) : 'BW') + ' × ' + s.r;
  if (k === 'assisted') return 'Assist ' + fmtW(s.w) + ' × ' + s.r;
  return fmtW(s.w) + ' × ' + s.r;
}
function fmtCardio(c) {
  const p = [fmtTime(c.dur).replace(/:00$/, '') + ' min'];
  if (c.dist) p.push(fmtD(c.dist));
  if (c.ahr) p.push('avg ' + c.ahr + ' bpm');
  if (c.mhr) p.push('max ' + c.mhr + ' bpm');
  if (c.cal) p.push(c.cal + ' cal');
  return p.join(' · ');
}

let toastTimer;
function toast(msg) {
  let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

// ---------- sessions ----------
const activeSession = () => db.sessions.find(s => !s.end);
function lastActivity(s) {
  let t = Math.max(s.start, s.resumed || 0);   // resuming counts, or an old workout would end again at once
  for (const x of db.sets) if (x.sid === s.id && x.at > t) t = x.at;
  for (const x of db.cardio) if (x.sid === s.id && x.at > t) t = x.at;
  return t;
}
function autoFinish() {
  const s = activeSession();
  if (s && Date.now() - lastActivity(s) > IDLE_MS) { s.end = lastActivity(s); s.auto = true; save(); }
}
// Minutes trained. Time between finishing and resuming is left out.
const sessionMins = s => Math.max(1, Math.round(((s.end || Date.now()) - s.start - (s.paused || 0)) / 60000));
function resumeSession(s) {
  const now = Date.now();
  s.paused = (s.paused || 0) + (now - s.end); s.resumed = now; s.end = null; delete s.auto; delete db.next; save();
  st.cat = currentPlan() ? 'Plan' : 'Favorites';
}
// The workout the recap shows. Kept by id, so it still opens if the workout has already ended.
const recapSession = () => db.sessions.find(s => s.id === st.sid) || activeSession();
function ensureSession() {
  let s = activeSession();
  if (!s) {
    const p = currentPlan();
    s = { id: uid(), start: Date.now(), end: null }; if (p) s.plan = { id: p.id, name: p.name };
    delete db.next; db.sessions.push(s);
  }
  return s;
}
// The saved workout in use. Before the first set the choice waits in db.next (for today only);
// after that it belongs to the running workout, so finishing goes back to Freestyle (no saved workout).
function currentPlan() {
  const s = activeSession(), c = s ? s.plan : db.next && sameDay(db.next.at, Date.now()) ? db.next : null;
  return (c && db.plans.find(p => p.id === c.id)) || null;
}
function choosePlan(p) {
  const s = activeSession();
  if (s) { if (p) s.plan = { id: p.id, name: p.name }; else delete s.plan; }
  else if (p) db.next = { id: p.id, name: p.name, at: Date.now() };
  else delete db.next;
  save();
}
const planExercises = p => p.ex.map(ex).filter(e => e && !e.hidden);
function resumableSession() {
  if (activeSession()) return null;
  const ended = db.sessions.filter(s => s.end).sort((a, b) => b.end - a.end)[0];
  return ended && sameDay(ended.start, Date.now()) ? ended : null;
}
const setsOf = (sid, eid) => db.sets.filter(s => s.sid === sid && (!eid || s.eid === eid)).sort((a, b) => a.at - b.at);
const cardioOf = sid => db.cardio.filter(c => c.sid === sid).sort((a, b) => a.at - b.at);

// Estimated one-rep max (Epley formula): the most you could likely lift once, from a set of several reps
const estMax = s => s.r > 1 ? s.w * (1 + s.r / 30) : s.w;
// Bodyweight sets with added weight, as the number of plain reps that would be about as hard. A plain set keeps
// its own reps. Body weight isn't logged yet, so 170 lb stands in for it; use the real one once it is.
const BODY_LB = 170;
const plainReps = s => s.w ? 30 * ((1 + s.w / BODY_LB) * (1 + s.r / 30) - 1) : s.r;
// What records and graphs go by, in stored units
function score(s, kind) {
  return { timed: s.t, bodyweight: plainReps(s), assisted: s.w }[kind] ?? estMax(s);
}
// Higher is better, so assisted is turned around. Reps break ties.
const metric = (s, kind) => (kind === 'assisted' ? -1 : 1) * score(s, kind) + (s.r || 0) / 1000;
function metricLabel(kind) {
  return { timed: 'Longest hold', bodyweight: 'Most reps', assisted: 'Least assist', weighted: 'Estimated max', cardio: 'Longest' }[kind];
}
const fmtMax = s => Math.round(toDispW(estMax(s))) + ' ' + wUnit();
const heaviest = sets => sets.reduce((b, s) => !b || s.w > b.w || (s.w === b.w && s.r > b.r) ? s : b, null);
// A record is a better score, or more weight than ever before (a heavy single can score below a lighter set of ten)
function isRecord(sets, before, kind) {
  if (!sets.length || !before.length) return false;
  return metric(bestSet(sets, kind), kind) > metric(bestSet(before, kind), kind)
    || (kind === 'weighted' || kind === 'bodyweight') && heaviest(sets).w > heaviest(before).w;
}
function bestSet(sets, kind) {
  let b = null; for (const s of sets) if (!b || metric(s, kind) > metric(b, kind)) b = s; return b;
}
// ---------- state / router ----------
const st = {
  tab: 'today', screen: 'list', cat: 'Favorites', eid: null, sid: null, from: 'list',
  w: 0, r: 8, t: 30, cfield: 'dur', cvals: null,
  effort: null, histMonth: null, histDay: null, histEdit: false,
  progAll: false, gRange: '3M', gFilter: 'best', editId: null,
};
const app = document.getElementById('app');

function go(patch) { if (peek?.ready) endPeek(); Object.assign(st, patch); render(); }

// Screen depth for transitions: deeper = slides in from the right
const DEPTH = { list: 0, workout: 1, settings: 1, graph: 1, day: 1, log: 2, recap: 2, pickfav: 2, edit: 3, plans: 1, planedit: 2, addpick: 2, fixset: 3 };
let lastView = null, lastKey = '';
let peek = null;           // a swipe back in progress: the old screen lies on top of the one it goes back to
const scrollPos = {};      // where each screen was scrolled to, so going back lands in the same place
function render() {
  if (peek?.ready) endPeek();
  autoFinish();
  // The open workout ended by itself (2 hours idle): show its recap instead of an empty screen
  if (st.screen === 'workout' && !activeSession()) { const s = resumableSession(); st.screen = s ? 'recap' : 'list'; if (s) { st.sid = s.id; st.effort = s.effort ?? null; } }
  if (st.screen === 'recap' && !recapSession()) st.screen = 'list';
  if (st.screen === 'day' && !loggedSessions().some(s => sameDay(s.start, st.histDay))) st.screen = 'list';   // its last set was deleted
  if (st.cat === 'Plan' && !currentPlan()) st.cat = 'Favorites';   // that workout ended or was deleted
  let body = '';
  if (st.tab === 'today' && (st.screen === 'pickfav' || (!db.onboarded && st.screen === 'list'))) body = pickFavScreen();
  else if (st.tab === 'today') {
    body = st.screen === 'log' ? logScreen()
      : st.screen === 'fixset' ? fixScreen()
      : st.screen === 'workout' ? workoutScreen()
      : st.screen === 'recap' ? recapScreen()
      : st.screen === 'edit' ? editScreen()
      : st.screen === 'settings' ? settingsScreen()
      : st.screen === 'plans' ? plansScreen()
      : st.screen === 'planedit' ? planEditScreen()
      : todayScreen();
  } else if (st.tab === 'history') body = st.screen === 'day' ? dayScreen() : st.screen === 'fixset' ? fixScreen() : st.screen === 'addpick' ? addPickScreen() : st.screen === 'recap' ? recapScreen() : historyScreen();
  else if (st.tab === 'progress') body = st.screen === 'graph' ? graphScreen() : progressScreen();

  const ic = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const tabs = [
    ['today', ic('<path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/>'), 'Today'],
    ['history', ic('<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'), 'History'],
    ['progress', ic('<path d="M4 18l5-6 4 3 7-9"/><path d="M15 6h5v5"/>'), 'Progress']];
  const chipX = $('.chips')?.scrollLeft;
  const mainY = $('main')?.scrollTop;
  if (lastKey) scrollPos[lastKey] = { y: mainY, x: chipX };
  const html = `<main>${body}</main><div class="dock"><nav class="tabs">${tabs.map(([k, i, l]) =>
    `<button data-tab="${k}" class="${st.tab === k ? 'on' : ''}" aria-label="${l}"${st.tab === k ? ' aria-current="page"' : ''}><span class="ico">${i}${k === 'today' && st.tab !== k && activeSession() ? '<span class="livedot"></span>' : ''}</span><span class="lbl">${l}</span></button>`).join('')}</nav></div>`;
  if (peek) app.insertAdjacentHTML('afterbegin', html); else app.innerHTML = html;   // the finger is still on the old screen: keep it
  if (chipX != null && $('.chips')) $('.chips').scrollLeft = chipX;
  // Motion: only when the view changed (not on re-renders of the same screen)
  const view = st.tab + '/' + st.screen + '/' + (st.screen === 'list' ? '' : st.eid), key = view + (st.tab === 'today' && st.screen === 'list' ? st.cat : '');
  if (lastView && view !== lastView) {
    const [pt, ps] = lastView.split('/'), main = $('main');
    if (!peek) main.classList.add('fresh');   // charts are already drawn when a swipe uncovers them
    const d = (DEPTH[st.screen] ?? 0) - (DEPTH[ps] ?? 0);
    if (!peek && pt === st.tab) {
      if (d > 0) main.classList.add('enter-fwd'); else if (d < 0) main.classList.add('enter-back');
    }
    const was = scrollPos[key];
    if (was && (pt === st.tab ? d < 0 : ps === 'log' && st.tab === 'progress')) { main.scrollTop = was.y; if (was.x != null && $('.chips')) $('.chips').scrollLeft = was.x; }
  }
  if (st.screen === 'day' && view === lastView) $('main').scrollTop = mainY;   // deleting a set must not jump to the top
  lastView = view; lastKey = key;
  afterRender();
}

// Shared row start for any exercise: icon tile + short name
const exLead = e => e ? `<span class="eqicon">${EQ_ICONS[equip(e).key]}</span>` : '';
const exName = e => e ? esc(equip(e).short) : '?';
// ---------- TODAY ----------
// Equipment icon + short name for list rows: "Bench Press (Barbell)" -> barbell icon, "Bench Press"
const ic24 = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const EQ_ICONS = {
  barbell: ic24('<path d="M3 12h18M6 7v10M9 8.5v7M18 7v10M15 8.5v7"/>'),
  dumbbell: ic24('<path d="M8 12h8M5 9v6M8 8v8M16 8v8M19 9v6"/>'),
  machine: ic24('<path d="M6 21V3h12v18"/><path d="M12 3v6"/><rect x="8.5" y="9" width="7" height="3" rx="1"/><rect x="8.5" y="13" width="7" height="3" rx="1"/><rect x="8.5" y="17" width="7" height="3" rx="1"/>'), // weight stack on rails
  cable: ic24('<circle cx="12" cy="5" r="2"/><path d="M12 7v9M9 19h6M12 16l-3 3M12 16l3 3"/>'),
  body: ic24('<circle cx="12" cy="4.5" r="2"/><path d="M12 7v7M7 10l5-2 5 2M9 21l3-7 3 7"/>'),
  assist: ic24('<circle cx="12" cy="4.5" r="2"/><path d="M12 7v7M8 21l4-7 4 7"/><path d="M5 12h3M16 12h3M6.5 10.5 5 12l1.5 1.5M17.5 10.5 19 12l-1.5 1.5"/>'),
  timed: ic24('<circle cx="12" cy="13" r="7.5"/><path d="M12 13V9M10 2.5h4"/>'),
  cardio: ic24('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/><path d="M5.5 12h3l1.5-2 2 4 1.5-2h5"/>'),
};
function equip(e) {
  const m = e.name.match(/^(.*?)\s*\((Barbell|Dumbbell|Cable)\)\s*$/i);
  const short = m ? m[1] : e.name, n = e.name.toLowerCase();
  if (e.kind === 'cardio') return { key: 'cardio', label: 'Cardio', short };
  if (e.kind === 'timed') return { key: 'timed', label: 'Hold', short };
  if (e.kind === 'assisted') return { key: 'assist', label: 'Assisted', short };
  if (e.kind === 'bodyweight') return { key: 'body', label: 'Bodyweight', short };
  if (/machine/.test(n)) return { key: 'machine', label: 'Machine', short };   // "Hip Thrust Machine" added by hand
  if (/barbell|ez-bar|t-bar|deadlift|front squat|hip thrust|upright row|preacher|close-grip bench|skull/.test(n)) return { key: 'barbell', label: 'Barbell', short };
  if (/dumbbell|goblet|hammer|lunge|split squat|overhead tricep/.test(n)) return { key: 'dumbbell', label: 'Dumbbell', short };
  if (/cable|pulldown|pushdown|face pull|seated cable/.test(n)) return { key: 'cable', label: 'Cable', short };
  return { key: 'machine', label: 'Machine', short };
}
function lastLine(e) {
  if (e.kind === 'cardio') { const c = db.cardio.filter(x => x.eid === e.id).sort((a, b) => b.at - a.at)[0]; return c ? 'Last ' + Math.round(c.dur / 60) + ' min' : ''; }
  const x = db.sets.filter(x => x.eid === e.id).sort((a, b) => b.at - a.at)[0];
  return x ? 'Last ' + fmtSet(x) : '';
}

// Arms is one category shown in parts. The part comes from the muscle ratings; an arm exercise
// added by hand without picking muscles goes by its name, and anything still unclear lands in Other.
const ARM_PARTS = ['Biceps', 'Triceps', 'Other'];
function armPart(e) {
  const m = ratingsOf(e);
  if (m) {
    const b = m.biceps || 0, t = m.triceps || 0;
    return b === t || Math.max(b, t) < (m.forearms || 0) ? 'Other' : b > t ? 'Biceps' : 'Triceps';
  }
  if (/tricep|push-?down|skull/i.test(e.name)) return 'Triceps';
  return /bicep|curl/i.test(e.name) && !/wrist/i.test(e.name) ? 'Biceps' : 'Other';
}
// Exercises of one category under their heading, Arms split into its parts. `alone` = the category's own tab.
function catSections(c, list, rowHtml, alone) {
  const mine = list.filter(e => e.cat === c);
  const section = (title, xs) => xs.length ? `${title ? `<div class="section-title">${title}</div>` : ''}<div class="list">${xs.map(rowHtml).join('')}</div>` : '';
  if (c !== 'Arms') return section(alone ? '' : c, mine);
  return ARM_PARTS.map(p => section(alone ? p : `${c} · ${p}`, mine.filter(e => armPart(e) === p))).join('');
}

function todayScreen() {
  const act = activeSession(), plan = currentPlan();
  const chips = ['Favorites', ...(plan ? ['Plan'] : []), ...CATS, 'All'];
  let list = db.exercises.filter(e => !e.hidden);
  if (st.cat === 'Favorites') list = list.filter(e => e.fav);
  else if (st.cat !== 'All') list = list.filter(e => e.cat === st.cat);
  list.sort((a, b) => st.cat === 'Favorites' || st.cat === 'All'
    ? CATS.indexOf(a.cat) - CATS.indexOf(b.cat) || a.order - b.order : a.order - b.order);

  const hasData = db.sets.length + db.cardio.length > 0;
  const daysSince = Math.floor((Date.now() - (db.lastExport || db.created)) / 86400000);
  let banner = '';
  if (hasData && daysSince >= 7) banner = `<div class="banner"><span class="grow">Back up your data. Last backup: ${db.lastExport ? daysSince + ' days ago' : 'never'}.</span><button data-act="export">Export</button></div>`;

  const counts = {};
  if (act) for (const s of db.sets) if (s.sid === act.id) counts[s.eid] = (counts[s.eid] || 0) + 1;
  if (act) for (const c of db.cardio) if (c.sid === act.id) counts[c.eid] = (counts[c.eid] || 0) + 1;

  return `
  <header class="top"><h1>Today</h1>
    ${act ? `<button class="livebtn" data-act="workout" aria-label="Workout in progress"><span class="livedot"></span><span><span data-livemin>${sessionMins(act)}</span> min</span></button>` : `<button class="iconbtn round" data-act="plans" aria-label="Start a workout">${WORKOUT_ICON}</button>`}
    <button class="iconbtn round" data-act="settings" aria-label="Settings"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></button></header>
  ${banner}
  <div class="chips">${chips.map(c => `<button class="chip ${st.cat === c ? 'on' : ''}" data-cat="${c}">${c === 'Favorites' ? '★ ' : ''}${c === 'Plan' ? esc(plan.name) : c}</button>`).join('')}</div>
  ${(() => {
    const rowHtml = e => { const q = equip(e), last = lastLine(e);
      return `<button class="row exrow" data-open="${e.id}"><span class="eqicon" title="${q.label}">${EQ_ICONS[q.key]}</span><span class="grow"><span class="exname">${esc(q.short)}</span><div class="sub">${q.label}${last ? ' · ' + last : ''}</div></span>${counts[e.id] ? `<span class="badge">${counts[e.id]}</span>` : ''}<span class="muted">›</span></button>`; };
    const add = '<button class="row add" data-act="addex">＋ Add your own exercise</button>';
    if (st.cat === 'Plan') return `<div class="list">${planExercises(plan).map(rowHtml).join('') || '<div class="empty">No exercises in this workout.</div>'}<button class="row add" data-planedit="${plan.id}">Edit this workout</button></div>`;
    if (!list.length) return `<div class="list"><div class="empty">${st.cat === 'Favorites' ? 'No favorites yet. Pick some in Settings → Choose favorites.' : 'Nothing here yet.'}</div>${add}</div>`;
    if (st.cat === 'Arms') return catSections('Arms', list, rowHtml, true) + `<div class="list">${add}</div>`;
    if (st.cat !== 'Favorites' && st.cat !== 'All') return `<div class="list">${list.map(rowHtml).join('')}${add}</div>`;
    return CATS.map(c => catSections(c, list, rowHtml)).join('') + `<div class="list">${add}</div>`;
  })()}`;
}

function pickFavScreen() {
  if (!st.pf) st.pf = new Set(db.exercises.filter(e => e.fav && !e.hidden).map(e => e.id));
  const first = !db.onboarded;
  return `<header class="top">${first ? '' : '<button class="iconbtn round" data-act="settings" aria-label="Back">‹</button>'}<h1>Pick your favorites</h1></header>
  <p class="muted">Tap the exercises you do. They become your Favorites list, which the app opens to. You can change this later in Settings.</p>
  ${CATS.map(c => catSections(c, db.exercises.filter(e => !e.hidden).sort((a, b) => a.order - b.order), e =>
    `<button class="row pf exrow ${st.pf.has(e.id) ? 'on' : ''}" data-pf="${e.id}"><span class="eqicon">${EQ_ICONS[equip(e).key]}</span><span class="grow"><span class="exname">${esc(equip(e).short)}</span><div class="sub">${equip(e).label}</div></span><span class="check">${st.pf.has(e.id) ? '✓' : ''}</span></button>`)).join('')}
  <div class="stickybar"><button class="btn" data-act="savefav">Save favorites (<span id="pfn">${st.pf.size}</span>)</button></div>`;
}

// ---------- SAVED WORKOUTS ----------
const WORKOUT_ICON = ic24('<path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l10.6-6.8a.8.8 0 0 0 0-1.4L9.2 4.5a.8.8 0 0 0-1.2.7z"/>');   // play: start a workout
const PENCIL = ic24('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>');
function plansScreen() {
  const cur = currentPlan();
  const row = (id, name, sub, on, edit) => `<div class="row pf planrow ${on ? 'on' : ''}"><button class="planpick" data-plan="${id}"><span class="check">${on ? '✓' : ''}</span><span class="grow exname">${esc(name)}</span><span class="muted">${sub}</span></button>${edit ? `<button class="planpen" data-planedit="${id}" aria-label="Edit ${esc(name)}">${PENCIL}</button>` : ''}</div>`;
  return `<header class="top"><button class="iconbtn round" data-act="back" aria-label="Back">‹</button><h1>${activeSession() ? 'Change workout' : 'Start a workout'}</h1></header>
  <div class="list slim">${row('', 'Freestyle', 'Pick as you go', !cur)}</div>
  <div class="section-title">Your workouts</div>
  <div class="list slim">${db.plans.map(p => row(p.id, p.name, plural(planExercises(p).length, 'exercise'), p === cur, true)).join('')}<button class="row add" data-act="newplan">＋ New custom workout</button></div>`;
}
// Edits a copy (st.pl), so going back without saving changes nothing. The numbers are the order in the workout.
function planEditScreen() {
  const p = st.pl;
  return `<header class="top"><button class="iconbtn round" data-act="planback" aria-label="Back">‹</button><h1>${p.id ? 'Edit workout' : 'New workout'}</h1></header>
  <div class="form"><label>Name</label><input type="text" id="p-name" value="${esc(p.name)}" placeholder="e.g. Upper body" autocomplete="off"></div>
  <p class="muted">Tap exercises in the order you want them. Tap again to remove one.</p>
  ${CATS.map(c => catSections(c, db.exercises.filter(e => !e.hidden).sort((a, b) => a.order - b.order), e =>
    `<button class="row pf exrow" data-planex="${e.id}">${exLead(e)}<span class="grow"><span class="exname">${exName(e)}</span><div class="sub">${equip(e).label}</div></span><span class="check"></span></button>`)).join('')}
  ${p.id ? '<div class="btnrow"><button class="btn danger" data-act="delplan">Delete this workout</button></div>' : ''}
  <div class="stickybar"><button class="btn" data-act="saveplan">Save workout (<span id="pln"></span>)</button></div>`;
}
// Fills in the order numbers without a redraw, which would lose the typed name and the scroll position
function numberPlan() {
  if (st.screen !== 'planedit') return;
  const ids = planExercises(st.pl).map(e => e.id);
  document.querySelectorAll('[data-planex]').forEach(b => {
    const n = ids.indexOf(b.dataset.planex) + 1;
    b.classList.toggle('on', n > 0); b.querySelector('.check').textContent = n || '';
  });
  $('#pln').textContent = ids.length;
}
function savePlan() {
  const name = $('#p-name').value.trim(); if (!name) return toast('Give it a name');
  if (!planExercises(st.pl).length) return toast('Pick at least one exercise');
  const old = db.plans.find(p => p.id === st.pl.id);
  if (old) {
    Object.assign(old, { name, ex: st.pl.ex });
    if (currentPlan() === old) choosePlan(old);   // a running workout takes the new name
    save(); toast('Workout saved'); return go({ screen: st.plFrom });
  }
  const p = { id: uid(), name, ex: st.pl.ex };
  db.plans.push(p); choosePlan(p); toast(name + ' saved'); go({ screen: 'list', cat: 'Plan' });
}

// ---------- LOG ----------
function weightValues(kind) {
  const kg = wUnit() === 'kg';
  const step = db.settings.step;
  const max = kind === 'weighted' ? (kg ? 250 : 600) : (kg ? 100 : 200);
  const vals = [];
  for (let v = 0; v <= max + 1e-9; v += step) vals.push(Math.round(v * 100) / 100);
  return kind === 'assisted' ? vals.reverse() : vals;
}
function weightLabel(v, kind) {
  if (kind === 'bodyweight') return v === 0 ? 'Bodyweight' : 'BW + ' + v + ' ' + wUnit();
  if (kind === 'assisted') return 'Assist ' + v + ' ' + wUnit();
  return v + ' ' + wUnit();
}
const timeValues = () => { const a = []; for (let s = 5; s <= 600; s += 5) a.push(s); return a; };

function openExercise(id) {
  const e = ex(id);
  if (st.tab === 'progress') { st.from = 'progress'; st.tab = 'today'; }   // a suggestion under the 3D body
  else st.from = st.screen === 'workout' ? 'workout' : 'list';
  st.eid = id; st.screen = 'log';
  if (e.kind === 'cardio') {
    const last = db.cardio.filter(c => c.eid === id).sort((a, b) => b.at - a.at)[0];
    st.cvals = last ? { dur: Math.round(last.dur / 60), dist: last.dist ? round(toDispD(last.dist), 0.05) : 0, ahr: last.ahr || 0, mhr: last.mhr || 0, cal: last.cal || 0 }
      : { dur: 20, dist: 0, ahr: 0, mhr: 0, cal: 0 };
    st.cfield = 'dur';
  } else {
    startSet(e);
  }
  render();
}
// The workout before this one that had this exercise, as its sets in order
function lastTime(e, act) {
  const prev = db.sessions.filter(s => s.end && (!act || s.id !== act.id)).sort((a, b) => b.start - a.start)
    .find(s => db.sets.some(x => x.sid === s.id && x.eid === e.id));
  return prev && { start: prev.start, sets: setsOf(prev.id, e.id) };
}
// Set the wheel and reps for the next set: the matching set from last time (set 1 on set 1).
// Once today's weight differs from last time's, or last time had fewer sets, stay on the set just logged.
function startSet(e) {
  const act = activeSession(), done = act ? setsOf(act.id, e.id) : [], prev = lastTime(e, act)?.sets || [];
  const n = done.length, cur = done[n - 1], same = !n || prev[n - 1] && Math.abs((prev[n - 1].w || 0) - (cur.w || 0)) < 0.01;
  useSet(e, same && prev[n] || cur || prev[prev.length - 1]);
}
function useSet(e, set) {
  const kg = wUnit() === 'kg', vals = weightValues(e.kind);
  const target = set ? toDispW(set.w || 0) : e.kind === 'weighted' ? (kg ? 20 : 45) : e.kind === 'assisted' ? (kg ? 20 : 50) : 0;
  st.w = vals.reduce((p, v) => Math.abs(v - target) < Math.abs(p - target) ? v : p, vals[0]);
  st.r = set?.r || (e.kind === 'bodyweight' ? 10 : 8);
  st.t = set?.t || 30;
}
// Weight wheel (or time held) and reps, for logging a set and for fixing one
function setPanels(e, weights = weightValues(e.kind)) {
  const timed = e.kind === 'timed';
  const wheel = timed
    ? `<div class="label">Time held</div><div class="wheelwrap"><div class="wheel" id="wheel" data-kind="time">${wheelItems(timeValues(), fmtTime, st.t)}</div></div>`
    : `<div class="label">${e.kind === 'assisted' ? 'Assist (less is better)' : 'Weight'}</div><div class="wheelwrap"><div class="wheel" id="wheel" data-kind="weight">${wheelItems(weights, v => weightLabel(v, e.kind), st.w)}</div></div>`;
  const reps = timed ? '' : `<div class="logpanel eq"><div class="label">Reps</div><div class="reps">
      <button data-act="rminus">−</button><span class="num ${st.justLogged ? 'pulse' : ''}" id="repnum">${st.r}</span><button data-act="rplus">+</button></div></div>`;
  return `<div class="logpanel eq">${wheel}</div>${reps}`;
}

function logScreen() {
  const e = ex(st.eid); const act = activeSession();
  const q = equip(e), last = lastLine(e);
  const head = `<header class="top"><button class="iconbtn round" data-act="back" aria-label="Back">‹</button><span class="grow"></span>
    <button class="iconbtn round ${e.fav ? 'faved' : ''}" data-act="fav" aria-label="Favorite">${e.fav ? '★' : '☆'}</button>
    <button class="iconbtn round" data-act="editex" aria-label="Edit"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg></button></header>
    <div class="exhead"><span class="eqicon big">${EQ_ICONS[q.key]}</span><div class="grow"><div class="eyebrow">${e.cat} · ${q.label}</div><h1 class="extitle">${esc(q.short)}</h1>${last ? `<div class="eyebrow dim">${last}</div>` : ''}</div></div>`;

  if (e.kind === 'cardio') {
    const c = st.cvals;
    const F = cardioFields();
    const done = act ? db.cardio.filter(x => x.sid === act.id && x.eid === e.id) : [];
    const f = F[st.cfield];
    return head + `
    <div class="list">${Object.entries(F).map(([k, d]) =>
      `<button class="row cfield ${st.cfield === k ? 'on' : ''}" data-cfield="${k}"><span>${d.name}</span><span class="v">${d.label(c[k])}</span></button>`).join('')}</div>
    <div class="logpanel"><div class="label">${f.name}</div>
      <div class="wheelwrap"><div class="wheel" id="wheel" data-kind="cardio">${wheelItems(f.values, f.label, c[st.cfield])}</div></div></div>
    <div class="btnrow"><button class="btn wide" data-act="logcardio">Log session</button><button class="btn secondary" data-act="back">Done</button></div>
    ${done.length ? `<div class="section-title">Logged today</div><div class="list">${done.map(d => `<div class="row"><span class="grow">${fmtCardio(d)}</span></div>`).join('')}</div>` : ''}`;
  }

  const sets = act ? setsOf(act.id, e.id) : [];
  return head + `
    ${setPanels(e)}
    <div class="btnrow"><button class="btn wide" data-act="logset">Log set ${sets.length + 1}</button><button class="btn secondary" data-act="back">Done</button></div>
    ${sets.length ? `<div class="section-title">This workout · tap a set to fix it</div><div class="fixsets">${sets.map((s, i) => `<button class="fixset ${st.justLogged && i === sets.length - 1 ? 'pop' : ''}" data-fixset="${s.id}">${i + 1}: ${fmtSet(s)}</button>`).join('')}</div>
      <div class="btnrow"><button class="btn danger" data-act="undo">Undo last set</button></div>` : ''}
    ${lastTimeLine(e, act)}`;
}
// The set that matches the one you're on is outlined
function lastTimeLine(e, act) {
  const prev = lastTime(e, act); if (!prev) return '';
  const n = act ? setsOf(act.id, e.id).length : 0;
  return `<div class="section-title">Last time · ${fmtDate(prev.start)}</div><div class="setlist">${prev.sets.map((s, i) => `<span class="${i === n ? 'now' : ''}">${fmtSet(s)}</span>`).join('')}</div>`;
}
function cardioFields() {
  const du = db.settings.dUnit;
  const range = (a, b, s) => { const r = [0]; for (let v = a; v <= b + 1e-9; v += s) r.push(Math.round(v * 100) / 100); return r; };
  const opt = (f) => v => v ? f(v) : '—';
  return {
    dur: { name: 'Time', values: Array.from({ length: 180 }, (_, i) => i + 1), label: v => v + ' min' },
    dist: { name: 'Distance', values: range(0.05, du === 'km' ? 50 : 30, 0.05), label: opt(v => v.toFixed(2) + ' ' + du) },
    ahr: { name: 'Avg heart rate', values: range(60, 220, 1), label: opt(v => v + ' bpm') },
    mhr: { name: 'Max heart rate', values: range(60, 220, 1), label: opt(v => v + ' bpm') },
    cal: { name: 'Calories', values: range(5, 1500, 5), label: opt(v => v + ' cal') },
  };
}
function wheelItems(values, label, cur) {
  return `<div class="wtrack">${values.map(v => `<div class="it ${v === cur ? 'sel' : ''}" data-v="${v}">${label(v)}</div>`).join('')}</div>`;
}
// Custom drag wheel: follows the finger, flicks with momentum, snaps to a row. Tap a row to jump to it.
function setupWheel() {
  const w = $('#wheel'); if (!w) return;
  const tr = w.querySelector('.wtrack'); const items = [...tr.children];
  const rowH = items[0].offsetHeight, n = items.length, kind = w.dataset.kind, mid = Math.floor(Math.round(w.clientHeight / rowH) / 2);
  const cur = kind === 'time' ? st.t : kind === 'cardio' ? st.cvals[st.cfield] : st.w;
  let pos = Math.max(0, items.findIndex(i => +i.dataset.v === cur)), sel = Math.round(pos);
  const clampI = i => Math.min(n - 1, Math.max(0, i));
  const draw = ms => {
    tr.style.transition = ms ? `transform ${ms}ms cubic-bezier(.15,.85,.3,1)` : 'none';
    tr.style.transform = `translateY(${(mid - pos) * rowH}px)`;
    const i = clampI(Math.round(pos));
    if (i !== sel) { items[sel].classList.remove('sel'); items[i].classList.add('sel'); sel = i; }
  };
  const commit = () => {
    const v = +items[sel].dataset.v;
    if (kind === 'time') st.t = v;
    else if (kind === 'weight') st.w = v;
    else { st.cvals[st.cfield] = v; const r = $(`[data-cfield="${st.cfield}"] .v`); if (r) r.textContent = cardioFields()[st.cfield].label(v); }
  };
  draw(0);
  let y0 = null, p0, lastY, lastT, vel, moved;
  w.addEventListener('pointerdown', e => {
    w.setPointerCapture(e.pointerId);
    pos = mid - new DOMMatrix(getComputedStyle(tr).transform).m42 / rowH; // stop any glide where it is
    y0 = lastY = e.clientY; lastT = e.timeStamp; p0 = pos; vel = 0; moved = false; draw(0);
  });
  w.addEventListener('pointermove', e => {
    if (y0 === null) return;
    const dy = e.clientY - y0; if (Math.abs(dy) > 6) moved = true;
    let p = p0 - dy / rowH;
    if (p < 0) p *= 0.3; else if (p > n - 1) p = n - 1 + (p - n + 1) * 0.3; // rubber band at the ends
    const dt = Math.max(1, e.timeStamp - lastT);
    vel = 0.7 * ((e.clientY - lastY) / dt) + 0.3 * vel; lastY = e.clientY; lastT = e.timeStamp;
    pos = p; draw(0);
  });
  const end = e => {
    if (y0 === null) return; y0 = null;
    let target;
    if (!moved) target = sel + Math.floor((e.clientY - w.getBoundingClientRect().top) / rowH) - mid;
    else target = pos - (e.timeStamp - lastT > 80 ? 0 : vel) * 220 / rowH;
    target = clampI(Math.round(target));
    const dist = Math.abs(target - pos); pos = target;
    draw(Math.min(700, 180 + dist * 35)); commit();
  };
  w.addEventListener('pointerup', end); w.addEventListener('pointercancel', end);
}

function logSet() {
  const e = ex(st.eid); const s = ensureSession();
  const set = { id: uid(), sid: s.id, eid: e.id, at: Date.now() };
  if (e.kind === 'timed') set.t = st.t;
  else { set.w = Math.round(fromDispW(st.w) * 1000) / 1000; set.r = st.r; }
  db.sets.push(set); save();
  toast('Set ' + setsOf(s.id, e.id).length + ' logged: ' + fmtSet(set));
  startSet(e); st.justLogged = true; render(); st.justLogged = false;
}
function logCardio() {
  const e = ex(st.eid); const s = ensureSession(); const c = st.cvals;
  db.cardio.push({ id: uid(), sid: s.id, eid: e.id, at: Date.now(), dur: c.dur * 60,
    dist: c.dist ? fromDispD(c.dist) : 0, ahr: c.ahr || 0, mhr: c.mhr || 0, cal: c.cal || 0 });
  save(); toast(e.name + ' logged'); go({ screen: st.from });
}

// ---------- FIX A SET ----------
// Change or delete a logged set, or add one that was missed. st.fix = { id (null = new), sid, eid, from, w, keep }
function openFix(set, from) {
  const e = ex(set.eid), keep = { w: st.w, r: st.r, t: st.t };   // the log screen's own numbers, put back on leaving
  useSet(e, set);
  if (set.w != null) st.w = Math.round(toDispW(set.w) * 100) / 100;   // exact, even if it's between two wheel steps
  go({ fix: { id: set.id, sid: set.sid, eid: set.eid, from, w: st.w, keep }, screen: 'fixset' });
}
function addMissed(sid, eid) {
  const mine = setsOf(sid, eid), like = mine[mine.length - 1] || db.sets.filter(s => s.eid === eid).sort((a, b) => b.at - a.at)[0];
  openFix({ ...like, id: null, sid, eid }, 'day');
}
function fixScreen() {
  const f = st.fix, e = ex(f.eid), vals = weightValues(e.kind), n = setsOf(f.sid, f.eid);
  if (!vals.includes(f.w)) { vals.push(f.w); vals.sort((a, b) => e.kind === 'assisted' ? b - a : a - b); }
  const no = f.id ? n.findIndex(s => s.id === f.id) + 1 : n.length + 1;
  return `<header class="top"><button class="iconbtn round" data-act="fixback" aria-label="Back">‹</button><h1>${f.id ? 'Fix set ' + no : 'Add set ' + no}</h1></header>
    <div class="exhead"><span class="eqicon big">${EQ_ICONS[equip(e).key]}</span><div class="grow"><div class="eyebrow">${fmtDate(db.sessions.find(s => s.id === f.sid).start)}</div><h1 class="extitle">${exName(e)}</h1></div></div>
    ${setPanels(e, vals)}
    <div class="btnrow"><button class="btn" data-act="savefix">${f.id ? 'Save changes' : 'Add set'}</button></div>
    ${f.id ? '<div class="btnrow"><button class="btn danger" data-act="delfix">Delete this set</button></div>' : ''}`;
}
const closeFix = () => go({ ...st.fix.keep, screen: st.fix.from });
function saveFix() {
  const f = st.fix, e = ex(f.eid), old = f.id && db.sets.find(s => s.id === f.id);
  const set = old || { id: uid(), sid: f.sid, eid: f.eid };
  if (e.kind === 'timed') set.t = st.t;
  else { if (!old || st.w !== f.w) set.w = Math.round(fromDispW(st.w) * 1000) / 1000; set.r = st.r; }
  if (!old) {   // dated right after the exercise's last set, so it counts on the day of that workout
    const mine = setsOf(f.sid, f.eid);
    set.at = (mine.length ? mine[mine.length - 1].at : lastActivity(db.sessions.find(s => s.id === f.sid))) + 1;
    db.sets.push(set);
  }
  save(); toast((old ? 'Changed to ' : 'Added ') + fmtSet(set)); closeFix();
}
// Pick an exercise that was left out of a past workout
function addPickScreen() {
  return `<header class="top"><button class="iconbtn round" data-act="dayback" aria-label="Back">‹</button><h1>Add an exercise</h1></header>
  ${CATS.filter(c => c !== 'Cardio').map(c => catSections(c, db.exercises.filter(e => !e.hidden && e.kind !== 'cardio').sort((a, b) => a.order - b.order), e =>
    `<button class="row exrow" data-addset="${e.id}" data-sid="${st.addSid}">${exLead(e)}<span class="grow"><span class="exname">${exName(e)}</span><div class="sub">${equip(e).label}</div></span><span class="muted">›</span></button>`)).join('')}`;
}

// ---------- EDIT / ADD EXERCISE ----------
const MRATE = [0, 1, 0.5];   // tapping a muscle cycles: off, main, helper
function editScreen() {
  const e = st.editId ? ex(st.editId) : { name: '', kind: 'weighted', cat: st.cat in { Favorites: 1, All: 1, Plan: 1 } ? 'Chest' : st.cat, hidden: false };
  const used = st.editId && (db.sets.some(s => s.eid === e.id) || db.cardio.some(c => c.eid === e.id));
  return `<header class="top"><button class="iconbtn round" data-act="${st.editId ? 'backlog' : 'back'}" aria-label="Back">‹</button><h1>${st.editId ? 'Edit exercise' : 'New exercise'}</h1></header>
  <div class="form">
    <label>Name</label><input type="text" id="f-name" value="${esc(e.name)}" placeholder="e.g. Smith Machine Squat" autocomplete="off">
    <label>Category</label><div class="seg" id="f-cat">${CATS.map(c => `<button data-v="${c}" class="${e.cat === c ? 'on' : ''}">${c}</button>`).join('')}</div>
    <label>Type${used ? ' (locked: it already has history)' : ''}</label><div class="seg" id="f-kind">${Object.entries(KINDS).map(([k, l]) => `<button data-v="${k}" class="${e.kind === k ? 'on' : ''}" ${used ? 'disabled' : ''}>${l}</button>`).join('')}</div>
    ${STARTER_RATINGS[e.id] || (used && e.kind === 'cardio') ? '' : `<label>Muscles worked (not needed for cardio)</label><p class="muted" style="margin:0 0 8px">Tap once for a main muscle, twice for one that helps, again to clear.</p>
    <div class="mpills" id="f-mus">${Object.entries(window.MUSCLE_INFO).map(([id, [label]]) => { const r = e.muscles?.[id] || 0; return `<button data-mrate="${id}" data-r="${r}" class="${r ? 'on' : ''}">${label}<b>${r ? r * 100 + '%' : ''}</b></button>`; }).join('')}</div>`}
    <div class="btnrow"><button class="btn" data-act="saveex">Save</button></div>
    ${st.editId ? `<div class="btnrow"><button class="btn danger" data-act="hideex">Hide this exercise</button></div><p class="muted">Hiding keeps its history. Hidden exercises can be shown again in Settings.</p>` : ''}
  </div>`;
}
function saveExercise() {
  const name = $('#f-name').value.trim(); if (!name) { toast('Give it a name'); return; }
  const cat = $('#f-cat .on')?.dataset.v || 'Chest';
  const kind = $('#f-kind .on')?.dataset.v || 'weighted';
  const picked = [...document.querySelectorAll('#f-mus [data-mrate]')].filter(x => +x.dataset.r).map(x => [x.dataset.mrate, +x.dataset.r]);
  const muscles = picked.length && kind !== 'cardio' ? Object.fromEntries(picked) : undefined;
  if (st.editId) { Object.assign(ex(st.editId), { name, cat, kind, muscles }); save(); go({ screen: 'log' }); }
  else {
    const e = { id: uid(), name, kind, cat, fav: true, hidden: false, order: db.exercises.length, custom: true, muscles };
    db.exercises.push(e); save(); openExercise(e.id);
  }
}

// ---------- ACTIVE WORKOUT ----------
const fmtClock = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
// Opened from the live button beside the gear on Today
function workoutScreen() {
  const s = activeSession(), m = sessionSummary(s), plan = currentPlan();
  return `<header class="top"><button class="iconbtn round" data-act="back" aria-label="Back">‹</button><h1>Your workout</h1></header>
  <div class="livecard"><div class="livehead"><span class="livedot"></span>In progress · started ${fmtClock(s.start)}</div>
    <div class="stats"><span><b data-livemin>${m.mins}</b>min</span><span><b>${m.exercises}</b>${m.exercises === 1 ? 'exercise' : 'exercises'}</span><span><b>${m.sets}</b>${m.sets === 1 ? 'set' : 'sets'}</span><span><b>${fmtW(m.vol).replace(/\.\d+/, '')}</b>lifted</span></div></div>
  <div class="list slim"><button class="row" data-act="plans"><span class="grow exname">${plan ? esc(plan.name) : 'Freestyle'}</span><span class="muted">Change workout ›</span></button></div>
  <div class="list">${m.lines.map(l => `<button class="row exrow worow" data-open="${l.e.id}">${exLead(l.e)}<span class="grow"><span class="exname">${exName(l.e)}${l.pr ? ' <span class="pr">PR ★</span>' : ''}</span><span class="setlist">${l.items.map(t => `<span>${t}</span>`).join('')}</span></span><span class="muted">›</span></button>`).join('')}
    ${m.lines.length ? '' : '<div class="empty">Nothing logged yet.</div>'}<button class="row add" data-act="tolist">＋ Add an exercise</button></div>
  <div class="btnrow"><button class="btn" data-act="finish">Finish workout</button></div>`;
}
setInterval(() => { const s = activeSession(); if (s) document.querySelectorAll('[data-livemin]').forEach(x => x.textContent = sessionMins(s)); }, 15000);

// ---------- RECAP ----------
function sessionSummary(s) {
  const sets = setsOf(s.id), cardio = cardioOf(s.id);
  const mins = sessionMins(s);
  let vol = 0; for (const x of sets) { const k = ex(x.eid)?.kind; if (k === 'weighted' || k === 'bodyweight') vol += (x.w || 0) * (x.r || 0); }
  const order = []; for (const x of [...sets, ...cardio].sort((a, b) => a.at - b.at)) if (!order.includes(x.eid)) order.push(x.eid);
  const lines = order.map(eid => {
    const e = ex(eid);
    if (e.kind === 'cardio') { const cs = cardio.filter(c => c.eid === eid).map(fmtCardio); return { e, text: cs.join('; '), items: cs, pr: false }; }
    const es = sets.filter(x => x.eid === eid);
    const b = bestSet(es, e.kind), pr = isRecord(es, db.sets.filter(x => x.eid === eid && x.at < s.start), e.kind);
    return { e, text: es.length + (es.length === 1 ? ' set' : ' sets') + ' · best ' + fmtSet(b), items: es.map(fmtSet), pr };
  });
  return { mins, sets: sets.length, cardio: cardio.length, vol, exercises: order.length, lines };
}
function recapScreen() {
  const s = recapSession(), m = sessionSummary(s);
  return `<header class="top"><button class="iconbtn round" data-act="back" aria-label="Back">‹</button><h1>Workout recap</h1></header>
  ${s.auto ? `<p class="muted">Ended by itself at ${fmtClock(s.end)}, your last set, after 2 hours without a new one.</p>` : ''}
  <div class="bigcard"><div class="mins">${m.mins}<span style="font-size:20px"> min</span></div>
    <div class="stats"><span><b>${m.exercises}</b>exercises</span><span><b>${m.sets}</b>sets</span><span><b>${fmtW(m.vol).replace(/\.\d+/, '')}</b>lifted</span></div></div>
  <div class="list">${m.lines.map(l => `<div class="row exrow ${l.pr ? 'prrow' : ''}">${exLead(l.e)}<span class="grow"><span class="exname">${exName(l.e)}</span><div class="sub">${l.text}</div></span>${l.pr ? '<span class="pr">PR ★</span>' : ''}</div>`).join('') || '<div class="empty">Nothing logged.</div>'}</div>
  <div class="section-title">How hard was it?</div>
  <div class="seg" id="effort">${EFFORT.map((w, i) => `<button data-effort="${i}" class="${st.effort === i ? 'on' : ''}">${w}</button>`).join('')}</div>
  <div class="btnrow"><button class="btn" data-act="savews">${s.end ? 'Done' : 'Save workout'}</button></div>
  ${!s.end || resumableSession() === s ? `<div class="btnrow"><button class="btn secondary" data-act="${s.end ? 'resume' : 'back'}">${s.end ? 'Resume workout' : 'Keep going'}</button></div>` : ''}
  ${m.sets + m.cardio === 0 ? '<div class="btnrow"><button class="btn danger" data-act="discard">Discard empty workout</button></div>' : ''}`;
}

// ---------- HISTORY ----------
// Finished workouts whose entries were all deleted are left out: there is nothing to show
const loggedSessions = () => {
  const ids = new Set([...db.sets, ...db.cardio].map(x => x.sid));
  return db.sessions.filter(s => ids.has(s.id));
};
// HTML: the saved workout's name, or what was trained, most entries first: "Chest", "Chest + Arms", "Chest + Arms +1"
function workoutTitle(s) {
  if (s.plan) return esc(s.plan.name);
  const n = {};
  for (const x of [...setsOf(s.id), ...cardioOf(s.id)]) { const c = ex(x.eid)?.cat; if (c) n[c] = (n[c] || 0) + 1; }
  const cats = Object.keys(n).sort((a, b) => n[b] - n[a]);
  return (cats.slice(0, 2).join(' + ') || 'Workout') + (cats.length > 2 ? ' +' + (cats.length - 2) : '');
}
function workoutCounts(s) {
  const sets = setsOf(s.id).length, cardio = cardioOf(s.id).length;
  return [sets && plural(sets, 'set'), cardio && cardio + ' cardio'].filter(Boolean).join(' · ');
}
function historyScreen() {
  const res = resumableSession(), now = new Date(), thisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const m = st.histMonth || (st.histMonth = thisMonth), next = new Date(m.getFullYear(), m.getMonth() + 1, 1);
  const all = loggedSessions(), days = new Set(all.map(s => dayKey(s.start)));
  let cells = '<span></span>'.repeat((m.getDay() + 6) % 7);
  for (let d = 1; d <= new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate(); d++) {
    const t = new Date(m.getFullYear(), m.getMonth(), d).getTime(), has = days.has(dayKey(t));
    cells += `<button data-day="${t}" class="${has ? 'has' : ''} ${sameDay(t, now) ? 'today' : ''}" ${has ? `aria-label="${fmtDateLong(t)}, workout"` : 'disabled'}>${d}</button>`;
  }
  const list = all.filter(s => s.start >= m.getTime() && s.start < next.getTime()).sort((a, b) => b.start - a.start);
  const month = m.toLocaleDateString(undefined, { month: 'long' });
  const row = s => `<button class="row wkrow" data-day="${s.start}"><span class="wkdate"><small>${new Date(s.start).toLocaleDateString(undefined, { weekday: 'short' })}</small>${new Date(s.start).getDate()}</span>
    <span class="grow"><span class="exname">${workoutTitle(s)}</span><div class="sub">${s.end ? sessionMins(s) + ' min' : 'In progress'} · ${workoutCounts(s)}</div></span><span class="chev">›</span></button>`;
  return `<header class="top"><h1>History</h1></header>
  ${res ? `<div class="banner"><span class="grow">${res.auto ? 'Ended by itself' : 'Finished'} at ${fmtClock(res.end)}</span><button class="quiet" data-act="viewrecap">Recap</button><button data-act="resume">Resume</button></div>` : ''}
  <div class="cal"><div class="calhead"><button class="iconbtn round" data-act="mprev" aria-label="Previous month">‹</button><b>${m.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</b><button class="iconbtn round" data-act="mnext" aria-label="Next month" ${m >= thisMonth ? 'disabled' : ''}>›</button></div>
    <div class="calgrid">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => `<span class="dow">${d}</span>`).join('')}${cells}</div></div>
  ${list.length ? `<div class="section-title">${plural(list.length, 'workout')} in ${month}</div><div class="list">${list.map(row).join('')}</div>`
    : `<p class="empty">${all.length ? `No workouts in ${month}.` : 'Workouts you log show up here.'}</p>`}`;
}
// Everything logged on one day. Edit turns each set into a button that opens it, and adds buttons for missed ones.
function dayScreen() {
  const ss = loggedSessions().filter(s => sameDay(s.start, st.histDay)).sort((a, b) => a.start - b.start);
  const del = (attr, id, text) => `<button class="delset" ${attr}="${id}" aria-label="Delete ${text}">${text} <i>✕</i></button>`;
  const exRow = (eid, items) => `<div class="row exrow">${exLead(ex(eid))}<span class="grow"><span class="exname">${exName(ex(eid))}</span>${items}</span></div>`;
  const sets = (sid, eid, xs) => st.histEdit
    ? `<div class="fixsets">${xs.map(x => `<button class="fixset" data-fixset="${x.id}" aria-label="Fix ${fmtSet(x)}">${fmtSet(x)}</button>`).join('')}<button class="fixset plus" data-addset="${eid}" data-sid="${sid}">＋ Set</button></div>`
    : items(xs, '', fmtSet);
  const items = (xs, attr, fmt) => st.histEdit ? `<div class="delsets">${xs.map(x => del(attr, x.id, fmt(x))).join('')}</div>`
    : `<div class="sub">${xs.map(x => `<span class="nb">${fmt(x)}</span>`).join(' · ')}</div>`;
  return `<header class="top"><button class="iconbtn round" data-act="back" aria-label="Back">‹</button><h1>${new Date(st.histDay).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</h1>
    <button class="iconbtn" data-act="histedit">${st.histEdit ? 'Done' : 'Edit'}</button></header>
  ${ss.map(s => {
    const vol = sessionSummary(s).vol, byEx = {};
    for (const x of setsOf(s.id)) (byEx[x.eid] = byEx[x.eid] || []).push(x);
    return `<div class="wkhead"><h2>${workoutTitle(s)}</h2><p>${new Date(s.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · ${s.end ? sessionMins(s) + ' min' : 'in progress'} · ${workoutCounts(s)}${vol ? ' · ' + fmtW(vol).replace(/\.\d+/, '') + ' lifted' : ''}${s.effort != null ? ' · ' + EFFORT[s.effort] : ''}</p></div>
    <div class="list">${Object.entries(byEx).map(([eid, xs]) => exRow(eid, sets(s.id, eid, xs))).join('')}${cardioOf(s.id).map(c => exRow(c.eid, items([c], 'data-delcardio', fmtCardio))).join('')}${st.histEdit ? `<button class="row add" data-addpick="${s.id}">＋ Add an exercise you missed</button>` : ''}</div>`;
  }).join('')}${st.histEdit ? `<p class="muted">Tap a set to change or delete it.${ss.some(s => cardioOf(s.id).length) ? ' Tap ✕ to delete cardio.' : ''}</p>` : ''}`;
}

// ---------- PROGRESS ----------
function weekStart(t) { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7).getTime(); }
// The week that Progress shows, as { start, prev, rolling }: sets at or after start are "this week",
// sets from prev up to start are what it is compared with.
// Rolling (the default) is today plus the 6 days before it; calendar weeks start on Monday.
function progressWindow(now = Date.now()) {
  const rolling = db.settings.week !== 'calendar';
  const d = new Date(rolling ? now : weekStart(now));
  const daysBack = n => new Date(d.getFullYear(), d.getMonth(), d.getDate() - n).getTime();
  return rolling ? { start: daysBack(6), prev: daysBack(13), rolling } : { start: daysBack(0), prev: daysBack(7), rolling };
}
// Ratings per exercise: starters by their id (names can be edited), custom ones as set on their edit screen
const STARTER_RATINGS = Object.fromEntries(window.STARTER_EXERCISES.map(([name], i) => ['x' + i, window.MUSCLE_RATINGS[name]]));
const ratingsOf = e => e && (STARTER_RATINGS[e.id] || e.muscles);
function muscleWeeks() {
  const { start: ws, prev: lws, rolling } = progressWindow(), sum = xs => muscleWeek(xs, s => ratingsOf(ex(s.eid)));
  const now = db.sets.filter(s => s.at >= ws);
  return { now: sum(now), last: sum(db.sets.filter(s => s.at >= lws && s.at < ws)), rolling,
    unrated: [...new Set(now.map(s => s.eid))].map(ex).filter(e => e && e.kind !== 'cardio' && !ratingsOf(e)) };
}
const heatVar = m => `--heat:${Body3D.color(m.pct / 100)}`;
const fmtN = n => String(Math.round(n * 100) / 100);
// Sets logged per body part, against the 7 days (or week) before. Each set counts once, under its exercise's
// category, so the bars add up to the total. Arms is shown as Biceps and Triceps, like the exercise lists;
// arm work that is neither (wrist curls) gets its own bar only when there is some. The 3D body instead credits every muscle an exercise works.
function groupBars() {
  const { start, prev, rolling } = progressWindow();
  const armBar = p => p === 'Other' ? 'Other arms' : p;
  const barOf = s => { const e = ex(s.eid); return e?.cat === 'Arms' ? armBar(armPart(e)) : e?.cat; };
  const cats = CATS.filter(c => c !== 'Cardio').flatMap(c => c === 'Arms' ? ARM_PARTS.map(armBar) : c)
    .filter(c => c !== 'Other arms' || db.sets.some(s => s.at >= prev && barOf(s) === c));
  const count = (from, to) => cats.map(c => db.sets.filter(s => s.at >= from && s.at < to && barOf(s) === c).length);
  const now = count(start, Infinity), before = count(prev, start), max = Math.max(1, ...now), sum = xs => xs.reduce((a, b) => a + b, 0);
  // Change from the period before: +2, −2 or "same". Left out when that period has no sets at all (a new user).
  const diff = (a, b) => a === b ? 'same' : (a > b ? '+' : '−') + Math.abs(a - b);
  const compare = sum(before) > 0, was = rolling ? 'the 7 days before' : 'last week';
  return `<div class="logpanel mdetail"><div class="mnum"><b>${sum(now)}</b> ${sum(now) === 1 ? 'set' : 'sets'} ${rolling ? 'in the last 7 days' : 'this week'}</div>${compare ? `<p class="muted mcomp">${sum(now) === sum(before) ? 'Same as' : diff(sum(now), sum(before)) + ' compared with'} ${was}</p>` : ''}
    ${cats.map((c, i) => `<div class="mbar flat"><span class="name">${c}</span><span class="track"><span class="fill" style="width:${now[i] / max * 100}%;--i:${i}"></span></span><span class="n">${now[i]} ${now[i] === 1 ? 'set' : 'sets'}</span>${compare ? `<span class="diff ${now[i] > before[i] ? 'up' : ''}">${diff(now[i], before[i])}</span>` : ''}</div>`).join('')}</div>`;
}
// Up to 3 exercises that work a muscle well (rated 75% or more; 50% only if nothing better exists).
// Favorites first, then ones logged before. One per name, so barbell and dumbbell bench don't take two places.
function muscleIdeas(id) {
  const used = new Set(db.sets.map(s => s.eid)), names = new Set();
  const rated = db.exercises.filter(e => !e.hidden && e.kind !== 'cardio').map(e => ({ e, r: ratingsOf(e)?.[id] || 0 }));
  const good = rated.filter(x => x.r >= 0.75);
  return (good.length ? good : rated.filter(x => x.r >= 0.5))
    .sort((a, b) => !!b.e.fav - !!a.e.fav || used.has(b.e.id) - used.has(a.e.id) || b.r - a.r || a.e.order - b.e.order)
    .map(x => x.e).filter(e => { const n = equip(e).short; return !names.has(n) && names.add(n); }).slice(0, 3);
}
// Shown only for a tapped muscle that is under its weekly target
function ideasHtml(id, m) {
  const ideas = m.sets < m.target ? muscleIdeas(id) : [];
  if (!ideas.length) return '';
  return `<div class="section-title">Exercises for ${m.label.toLowerCase()}</div><div class="list ideas">${ideas.map(e => { const last = lastLine(e);
    return `<button class="row exrow" data-open="${e.id}">${exLead(e)}<span class="grow"><span class="exname">${exName(e)}</span><div class="sub">${e.fav ? '★ ' : ''}${equip(e).label}${last ? ' · ' + last : ''}</div></span><span class="muted">›</span></button>`; }).join('')}</div>`;
}
// Everything under the 3D body: the tapped muscle, or the sets per body part, plus the full list
function muscleInfo() {
  const { now, last, unrated, rolling } = muscleWeeks(), all = Object.entries(now).map(([id, m]) => ({ id, ...m })).sort((a, b) => b.pct - a.pct);
  const sel = st.muscle && now[st.muscle];
  let top;
  if (sel) {
    const from = Object.entries(sel.from).sort((a, b) => b[1] - a[1]);
    top = `<div class="logpanel mdetail"><div class="mhead"><h2>${sel.label}</h2><button class="iconbtn" data-muscle="">Close</button></div>
      <div class="mnum"><b>${fmtN(sel.sets)}</b> of ${sel.target} sets<span>${rolling ? '7 days before' : 'Last week'}: ${fmtN(last[st.muscle].sets)}</span></div>
      <div class="mbar flat"><span class="track"><span class="fill" style="width:${Math.min(100, sel.pct)}%;${heatVar(sel)}"></span></span><span class="n">${sel.pct}%</span></div>
      ${from.map(([eid, n]) => { const e = ex(eid), r = ratingsOf(e)[st.muscle]; return `<div class="mfrom"><span>${exName(e)}</span><span>${Math.round(n / r)} × ${r * 100}% = <b>${fmtN(n)}</b></span></div>`; }).join('') || `<p class="muted">Nothing has worked this muscle ${rolling ? 'in the last 7 days' : 'yet this week'}.</p>`}
    </div>${ideasHtml(st.muscle, sel)}`;
  } else {
    top = groupBars();
  }
  return top + (unrated.length ? `<p class="muted mnote">Not counted, no muscles picked: ${unrated.map(e => esc(e.name)).join(', ')}. Open the exercise and tap Edit to pick them.</p>` : '')
    + `<button class="row rechead list" data-act="togmus"><span class="grow">All muscles<div class="sub">Percent of each weekly target</div></span><span class="chev ${st.musOpen ? 'open' : ''}">›</span></button>`
    + (st.musOpen ? `<div class="list">${all.map(m => `<button class="mbar" data-muscle="${m.id}"><span class="name">${m.label}</span><span class="track"><span class="fill" style="width:${Math.min(100, m.pct)}%;${heatVar(m)}"></span></span><span class="n">${fmtN(m.sets)} / ${m.target}</span></button>`).join('')}</div>` : '');
}
// Name and percent of the tapped muscle, on the body card itself
const bodyTag = () => { const m = st.muscle && muscleWeeks().now[st.muscle]; return m ? `<b>${m.label}</b><span style="${heatVar(m)}">${m.pct}%</span>` : '<small>Tap a muscle</small>'; };
const showMuscle = () => { const el = $('#muscleinfo'); if (el) el.innerHTML = muscleInfo(); if ($('#bodytag')) $('#bodytag').innerHTML = bodyTag(); };
function setupBody() {
  const box = $('#bodybox'); if (!box) return;
  const levels = Object.fromEntries(Object.entries(muscleWeeks().now).map(([id, m]) => [id, m.pct / 100]));
  Body3D.mount(box, { levels, selected: st.muscle, onSelect: id => { st.muscle = id; showMuscle(); },
    onFail: () => { box.remove(); st.musOpen = true; showMuscle(); } });   // no 3D here: the list still has every number
}
function progressScreen() {
  const { start: ws, rolling } = progressWindow();
  const span = rolling ? 'last 7 days' : 'this week';
  const thisW = db.sessions.filter(s => s.start >= ws), sThis = db.sets.filter(s => s.at >= ws);
  // streak of consecutive calendar weeks with a workout (in both modes: rolling weeks would shift the count daily)
  const weeks = new Set(db.sessions.map(s => weekStart(s.start)));
  const cw = weekStart(Date.now());
  let streak = 0, w = weeks.has(cw) ? cw : weekStart(cw - 3 * 86400000);
  while (weeks.has(w)) { streak++; w = weekStart(w - 3 * 86400000); }
  let exs = db.exercises.filter(e => !e.hidden && e.kind !== 'cardio' && (st.progAll || e.fav));
  const recs = exs.map(e => { const b = bestSet(db.sets.filter(s => s.eid === e.id), e.kind); return { e, b }; })
    .sort((x, y) => (!!y.b - !!x.b) || CATS.indexOf(x.e.cat) - CATS.indexOf(y.e.cat));
  return `<header class="top"><h1>Progress</h1></header>
  <div class="section-title">Muscles ${span}</div>
  <div class="bodycard" id="bodybox"><div class="bodytag" id="bodytag">${bodyTag()}</div><button class="bodyflip" data-act="flip">Flip</button><div class="bodykey"><span>None</span><i></i><span>Target</span></div></div>
  <div id="muscleinfo">${muscleInfo()}</div>
  <div class="tiles"><div class="tile"><b>${thisW.length}</b><span>workouts ${span}</span></div><div class="tile"><b>${streak}</b><span>week streak</span></div><div class="tile"><b>${sThis.length}</b><span>sets ${span}</span></div></div>
  <button class="row rechead list" data-act="togrec"><span class="grow">Records<div class="sub">${(n => n + ' personal best' + (n === 1 ? '' : 's'))(recs.filter(r => r.b).length)} · tap to ${st.recOpen ? 'hide' : 'see all'}</div></span><span class="chev ${st.recOpen ? 'open' : ''}">›</span></button>
  ${st.recOpen ? `<div class="calhead" style="justify-content:flex-end;margin-bottom:8px">
    <div class="seg" style="width:170px">${[['fav', 'Favorites'], ['all', 'All']].map(([k, l]) => `<button data-prog="${k}" class="${(k === 'all') === st.progAll ? 'on' : ''}">${l}</button>`).join('')}</div></div>
  <div class="list">${recs.map(({ e, b }) => `<button class="row exrow" data-graph="${e.id}"><span class="eqicon">${EQ_ICONS[equip(e).key]}</span><span class="grow"><span class="exname">${esc(equip(e).short)}</span><div class="sub">${equip(e).label} · ${b ? 'Best ' + fmtSet(b) + (e.kind === 'weighted' && b.r > 1 ? ' · est. max ' + fmtMax(b) : '') + ' · ' + fmtDate(b.at) : 'No sets yet'}</div></span><span class="muted">›</span></button>`).join('') || '<div class="empty">No exercises.</div>'}</div>` : ''}`;
}

function graphSeries(e) {
  const ranges = { '1M': 31, '3M': 92, '1Y': 366, 'All': 1e5 };
  const from = Date.now() - ranges[st.gRange] * 86400000;
  const sess = db.sessions.filter(s => s.start >= from).sort((a, b) => a.start - b.start);
  const lines = st.gFilter === 'best' ? [-1] : st.gFilter === 'all' ? [0, 1, 2] : [+st.gFilter];
  return lines.map(n => sess.map(s => {
    const xs = setsOf(s.id, e.id); if (!xs.length) return null;
    const x = n === -1 ? bestSet(xs, e.kind) : xs[n]; if (!x) return null;
    return { t: s.start, v: e.kind === 'weighted' || e.kind === 'assisted' ? toDispW(score(x, e.kind)) : score(x, e.kind), set: x };
  }).filter(Boolean));
}
// Says what the line means, since it isn't always a number you logged
function graphNote(e) {
  const sets = db.sets.filter(s => s.eid === e.id), top = heaviest(sets);
  const text = !top ? '' : e.kind === 'weighted' ? `Estimated max is the most you could likely lift once, worked out from weight and reps. Heaviest set: ${fmtSet(top)}.`
    : e.kind === 'bodyweight' && top.w ? `Sets with added weight count as more reps, about what they'd equal without it. Heaviest set: ${fmtSet(top)}.` : '';
  return text && `<p class="muted gnote">${text}</p>`;
}
function graphScreen() {
  const e = ex(st.eid);
  const series = graphSeries(e);
  const all = series.flat();
  const W = 340, H = 200, P = { l: 34, r: 10, t: 10, b: 22 };
  let svg = '';
  if (all.length) {
    let t0 = Math.min(...all.map(p => p.t)), t1 = Math.max(...all.map(p => p.t)); if (t1 === t0) { t0 -= 86400000; t1 += 86400000; }
    let v0 = Math.min(...all.map(p => p.v)), v1 = Math.max(...all.map(p => p.v)); if (v1 === v0) { v0 -= 5; v1 += 5; }
    const pad = (v1 - v0) * 0.1; v0 = Math.max(0, v0 - pad); v1 += pad;
    const X = t => P.l + (t - t0) / (t1 - t0) * (W - P.l - P.r), Y = v => H - P.b - (v - v0) / (v1 - v0) * (H - P.t - P.b);
    const colors = ['var(--line-1)', 'var(--line-2)', 'var(--line-3)'];
    svg += `<line class="axis" x1="${P.l}" y1="${H - P.b}" x2="${W - P.r}" y2="${H - P.b}"/>`;
    for (const v of [v0, (v0 + v1) / 2, v1]) svg += `<text class="axislbl" x="2" y="${Y(v) + 3}">${Math.round(v)}</text><line class="axis" x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}" stroke-dasharray="2 4"/>`;
    svg += `<text class="axislbl" x="${P.l}" y="${H - 6}">${fmtDate(t0)}</text><text class="axislbl" x="${W - P.r}" y="${H - 6}" text-anchor="end">${fmtDate(t1)}</text>`;
    series.forEach((s, i) => {
      const c = colors[st.gFilter === 'all' ? i : 0];
      svg += `<polyline class="gline" pathLength="1" fill="none" stroke="${c}" stroke-width="2.5" points="${s.map(p => X(p.t) + ',' + Y(p.v)).join(' ')}"/>`;
      svg += s.map(p => `<circle class="gdot" cx="${X(p.t)}" cy="${Y(p.v)}" r="3.5" fill="${c}"/>`).join('');
    });
    svg += `<line id="cursor" class="axis" x1="0" x2="0" y1="${P.t}" y2="${H - P.b}" style="display:none;stroke:var(--text-dim)"/>`;
    st._graph = { series, X, W };
  } else st._graph = null;
  const filters = [['best', 'Best'], ['0', 'Set 1'], ['1', 'Set 2'], ['2', 'Set 3'], ['all', 'All 3']];
  const recent = db.sessions.filter(s => db.sets.some(x => x.sid === s.id && x.eid === e.id)).sort((a, b) => b.start - a.start).slice(0, 15);
  return `<header class="top"><button class="iconbtn round" data-act="progback" aria-label="Back">‹</button></header>
  <div class="exhead"><span class="eqicon big">${EQ_ICONS[equip(e).key]}</span><div class="grow"><div class="eyebrow">${e.cat} · ${equip(e).label}</div><h1 class="extitle">${esc(equip(e).short)}</h1><div class="eyebrow dim">${metricLabel(e.kind)}</div></div></div>
  <div class="seg" style="margin-bottom:8px">${['1M', '3M', '1Y', 'All'].map(r => `<button data-grange="${r}" class="${st.gRange === r ? 'on' : ''}">${r}</button>`).join('')}</div>
  <div class="graph"><div class="read" id="gread">${all.length ? metricLabel(e.kind) + ' — drag to read' : ''}</div>
    ${all.length ? `<svg viewBox="0 0 ${W} ${H}" id="gsvg">${svg}</svg>` : '<p class="empty">No sets in this range yet.</p>'}</div>
  ${graphNote(e)}
  <div class="seg">${filters.map(([k, l]) => `<button data-gfilter="${k}" class="${st.gFilter === k ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div class="section-title">Past workouts</div>
  <div class="list">${recent.map(s => `<div class="row"><span class="grow">${fmtDate(s.start)}<div class="sub">${setsOf(s.id, e.id).map(fmtSet).join(' · ')}</div></span></div>`).join('') || '<div class="empty">None yet.</div>'}</div>`;
}
function setupGraph() {
  const svg = $('#gsvg'); if (!svg || !st._graph) return;
  const { series, X, W } = st._graph, e1 = ex(st.eid).kind === 'weighted'; const read = $('#gread'), cur = $('#cursor');
  const pts = series.flatMap((s, i) => s.map(p => ({ ...p, line: i })));
  const show = ev => {
    const r = svg.getBoundingClientRect(); const x = (ev.clientX - r.left) / r.width * W;
    let best = null; for (const p of pts) if (!best || Math.abs(X(p.t) - x) < Math.abs(X(best.t) - x)) best = p;
    if (!best) return;
    const same = pts.filter(p => p.t === best.t).sort((a, b) => a.line - b.line);
    cur.style.display = ''; cur.setAttribute('x1', X(best.t)); cur.setAttribute('x2', X(best.t));
    read.textContent = fmtDate(best.t) + ': ' + same.map(p => fmtSet(p.set) + (e1 && p.set.r > 1 ? ' (est. max ' + fmtMax(p.set) + ')' : '')).join(' / ');
  };
  svg.addEventListener('pointerdown', e => { svg.setPointerCapture(e.pointerId); show(e); });
  svg.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') show(e); });
}

// ---------- SETTINGS ----------
function settingsScreen() {
  const s = db.settings; const kg = s.wUnit === 'kg';
  const steps = kg ? [2.5, 1.25] : [5, 2.5];
  const hidden = db.exercises.filter(e => e.hidden);
  return `<header class="top"><button class="iconbtn round" data-act="back" aria-label="Back">‹</button><h1>Settings</h1></header>
  <div class="form">
    <label>Weight units</label><div class="seg">${['lb', 'kg'].map(u => `<button data-wunit="${u}" class="${s.wUnit === u ? 'on' : ''}">${u}</button>`).join('')}</div>
    <label>Distance units</label><div class="seg">${['mi', 'km'].map(u => `<button data-dunit="${u}" class="${s.dUnit === u ? 'on' : ''}">${u}</button>`).join('')}</div>
    <label>Weight wheel step</label><div class="seg">${steps.map(v => `<button data-step="${v}" class="${s.step === v ? 'on' : ''}">${v} ${s.wUnit}</button>`).join('')}</div>
    <label>Progress week</label><div class="seg">${[['rolling', 'Last 7 days'], ['calendar', 'Mon to Sun']].map(([k, l]) => `<button data-week="${k}" class="${(s.week === 'calendar') === (k === 'calendar') ? 'on' : ''}">${l}</button>`).join('')}</div>
    <label>Favorites</label><div class="btnrow" style="margin-top:0"><button class="btn secondary" data-act="pickfav">Choose favorites</button></div>
    <label>Backup</label>
    <div class="btnrow"><button class="btn" data-act="export">Export backup</button><button class="btn secondary" data-act="import">Import</button></div>
    <input type="file" id="importfile" accept="application/json,.json" style="display:none">
    <p class="muted">Your data lives only on this phone. Export saves a file you can keep in Files or iCloud Drive. Last export: ${db.lastExport ? fmtDateLong(db.lastExport) : 'never'}.</p>
    ${hidden.length ? `<label>Hidden exercises (tap to show)</label><div class="list">${hidden.map(e => `<button class="row" data-unhide="${e.id}">${esc(e.name)}</button>`).join('')}</div>` : ''}
    <label>Menu codes</label><div class="seg">${[['', 'Off'], ['1', 'On']].map(([k, l]) => `<button data-dev="${k}" class="${!!s.dev === !!k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <p class="muted">Shows a code like LOG-7 on every button and panel, for reporting issues. Tap "Copy a code", then the thing you mean, and paste it to Claude.</p>
    <p class="muted">3D body: BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International. Simplified and regrouped for this app.</p>
    <p class="muted">Gym tracker v1 · test build</p>
  </div>`;
}
async function exportData() {
  const json = JSON.stringify(db);
  const name = 'gym-tracker-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  const file = new File([json], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
    db.lastExport = Date.now(); save(); toast('Backup exported'); render();
  } catch (e) { if (e.name !== 'AbortError') toast('Export failed: ' + e.message); }
}
function importData(file) {
  const r = new FileReader();
  r.onload = () => {
    try {
      const d = JSON.parse(r.result);
      if (!d || d.v !== 1 || !Array.isArray(d.sets) || !Array.isArray(d.exercises)) throw new Error('not a gym tracker backup');
      if (!confirm(`Replace all data on this phone with this backup? (${d.sets.length} sets, ${d.sessions.length} workouts)`)) return;
      db = addPlans(d); save(); toast('Backup imported'); go({ tab: 'today', screen: 'list', cat: currentPlan() ? 'Plan' : 'Favorites' });
    } catch (e) { toast('Import failed: ' + e.message); }
  };
  r.readAsText(file);
}

// ---------- events ----------
function afterRender() {
  setupWheel(); setupGraph(); setupBody(); numberPlan();
  const f = $('#importfile'); if (f) f.onchange = () => f.files[0] && importData(f.files[0]);
}
app.addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return;
  if (!peek && b === backBtn() && !matchMedia('(prefers-reduced-motion: reduce)').matches) { startPeek(); return settlePeek(true, 0); }
  const d = b.dataset;
  if (d.tab) return go({ tab: d.tab, screen: 'list' });
  if (d.muscle != null) { st.muscle = d.muscle || null; Body3D.focus(st.muscle); showMuscle(); if (st.muscle) $('#bodybox')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
  if (d.mrate) { const v = MRATE[(MRATE.indexOf(+d.r) + 1) % 3]; b.dataset.r = v; b.classList.toggle('on', v > 0); b.querySelector('b').textContent = v ? v * 100 + '%' : ''; return; }
  if (d.cat) return go({ cat: d.cat });
  if (d.pf) {
    const on = !st.pf.has(d.pf); on ? st.pf.add(d.pf) : st.pf.delete(d.pf);
    b.classList.toggle('on', on); b.querySelector('.check').textContent = on ? '✓' : ''; $('#pfn').textContent = st.pf.size; return;
  }
  if (d.plan != null) {
    const p = db.plans.find(x => x.id === d.plan); choosePlan(p);
    return go({ screen: 'list', cat: p ? 'Plan' : 'Favorites' });
  }
  if (d.planedit) { const p = db.plans.find(x => x.id === d.planedit); return go({ pl: { ...p, ex: [...p.ex] }, plFrom: st.screen, screen: 'planedit' }); }
  if (d.planex) { const x = st.pl.ex, i = x.indexOf(d.planex); i < 0 ? x.push(d.planex) : x.splice(i, 1); return numberPlan(); }
  if (d.open) return openExercise(d.open);
  if (d.cfield) return go({ cfield: d.cfield });
  if (d.effort) { st.effort = +d.effort; b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); return; }  // no redraw: keeps the scroll position
  if (d.day) return go({ histDay: +d.day, screen: 'day', histEdit: false });
  if (d.prog) return go({ progAll: d.prog === 'all' });
  if (d.graph) return go({ screen: 'graph', eid: d.graph });
  if (d.grange) return go({ gRange: d.grange });
  if (d.gfilter) return go({ gFilter: d.gfilter });
  if (d.wunit) { db.settings.wUnit = d.wunit; db.settings.step = d.wunit === 'kg' ? 2.5 : 5; save(); return render(); }
  if (d.dunit) { db.settings.dUnit = d.dunit; save(); return render(); }
  if (d.week) { db.settings.week = d.week; save(); return render(); }
  if (d.dev != null) { db.settings.dev = !!d.dev; save(); return render(); }   // drawn by devcodes.js
  if (d.step) { db.settings.step = +d.step; save(); return render(); }
  if (d.unhide) { ex(d.unhide).hidden = false; save(); return render(); }
  if (d.fixset) return openFix(db.sets.find(s => s.id === d.fixset), st.screen);
  if (d.addset) return addMissed(d.sid, d.addset);
  if (d.addpick) return go({ addSid: d.addpick, screen: 'addpick' });
  if (d.delcardio) { if (confirm('Delete this cardio entry?')) { db.cardio = db.cardio.filter(s => s.id !== d.delcardio); save(); render(); } return; }
  if (b.closest('.seg') && b.dataset.v && !b.disabled) { b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); return; }
  const a = d.act; if (!a) return;
  const e = st.eid && ex(st.eid);
  switch (a) {
    case 'back':
      if (st.screen === 'log' && st.from === 'progress') return go({ tab: 'progress', screen: 'list' });
      return go({ screen: st.screen === 'log' ? st.from : ['recap', 'plans'].includes(st.screen) && activeSession() ? 'workout' : 'list' });
    case 'workout': return go({ tab: 'today', screen: 'workout' });
    case 'plans': return go({ screen: 'plans' });
    case 'newplan': return go({ pl: { id: null, name: '', ex: [] }, plFrom: 'plans', screen: 'planedit' });
    case 'planback': return go({ screen: st.plFrom });
    case 'saveplan': return savePlan();
    case 'delplan': {
      if (!confirm(`Delete "${st.pl.name}"? Your logged sets stay.`)) return;
      db.plans = db.plans.filter(p => p.id !== st.pl.id); save(); toast('Workout deleted'); return go({ screen: 'plans' });
    }
    case 'tolist': return go({ screen: 'list' });
    case 'backlog': return go({ screen: 'log' });
    case 'progback': return go({ screen: 'list' });
    case 'flip': if (st.muscle) { st.muscle = null; Body3D.focus(null); showMuscle(); } return Body3D.flip();
    case 'togmus': st.musOpen = !st.musOpen; return showMuscle();
    case 'togrec': return go({ recOpen: !st.recOpen });
    case 'settings': return go({ screen: 'settings' });
    case 'pickfav': st.pf = null; return go({ screen: 'pickfav' });
    case 'savefav': {
      for (const x of db.exercises) x.fav = st.pf.has(x.id);
      db.onboarded = true; st.pf = null; save(); toast('Favorites saved');
      return go({ screen: 'list', cat: 'Favorites' });
    }
    case 'finish': case 'viewrecap': {
      const s = activeSession() || resumableSession(); if (!s) return render();
      return go({ tab: s.end ? 'history' : 'today', screen: 'recap', sid: s.id, effort: s.effort ?? null });
    }
    case 'resume': {
      const s = resumableSession(); if (!s) return render();
      resumeSession(s); toast('Workout resumed'); return go({ tab: 'today', screen: 'workout' });
    }
    case 'fav': e.fav = !e.fav; save(); toast(e.fav ? 'Added to Favorites' : 'Removed from Favorites'); return render();
    case 'editex': return go({ screen: 'edit', editId: st.eid });
    case 'addex': return go({ screen: 'edit', editId: null });
    case 'saveex': return saveExercise();
    case 'hideex': ex(st.editId).hidden = true; save(); toast('Hidden'); return go({ screen: 'list' });
    case 'rminus': st.r = Math.max(1, st.r - 1); $('#repnum').textContent = st.r; return;
    case 'rplus': st.r = Math.min(100, st.r + 1); $('#repnum').textContent = st.r; return;
    case 'logset': return logSet();
    case 'fixback': return closeFix();
    case 'dayback': return go({ screen: 'day' });
    case 'savefix': return saveFix();
    case 'delfix': {
      if (!confirm('Delete this set?')) return;
      db.sets = db.sets.filter(s => s.id !== st.fix.id); save(); toast('Set deleted'); return closeFix();
    }
    case 'logcardio': return logCardio();
    case 'undo': {
      const s = activeSession(); const xs = s ? setsOf(s.id, e.id) : [];
      const x = xs[xs.length - 1];
      if (x) { db.sets = db.sets.filter(y => y !== x); save(); useSet(e, x); toast('Last set removed'); }   // its numbers stay up, to log it right
      return render();
    }
    case 'savews': {
      const s = recapSession(); if (s) { if (!s.end) s.end = Date.now(); delete s.auto; s.effort = st.effort; save(); }
      toast('Workout saved'); return go({ tab: 'history', screen: 'list', histMonth: null });   // where the finished card with Resume is
    }
    case 'discard': { const s = recapSession(); if (s) db.sessions = db.sessions.filter(x => x !== s); save(); return go({ screen: 'list' }); }
    case 'mprev': return go({ histMonth: new Date(st.histMonth.getFullYear(), st.histMonth.getMonth() - 1, 1) });
    case 'mnext': return go({ histMonth: new Date(st.histMonth.getFullYear(), st.histMonth.getMonth() + 1, 1) });
    case 'histedit': return go({ histEdit: !st.histEdit });
    case 'export': return exportData();
    case 'import': return $('#importfile').click();
  }
});
// Going back, by swiping right from the left edge (like iOS) or tapping "‹".
// The real previous screen is drawn underneath first, so it is there while the finger moves.
const backBtn = () => { const b = app.querySelector('header.top .iconbtn:first-child'); return b?.textContent.trim().startsWith('‹') ? b : null; };
function startPeek() {
  const btn = backBtn(), over = $('main'), dock = $('.dock'), el = c => Object.assign(document.createElement('div'), { className: c });
  const box = { top: over.offsetTop, left: over.offsetLeft, width: over.offsetWidth, height: over.offsetHeight }, y = over.scrollTop;
  peek = { over, dock, st: { ...st }, view: lastView, key: lastKey, sheet: el('sheet'), dim: el('peekdim') };
  btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));   // draws the previous screen before the old one
  peek.under = $('main'); peek.newDock = $('.dock');
  peek.newDock.style.display = 'none';
  over.classList.remove('enter-fwd', 'enter-back', 'fresh');
  over.classList.add('over'); peek.under.classList.add('under');
  for (const k in box) over.style[k] = box[k] + 'px';
  over.scrollTop = y;
  app.append(peek.dim, peek.sheet);
  peek.ready = true; movePeek(0);
}
// p: 0 = old screen in place, 1 = gone. The previous screen follows at a slower pace and brightens.
function movePeek(p, trans = 'none') {
  const { over, under, sheet, dim } = peek, W = app.clientWidth;
  for (const x of [over, under, sheet, dim]) x.style.transition = trans;
  over.style.transform = sheet.style.transform = `translate3d(${p * W}px,0,0)`;
  under.style.transform = `translate3d(${(p - 1) * .28 * W}px,0,0)`;
  dim.style.opacity = (1 - p) * .5;
  peek.p = p;
}
// Let go: glide on at the finger's speed (v in px per ms), either off the screen or back into place
function settlePeek(done, v) {
  const left = Math.max(1, Math.abs((done ? 1 : 0) - peek.p) * app.clientWidth), speed = Math.max(0, done ? v : -v);
  const ms = Math.round(Math.min(340, Math.max(170, speed ? 3 * left / speed : 340)));
  const y1 = Math.min(1, .2 * Math.max(1.5, speed * ms / left));
  peek.over.getBoundingClientRect();             // start from where the finger left it
  movePeek(done ? 1 : 0, `transform ${ms}ms cubic-bezier(.2,${y1.toFixed(3)},.2,1), opacity ${ms}ms ease-out`);
  peek.done = done; peek.timer = setTimeout(endPeek, ms + 20);
}
function endPeek() {
  const k = peek; peek = null; sw = null; clearTimeout(k.timer);
  for (const x of [k.sheet, k.dim]) x.remove();
  const keep = k.done ? k.under : k.over;
  if (k.done) { k.over.remove(); k.dock.remove(); k.newDock.style.display = ''; }
  else {
    k.under.remove(); k.newDock.remove();
    for (const x in st) if (!(x in k.st)) delete st[x];
    Object.assign(st, k.st); lastView = k.view; lastKey = k.key;
  }
  const y = keep.scrollTop;
  keep.classList.remove('over', 'under'); keep.removeAttribute('style'); keep.scrollTop = y;
}
let sw = null, swRaf = 0;
document.addEventListener('touchstart', e => {
  if (peek) { if (e.touches.length > 1) return; endPeek(); }   // a new touch during the glide: finish it at once
  const t = e.touches[0];
  sw = e.touches.length === 1 && t.clientX < 40 && backBtn()
    ? { x: t.clientX, y: t.clientY, dx: 0, lastX: t.clientX, lastT: e.timeStamp, v: 0, live: false } : null;
}, { passive: true, capture: true });
document.addEventListener('touchmove', e => {
  if (!sw) return; const t = e.touches[0];
  if (!sw.live) {
    const dx = t.clientX - sw.x, dy = Math.abs(t.clientY - sw.y);
    if (dy > 12 && dy > dx) { sw = null; return; }    // vertical scroll, let it go
    if (dx < 8) return;
    startPeek(); sw.live = true; sw.x = t.clientX;     // start from here, so the screen doesn't jump
  }
  const dt = Math.max(1, e.timeStamp - sw.lastT); sw.v = 0.7 * (t.clientX - sw.lastX) / dt + 0.3 * sw.v;
  sw.lastX = t.clientX; sw.lastT = e.timeStamp; sw.dx = Math.max(0, t.clientX - sw.x);
  if (!swRaf) swRaf = requestAnimationFrame(() => { swRaf = 0; if (sw?.live && peek) movePeek(Math.min(1, sw.dx / app.clientWidth)); });
}, { passive: true });
const swEnd = e => {
  if (!sw) return; const s = sw; sw = null; if (!s.live || !peek) return;
  cancelAnimationFrame(swRaf); swRaf = 0;
  movePeek(Math.min(1, s.dx / app.clientWidth));
  const v = e.timeStamp - s.lastT > 80 ? 0 : s.v;       // held still before letting go: no throw
  settlePeek(e.type === 'touchend' && v > -.15 && s.dx + v * 150 > app.clientWidth * .4, v);
};
document.addEventListener('touchend', swEnd); document.addEventListener('touchcancel', swEnd);
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

if (currentPlan()) st.cat = 'Plan';   // reopened during a saved workout
render();
window.startDevCodes?.({ app, st, ex, toast, isOn: () => !!db.settings.dev });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
