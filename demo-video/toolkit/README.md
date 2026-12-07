# Demo video toolkit

These scripts produce `demo-video/whos-carrying-demo.mp4`. They drive the real app in a
headless browser, record it, add a voiceover and captions, and encode a 1080p MP4. Nothing here
is part of the app, and the app does not load any of it.

To have another AI agent make the video, give it this folder and `PROMPT.md`. To make it
yourself, follow the steps below.

## What each file does

| File | Job |
| --- | --- |
| `script.json` | Scenes in order. Each scene has an id, the yellow label chip text and the narration sentences. **Edit this to change the words.** |
| `tts.py` | Turns each sentence into speech with Kokoro, an open-source offline voice. Writes `vo/*.wav` and `vo/timing.json`. |
| `mkpdf.mjs` | Makes `BUS2003_Group_Assignment_Brief.pdf` from the sample brief, for the upload scene. |
| `stage.html` | The 1920×1080 frame. It contains the teal backdrop, a browser-window mockup with the app inside, the fake cursor and click ripple, the label chip, word-by-word captions, the intro and outro cards, and zoom. |
| `record.mjs` | Opens the stage, then clicks and types through the app scene by scene, timed to the narration. It records frames with Chrome's screencast and writes `rec.json`. While the AI is thinking, the recording pauses so the wait can be cut. |
| `assemble.py` | Turns the frames into constant-rate video, removes the AI wait, mixes voice, click sounds and a generated music bed that ducks under the voice, writes the `.srt`, and encodes the MP4. |
| `cleanup.ts` | Deletes the groups the recording created from the app's database. |

## Before you start: the AI step

The video shows a real AI breakdown, so **the app's AI has to work wherever you run the app.**
The app gets its AI through Santai. If you run the app on your own computer without Santai, the
"Break it down" step fails. The recorder tries 3 times and then stops.

You have two options:

- **Run it on Santai**, where the AI already works. Do this inside this project.
- **Point it at your published site** by setting `APP_URL=https://your-site`. The recording then
  creates about 10 demo groups on the live site. `cleanup.ts` can't remove them, because it needs
  direct access to the database.

## Steps

You need Node 18+, Bun, Python 3.10+, and an internet connection for fonts and model downloads.

```bash
cd demo-video/toolkit

# 1. Tools
npm install
npx playwright install chromium
pip install -r requirements.txt

# 2. The voice model (about 340 MB, downloaded once)
curl -L -o kokoro.onnx https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx
curl -L -o voices.bin  https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin

# 3. Voiceover and the brief PDF
python tts.py            # optional: VOICE=am_michael SPEED=1.0 python tts.py
node mkpdf.mjs

# 4. Start the app in another terminal, from the project root:  bun run dev
#    Optional check: dry run, which saves one still per scene (dry_*.png) and records nothing
node record.mjs dry && bun cleanup.ts

# 5. Record, assemble, clean up
node record.mjs rec      # or: APP_URL=https://your-site node record.mjs rec
python assemble.py out.mp4
bun cleanup.ts
```

The result is `out.mp4` plus `out.srt`. The run takes about 2 minutes, and assembling takes a
few more. Encoding uses light settings so it fits in 2 GB of memory. If you have more memory,
change `-preset medium` to `slow` in `assemble.py` for a slightly smaller file.

## Changing things

- **Words or scenes:** edit `script.json`, then re-run `tts.py`. If you add or rename a scene,
  add a matching `await scene('<id>', …)` block in `record.mjs`. Each block starts when its
  narration starts. `at(t)` waits until `t` seconds into that scene's speech.
- **Look:** the colours, fonts and caption size are CSS variables and rules at the top of
  `stage.html`.
- **Music:** the `music_level` and `duck` values in `assemble.py`. Set `music_level = 0` to turn
  the music off.
- **App changed?** `record.mjs` finds elements by the app's CSS selectors, for example
  `#n-title`, `[data-action="fair"]` and `.receipt .r-table`. If you rename one in
  `public/app.js`, update the selector here too. A dry run shows which scene breaks.
