// The web app of the athletes (drawings approved on 30/10/2026, docs/ruoli.md §6–§10). It computes nothing: it reads what the coach
// published and writes the athlete's own marks. Every text from the cloud goes on the page as text, never as markup.
import { Api, isOffline } from './api.js';
import { Demo } from './demo.js';
import { Store } from './store.js';
import { CHANNELS, HEALTH, drawProfile, drawTrack, drawRings, drawTrend, el, face } from './track.js';
import { COLORS, WORDS, alerts as rampAlerts, models as rampModels, notes as rampNotes, plan as rampPlan, shortTitle, where as rampWhere } from './ramp.js';

const LANES = ['ala', 'lat', 'aer', 'for', 'tec'], ZONES = ['sog', 'vo2'];
const DAY_NAMES = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];
const REASONS = ['Ferie', 'Studio', 'Esami', 'Lavoro', 'Altro'];
const CHANGES = ['Meno ripetizioni', 'Meno intensità', 'Più recupero', 'Meno tempo', 'Altro lavoro'];
const LEVELS = {
  sleep_quality: ['Sonno', ['Male', 'Così così', 'Bene', 'Benissimo']], sleep_band: ['Ore dormite', ['Meno di 6', '6–7', '7–8', '8 o più']],
  fatigue: ['Fatica', ['Tanta', 'Abbastanza', 'Poca', 'Nessuna']], soreness: ['Dolori muscolari', ['Tanti', 'Abbastanza', 'Pochi', 'Nessuno']],
  stress: ['Stress', ['Tanto', 'Abbastanza', 'Poco', 'Nessuno']],
};

// ---------------------------------------------------------------- days, as ISO strings in the time of the team
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date());
const utc = iso => new Date(iso + 'T12:00:00Z');
const add = (iso, n) => new Date(utc(iso).getTime() + n * 864e5).toISOString().slice(0, 10);
const weekday = iso => (utc(iso).getUTCDay() + 6) % 7;
const mondayOf = iso => add(iso, -weekday(iso));
const fmt = (iso, o) => new Intl.DateTimeFormat('it-IT', { timeZone: 'UTC', ...o }).format(utc(iso));
const dayMonth = iso => fmt(iso, { day: 'numeric', month: 'long' });
const longDay = iso => `${DAY_NAMES[weekday(iso)]} ${dayMonth(iso)}`;
const short = iso => fmt(iso, { day: 'numeric', month: 'short' });
const isRace = e => /gara|campionat/i.test(e.type || '');
const isAway = e => /^assenza$/i.test((e.type || '').trim());
const isVisit = e => /visita/i.test(e.type || '');
const eventName = x => x.replace(/^(\d+)m$/, '$1 m').replace(/^(\d+)x(\d+)$/, '$1×$2');
// A result as Dok writes it (races/Events.kt `value`, `format`): jumps and throws in metres, combined events in points, the rest
// is a time, «12,54» under a minute, then «2:14,52» and «1:05:30,00». The value is the number of seconds, metres or points.
const markUnit = ev => { const t = String(ev).trim().toLowerCase(); return /^(lungo|triplo|alto|asta|peso|disco|martello|giavellotto|vortex|pallina|maniglia)/.test(t) ? 'm' : /^(biathlon|triathlon|tetrathlon|pentathlon|esathlon|eptathlon|decathlon)/.test(t) ? 'pt' : 's'; };
function markValue(text) {
  const t = String(text ?? '').trim().toLowerCase().replace(/,/g, '.').replace(/(pt|punti|m)$/, '').trim(), parts = t.split(':');
  if (!t || parts.length > 3 || parts.some(x => x === '' || isNaN(+x))) return null;
  const v = parts.reduce((a, x) => a * 60 + +x, 0);
  return v > 0 ? v : null;
}
function markText(r) {
  const v = typeof r.value === 'number' && r.value > 0 ? r.value : markValue(r.mark), unit = markUnit(r.event), comma = x => x.replace('.', ',');
  if (v == null) return r.mark ?? '';
  if (unit === 'pt') return `${Math.round(v)} pt`;
  if (unit === 'm') return `${comma(v.toFixed(2))} m`;
  const cs = Math.round(v * 100 + 1e-6), hh = Math.floor(cs / 360000), mm = Math.floor(cs / 6000) % 60, ss = comma((cs % 6000 / 100).toFixed(2));
  if (cs < 6000) return ss;
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${ss.padStart(5, '0')}` : `${mm}:${ss.padStart(5, '0')}`;
}
const covers = (e, day) => e.start <= day && (e.end && e.end !== 'in corso' ? e.end : e.end === 'in corso' ? '9999' : e.start) >= day && (!e.days?.length || e.days.includes(weekday(day) + 1));

// ---------------------------------------------------------------- the page
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'bg') e.style.background = v;
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  e.append(...kids.flat(Infinity).filter(x => x != null && x !== false));
  return e;
}
const root = document.getElementById('app');
const params = new URLSearchParams(location.search), demo = params.has('demo');
const api = demo ? new Demo(today(), params.get('demo') === 'login') : new Api();
const store = new Store(demo ? 'dok-demo' : 'dok');
const S = { tab: 'pista', monday: mondayOf(today()), sel: weekday(today()), weeks: new Map(), wellness: new Map(), health: [], messages: [], races: [], reports: null, cal: 'week', month: today().slice(0, 7), form: null, login: { step: 'welcome' },
  queue: [], at: {}, offline: false };
// the cloud refused the session: the copies go, the marks still to send wait for the same account
api.refused = () => { store.clearCopies(); S.ready = false; S.weeks.clear(); };

let toastTimer;
function toast(text, ms = 3500) {
  document.querySelector('.toast')?.remove();
  const t = h('div', { class: 'toast', role: 'status' }, text);
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), ms);
}
async function run(work) {
  try { await work(); } catch (e) { toast(isOffline(e) ? "Senza rete: riprova quando c'è campo." : e.message); if (!api.signedIn) render(); }
}
function render() {
  const y = window.scrollY;
  root.replaceChildren(...screen());
  window.scrollTo(0, y);
}
const go = patch => { Object.assign(S, patch); render(); };

// ---------------------------------------------------------------- data: the cloud, and with no network the copy on the phone (§11)
/** The weeks kept on the phone: the last one, this one, the next one. */
const KEPT = () => { const m = mondayOf(today()); return [add(m, -7), m, add(m, 7)]; };
const SAVED = "Salvata sul telefono: parte appena c'è rete";

async function copy(key) {
  const c = await store.get(key);
  if (c) S.at[key] = c.at;
  return c?.data;
}
async function keep(key, data) { S.at[key] = Date.now(); await store.put(key, data); }

/** From the cloud, kept on the phone when [save]; with no network, the copy, if there is one. */
async function fresh(key, load, save = true) {
  let data;
  try { data = await load(); } catch (e) {
    if (!isOffline(e)) throw e;
    S.offline = true;
    const c = await copy(key);
    if (c === undefined) throw e;
    return c;
  }
  const was = S.offline;
  S.offline = false;
  if (save) await keep(key, data); else S.at[key] = Date.now();
  if (was && S.queue.length) setTimeout(() => run(async () => told(await sendQueue())));
  return data;
}

async function week(monday, force = false) {
  if (!force && S.weeks.has(monday)) return S.weeks.get(monday);
  const end = add(monday, 6);
  const c = await fresh(`week:${monday}`, async () => {
    const [w, ok] = await Promise.all([api.rpc('athlete_week', { p_from: monday, p_to: end }), S.me.health_ok ? api.wellness(monday, end) : []]);
    return { w, ok: ok || [] };
  }, KEPT().includes(monday)).catch(e => { throw isOffline(e) ? new Error('Questa settimana non è sul telefono: serve la rete.') : e; });
  S.weeks.set(monday, c.w);
  S.wellness.set(monday, c.ok);
  applyQueue();
  return c.w;
}
async function messages() { S.messages = await fresh('messages', () => api.rpc('athlete_messages')); applyQueue(); }
/** How they said they are, still open: only with the consent to the health data. */
async function health() { S.health = S.me.health_ok ? await fresh('health', () => api.health()) : []; applyQueue(); }

/** The copy first, so the app opens at once also with no network; then the cloud, the marks waiting and what to keep for later. */
async function start() {
  await sortStore();
  const me = await copy('me'), w = me && await copy(`week:${S.monday}`);
  if (w) {
    S.me = me; S.seat = await copy('seat');
    S.weeks.set(S.monday, w.w); S.wellness.set(S.monday, w.ok); S.messages = (await copy('messages')) || []; S.health = (await copy('health')) || [];
    applyQueue(); S.ready = true; render();
  }
  try {
    const now = await api.rpc('athlete_me');
    // signed in but in no team yet: the code of the coach is still to come
    if (!now) { await store.clearCopies(); S.ready = false; S.outside = true; S.login.joining = true; S.login.step = 'invite'; render(); return; }
    S.me = now; await keep('me', now);
    S.seat = await api.seat(); await keep('seat', S.seat);
  } catch (e) {
    if (!isOffline(e)) throw e;
    S.offline = true; S.stuck = !S.ready; render();
    return;
  }
  S.offline = false; S.stuck = false;
  await Promise.all([week(S.monday, true), messages(), health()]);
  S.ready = true;
  render();
  if (!demo) store.keepOn();
  told(await sendQueue());
  // what the athlete may want with no network later: the weeks around, the races, the last report
  Promise.allSettled([week(KEPT()[0], true), week(KEPT()[2], true), races(), lastReport(), shape()]);
}

/** The phone holds the copies of one account, and the weeks around today only. */
async function sortStore() {
  const id = api.userId, owner = await store.get('owner');
  if (owner && owner.data !== id) await store.clearCopies();
  await store.put('owner', id);
  for (const q of await store.queue()) if (q.user !== id) await store.remove(q.id); // someone else's: they cannot leave from this account
  S.queue = (await store.queue()).filter(q => q.user === id);
  for (const k of await store.keys()) if (k.startsWith('week:') && !KEPT().includes(k.slice(5))) await store.del(k);
}

/** The network is back, or the app is again in front: fresh data, then the marks waiting. */
async function resume() {
  if (!S.ready) return start();
  S.weeks.clear();
  await week(S.monday);
  await messages();
  await health();
  render();
  told(await sendQueue());
}

// ---------------------------------------------------------------- the marks of the athlete, on the phone first (§11)
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));

/** Kept on the phone, then sent with the ones before it. 'sent', or 'kept' when the network is missing or too slow to wait for (the
 * sending goes on behind); a no of the cloud is thrown. */
async function write(name, args) {
  const item = { name, args, at: new Date().toISOString(), user: api.userId };
  item.id = await store.add(item);
  S.queue.push(item);
  applyQueue();
  const going = sendQueue(), failed = await Promise.race([going, new Promise(ok => setTimeout(() => ok(null), 4000))]);
  if (!failed) { going.then(told); return 'kept'; }
  const mine = failed.find(f => f.item.id === item.id);
  told(failed.filter(f => f !== mine));
  if (mine) throw new Error(mine.message);
  return S.queue.some(q => q.id === item.id) ? 'kept' : 'sent';
}

let sending = null;
function sendQueue() { return sending ||= drain().finally(() => { sending = null; }); }

/** In order, until the network or the account stops it; a mark the cloud refuses is dropped, as it would refuse it again. */
async function drain() {
  const failed = [];
  let moved = false;
  for (const item of [...S.queue]) {
    try {
      try { await api.rpc(item.name, item.args); }
      catch (e) { if (e.status === 404 && (item.args.p_at !== undefined || (item.name === 'athlete_wellness' && item.args.p_note !== undefined))) { const { p_at, p_note, ...old } = item.args; await api.rpc(item.name, old); } else throw e; }
      S.offline = false;
    } catch (e) {
      if (isOffline(e)) { S.offline = true; break; }
      if (!api.signedIn || !e.status || e.status === 401 || e.status >= 500) break;
      failed.push({ item, message: e.message });
    }
    await store.remove(item.id);
    S.queue = S.queue.filter(q => q.id !== item.id);
    moved = true;
  }
  if (moved) {
    S.weeks.clear();
    try { await week(S.monday); await messages(); await health(); if (S.callups) await races(); } catch { /* the copy stays on screen */ }
    render();
  }
  return failed;
}

function told(failed) {
  if (failed.length) toast(`${failed.length === 1 ? 'Una segnatura non è partita' : `${failed.length} segnature non sono partite`}: ${failed[0].message}`);
}

/** What waits on the phone, drawn over what came from the cloud or from the copy. */
function applyQueue() {
  for (const item of S.queue) {
    const { name, args: a } = item;
    if (name === 'athlete_mark') for (const w of S.weeks.values()) {
      const s = w.sessions.find(x => x.id === a.p_workout);
      if (s) Object.assign(s, { did: a.p_did, rpe: a.p_rpe, note: a.p_note, pending: true });
    }
    if (name === 'athlete_wellness') {
      const m = mondayOf(a.p_day), list = S.wellness.get(m);
      if (list) S.wellness.set(m, list.filter(x => x.day !== a.p_day).concat({ day: a.p_day, sleep_quality: a.p_sleep_quality, sleep_band: a.p_sleep_band, fatigue: a.p_fatigue,
        soreness: a.p_soreness, stress: a.p_stress, mood: a.p_mood, health: a.p_health, note: a.p_note === undefined ? list.find(x => x.day === a.p_day)?.note : a.p_note || null, pending: true }));
    }
    if (name === 'athlete_health') {
      const was = S.health.find(x => x.id === a.p_id);
      S.health = [{ id: a.p_id, state: a.p_state, what: a.p_what, limits: a.p_limits || [], note: a.p_note, start_day: was?.start_day || item.at.slice(0, 10), until_day: a.p_until, ended_day: null, pending: true },
        ...S.health.filter(x => x.id !== a.p_id && x.state === 'stopped')];
    }
    if (name === 'athlete_health_end') S.health = S.health.filter(x => x.id !== a.p_id);
    if (name === 'athlete_absence') for (const [m, w] of S.weeks) {
      w.events = w.events.filter(e => e.id !== a.p_id);
      if (a.p_start <= add(m, 6) && (a.p_end || a.p_start) >= m) w.events.push({ id: a.p_id, title: a.p_reason, type: 'Assenza', start: a.p_start, end: a.p_end, place: null,
        days: a.p_days?.length ? a.p_days : null, mine: true, called_for: null, reserve_for: null, pending: true });
    }
    if (name === 'athlete_absence_remove') for (const w of S.weeks.values()) w.events = w.events.filter(e => e.id !== a.p_id);
    if (name === 'athlete_message_seen') { const m = S.messages.find(x => x.id === a.p_id); if (m) Object.assign(m, { seen: true, pending: true }); }
    if (name === 'athlete_callup_reply') {
      // a null note keeps the note there is, an empty one clears it (docs/convocazioni.md)
      const r = S.callups?.find(x => x.id === a.p_event);
      if (r) r.reply = a.p_answer == null ? null : { answer: a.p_answer, note: a.p_note === null ? r.reply?.note ?? null : a.p_note || null, at: item.at, pending: true };
    }
  }
}

// ---------------------------------------------------------------- the lanes
function lanesFor() {
  const used = new Set();
  for (const w of S.weeks.values()) for (const s of w.sessions) (s.view?.channels || []).forEach(c => used.add(c));
  return [...LANES.slice(0, 2), ...ZONES.filter(z => used.has(z)), ...LANES.slice(2)];
}
const stateOf = (s, day) => ({ DONE: 'd', PART: 'd', OTHER: 'm', ABSENT: 'x' }[s.did] || 'p');

function dayData(monday, i) {
  const day = add(monday, i), w = S.weeks.get(monday) || { sessions: [], events: [] }, lanes = {};
  for (const s of w.sessions.filter(x => x.date === day)) for (const c of s.view?.channels || []) lanes[c] = stateOf(s, day);
  const ev = w.events.filter(e => covers(e, day)), away = ev.find(isAway);
  const mood = (S.wellness.get(monday) || []).find(x => x.day === day);
  return { lanes, mood: mood?.mood, pain: (mood?.health || 0) > 0 || !!healthOn(day), ask: day === today() && !mood && !away, race: ev.some(isRace), visit: ev.some(isVisit), away: !!away, label: longDay(day) };
}

function legend(lanes) {
  const items = lanes.map((k, i) => h('span', {}, h('i', { bg: CHANNELS[k][1] }, String(i + 1)), CHANNELS[k][0].split(' ')[0]));
  if (S.me.health_ok) items.push(h('span', {}, h('i', { bg: HEALTH }, String(lanes.length + 1)), 'Salute'));
  return h('div', { class: 'legend' }, items);
}
const STATES = () => h('div', { class: 'states' }, [['s-d', 'fatta'], ['s-m', 'modificata'], ['s-x', 'non fatta'], ['s-p', 'programmata']].map(([c, t]) => h('span', {}, h('u', { class: c }), t)));

function weekBar() {
  const m = S.monday, now = mondayOf(today()), end = add(m, 6);
  const sub = m === now ? 'Questa settimana' : m === add(now, 7) ? 'Settimana prossima' : m === add(now, -7) ? 'Settimana scorsa' : null;
  const span = m.slice(5, 7) === end.slice(5, 7) ? `${fmt(m, { day: 'numeric' })} – ${dayMonth(end)}` : `${dayMonth(m)} – ${dayMonth(end)}`;
  const move = n => run(async () => { const next = add(S.monday, n); await week(next); go({ monday: next, form: null, sel: next === now ? weekday(today()) : 0 }); });
  return h('div', { class: 'week' },
    h('button', { class: 'arrow', 'aria-label': 'Settimana prima', onclick: () => move(-7) }, '‹'),
    h('div', {}, h('b', {}, span), h('small', {}, sub || ' ')),
    h('button', { class: 'arrow', 'aria-label': 'Settimana dopo', onclick: () => move(7) }, '›'));
}

// ---------------------------------------------------------------- Pista
function pista() {
  if (S.form?.what === 'wellness') return wellnessForm();
  if (S.form?.what === 'absence') return absenceForm();
  if (S.form?.what === 'health') return healthForm();
  const monday = S.monday, day = add(monday, S.sel), lanes = lanesFor(), w = S.weeks.get(monday);
  const sessions = w.sessions.filter(s => s.date === day), ev = w.events.filter(e => covers(e, day));
  const days = Array.from({ length: 7 }, (_, i) => dayData(monday, i));
  const race = ev.find(isRace), away = ev.find(isAway);
  const center = [fmt(day, { weekday: 'short' }).replace(/^./, c => c.toUpperCase()) + ' ' + fmt(day, { day: 'numeric' }),
    away ? 'Assente' : race ? 'Gara' : sessions[0]?.title?.split(':')[0] || 'Riposo'];
  const fresh = S.messages.filter(m => !m.seen), first = fresh[0];
  return [
    weekBar(),
    first && h('button', { class: 'strip', onclick: () => go({ tab: 'coach' }) }, whistle(24),
      h('span', {}, h('small', {}, `Da ${first.from || 'Coach'}` + (fresh.length > 1 ? ` · ${fresh.length} nuovi` : '')), first.text.slice(0, 70)), h('b', {}, '›')),
    S.me.health_ok && days[weekday(today())]?.ask && monday === mondayOf(today()) &&
      h('button', { class: 'strip', onclick: () => go({ form: { what: 'wellness', a: {} } }) }, h('span', {}, h('small', {}, 'Mezzo minuto'), 'Come stai oggi?'), h('b', {}, '›')),
    drawTrack({ lanes, days, today: monday === mondayOf(today()) ? weekday(today()) : null, sel: S.sel, center, health: S.me.health_ok, onDay: i => go({ sel: i, form: null }) }),
    legend(lanes),
    S.me.health_ok ? moodRow(day, !!away) : h('p', { class: 'lockline' }, icon(LOCK, 18), h('span', {}, '«Come stai» si apre quando la società registra il tuo consenso ai dati sulla salute.')),
    S.me.health_ok && healthRow(day),
    ...dayDetail(day, sessions, ev),
  ];
}

// ---------------------------------------------------------------- Come stai on the day touched (variant A of 11/11/2026)
const SHORT = { sleep_quality: 'Sonno', fatigue: 'Fatica', soreness: 'Dolori', stress: 'Stress' };
const moodOf = day => (S.wellness.get(mondayOf(day)) || []).find(x => x.day === day);
const moodWords = m => [`${SHORT.sleep_quality} ${LEVELS.sleep_quality[1][m.sleep_quality - 1]?.toLowerCase()}`, `${LEVELS.sleep_band[1][m.sleep_band - 1]} ore`,
  ...['fatigue', 'soreness', 'stress'].map(k => `${SHORT[k]} ${LEVELS[k][1][m[k] - 1]?.toLowerCase()}`), m.health > 0 && `dolore o malattia: ${m.health === 1 ? "un po'" : 'molto'}`, m.note && `«${m.note}»`].filter(Boolean).join(' · ');
const openMood = (day, m) => go({ form: { what: 'wellness', day, a: m ? { mood: m.mood, sleep_quality: m.sleep_quality, sleep_band: m.sleep_band, fatigue: m.fatigue, soreness: m.soreness, stress: m.stress, health: m.health, note: m.note || '' } : {} } });

/** How they felt on the day touched, to change; a day of the last week with no answer, to answer. Today with no answer has its strip. */
function moodRow(day, away) {
  const now = today(), m = moodOf(day), name = day === now ? 'oggi' : DAY_NAMES[weekday(day)].toLowerCase();
  if (day > now || day < add(now, -7)) return null;
  const row = m ? h('button', { class: 'moodrow', onclick: () => openMood(day, m) }, h('span', { class: 'f' }, faceSvg(m.mood, 34)),
      h('span', {}, day === now ? 'Come stai oggi' : `Come stavi ${name}`, h('small', {}, moodWords(m))), h('b', { class: 'link' }, 'Cambia ›'))
    : day < now && !away ? h('button', { class: 'moodrow', onclick: () => openMood(day, null) }, h('span', {}, `Come stavi ${name}?`, h('small', {}, 'Non hai risposto')), h('b', { class: 'link' }, 'Rispondi ›'))
    : null;
  // another day of this week still without an answer, the nearest
  const missing = Array.from({ length: 7 }, (_, i) => add(S.monday, 6 - i)).find(d => d !== day && d < now && d >= add(now, -7) && !moodOf(d)
    && !(S.weeks.get(S.monday)?.events || []).some(e => isAway(e) && covers(e, d)));
  return [row, m?.pending && pend(), missing && h('p', { class: 'sm hint' }, `${DAY_NAMES[weekday(missing)]} non hai risposto · tocca il giorno sulla pista per rispondere`)];
}
const faceSvg = (level, size) => { const s = el('svg', { viewBox: '0 0 60 60', width: size, height: size, 'aria-hidden': 'true' }); face(s, 30, 30, 28, level); return s; };

function whistle(size) {
  const svg = el('svg', { viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true' });
  el('path', { d: 'M3 9h11a6 6 0 1 1-6 7H6z', fill: '#FF9900' }, svg);
  el('path', { d: 'M14 9h7v3h-5', fill: '#FF9900' }, svg);
  el('circle', { cx: 13, cy: 15, r: 2, fill: '#10141A' }, svg);
  return svg;
}

function dayDetail(day, sessions, ev) {
  const out = [], now = today(), away = ev.find(isAway);
  if (away) out.push(absenceBox(away, day));
  for (const e of ev.filter(isRace)) out.push(raceBox(e));
  for (const e of ev.filter(x => isVisit(x))) out.push(h('div', { class: 'det' }, h('div', { class: 'title' }, e.title), h('small', {}, e.place)));
  for (const s of sessions) out.push(sessionBox(s, day, !!away));
  if (!sessions.length && !ev.length) out.push(h('div', { class: 'det' }, h('small', {}, longDay(day)), h('div', { class: 'title' }, 'Riposo')));
  if (day >= now && !away) out.push(h('button', { class: 'btn alt', onclick: () => go({ form: { what: 'absence', mode: 'day', start: day, end: day, days: [weekday(day) + 1], reason: 'Altro', note: '' } }) }, 'Non ci sarò'));
  return out;
}

function raceBox(e) {
  return h('div', { class: 'det' }, h('small', {}, [longDay(e.start), e.place].filter(Boolean).join(' · ')), h('div', { class: 'title' }, e.title), called(e),
    h('button', { class: 'link', onclick: () => run(async () => { await races(); go({ tab: 'gare', race: S.callups?.some(r => r.id === e.id) ? e.id : null }); }) }, 'Apri la gara ›'));
}

function called(e) {
  // the call-ups of 04/12/2026: the week has only the races where the athlete has a state; before c17 the old words
  if (e.state === 'possible') return h('div', {}, h('b', {}, 'Sei disponibile?'), h('small', {}, ' Rispondi dalla gara.'));
  if (e.state) return h('div', {}, h('b', {}, e.state === 'final' ? 'Sei convocato' : 'Convocazione provvisoria'),
    h('div', {}, (e.called_for || []).map(x => h('span', { class: 'chip', bg: '#FFE2B8' }, h('span', { class: 'ink' }, eventName(x)))), (e.reserve_for || []).map(x => h('span', { class: 'chip', bg: '#3D4653' }, `${eventName(x)} · riserva`))));
  if (e.called_for == null) return h('small', {}, 'Convocazione non ancora uscita');
  const main = e.called_for, res = e.reserve_for || [];
  if (!main.length && !res.length) return h('small', {}, 'Non sei tra i convocati');
  return h('div', {}, h('b', {}, 'Sei convocato'), h('div', {}, main.map(x => h('span', { class: 'chip', bg: '#FFE2B8' }, h('span', { class: 'ink' }, eventName(x)))), res.map(x => h('span', { class: 'chip', bg: '#3D4653' }, `${eventName(x)} · riserva`))));
}

function stops(view) {
  // the profile of the session over the stops (view version 6), in place of the squares of each run; an older drawing keeps its squares
  const drawn = view.profile?.parts?.length > 0;
  const list = view.stops.map((st, i) => h('div', { class: 'stop' }, h('em', { bg: CHANNELS[st.channel]?.[1] || '#7D8590' }, String(i + 1)),
    h('div', {}, h('b', {}, st.title), st.items?.length ? exercises(st.items) : st.detail && h('small', {}, st.detail),
      !drawn && st.squares?.length ? h('div', { class: 'squares' }, st.squares.map(c => h('i', { bg: CHANNELS[c]?.[1] || '#7D8590' }))) : null)));
  list.push(h('div', { class: 'stop' }, h('em', { class: 'finish' }), h('div', {}, h('b', {}, 'Arrivo'))));
  return [drawn && h('div', { class: 'profbox' }, drawProfile(view.profile)), h('div', { class: 'stops' }, list)];
}

// ---------------------------------------------------------------- the exercises of the gym (docs/ruoli.md §13)
// Dok puts in the stop the picture and the video the coach chose for each exercise (view version 5): the small picture and the
// phases of the movement, files of this site; the videos open out of the app, and there is no link to wger (the user,
// 18/11/2026). Only http and https links, and only pictures of the folder esercizi/.
const web = u => typeof u === 'string' && /^https?:\/\/\S+$/i.test(u) ? u : null;
const ownPicture = p => typeof p === 'string' && /^esercizi\/[a-z0-9_]+(-[1-9])?\.webp$/.test(p) ? p : null;

// An exercise with no picture has no box: the name takes the whole row (variant A of 16/11/2026).
function exercises(items) {
  const credits = [...new Set(items.filter(x => ownPicture(x.image)).map(x => x.credit).filter(Boolean))];
  return h('div', { class: 'exlist' }, items.map(x => h('div', { class: 'exrow' },
      ownPicture(x.image) && h('button', { class: 'thumb', 'aria-label': `Immagine: ${x.name}`, onclick: () => bigPicture(x) }, h('img', { src: x.image, alt: '' })),
      h('span', {}, h('b', {}, x.name), x.dose && h('small', {}, x.dose)),
      web(x.video) && h('a', { class: 'vid', href: web(x.video), target: '_blank', rel: 'noopener noreferrer' }, '▶ Video'))),
    credits.length > 0 && h('p', { class: 'credit' }, `Immagini: ${credits.join('; ')} · tocca un'immagine per ingrandirla`));
}

// one phase after the other (variant B of 16/11/2026): this long each, the fade in style.css
const PHASE_MS = 1100;

/** The picture large: its phases one after the other, by themselves; a tap stops them and starts them again. With the video.
 * Who asked the phone for less motion sees them still, and moves from one to the other with the dots. */
function bigPicture(x) {
  const frames = (Array.isArray(x.frames) ? x.frames.map(ownPicture).filter(Boolean) : []).slice(0, 9);
  if (!frames.length) frames.push(ownPicture(x.image));
  const imgs = frames.map((f, i) => h('img', { src: f, alt: i ? '' : x.name, class: i ? '' : 'on' }));
  const dots = frames.map((_, i) => h('button', { class: i ? '' : 'on', 'aria-label': `Fase ${i + 1} di ${frames.length}`, onclick: () => { stop(); show(i); } }));
  const say = h('span', {});
  let at = 0, timer = null;
  const show = i => { at = i; imgs.forEach((m, k) => m.classList.toggle('on', k === i)); dots.forEach((d, k) => d.classList.toggle('on', k === i)); };
  const tell = () => { say.textContent = timer ? 'si muove da sola · tocca per fermarla' : 'ferma · tocca per farla ripartire'; };
  const start = () => { if (!timer) timer = setInterval(() => show((at + 1) % frames.length), PHASE_MS); tell(); };
  const stop = () => { clearInterval(timer); timer = null; tell(); };
  const close = () => { stop(); box.remove(); };
  const many = frames.length > 1;
  const box = h('div', { class: 'big-drawing', role: 'dialog', 'aria-label': x.name, onclick: e => { if (e.target === box) close(); } },
    h('div', { class: 'sheet' }, h('div', { class: 'pic', onclick: () => many && (timer ? stop() : start()) }, imgs),
      many && h('div', { class: 'phases' }, dots, say),
      h('h2', {}, x.name), x.dose && h('p', { class: 'dose' }, x.dose),
      web(x.video) && h('a', { class: 'btn main', href: web(x.video), target: '_blank', rel: 'noopener noreferrer' }, '▶ Guarda come si fa'),
      x.credit && h('p', { class: 'credit' }, `Immagine: ${x.credit}, fatta con l'IA e controllata dal coach.${web(x.video) ? ' Il video si apre fuori da Dok Athlon.' : ''}`),
      h('button', { class: 'link', onclick: close }, 'Chiudi')));
  document.body.append(box);
  if (many && !matchMedia('(prefers-reduced-motion: reduce)').matches) start(); else tell();
}

const DID = { DONE: 'Fatta', PART: 'Fatta in parte', ABSENT: 'Non fatta', OTHER: 'Modificata' };

function sessionBox(s, day, away) {
  const note = S.messages.find(m => m.kind === 'SESSION' && m.workout === s.id), f = S.form?.id === s.id ? S.form : null, past = day <= today();
  return h('div', { class: 'det' },
    h('small', {}, longDay(day) + (day > today() ? ' · programmata' : '')), h('div', { class: 'title' }, s.title || 'Seduta'),
    (s.view?.channels || []).map(c => h('span', { class: 'chip sys', bg: CHANNELS[c]?.[1] }, CHANNELS[c]?.[0])),
    note && h('div', { class: 'note' }, whistle(20), h('div', {}, h('small', {}, `Da ${note.from || 'Coach'}`), note.text)),
    s.view?.note && h('p', {}, s.view.note),
    s.view?.stops?.length ? stops(s.view) : h('div', { class: 'text' }, s.text),
    f ? markForm(s, f) : past && !away ? markBox(s) : null);
}

function markBox(s) {
  if (s.by_coach) return h('p', {}, h('b', {}, `${DID[s.did] || 'Segnata'}`), h('small', {}, ' · dal coach') );
  if (s.did) return h('div', {}, h('p', {}, h('b', {}, DID[s.did]), s.rpe ? ` · sforzo ${s.rpe} su 10` : ''), s.pending && pend(), s.note && h('div', { class: 'text' }, s.note),
    h('div', { class: 'row' }, h('button', { class: 'link', onclick: () => go({ form: { id: s.id, did: s.did, rpe: s.rpe, note: s.note || '', picks: [] } }) }, 'Cambia ›')));
  const open = did => go({ form: { id: s.id, did, rpe: null, note: '', picks: [] } });
  return h('div', { class: 'btns' }, h('button', { class: 'btn main', onclick: () => open('DONE') }, 'Fatta'), h('button', { class: 'btn alt', onclick: () => open('OTHER') }, 'Modificata'),
    h('button', { class: 'btn quiet', onclick: () => saveMark(s.id, 'ABSENT', null, null) }, 'Non fatta'));
}

function saveMark(id, did, rpe, note) {
  return run(async () => {
    const how = await write('athlete_mark', { p_workout: id, p_did: did, p_rpe: rpe, p_note: note, p_at: new Date().toISOString() });
    S.form = null; render(); toast(how === 'sent' ? 'Segnata: la vede il coach' : SAVED);
  });
}

function markForm(s, f) {
  const change = f.did === 'OTHER', text = [...f.picks, f.note.trim()].filter(Boolean).join(': ');
  const ok = !change || !!text;
  return h('div', {},
    change && h('label', { class: 'q' }, 'Cosa hai cambiato?'),
    change && h('div', { class: 'picks' }, CHANGES.map(c => h('button', { class: 'pick' + (f.picks.includes(c) ? ' on' : ''), onclick: () => { f.picks = f.picks.includes(c) ? f.picks.filter(x => x !== c) : [...f.picks, c]; render(); } }, c))),
    change && h('input', { value: f.note, maxlength: 300, placeholder: 'Scrivilo qui, se vuoi', 'aria-label': 'Cosa hai cambiato', oninput: e => { f.note = e.target.value; } , onchange: render }),
    h('label', { class: 'q' }, 'Quanto è stata dura?'),
    h('div', { class: 'scale' }, Array.from({ length: 10 }, (_, i) => h('button', { class: f.rpe === i + 1 ? 'on' : '', onclick: () => { f.rpe = i + 1; render(); } }, String(i + 1)))),
    h('div', { class: 'row' }),
    h('button', { class: 'btn main', disabled: !ok, onclick: () => saveMark(s.id, f.did, f.rpe, change ? text : null) }, 'Salva'),
    h('div', { class: 'row' }, h('button', { class: 'link', onclick: () => go({ form: null }) }, 'Annulla')));
}

// ---------------------------------------------------------------- how they are, a state that lasts (docs/interfaccia.md §3, variant B of 24/11/2026)
const KINDS = [['malessere', 'Malessere'], ['dolore', 'Dolore'], ['infortunio', 'Infortunio'], ['malattia', 'Malattia']];
const LIMITS = [['correre forte', 'Correre forte'], ['saltare', 'Saltare'], ['pesi', 'Pesi']];
/** What they said holds on [day]: a stop until the coach lets them back, a «non al 100%» until its day, if it has one. */
const healthOn = day => S.health.find(x => !x.ended_day && x.start_day <= day && (x.state === 'stopped' || !x.until_day || day <= x.until_day));
const healthWords = x => [x.what, x.state !== 'stopped' && x.limits?.length && `non riesco a: ${x.limits.join(', ')}`, x.note && `«${x.note}»`,
  x.until_day ? `${x.state === 'stopped' ? 'previsto ' : ''}fino al ${dayMonth(x.until_day)}` : null].filter(Boolean).join(' · ');
const openHealth = x => go({ form: { what: 'health', id: x?.id, state: x?.state || 'limited', locked: x?.state === 'stopped', kind: x?.what || null, limits: x?.limits || [], note: x?.note || '',
  until: x?.until_day ? (x.until_day === today() ? 'today' : 'date') : x ? 'unknown' : 'today', date: x?.until_day || add(today(), 3) } });

/** Under «Come stai»: what they said and how to change it, or, today, the way to say it. */
function healthRow(day) {
  const x = healthOn(day), now = today();
  if (!x) return day === now ? h('button', { class: 'moodrow', onclick: () => openHealth(null) }, h('span', {}, 'Non stai bene?', h('small', {}, 'Un dolore, un malessere, un infortunio')), h('b', { class: 'link' }, 'Dillo al coach ›')) : null;
  const well = () => run(async () => { const how = await write('athlete_health_end', { p_id: x.id }); render(); toast(how === 'sent' ? 'Bene! Il coach lo vede in Dok' : SAVED); });
  return h('div', { class: 'det health' }, h('small', {}, 'Il coach lo sa'), h('div', { class: 'title' }, x.state === 'stopped' ? 'Sei fermo' : 'Non sei al 100%'), h('div', { class: 'text' }, healthWords(x)),
    x.pending && pend(),
    h('div', { class: 'row' }, h('button', { class: 'link', onclick: () => openHealth(x) }, 'Cambia ›'), x.state !== 'stopped' && h('button', { class: 'link', onclick: well }, 'Sto di nuovo bene ›')),
    x.state === 'stopped' && h('p', {}, h('small', {}, 'Quando rientri lo decide il coach.')));
}

function healthForm() {
  const f = S.form, stop = f.state === 'stopped';
  const ok = !!f.kind && (f.until !== 'date' || f.date >= today());
  const set = patch => { Object.assign(f, patch); render(); };
  const save = () => run(async () => {
    // the id made here: sent twice with no answer in between, it stays one
    const how = await write('athlete_health', { p_id: f.id || uuid(), p_state: f.state, p_what: f.kind, p_limits: stop ? [] : f.limits, p_note: f.note.trim() || null,
      p_until: f.until === 'today' ? today() : f.until === 'date' ? f.date : null });
    S.form = null; render(); toast(how === 'sent' ? 'Il coach lo vede in Dok' : SAVED);
  });
  return [
    h('button', { class: 'link', onclick: () => go({ form: null }) }, '‹ Annulla'), h('h1', {}, 'Come sei messo?'),
    h('div', { class: 'seg' }, [['limited', 'Non al 100%'], ['stopped', 'Fermo']].map(([s, t]) => h('button', { class: f.state === s ? 'on' : '', disabled: f.locked && s !== 'stopped', onclick: () => set({ state: s }) }, t))),
    h('p', { class: 'sm' }, stop ? 'Fermo: non ti alleni. Quando rientri lo decide il coach.' : 'Non al 100%: ti alleni, ma non riesci a fare tutto. Lo togli tu quando stai meglio.'),
    h('label', { class: 'q' }, 'Che cosa'), h('div', { class: 'picks' }, KINDS.map(([k, t]) => h('button', { class: 'pick' + (f.kind === k ? ' on' : ''), onclick: () => set({ kind: k }) }, t))),
    !stop && h('label', { class: 'q' }, 'Non riesco a'),
    !stop && h('div', { class: 'picks' }, LIMITS.map(([k, t]) => h('button', { class: 'pick' + (f.limits.includes(k) ? ' on' : ''), onclick: () => set({ limits: f.limits.includes(k) ? f.limits.filter(x => x !== k) : [...f.limits, k] }) }, t))),
    h('label', { class: 'q' }, 'Che cosa non va, se vuoi'), h('input', { value: f.note, maxlength: 300, placeholder: 'Per esempio: mi tira il flessore sinistro', 'aria-label': 'Che cosa non va', oninput: e => { f.note = e.target.value; } }),
    h('label', { class: 'q' }, stop ? 'Fino a quando, secondo te' : 'Fino a'),
    h('div', { class: 'seg' }, [['today', 'Oggi'], ['date', 'Una data'], ['unknown', 'Non so']].map(([u, t]) => h('button', { class: f.until === u ? 'on' : '', onclick: () => set({ until: u }) }, t))),
    f.until === 'date' && h('input', { type: 'date', value: f.date, min: today(), 'aria-label': 'Fino al', onchange: e => set({ date: e.target.value }) }),
    h('div', { class: 'row' }), h('button', { class: 'btn main', disabled: !ok, onclick: save }, 'Salva'),
    h('p', { class: 'sm' }, 'Vale subito. Lo vedete solo tu e i tuoi coach, non i genitori.'),
  ];
}

// ---------------------------------------------------------------- absences
function absenceBox(e, day) {
  const days = e.days?.map(d => DAY_NAMES[d - 1].toLowerCase()).join(', ');
  const when = days ? `Ogni ${days} fino al ${dayMonth(e.end)}` : e.end && e.end !== e.start ? `Dal ${dayMonth(e.start)} al ${dayMonth(e.end)}` : longDay(e.start);
  return h('div', { class: 'det' }, h('small', {}, longDay(day)), h('div', { class: 'title' }, `Assente: ${e.title.toLowerCase()}`), h('div', { class: 'text' }, when),
    e.pending && pend(),
    e.mine ? h('div', { class: 'row' },
      h('button', { class: 'link', onclick: () => go({ tab: 'pista', form: { what: 'absence', id: e.id, mode: e.days ? 'week' : e.end && e.end !== e.start ? 'span' : 'day', start: e.start, end: e.end || e.start, days: e.days || [weekday(e.start) + 1], reason: e.title, note: '' } }) }, 'Cambia ›'),
      h('button', { class: 'link', onclick: () => run(async () => { const how = await write('athlete_absence_remove', { p_id: e.id }); render(); toast(how === 'sent' ? 'Assenza tolta' : SAVED); }) }, 'Togli ›'))
      : h('p', {}, h('small', {}, 'Per cambiarla parla con il coach.')));
}

function absenceCount(f) {
  if (f.mode !== 'week' || !f.start || !f.end || f.end < f.start) return null;
  let n = 0;
  for (let d = f.start; d <= f.end; d = add(d, 1)) if (f.days.includes(weekday(d) + 1)) n++;
  return `${n} ${n === 1 ? 'giorno' : 'giorni'}`;
}

function absenceForm() {
  const f = S.form, min = add(today(), -7);
  const ok = f.start >= min && (f.mode === 'day' || (f.end && f.end >= f.start)) && (f.mode !== 'week' || f.days.length > 0);
  const set = patch => { Object.assign(f, patch); render(); };
  const save = () => run(async () => {
    // the id made here: sent twice with no answer in between, it stays one absence
    const how = await write('athlete_absence', { p_id: f.id || uuid(), p_start: f.start, p_end: f.mode === 'day' ? null : f.end, p_days: f.mode === 'week' ? f.days : null, p_reason: f.reason, p_note: f.note.trim() || null });
    S.form = null; render(); toast(how === 'sent' ? 'Il coach la vede in Dok' : SAVED);
  });
  return [
    h('button', { class: 'link', onclick: () => go({ form: null }) }, '‹ Annulla'), h('h1', {}, "Segna un'assenza"),
    h('div', { class: 'seg' }, [['day', 'Un giorno'], ['span', 'Periodo'], ['week', 'Ogni settimana']].map(([m, t]) => h('button', { class: f.mode === m ? 'on' : '', onclick: () => set({ mode: m }) }, t))),
    f.mode === 'week' && h('label', { class: 'q' }, 'Quali giorni'),
    f.mode === 'week' && h('div', { class: 'wd' }, ['L', 'M', 'M', 'G', 'V', 'S', 'D'].map((t, i) => h('button', { class: f.days.includes(i + 1) ? 'on' : '', 'aria-label': DAY_NAMES[i], onclick: () => set({ days: f.days.includes(i + 1) ? f.days.filter(d => d !== i + 1) : [...f.days, i + 1].sort() }) }, t))),
    h('div', { class: f.mode === 'day' ? '' : 'two' },
      h('div', {}, h('label', { class: 'q' }, f.mode === 'day' ? 'Giorno' : 'Dal'), h('input', { type: 'date', value: f.start, min, onchange: e => set({ start: e.target.value }) })),
      f.mode !== 'day' && h('div', {}, h('label', { class: 'q' }, 'Fino al'), h('input', { type: 'date', value: f.end, min: f.start, onchange: e => set({ end: e.target.value }) }))),
    h('label', { class: 'q' }, 'Motivo'), h('div', { class: 'picks' }, REASONS.map(r => h('button', { class: 'pick' + (f.reason === r ? ' on' : ''), onclick: () => set({ reason: r }) }, r))),
    h('label', { class: 'q' }, 'Nota per il coach, se vuoi'), h('input', { value: f.note, maxlength: 300, oninput: e => { f.note = e.target.value; } }),
    absenceCount(f) && h('p', { class: 'sm' }, absenceCount(f)),
    h('div', { class: 'row' }), h('button', { class: 'btn main', disabled: !ok, onclick: save }, 'Salva'), h('p', { class: 'sm' }, 'Il coach la vede subito in Dok. Per un malessere o un infortunio usa «Non stai bene?» sotto la pista.'),
  ];
}

// ---------------------------------------------------------------- Come stai
function wellnessForm() {
  const a = S.form.a, day = S.form.day || today(), done = Object.keys(LEVELS).every(k => a[k]) && a.mood && a.health != null;
  const set = (k, v) => { a[k] = v; render(); };
  const face4 = v => { const s = el('svg', { viewBox: '0 0 60 60', width: '100%', 'aria-hidden': 'true' }); face(s, 30, 30, 26, v); return s; };
  const save = () => run(async () => {
    const how = await write('athlete_wellness', { p_day: day, p_sleep_quality: a.sleep_quality, p_sleep_band: a.sleep_band, p_fatigue: a.fatigue, p_soreness: a.soreness, p_stress: a.stress, p_mood: a.mood, p_health: a.health,
      p_note: (a.note || '').trim() });
    S.form = null; render(); toast(how === 'sent' ? 'Grazie! La tua faccina è sulla pista' : SAVED);
  });
  return [
    h('button', { class: 'link', onclick: () => go({ form: null }) }, '‹ Annulla'), h('h1', {}, day === today() ? 'Come stai?' : `Come stavi ${DAY_NAMES[weekday(day)].toLowerCase()}?`),
    day !== today() && h('p', { class: 'sm' }, `${longDay(day)}: puoi rispondere o cambiare fino a una settimana dopo.`),
    h('label', { class: 'q' }, 'Umore'), h('div', { class: 'faces' }, [1, 2, 3, 4].map(v => h('button', { class: a.mood === v ? 'on' : '', 'aria-label': `Umore ${v} su 4`, onclick: () => set('mood', v) }, face4(v)))),
    Object.entries(LEVELS).map(([k, [label, words]]) => [h('label', { class: 'q' }, label),
      h('div', { class: 'picks' }, words.map((w, i) => h('button', { class: 'pick' + (a[k] === i + 1 ? ' on' : ''), onclick: () => set(k, i + 1) }, w)))]),
    h('label', { class: 'q' }, 'Hai un dolore o una malattia che ti limita?'),
    h('div', { class: 'picks' }, ['No', "Un po'", 'Molto'].map((w, i) => h('button', { class: 'pick' + (a.health === i ? ' on' : ''), onclick: () => set('health', i) }, w))),
    // a free line for the coach, with the answers of the day (24/11/2026)
    h('label', { class: 'q' }, 'Vuoi dire qualcosa al coach?'),
    h('input', { value: a.note || '', maxlength: 200, placeholder: 'Se vuoi, scrivilo qui', 'aria-label': 'Qualcosa da dire al coach', oninput: e => { a.note = e.target.value; } }),
    h('div', { class: 'row' }), h('button', { class: 'btn main', disabled: !done, onclick: save }, 'Salva'),
    h('p', { class: 'sm' }, 'Le risposte le vedete solo tu e i tuoi coach, non i genitori.'),
  ];
}

// ---------------------------------------------------------------- Forma (was «Calendario»): the form, the week, the month
function forma() {
  return [
    h('div', { class: 'seg' }, [['form', 'Forma'], ['week', 'Settimana'], ['month', 'Mese']].map(([m, t]) => h('button', { class: S.cal === m ? 'on' : '', onclick: () => { if (m === 'month') openMonth(S.month); else go({ cal: m }); } }, t))),
    h('div', { class: 'row' }),
    ...(S.cal === 'form' ? formView() : S.cal === 'week' ? straight() : monthView()),
    // the report of the coach, at the end of Forma (variant B of 04/12/2026: «Scheda» left the bar)
    h('h2', {}, 'Il tuo report'),
    h('button', { class: 'item tool-row', onclick: openScheda }, icon(DOC, 30),
      h('span', {}, h('b', {}, 'Il tuo report'), h('small', {}, S.lastReport ? `Da ${S.lastReport.from} · ${dayMonth(S.lastReport.date)}` : 'Quello che ti manda il coach')), '›'),
  ];
}

/** The form Dok published for them (docs/ruoli.md §12), or null; a cloud without the function yet (before c8) has none. */
async function shape() {
  S.fit = await fresh('form', () => api.rpc('athlete_form').catch(e => { if (e.status === 404) return null; throw e; }));
}
function openForma() {
  run(async () => {
    try { await shape(); } catch (e) { if (!isOffline(e)) throw e; }
    S.lastReport = await copy('report');
    go({ tab: 'forma', form: null, cal: S.fit ? 'form' : 'week' });
  });
}

// The form (variant A of 12/11/2026): Dok computes it and chooses the words, here it is only drawn. No load in real units.
const TREND = { up: ['In crescita', 'M6 32L24 22L34 26L52 9M41 8h12v12'], flat: ['Stabile', 'M6 20h46M42 10l10 10l-10 10'], down: ['In calo', 'M6 9L24 19L34 15L52 32M41 33h12v-12'] };
const TIRED = { low: ['Bassa', 27], usual: ['Nel tuo solito', 80], above: ['Sopra il tuo solito', 133] };
const LEVEL = { above: '▲ sopra', usual: '● nel solito', below: '▼ sotto' };

function formView() {
  const f = S.fit;
  if (!f?.points?.length) return [h('p', { class: 'center' }, S.offline ? 'La tua forma si vede con la rete.' : 'La tua forma arriva quando il tuo coach la calcola in Dok.')];
  const now = today(), mood = S.me.health_ok ? moodOf(now) : null, days = f.race ? Math.round((utc(f.race.date) - utc(now)) / 864e5) : -1;
  const [trend, path] = TREND[f.trend] || TREND.flat, [tired, needle] = TIRED[f.fatigue] || TIRED.usual, lanes = lanesFor();
  const arrow = el('svg', { viewBox: '0 0 60 40', width: 60, height: 40, 'aria-hidden': 'true' });
  el('path', { d: path, fill: 'none', stroke: '#FF9900', 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, arrow);
  const howAreYou = () => run(async () => { await week(mondayOf(now)); Object.assign(S, { tab: 'pista', monday: mondayOf(now), sel: weekday(now) }); openMood(now, mood); });
  return [
    h('h1', {}, 'La tua forma'),
    days >= 0 && h('div', { class: 'racepill' }, h('b', {}, `⚑ ${f.race.title}`), h('span', {}, days === 0 ? 'oggi' : days === 1 ? 'domani' : `tra ${days} giorni`)),
    h('div', { class: 'tiles' },
      h('div', { class: 'tile' }, h('small', {}, 'Forma'), arrow, h('b', {}, trend)),
      h('div', { class: 'tile' }, h('small', {}, 'Fatica'), gauge(needle), h('b', {}, tired)),
      S.me.health_ok && h('button', { class: 'tile', onclick: howAreYou }, h('small', {}, 'Come stai'), mood ? faceSvg(mood.mood, 40) : h('span', { class: 'ask' }, '?'), h('b', {}, mood ? 'Oggi' : 'Rispondi'))),
    h('div', { class: 'card' }, h('h2', {}, `Ultime ${f.points.length} settimane` + (days >= 0 ? ' e verso la gara' : '')), formChart(f),
      h('div', { class: 'lg' }, h('span', {}, h('i', {}), 'forma dal lavoro fatto'), f.ahead?.length > 0 && h('span', {}, h('i', { class: 'dash' }), 'attesa, se segui il piano'), h('span', {}, h('i', { class: 'bar' }), 'fatica'))),
    f.systems?.length > 0 && h('div', { class: 'card' }, h('h2', {}, 'Sistema per sistema, oggi'),
      f.systems.filter(x => CHANNELS[x.channel]).map((x, i) => {
        const [name, color] = CHANNELS[x.channel], bar = h('u', { bg: color }), n = lanes.indexOf(x.channel);
        bar.style.width = `${Math.min(100, Math.max(4, x.form / 125 * 100))}%`;
        return h('div', { class: 'sysrow' }, h('i', { bg: color }, String(n < 0 ? i + 1 : n + 1)), h('span', {}, name.split(' ')[0]), h('div', { class: 'lvl' }, bar, h('em', {})), h('small', {}, LEVEL[x.level] || ''));
      }),
      h('p', { class: 'sm' }, 'La riga bianca è il tuo solito.')),
    h('p', { class: 'sm note2' }, 'È una stima dal lavoro che hai fatto e da quello in programma, non una misura. Cosa fare lo decide il tuo coach.'),
    h('p', { class: 'sm note2' }, `Calcolata da Dok ${f.at === now ? 'oggi' : `il ${dayMonth(f.at)}`}.`),
  ];
}

/** The word of the fatigue as a needle: left low, middle the usual, right above it. */
function gauge(x) {
  const cx = 30, cy = 36, r = 26, ang = t => Math.PI * (1 - t / 160);
  const p = (t, rr = r) => [(cx + rr * Math.cos(ang(t))).toFixed(1), (cy - rr * Math.sin(ang(t))).toFixed(1)];
  const svg = el('svg', { viewBox: '0 0 60 40', width: 60, height: 40, 'aria-hidden': 'true' });
  const arc = (a, b, c) => el('path', { d: `M${p(a).join(' ')} A${r} ${r} 0 0 1 ${p(b).join(' ')}`, fill: 'none', stroke: c, 'stroke-width': 6, 'stroke-linecap': 'round' }, svg);
  arc(0, 160, '#3D4653'); arc(53, 107, '#C4CAD1');
  const [x2, y2] = p(x, r - 7);
  el('line', { x1: cx, y1: cy, x2, y2, stroke: '#fff', 'stroke-width': 3, 'stroke-linecap': 'round' }, svg);
  el('circle', { cx, cy, r: 3.5, fill: '#fff' }, svg);
  return svg;
}

/** The form from what was done (full line), the one expected to the race (dots), the fatigue (columns): by date, on the scale Dok gives. */
function formChart(f) {
  const pts = f.points, ahead = f.ahead || [], all = [...pts, ...ahead], now = pts[pts.length - 1], t = d => utc(d).getTime();
  const t0 = t(pts[0].day), t1 = Math.max(t(all[all.length - 1].day), f.race ? t(f.race.date) : 0), X = d => 30 + (t(d) - t0) / Math.max(t1 - t0, 864e5) * 276;
  const [lo, hi] = f.usual || [100, 100], values = all.map(x => x.form).concat(lo, hi), min = Math.min(...values) - 6, max = Math.max(...values) + 6;
  const Y = v => 112 - (v - min) / (max - min) * 92, top = Math.max(130, ...all.map(x => x.fatigue || 0));
  const xs = all.map(x => X(x.day)), width = Math.min(18, ...xs.slice(1).map((x, i) => (x - xs[i]) * 0.62));
  const svg = el('svg', { viewBox: '0 0 336 196', class: 'chart', role: 'img', 'aria-label': 'La tua forma nelle ultime settimane, quella attesa e la fatica' });
  if (hi > lo) {
    el('rect', { x: 18, y: Y(hi), width: 306, height: Y(lo) - Y(hi), fill: '#fff', 'fill-opacity': 0.07, rx: 4 }, svg);
    el('text', { x: 22, y: Y(hi) - 5, fill: '#8B939D', 'font-size': 10 }, svg, 'il tuo solito');
  }
  el('line', { x1: X(now.day), y1: 16, x2: X(now.day), y2: 172, stroke: '#56606B', 'stroke-dasharray': '2 3' }, svg);
  if (f.race && t(f.race.date) >= t(now.day)) {
    el('line', { x1: X(f.race.date), y1: 16, x2: X(f.race.date), y2: 172, stroke: '#FF9900', 'stroke-opacity': 0.6 }, svg);
    el('text', { x: Math.min(X(f.race.date), 312), y: 11, fill: '#FFC36B', 'font-size': 11, 'text-anchor': 'middle' }, svg, '⚑ gara');
  }
  const line = (list, more) => el('polyline', { points: list.map(x => `${X(x.day).toFixed(1)},${Y(x.form).toFixed(1)}`).join(' '), fill: 'none', stroke: '#FF9900', 'stroke-width': 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', ...more }, svg);
  line(pts, {});
  if (ahead.length) line([now, ...ahead], { 'stroke-dasharray': '1 6' });
  el('circle', { cx: X(now.day), cy: Y(now.form), r: 5.5, fill: '#FF9900', stroke: '#10141A', 'stroke-width': 2 }, svg);
  const column = (x, look) => { const tall = (x.fatigue || 0) / top * 38; el('rect', { x: X(x.day) - width / 2, y: 170 - tall, width, height: tall, rx: 3, ...look }, svg); };
  pts.forEach(x => column(x, { fill: '#6F7B8A' }));
  ahead.forEach(x => column(x, { fill: 'none', stroke: '#6F7B8A', 'stroke-dasharray': '3 3' }));
  const weeks = Math.round((t(now.day) - t0) / (7 * 864e5));
  if (weeks > 0) el('text', { x: X(pts[0].day), y: 188, fill: '#8B939D', 'font-size': 10, 'text-anchor': 'middle' }, svg, `${weeks} sett. fa`);
  el('text', { x: X(now.day), y: 188, fill: '#fff', 'font-size': 10, 'text-anchor': 'middle' }, svg, 'oggi');
  return svg;
}

function straight() {
  const m = S.monday, lanes = lanesFor(), now = today(), days = Array.from({ length: 7 }, (_, i) => dayData(m, i)), w = S.weeks.get(m);
  const cells = [h('span', {})];
  ['L', 'M', 'M', 'G', 'V', 'S', 'D'].forEach((d, i) => cells.push(h('u', { class: add(m, i) === now ? 'now' : '' }, d)));
  const pick = i => () => go({ tab: 'pista', sel: i, form: null });
  lanes.forEach(k => {
    cells.push(h('span', {}, CHANNELS[k][0].split(' ')[0]));
    days.forEach((d, i) => {
      const st = d.lanes[k], c = CHANNELS[k][1], b = h('button', { 'aria-label': `${d.label}: ${CHANNELS[k][0]}`, onclick: pick(i) });
      if (st === 'd') b.style.background = c;
      if (st === 'p') { b.style.background = c; b.style.opacity = 0.5; }
      if (st === 'm') b.style.background = `repeating-linear-gradient(45deg, ${c} 0 4px, #3B2A28 4px 8px)`;
      if (st === 'x') { b.style.background = '#10141A'; b.style.outline = '2px solid #8B939D'; b.style.outlineOffset = '-2px'; }
      cells.push(b);
    });
  });
  if (S.me.health_ok) {
    cells.push(h('span', {}, 'Salute'));
    days.forEach((d, i) => {
      const b = h('button', { 'aria-label': `${d.label}: salute`, onclick: pick(i) });
      if (d.mood) { const s = el('svg', { viewBox: '0 0 60 60', 'aria-hidden': 'true' }); face(s, 30, 30, 28, d.mood); b.append(s); } else if (d.ask) b.append('?');
      cells.push(b);
    });
  }
  const out = [weekBar(), h('div', { class: 'grid' }, cells), STATES()];
  const list = [...w.events].sort((a, b) => a.start.localeCompare(b.start));
  list.forEach(e => out.push(eventItem(e)));
  if (now >= add(m, 6)) out.push(...recap(m, lanes));
  return out;
}

/** The week done, on its Sunday and after. */
function recap(m, lanes) {
  const w = S.weeks.get(m), share = {}, count = c => { share[c] = share[c] || [0, 0]; return share[c]; };
  for (const s of w.sessions) for (const c of s.view?.channels || []) { count(c)[1]++; if (s.did && s.did !== 'ABSENT') count(c)[0]++; }
  const done = w.sessions.filter(s => s.did && s.did !== 'ABSENT').length, moods = (S.wellness.get(m) || []).filter(x => x.mood).length;
  return [h('h2', {}, 'La tua settimana'), drawRings({ lanes, share, center: [`${done} su ${w.sessions.length}`, 'sedute fatte'], health: S.me.health_ok, healthShare: moods / 7 }),
    h('div', { class: 'legend' }, lanes.map(k => h('span', {}, h('i', { bg: CHANNELS[k][1] }), `${CHANNELS[k][0].split(' ')[0]} ${(share[k] || [0, 0]).join('/')}`)))];
}

function openMonth(month) {
  run(async () => {
    const first = month + '-01', from = mondayOf(first), to = add(from, 41);
    S.monthData = await api.rpc('athlete_week', { p_from: from, p_to: to });
    go({ cal: 'month', month });
  });
}

function monthView() {
  const first = S.month + '-01', from = mondayOf(first), d = S.monthData, now = today(), cells = ['L', 'M', 'M', 'G', 'V', 'S', 'D'].map(x => h('u', {}, x));
  const shift = n => { const [y, m] = S.month.split('-').map(Number), t = new Date(Date.UTC(y, m - 1 + n, 15)); openMonth(t.toISOString().slice(0, 7)); };
  for (let i = 0; i < 42; i++) {
    const day = add(from, i), ev = d.events.filter(e => covers(e, day)), mine = d.sessions.filter(s => s.date === day);
    const cls = [day.slice(0, 7) !== S.month && 'out', day === now && 'now', ev.some(isAway) && 'away'].filter(Boolean).join(' ');
    const open = () => run(async () => { const m = mondayOf(day); await week(m); go({ tab: 'pista', monday: m, sel: weekday(day), form: null }); });
    cells.push(h('button', { class: cls, 'aria-label': longDay(day), onclick: open }, String(Number(day.slice(8))), h('br'),
      mine.flatMap(s => (s.view?.channels || []).map(c => h('i', { bg: CHANNELS[c]?.[1], class: s.did ? '' : 'p' }))),
      ev.some(isRace) && h('em', { class: 'flag' }, '⚑'), ev.some(isVisit) && h('em', { class: 'flag' }, '+')));
  }
  const list = d.events.filter(e => e.start.slice(0, 7) === S.month || (isAway(e) && covers(e, first)));
  return [
    h('div', { class: 'week' }, h('button', { class: 'arrow', 'aria-label': 'Mese prima', onclick: () => shift(-1) }, '‹'),
      h('b', {}, fmt(first, { month: 'long', year: 'numeric' }).replace(/^./, c => c.toUpperCase())), h('button', { class: 'arrow', 'aria-label': 'Mese dopo', onclick: () => shift(1) }, '›')),
    h('div', { class: 'row' }), h('div', { class: 'cal' }, cells),
    h('div', { class: 'row' }), h('button', { class: 'btn alt', onclick: () => go({ tab: 'pista', form: { what: 'absence', mode: 'day', start: today(), end: today(), days: [weekday(today()) + 1], reason: 'Altro', note: '' } }) }, '+ Assenza'),
    list.map(eventItem),
  ];
}

function eventItem(e) {
  const sub = isAway(e) ? (e.days ? `Ogni ${e.days.map(x => DAY_NAMES[x - 1].toLowerCase()).join(', ')} fino al ${dayMonth(e.end)}` : e.end ? `Fino al ${dayMonth(e.end)}` : 'Assente')
    : isRace(e) ? [e.place, e.state ? CALL[e.state][2] : e.called_for == null ? 'convocazione non ancora uscita' : e.called_for.length ? 'sei convocato' : null].filter(Boolean).join(' · ') : e.place;
  return h('div', { class: 'item' }, h('b', {}, short(e.start)), h('div', {}, isAway(e) ? `Assente: ${e.title.toLowerCase()}` : e.title, sub && h('small', {}, sub)));
}

// ---------------------------------------------------------------- Gare: the call-ups (docs/convocazioni.md, decided on 04/12/2026)
// Only the races where the coach has given the athlete a state: «Sei disponibile?» (possible), provisional, final. The athlete answers
// «Ci sono» or «Non posso», with a note, until the day of the race; the answer goes through the queue like the marks.
const CALL = { possible: ['Sei disponibile?', '#FFD54F', 'sei disponibile?'], provisional: ['Convocazione provvisoria', '#62BDF5', 'convocazione provvisoria'],
  final: ['Convocazione definitiva', '#69F0AE', 'sei convocato'] };
const callTag = st => h('span', { class: 'callup', bg: (CALL[st] || CALL.final)[1] }, (CALL[st] || CALL.final)[0]);
const raceEnd = r => r.end || r.start;
const raceWhen = r => r.end && r.end !== r.start ? `Da ${longDay(r.start).toLowerCase()} a ${longDay(r.end).toLowerCase()}` : longDay(r.start);
const fidalLink = u => typeof u === 'string' && /^https:\/\/([a-z0-9-]+\.)*fidal\.it(\/|$)/i.test(u) ? u : null;
/** Their events with the time if the coach wrote it, and the relays with the leg or «riserva». */
function callChips(r) {
  const relays = r.relays || [], solo = (r.events || []).filter(x => !relays.some(y => y.event === x));
  if (!solo.length && !relays.length) return null;
  return h('div', { class: 'chips' }, solo.map(x => h('span', { class: 'chip', bg: '#FFE2B8' }, h('span', { class: 'ink' }, eventName(x) + (r.times?.[x] ? ` · ${r.times[x]}` : '')))),
    relays.map(x => h('span', { class: 'chip', bg: '#3D4653' }, `${eventName(x.event)} · ${x.reserve ? 'riserva' : x.leg ? `${x.leg}ª frazione` : 'staffetta'}`)));
}
const replyLine = r => r.reply.answer === 'yes' ? '✓ Hai risposto: ci sono' : '✕ Hai risposto: non posso';
const callReply = (r, answer, note = null) => run(async () => { await write('athlete_callup_reply', { p_event: r.id, p_answer: answer, p_note: note }); render(); });

function raceCard(r) {
  const ask = (r.state === 'possible' || r.state === 'provisional') && !r.reply;
  return h('div', { class: 'det race', onclick: e => { if (!e.target.closest('button, a')) { go({ race: r.id, callNote: null }); window.scrollTo(0, 0); } } },
    callTag(r.state), h('div', { class: 'title' }, r.title), h('small', {}, [raceWhen(r), r.place].filter(Boolean).join(' · ')), callChips(r),
    ask ? h('div', { class: 'btns two' }, h('button', { class: 'btn main', onclick: () => callReply(r, 'yes') }, 'Ci sono'), h('button', { class: 'btn quiet', onclick: () => callReply(r, 'no') }, 'Non posso'))
      : r.reply && h('p', { class: r.reply.answer === 'no' ? 'reply no' : 'reply' }, replyLine(r)),
    r.reply?.pending && pend());
}

/** A race opened: what is known of it, the note of the coach for the athletes, the answer and the note for the coach. */
function raceDetail(r) {
  const past = raceEnd(r) < today(), days = Math.round((utc(r.start) - utc(today())) / 864e5), f = S.callNote ?? r.reply?.note ?? '';
  const links = [['url', 'Pagina della gara'], ['dispositivo', 'Dispositivo'], ['results', 'Risultati']].filter(([k]) => fidalLink(r.fidal?.[k]));
  const when = past ? null : days === 0 ? 'oggi' : days === 1 ? 'domani' : days > 1 ? `tra ${days} giorni` : null;
  const yes = r.reply?.answer === 'yes', no = r.reply?.answer === 'no';
  return [
    h('button', { class: 'link', onclick: () => go({ race: null, callNote: null }) }, '‹ Gare'),
    h('div', { class: 'det race-open' }, callTag(r.state), h('div', { class: 'title' }, r.title),
      h('small', {}, [raceWhen(r), r.place, r.type && !/^gara$/i.test(r.type) ? r.type : null, when].filter(Boolean).join(' · ')), callChips(r),
      r.note && h('div', { class: 'callnote' }, h('b', {}, 'Dal coach: '), r.note),
      links.length > 0 && h('div', { class: 'links' }, links.map(([k, t]) => h('a', { class: 'link', href: fidalLink(r.fidal[k]), target: '_blank', rel: 'noopener noreferrer' }, `${t} ›`))),
      past ? r.reply && h('p', { class: r.reply.answer === 'no' ? 'reply no' : 'reply' }, replyLine(r)) : [
        h('div', { class: 'btns two' }, h('button', { class: `btn ${no ? 'quiet' : 'main'}`, onclick: () => callReply(r, 'yes', S.callNote ?? r.reply?.note ?? '') }, yes ? '✓ Ci sono' : 'Ci sono'),
          h('button', { class: `btn ${no ? 'main' : 'quiet'}`, onclick: () => callReply(r, 'no', S.callNote ?? r.reply?.note ?? '') }, no ? '✓ Non posso' : 'Non posso')),
        h('textarea', { 'aria-label': 'Una nota per il coach', placeholder: 'Una nota per il coach (facoltativa)', maxlength: 500, rows: 2,
          oninput: e => { S.callNote = e.target.value; }, onchange: e => { if (r.reply) callReply(r, r.reply.answer, e.target.value); } }, f),
        r.reply?.pending && pend(),
        h('small', {}, 'Puoi cambiare la risposta fino alla gara.')]),
    h('p', { class: 'sm' }, 'Provvisoria: il coach può ancora cambiare. Definitiva: sei convocato. «Sei disponibile?»: il coach ti chiede se ci sei, non sei ancora convocato.'),
  ];
}

// The best marks with the FIDAL standards beside them, as Dok publishes them (athlete_minimums, docs/ruoli.md §17; the format is the
// Dok chat's, docs/minimi.md): Dok finds the valid marks, the category and the standard; here only the words. Under each best mark
// «minimo Allievi indoor 26,10», then «✓ ce l'hai» or «mancano 0,30», with the mark that counts when it is not the best one.
// A touch opens the page of the event (variant A, 08/12/2026): the races over time, the standards as lines, every race of it.
const bestMark = (r, v) => markText({ event: r.event, value: v });
function stdLine(r, x) {
  const own = x.best && !(r.best && x.best.value === r.best.value) ? ` con ${bestMark(r, x.best.value)}${x.best.indoor ? ' indoor' : ''}` : '';
  return h('div', { class: x.ok ? 'std ok' : 'std' }, h('span', {}, `minimo ${x.ref_year ? x.ref_year + ' ' : ''}${x.label} ${bestMark(r, x.value)}`),
    h('b', {}, x.ok ? `✓ ce l'hai${own}` : x.best && x.gap != null ? `mancano ${bestMark(r, x.gap)}${own}` : 'nessun segno valido'));
}
const where = b => [b.place, b.date?.length === 10 ? dayMonth(b.date) : b.date].filter(Boolean).join(' · ');
function bests() {
  const m = S.minimums;
  if (!m) return [];
  return [h('h2', {}, 'I tuoi primati'), m.intro && h('p', { class: 'best-note' }, m.intro),
    m.rows.map(r => h('button', { class: 'item best', onclick: () => { go({ best: r.event }); window.scrollTo(0, 0); } },
      h('b', {}, eventName(r.event)), h('div', {}, h('div', { class: 'pb' }, r.best ? bestMark(r, r.best.value) : '—'),
        (r.standards || []).map(x => stdLine(r, x)),
        !(r.standards || []).length && r.best && h('small', {}, where(r.best)),
        r.note && h('small', { class: 'why' }, r.note)), h('span', { class: 'chev' }, '›'))),
    (m.notes || []).map(n => h('p', { class: 'best-note' }, n))];
}
/** The same event written in two ways («60Hs H60», «60 Hs H 60»; «100m», «100 m») is the same: only the spaces differ. */
const eventKey = x => String(x ?? '').toLowerCase().replace(/\s+/g, '');
function bestPage(r) {
  const value = x => typeof x.value === 'number' && x.value > 0 ? x.value : markValue(x.mark);
  const mine = S.races.filter(x => eventKey(x.event) === eventKey(r.event) && value(x) != null).sort((p, q) => String(q.date).localeCompare(String(p.date)));
  const dated = mine.filter(x => x.date?.length === 10);
  const points = dated.map(x => ({ t: utc(x.date).getTime(), v: value(x), indoor: !!x.indoor, best: !!r.best && value(x) === r.best.value && x.date === r.best.date }));
  const mins = (r.standards || []).map(x => ({ v: x.value, ok: !!x.ok, text: `${x.ref_year ? x.ref_year + ' ' : ''}${x.label} ${bestMark(r, x.value)}` }));
  const day = iso => iso?.length === 10 ? fmt(iso, { day: 'numeric', month: 'short', year: 'numeric' }) : iso || '';
  return [
    h('button', { class: 'link', onclick: () => go({ best: null }) }, '‹ Gare'),
    h('h1', {}, eventName(r.event)),
    h('div', { class: 'pbig' }, r.best ? bestMark(r, r.best.value) : '—',
      r.best && h('small', {}, `il tuo primato · ${[r.best.place, r.best.date?.length === 10 ? fmt(r.best.date, { day: 'numeric', month: 'long', year: 'numeric' }) : r.best.date].filter(Boolean).join(', ')}`)),
    points.length > 0 && h('div', { class: 'trend' }, h('div', { class: 'up' }, 'meglio ↑'),
      drawTrend({ points, mins, low: markUnit(r.event) === 's', tick: v => bestMark(r, v).replace(/ (m|pt)$/, '') }),
      h('div', { class: 'leg' }, h('span', {}, h('i', { class: 'dot' }), "all'aperto"), h('span', {}, h('i', { class: 'dot hol' }), 'indoor'),
        h('span', {}, h('i', { class: 'st' }), 'il migliore fino a quel giorno'), mins.length > 0 && h('span', {}, h('i', { class: 'da' }), 'minimi'))),
    !mine.length && h('p', { class: 'best-note' }, 'Non ci sono ancora gare in questa specialità tra i tuoi risultati.'),
    mine.length > dated.length && h('p', { class: 'best-note' }, mine.length - dated.length === 1 ? 'Una gara senza il giorno non è nel grafico.' : `${mine.length - dated.length} gare senza il giorno non sono nel grafico.`),
    (r.standards || []).map(x => stdLine(r, x)),
    r.note && h('p', { class: 'best-note' }, r.note),
    mine.length > 0 && h('h2', {}, 'Tutte le tue gare'),
    mine.length > 0 && h('div', { class: 'list' }, mine.map(x => h('div', { class: 'li' }, h('span', {}, day(x.date)),
      h('span', { class: 'pl' }, [x.place, x.indoor ? 'indoor' : null, x.wind != null ? `vento ${x.wind > 0 ? '+' : ''}${String(x.wind).replace('.', ',')}` : null].filter(Boolean).join(' · ')),
      h('b', {}, bestMark(r, value(x)))))),
  ];
}

function gare() {
  const open = S.race && (S.callups || []).find(r => r.id === S.race);
  if (open) return raceDetail(open);
  const best = S.best && S.minimums?.rows.find(r => r.event === S.best);
  if (best) return bestPage(best);
  const results = S.minimums ? bests() : [S.races.length > 0 && h('h2', {}, 'I tuoi risultati'),
    S.races.slice(0, 12).map(r => h('div', { class: 'item' }, h('b', {}, eventName(r.event)), h('div', {}, markText(r), h('small', {}, [r.place, r.date.length === 10 ? dayMonth(r.date) : r.date, r.wind != null ? `vento ${r.wind > 0 ? '+' : ''}${String(r.wind).replace('.', ',')}` : null].filter(Boolean).join(' · ')))))];
  if (!S.callups) return [...oldGare(), ...results];
  const next = S.callups.filter(r => raceEnd(r) >= today()), past = S.callups.filter(r => raceEnd(r) < today()).reverse();
  return [
    h('h1', {}, 'Gare'),
    !next.length && h('p', { class: 'center' }, 'Nessuna convocazione per ora: quando il coach ti convoca, la gara compare qui.'),
    next.map(raceCard),
    past.length > 0 && h('h2', {}, 'Passate'),
    past.map(r => h('button', { class: 'item', onclick: () => go({ race: r.id, callNote: null }) }, h('b', {}, short(r.start)),
      h('div', {}, r.title, h('small', {}, [r.place, r.reply && (r.reply.answer === 'yes' ? 'avevi risposto: ci sono' : 'avevi risposto: non posso')].filter(Boolean).join(' · '))))),
    ...results,
  ];
}
/** A cloud before the call-ups (c17): the races of the coming year as before, from the week. */
function oldGare() {
  const list = S.upcoming || [], next = list[0], days = next ? Math.round((utc(next.start) - utc(today())) / 864e5) : null;
  return [
    h('h1', {}, 'Gare'),
    next ? h('div', { class: 'big' }, h('div', { class: 'count' }, days === 0 ? 'Oggi' : days === 1 ? 'Domani' : `Tra ${days} giorni`), h('div', { class: 'name' }, next.title),
      h('small', {}, [longDay(next.start), next.place].filter(Boolean).join(' · ')), h('div', { class: 'row' }), called(next)) : h('p', { class: 'center' }, 'Nessuna gara in calendario.'),
    list.length > 1 && h('h2', {}, 'Prossime gare'), list.slice(1).map(eventItem),
  ];
}
async function races() {
  const g = await fresh('races', async () => {
    const none = e => { if (e.status === 404) return null; throw e; };
    const [res, calls, mins] = await Promise.all([api.rpc('athlete_results'), api.rpc('athlete_races').catch(none), api.rpc('athlete_minimums').catch(none)]);
    const w = calls ? null : await api.rpc('athlete_week', { p_from: today(), p_to: add(today(), 365) });
    return { upcoming: w ? w.events.filter(isRace).sort((a, b) => a.start.localeCompare(b.start)) : [], races: res?.races || [], callups: calls, minimums: mins };
  });
  S.upcoming = (g.upcoming || []).filter(e => (e.end || e.start) >= today());
  S.races = g.races;
  S.callups = g.callups || null;
  S.minimums = Array.isArray(g.minimums?.rows) && g.minimums.rows.length ? g.minimums : null;
  applyQueue();
}
function openGare() { run(async () => { await races(); go({ tab: 'gare', race: null, callNote: null, best: null }); window.scrollTo(0, 0); }); }

// ---------------------------------------------------------------- Coach
const TAGS = { NOTICE: ['Avviso', '#9085E9', '#1B1442'], SESSION: ['Sulla seduta', '#3987E5', '#fff'], PERSONAL: ['Per te', '#FF9900', '#2B1A00'] };

function coach() {
  const seen = m => run(async () => { await write('athlete_message_seen', { p_id: m.id }); render(); });
  return [
    h('h1', {}, 'Dal coach'),
    !S.messages.length && h('p', { class: 'center' }, 'Qui trovi gli avvisi e i messaggi dei tuoi coach.'),
    S.messages.map(m => {
      const [t, bg, ink] = TAGS[m.kind] || TAGS.NOTICE, tag = h('span', { bg }, t);
      tag.style.color = ink;
      return h('article', { class: 'msg' }, !m.seen && h('i', { class: 'dot' }),
        h('header', {}, tag, h('small', {}, `Da ${m.from || 'Coach'} · ${short(m.at.slice(0, 10))}`)), h('p', {}, m.text),
        m.seen ? h('small', {}, m.pending ? 'Visto · sul telefono' : 'Visto') : h('button', { class: 'link', onclick: () => seen(m) }, 'Segna come visto'));
    }),
  ];
}

// ---------------------------------------------------------------- Scheda
/** The reports from the cloud, the last one kept on the phone as an image; with no network, that one. */
async function lastReport() {
  let list;
  try { list = await api.reports(S.seat); } catch (e) {
    if (!isOffline(e)) throw e;
    S.offline = true;
    const k = await copy('report');
    S.reports = k ? [{ date: k.date, from: k.from, url: shown(k.image) }] : [];
    return;
  }
  S.reports = list;
  S.at.report = Date.now();
  const k = await store.get('report'), r = list[0];
  if (!r) await store.del('report');
  else if (k?.data.name !== r.name) await keep('report', { name: r.name, date: r.date, from: r.from, image: await api.image(r.url) });
}
let shownUrl;
const shown = image => { if (shownUrl) URL.revokeObjectURL(shownUrl); shownUrl = URL.createObjectURL(image); return shownUrl; };

function openScheda() {
  run(async () => { await lastReport(); go({ tab: 'scheda', report: 0 }); });
}

/** Out of the account: everything on the phone goes, and first a word if some marks have not left. */
async function signOut() {
  const n = S.queue.length;
  if (n && !confirm(`${n === 1 ? 'Una segnatura non è ancora partita e uscendo si perde' : `${n} segnature non sono ancora partite e uscendo si perdono`}. Vuoi uscire lo stesso?`)) return;
  await store.clearAll();
  api.signOut();
  location.reload();
}

function scheda() {
  const list = S.reports || [], r = list[S.report || 0];
  return [
    h('button', { class: 'link', onclick: openForma }, '‹ Forma'),
    r ? [h('small', {}, `Da ${r.from} · ${dayMonth(r.date)}`), h('h1', {}, 'Il tuo report'), h('img', { class: 'report', src: r.url, alt: `Report del ${dayMonth(r.date)}` })]
      : [h('h1', {}, 'Il tuo report'), h('p', { class: 'center' }, S.offline ? 'Il report si vede con la rete.' : 'Il tuo coach non ha ancora pubblicato un report.')],
    list.length > 1 && h('h2', {}, 'Report precedenti'),
    list.map((x, i) => i !== (S.report || 0) && h('button', { class: 'item', onclick: () => { go({ report: i }); window.scrollTo(0, 0); } }, h('b', {}, short(x.date)), h('div', {}, `Da ${x.from}`))),
  ];
}

// ---------------------------------------------------------------- Strumenti (variant B of 04/12/2026): a list, each tool on its page
// The stopwatch and the countdown live on the phone only (localStorage, not the cloud), as moments: closing the app does not stop
// them, reopening it finds them where they are. A web page sounds only while it is open on the screen: while a tool runs the screen
// stays on (Screen Wake Lock, where the phone has it), and the page says so.
const TOOLS_KEY = 'dok.tools';
const tools = (() => { try { return JSON.parse(localStorage.getItem(TOOLS_KEY)) || {}; } catch { return {}; } })();
const keepTools = () => { try { localStorage.setItem(TOOLS_KEY, JSON.stringify(tools)); } catch { /* a private window: they last the page */ } };
const TIMER = ['M12 3a9 9 0 1 0 9 9', 'M12 3v4', 'M12 12l5-5'];

/** 83.45 s as «1:23.45», over an hour «1:02:03.45». */
function watchText(ms) {
  const cs = Math.floor(ms / 10), s = Math.floor(cs / 100), m = Math.floor(s / 60), hh = Math.floor(m / 60);
  const two = n => String(n).padStart(2, '0');
  return (hh ? `${hh}:${two(m % 60)}` : String(m)) + `:${two(s % 60)}.${two(cs % 100)}`;
}
/** Seconds left, rounded up: «2:14». */
const leftText = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const clockAt = ms => new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' }).format(ms);

// ---- the stopwatch: { start: when it went (null stopped), before: the time of the runs before, laps: the total at each lap }
const watch = () => tools.watch || (tools.watch = { start: null, before: 0, laps: [] });
const watchNow = () => { const w = watch(); return w.before + (w.start ? Date.now() - w.start : 0); };
function watchKey(what) {
  const w = watch();
  if (what === 'go') w.start = Date.now();
  else if (what === 'stop') { w.before = watchNow(); w.start = null; }
  else if (what === 'lap') w.laps.push(watchNow());
  else if (what === 'reset') Object.assign(w, { start: null, before: 0, laps: [] });
  keepTools(); awake(); render();
}
function watchPage() {
  const w = watch(), going = !!w.start;
  const laps = w.laps.map((t, i) => ({ n: i + 1, t: t - (w.laps[i - 1] || 0) })).reverse();
  return [
    h('button', { class: 'link', onclick: () => go({ tool: null }) }, '‹ Strumenti'), h('h1', {}, 'Cronometro'),
    h('div', { class: 'clock', 'data-tick': 'watch' }, watchText(watchNow())),
    h('div', { class: 'btns two' }, going
      ? [h('button', { class: 'btn alt', onclick: () => watchKey('lap') }, 'Giro'), h('button', { class: 'btn stop', onclick: () => watchKey('stop') }, 'Stop')]
      : [h('button', { class: 'btn quiet', disabled: !watchNow(), onclick: () => watchKey('reset') }, 'Azzera'), h('button', { class: 'btn main', onclick: () => watchKey('go') }, watchNow() ? 'Riparti' : 'Via')]),
    laps.length > 0 && [h('h2', {}, 'Giri'), laps.map((l, i) => h('div', { class: 'item lap' }, h('b', {}, String(l.n)), h('span', {}, watchText(l.t)),
      laps[i + 1] && h('small', {}, (l.t <= laps[i + 1].t ? '−' : '+') + (Math.abs(l.t - laps[i + 1].t) / 1000).toFixed(2))))],
    h('p', { class: 'sm' }, "Lo schermo resta acceso mentre il cronometro va. Anche chiudendo l'app il tempo continua: riaprendola lo ritrovi."),
  ];
}

// ---- the countdown: the choice { secs, times, warn }, and the run { n, end (running), left (paused), fired, over (ended at) }
const WARNS = [['half', 'A metà'], ['30', '30″ prima'], ['10', '10″ prima'], ['end', 'Alla fine']];
const SPANS = [30, 60, 120, 180, 240, 300, 480];
const timer = () => tools.timer || (tools.timer = { secs: 180, times: 1, warn: ['30', 'end'], run: null });
const timerLeft = r => r.end ? r.end - Date.now() : r.left;
/** A warning that has room in [secs]: half from 20″, 30″ before in more than 30″, 10″ before in more than 10″; the end always. */
const fits = (k, secs) => k === 'half' ? secs >= 20 : k === '30' ? secs > 30 : k === '10' ? secs > 10 : k === 'end';
let audio;
/** Beeps from the phone, after a touch (the phones let a page sound only then); [long] the end. Vibration where there is one. */
function beep(times, long = false) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < times; i++) {
      const o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + i * (long ? 0.55 : 0.25), d = long ? 0.4 : 0.12;
      o.frequency.value = long ? 880 : 1320; o.connect(g); g.connect(audio.destination);
      g.gain.setValueAtTime(0.6, at); g.gain.exponentialRampToValueAtTime(0.001, at + d);
      o.start(at); o.stop(at + d + 0.02);
    }
  } catch { /* no sound on this phone */ }
  navigator.vibrate?.(long ? [400, 150, 400, 150, 400] : [120]);
}
function timerKey(what) {
  const t = timer(), r = t.run;
  if (what === 'go') {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume?.();
    t.run = { n: r && r.n < t.times && !r.end && r.left == null ? r.n + 1 : 1, end: Date.now() + t.secs * 1000, left: null, fired: [], over: null };
  } else if (what === 'pause') { r.left = timerLeft(r); r.end = null; }
  else if (what === 'resume') { r.end = Date.now() + r.left; r.left = null; }
  else if (what === 'stop') t.run = null;
  keepTools(); awake(); render();
}
/** The warnings due at this moment, once each; the end closes the run. With the app closed nothing sounds: the end is said on return. */
function timerCheck(sound) {
  const t = timer(), r = t.run;
  if (!r?.end) return false;
  const left = r.end - Date.now(), due = [];
  if (t.warn.includes('half') && fits('half', t.secs) && left <= t.secs * 500) due.push('half');
  if (t.warn.includes('30') && fits('30', t.secs) && left <= 30000) due.push('30');
  if (t.warn.includes('10') && fits('10', t.secs)) { if (left <= 10000) due.push('10'); for (const k of [3, 2, 1]) if (left <= k * 1000) due.push(`s${k}`); }
  if (left <= 0) due.push('end');
  const fresh = due.filter(k => !r.fired.includes(k));
  if (!fresh.length) return false;
  r.fired.push(...fresh);
  if (fresh.includes('end')) {
    r.over = Date.now() - left; r.end = null; r.left = null;
    if (sound && left > -5000 && t.warn.includes('end')) beep(3, true);
  } else if (sound && left > -2000) beep(fresh.some(k => k[0] === 's') && !fresh.includes('10') ? 1 : 2);
  keepTools(); awake();
  return true;
}
function timerPage() {
  const t = timer(), r = t.run, set = patch => { Object.assign(t, patch); keepTools(); render(); };
  const back = h('button', { class: 'link', onclick: () => go({ tool: null }) }, '‹ Strumenti');
  if (r && (r.end || r.left != null)) {
    const left = timerLeft(r), R = 108, C = 2 * Math.PI * R, svg = el('svg', { viewBox: '0 0 260 260', width: 260, height: 260, 'aria-hidden': 'true' });
    el('circle', { class: 'track', cx: 130, cy: 130, r: R, fill: 'none', 'stroke-width': 16 }, svg);
    el('circle', { class: 'arc', cx: 130, cy: 130, r: R, fill: 'none', 'stroke-width': 16, 'stroke-linecap': 'round', transform: 'rotate(-90 130 130)',
      'stroke-dasharray': `${C * Math.max(0, left) / (t.secs * 1000)} ${C}`, 'data-c': C }, svg);
    return [back, h('h1', {}, t.times > 1 ? 'Recupero' : 'Conto alla rovescia'),
      h('small', {}, [t.times > 1 && `Volta ${r.n} di ${t.times}`, ...WARNS.filter(([k]) => t.warn.includes(k) && fits(k, t.secs)).map(([, w]) => `avviso ${w.toLowerCase()}`)].filter(Boolean).join(' · ')),
      h('div', { class: 'ring' }, svg, h('div', { class: 'clock', 'data-tick': 'timer' }, leftText(left))),
      h('div', { class: 'btns two' }, r.end ? h('button', { class: 'btn alt', onclick: () => timerKey('pause') }, 'Pausa') : h('button', { class: 'btn main', onclick: () => timerKey('resume') }, 'Riprendi'),
        h('button', { class: 'btn quiet', onclick: () => timerKey('stop') }, 'Ferma')),
      h('p', { class: 'sm' }, "Tieni l'app aperta: lo schermo resta acceso. A schermo spento o in un'altra app l'avviso può non suonare.")];
  }
  if (r?.over) {
    const more = r.n < t.times, late = Date.now() - r.over > 5000;
    return [back, h('h1', {}, more ? `Volta ${r.n} di ${t.times} finita` : 'Finito'),
      h('p', {}, late ? `Finito alle ${clockAt(r.over)}.` : more ? 'Quando hai finito la prova, fai partire il recupero dopo.' : t.times > 1 ? `Tutte le ${t.times} volte.` : 'Il tempo è finito.'),
      h('div', { class: 'btns two' }, h('button', { class: 'btn quiet', onclick: () => timerKey('stop') }, more ? 'Basta' : 'Chiudi'),
        h('button', { class: 'btn main', onclick: () => timerKey('go') }, more ? `Via · volta ${r.n + 1}` : 'Ancora'))];
  }
  // «Altro…» stays open even when the time written is one of the list
  const own = !!t.own || !SPANS.includes(t.secs);
  const pick = (on, text, act) => h('button', { class: 'pick' + (on ? ' on' : ''), onclick: act }, text);
  const span = s => s < 60 ? `${s}″` : `${s / 60}′`;
  return [back, h('h1', {}, 'Conto alla rovescia'),
    h('label', { class: 'q' }, 'Quanto'), h('div', { class: 'picks' }, SPANS.map(s => pick(!own && t.secs === s, span(s), () => set({ secs: s, own: false }))), pick(own, 'Altro…', () => set({ own: true }))),
    own && h('div', { class: 'own' }, h('input', { type: 'number', inputmode: 'numeric', min: 0, max: 99, value: Math.floor(t.secs / 60), 'aria-label': 'Minuti', onchange: e => set({ secs: Math.max(1, (+e.target.value || 0) * 60 + t.secs % 60) }) }), h('span', {}, 'min'),
      h('input', { type: 'number', inputmode: 'numeric', min: 0, max: 59, value: t.secs % 60, 'aria-label': 'Secondi', onchange: e => set({ secs: Math.max(1, Math.floor(t.secs / 60) * 60 + Math.min(59, +e.target.value || 0)) }) }), h('span', {}, 's')),
    h('label', { class: 'q' }, 'Quante volte'), h('div', { class: 'picks' }, [1, 2, 3, 4, 5, 6, 8, 10].map(n => pick(t.times === n, String(n), () => set({ times: n })))),
    h('label', { class: 'q' }, 'Avvisi'), h('div', { class: 'picks' }, WARNS.map(([k, w]) => pick(t.warn.includes(k), w, () => set({ warn: t.warn.includes(k) ? t.warn.filter(x => x !== k) : [...t.warn, k] })))),
    h('p', { class: 'sm' }, 'Suono; sui telefoni Android anche la vibrazione. Con più volte, ogni recupero parte quando tocchi Via.'),
    h('div', { class: 'row' }), h('button', { class: 'btn main', onclick: () => timerKey('go') }, 'Via')];
}

// ---- the pre-race warm-up (RAMP, variant A of 04/12/2026, docs/ruoli.md §15): the models are countdown-pregara.json, the sums
// ramp.js. With no cloud: the alerts sound while the app is open on the screen, which stays on and is locked to the touch; on
// Android they go out also as notifications of the phone, and a watch tied to the phone gets them.
const RL = (navigator.language || 'it').toLowerCase().startsWith('it') ? 'it' : 'en', RW = WORDS[RL];
const FLAG = ['M6 21V4', 'M6 5h12l-3 4 3 4H6'];
let rampList = null;
async function rampData() {
  if (!rampList) rampList = rampModels(await (await fetch('countdown-pregara.json')).json());
  return rampList;
}
/** The choice { model, t0, call, heat as «hh:mm», watch } and the run { model, t0, plan, fired, over, lost } of the countdown. */
const ramp = () => tools.ramp || (tools.ramp = { model: 'sprint_100_200', t0: '', call: '', heat: '', watch: true, run: null });
/** «15:00» today, on the clock of the phone. */
const atToday = hhmm => { const [hh, mm] = hhmm.split(':').map(Number), d = new Date(); d.setHours(hh, mm, 0, 0); return d.getTime(); };
const hour = ms => new Intl.DateTimeFormat(RL === 'it' ? 'it-IT' : 'en-GB', { hour: '2-digit', minute: '2-digit' }).format(ms);
/** 1572 s as «26:12», over an hour «1:02:03»; [minus] in front when the start is still to come. */
function span(ms, minus = false) {
  const s = Math.max(0, Math.ceil(ms / 1000)), hh = Math.floor(s / 3600), mm = Math.floor(s / 60) % 60, two = n => String(n).padStart(2, '0');
  return (minus ? '−' : '') + (hh ? `${hh}:${two(mm)}` : String(mm)) + `:${two(s % 60)}`;
}
const rampNow = run => (Date.now() - run.t0) / 60000;
const rampLive = () => { const run = ramp().run; return !!run && !run.over; };

/** The bar of the phases in proportion to their minutes, as on the cards of the guide; with the mark of now while it runs. */
function rampBar(p, mark) {
  const from = p.phases[0].start, total = -from;
  return h('div', { class: 'ramp-bar' }, h('div', { class: 'segs' }, p.phases.map(f => { const i = h('i', { bg: COLORS[f.tipo] }); i.style.flex = String(f.end - f.start); return i; })),
    mark != null && (() => { const b = h('b', { class: 'mark', 'data-tick': 'ramp-mark' }); b.style.left = `${Math.min(100, Math.max(0, (mark - from) / total * 100))}%`; return b; })());
}
function rampSetup() {
  if (!rampList) { run(async () => { await rampData(); render(); }); return [h('p', { class: 'center' }, 'Un attimo…')]; }
  const r = ramp(), m = rampList.find(x => x.id === r.model) || rampList[0], set = patch => { Object.assign(r, patch); keepTools(); render(); };
  const t0 = r.t0 ? atToday(r.t0) : null, rel = ms => (ms - t0) / 60000, now = t0 ? rel(Date.now()) : null;
  const p = rampPlan(m, RL, { call: t0 && r.call ? rel(atToday(r.call)) : null, now });
  const at = x => t0 ? hour(t0 + x * 60000) : `−${-x}′`, past = t0 && now >= 0;
  const time = (label, key, extra) => h('div', { class: 'ramp-time' }, h('label', { class: 'q' }, label),
    h('input', { type: 'time', value: r[key], 'aria-label': label, onchange: e => set({ [key]: e.target.value }) }), extra && h('small', {}, extra));
  const heat = m.id === 'heat_final_same_day';
  const watch = 'Notification' in window && 'serviceWorker' in navigator;
  return [
    h('button', { class: 'link', onclick: () => go({ tool: null }) }, '‹ Strumenti'), h('h1', {}, RW.title),
    h('label', { class: 'q' }, RW.race),
    h('select', { class: 'race', 'aria-label': RW.race, onchange: e => set({ model: e.target.value }) }, rampList.map(x => h('option', { value: x.id, selected: x.id === m.id }, shortTitle(x, RL)))),
    h('small', {}, RW.minutes(m.durata_totale_min)),
    h('div', { class: 'ramp-times' }, time(RW.start, 't0'), time(RW.call, 'call', RW.optional)),
    heat && time(RW.heatTime, 'heat', RW.heatHint),
    heat && t0 && r.heat && t0 - atToday(r.heat) < 3600000 && h('p', { class: 'ramp-warn' }, RW.heat),
    p.early > 0 && h('p', { class: 'ramp-warn' }, RW.early(Math.round(p.early))),
    p.short && !past && h('p', { class: 'ramp-warn' }, RW.short),
    h('h2', {}, RW.plan), rampBar(p),
    h('div', { class: 'ramp-plan' }, p.phases.map(f => h('div', {}, h('i', { bg: COLORS[f.tipo] }), h('b', {}, at(f.start)), h('span', {}, f.nome, f.reduced && h('small', {}, ` · ${RW.reduced}`)), h('small', {}, `${Math.round(f.end - f.start)}′`))),
      h('div', {}, h('i', { class: 'go' }), h('b', {}, t0 ? hour(t0) : '0′'), h('span', {}, h('b', {}, RW.startAt)))),
    rampNotes(m, RL).map(n => h('p', { class: 'sm' }, n)),
    watch && h('button', { class: 'pick' + (r.watch ? ' on' : ''), onclick: () => set({ watch: !r.watch }) }, RW.watch),
    h('p', { class: 'sm faint' }, RW.disclaimer, ' ', h('a', { class: 'link', href: RW.guide, target: '_blank', rel: 'noopener noreferrer' }, RW.guideLink)),
    past && h('p', { class: 'err' }, RW.past),
    h('button', { class: 'btn main', disabled: !t0 || past, onclick: rampStart }, t0 && !past && now < p.phases[0].start ? `${RW.go2} · ${hour(t0 + p.phases[0].start * 60000)}` : RW.go2),
    h('p', { class: 'sm center-line' }, RW.goNote),
  ];
}
function rampStart() {
  const r = ramp(), m = rampList.find(x => x.id === r.model), t0 = atToday(r.t0), now = (Date.now() - t0) / 60000;
  if (!m || now >= 0) return;
  try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume?.(); } catch { /* no sound */ }
  if (r.watch && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
  const p = rampPlan(m, RL, { call: r.call ? (atToday(r.call) - t0) / 60000 : null, now });
  // the alerts already gone by do not sound; the first of a late start is due now and does
  r.run = { model: m.id, t0, plan: p, fired: rampAlerts(p, RL).filter(a => a.at < now - 0.01).map(a => a.id), over: false, lost: false, watch: r.watch };
  S.rampLock = true; keepTools(); awake(); go({ tool: 'ramp' });
}
/** «Sposta la partenza»: the whole plan moves with the start; the alerts are made again from now on, none of the old ones stays. */
function rampShift(minutes) {
  const run = ramp().run;
  run.t0 += minutes * 60000;
  const now = rampNow(run);
  run.fired = rampAlerts(run.plan, RL).filter(a => a.at < now - 0.01).map(a => a.id);
  keepTools(); render();
}
const RAMP_SIGNAL = { phase: [1, true, [600]], final: [1, true, [600, 150, 200]], last: [2, false, [200, 100, 200]], routine: [2, false, [150, 100, 150]], minute: [3, false, [200, 100, 200, 100, 200]] };
/** An alert: its sound, its vibration, its words on the screen and, if wanted and allowed, a notification of the phone. */
function rampSignal(a, run) {
  const [n, long, vib] = RAMP_SIGNAL[a.kind];
  beep(n, long); navigator.vibrate?.(vib);
  toast(a.text, 9000);
  if (run.watch && 'Notification' in window && Notification.permission === 'granted') {
    navigator.serviceWorker?.getRegistration().then(reg => reg?.showNotification('Dok Athlon', { body: a.text, tag: 'ramp', renotify: true, vibrate: vib })).catch(() => {});
  }
}
/** The alerts due now, once each. One just due sounds; older ones (the screen was off) only say they did not. */
function rampCheck(sound) {
  const run = ramp().run;
  if (!run || run.over) return false;
  const now = rampNow(run), due = rampAlerts(run.plan, RL).filter(a => a.at <= now && !run.fired.includes(a.id));
  let changed = false;
  if (due.length) {
    run.fired.push(...due.map(a => a.id));
    const last = due.at(-1);
    if (sound && now - last.at < 10 / 60) { rampSignal(last, run); if (due.length > 1) run.lost = true; } else run.lost = true;
    changed = true;
  }
  const i = rampWhere(run.plan, now).i;
  if (i !== S.rampPhase) { S.rampPhase = i; changed = true; }
  if (now >= 0) { run.over = true; changed = true; }
  if (changed) { keepTools(); awake(); }
  return changed;
}
/** The countdown while it runs (variant A): the time to the start on top, the bar, the phase with its exercises, the next one. */
function rampRun() {
  const run = ramp().run, now = rampNow(run), w = rampWhere(run.plan, now), p = run.plan;
  if (w.over) return [h('div', { class: 'ramp-end' }, h('div', { class: 'clock' }, '0:00'), h('h1', {}, RW.luck), h('p', { class: 'sm' }, RW.stopped(hour(run.t0))),
    h('button', { class: 'btn alt', onclick: () => { ramp().run = null; keepTools(); awake(); go({ tool: null }); } }, RW.close))];
  const f = w.i >= 0 ? p.phases[w.i] : p.phases[0], nx = w.next;
  const unlock = () => { S.rampLock = false; clearTimeout(S.rampRelock); S.rampRelock = setTimeout(() => { S.rampLock = true; render(); }, 30000); render(); };
  let press;
  const lock = S.rampLock !== false && h('div', { class: 'ramp-lock', role: 'button', 'aria-label': RW.locked,
    onpointerdown: () => { press = setTimeout(unlock, 800); }, onpointerup: () => clearTimeout(press), onpointercancel: () => clearTimeout(press), oncontextmenu: e => e.preventDefault() },
    h('div', { class: 'ramp-lockbar' }, icon(LOCK, 18), h('span', {}, RW.locked)));
  const shift = S.rampMove && h('div', { class: 'ramp-move' }, h('input', { type: 'time', value: hour(run.t0), 'aria-label': RW.move,
    onchange: e => { S.rampMove = false; rampShift(Math.round((atToday(e.target.value) - run.t0) / 60000)); } }));
  const card = (color, ...kids) => { const c = h('div', { class: 'card ramp-card' }, ...kids); if (color) c.style.borderLeftColor = color; return c; };
  return [
    h('div', { class: 'ramp-top' }, h('small', {}, RW.toStart(hour(run.t0))), h('div', { class: 'clock', 'data-tick': 'ramp-t0' }, span(run.t0 - Date.now(), true))),
    rampBar(p, now),
    p.early > 0 && h('p', { class: 'ramp-warn' }, RW.early(Math.round(p.early))), p.short && h('p', { class: 'ramp-warn' }, RW.short),
    run.lost && h('p', { class: 'ramp-warn' }, RW.lost),
    w.before
      ? card(null, h('h2', {}, RW.begins(hour(run.t0 + f.start * 60000))), h('small', { 'data-tick': 'ramp-next' }, RW.beginsIn(span(run.t0 + f.start * 60000 - Date.now()))),
        h('ol', {}, f.esercizi.map(x => h('li', {}, x))))
      : card(COLORS[f.tipo], h('small', {}, RW.now), h('h2', {}, f.nome),
        nx && h('small', { 'data-tick': 'ramp-next' }, RW.inTime(nx.nome, span(run.t0 + nx.start * 60000 - Date.now()))),
        f.reduced && h('p', { class: 'ramp-warn' }, RW.reduced), h('ol', {}, f.esercizi.map(x => h('li', {}, x)))),
    !w.before && nx && h('div', { class: 'item ramp-next' }, h('span', {}, h('small', {}, RW.next(hour(run.t0 + nx.start * 60000))), h('b', {}, nx.nome), h('small', {}, nx.esercizi[0]))),
    h('div', { class: 'ramp-keys' }, h('button', { class: 'btn quiet', onclick: () => rampShift(-5) }, '−5′'), h('button', { class: 'btn quiet', onclick: () => go({ rampMove: !S.rampMove }) }, RW.move),
      h('button', { class: 'btn quiet', onclick: () => rampShift(5) }, '+5′')), shift,
    h('div', { class: 'ramp-free' }, h('button', { class: 'btn alt', onclick: () => go({ rampLock: true }) }, RW.lock),
      h('button', { class: 'btn quiet', onclick: () => { if (confirm(RW.exitAsk)) { ramp().run = null; keepTools(); awake(); go({ tool: 'ramp' }); } } }, RW.exit)),
    lock,
  ];
}
const rampPage = () => ramp().run ? rampRun() : rampSetup();

/** While a tool runs: the screen stays on, the numbers move, the warnings sound. Only the numbers are touched, not the page. */
let lock = null, ticking = null;
async function awake() {
  const on = !!(watch().start || timer().run?.end || rampLive());
  if (on && !ticking) ticking = setInterval(tick, 100);
  if (!on && ticking) { clearInterval(ticking); ticking = null; }
  try {
    if (on && !lock && document.visibilityState === 'visible' && navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); }
    if (!on && lock) { const l = lock; lock = null; await l.release(); }
  } catch { lock = null; }
}
function tick() {
  if (timerCheck(true) && S.tab === 'strumenti') render();
  if (rampCheck(true) && S.tab === 'strumenti' && S.tool === 'ramp') render();
  const run = ramp().run;
  for (const n of document.querySelectorAll('[data-tick]')) {
    if (n.dataset.tick === 'watch') n.textContent = watchText(watchNow());
    else if (n.dataset.tick.startsWith('ramp')) {
      if (!run || run.over) continue;
      const now = rampNow(run), w = rampWhere(run.plan, now), nx = w.next, from = run.plan.phases[0].start;
      if (n.dataset.tick === 'ramp-t0') n.textContent = span(run.t0 - Date.now(), true);
      else if (n.dataset.tick === 'ramp-mark') n.style.left = `${Math.min(100, Math.max(0, (now - from) / -from * 100))}%`;
      else if (nx) n.textContent = w.before ? RW.beginsIn(span(run.t0 + nx.start * 60000 - Date.now())) : RW.inTime(nx.nome, span(run.t0 + nx.start * 60000 - Date.now()));
    }
    else if (timer().run?.end) {
      const left = timerLeft(timer().run), arc = document.querySelector('.ring .arc');
      n.textContent = leftText(left);
      arc?.setAttribute('stroke-dasharray', `${+arc.dataset.c * Math.max(0, left) / (timer().secs * 1000)} ${arc.dataset.c}`);
    }
  }
  for (const n of document.querySelectorAll('[data-live]')) n.textContent = toolLine(n.dataset.live);
}
// back on the screen: a warning just missed still sounds (a few seconds), an older one is only said
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { audio?.resume?.(); timerCheck(true); rampCheck(true); awake(); if (S.tab === 'strumenti') render(); } });

/** What a tool is doing, for its row in the list. */
function toolLine(k) {
  if (k === 'watch') return watch().start ? `Va · ${watchText(watchNow()).slice(0, -3)}` : watchNow() ? `Fermo a ${watchText(watchNow())}` : 'Tempi e giri';
  if (k === 'ramp') {
    const run = ramp().run;
    if (!run) return RW.row;
    const w = rampWhere(run.plan, rampNow(run));
    return w.over ? RW.luck : `${w.before ? RW.begins(hour(run.t0 + run.plan.phases[0].start * 60000)) : run.plan.phases[w.i].nome} · ${span(run.t0 - Date.now(), true)}`;
  }
  const t = timer(), r = t.run;
  if (r?.end) return `Corre · ${leftText(timerLeft(r))}`;
  if (r?.left != null) return `In pausa · ${leftText(r.left)}`;
  if (r?.over) return r.n < t.times ? `Volta ${r.n} di ${t.times} finita` : `Finito alle ${clockAt(r.over)}`;
  return 'Recuperi con gli avvisi';
}
function strumenti() {
  if (S.tool === 'watch') return watchPage();
  if (S.tool === 'timer') return timerPage();
  if (S.tool === 'ramp') return rampPage();
  const row = (k, d, title) => h('button', { class: 'item tool-row', onclick: () => k === 'ramp' ? run(async () => { await rampData(); go({ tool: k }); }) : go({ tool: k }) }, icon(d, 30),
    h('span', {}, h('b', {}, title), h('small', { 'data-live': k }, toolLine(k))), '›');
  return [h('h1', {}, 'Strumenti'),
    row('watch', CLOCK, 'Cronometro'), row('timer', TIMER, 'Conto alla rovescia'),
    row('ramp', FLAG, RW.title),
    h('div', { class: 'row' }), !demo && h('button', { class: 'link', onclick: signOut }, 'Esci dall\'account')];
}
timerCheck(false); awake();
// a countdown still running when the app opens: straight to it; one ended more than half an hour ago goes
if (ramp().run && Date.now() - ramp().run.t0 > 1800000) { ramp().run = null; keepTools(); }
if (ramp().run) Object.assign(S, { tab: 'strumenti', tool: 'ramp' });

// ---------------------------------------------------------------- the frame
const ICONS = {
  pista: ['Pista', 'M6 6h12a6 6 0 0 1 0 12H6A6 6 0 0 1 6 6zM9 10h6a2 2 0 0 1 0 4H9a2 2 0 0 1 0-4z'],
  forma: ['Forma', 'M3 13h4l3-7 4 12 3-5h4'],
  gare: ['Gare', 'M6 21V4M6 5h12l-3 4 3 4H6'],
  coach: ['Coach', 'M3 5h18v12H9l-5 4v-4H3z'],
  strumenti: ['Strumenti', 'M12 5.5a7.5 7.5 0 1 0 0 15a7.5 7.5 0 1 0 0-15zM12 9v4l2.6 1.8M9.5 2.5h5'],
};
const DOC = ['M6 3h9l4 4v14H6z', 'M9 12h7', 'M9 16h7'];
function nav() {
  const open = { pista: () => go({ tab: 'pista', form: null }), forma: openForma, gare: openGare, coach: () => run(async () => { await messages(); go({ tab: 'coach' }); }),
    strumenti: () => go({ tab: 'strumenti', tool: null }) };
  const fresh = S.messages.filter(m => !m.seen).length;
  return h('nav', { class: 'nav', 'aria-label': 'Sezioni' }, Object.entries(ICONS).map(([k, [label, d]]) => {
    const svg = el('svg', { viewBox: '0 0 24 24', width: 24, height: 24, 'aria-hidden': 'true' });
    el('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linejoin': 'round' }, svg);
    // the report is a page of Forma
    const on = S.tab === k || (k === 'forma' && S.tab === 'scheda');
    return h('button', { class: on ? 'on' : '', onclick: open[k], 'aria-current': on ? 'page' : null }, svg, k === 'coach' && fresh > 0 && h('em', {}, String(fresh)), label);
  }));
}

const JOIN_ERRORS = {
  wrong: 'Codice o data di nascita non corretti.', expired: 'Questo codice è scaduto: chiedine uno nuovo al coach.',
  blocked: 'Troppi tentativi: chiedi un nuovo codice al coach.', wait: "Troppi tentativi: riprova tra un'ora.",
  // the code ties the card to one email: from another device the athlete enters with that email, no code (24/11/2026)
  used: "Questo codice è già stato usato. L'hai usato tu su un altro dispositivo? Allora tocca «Esci», poi «Ho già un account», e scrivi la stessa email. Altrimenti parlane con il coach.",
  taken: "Per questo codice c'è già un accesso. Se sei tu, tocca «Esci», poi «Ho già un account», e scrivi l'email della prima volta. Altrimenti parlane con il coach.",
};

/** Joining the team with the code of the coach: the account comes first, so nobody can try codes without a working email. */
async function join() {
  const L = S.login, answer = await api.rpc('athlete_join', { p_code: L.invite, p_birth: L.birth });
  if (answer === 'ok' || answer === 'member') { S.outside = false; L.error = null; await start(); return; }
  S.outside = true;
  go({ login: { ...L, step: 'invite', error: JOIN_ERRORS[answer] || answer } });
}

function loginScreen() {
  const L = S.login, step = next => { L.step = next; L.error = null; render(); };
  const field = (label, attrs, key) => [h('label', { class: 'q' }, label), h('input', { ...attrs, 'aria-label': label, value: L[key] || '', oninput: e => { L[key] = e.target.value; } })];
  const act = work => run(async () => { try { await work(); } catch (e) { L.error = e.message; render(); } });
  const back = (text, to) => h('button', { class: 'link', onclick: () => step(to) }, `‹ ${text}`);
  const count = n => L.joining ? h('p', { class: 'steps' }, `Passo ${n} di 3`) : null;
  const screens = {
    welcome: () => [h('img', { class: 'logo', src: 'icons/lockup.svg', alt: 'Tekna Dok' }), h('p', {}, 'Entra nella tua squadra.'),
      h('button', { class: 'btn main', onclick: () => { L.joining = true; step('invite'); } }, 'Ho un codice'), h('div', { class: 'row' }),
      h('button', { class: 'btn alt', onclick: () => { L.joining = false; step('email'); } }, 'Ho già un account'),
      h('p', { class: 'sm' }, 'Anche da un altro telefono o dal computer: con la stessa email della prima volta.')],
    invite: () => [S.outside ? h('button', { class: 'link', onclick: () => { api.signOut(); location.reload(); } }, 'Esci') : back('Indietro', 'welcome'), count(1), h('h1', {}, 'Il tuo codice'),
      // signed in with an email that is in no team: maybe not the email of the first time, on another device
      S.outside && !L.error ? h('p', { class: 'sm' }, `Con ${api.session?.email || 'questa email'} non sei ancora in una squadra. Usi già Dok Athlon su un altro dispositivo? `
        + "Tocca «Esci» ed entra con l'email che usi lì. Se è la prima volta, scrivi il codice del coach.") : h('p', { class: 'sm' }, 'Te lo ha mandato il coach.'),
      field('Codice', { autocapitalize: 'characters', autocomplete: 'off', placeholder: 'K7F2-Q9', class: 'code' }, 'invite'), field('Data di nascita', { type: 'date', max: today() }, 'birth'),
      h('div', { class: 'row' }), h('button', { class: 'btn main', onclick: () => act(async () => {
        if (!L.invite?.trim() || !L.birth) { L.error = 'Scrivi il codice e la data di nascita.'; render(); return; }
        if (api.signedIn) await join(); else step('email');
      }) }, 'Avanti')],
    email: () => [back('Indietro', L.joining ? 'invite' : 'welcome'), count(2), h('h1', {}, 'La tua email'), h('p', { class: 'sm' }, "Scrivi un'email che leggi: ti mandiamo un codice per entrare."),
      field('Email', { type: 'email', autocomplete: 'email', autocapitalize: 'none', placeholder: 'nome@esempio.it' }, 'email'),
      h('div', { class: 'row' }), h('button', { class: 'btn main', onclick: () => act(async () => { await api.sendCode((L.email || '').trim().toLowerCase()); step('code'); }) }, 'Mandami il codice')],
    code: () => [back('Cambia email', 'email'), count(3), h('h1', {}, 'Controlla la posta'), h('p', { class: 'sm' }, `Scrivi il codice mandato a ${L.email}. Se non lo vedi, guarda nello spam.`),
      field('Codice ricevuto', { inputmode: 'numeric', autocomplete: 'one-time-code', class: 'code' }, 'otp'),
      h('div', { class: 'row' }), h('button', { class: 'btn main', onclick: () => act(async () => { await api.verify(L.email.trim().toLowerCase(), (L.otp || '').trim()); L.otp = ''; if (L.joining) await join(); else await start(); }) }, 'Entra'),
      L.joining && h('p', { class: 'sm' }, 'Poi resti dentro: niente codice ai prossimi accessi.')],
  };
  return h('main', { class: 'login' }, screens[L.step](), L.error && h('p', { class: 'err', role: 'alert' }, L.error));
}

// ---------------------------------------------------------------- with no network (§11, variant A of 11/11/2026)
const icon = (d, size) => {
  const svg = el('svg', { viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true' });
  d.forEach(x => el('path', { d: x, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg));
  return svg;
};
const NO_NET = ['M7 18h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.1 9.1 4.5 4.5 0 0 0 7 18z', 'M4 3l16 18'];
const CLOCK = ['M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z', 'M12 7v5l3 2'];
const LOCK = ['M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z', 'M8 11V8a4 4 0 0 1 8 0v3'];
const pend = () => h('p', { class: 'pend' }, icon(CLOCK, 16), h('span', {}, "Sul telefono · parte appena c'è rete"));

/** When what is on the screen was taken from the cloud. */
function copyLabel() {
  const at = { gare: S.at.races, coach: S.at.messages, scheda: S.at.report, forma: S.cal === 'form' ? S.at.form : null }[S.tab] ?? S.at[`week:${S.monday}`];
  if (!at) return '';
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(at), o = { timeZone: 'Europe/Rome' };
  const time = new Intl.DateTimeFormat('it-IT', { ...o, hour: '2-digit', minute: '2-digit' }).format(at);
  if (day === today()) return ` · copia delle ${time}`;
  if (day > add(today(), -6)) return ` · copia di ${new Intl.DateTimeFormat('it-IT', { ...o, weekday: 'short' }).format(at)} ${time}`;
  return ` · copia del ${new Intl.DateTimeFormat('it-IT', { ...o, day: 'numeric', month: 'short' }).format(at)}`;
}

/** The strip on top: what is seen is the copy on the phone, and how many marks wait. A touch tries the network again. */
function offBar() {
  if (!S.offline) return null;
  const n = S.queue.length;
  return h('button', { class: 'offbar', onclick: () => run(resume), 'aria-label': 'Senza rete: tocca per riprovare' }, icon(NO_NET, 18),
    h('span', {}, 'Senza rete' + copyLabel()), n > 0 && h('em', {}, `${n} da inviare`));
}

function screen() {
  if (!api.signedIn || S.outside) return [loginScreen()];
  if (!S.ready) return [h('main', {}, S.stuck
    ? [h('p', { class: 'center' }, "Senza rete, e sul telefono non c'è ancora una copia: riprova quando c'è campo."), h('button', { class: 'btn alt', onclick: () => run(start) }, 'Riprova')]
    : h('p', { class: 'center' }, 'Un attimo…'))];
  const body = { pista, forma, gare, coach, scheda, strumenti }[S.tab]();
  // the running countdown takes the whole screen: no bar to touch by mistake
  const bare = S.tab === 'strumenti' && S.tool === 'ramp' && ramp().run;
  return [h('main', bare ? { class: 'ramp' } : {}, offBar(), [body].flat(3).filter(Boolean)), ...(bare ? [] : [nav()])];
}

render();
if (api.signedIn) run(start);
addEventListener('online', () => { if (api.signedIn && S.me) run(resume); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && api.signedIn && S.ready && (S.offline || S.queue.length)) run(resume); });
if ('serviceWorker' in navigator && !demo) navigator.serviceWorker.register('sw.js').catch(() => {});
