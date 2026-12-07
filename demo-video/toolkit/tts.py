# Speak every sentence of script.json separately so caption timing is exact per sentence.
# Needs kokoro.onnx and voices.bin in this folder (see README).
import json, os, numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
k = Kokoro("kokoro.onnx", "voices.bin")
VOICE, SPEED = os.environ.get("VOICE", "af_heart"), float(os.environ.get("SPEED", "1.06"))
os.makedirs("vo", exist_ok=True)
script = json.load(open("script.json"))
out = []
for si, sc in enumerate(script):
    sents = []
    for j, text in enumerate(sc["say"]):
        s, sr = k.create(text, voice=VOICE, speed=SPEED, lang="en-us")
        # trim leading/trailing silence
        a = np.abs(s); thr = 0.01
        idx = np.where(a > thr)[0]
        s = s[max(idx[0]-240,0): idx[-1]+1200]
        fn = f"vo/{si:02d}_{j}.wav"; sf.write(fn, s, sr)
        sents.append({"text": text, "file": fn, "dur": round(len(s)/sr, 3)})
    out.append({**sc, "sents": sents})
    print(sc["id"], [x["dur"] for x in sents])
json.dump(out, open("vo/timing.json", "w"), indent=1)
tot = sum(x["dur"] for sc in out for x in sc["sents"])
print("speech total", round(tot,1))
