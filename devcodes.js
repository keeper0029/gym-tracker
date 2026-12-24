// Menu codes: with Settings → Menu codes on, every button and panel shows a short code
// (LOG-7) so an issue can name the exact spot. This file is the lookup table.
//
// To find a code: open its screen below, take the number, use the selector in that screen's
// function in app.js. HOME-7.3 is the third match of HOME-7 (.3 is only a position on screen).
// Rules: numbers are permanent. Never renumber or reuse one; new buttons get the next free number,
// and a removed button leaves a gap. A button missing here shows as "LOG-?".
//
// [number, kind, selector, name]   kind: button | area | each (repeats, gets a .position)
const DEV_CODES = {
  APP: { fn: 'render()', items: [   // on every screen
    [1, 'button', 'nav [data-tab="today"]', 'Today tab'],
    [2, 'button', 'nav [data-tab="history"]', 'History tab'],
    [3, 'button', 'nav [data-tab="progress"]', 'Progress tab'],
    // 4 and 5 were the workout bar above the tabs (now HOME-11 and LIVE-5)
  ] },
  HOME: { fn: 'todayScreen()', items: [
    [1, 'button', '[data-act="settings"]', 'Settings gear'],
    [2, 'button', '.banner [data-act="export"]', 'Export on the backup reminder'],
    // 3 and 4 moved to History: HIST-14 and HIST-15
    [5, 'each', '.banner', 'Banner'],
    [6, 'each', '.chip', 'Category'],
    [7, 'each', '[data-open]', 'Exercise row'],
    [8, 'button', '[data-act="addex"]', 'Add your own exercise'],
    [9, 'button', '[data-act="plans"]', 'Start a workout'],
    [10, 'button', '[data-planedit]', 'Edit this workout'],
    [11, 'button', '[data-act="workout"]', 'Live workout'],
  ] },
  PLAN: { fn: 'plansScreen()', items: [
    [1, 'button', 'header [data-act="back"]', 'Back'],
    [2, 'each', '[data-plan]', 'Workout to start'],
    [3, 'each', '[data-planedit]', 'Edit pencil'],
    [4, 'button', '[data-act="newplan"]', 'New custom workout'],
  ] },
  PLANEDIT: { fn: 'planEditScreen()', items: [
    [1, 'button', 'header [data-act="planback"]', 'Back'],
    [2, 'area', '#p-name', 'Name box'],
    [3, 'each', '[data-planex]', 'Exercise to pick'],
    [4, 'button', '[data-act="saveplan"]', 'Save workout'],
    [5, 'button', '[data-act="delplan"]', 'Delete this workout'],
  ] },
  PICK: { fn: 'pickFavScreen()', items: [
    [1, 'button', 'header [data-act="settings"]', 'Back'],
    [2, 'each', '[data-pf]', 'Exercise to pick'],
    [3, 'button', '[data-act="savefav"]', 'Save favorites'],
  ] },
  LOG: { fn: 'logScreen()', items: [
    [1, 'button', 'header [data-act="back"]', 'Back'],
    [2, 'button', '[data-act="fav"]', 'Favorite star'],
    [3, 'button', '[data-act="editex"]', 'Edit pencil'],
    [4, 'area', '.exhead', 'Exercise title'],
    [5, 'area', '.logpanel:has(.wheel)', 'Wheel panel'],
    [6, 'button', '[data-act="rminus"]', 'Reps minus'],
    [7, 'button', '[data-act="rplus"]', 'Reps plus'],
    [8, 'area', '.logpanel:has(.reps)', 'Reps panel'],
    [9, 'button', '[data-act="logset"]', 'Log set'],
    [10, 'button', '.btnrow [data-act="back"]', 'Done'],
    [11, 'button', '[data-act="undo"]', 'Undo last set'],
    [12, 'each', '.setlist, .fixsets', 'Set list'],
    [13, 'each', '[data-cfield]', 'Cardio field'],
    [14, 'button', '[data-act="logcardio"]', 'Log session'],
    [15, 'each', '[data-fixset]', 'Set to fix'],
  ] },
  LIVE: { fn: 'workoutScreen()', items: [
    [1, 'button', 'header [data-act="back"]', 'Back'],
    [2, 'area', '.livecard', 'Workout totals card'],
    [3, 'each', '[data-open]', 'Exercise in this workout'],
    [4, 'button', '[data-act="tolist"]', 'Add an exercise'],
    [5, 'button', '[data-act="finish"]', 'Finish workout'],
    [6, 'button', '[data-act="plans"]', 'Change workout'],
  ] },
  RECAP: { fn: 'recapScreen()', items: [
    [1, 'button', 'header [data-act="back"]', 'Back'],
    [2, 'area', '.bigcard', 'Totals card'],
    [3, 'each', '.list .row', 'Exercise line'],
    [4, 'each', '[data-effort]', 'Effort choice'],
    [5, 'button', '[data-act="savews"]', 'Save workout / Done'],
    [6, 'button', '.btnrow [data-act="back"]', 'Keep going'],
    [7, 'button', '[data-act="resume"]', 'Resume workout'],
    [8, 'button', '[data-act="discard"]', 'Discard empty workout'],
  ] },
  EDIT: { fn: 'editScreen()', items: [
    [1, 'button', 'header .iconbtn', 'Back'],
    [2, 'area', '#f-name', 'Name box'],
    [3, 'each', '#f-cat button', 'Category choice'],
    [4, 'each', '#f-kind button', 'Type choice'],
    [5, 'each', '[data-mrate]', 'Muscle worked'],
    [6, 'button', '[data-act="saveex"]', 'Save'],
    [7, 'button', '[data-act="hideex"]', 'Hide this exercise'],
  ] },
  SET: { fn: 'settingsScreen()', items: [
    [1, 'button', 'header [data-act="back"]', 'Back'],
    [2, 'each', '[data-wunit]', 'Weight units'],
    [3, 'each', '[data-dunit]', 'Distance units'],
    [4, 'each', '[data-step]', 'Weight wheel step'],
    [5, 'each', '[data-week]', 'Progress week'],
    [6, 'button', '[data-act="pickfav"]', 'Choose favorites'],
    [7, 'button', '[data-act="export"]', 'Export backup'],
    [8, 'button', '[data-act="import"]', 'Import'],
    [9, 'each', '[data-unhide]', 'Hidden exercise'],
    [10, 'each', '[data-dev]', 'Menu codes'],
  ] },
  // 1, 4, 5 and 7 were the Month / Week switch and the week list (removed 2026-12-22)
  HIST: { fn: 'historyScreen() / dayScreen()', items: [
    [2, 'button', '[data-act="mprev"]', 'Previous month'],
    [3, 'button', '[data-act="mnext"]', 'Next month'],
    [6, 'each', '.calgrid [data-day]', 'Calendar day'],
    // 8 was Delete set, now on the fix screen (FIX-7)
    [9, 'each', '[data-delcardio]', 'Delete cardio entry'],
    [10, 'each', '.list .exrow', 'Exercise in the day'],
    [11, 'each', '.list [data-day]', 'Workout in the list'],
    [12, 'button', 'header [data-act="back"]', 'Back'],
    [13, 'button', '[data-act="histedit"]', 'Edit / Done'],
    [14, 'button', '.banner [data-act="viewrecap"]', 'Recap on the finished card'],
    [15, 'button', '.banner [data-act="resume"]', 'Resume on the finished card'],
    [16, 'each', '.banner', 'Finished card'],
    [17, 'each', '[data-fixset]', 'Set to fix'],
    [18, 'each', '[data-addset]', 'Add a missed set'],
    [19, 'each', '[data-addpick]', 'Add an exercise you missed'],
  ] },
  FIX: { fn: 'fixScreen()', items: [
    [1, 'button', 'header [data-act="fixback"]', 'Back'],
    [2, 'area', '.logpanel:has(.wheel)', 'Wheel panel'],
    [3, 'button', '[data-act="rminus"]', 'Reps minus'],
    [4, 'button', '[data-act="rplus"]', 'Reps plus'],
    [5, 'area', '.logpanel:has(.reps)', 'Reps panel'],
    [6, 'button', '[data-act="savefix"]', 'Save changes / Add set'],
    [7, 'button', '[data-act="delfix"]', 'Delete this set'],
  ] },
  MISSED: { fn: 'addPickScreen()', items: [
    [1, 'button', 'header [data-act="dayback"]', 'Back'],
    [2, 'each', '[data-addset]', 'Exercise to add'],
  ] },
  PROG: { fn: 'progressScreen() / muscleInfo()', items: [
    [1, 'area', '#bodybox', '3D body'],
    [2, 'button', '[data-act="flip"]', 'Flip'],
    // 3 was the Hit hardest / Needs work pills, replaced by bars in panel 5
    [4, 'button', '.mhead [data-muscle]', 'Close muscle'],
    [5, 'area', '.mdetail', 'Muscle panel'],
    [6, 'button', '[data-act="togmus"]', 'All muscles'],
    [7, 'each', '.list [data-muscle]', 'Muscle bar'],
    [8, 'each', '.tile', 'Number tile'],
    [9, 'button', '[data-act="togrec"]', 'Records'],
    [10, 'each', '[data-prog]', 'Favorites / All'],
    [11, 'each', '[data-graph]', 'Record row'],
    [12, 'area', '.ideas', 'Exercises for this muscle'],
    [13, 'each', '.ideas [data-open]', 'Suggested exercise'],
  ] },
  GRAPH: { fn: 'graphScreen()', items: [
    [1, 'button', 'header [data-act="progback"]', 'Back'],
    [2, 'area', '.exhead', 'Exercise title'],
    [3, 'each', '[data-grange]', 'Time range'],
    [4, 'area', '.graph', 'Graph'],
    [5, 'each', '[data-gfilter]', 'Set filter'],
    [6, 'each', '.list .row', 'Past workout'],
    [7, 'area', '.gnote', 'What the graph shows'],
  ] },
};

// Called once by app.js, which keeps its state private
window.startDevCodes = ({ app, st, ex, toast, isOn }) => {
  const $ = (s, el) => el.querySelector(s);
  let layer = null, pill = null, picking = false, raf = 0;
  let marks = new Map();   // element -> { code, short, kind, name }

  const screenKey = () => st.screen === 'fixset' ? 'FIX' : st.screen === 'addpick' ? 'MISSED' : st.tab === 'history' ? (st.screen === 'recap' ? 'RECAP' : 'HIST')
    : st.tab === 'progress' ? (st.screen === 'graph' ? 'GRAPH' : 'PROG')
    : $('[data-act="savefav"]', app) ? 'PICK'
    : ({ log: 'LOG', workout: 'LIVE', recap: 'RECAP', edit: 'EDIT', settings: 'SET', plans: 'PLAN', planedit: 'PLANEDIT' })[st.screen] || 'HOME';

  function collect() {
    marks = new Map();
    const add = (key, root) => {
      if (!root) return;
      for (const [n, kind, sel, name] of DEV_CODES[key].items) {
        root.querySelectorAll(sel).forEach((el, i) => {
          if (marks.has(el)) return;
          const short = n + (kind === 'each' ? '.' + (i + 1) : '');
          marks.set(el, { code: key + '-' + short, short, kind, name });
        });
      }
    };
    const key = screenKey();
    add('APP', app); add(key, $('main', app));
    app.querySelectorAll('button').forEach(el => {
      if (!marks.has(el)) marks.set(el, { code: key + '-?', short: '?', kind: 'button', name: 'No code yet' });
    });
  }

  function draw() {
    raf = 0;
    if (!layer) return;
    const seen = [];
    for (const [el, m] of marks) {
      const r = el.getBoundingClientRect();
      const x0 = Math.max(0, r.left), x1 = Math.min(innerWidth, r.right), y0 = Math.max(0, r.top), y1 = Math.min(innerHeight, r.bottom);
      if (x1 - x0 < 8 || y1 - y0 < 8) continue;
      // Skip what is scrolled away or covered by a bar
      const hit = document.elementsFromPoint((x0 + x1) / 2, (y0 + y1) / 2).find(n => !n.closest('.devpill'));
      if (!hit || !(el.contains(hit) || (m.kind === 'area' && hit.contains(el)))) continue;
      const text = m.kind === 'each' && r.width < 64 ? m.short : m.code;
      const pos = m.kind === 'area' ? `right:${innerWidth - x1 + 4}px` : `left:${x0 + 2}px`;
      seen.push(`<span class="${m.kind === 'area' ? 'area' : ''}" style="${pos};top:${Math.max(0, r.top - 5)}px">${text}</span>`);
    }
    layer.innerHTML = seen.join('');
    const floor = $('.stickybar', app) || $('nav.tabs', app);
    pill.style.bottom = innerHeight - floor.getBoundingClientRect().top + 8 + 'px';
    pill.textContent = picking ? 'Tap anything · cancel' : 'Copy a code';
    pill.classList.toggle('on', picking);
  }
  const queue = () => { if (layer && !raf) raf = requestAnimationFrame(draw); };

  function sync() {
    if (!isOn()) { layer?.remove(); pill?.remove(); layer = pill = null; picking = false; return; }
    if (!layer) {
      layer = document.createElement('div'); layer.className = 'devlayer';
      pill = document.createElement('button'); pill.className = 'devpill';
      document.body.append(layer, pill);
    }
    collect(); queue();
  }

  async function copyCode(target) {
    let el = target; while (el && !marks.has(el)) el = el.parentElement;
    const m = marks.get(el), key = screenKey();
    let text = m ? `${m.code} (${m.name}` : `${key} (screen`;
    if (m?.kind === 'each' || m?.short === '?') {
      const t = (el.querySelector('.exname') || el).textContent.trim().replace(/\s+/g, ' ').slice(0, 40) || el.getAttribute('aria-label');
      if (t) text += ': ' + t;
    }
    text += ')';
    if ((key === 'LOG' || key === 'GRAPH') && ex(st.eid)) text += ' on ' + ex(st.eid).name;
    try { await navigator.clipboard.writeText(text); toast('Copied ' + (m ? m.code : key)); }
    catch (e) { toast(m ? m.code : key); }   // copying refused: at least show the code
  }

  // While picking, the app must not react to the tap (buttons, wheel, 3D body, swipe back)
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'touchend', 'click']) {
    window.addEventListener(type, ev => {
      const onPill = pill && ev.target === pill;
      if (type === 'click' && onPill) { picking = !picking; queue(); ev.stopPropagation(); return; }
      if (!picking || onPill) return;
      ev.stopPropagation();
      if (type === 'click') { ev.preventDefault(); picking = false; queue(); copyCode(ev.target); }
    }, { capture: true, passive: type !== 'click' });
  }
  for (const type of ['scroll', 'resize', 'touchmove', 'transitionend', 'animationend']) window.addEventListener(type, queue, { capture: true, passive: true });
  new MutationObserver(sync).observe(app, { childList: true, subtree: true });
  sync();
};
