"""Makes the sung vocal bars used by the stems demos.
Each word is spoken by Kokoro (voice af_alloy, Apache 2.0), then Praat/PSOLA (via praat-parselmouth) sets its pitch to a melody note
and stretches the vowel. Needs: kokoro-onnx (model files kokoro.onnx + voices.bin), praat-parselmouth, soundfile, numpy.
Run:  python3 tools/make-sung-vocal.py /path/to/kokoro-folder    Writes tools/vocal/*.wav (one 4-beat bar each)."""
import sys, os, numpy as np, soundfile as sf, parselmouth
from parselmouth.praat import call
from kokoro_onnx import Kokoro
KDIR = sys.argv[1] if len(sys.argv) > 1 else '/tmp/kk'
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'vocal'); os.makedirs(OUT, exist_ok=True)
k = Kokoro(os.path.join(KDIR, 'kokoro.onnx'), os.path.join(KDIR, 'voices.bin'))
SPB = 60 / 108; SR = 44100

def speak(word):
    s, sr = k.create(word, voice='af_alloy', speed=.85, lang='en-us')
    s = np.asarray(s, float); idx = np.where(np.abs(s) > .02)[0]; s = s[idx[0]:idx[-1] + 1]
    return parselmouth.Sound(s, sr)

def sing(word, hz, dur):
    snd = speak(word); total = snd.get_total_duration()
    pitch = call(snd, 'To Pitch', 0, 75, 500); voiced = [t for t in np.arange(0, total, .005) if call(pitch, 'Get value at time', t, 'Hertz', 'Linear') == call(pitch, 'Get value at time', t, 'Hertz', 'Linear')]
    vs, ve = (voiced[0], voiced[-1]) if voiced else (0, total)
    man = call(snd, 'To Manipulation', .01, 75, 600)
    pt = call('Create PitchTier', 'p', 0, total); f = max(dur / total, 1.0)
    # the vowel is stretched, so the pitch tier must cover the stretched time axis? Praat applies pitch in source time, so keep it on source time.
    for t in np.arange(0, total + .001, .01):
        vib = 1 + .012 * np.sin(2 * np.pi * 5.5 * max(t - vs - .12, 0)) * min(1, max(t - vs - .12, 0) * 6)
        scoop = 1 - .06 * np.exp(-max(t - vs, 0) * 14) if t >= vs else .94
        call(pt, 'Add point', t, hz * vib * scoop)
    call([pt, man], 'Replace pitch tier')
    dt = call('Create DurationTier', 'd', 0, total)
    vs2, ve2 = vs + .03, max(ve - .03, vs + .06); stretch = max(1.0, (dur - (total - (ve2 - vs2))) / (ve2 - vs2))
    for t, v in [(0, 1), (vs2, 1), (vs2 + .001, stretch), (ve2, stretch), (ve2 + .001, 1), (total, 1)]: call(dt, 'Add point', t, v)
    call([dt, man], 'Replace duration tier')
    out = call(man, 'Get resynthesis (overlap-add)'); y = out.values[0]
    y = y * np.minimum(1, np.arange(len(y)) / (.01 * out.sampling_frequency))
    return np.interp(np.arange(0, len(y) * SR / out.sampling_frequency) * out.sampling_frequency / SR, np.arange(len(y)), y)

def bar(words):  # [(word, hz, start_beat, dur_beats)]
    buf = np.zeros(int(SPB * 4 * SR) + SR)
    for w, hz, sb, db in words:
        y = sing(w, hz, db * SPB); i = int(sb * SPB * SR); buf[i:i + len(y)] += y[:len(buf) - i]
    buf = buf[:int(SPB * 4 * SR)]; return buf / (np.max(np.abs(buf)) + 1e-9) * .6
A3, C4, D4, E4, G4 = 220.0, 261.6, 293.7, 329.6, 392.0
BARS = {
 'lets-get-loud-a': [("Let's", C4, .5, .5), ('get', C4, 1.5, .4), ('loud', E4, 2.0, 1.7)],
 'lets-get-loud-b': [("Let's", D4, .5, .5), ('get', D4, 1.5, .4), ('loud', G4, 2.0, 1.7)],
 'throw-your-hips-back-a': [('Throw', E4, .5, .8), ('your', D4, 1.5, .4), ('hips', C4, 2.0, .6), ('back', A3, 2.75, 1.2)],
 'throw-your-hips-back-b': [('Throw', G4, .5, .8), ('your', E4, 1.5, .4), ('hips', D4, 2.0, .6), ('back', C4, 2.75, 1.2)],
}
for name, words in BARS.items():
    sf.write(os.path.join(OUT, name + '.wav'), bar(words), SR, subtype='PCM_16'); print(name)
