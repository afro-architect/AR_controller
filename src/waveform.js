// Scrolling waveform like Serato / rekordbox, drawn from the MP3 itself.
// Toggles: Beats, Bars, BPM, Key (Camelot). Marks (loop, jump, cue) come from annotations.json.

const CAMELOT = {
  '1A': 'A♭ minor', '2A': 'E♭ minor', '3A': 'B♭ minor', '4A': 'F minor', '5A': 'C minor', '6A': 'G minor',
  '7A': 'D minor', '8A': 'A minor', '9A': 'E minor', '10A': 'B minor', '11A': 'F♯ minor', '12A': 'D♭ minor',
  '1B': 'B major', '2B': 'F♯ major', '3B': 'D♭ major', '4B': 'A♭ major', '5B': 'E♭ major', '6B': 'B♭ major',
  '7B': 'F major', '8B': 'C major', '9B': 'G major', '10B': 'D major', '11B': 'A major', '12B': 'E major',
};
// Keys that blend smoothly with a given Camelot key: same number other letter, and one step either way.
export function camelotMatches(code) {
  const m = /^(\d{1,2})([AB])$/.exec(code || '');
  if (!m) return [];
  const n = +m[1], l = m[2], up = (n % 12) + 1, dn = ((n + 10) % 12) + 1;
  return [`${dn}${l}`, `${up}${l}`, `${n}${l === 'A' ? 'B' : 'A'}`];
}
export const camelotName = (c) => CAMELOT[c] || '';

const COL = { low: '#8f3ff5', mid: '#c8993f', high: '#f4ecdc', bg: '#16302f', grid: 'rgba(244,236,220,.28)', bar: 'rgba(244,236,220,.75)', head: '#ffffff' };
const WINDOW = 8;      // seconds visible in the scrolling view
const PX = 2;          // pixels per peak column in the overview

let ctx;
const cache = new Map();
function decode(url) {
  ctx ||= new (window.AudioContext || window.webkitAudioContext)();
  if (!cache.has(url)) cache.set(url, fetch(url).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)));
  return cache.get(url);
}

// 3-band peaks (low / mid / high) per column, so the colors show what is in the sound.
function analyse(ab, cols) {
  const d = ab.getChannelData(0), sr = ab.sampleRate, per = Math.max(1, Math.floor(d.length / cols));
  const aL = 1 - Math.exp(-2 * Math.PI * 200 / sr), aM = 1 - Math.exp(-2 * Math.PI * 2500 / sr);
  let l1 = 0, l2 = 0;
  const lo = new Float32Array(cols), mi = new Float32Array(cols), hi = new Float32Array(cols);
  for (let c = 0; c < cols; c++) {
    let pl = 0, pm = 0, ph = 0;
    for (let i = c * per; i < Math.min(d.length, (c + 1) * per); i++) {
      const s = d[i]; l1 += aL * (s - l1); l2 += aM * (s - l2);
      const low = l1, mid = l2 - l1, high = s - l2;
      pl = Math.max(pl, Math.abs(low)); pm = Math.max(pm, Math.abs(mid)); ph = Math.max(ph, Math.abs(high));
    }
    lo[c] = pl; mi[c] = pm; hi[c] = ph;
  }
  const mx = Math.max(...lo, ...mi, ...hi, 1e-6);
  for (let c = 0; c < cols; c++) { lo[c] /= mx; mi[c] /= mx; hi[c] /= mx; }
  return { lo, mi, hi, per, sr };
}

// How two Camelot keys relate, in plain words.
function keyPair(a, b) {
  if (!a || !b) return '';
  if (a === b) return `Both songs are in ${a} (${camelotName(a)}), the same key, so they blend smoothly.`;
  if (camelotMatches(a).includes(b)) return `${a} (${camelotName(a)}) and ${b} (${camelotName(b)}) are neighbors on the Camelot wheel, so they blend smoothly.`;
  return `${a} and ${b} are far apart on the Camelot wheel, so they may clash when mixed.`;
}

export function createWaveform(root, audio) {
  root.innerHTML = `
    <div class="wf-bar" role="group" aria-label="Waveform display options">
      <button class="wf-t" data-k="wave" aria-pressed="false">Waveform</button>
      <button class="wf-t sub" data-k="beats" aria-pressed="true">Beats</button>
      <button class="wf-t sub" data-k="bars" aria-pressed="true">Bars</button>
      <button class="wf-t sub" data-k="bpm" aria-pressed="true">BPM</button>
      <button class="wf-t sub" data-k="key" aria-pressed="true">Key</button>
      <button class="wf-t sub" data-k="sync" aria-pressed="true">Sync</button>
    </div>
    <div class="wf-body" hidden>
      <div class="wf-read"><span data-r="bpm"></span><span data-r="key"></span><span data-r="pos"></span></div>
      <canvas class="wf-main" height="96"></canvas>
      <canvas class="wf-over" height="22"></canvas>
      <p class="wf-note" data-r="note"></p>
      <p class="wf-legend"><i style="background:${COL.low}"></i>Bass <i style="background:${COL.mid}"></i>Mids <i style="background:${COL.high}"></i>Highs</p>
    </div>`;
  const qp = new URLSearchParams(location.search), T0 = parseFloat(qp.get('t')) || 0;  // ?wave&t=12 opens the waveform at 12 s (for screenshots)
  let nosync = false;
  const st = { wave: qp.has('wave'), beats: true, bars: true, bpm: true, key: true, sync: true };
  const body = root.querySelector('.wf-body'), main = root.querySelector('.wf-main'), over = root.querySelector('.wf-over');
  const $ = (k) => root.querySelector(`[data-r="${k}"]`);
  let meta = null, lanes = null, mix = null, raf = 0, token = 0;
  const LH = () => (lanes && lanes.length > 1 ? 80 : 96);

  root.querySelector('[data-k=wave]').setAttribute('aria-pressed', st.wave);
  root.querySelectorAll('.wf-t').forEach((b) => b.addEventListener('click', () => {
    st[b.dataset.k] = !st[b.dataset.k];
    b.setAttribute('aria-pressed', st[b.dataset.k]);
    sync(); draw();
  }));
  function sync() {
    const multi = lanes && lanes.length > 1;
    body.hidden = !st.wave || !meta;
    root.querySelectorAll('.sub').forEach((b) => (b.hidden = !st.wave || (b.dataset.k === 'sync' && (!multi || nosync))));
    $('bpm').hidden = !st.bpm; $('key').hidden = !st.key;
    $('pos').hidden = multi ? !st.sync && !(st.beats || st.bars) : !(st.beats || st.bars);
    let note = '';
    if (st.key && meta) note = multi ? keyPair(lanes[0].key, lanes[1].key) : meta.key ? keyNote(meta.key) : '';
    $('note').textContent = note; $('note').hidden = !note;
    if (st.wave && mix) size();
  }
  function keyNote(k) {
    const mm = camelotMatches(k).map((c) => `${c} (${camelotName(c)})`).join(', ');
    return `Camelot ${k} is ${camelotName(k)}. Blends well with ${mm}.`;
  }
  function size() {
    const w = Math.round(body.clientWidth || 300), dpr = devicePixelRatio || 1, mh = LH() * (lanes ? lanes.length : 1);
    for (const [c, h] of [[main, mh], [over, 22]]) { c.width = w * dpr; c.height = h * dpr; c.style.height = h + 'px'; }
  }

  const analysed = new Map();
  async function prep(url) {
    const ab = await decode(url);
    if (!analysed.has(url)) analysed.set(url, { ...analyse(ab, 1600), dur: ab.duration });
    return analysed.get(url);
  }
  async function load(e) {
    meta = e.bpm || e.lanes ? e : null;
    const my = ++token; lanes = null; mix = null;
    root.hidden = false;
    root.querySelector('[data-k="wave"]').hidden = !meta;
    if (!meta) { sync(); return; }
    nosync = !!e.nosync; st.sync = !nosync;
    const defs = e.lanes || [{ audio: e.audio, label: '', short: '', bpm: e.bpm, key: e.key, firstBeat: e.firstBeat, beatsPerBar: e.beatsPerBar, beatTimes: e.beatTimes }];
    lanes = defs.map((l) => ({ ...l, first: l.firstBeat || 0, bpb: l.beatsPerBar || 4, spb: 60 / l.bpm, bt: l.beatTimes || null, d: null }));
    $('bpm').textContent = lanes.map((l) => `${l.short ? l.short + ' ' : ''}${l.bpm}`).join(' · ') + ' BPM';
    $('key').textContent = lanes.map((l) => (l.key ? `${l.short ? l.short + ' ' : 'Key '}${l.key}` : '')).filter(Boolean).join(' · ');
    sync();
    try {
      const [m, ...ds] = await Promise.all([prep(e.audio), ...lanes.map((l) => prep(l.audio))]);
      if (my !== token) return;
      mix = m; lanes.forEach((l, i) => (l.d = ds[i]));
      size(); sync(); draw();
    } catch { /* decoding failed (for example opened from a file): the page just shows no waveform */ }
  }

  // beat number <-> seconds for one lane (uses the lane's beatTimes when its tempo changes)
  const sec = (l, beat) => {
    const a = l.bt;
    if (!a) return l.first + beat * l.spb;
    const i = Math.min(Math.max(Math.floor(beat), 0), a.length - 2);
    return a[i] + (beat - i) * (a[i + 1] - a[i]);
  };
  const beatAt = (l, t) => {
    const a = l.bt;
    if (!a) return (t - l.first) / l.spb;
    let lo = 0, hi = a.length - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m] <= t) lo = m; else hi = m - 1; }
    return lo + (t - a[lo]) / (a[lo + 1] - a[lo]);
  };
  const lastBeat = (l) => (l.bt ? l.bt.length - 1 : Math.floor((l.d.dur - l.first) / l.spb));

  function columns(g, d, t0, t1, w, h, mid) {
    const { lo, mi, hi, per, sr } = d, cps = sr / per;
    for (let x = 0; x < w; x++) {
      const t = t0 + (x / w) * (t1 - t0), c = Math.floor(t * cps);
      if (c < 0 || c >= lo.length) continue;
      for (const [v, col] of [[lo[c], COL.low], [mi[c], COL.mid], [hi[c], COL.high]]) {
        g.fillStyle = col; const hh = Math.max(1, v * h * 0.5); g.fillRect(x, mid - hh, 1, hh * 2);
      }
    }
  }
  const FLAG = { jump: ['#ff7a59', '»'], cue: ['#5ad1a8', '▶'], 'loop-in': [COL.mid, '['], 'loop-out': [COL.mid, ']'] };

  function drawLane(g, l, i, w, lh, t0, t1, X, dpr, multi) {
    const y0 = i * lh;
    g.save(); g.beginPath(); g.rect(0, y0, w, lh); g.clip(); g.translate(0, y0);
    g.fillStyle = COL.bg; g.fillRect(0, 0, w, lh);
    // loop regions behind the wave
    const lm = [...(meta.marks || []), ...(l.marks || [])];
    for (const m of lm) if (m.type === 'loop-in') {
      const out = lm.find((o) => o.type === 'loop-out' && o.beat > m.beat);
      if (out) { g.fillStyle = 'rgba(200,153,63,.22)'; g.fillRect(X(sec(l, m.beat)), 0, X(sec(l, out.beat)) - X(sec(l, m.beat)), lh); }
    }
    columns(g, l.d, t0, t1, w, lh * 0.78, lh * 0.5);
    g.font = `600 ${10 * dpr}px ui-monospace, Menlo, monospace`; g.textBaseline = 'top';
    if (st.beats || st.bars) {
      const b0 = Math.floor(beatAt(l, t0)), b1 = Math.ceil(beatAt(l, t1));
      for (let b = Math.max(0, b0); b <= Math.min(b1, lastBeat(l)); b++) {
        const x = Math.round(X(sec(l, b))), isBar = b % l.bpb === 0;
        if (isBar && st.bars) {
          g.fillStyle = COL.bar; g.fillRect(x, 0, Math.max(1, dpr * 1.5), lh);
          g.fillStyle = COL.head; g.fillText(String(b / l.bpb + 1), x + 4 * dpr, 3 * dpr);
        } else if (st.beats) {
          g.fillStyle = COL.grid; g.fillRect(x, isBar ? 0 : lh * 0.62, dpr, isBar ? lh : lh * 0.38);
          if (!isBar) { g.fillStyle = 'rgba(244,236,220,.7)'; g.fillText(String((b % l.bpb) + 1), x + 3 * dpr, lh - 13 * dpr); }
        }
      }
    }
    // marks that belong to this lane: regions, words, flags
    for (const m of l.marks || []) {
      const x = X(sec(l, m.beat));
      if (m.end != null) {
        const x1 = X(sec(l, m.end)); if (x1 < 0 || x > w) continue;
        g.fillStyle = 'rgba(143,63,245,.38)'; g.fillRect(x, 0, x1 - x, lh); g.fillStyle = '#b98cff'; g.fillRect(x, 0, dpr * 1.5, lh);
        if (m.label) { g.fillStyle = COL.head; g.fillText(m.label, Math.max(x, 0) + 6 * dpr, lh - 27 * dpr); }
      } else if (m.type === 'word') {
        if (x < -120 || x > w + 120) continue;
        g.font = `700 ${12 * dpr}px ui-monospace, Menlo, monospace`; g.fillStyle = COL.head; g.fillText(m.label, x + 2 * dpr, lh * 0.5 - 6 * dpr);
        g.font = `600 ${10 * dpr}px ui-monospace, Menlo, monospace`;
      }
    }
    if (multi) {   // lane tag
      const tag = l.label || '';
      const tw = g.measureText(tag).width + 10 * dpr; g.fillStyle = 'rgba(22,48,47,.85)'; g.fillRect(w - tw - 4 * dpr, 3 * dpr, tw, 15 * dpr);
      g.fillStyle = COL.head; g.fillText(tag, w - tw + 1 * dpr, 6 * dpr);
    }
    g.restore();
  }

  function draw() {
    if (!lanes || !mix || body.hidden || !lanes[0].d) return;
    const t = Math.min((audio.paused && !audio.currentTime ? T0 : audio.currentTime) || 0, mix.dur), dpr = devicePixelRatio || 1;
    const multi = lanes.length > 1, lh = LH() * dpr;
    let g = main.getContext('2d'), w = main.width, h = main.height;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = COL.bg; g.fillRect(0, 0, w, h);
    const t0 = t - WINDOW / 2, t1 = t + WINDOW / 2, X = (s) => ((s - t0) / WINDOW) * w;
    lanes.forEach((l, i) => drawLane(g, l, i, w, lh, t0, t1, X, dpr, multi));
    if (multi) { g.fillStyle = COL.head; g.fillRect(0, lh - dpr, w, 2 * dpr); }
    g.font = `600 ${10 * dpr}px ui-monospace, Menlo, monospace`; g.textBaseline = 'top';
    // global marks: regions across all lanes, loop and jump flags, cue flags, tap ticks
    const A = lanes[0];
    for (const m of meta.marks || []) {
      if (m.end != null) {
        const x0 = X(sec(A, m.beat)), x1 = X(sec(A, m.end)); if (x1 < 0 || x0 > w) continue;
        g.fillStyle = 'rgba(143,63,245,.20)'; g.fillRect(x0, 0, x1 - x0, h); g.fillStyle = '#b98cff'; g.fillRect(x0, 0, dpr * 1.5, h);
        g.fillStyle = COL.head; g.fillText(m.label, Math.max(x0, 0) + 6 * dpr, h - 17 * dpr); continue;
      }
      const x = X(sec(A, m.beat)); if (x < -80 || x > w + 80) continue;
      if (m.type === 'tap') { g.fillStyle = '#5ad1a8'; g.beginPath(); g.moveTo(x - 5 * dpr, 0); g.lineTo(x + 5 * dpr, 0); g.lineTo(x, 9 * dpr); g.closePath(); g.fill(); continue; }
      const [col, glyph] = FLAG[m.type] || [COL.mid, '|'];
      g.fillStyle = col; g.fillRect(x - dpr, 0, 2 * dpr, h);
      g.beginPath(); g.moveTo(x, h - 20 * dpr); g.lineTo(x + 8 * dpr, h - 20 * dpr); g.lineTo(x + 8 * dpr, h - 4 * dpr); g.lineTo(x, h - 4 * dpr); g.closePath(); g.fill();
      g.fillStyle = COL.bg; g.fillText(glyph, x + 1.5 * dpr, h - 17 * dpr);
      if (m.label) { g.fillStyle = col; g.fillText(m.label, x + 12 * dpr, h - 17 * dpr); }
    }
    // sync check: how far apart are the beats of deck A and deck B right now?
    let locked = false, apart = 0;
    if (multi) {
      const pa = beatAt(lanes[0], t), pb = beatAt(lanes[1], t);
      apart = ((pb - pa + 100.5) % 1) - 0.5; locked = Math.abs(apart) < 0.04;
    }
    g.fillStyle = multi && st.sync && locked ? '#5ad1a8' : COL.head; g.fillRect(w / 2 - dpr, 0, 2 * dpr, h);
    // overview
    g = over.getContext('2d'); w = over.width; const oh = over.height;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = COL.bg; g.fillRect(0, 0, w, oh);
    columns(g, mix, 0, mix.dur, w, oh, oh / 2);
    for (const m of meta.marks || []) {
      if (m.end != null) { g.fillStyle = 'rgba(143,63,245,.45)'; g.fillRect((sec(A, m.beat) / mix.dur) * w, 0, ((sec(A, m.end) - sec(A, m.beat)) / mix.dur) * w, oh); }
      else if (m.type !== 'tap') { g.fillStyle = m.type === 'jump' ? '#ff7a59' : COL.mid; g.fillRect((sec(A, m.beat) / mix.dur) * w, 0, dpr, oh); }
    }
    g.fillStyle = COL.head; g.fillRect((t / mix.dur) * w, 0, 2 * dpr, oh);
    // readouts
    lanes.forEach((l, i) => { l.live = l.bt ? (() => { const k = Math.min(Math.floor(Math.max(0, beatAt(l, t))), l.bt.length - 2); return 60 / (l.bt[k + 1] - l.bt[k]); })() : l.bpm; });
    $('bpm').textContent = lanes.map((l) => `${l.short ? l.short + ' ' : ''}${l.live.toFixed(l.bt ? 0 : 0)}`).join(' · ') + ' BPM';
    const beat = Math.max(0, beatAt(A, t)), bar = Math.floor(beat / A.bpb) + 1, inBar = Math.floor(beat % A.bpb) + 1;
    if (multi && st.sync) $('pos').textContent = locked ? 'In sync' : `${Math.abs(apart * A.spb * 1000).toFixed(0)} ms ${apart > 0 ? 'late' : 'early'}`;
    else $('pos').textContent = st.bars && st.beats ? `Bar ${bar} · Beat ${inBar}` : st.bars ? `Bar ${bar}` : `Beat ${Math.floor(beat) + 1}`;
    $('pos').hidden = multi ? !(st.sync || st.beats || st.bars) : !(st.beats || st.bars);
  }
  function tick() { draw(); raf = requestAnimationFrame(tick); }
  audio.addEventListener('play', () => { cancelAnimationFrame(raf); tick(); });
  audio.addEventListener('pause', () => { cancelAnimationFrame(raf); draw(); });
  audio.addEventListener('ended', () => { cancelAnimationFrame(raf); draw(); });
  addEventListener('resize', () => { if (mix) { size(); draw(); } });
  over.addEventListener('click', (ev) => { if (mix) { audio.currentTime = ((ev.offsetX / over.clientWidth) * mix.dur); draw(); } });

  return { load, clear() { token++; lanes = null; mix = null; meta = null; root.hidden = true; cancelAnimationFrame(raf); } };
}
