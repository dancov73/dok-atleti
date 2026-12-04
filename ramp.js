// The pre-race warm-up countdown, RAMP (docs/ruoli.md §15; the spec «Countdown pre-gara RAMP» and the guide «Il riscaldamento
// RAMP» of k3iron.it). The models are data, countdown-pregara.json, never written here: a revision of the times changes no code.
// Every time is in minutes from the start of the race (T0): −55 is 55 minutes before. No dates here: the page turns them into hours.

/** The colours of the phases, the same as the cards of the guide. Not orange nor blue: on the site they say men and women. */
export const COLORS = { raise: '#F7C600', activate_mobilise: '#3CC47C', potentiate: '#B48CF2', wait: 'rgba(138,138,138,.45)', final: '#D9D9D9' };

/** A model is used only if its phases follow each other, the last ends at 0, each lasts what it says and they add up. */
export function valid(m) {
  const f = m?.fasi;
  if (!Array.isArray(f) || !f.length || f.at(-1).fine_min !== 0 || f[0].inizio_min !== -m.durata_totale_min) return false;
  for (let i = 0; i < f.length; i++) {
    if (f[i].fine_min - f[i].inizio_min !== f[i].durata_min) return false;
    if (i && f[i - 1].fine_min !== f[i].inizio_min) return false;
  }
  return f.reduce((s, p) => s + p.durata_min, 0) === m.durata_totale_min && f.some(p => p.tipo === 'potentiate');
}
export const models = data => (data?.modelli || []).filter(valid);

/** «Il conto alla rovescia: 100 e 200 metri» as «100 e 200 metri» in the list; the other titles as they are. */
export const shortTitle = (m, lang) => m.titolo[lang].replace(/^(Il conto alla rovescia|The countdown): /, '');

/** The notes, with a line that goes on in the next one joined to it (two models break a sentence in two). */
export function notes(m, lang) {
  const out = [];
  for (const n of m.note?.[lang] || []) {
    if (out.length && !/[.:!?]$/.test(out.at(-1).trim())) out[out.length - 1] += ' ' + n.trim(); else out.push(n.trim());
  }
  return out;
}

/**
 * The plan of [m] in [lang]. [call]: when the call room closes, if given; [now]: when the countdown starts, if after the start of
 * the warm-up (both in minutes from T0).
 * - Rule 2: a call room closing before the end of Potentiate brings every phase up to Potentiate earlier, so Potentiate ends at
 *   the closing; the wait grows. Wait and final stay where they are.
 * - Rule 3: a late start shortens Raise down to half of it, then Activate + Mobilise down to half, never Potentiate. If even so
 *   the time is short: Potentiate whole and at least 5 minutes of Raise (less only if the wait would not hold Potentiate).
 * A shortened phase keeps its exercises and says «Tempo ridotto». The result: the phases with start and end, and what happened.
 */
export function plan(m, lang = 'it', { call = null, now = null } = {}) {
  let ph = m.fasi.map(f => ({ tipo: f.tipo, nome: f.nome[lang], esercizi: f.esercizi[lang], start: f.inizio_min, end: f.fine_min, reduced: false }));
  const out = { phases: ph, early: 0, short: false };
  let pot = ph.findIndex(p => p.tipo === 'potentiate');
  if (call != null && call < ph[pot].end) {
    out.early = ph[pot].end - call;
    for (let i = 0; i <= pot; i++) { ph[i].start -= out.early; ph[i].end -= out.early; }
    ph[pot + 1].start = ph[pot].end;
  }
  if (now != null && now > ph[0].start && now < ph[pot].start) {
    let late = now - ph[0].start;
    const before = ph.slice(0, pot), cut = before.map(() => 0);
    for (const t of ['raise', 'activate_mobilise']) {
      const i = before.findIndex(p => p.tipo === t);
      if (i < 0 || late <= 0) continue;
      cut[i] = Math.min(late, (before[i].end - before[i].start) / 2);
      late -= cut[i];
    }
    if (late <= 1e-9) {
      let t = now;
      before.forEach((p, i) => { const d = p.end - p.start - cut[i]; Object.assign(p, { start: t, end: t + d, reduced: cut[i] > 0 }); t += d; });
      return out;
    }
  }
  if (now != null && now > ph[0].start && now < 0) {
    // not enough time: Potentiate whole and at least 5 minutes of Raise, nothing else before it
    out.short = true;
    const p = ph[pot], potD = p.end - p.start, waitEnd = ph[pot + 1]?.end ?? 0, raise = ph.find(x => x.tipo === 'raise');
    const r = Math.max(0, Math.min(5, waitEnd - potD - now));
    const kept = [];
    if (r > 0 && raise) kept.push(Object.assign(raise, { start: now, end: now + r, reduced: true }));
    Object.assign(p, { start: now + r, end: Math.min(now + r + potD, waitEnd), reduced: now + r + potD > waitEnd });
    kept.push(p);
    const rest = ph.slice(pot + 1);
    if (rest[0]) rest[0].start = p.end;
    out.phases = [...kept, ...rest].filter(x => x.end > x.start);
  }
  return out;
}

/** The words of the countdown: the app speaks the language of the phone, the models too. */
export const WORDS = {
  it: {
    go: (n, d) => `Si comincia: ${n}, ${d} minuti`, phase: (n, d, x) => `Ora: ${n}, ${d} min. Primo esercizio: ${x}`, last: 'Ultimo sforzo, poi recupero',
    routine: x => `Routine dell'attesa: ${x}`, final: x => `Stimolo finale: ${x}`, minute: 'Un minuto alla partenza',
    early: n => `La camera d'appello chiude prima della fine del potenziamento: il piano è stato anticipato di ${n} minuti.`,
    short: 'Tempo insufficiente per il riscaldamento completo: fai il potenziamento e almeno 5 minuti di Raise.',
    reduced: 'Tempo ridotto: fai meno ripetizioni', heat: "Tra batteria e finale passa meno di un'ora: non serve un nuovo riscaldamento completo.",
    disclaimer: "Tempi ed esercizi sono indicazioni da adattare al livello dell'atleta e agli orari della manifestazione. Non sostituiscono il giudizio dell'allenatore.",
    guide: 'https://www.k3iron.it/riscaldamento-ramp-schede-gara/', guideLink: 'La guida completa ›',
    title: 'Riscaldamento pre-gara', row: 'Countdown RAMP verso la partenza', race: 'Gara', start: 'Partenza', call: "Camera d'appello", optional: 'facoltativa',
    heatTime: 'Orario della batteria', minutes: n => `${n} minuti di riscaldamento`, plan: 'Il piano', startAt: 'Partenza', go2: 'Avvia',
    goNote: "Da lì lo schermo resta acceso: tieni l'app aperta.", watch: "Anche sull'orologio, come notifiche del telefono", past: 'Questa partenza è già passata.',
    toStart: t => `Alla partenza delle ${t}`, now: 'Ora', inTime: (n, t) => `${n} tra ${t}`, next: t => `Dopo, alle ${t}`, begins: t => `Il riscaldamento comincia alle ${t}`,
    beginsIn: t => `tra ${t}`, move: 'Sposta la partenza', locked: 'Bloccato · tieni premuto per sbloccare', lock: 'Blocca', exit: 'Esci',
    exitAsk: 'Fermare il countdown?', luck: 'In bocca al lupo', stopped: t => `Partenza delle ${t}. Il countdown si è fermato: non registra nulla.`, close: 'Chiudi',
    lost: 'Avvisi mentre lo schermo era spento: non sono suonati.', heatHint: 'per sapere se serve un nuovo riscaldamento',
  },
  en: {
    go: (n, d) => `Here we go: ${n}, ${d} minutes`, phase: (n, d, x) => `Now: ${n}, ${d} min. First exercise: ${x}`, last: 'Last effort, then recover',
    routine: x => `Waiting routine: ${x}`, final: x => `Final stimulus: ${x}`, minute: 'One minute to the start',
    early: n => `The call room closes before the end of potentiation: the plan has been moved ${n} minutes earlier.`,
    short: 'Not enough time for the full warm-up: do the potentiation and at least 5 minutes of Raise.',
    reduced: 'Shorter time: do fewer reps', heat: 'Less than an hour between heat and final: no need for a new full warm-up.',
    disclaimer: "Times and exercises are suggestions to adapt to the athlete's level and the meet schedule. They do not replace the coach's judgment.",
    guide: 'https://www.k3iron.it/en/ramp-warm-up-race-day-cards/', guideLink: 'The full guide ›',
    title: 'Pre-race warm-up', row: 'RAMP countdown to the start', race: 'Race', start: 'Start', call: 'Call room', optional: 'optional',
    heatTime: 'Heat time', minutes: n => `${n} minutes of warm-up`, plan: 'The plan', startAt: 'Start', go2: 'Start',
    goNote: 'From then on the screen stays on: keep the app open.', watch: 'Also on the watch, as phone notifications', past: 'This start time has already passed.',
    toStart: t => `To the start at ${t}`, now: 'Now', inTime: (n, t) => `${n} in ${t}`, next: t => `Next, at ${t}`, begins: t => `The warm-up starts at ${t}`,
    beginsIn: t => `in ${t}`, move: 'Move the start', locked: 'Locked · hold to unlock', lock: 'Lock', exit: 'Exit',
    exitAsk: 'Stop the countdown?', luck: 'Good luck', stopped: t => `Start at ${t}. The countdown has stopped: it records nothing.`, close: 'Close',
    lost: 'Alerts while the screen was off: they did not sound.', heatHint: 'to know whether a new warm-up is needed',
  },
};

/**
 * The alerts of a plan (§5 of the spec), each with its moment, its kind (how it sounds) and its words: the start of the warm-up,
 * the start of each phase, a minute before the end of Potentiate, every 5 minutes of a wait longer than 10, the final stimulus,
 * a minute before the start.
 */
export function alerts(p, lang = 'it') {
  const w = WORDS[lang], out = [];
  p.phases.forEach((f, i) => {
    const d = Math.round(f.end - f.start);
    if (i === 0) out.push({ at: f.start, kind: 'phase', text: w.go(f.nome, d) });
    else if (f.tipo === 'final') out.push({ at: f.start, kind: 'final', text: w.final(f.esercizi[0]) });
    else out.push({ at: f.start, kind: 'phase', text: w.phase(f.nome, d, f.esercizi[0]) });
    if (f.tipo === 'potentiate' && f.end - f.start > 1) out.push({ at: f.end - 1, kind: 'last', text: w.last });
    if (f.tipo === 'wait' && f.end - f.start > 10) for (let t = f.start + 5; t < f.end - 1e-9; t += 5) out.push({ at: t, kind: 'routine', text: w.routine(f.esercizi.join(', ')) });
  });
  out.push({ at: -1, kind: 'minute', text: w.minute });
  return out.sort((a, b) => a.at - b.at).map((a, i) => ({ ...a, id: `${i}@${a.at}` }));
}

/** Where the countdown is at [now]: the phase (−1 before the warm-up), the next one, and whether it is over. */
export function where(p, now) {
  const i = p.phases.findIndex(f => now >= f.start && now < f.end);
  return { i, next: i >= 0 ? p.phases[i + 1] || null : now < p.phases[0].start ? p.phases[0] : null, before: now < p.phases[0].start, over: now >= 0 };
}
