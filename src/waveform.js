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

export function createWaveform(root, audio) {
  root.innerHTML = `
    <div class="wf-bar" role="group" aria-label="Waveform display options">
      <button class="wf-t" data-k="wave" aria-pressed="false">Waveform</button>
      <button class="wf-t sub" data-k="beats" aria-pressed="true">Beats</button>
      <button class="wf-t sub" data-k="bars" aria-pressed="true">Bars</button>
      <button class="wf-t sub" data-k="bpm" aria-pressed="true">BPM</button>
      <button class="wf-t sub" data-k="key" aria-pressed="true">Key</button>
    </div>
    <div class="wf-body" hidden>
      <div class="wf-read"><span data-r="bpm"></span><span data-r="key"></span><span data-r="pos"></span></div>
      <canvas class="wf-main" height="96"></canvas>
      <canvas class="wf-over" height="22"></canvas>
      <p class="wf-note" data-r="note"></p>
      <p class="wf-legend"><i style="background:${COL.low}"></i>Bass <i style="background:${COL.mid}"></i>Mids <i style="background:${COL.high}"></i>Highs</p>
    </div>`;
  const qp = new URLSearchParams(location.search), T0 = parseFloat(qp.get('t')) || 0;  // ?wave&t=12 opens the waveform at 12 s (for screenshots)
  const st = { wave: qp.has('wave'), beats: true, bars: true, bpm: true, key: true };
  const body = root.querySelector('.wf-body'), main = root.querySelector('.wf-main'), over = root.querySelector('.wf-over');
  const $ = (k) => root.querySelector(`[data-r="${k}"]`);
  let meta = null, data = null, raf = 0, token = 0;

  root.querySelector('[data-k=wave]').setAttribute('aria-pressed', st.wave);
  root.querySelectorAll('.wf-t').forEach((b) => b.addEventListener('click', () => {
    st[b.dataset.k] = !st[b.dataset.k];
    b.setAttribute('aria-pressed', st[b.dataset.k]);
    sync(); draw();
  }));
  function sync() {
    body.hidden = !st.wave || !meta;
    root.querySelectorAll('.sub').forEach((b) => (b.hidden = !st.wave));
    $('bpm').hidden = !st.bpm; $('key').hidden = !st.key;
    $('pos').hidden = !(st.beats || st.bars);
    $('note').textContent = st.key && meta?.key ? keyNote(meta.key) : '';
    $('note').hidden = !$('note').textContent;
    if (st.wave && data) size();
  }
  function keyNote(k) {
    const mm = camelotMatches(k).map((c) => `${c} (${camelotName(c)})`).join(', ');
    return `Camelot ${k} is ${camelotName(k)}. Blends well with ${mm}.`;
  }
  function size() {
    const w = Math.round(body.clientWidth || 300), dpr = devicePixelRatio || 1;
    for (const [c, h] of [[main, 96], [over, 22]]) { c.width = w * dpr; c.height = h * dpr; c.style.height = h + 'px'; }
  }

  async function load(e) {
    meta = e.bpm ? e : null;
    const my = ++token; data = null;
    root.hidden = false;
    root.querySelector('[data-k="wave"]').hidden = !meta;
    if (!meta) { sync(); return; }
    $('bpm').textContent = `${e.bpm} BPM`;
    $('key').textContent = e.key ? `Key ${e.key}` : '';
    sync();
    try {
      const ab = await decode(e.audio);
      if (my !== token) return;
      data = cache.get(e.audio + '#a') || { ab, ...analyse(ab, 1600), dur: ab.duration };
      cache.set(e.audio + '#a', data);
      meta.spb = 60 / e.bpm; meta.first = e.firstBeat || 0; meta.bpb = e.beatsPerBar || 4;
      size(); draw();
    } catch { /* decoding failed (for example opened from a file): the page just shows no waveform */ }
  }

  // Convert a beat number (0 = first beat) into seconds.
  const bt = () => meta.beatTimes;
  const sec = (beat) => {
    const a = bt();
    if (!a) return meta.first + beat * meta.spb;
    const i = Math.min(Math.max(Math.floor(beat), 0), a.length - 2);
    return a[i] + (beat - i) * (a[i + 1] - a[i]);
  };
  const beatAt = (t) => {
    const a = bt();
    if (!a) return (t - meta.first) / meta.spb;
    let lo = 0, hi = a.length - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m] <= t) lo = m; else hi = m - 1; }
    return lo + (t - a[lo]) / (a[lo + 1] - a[lo]);
  };
  const lastBeat = () => (bt() ? bt().length - 1 : Math.floor((data.dur - meta.first) / meta.spb));

  function columns(g, t0, t1, w, h, mid) {
    const { lo, mi, hi, per, sr } = data, cps = sr / per;
    for (let x = 0; x < w; x++) {
      const t = t0 + (x / w) * (t1 - t0), c = Math.floor(t * cps);
      if (c < 0 || c >= lo.length) continue;
      const bands = [[lo[c], COL.low], [mi[c], COL.mid], [hi[c], COL.high]];
      for (const [v, col] of bands) {   // draw tall→short so the bass sits behind the highs
        g.fillStyle = col; const hh = Math.max(1, v * h * 0.5); g.fillRect(x, mid - hh, 1, hh * 2);
      }
    }
  }

  function draw() {
    if (!data || !meta || body.hidden) return;
    const t = Math.min((audio.paused && !audio.currentTime ? T0 : audio.currentTime) || 0, data.dur), dpr = devicePixelRatio || 1;
    // --- scrolling view ---
    let g = main.getContext('2d'), w = main.width, h = main.height;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = COL.bg; g.fillRect(0, 0, w, h);
    const t0 = t - WINDOW / 2, t1 = t + WINDOW / 2, X = (s) => ((s - t0) / WINDOW) * w;
    // loop regions behind the wave
    for (const m of meta.marks || []) if (m.type === 'loop-in') {
      const out = (meta.marks || []).find((o) => o.type === 'loop-out' && o.beat > m.beat);
      if (out) { g.fillStyle = 'rgba(200,153,63,.22)'; g.fillRect(X(sec(m.beat)), 0, X(sec(out.beat)) - X(sec(m.beat)), h); }
    }
    columns(g, t0, t1, w, h * 0.78, h * 0.5 + 6 * dpr * 0);
    // beat and bar lines
    g.font = `600 ${10 * dpr}px ui-monospace, Menlo, monospace`; g.textBaseline = 'top';
    if (st.beats || st.bars) {
      const b0 = Math.floor(beatAt(t0)), b1 = Math.ceil(beatAt(t1));
      for (let b = Math.max(0, b0); b <= Math.min(b1, lastBeat()); b++) {
        const x = Math.round(X(sec(b))), isBar = b % meta.bpb === 0;
        if (isBar && st.bars) {
          g.fillStyle = COL.bar; g.fillRect(x, 0, Math.max(1, dpr * 1.5), h);
          g.fillStyle = COL.head; g.fillText(String(b / meta.bpb + 1), x + 4 * dpr, 3 * dpr);
        } else if (st.beats) {
          g.fillStyle = COL.grid; g.fillRect(x, isBar ? 0 : h * 0.62, dpr, isBar ? h : h * 0.38);
          if (!isBar) { g.fillStyle = 'rgba(244,236,220,.7)'; g.fillText(String((b % meta.bpb) + 1), x + 3 * dpr, h - 13 * dpr); }
        }
      }
    }
    // marks: regions (effect on/off), loop and jump flags, cue flags, tap ticks
    for (const m of meta.marks || []) {
      if (m.end != null) {
        const x0 = X(sec(m.beat)), x1 = X(sec(m.end)); if (x1 < 0 || x0 > w) continue;
        g.fillStyle = 'rgba(143,63,245,.20)'; g.fillRect(x0, 0, x1 - x0, h);
        g.fillStyle = '#b98cff'; g.fillRect(x0, 0, dpr * 1.5, h);
        g.fillStyle = COL.head; g.fillText(m.label, Math.max(x0, 0) + 6 * dpr, h - 17 * dpr);
        continue;
      }
      const x = X(sec(m.beat)); if (x < -80 || x > w + 80) continue;
      if (m.type === 'tap') {
        g.fillStyle = '#5ad1a8'; g.beginPath(); g.moveTo(x - 5 * dpr, 0); g.lineTo(x + 5 * dpr, 0); g.lineTo(x, 9 * dpr); g.closePath(); g.fill(); continue;
      }
      const col = m.type === 'jump' ? '#ff7a59' : m.type === 'cue' ? '#5ad1a8' : COL.mid;
      g.fillStyle = col; g.fillRect(x - dpr, 0, 2 * dpr, h);
      g.beginPath(); g.moveTo(x, h - 20 * dpr); g.lineTo(x + 8 * dpr, h - 20 * dpr); g.lineTo(x + 8 * dpr, h - 4 * dpr); g.lineTo(x, h - 4 * dpr); g.closePath(); g.fill();
      g.fillStyle = COL.bg; g.fillText(m.type === 'jump' ? '»' : m.type === 'cue' ? '▶' : m.type === 'loop-in' ? '[' : ']', x + 1.5 * dpr, h - 17 * dpr);
      if (m.label) { g.fillStyle = col; g.fillText(m.label, x + 12 * dpr, h - 17 * dpr); }
    }
    // playhead
    g.fillStyle = COL.head; g.fillRect(w / 2 - dpr, 0, 2 * dpr, h);
    // --- overview ---
    g = over.getContext('2d'); w = over.width; h = over.height;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = COL.bg; g.fillRect(0, 0, w, h);
    columns(g, 0, data.dur, w, h, h / 2);
    for (const m of meta.marks || []) {
      if (m.end != null) { g.fillStyle = 'rgba(143,63,245,.45)'; g.fillRect((sec(m.beat) / data.dur) * w, 0, ((sec(m.end) - sec(m.beat)) / data.dur) * w, h); }
      else if (m.type !== 'tap') { g.fillStyle = m.type === 'jump' ? '#ff7a59' : COL.mid; g.fillRect((sec(m.beat) / data.dur) * w, 0, dpr, h); }
    }
    g.fillStyle = COL.head; g.fillRect((t / data.dur) * w, 0, 2 * dpr, h);
    // readout
    const beat = Math.max(0, beatAt(t)), bar = Math.floor(beat / meta.bpb) + 1, inBar = Math.floor(beat % meta.bpb) + 1;
    if (bt()) { const i = Math.min(Math.floor(beat), bt().length - 2); $('bpm').textContent = `${(60 / (bt()[i + 1] - bt()[i])).toFixed(1)} BPM`; }
    $('pos').textContent = st.bars && st.beats ? `Bar ${bar} · Beat ${inBar}` : st.bars ? `Bar ${bar}` : `Beat ${Math.floor(beat) + 1}`;
  }
  function tick() { draw(); raf = requestAnimationFrame(tick); }
  audio.addEventListener('play', () => { cancelAnimationFrame(raf); tick(); });
  audio.addEventListener('pause', () => { cancelAnimationFrame(raf); draw(); });
  audio.addEventListener('ended', () => { cancelAnimationFrame(raf); draw(); });
  addEventListener('resize', () => { if (data) { size(); draw(); } });
  // Click the overview to jump to that spot.
  over.addEventListener('click', (ev) => { if (data) { audio.currentTime = ((ev.offsetX / over.clientWidth) * data.dur); draw(); } });

  return { load, clear() { token++; data = null; meta = null; root.hidden = true; cancelAnimationFrame(raf); } };
}
