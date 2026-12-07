# Builds the final MP4: frames -> constant-rate video (with the AI wait cut out),
# voiceover placed at each scene's start, click sounds, a soft ducked music bed, and an SRT.
import json, math, os, re, shutil, subprocess, sys
import numpy as np, soundfile as sf

def find_ffmpeg():
    if os.environ.get('FFMPEG'): return os.environ['FFMPEG']
    try:
        import imageio_ffmpeg; return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        return shutil.which('ffmpeg') or 'ffmpeg'
FF = find_ffmpeg()
OUT = sys.argv[1] if len(sys.argv) > 1 else 'out.mp4'
rec = json.load(open('rec.json'))
timing = json.load(open('vo/timing.json'))
GAP = rec['gap']
frames, marks = rec['frames'], rec['marks']

T0 = next(m['t'] for m in marks if m['name'] == 'start')
TEND = next(m['t'] for m in marks if m['name'] == 'end')
pauses, p0 = [], None
for m in marks:
    if m['name'] == 'pause': p0 = m['t']
    if m['name'] == 'resume': pauses.append((p0, m['t'])); p0 = None

def active(t):
    a = t - T0
    for s, e in pauses:
        if t > s: a -= min(t, e) - s
    return a
in_pause = lambda t: any(s <= t < e for s, e in pauses)
DUR = active(TEND)
print('video length', round(DUR, 2), 's; cut', [round(e - s, 1) for s, e in pauses])

# ---------- video ----------
seq = []  # (active_time, file)
before = [f for f in frames if f['t'] <= T0]
if before: seq.append((0.0, before[-1]['f']))
for f in frames:
    if f['t'] <= T0 or f['t'] >= TEND or in_pause(f['t']): continue
    seq.append((active(f['t']), f['f']))
for s, e in pauses:  # show the screen as it was when recording resumed
    last = [f for f in frames if f['t'] <= e][-1]
    seq.append((active(e) + 1e-4, last['f']))
seq.sort()
with open('concat.txt', 'w') as fh:
    for i, (t, f) in enumerate(seq):
        nxt = seq[i + 1][0] if i + 1 < len(seq) else DUR
        d = max(nxt - t, 0.0005)
        fh.write(f"file '{f}'\nduration {d:.5f}\n")
    fh.write(f"file '{seq[-1][1]}'\n")

# ---------- audio ----------
SR = 24000
N = int(math.ceil((DUR + 0.2) * SR))
voice = np.zeros(N, np.float32)
scenes = [m for m in marks if m['name'] == 'scene']
srt_lines = []

def chunks(words):
    out, cur = [], []
    for i, w in enumerate(words):
        cur.append(w)
        left = len(words) - i - 1
        if (len(cur) >= 7 and left > 1) or (re.search(r'[,;:]$', w) and len(cur) >= 3 and left > 2):
            out.append(cur); cur = []
    if cur: out.append(cur)
    return out

def time_words(words, dur):
    wt = [len(re.sub(r"[^\w']", '', w)) + 1.6 + (3 if re.search(r'[,;:]$', w) else 0) for w in words]
    tot = sum(wt); t = 0; res = []
    for w, x in zip(words, wt):
        res.append((t, t + x / tot * dur)); t += x / tot * dur
    return res

for m in scenes:
    sc = next(s for s in timing if s['id'] == m['id'])
    off = active(m['t'])
    for s in sc['sents']:
        a, sr = sf.read(s['file'], dtype='float32')
        assert sr == SR
        i0 = int(off * SR); voice[i0:i0 + len(a)] += a[: max(0, N - i0)]
        words = s['text'].split()
        tw = time_words(words, s['dur'])
        k = 0
        for c in chunks(words):
            st, en = tw[k][0], tw[k + len(c) - 1][1]
            srt_lines.append([off + st, off + en, ' '.join(c)])
            k += len(c)
        off += s['dur'] + GAP

voice *= 0.89 / max(1e-6, np.abs(voice).max())

# clicks
clicks = np.zeros(N, np.float32)
rng = np.random.default_rng(7)
L = int(0.035 * SR); tt = np.arange(L) / SR
click = (0.6 * np.sin(2 * np.pi * 1900 * tt) + 0.4 * rng.standard_normal(L)) * np.exp(-tt / 0.006)
click = np.convolve(click, np.ones(4) / 4, 'same').astype(np.float32) * 0.10
for m in marks:
    if m['name'] != 'click' or in_pause(m['t']): continue
    i0 = int(active(m['t']) * SR)
    if 0 <= i0 < N - L: clicks[i0:i0 + L] += click

# music: warm pad + kalimba-like arpeggio, 90 bpm, C - Am - F - G
BPM = 90; beat = 60 / BPM; bar = 4 * beat
mtof = lambda n: 440 * 2 ** ((n - 69) / 12)
prog = [(36, [52, 55, 59, 64]), (45, [52, 55, 60, 64]), (41, [53, 57, 60, 64]), (43, [50, 55, 59, 62])]
music = np.zeros(N, np.float32)
t_all = np.arange(N) / SR
nbars = int(DUR / bar) + 2
for b in range(nbars):
    bass, pad = prog[b % 4]
    s0 = b * bar; i0 = int(s0 * SR); n = int((bar + 0.8) * SR)
    if i0 >= N: break
    n = min(n, N - i0); t = np.arange(n) / SR
    env = np.minimum(1, t / 0.5) * np.where(t > bar, np.exp(-(t - bar) / 0.25), 1)
    sig = np.zeros(n)
    for note in pad:
        f = mtof(note)
        for det in (0.9985, 1.0015):
            sig += np.sin(2 * np.pi * f * det * t) + 0.18 * np.sin(4 * np.pi * f * det * t)
    sig = sig / 8 * 0.22
    sig += 0.30 * np.sin(2 * np.pi * mtof(bass) * t) * np.exp(-t / 1.6)
    music[i0:i0 + n] += (sig * env).astype(np.float32)
    # arpeggio on eighth notes, an octave up
    pattern = [0, 2, 1, 3, 2, 1, 3, 2]
    for k, pi in enumerate(pattern):
        if (b % 2 == 1) and k in (5, 7): continue  # leave some air
        ts = s0 + k * beat / 2; j0 = int(ts * SR)
        if j0 >= N: break
        f = mtof(pad[pi] + 12); m_ = min(int(1.2 * SR), N - j0); tp = np.arange(m_) / SR
        vel = 0.75 + 0.25 * ((k * 37 + b * 11) % 5) / 4
        pl = (np.sin(2 * np.pi * f * tp) * np.exp(-tp / 0.45) + 0.22 * np.sin(2 * np.pi * f * 5.4 * tp) * np.exp(-tp / 0.05))
        pl *= np.minimum(1, tp / 0.004) * vel * 0.16
        music[j0:j0 + m_] += pl.astype(np.float32)
# soften: one-pole low-pass
alpha = 1 - math.exp(-2 * math.pi * 3200 / SR)
y = np.zeros_like(music); acc = 0.0
for i in range(0, N, 1):
    acc += alpha * (music[i] - acc); y[i] = acc
music = y
music /= max(1e-6, np.abs(music).max())

# duck the music under the voice
win = int(0.05 * SR)
venv = np.sqrt(np.convolve(voice ** 2, np.ones(win) / win, 'same'))
active_v = (venv > 0.02).astype(np.float32)
# smooth: fast attack, slow release
g = np.zeros(N, np.float32); cur = 0.0
att, rel = 1 - math.exp(-1 / (0.06 * SR)), 1 - math.exp(-1 / (0.5 * SR))
for i in range(N):
    tgt = active_v[i]; cur += (att if tgt > cur else rel) * (tgt - cur); g[i] = cur
duck = 1 - 0.62 * g
fade = np.minimum(1, t_all / 1.5) * np.minimum(1, np.maximum(0, (DUR + 0.2 - t_all)) / 2.5)
music_level = 0.16
mix = voice + clicks + music * duck * fade * music_level
peak = np.abs(mix).max()
if peak > 0.98: mix *= 0.98 / peak
sf.write('mix.wav', mix, SR)
print('audio peak', round(float(peak), 3), 'voice rms dBFS', round(20 * math.log10(np.sqrt(np.mean(voice[voice != 0] ** 2))), 1))

# ---------- subtitles ----------
def ts(x):
    ms = int(round(x * 1000)); h, ms = divmod(ms, 3600000); m, ms = divmod(ms, 60000); s, ms = divmod(ms, 1000)
    return f'{h:02}:{m:02}:{s:02},{ms:03}'
with open(OUT.replace('.mp4', '.srt'), 'w') as fh:
    for i, (a, b, text) in enumerate(srt_lines):
        nxt = srt_lines[i + 1][0] if i + 1 < len(srt_lines) else DUR
        b = min(max(b + 0.25, a + 0.8), nxt - 0.02)
        fh.write(f'{i + 1}\n{ts(a)} --> {ts(b)}\n{text}\n\n')

# ---------- encode ----------
cmd = [FF, '-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', 'concat.txt', '-i', 'mix.wav',
       '-vf', 'fps=30,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-threads', '3', '-x264-params', 'rc-lookahead=12', '-filter_threads', '1',
       '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-shortest', '-movflags', '+faststart', OUT]
subprocess.run(cmd, check=True)
print('wrote', OUT)
