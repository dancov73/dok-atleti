// Invented data, to look at the pages with no account (?demo=1): nothing leaves the browser. With the phone off the network it answers
// as the cloud would not, so the use with no network can be tried too.
import { offline } from './api.js';

const add = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const stop = (title, detail, channel, n = 0) => ({ title, detail, channel, squares: Array(n).fill(channel) });
// a block of the gym as Dok draws it (view version 5): the exercises with the picture, its phases and the video the coach chose
const CC0 = 'Open Exercise Illustrations · CC0';
const item = (name, dose, pic, phases, video, page) => ({ name, dose, image: pic ? `esercizi/${pic}.webp` : null,
  frames: pic ? Array.from({ length: phases }, (_, i) => `esercizi/${pic}-${i + 1}.webp`) : [], credit: pic ? CC0 : null, video, page });
const gym = { ...stop('Forza', 'Girata 3×3 50 kg\nPanca 3×6 40 kg\nHip thrust 3×6 40 kg\nPlank 3′', 'for'), items: [
  item('Girata', '3×3 50 kg', 'power_clean', 3, 'https://musclewiki.com/', 'https://wger.de/it/exercise/683/view/'),
  item('Panca', '3×6 40 kg', 'bench_press', 2, null, 'https://wger.de/it/exercise/73/view/'),
  item('Hip thrust', '3×6 40 kg', null, 0, 'https://musclewiki.com/', 'https://wger.de/it/exercise/294/view/'),
  item('Plank', '3′', 'plank', 1, null, 'https://wger.de/it/exercise/458/view/'),
] };

// the profiles as Dok publishes them (view version 6): counted by Dok for these same sessions, here only copied
const PROFILE = {
  speed: {"min":53,"ticks":[0,2837,5674,8511],"parts":[{"w":2837,"x":0,"k":"warm"},{"rec":"rec 4′","c":"ala","w":2370,"x":3783,"k":"runs","label":"4×60","bars":[[3783,300,100,"ala"],[4473,300,100,"ala"],[5163,300,100,"ala"],[5853,300,100,"ala"]]},{"rec":"rec 3′","c":"ala","w":1199,"x":7855,"k":"runs","label":"3×30","bars":[[7855,150,100,"ala"],[8380,150,100,"ala"],[8904,150,100,"ala"]]},{"w":946,"x":9054,"k":"cool"}],"rows":4},
  lactic: {"min":38,"ticks":[0,3942,7883],"parts":[{"w":3942,"x":0,"k":"warm"},{"rec":"rec 6′","c":"lat","w":3431,"x":5255,"k":"runs","label":"3×150","bars":[[5255,750,90,"lat"],[6596,750,90,"lat"],[7936,750,90,"lat"]]},{"w":1314,"x":8686,"k":"cool"}],"rows":4},
  gym: {"min":41,"ticks":[0,3659,7317],"parts":[{"c":"for","w":5122,"x":0,"k":"cols","title":"Forza","items":[{"s":[3,3,3],"t":false,"w":1463,"x":0},{"s":[3,3,3],"t":false,"w":1463,"x":1463},{"s":[3,3,3],"t":false,"w":1463,"x":2927},{"s":[0],"t":true,"w":732,"x":4390}]},{"c":"tec","w":3659,"x":6341,"k":"cols","title":"Andature","items":[{"s":[3],"t":true,"w":3659,"x":6341}]}],"rows":4},
  easy: {"min":30,"ticks":[0,5000,10000],"parts":[{"c":"aer","w":10000,"x":0,"k":"steady","l":42}],"rows":4},
  mixed: {"min":48,"ticks":[0,3125,6250,9375],"parts":[{"c":"aer","w":5208,"x":0,"k":"steady","l":42},{"c":"for","w":3750,"x":6250,"k":"cols","title":"Circuito di forza","items":[{"s":[3,3,3],"t":false,"w":1250,"x":6250},{"s":[3,3,3],"t":false,"w":1250,"x":7500},{"s":[0,0,0],"t":false,"w":1250,"x":8750}]}],"rows":4},
  long: {"min":18,"ticks":[0,8563],"parts":[{"rec":"rec 8′","c":"lat","w":10000,"x":0,"k":"runs","label":"3×200","bars":[[0,1000,85,"lat"],[4500,1000,85,"lat"],[9000,1000,85,"lat"]]}],"rows":4},
  circuit: {"min":24,"ticks":[0,6250],"parts":[{"c":"for","w":10000,"x":0,"k":"cols","title":"Circuito di forza","items":[{"s":[3,3,3,3],"t":false,"w":3333,"x":0},{"s":[3,3,3,3],"t":false,"w":3333,"x":3333},{"s":[0,0,0,0],"t":false,"w":3333,"x":6667}]}],"rows":4},
};

export class Demo {
  constructor(today, login = false) {
    this.today = today;
    this.in = !login;
    this.joined = !login;
    this.monday = add(today, -((new Date(today + 'T12:00:00Z').getUTCDay() + 6) % 7));
    const m = this.monday, session = (id, d, title, channels, stops, did = null, extra = {}, profile = null) => ({ id, date: add(m, d), title, text: stops.map(s => `${s.title} ${s.detail}`).join('\n'),
      view: { v: 6, note: '', channels, stops, profile }, did, by_coach: false, coach_mark: null, rpe: did ? 6 : null, note: null, ...extra });
    const speed = [stop('Andature e tecnica', "Andature 15'", 'tec'), stop('4 × 60 m massimali', "dai blocchi · recupero 4'", 'ala', 4), stop('3 × 30 m lanciati massimali', "recupero 3'", 'ala', 3), stop('Defaticamento', '', '')];
    this.sessions = [
      session('s1', 0, 'Velocità: partenze', ['ala', 'tec'], speed, 'DONE', {}, PROFILE.speed),
      session('s2', 1, 'Resistenza', ['lat'], [stop('Riscaldamento', "Andature 15'", 'tec'), stop('3 × 150 m al 90%', "recupero 6'", 'lat', 3), stop('Defaticamento', '', '')], 'DONE', {}, PROFILE.lactic),
      session('s3', 2, 'Forza e tecnica', ['for', 'tec'], [gym, stop('Andature', "Andature 15'", 'tec')], 'OTHER', { note: 'Meno ripetizioni: un giro in meno', rpe: 7 }, PROFILE.gym),
      session('s4', 3, 'Corsa facile', ['aer'], [stop('Corsa', "30' di corsa lenta", 'aer')], 'DONE', {}, PROFILE.easy),
      session('s5', 4, 'Velocità: inseguimenti', ['ala', 'tec'], speed, null, {}, PROFILE.speed),
      session('s6', 5, 'Corsa e forza', ['aer', 'for'], [stop('Corsa', "25' di corsa lenta", 'aer'), stop('Circuito di forza', "3 giri · recupero 2'", 'for')], null, {}, PROFILE.mixed),
      session('s7', 7, 'Velocità', ['ala', 'tec'], speed, null, {}, PROFILE.speed),
      session('s8', 8, 'Resistenza', ['lat'], [stop('3 × 200 m al 85%', "recupero 8'", 'lat', 3)], null, {}, PROFILE.long),
      session('s9', 9, 'Forza', ['for'], [stop('Circuito di forza', "4 giri · recupero 2'", 'for')], null, {}, PROFILE.circuit),
    ];
    this.events = [
      // the call-ups (docs/convocazioni.md): the athlete sees only the races where they have a state
      { id: 'e1', title: 'Regionali cadetti', type: 'Gara', start: add(m, 12), end: null, place: 'Torino', days: null, mine: false, state: 'final',
        events: ['60m'], relays: [{ event: '4x200', leg: 2, reserve: false }], times: { '60m': '15:30' }, note: 'Ritrovo alle 13 al campo, pullman alle 13:30.',
        fidal: { url: 'https://www.fidal.it/', dispositivo: null, results: null }, reply: { answer: 'yes', note: '', at: `${today}T08:00:00Z` } },
      { id: 'e2', title: 'Meeting regionale', type: 'Gara', start: add(m, 26), end: null, place: 'Fossano', days: null, mine: false, state: 'possible',
        events: [], relays: [], times: {}, note: null, fidal: null, reply: null },
      { id: 'e4', title: 'Italiani indoor allievi', type: 'Campionato', start: add(m, 40), end: add(m, 41), place: 'Ancona', days: null, mine: false, state: 'provisional',
        events: ['60m'], relays: [{ event: '4x200', leg: null, reserve: true }], times: {}, note: 'Provvisoria fino ai regionali. Viaggio in pullman, partenza alle 6:30.',
        fidal: { url: 'https://www.fidal.it/', dispositivo: 'https://www.fidal.it/', results: null }, reply: null },
      { id: 'e5', title: "Meeting d'autunno", type: 'Gara', start: add(m, -10), end: null, place: 'Torino', days: null, mine: false, state: 'final',
        events: ['60m'], relays: [], times: {}, note: null, fidal: { url: 'https://www.fidal.it/', dispositivo: null, results: 'https://www.fidal.it/' },
        reply: { answer: 'yes', note: '', at: `${add(m, -14)}T08:00:00Z` } },
      { id: 'e3', title: 'Visita medica', type: 'Visita medica', start: add(m, 8), end: null, place: 'Centro medico', days: null, mine: false, called_for: null, reserve_for: null },
    ];
    this.moods = [[0, 4], [1, 3], [2, 3], [3, 2]].map(([d, v]) => ({ day: add(m, d), sleep_quality: 3, sleep_band: d === 3 ? 3 : 4, fatigue: 3, soreness: 3, stress: 3, mood: v, health: d === 3 ? 1 : 0 }));
    // ?demo=1&stato=100 or stato=fermo: an athlete who already said they are not at 100%, or stopped
    const said = new URLSearchParams(location.search).get('stato');
    this.states = !said ? [] : [said === 'fermo'
      ? { id: 'h1', state: 'stopped', what: 'infortunio', limits: [], note: 'Distorsione alla caviglia destra', start_day: add(today, -2), until_day: add(today, 9), ended_day: null }
      : { id: 'h1', state: 'limited', what: 'dolore', limits: ['correre forte'], note: 'Mi tira il flessore sinistro', start_day: add(today, -1), until_day: null, ended_day: null }];
    this.messages = [
      { id: 'm1', kind: 'NOTICE', from: 'Marco', at: `${today}T10:00:00Z`, text: 'Domani si va al campo coperto. Portate le scarpe da pista.', workout: null, seen: false },
      { id: 'm2', kind: 'SESSION', from: 'Marco', at: `${today}T09:00:00Z`, text: 'Cura i primi 10 metri: spinta lunga.', workout: 's5', seen: false },
      { id: 'm3', kind: 'PERSONAL', from: 'Laura', at: `${add(today, -4)}T18:00:00Z`, text: 'Bel salto sabato: tieni quella rincorsa.', workout: null, seen: true },
    ];
    this.races = [
      { event: '200m', date: '2026-11-29', value: 26.02, mark: '26.02', wind: null, indoor: true, place: 'Ancona' },
      { event: '400m', date: '2026-10-11', value: 61.27, mark: '1:01.27', wind: null, indoor: false, place: 'Torino' },
      { event: '100m', date: '2026-09-20', value: 12.54, mark: '12.54', wind: 0.4, indoor: false, place: 'Torino' },
      { event: '200m', date: '2026-09-06', value: 25.8, mark: '25.80', wind: -0.2, indoor: false, place: 'Fossano' },
      { event: '200 m', date: '2026-05-24', value: 25.95, mark: '25.95', wind: 0.8, indoor: false, place: 'Novara' },
      { event: '200m', date: '2026-02-08', value: 26.4, mark: '26.40', wind: null, indoor: true, place: 'Ancona' },
      { event: '200m', date: '2025-09-14', value: 26.55, mark: '26.55', wind: 1.2, indoor: false, place: 'Asti' },
      { event: '200m', date: '2025-05-11', value: 27.1, mark: '27.10', wind: -0.6, indoor: false, place: 'Alba' },
      { event: '200m', date: '2024', value: 27.62, mark: '27.62', wind: null, indoor: false, place: 'Torino' },
      { event: 'Lungo', date: '2026-08-30', value: 5.42, mark: '5.42', wind: 1.1, indoor: false, place: 'Alba' },
    ];
  }
  /** A race as athlete_week gives it: the state, and from the provisional the events and the reserves (before c17, none of it). */
  weekEvent(e) {
    if (!e.state) return e;
    const { events, relays, times, note, fidal, reply, state, ...rest } = e, called = state !== 'possible';
    if (this.oldCalls) return { ...rest, called_for: called ? [...events, ...relays.filter(r => !r.reserve).map(r => r.event)] : null, reserve_for: called ? relays.filter(r => r.reserve).map(r => r.event) : null };
    return { ...rest, state, called_for: called ? [...events, ...relays.filter(r => !r.reserve).map(r => r.event)] : null, reserve_for: called ? relays.filter(r => r.reserve).map(r => r.event) : null };
  }
  get oldCalls() { return new URLSearchParams(location.search).get('conv') === 'no'; }
  get signedIn() { return this.in; }
  get userId() { return 'demo'; }
  net() { if (navigator.onLine === false) throw offline(); }
  signOut() { this.in = false; }
  async sendCode() { this.net(); }
  async verify(email, code) { this.net(); if (code !== '123456') throw new Error('Codice non valido.'); this.in = true; }
  async seat() { this.net(); return { team_id: 'demo', athlete_id: 'demo' }; }
  async wellness(from, to) { this.net(); return this.moods.filter(w => w.day >= from && w.day <= to); }
  async health() { this.net(); return this.states.filter(x => !x.ended_day); }
  async reports() { this.net(); return []; }
  async rpc(name, a = {}) {
    this.net();
    switch (name) {
      // ?demo=login: K7F2-Q9 and 04/03/2010 join; GIA-USATO is a code already used, to see what the athlete reads then
      case 'athlete_join': if (a.p_code.replace(/\W/g, '').toUpperCase() === 'GIAUSATO') return 'used';
        if (a.p_code.replace(/\W/g, '').toUpperCase() !== 'K7F2Q9' || a.p_birth !== '2010-03-04') return 'wrong'; this.joined = true; return 'ok';
      // ?demo=1&salute=no: an athlete without the consent to the health data
      case 'athlete_me': return this.joined ? { team: 'Squadra di prova', athlete: 'demo', first_name: 'Giulia', health_ok: new URLSearchParams(location.search).get('salute') !== 'no' } : null;
      case 'athlete_week': return {
        sessions: this.sessions.filter(s => s.date >= a.p_from && s.date <= a.p_to),
        events: this.events.filter(e => e.start <= a.p_to && (e.end || e.start) >= a.p_from).map(e => this.weekEvent(e)),
      };
      // ?demo=1&conv=no: a cloud before the call-ups (c17): no athlete_races, the races of the week as before
      case 'athlete_races':
        if (this.oldCalls) throw Object.assign(new Error('Could not find the function public.athlete_races'), { status: 404 });
        return this.events.filter(e => e.state && (e.end || e.start) >= add(this.today, -30)).sort((x, y) => x.start.localeCompare(y.start))
          .map(({ id, title, type, start, end, place, state, events, relays, times, note, fidal, reply }) => ({ id, title, type, start, end, place, state,
            events: state === 'possible' ? [] : events, relays: state === 'possible' ? [] : relays, times: state === 'possible' ? {} : times, note, fidal, reply }));
      case 'athlete_callup_reply': {
        const e = this.events.find(x => x.id === a.p_event && x.state);
        if (!e) throw Object.assign(new Error('Non sei convocato a questa gara.'), { status: 400 });
        if ((e.end || e.start) < this.today) throw Object.assign(new Error('La gara è passata: la risposta non è stata salvata.'), { status: 400 });
        if (a.p_answer == null) { e.reply = null; return null; }
        const note = a.p_note == null ? e.reply?.note ?? null : a.p_note || null, same = e.reply && e.reply.answer === a.p_answer && (e.reply.note || null) === note;
        e.reply = same ? e.reply : { answer: a.p_answer, note, at: new Date().toISOString() };
        return e.reply;
      }
      case 'athlete_results': return { races: this.races };
      // the best marks with the standards, as Dok would publish them (docs/ruoli.md §17); ?demo=1&minimi=no: a cloud without them.
      // Invented standards, not FIDAL's: only to see the page.
      case 'athlete_minimums': {
        const q = new URLSearchParams(location.search).get('minimi');
        if (q === 'no') throw Object.assign(new Error('Could not find the function public.athlete_minimums'), { status: 404 });
        const b200 = { value: 25.8, date: '2026-09-06', place: 'Fossano', indoor: false }, b400 = { value: 61.27, date: '2026-10-11', place: 'Torino', indoor: false };
        const lungo = { value: 5.42, date: '2026-08-30', place: 'Alba', indoor: false };
        return { year: 2027, category: 'Allievi', intro: 'Nel 2027 sei Allieva: minimi dei Campionati italiani Allievi.',
          rows: [
            { event: '200m', best: b200, standards: [{ label: 'Allievi indoor', value: 26.1, ok: true, gap: 0, best: { value: 26.02, date: '2026-11-29', place: 'Ancona', indoor: true } },
              { label: 'Allievi outdoor', ref_year: 2026, value: 25.6, ok: false, gap: 0.2, best: b200 }] },
            { event: '400m', best: b400, standards: [{ label: 'Allievi indoor', value: 59.8, ok: false, gap: 1.47, best: b400 }] },
            { event: 'Lungo', best: lungo, standards: [{ label: 'Allievi indoor', value: 5.5, ok: false, gap: 0.08, best: lungo }] },
            { event: '60m', best: null, note: '8,02 cronometrato a mano: non vale.', standards: [{ label: 'Allievi indoor', value: 8.05, ok: false, gap: null, best: null }] },
            { event: '100m', best: { value: 12.54, date: '2026-09-20', place: 'Torino', indoor: false }, standards: [] }],
          notes: ['Conta il tuo miglior segno valido: indoor 2027, outdoor 2026 e 2027, indoor da novembre 2026, vento regolare, tempo elettrico.'] };
      }
      // the form as Dok would publish it (docs/ruoli.md §12); ?demo=1&forma=no: not published yet
      case 'athlete_form': {
        if (new URLSearchParams(location.search).get('forma') === 'no') return null;
        const t = this.today, race = this.events[0], form = [84, 89, 95, 99, 103, 100, 105, 109], tired = [70, 95, 112, 88, 124, 66, 98, 84];
        return { id: 'demo', athlete: 'demo', v: 1, model: 'demo', at: t, trend: 'up', fatigue: 'usual', usual: [92, 108],
          points: form.map((f, i) => ({ day: add(t, (i - 7) * 7), form: f, fatigue: tired[i] })),
          ahead: [{ day: add(t, 7), form: 112, fatigue: 62 }, { day: race.start, form: 110, fatigue: 34 }].filter((x, i) => i === 1 || add(x.day, 3) <= race.start),
          race: { title: race.title, date: race.start },
          systems: [['ala', 112, 'above'], ['lat', 97, 'usual'], ['aer', 86, 'below'], ['for', 104, 'usual'], ['tec', 100, 'usual']].map(([channel, f, level]) => ({ channel, form: f, level })) };
      }
      case 'athlete_messages': return this.messages;
      case 'athlete_message_seen': this.messages.find(m => m.id === a.p_id).seen = true; return null;
      case 'athlete_mark': Object.assign(this.sessions.find(s => s.id === a.p_workout), { did: a.p_did, rpe: a.p_rpe, note: a.p_note }); return null;
      case 'athlete_wellness': this.moods = this.moods.filter(w => w.day !== a.p_day).concat({ day: a.p_day, sleep_quality: a.p_sleep_quality, sleep_band: a.p_sleep_band, fatigue: a.p_fatigue, soreness: a.p_soreness, stress: a.p_stress, mood: a.p_mood, health: a.p_health,
        note: a.p_note === undefined ? this.moods.find(w => w.day === a.p_day)?.note || null : a.p_note || null }); return null;
      case 'athlete_health': {
        const was = this.states.find(x => x.id === a.p_id);
        if (!was && this.states.some(x => x.state === 'stopped' && !x.ended_day)) throw new Error('sei fermo: il rientro lo decide il coach');
        if (was?.state === 'stopped' && a.p_state !== 'stopped') throw new Error('il rientro lo decide il coach');
        this.states = this.states.filter(x => x.id !== a.p_id).map(x => x.ended_day ? x : { ...x, ended_day: add(this.today, -1) })
          .concat({ id: a.p_id, state: a.p_state, what: a.p_what, limits: a.p_limits || [], note: a.p_note, start_day: was?.start_day || this.today, until_day: a.p_until, ended_day: null });
        return null;
      }
      case 'athlete_health_end': this.states = this.states.map(x => x.id === a.p_id ? { ...x, ended_day: add(this.today, -1) } : x); return null;
      case 'athlete_absence': {
        const id = a.p_id || `a${Date.now()}`;
        this.events = this.events.filter(e => e.id !== id).concat({ id, title: a.p_reason, type: 'Assenza', start: a.p_start, end: a.p_end, place: null, days: a.p_days?.length ? a.p_days : null, mine: true, called_for: null, reserve_for: null });
        return id;
      }
      case 'athlete_absence_remove': this.events = this.events.filter(e => e.id !== a.p_id); return null;
      default: throw new Error(name);
    }
  }
}
