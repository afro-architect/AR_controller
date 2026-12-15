"""Renders every 'Hear the effect' example from original synthesized stems (CC0).
Run:  python3 tools/make-examples.py   (needs numpy, scipy, ffmpeg)
Writes MP3s to assets/audio/examples/ and tools/examples.json (the library merged into annotations.json)."""
import json, subprocess, os
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

SR = 44100; BPM = 108; SPB = 60 / BPM
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', 'assets', 'audio', 'examples')
rng = np.random.default_rng(7)
B = lambda beats: int(round(beats * SPB * SR))           # beats -> samples
t_ = lambda n: np.arange(int(n)) / SR

def lp(x, f, o=2): return sosfilt(butter(o, f / (SR / 2), 'low', output='sos'), x)
def hp(x, f, o=2): return sosfilt(butter(o, f / (SR / 2), 'high', output='sos'), x)
def bp(x, a, b, o=2): return sosfilt(butter(o, [a / (SR / 2), b / (SR / 2)], 'band', output='sos'), x)

# ---------------------------------------------------------------- sounds
def kick():
    t = t_(.35 * SR); return np.sin(2 * np.pi * (48 * t + 14 * (1 - np.exp(-t * 28)))) * np.exp(-t * 9)
def snare():
    t = t_(.25 * SR); return bp(rng.standard_normal(len(t)), 1500, 6000) * np.exp(-t * 22) * 1.4 + np.sin(2 * np.pi * 190 * t) * np.exp(-t * 25) * .4
def hat(open_=False):
    n = int((.22 if open_ else .06) * SR); t = t_(n); return hp(rng.standard_normal(n), 7500) * np.exp(-t * (18 if open_ else 70)) * .35
def clap():
    t = t_(.2 * SR); return bp(rng.standard_normal(len(t)), 900, 4500) * np.exp(-t * 28) * 1.2
def bass(f, d):
    t = t_(d * SR); return (np.sin(2 * np.pi * f * t) + .25 * np.sin(4 * np.pi * f * t)) * np.minimum(1, t * 80) * np.exp(-t * 2.2)
def stab(freqs, d=.22):
    t = t_(d * SR); s = sum(np.sign(np.sin(2 * np.pi * f * t)) * .5 + np.sin(2 * np.pi * f * t) for f in freqs)
    return lp(s, 2200) * np.exp(-t * 14) * .12
def lead(f, d):
    t = t_(d * SR); return (np.sin(2 * np.pi * f * t) + .3 * np.sin(6 * np.pi * f * t)) * np.minimum(1, t * 60) * np.exp(-t * 2.0)
FORM = {'ah': (800, 1150, 2900), 'oo': (300, 870, 2240), 'ee': (270, 2290, 3010)}
def voice(f, d, v='ah'):
    t = t_(d * SR); ph = 2 * np.pi * np.cumsum(f * (1 + .008 * np.sin(2 * np.pi * 5.5 * t))) / SR
    src = sum(np.sin(k * ph) / k for k in range(1, 18))
    out = sum(bp(src, fr * .85, fr * 1.15) * g for fr, g in zip(FORM[v], (1, .6, .3)))
    return out * np.minimum(1, t * 25) * np.minimum(1, (d - t) * 25)

class Buf:
    def __init__(s, beats): s.x = np.zeros(B(beats) + SR)
    def put(s, beat, snd, g=1.0):
        i = B(beat); snd = snd[:max(0, len(s.x) - i)]; s.x[i:i + len(snd)] += snd * g

import soundfile as sf
VOCAL_BARS = [sf.read(os.path.join(HERE, 'vocal', n + '.wav'))[0] for n in ('lets-get-loud-a', 'throw-your-hips-back-a', 'lets-get-loud-b', 'throw-your-hips-back-b')]
BEATS = 96   # 24 bars of source
SCALE = [220, 261.6, 293.7, 329.6, 392, 440, 523.3, 587.3, 659.3, 784, 880, 1046.5]
def track_a():
    st = {k: Buf(BEATS) for k in ('drums', 'bass', 'inst', 'lead', 'vocal')}
    K, S, H, O = kick(), snare(), hat(), hat(True)
    for bar in range(BEATS // 4):
        b0 = bar * 4
        for k in range(4): st['drums'].put(b0 + k, K)
        for s16 in (3, 6, 11, 14): st['drums'].put(b0 + s16 / 4, S, .6)
        for s16 in range(0, 16, 2): st['drums'].put(b0 + s16 / 4, H)
        st['bass'].put(b0, bass(55, .45), .9); st['bass'].put(b0 + 2.5, bass(55 if bar % 2 == 0 else 49, .3), .8)
        ch = [220, 261.6, 329.6] if bar % 2 == 0 else [196, 246.9, 293.7]
        st['inst'].put(b0 + 1.5, stab(ch)); st['inst'].put(b0 + 3.5, stab(ch))
        f = SCALE[bar % 12]; st['lead'].put(b0, lead(f, SPB * 2.2), .22); st['lead'].put(b0 + 2, lead(f, SPB * 1.6), .15)
        st['vocal'].put(b0, VOCAL_BARS[bar % 4], 2.0)   # sung bar: "Let's get loud" / "Throw your hips back"
    return {k: v.x for k, v in st.items()}
def track_b():
    n = Buf(BEATS); K, Cl, O = kick(), clap(), hat(True)
    for bar in range(BEATS // 4):
        b0 = bar * 4
        for k in range(4): n.put(b0 + k, K, .9); n.put(b0 + k + .5, O, .8)
        n.put(b0 + 1, Cl, .55); n.put(b0 + 3, Cl, .55)
        for k in range(4): n.put(b0 + k + .5, bass(82.4 if bar % 2 == 0 else 73.4, .35), .8)
        ch = [329.6, 392, 493.9] if bar % 2 == 0 else [293.7, 370, 440]
        n.put(b0, stab(ch, .5), 1.6); n.put(b0 + 2, stab(ch, .5), 1.4)
    return n.x

A = track_a(); MIXA = sum(A.values()); TB = track_b()
def mix(gains): return sum(A[k] * g for k, g in gains.items())
def seg(x, b0, b1):
    return x[B(b0):B(b1)].copy()
def join(*parts, fade=.004):
    f = int(fade * SR); out = []
    for p in parts:
        p = p.copy()
        if len(p) > 2 * f: p[:f] *= np.linspace(0, 1, f); p[-f:] *= np.linspace(1, 0, f)
        out.append(p)
    return np.concatenate(out)
def silence(beats): return np.zeros(B(beats))
def ramp(n_total, pts):   # pts: [(beat, value)] -> per-sample curve
    bs = np.array([p[0] for p in pts]); vs = np.array([p[1] for p in pts])
    return np.interp(np.arange(n_total) / SR / SPB, bs, vs)

def bands(x): lo = lp(x, 250, 4); hi = hp(x, 2500, 4); return lo, x - lo - hi, hi
def eq_clip(which, target, beats=24):
    x = MIXA[:B(beats)].copy(); lo, mi, hi = bands(x)
    g = ramp(len(x), [(0, 1), (8, 1), (8.5, target), (beats - .5, target), (beats, 1)])
    parts = {'low': lo, 'mid': mi, 'high': hi}; one = np.ones(len(x))
    y = sum(parts[k] * (g if k == which else one) for k in parts)
    return np.tanh(y * .9) / .9

def filt_sweep(x, kind, curve):
    out = np.zeros_like(x); zi = None; ch = 512
    for i in range(0, len(x), ch):
        fc = float(np.clip(curve[min(i, len(curve) - 1)], 60, 18000))
        sos = butter(2, fc / (SR / 2), kind, output='sos')
        if zi is None: zi = np.zeros((sos.shape[0], 2))
        out[i:i + ch], zi = sosfilt(sos, x[i:i + ch], zi=zi)
    return out

def varispeed(x, speed_of_srcbeat, src_b0, src_b1):
    """Play source beats src_b0..src_b1 at a speed that depends on the source beat. Returns audio + beatTimes (out seconds of each source beat)."""
    res = 2000; sb = np.linspace(src_b0, src_b1, res * int(src_b1 - src_b0) + 1)
    sp = np.array([speed_of_srcbeat(b) for b in sb]); dt = np.diff(sb) * SPB / sp[:-1]
    tout = np.concatenate([[0], np.cumsum(dt)]); n = int(tout[-1] * SR)
    src_b = np.interp(np.arange(n) / SR, tout, sb)
    y = np.interp(src_b * SPB * SR, np.arange(len(x)), x)
    bt = [float(np.interp(b, sb, tout)) for b in range(int(src_b0), int(src_b1) + 1)]
    return y, bt

def sample_ah():
    return voice(196, .7, 'ah') * 1.0 + .0
def scratch_sound(pos_fn, n, sample):
    t = np.arange(n) / SR; p = np.clip(pos_fn(t), 0, .98) * len(sample)
    y = np.interp(p, np.arange(len(sample)), sample)
    v = np.abs(np.gradient(p)) * SR / len(sample)            # sample-lengths per second
    return y * np.clip(v * 2.5, 0, 1)

def echo(x, delay_b, fb, reps=14):
    d = B(delay_b); y = np.zeros(len(x) + d * reps)
    for k in range(1, reps + 1): y[k * d:k * d + len(x)] += x * fb ** k
    return lp(y, 3500)[:len(x) + d * reps]
def reverb(x, secs=2.6):
    n = int(secs * SR); t = t_(n); ir = rng.standard_normal(n) * np.exp(-t * 2.4); ir = lp(ir, 5000)
    ir *= np.minimum(1, t * 40); y = fftconvolve(x, ir)[:len(x) + n]; return y / np.max(np.abs(ir.sum()) + 1) * 3

# ---------------------------------------------------------------- clips
CLIPS = {}
def clip(name, label, caption, sig, marks=None, key='8A', bt=None, extra=None):
    e = dict(label=label, audio=f'assets/audio/examples/{name}.mp3', caption=caption, bpm=BPM, key=key, firstBeat=0, beatsPerBar=4)
    if marks: e['marks'] = marks
    if bt: e['beatTimes'] = [round(v, 4) for v in bt]
    e.update(credit='Original demo audio made for this project', license='CC0 (public domain dedication)')
    if extra: e.update(extra)
    CLIPS[name] = (sig, e)
def R(a, b, label, type_='fx'): return dict(beat=a, end=b, type=type_, label=label)

# EQ
for nm, lab, w, tgt, cap in [
 ('high-cut', 'High cut', 'high', .03, 'Hi-hats and cymbals fade out as the knob turns down.'),
 ('high-boost', 'High boost', 'high', 3.0, 'Everything gets brighter and sharper as the knob turns up.'),
 ('mid-cut', 'Mid cut', 'mid', .06, 'The vocals and synths step back and the sound gets hollow.'),
 ('mid-boost', 'Mid boost', 'mid', 2.2, 'Vocals and synths push forward.'),
 ('bass-cut', 'Bass cut', 'low', .03, 'The kick and bassline drop out and the sound gets thin.'),
 ('bass-boost', 'Bass boost', 'low', 2.4, 'The kick and bassline get bigger and heavier.')]:
    clip(nm, lab, cap, eq_clip(w, tgt), [R(8, 24, lab)])
# Filter
x24 = MIXA[:B(24)]
c = ramp(len(x24), [(0, 18000), (8, 18000), (16, 250), (20, 250), (24, 18000)])
clip('filter-left', 'Sweep left', 'High sounds fade away and the song sounds muffled.', filt_sweep(x24, 'low', c), [R(8, 20, 'Filter left')])
c = ramp(len(x24), [(0, 40), (8, 40), (16, 3500), (20, 3500), (24, 40)])
clip('filter-right', 'Sweep right', 'Bass fades away and only thin, high sounds remain.', filt_sweep(x24, 'high', c), [R(8, 20, 'Filter right')])
# Stems: each clip plays the full mix, switches one stem off for 12 beats, then brings it back
def stem_clip(off_keys, beats=24):
    n = B(beats); env = ramp(n, [(0, 1), (8, 1), (8.05, 0), (20, 0), (20.05, 1), (beats, 1)])
    return sum(A[k][:n] * (env if k in off_keys else 1) for k in A)
clip('stems-vocal-out', 'Vocal out', 'The vocal layer switches off, so only the music is left. Then it comes back.', stem_clip(['vocal']), [R(8, 20, 'Vocal off')])
clip('stems-inst-out', 'Instrumental out', 'The bass, chords and melody switch off, so only the drums and vocal are left. Then they come back.', stem_clip(['bass', 'inst', 'lead']), [R(8, 20, 'Instrumental off')])
clip('stems-drums-out', 'Drums out', 'The drum layer switches off, so only the music and vocal are left. Then it comes back.', stem_clip(['drums']), [R(8, 20, 'Drums off')])
# Crossfader
cf = ramp(B(32), [(0, 0), (8, 0), (24, 1), (32, 1)])
clip('crossfade-blend', 'Blend A to B', 'Deck A (key 8A) fades out while deck B (key 9A) fades in. Both are at 108 BPM.',
     MIXA[:B(32)] * np.cos(cf * np.pi / 2) + TB[:B(32)] * np.sin(cf * np.pi / 2) * .9, [R(8, 24, 'Crossfader A to B')])
n20 = B(20); stepn = np.arange(n20) / SR / SPB * 4
pat = np.array([1, 1, 0, 1, 0, 1, 1, 0]); gA = pat[(stepn.astype(int)) % 8].astype(float); gB = 1 - gA
inside = ((np.arange(n20) / SR / SPB) >= 4) & ((np.arange(n20) / SR / SPB) < 12)
gA = np.where(inside, gA, 1.0); gB = np.where(inside, gB, 0.0)
clip('crossfade-cuts', 'Quick cuts', 'Fast crossfader taps chop between the two songs in short bursts.',
     MIXA[:n20] * gA + TB[:n20] * gB * .9, [R(4, 12, 'Crossfader cuts')], key='8A')
# Channel fader
fa = ramp(B(32), [(0, 0), (8, 0), (24, 1), (32, 1)])
clip('fader-fade-in', 'Fade in a song', 'The next song comes up slowly under the first.', MIXA[:B(32)] + TB[:B(32)] * fa * .8, [R(8, 24, 'Channel fader up')])
# Cue
S4 = 4
cue_sig = join(seg(MIXA, S4, S4 + 2), silence(1), seg(MIXA, S4, S4 + 2), silence(1), seg(MIXA, S4, S4 + 2), silence(1), seg(MIXA, S4, S4 + 10))
clip('cue-release', 'Cue and release', 'Hold to listen, let go to snap back. The last press plays on.', cue_sig,
     [dict(beat=0, type='cue', label='Cue'), dict(beat=3, type='cue', label='Cue'), dict(beat=6, type='cue', label='Cue'), dict(beat=9, type='cue', label='Play')])
# Hot cues
hc = join(seg(MIXA, 0, 4), seg(MIXA, 32, 36), seg(MIXA, 16, 20), seg(MIXA, 48, 56), seg(MIXA, 0, 8))
clip('hot-cue-jumps', 'Hot cue jumps', 'Pads jump to saved spots in the song. The melody climbs, so you can hear each jump.', hc,
     [dict(beat=0, type='cue', label='1'), dict(beat=4, type='cue', label='3'), dict(beat=8, type='cue', label='2'), dict(beat=12, type='cue', label='4'), dict(beat=20, type='cue', label='1')])
# Loops
lp4 = join(seg(MIXA, 0, 16), *[seg(MIXA, 16, 20)] * 4, seg(MIXA, 20, 36))
clip('loop-4-beat', '4 beat loop', 'A short piece repeats over and over. The shaded area repeats the same 4 beats four times.', lp4,
     [dict(beat=16, type='loop-in', label='Loop in'), dict(beat=32, type='loop-out', label='Loop out')])
def loops_clip(sizes, start, lead_in, tail):
    parts = [seg(MIXA, start - lead_in, start)]; marks = []; ob = lead_in
    for size, dur in sizes:
        n = B(size); one = MIXA[B(start):B(start) + n]; reps = int(np.ceil(B(dur) / n))
        parts.append(np.tile(one, reps)[:B(dur)]); name = {.25: '1/4', .5: '1/2'}.get(size, str(int(size)))
        marks += [dict(beat=ob, type='loop-in', label=f'{name} beat loop'), dict(beat=ob + dur, type='loop-out', label='')]
        ob += dur
    last = sizes[-1][0]; parts.append(seg(MIXA, start + last, start + last + tail))
    return join(*parts), marks
sg, mk = loops_clip([(.25, 4), (.5, 4), (1, 4), (2, 4)], 16, 8, 8)
clip('loop-sizes-short', 'Short loops: 1/4 to 2 beats', 'The same starting point, with the loop getting longer: 1/4, 1/2, 1 and 2 beats. Short loops sound like a stutter.', sg, mk)
sg, mk = loops_clip([(4, 8), (8, 16), (16, 32), (32, 40)], 8, 4, 8)
clip('loop-sizes-long', 'Long loops: 4 to 32 beats', 'Loops of 4, 8, 16 and 32 beats. Longer loops repeat a whole phrase, so you hear the melody step back each time.', sg, mk)
# Beat jump: a different, layered arrangement so each jump lands on an obviously different sound
def arrangement():
    n = len(A['drums']); bar = np.arange(n) / SR / SPB / 4
    def gate(first_bar):   # layer enters at first_bar (in bars)
        return ramp(n, [(first_bar * 4 - .02, 0), (first_bar * 4, 1)]) if first_bar else np.ones(n)
    y = A['drums'] + A['bass'] * gate(2) + A['inst'] * gate(4) + (A['lead'] + A['vocal']) * gate(6)
    crash = hp(rng.standard_normal(int(1.6 * SR)), 5000) * np.exp(-t_(1.6 * SR) * 2.2) * .5
    for bb in (2, 4, 6):    # a crash on every new layer so the sections are easy to tell apart
        i0 = B(bb * 4); y[i0:i0 + len(crash)] += crash[:len(y) - i0]
    return y
ARR = arrangement()
bj = join(seg(ARR, 0, 8), seg(ARR, 24, 32), seg(ARR, 16, 32))
clip('beat-jump', 'Beat jump', 'The song starts with only drums. Jumping forward 16 beats lands on the full sound with the melody and vocal. Jumping back 16 beats returns to the drums, bass and chords.', bj,
     [dict(beat=8, type='jump', label='Jump +16 beats'), dict(beat=16, type='jump', label='Jump -16 beats')])
# Reverse and slip
rev = seg(MIXA, 4, 8)[::-1]
clip('reverse', 'Reverse', 'The song plays backward while the button is held. Afterward it carries on from where the reverse stopped, so it is 4 beats behind.',
     join(seg(MIXA, 0, 8), rev, seg(MIXA, 4, 20)), [R(8, 12, 'Reverse held')])
clip('slip-reverse', 'Slip reverse', 'The song plays backward, then lands back exactly where it would have been.',
     join(seg(MIXA, 0, 8), rev, seg(MIXA, 12, 28)), [R(8, 12, 'Reverse held (slip on)')])
# Quantize
n16 = B(16); bk = (A['drums'] + A['bass'])[:n16].copy()
tap = np.tile(np.hstack([lead(659.3, .25)]), 1)
offs = [-.14, .11, -.09, .16, -.12, .08, -.15, .1]; marks = []; ob = bk.copy()
for i, o in enumerate(offs):
    j = i + 0.0; ob_i = j + o
    i0 = B(max(ob_i, 0)); s = tap[:len(bk) - i0]; bk[i0:i0 + len(s)] += s * .45; marks.append(dict(beat=round(ob_i, 3), type='tap', label=''))
    k0 = B(8 + j); s = tap[:len(bk) - k0]; bk[k0:k0 + len(s)] += s * .45; marks.append(dict(beat=8 + j, type='tap', label=''))
marks += [R(0, 8, 'Quantize off'), R(8, 16, 'Quantize on')]
clip('quantize', 'Without and with', 'Early and late taps first, then the same taps snapped to the beat.', bk, marks)
# Tempo
def spd_t(b):
    return float(np.interp(b, [0, 8, 16, 20, 28, 32, 36], [1, 1, 103 / 108, 103 / 108, 112 / 108, 112 / 108, 1]))
y, bt = varispeed(MIXA, spd_t, 0, 36)
clip('tempo-change', 'Slower and faster', 'The slider eases the song down to about 103 BPM, then up to about 112. Keeping changes near 5 BPM lets two songs match without sounding odd.', y,
     [R(8, 16, 'Slower'), R(20, 28, 'Faster')], bt=bt)
def spd_n(b): return 1.06 if 8 <= b < 10 else .94 if 14 <= b < 16 else 1.0
y, bt = varispeed(MIXA, spd_n, 0, 24)
clip('nudge', 'Nudge', 'Small pushes on the outer ring speed the song up or slow it down for a moment.', y, [R(8, 10, 'Push forward'), R(14, 16, 'Pull back')], bt=bt)
# Scratch / chirp
smp = sample_ah(); back = (A['drums'] + A['bass'])[:B(28)]
nsc = B(8); tt = lambda: None
def baby(t): return .30 + .14 * np.sin(2 * np.pi * (t / SPB) * 1.0 * 2)       # 2 strokes per beat
def cuts(t): return .18 + .12 * np.sin(2 * np.pi * (t / SPB) * 0.5) + .05 * np.sin(2 * np.pi * (t / SPB) * 3)
s1 = scratch_sound(baby, B(8), smp); s2 = scratch_sound(cuts, B(8), smp) * (np.arange(B(8)) / SR / SPB * 4 % 1 < .6)
sc = back.copy(); sc[B(8):B(16)] += s1[:len(sc[B(8):B(16)])] * .8; sc[B(16):B(24)] += s2[:len(sc[B(16):B(24)])] * .8
clip('scratch', 'Scratch', 'Moving the record back and forth: first a steady baby scratch, then slower strokes with quick crossfader cuts. This is a computer imitation of the sound.', sc, [R(8, 16, 'Baby scratch'), R(16, 24, 'Strokes with cuts')])
ch = back.copy()
for k in range(32):
    b0 = 8 + k * (.5 if k < 16 else .25); n = B(.2)
    if k >= 16 and b0 >= 24: break
    tl = np.arange(n) / SR; p = (.08 + .5 * tl / tl[-1]) * len(smp)
    y = np.interp(p, np.arange(len(smp)), smp) * np.minimum(1, tl * 400) * np.minimum(1, (tl[-1] - tl) * 120)
    i0 = B(b0); ch[i0:i0 + n] += y[:len(ch) - i0] * .8
clip('chirp', 'Chirp', 'A short forward stroke with the crossfader cutting the end of it, which makes a rising chirp. First one per half beat, then twice as fast. This is a computer imitation of the sound.', ch, [R(8, 16, 'Chirps'), R(16, 24, 'Double-time chirps')])
# FX
d = MIXA[:B(36)].copy(); send = np.where((np.arange(len(d)) / SR / SPB >= 16) & (np.arange(len(d)) / SR / SPB < 20), 1.0, 0.0)
dry = np.where((np.arange(len(d)) / SR / SPB >= 20) & (np.arange(len(d)) / SR / SPB < 28), 0.0, 1.0)
ec = echo(d * send, 1.0, .62); y = np.zeros(len(ec)); y[:len(d)] = d * dry; y += ec * .9
clip('fx-echo-out', 'Echo out', 'On the last bar of a phrase, switch on echo and take the song out. The echoes fade by themselves.', y[:B(36)], [R(16, 20, 'Echo on'), R(20, 28, 'Echo tail only')])
d = MIXA[:B(32)].copy(); tm = np.arange(len(d)) / SR / SPB
send = ((tm >= 16) & (tm < 20)).astype(float); dry = np.where((tm >= 20) & (tm < 24), 0.0, 1.0)
rv = reverb(d * send); y = np.zeros(len(rv)); y[:len(d)] = d * dry; y += rv * .9
clip('fx-reverb-wash', 'Reverb wash', 'Reverb makes the sound smear into a big room. Used for a short moment, it is a soft way to end a section.', y[:B(32)], [R(16, 20, 'Reverb on'), R(20, 24, 'Reverb tail only')])
d = MIXA[:B(32)].copy(); tm = np.arange(len(d)) / SR / SPB
cut = ramp(len(d), [(0, 40), (8, 40), (24, 3500), (32, 3500)])
bld = filt_sweep(d, 'high', cut); noise = hp(rng.standard_normal(len(d)), 3000) * ramp(len(d), [(0, 0), (8, 0), (24, .5), (32, .5)])
y = np.where(tm < 8, d, np.where(tm < 24, bld + noise, 0))
y = y.copy()
for k in range(16):    # snare roll speeding up over the last 4 beats of the build
    b = 20 + k * .25; 
    if b < 24: i0 = B(b); y[i0:i0 + len(snare())] += snare()[:len(y) - i0] * (.3 + .05 * k)
drop = np.zeros(len(d)); i0 = B(25); m = MIXA[B(24):B(31)]; y[i0:i0 + len(m)] = m[:len(y) - i0] * 1.0
clip('fx-build-drop', 'Build and drop', 'A filter sweep, a noise riser and a snare roll build tension. One beat of near silence, then the full song crashes back in.', y[:B(32)], [R(8, 24, 'Build'), dict(beat=25, type='cue', label='Drop')])

# ---------------------------------------------------------------- two-deck examples (waveform shows one lane per deck)
LANEFILES = {}
LD = 'assets/audio/examples/lanes/'
# Beatmatching: deck B starts at 112 BPM and 0.35 beat late. Slider to 108, then a nudge to line the beats up.
NB = 36; P0 = .35
tb = np.arange(B(NB)) / SR / SPB
def spdB(tb):
    s = np.where(tb < 8, 1.037, np.where(tb < 12, np.interp(tb, [8, 12], [1.037, 1.0]), 1.0)); return s
sB = spdB(tb); dtb = 1 / (SR * SPB)
p16 = P0 + np.sum(sB[tb < 16]) * dtb - 16; delta = round(p16) - p16
nud = np.where((tb >= 16) & (tb < 20), delta * np.pi / 8 * np.sin(np.pi * (tb - 16) / 4), 0.0); sB = sB + nud
pB = P0 + np.cumsum(sB) * dtb
Bw = np.interp(pB * SPB * SR, np.arange(len(TB)), TB)
btB = [-P0 * SPB / 1.037] + [float(np.interp(b, pB, np.arange(len(pB)) / SR)) for b in range(1, int(pB[-1]) + 1)]
Aout = (A['drums'] + A['bass'] + A['inst'])[:B(NB)]
print('beatmatch final offset (beats):', round(float(pB[-1] - NB - round(float(pB[-1] - NB))), 3))
LANEFILES[LD + 'beatmatch-a.mp3'] = Aout; LANEFILES[LD + 'beatmatch-b.mp3'] = Bw
clip('beatmatch', 'Beatmatch two songs', 'Deck B starts at 112 BPM, a little behind deck A, so the kicks drift apart and flam. Move the tempo slider to 108 BPM to match deck A. Then nudge the jog wheel until the beats line up and the playhead turns green. Keep tempo changes within about 5 BPM.',
     Aout + Bw * .9, [R(0, 8, 'B at 112 BPM'), R(8, 12, 'Slider'), R(16, 20, 'Nudge'), R(20, 36, 'Locked')],
     extra=dict(lanes=[dict(audio=LD + 'beatmatch-a.mp3', label='DECK A', short='A', bpm=108, key='8A'),
                       dict(audio=LD + 'beatmatch-b.mp3', label='DECK B', short='B', bpm=112, key='9A', beatTimes=[round(v, 4) for v in btB])]))
# Wordplay: one steady beat, two vocals, and the crossfader chooses which word you hear
backing = (A['drums'] + A['bass'] + A['inst'])
VA, VB = VOCAL_BARS[0], VOCAL_BARS[1]            # "Let's get loud" / "Throw your hips back"
def half(v, a, b):  # keep beats a..b of a vocal bar, with tiny fades
    o = np.zeros(len(v)); i, j = B(a), B(b); o[i:j] = v[i:j]; f = int(.012 * SR)
    o[i:i + f] *= np.linspace(0, 1, f); o[j - f:j] *= np.linspace(1, 0, f); return o
plan = ['A', 'B', 'AB', 'BA', 'AB', 'BA']; NW = len(plan) * 4
wp = backing[:B(NW)].copy(); VAfull = np.zeros(B(NW) + SR); VBfull = np.zeros(B(NW) + SR)
marksA, marksB = [], []; WA = [("Let's", .5), ('get', 1.5), ('loud', 2.0)]; WB = [('Throw', .5), ('your', 1.5), ('hips', 2.0), ('back', 2.75)]
for i, pl in enumerate(plan):
    b0 = i * 4; i0 = B(b0)
    segA = {'A': (0, 4), 'B': None, 'AB': (0, 2), 'BA': (2, 4)}[pl]; segB = {'A': None, 'B': (0, 4), 'AB': (2, 4), 'BA': (0, 2)}[pl]
    if segA: wp[i0:i0 + len(VA)] += half(VA, *segA)[:len(wp) - i0] * 1.0
    if segB: wp[i0:i0 + len(VB)] += half(VB, *segB)[:len(wp) - i0] * 1.0
    VAfull[i0:i0 + len(VA)] += VA; VBfull[i0:i0 + len(VB)] += VB
    marksA += [dict(beat=b0 + wb, type='word', label=w) for w, wb in WA]; marksB += [dict(beat=b0 + wb, type='word', label=w) for w, wb in WB]
    if segA: marksA.append(dict(beat=b0 + segA[0], end=b0 + segA[1], type='fx', label='ON'))
    if segB: marksB.append(dict(beat=b0 + segB[0], end=b0 + segB[1], type='fx', label='ON'))
LANEFILES[LD + 'wordplay-a.mp3'] = VAfull[:B(NW)] + backing[:B(NW)] * .0; LANEFILES[LD + 'wordplay-b.mp3'] = VBfull[:B(NW)]
clip('wordplay', 'Wordplay with two vocals', 'One steady beat, two vocals. The crossfader picks the words: "Let\'s get" from deck A, then "hips back" from deck B, so the two songs make a new phrase. The purple ON areas show which deck you hear.',
     wp, None,
     extra=dict(nosync=True, lanes=[dict(audio=LD + 'wordplay-a.mp3', label='DECK A', short='A', bpm=108, key='8A', marks=marksA),
                       dict(audio=LD + 'wordplay-b.mp3', label='DECK B', short='B', bpm=108, key='8A', marks=marksB)]))
# ---------------------------------------------------------------- write
os.makedirs(os.path.join(OUT, 'lanes'), exist_ok=True); lib = {}
for name, (sig, e) in CLIPS.items():
    sig = np.asarray(sig, float); sig = sig / (np.max(np.abs(sig)) * 1.12 + 1e-9); f = int(.01 * SR); sig[-f:] *= np.linspace(1, 0, f)
    p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '96k', os.path.join(OUT, name + '.mp3')], stdin=subprocess.PIPE)
    p.communicate(sig.astype('<f4').tobytes()); lib[name] = e
for rel, sig in LANEFILES.items():
    sig = np.asarray(sig, float); sig = sig / (np.max(np.abs(sig)) * 1.12 + 1e-9)
    p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '64k', os.path.join(HERE, '..', rel)], stdin=subprocess.PIPE)
    p.communicate(sig.astype('<f4').tobytes())
json.dump(lib, open(os.path.join(HERE, 'examples.json'), 'w'), indent=1, ensure_ascii=False)
print(len(lib), 'clips')
