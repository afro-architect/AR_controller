"""Animated diagram: how to load a track. Writes assets/video/load-track.mp4 (H.264). Needs Pillow and ffmpeg."""
import math, subprocess, os, numpy as np
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', 'assets', 'video', 'load-track.mp4')
W, H, FPS, DUR = 1920, 1080, 24, 16
INK, CREAM, CREAM2, BRASS, PURPLE = (22, 48, 47), (244, 236, 220), (230, 220, 198), (200, 153, 63), (143, 63, 245)
F = lambda s, bold=False: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf' % ('-Bold' if bold else ''), s)
M = lambda s: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono%s.ttf' % ('-Bold' if bold_m else ''), s) if False else ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf', s)
ease = lambda x: 0 if x <= 0 else 1 if x >= 1 else x * x * (3 - 2 * x)
seg = lambda t, a, b: ease((t - a) / (b - a))
TRACKS = [('Sunset Dembow', 98, '5A'), ('Late Night House', 122, '10A'), ('Block Party Riddim', 100, '7A'), ('Warm-Up Groove', 112, '9B'),
          ('Demo Loop 108', 108, '8A'), ('Morning Stretch', 96, '2B'), ('Rooftop Edit', 124, '11B'), ('Slow Burn', 90, '6A'), ('Sound Check', 120, '3A')]
rng = np.random.default_rng(4); ENV = np.abs(np.sin(np.linspace(0, 60, 400))) * (.45 + .55 * rng.random(400)) * (.6 + .4 * np.sin(np.linspace(0, 9, 400)) ** 2)
DECK = (80, 640, 840, 940); LIB = (940, 190, 1840, 690); ROWH = 70
DIAL = (330, 360); R = 120

def lines(d, a, b, w=3, c=INK): d.line([a, b], fill=c, width=w)
def frame(t):
    im = Image.new('RGB', (W, H), CREAM); d = ImageDraw.Draw(im)
    d.text((80, 60), 'HOW TO LOAD A TRACK', font=M(36), fill=INK); lines(d, (80, 116), (700, 116), 5, BRASS)
    step = 1 if t < 5.5 else 2 if t < 9 else 3
    for i in range(3):
        x = 1500 + i * 120; on = (i + 1) == step
        d.rectangle([x, 56, x + 90, 106], outline=INK, width=3, fill=INK if on else CREAM)
        d.text((x + 45, 81), str(i + 1), font=M(30), fill=CREAM if on else INK, anchor='mm')
    # --- plan of the left deck: outline, jog wheel, load dial
    d.rectangle([80, 170, 840, 600], outline=INK, width=4)
    d.ellipse([650 - 130, 385 - 130, 650 + 130, 385 + 130], outline=INK, width=3); d.ellipse([650 - 36, 385 - 36, 650 + 36, 385 + 36], outline=INK, width=2)
    d.text((650, 570), 'JOG WHEEL', font=M(22), fill=INK, anchor='mm')
    press = seg(t, 6.0, 6.5) - seg(t, 7.0, 7.5)
    r = R * (1 - .10 * press); ang = 540 * seg(t, 0.6, 4.0)
    d.ellipse([DIAL[0] - r, DIAL[1] - r, DIAL[0] + r, DIAL[1] + r], outline=INK, width=6, fill=CREAM2 if press > .1 else CREAM)
    for k in range(24):
        a = math.radians(ang + k * 15); lines(d, (DIAL[0] + (r - 18) * math.cos(a), DIAL[1] + (r - 18) * math.sin(a)), (DIAL[0] + r * math.cos(a), DIAL[1] + r * math.sin(a)), 3)
    a = math.radians(ang - 90); d.line([DIAL[0], DIAL[1], DIAL[0] + (r - 30) * math.cos(a), DIAL[1] + (r - 30) * math.sin(a)], fill=BRASS, width=8)
    d.ellipse([DIAL[0] - 12, DIAL[1] - 12, DIAL[0] + 12, DIAL[1] + 12], fill=INK)
    lines(d, (DIAL[0], DIAL[1] + R + 6), (DIAL[0], DIAL[1] + R + 40), 2); d.text((DIAL[0], 570), 'LOAD / BROWSE DIAL', font=M(24), fill=PURPLE, anchor='mm')
    if step == 1:   # turn arrow
        d.arc([DIAL[0] - R - 24, DIAL[1] - R - 24, DIAL[0] + R + 24, DIAL[1] + R + 24], 200, 330, fill=BRASS, width=6)
        d.polygon([(DIAL[0] + 122, DIAL[1] - 120), (DIAL[0] + 160, DIAL[1] - 100), (DIAL[0] + 118, DIAL[1] - 82)], fill=BRASS)
    if step == 2 and press > .02:
        for k in range(3): d.ellipse([DIAL[0] - R - 20 * k * press - 10, DIAL[1] - R - 20 * k * press - 10, DIAL[0] + R + 20 * k * press + 10, DIAL[1] + R + 20 * k * press + 10], outline=BRASS, width=3)
        d.polygon([(DIAL[0] - 26, 205), (DIAL[0] + 26, 205), (DIAL[0], 248)], fill=BRASS)
    # --- library screen
    d.rectangle(LIB, outline=INK, width=4); d.rectangle([LIB[0], LIB[1] - 52, LIB[2], LIB[1]], fill=INK)
    d.text((LIB[0] + 20, LIB[1] - 26), 'LIBRARY ON SCREEN', font=M(24), fill=CREAM, anchor='lm'); d.text((LIB[2] - 240, LIB[1] - 26), 'BPM', font=M(24), fill=CREAM, anchor='lm'); d.text((LIB[2] - 110, LIB[1] - 26), 'KEY', font=M(24), fill=CREAM, anchor='lm')
    hl = 4 * seg(t, 0.6, 4.0); scroll = max(0, hl - 3.2) * ROWH
    clip = Image.new('RGB', (LIB[2] - LIB[0] - 8, LIB[3] - LIB[1] - 8), CREAM); cd = ImageDraw.Draw(clip)
    for i, (nm, bpm, key) in enumerate(TRACKS):
        y = 4 + i * ROWH - scroll; sel = abs(i - hl) < .5
        if sel: cd.rectangle([0, y, clip.width, y + ROWH - 4], fill=INK)
        c = CREAM if sel else INK
        cd.text((20, y + ROWH / 2 - 2), nm, font=F(30, sel), fill=c, anchor='lm'); cd.text((clip.width - 240, y + ROWH / 2 - 2), str(bpm), font=M(28), fill=c, anchor='lm'); cd.text((clip.width - 110, y + ROWH / 2 - 2), key, font=M(28), fill=c, anchor='lm')
    im.paste(clip, (LIB[0] + 4, LIB[1] + 4)); d = ImageDraw.Draw(im)
    # --- deck display
    d.rectangle(DECK, outline=INK, width=4); d.text((DECK[0] + 20, DECK[1] + 24), 'DECK 1', font=M(26), fill=PURPLE)
    fly = seg(t, 7.2, 8.8)
    if 7.2 < t < 8.8:
        sy = LIB[1] + 4 + 4 * ROWH - scroll; x0 = LIB[0] + (DECK[0] + 130 - LIB[0]) * fly; y0 = sy + (DECK[1] + 70 - sy) * fly
        wv = (LIB[2] - LIB[0]) + ((DECK[2] - DECK[0] - 170) - (LIB[2] - LIB[0])) * fly
        d.rectangle([x0, y0, x0 + wv, y0 + ROWH - 4], fill=INK); d.text((x0 + 20, y0 + ROWH / 2 - 2), 'Demo Loop 108', font=F(30, True), fill=CREAM, anchor='lm')
    if t >= 8.8:
        d.text((DECK[0] + 130, DECK[1] + 70), 'Demo Loop 108', font=F(36, True), fill=INK)
        d.text((DECK[2] - 20, DECK[1] + 36), '108 BPM    KEY 8A', font=M(26), fill=INK, anchor='ra')
        wx0, wy0, wx1, wy1 = DECK[0] + 20, DECK[1] + 130, DECK[2] - 20, DECK[3] - 20
        d.rectangle([wx0, wy0, wx1, wy1], fill=INK); prog = seg(t, 9.2, 12.0); n = int(prog * 190); mid = (wy0 + wy1) / 2
        for i in range(n):
            x = wx0 + 6 + i * (wx1 - wx0 - 12) / 190; a = ENV[int(i * 400 / 190)] * (wy1 - wy0) * .45
            d.line([(x, mid - a), (x, mid + a)], fill=PURPLE, width=4); d.line([(x, mid - a * .55), (x, mid + a * .55)], fill=BRASS, width=4); d.line([(x, mid - a * .25), (x, mid + a * .25)], fill=CREAM, width=4)
        if prog >= 1: d.text((wx1 - 10, wy0 + 10), 'LOADED', font=M(24), fill=CREAM, anchor='ra')
    # --- captions
    cap = ['TURN THE DIAL TO SCROLL THE LIST', 'PRESS THE DIAL TO LOAD THE HIGHLIGHTED SONG', 'THE SONG APPEARS ON THE DECK WITH ITS BPM, KEY AND WAVEFORM'][step - 1]
    if t >= 12.6: cap = 'TIP: LOAD ONTO THE DECK THAT IS NOT PLAYING, THEN PRESS PLAY WHEN READY'
    d.rectangle([0, 990, W, H], fill=INK); d.text((80, 1035), cap, font=M(34), fill=CREAM, anchor='lm')
    return im.resize((1280, 720), Image.LANCZOS)

p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '1280x720', '-r', str(FPS), '-i', '-',
                      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '24', '-movflags', '+faststart', OUT], stdin=subprocess.PIPE)
for i in range(FPS * DUR): p.stdin.write(frame(i / FPS).tobytes())
p.stdin.close(); p.wait(); print('ok')
