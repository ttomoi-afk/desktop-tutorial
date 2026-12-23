"""PVの音楽（30秒・ニ長調・1拍0.5秒）を一から合成する。既存の曲や音源は使っていない。
使い方: python3 music.py <出力.wav>
和音の切り替えは pv.html の CUT（3 / 6 / 10 / 13.5 / 16.5 / 20 / 24 / 27 秒）に合わせてある。"""
import sys, wave
import numpy as np

SR, DUR = 48000, 30.0
N = int(SR * DUR); TAIL = SR * 4
rng = np.random.default_rng(8)
dry = np.zeros((N + TAIL, 2)); wet = np.zeros((N + TAIL, 2))
NOTE = {n: i for i, n in enumerate(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])}
midi = lambda s: NOTE[s[:-1]] + 12 * (int(s[-1]) + 1)
hz = lambda s: 440 * 2 ** ((midi(s) - 69) / 12)

def put(sig, t, pan=0.0, gain=1.0, send=.3):
    """pan: -1(左)〜1(右)。send: 残響に送る量"""
    i = int(t * SR); st = sig if sig.ndim == 2 else np.stack([sig * np.cos((pan + 1) * np.pi / 4), sig * np.sin((pan + 1) * np.pi / 4)], 1) * 1.2
    n = min(len(st), len(dry) - i); dry[i:i + n] += st[:n] * gain; wet[i:i + n] += st[:n] * gain * send

def band(x, lo, hi):
    f = np.fft.rfftfreq(len(x), 1 / SR); g = np.ones_like(f)
    if lo: g *= 1 / (1 + (lo / np.maximum(f, 1e-3)) ** 4)
    if hi: g *= 1 / (1 + (f / hi) ** 4)
    return np.fft.irfft(np.fft.rfft(x, axis=0) * (g if x.ndim == 1 else g[:, None]), len(x), axis=0)

def piano(note, t, vel=.6, dur=3.5):
    f0 = hz(note); n = int(SR * dur); x = np.arange(n) / SR; s = np.zeros(n); B = 2.2e-4 * (f0 / 262) ** 1.1
    base = 2.6 * (262 / f0) ** .55
    for k in range(1, 15):
        f = k * f0 * np.sqrt(1 + B * k * k)
        if f > 11000: break
        a = k ** -1.15 * np.exp(-k * (.42 - .26 * vel)) * (1 if k % 7 else .3)
        tau = base / (1 + .32 * k)
        env = .72 * np.exp(-x / (tau * .45)) + .28 * np.exp(-x / (tau * 1.9))
        for det in (-.35, .4): s += a * .5 * env * np.sin(2 * np.pi * f * 2 ** (det / 1200) * x + rng.uniform(0, .6))
    h = band(rng.standard_normal(int(.03 * SR)), 300, 2600) * np.exp(-np.arange(int(.03 * SR)) / (.006 * SR)); s[:len(h)] += h * .05 * vel
    s[:120] *= np.linspace(0, 1, 120); r = int(.25 * SR); s[-r:] *= np.linspace(1, 0, r) ** 2
    put(s, t, np.clip((midi(note) - 66) / 40, -.55, .55), .34 * vel, .5)

def pad(notes, a, b, gain=1.0, att=.9, rel=1.3, bright=6):
    n = int(SR * (b - a + rel)); x = np.arange(n) / SR
    env = np.sin(np.clip(x / att, 0, 1) * np.pi / 2) ** 2 * np.where(x > b - a, np.cos(np.clip((x - (b - a)) / rel, 0, 1) * np.pi / 2) ** 2, 1)
    out = np.zeros((n, 2))
    for note in notes:
        f0 = hz(note)
        for v in range(6):
            det, pn, ph = rng.uniform(-9, 9), (v % 2) * 1.4 - .7, rng.uniform(0, 2 * np.pi)
            vib = .0016 * np.sin(2 * np.pi * rng.uniform(3.8, 5.2) * x + ph) / 5; fr = f0 * 2 ** (det / 1200); s = np.zeros(n)
            for k in range(1, 12):
                if k * fr > 7000: break
                s += np.sin(2 * np.pi * k * fr * (x + vib) + ph * k) / k * np.exp(-k / bright)
            out[:, 0] += s * (1 - pn) / 2; out[:, 1] += s * (1 + pn) / 2
    put(out * env[:, None], a, gain=.022 * gain, send=.75)

def bass(note, a, b, gain=1.0):
    n = int(SR * (b - a + .3)); x = np.arange(n) / SR; f = hz(note)
    s = np.sin(2 * np.pi * f * x) + .35 * np.sin(4 * np.pi * f * x) + .12 * np.sin(6 * np.pi * f * x)
    env = np.minimum(1, x / .04) * np.exp(-x / 3.2) * np.clip((b - a + .3 - x) / .3, 0, 1); put(s * env, a, 0, .15 * gain, .08)

def mallet(note, t, vel=.5, pan=0.0):
    n = int(SR * .9); x = np.arange(n) / SR; f = hz(note)
    s = np.sin(2 * np.pi * f * x) * np.exp(-x / .2) + .32 * np.sin(2 * np.pi * 3.98 * f * x) * np.exp(-x / .05) + .1 * np.sin(2 * np.pi * 2 * f * x) * np.exp(-x / .12)
    s[:70] *= np.linspace(0, 1, 70); put(s, t, pan, .11 * vel, .5)

def bell(note, t, vel=.5, pan=0.0):
    n = int(SR * 3.2); x = np.arange(n) / SR; f = hz(note)
    s = sum(a * np.sin(2 * np.pi * r * f * x) * np.exp(-x / d) for r, a, d in ((1, 1, 1.1), (2.0, .4, .7), (3.01, .18, .4), (5.4, .06, .16)))
    s[:90] *= np.linspace(0, 1, 90); put(s, t, pan, .075 * vel, .9)

def beat(t, vel=.5):
    n = int(SR * .4); x = np.arange(n) / SR; ph = 2 * np.pi * (46 * x + 42 * .035 * (1 - np.exp(-x / .035)))
    put(np.sin(ph) * np.exp(-x / .13) * np.minimum(1, x / .003), t, 0, .4 * vel, .06)

def shaker(t, vel=.3, pan=.3):
    n = int(SR * .09); x = np.arange(n) / SR; put(band(rng.standard_normal(n), 5200, 11000) * np.exp(-x / .022) * np.minimum(1, x / .006), t, pan, .05 * vel, .25)

def swell(a, b, gain=1.0, lo=900, hi=7000):
    n = int(SR * (b - a + .7)); x = np.arange(n) / SR; k = np.clip(x / (b - a), 0, 1) ** 2.6 * np.where(x > b - a, np.exp(-(x - (b - a)) / .16), 1)
    put(np.stack([band(rng.standard_normal(n), lo, hi) for _ in '12'], 1) * k[:, None], a, gain=.05 * gain, send=.6)

# ---- 1 大地の下（0–3） ----
n = int(SR * 3.9); x = np.arange(n) / SR
rum = np.stack([band(rng.standard_normal(n), 35, 150) for _ in '12'], 1) * (np.clip(x / 1.4, 0, 1) * np.clip((3.9 - x) / 1.0, 0, 1))[:, None]; put(rum, 0, gain=.2, send=.1)
pad(['D2', 'A2', 'D3', 'E3'], 0, 3, .95, att=1.6, bright=4); bass('D2', .5, 3, .7)
for t, p, v in ((.5, 'A4', .5), (1.25, 'D5', .5), (2, 'E5', .55)): piano(p, t, v)
swell(1.2, 3, .9)
# ---- 2 朝の山（3–6） ----
pad(['G2', 'D3', 'B3', 'F#4', 'A4'], 3, 4.5, 1.05, att=.35); bass('G2', 3, 4.5)
pad(['F#2', 'D3', 'A3', 'E4', 'F#4'], 4.5, 6, 1.05, att=.5); bass('F#2', 4.5, 6)
for t, p, v in ((3, 'G3', .55), (3, 'D4', .5), (3, 'F#5', .72), (3.75, 'E5', .55), (4, 'D5', .58), (4.5, 'F#3', .5), (4.5, 'A5', .7), (5.25, 'F#5', .55), (5.5, 'E5', .55)): piano(p, t, v)
swell(5.2, 6, .4)
# ---- 3 6つの事業領域（6–10）: 領域が1つ出るごとに1音ずつ上がる ----
for ch, b, a, z in ((['B2', 'F#3', 'D4', 'A4'], 'B1', 6, 7), (['G2', 'D3', 'B3', 'F#4'], 'G1', 7, 8), (['E2', 'B2', 'G3', 'D4'], 'E2', 8, 9), (['A2', 'E3', 'C#4', 'E4'], 'A1', 9, 10)):
    pad(ch, a, z, .9, att=.3); bass(b, a, z, 1.1); piano(ch[0], a, .5); piano(ch[2], a, .4)
    for i in range(4): mallet((ch[1], ch[2], ch[3], ch[2])[i], a + i * .25, .5 + .12 * (i % 2 == 0), (-1) ** i * .4)
for i, p in enumerate(('D5', 'E5', 'F#5', 'A5', 'B5', 'D6')): piano(p, 6 + i * .5, .62 + i * .02); bell(p, 6 + i * .5, .5, (-1) ** i * .35)
for p in ('A4', 'C#5', 'E5', 'A5'): piano(p, 9, .6)
bell('A6', 9, .5); swell(8.8, 10, .8)
# ---- 4 谷の空撮（10–13.5）、5 事例（13.5–16.5）、6 数字（16.5–20）: いちばん開けたところ。拍は控えめに ----
prog = [(['D3', 'A3', 'D4', 'F#4'], 'D2', 10, 11.5), (['C#3', 'A3', 'E4', 'A4'], 'C#2', 11.5, 12.5), (['B2', 'F#3', 'D4', 'F#4'], 'B1', 12.5, 13.5),
        (['G2', 'D3', 'B3', 'D4', 'A4'], 'G1', 13.5, 15), (['F#2', 'D3', 'A3', 'F#4'], 'F#1', 15, 16), (['E2', 'B2', 'G3', 'D4', 'F#4'], 'E2', 16, 17),
        (['A2', 'E3', 'C#4', 'E4'], 'A1', 17, 18), (['D3', 'A3', 'D4', 'F#4'], 'D2', 18, 19), (['G2', 'D3', 'B3', 'D4', 'A4'], 'G1', 19, 20)]
for ch, b, a, z in prog:
    pad(ch, a, z, 1.15, att=.25, bright=7); bass(b, a, z, 1.2); piano(ch[0], a, .6); piano(ch[-1], a, .5)
    t, i = a, 0; arp = [ch[1], ch[2], ch[-1], ch[2]]
    while t < z - .01: mallet(arp[i % 4], t, .62 if i % 2 == 0 else .46, (-1) ** i * .45); t += .25; i += 1
for i in range(19): beat(10 + i * .5, .62 if i % 2 == 0 else .4)
for i in range(37): shaker(10.25 + i * .25, .5 if i % 2 == 0 else .28, .35)
for t, p, v in ((10, 'A5', .78), (10, 'D5', .6), (11, 'F#5', .6), (11.5, 'A5', .7), (11.5, 'E5', .58), (12, 'C#6', .62), (12.5, 'B5', .68), (13, 'F#5', .56),
                (13.5, 'B5', .74), (13.5, 'D5', .6), (14.25, 'A5', .6), (14.5, 'F#5', .62), (15, 'A5', .68), (15.75, 'F#5', .55), (16, 'G5', .64), (16.5, 'F#5', .56),
                (17, 'E5', .7), (17.5, 'A5', .72), (18, 'D6', .8), (18, 'F#5', .6), (18.75, 'A5', .56), (19, 'B5', .62), (19.5, 'A5', .54)): piano(p, t, v)
# ---- 7 代表のことば（20–24）: 拍を抜いて、ピアノと弦だけに ----
for ch, b, a, z in ((['B2', 'F#3', 'D4'], 'B1', 20, 21), (['G2', 'D3', 'B3', 'D4'], 'G1', 21, 22.5), (['A2', 'E3', 'B3', 'D4'], 'A1', 22.5, 23.25), (['A2', 'E3', 'A3', 'C#4'], 'A1', 23.25, 24)):
    pad(ch, a, z, .85, att=.45, bright=4.5); bass(b, a, z, .8)
for t, p, v in ((20, 'B3', .5), (20, 'F#5', .62), (20.5, 'D5', .5), (21, 'G3', .5), (21, 'B4', .55), (21.5, 'D5', .55), (22, 'F#5', .6), (22.5, 'A3', .5), (22.5, 'E5', .6), (23.25, 'C#5', .52)): piano(p, t, v, 4)
# ---- 8 目標（24–27）: 空を見上げて、上っていく ----
for ch, b, a, z, gn in ((['G2', 'D3', 'B3', 'F#4'], 'G1', 24, 25, 1.0), (['A2', 'E3', 'C#4', 'A4'], 'A1', 25, 26, 1.15), (['B2', 'F#3', 'D4', 'B4'], 'B1', 26, 26.5, 1.25), (['C#3', 'E3', 'A3', 'C#5'], 'C#2', 26.5, 27, 1.3)):
    pad(ch, a, z, gn, att=.25, rel=.7, bright=8); bass(b, a, z, 1.1); piano(ch[0], a, .6)
    for i in range(int((z - a) * 4)): mallet([ch[1], ch[2], ch[3], ch[2]][i % 4], a + i * .25, .5 + .1 * gn, (-1) ** i * .45)
for i in range(5): beat(24 + i * .5, .5)
for t, p, v in ((24, 'D5', .62), (24.5, 'F#5', .64), (25, 'A5', .7), (25.5, 'C#6', .66), (26, 'D6', .72), (26.5, 'E6', .7)): piano(p, t, v)
swell(25.1, 27, 1.25)
# ---- 9 ロゴ（27–30） ----
pad(['D2', 'A2', 'D3', 'A3', 'E4', 'F#4'], 27, 29.4, 1.35, att=.08, rel=.6, bright=7); bass('D2', 27, 29.6, 1.3); beat(27, .8)
for i, p in enumerate(('D3', 'A3', 'D4', 'F#4', 'A4', 'E5', 'F#5', 'A5', 'D6')): piano(p, 27 + i * .07, .7 - i * .015, 3.6)
for i, p in enumerate(('F#6', 'A6', 'D7')): bell(p, 27.5 + i * .25, .42, (-1) ** i * .4)
piano('D5', 28.5, .46, 2.4); piano('F#5', 28.5, .42, 2.4)

# ---- 残響と仕上げ ----
L = int(SR * 2.8); x = np.arange(L) / SR; pre = int(.018 * SR)
ir = np.stack([band(rng.standard_normal(L), 180, 9000) * np.exp(-x / .75) * .55 + band(rng.standard_normal(L), 180, 2600) * np.exp(-x / 1.15) * .6 for _ in '12'], 1)
ir = np.concatenate([np.zeros((pre, 2)), ir]); ir /= np.sqrt((ir ** 2).sum(0))
M = 1 << int(np.ceil(np.log2(len(wet) + len(ir)))); rev = np.fft.irfft(np.fft.rfft(wet, M, axis=0) * np.fft.rfft(ir, M, axis=0), M, axis=0)[:N]
mix = band(dry[:N] + rev * .62, 28, 15000)
f = np.fft.rfftfreq(N, 1 / SR); eq = 10 ** ((-2 / (1 + (f / 180) ** 2) + 5 / (1 + (2200 / np.maximum(f, 1)) ** 2)) / 20)   # 低音を少し引き、高音を少し足す
mix = np.fft.irfft(np.fft.rfft(mix, axis=0) * eq[:, None], N, axis=0)
mix /= np.percentile(np.abs(mix), 99.9); mix = np.tanh(mix * .8) / np.tanh(.8)
t = np.arange(N) / SR; mix *= np.where(t > 28.7, np.cos(np.clip((t - 28.7) / 1.27, 0, 1) * np.pi / 2) ** 1.3, 1)[:, None]; mix[:480] *= np.linspace(0, 1, 480)[:, None]
mix *= .64 / np.abs(mix).max()
with wave.open(sys.argv[1], 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).round().astype('<i2').tobytes())
print('音楽 OK', round(N / SR, 3), '秒')
