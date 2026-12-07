# Prompt: make the Who's Carrying? demo video

Copy everything below the line into another AI agent, together with this repository, or at
least `src/`, `public/`, `index.ts` and `demo-video/toolkit/`. The agent needs a shell where
it can run Node, Bun, Python and a headless browser. It also needs the app's AI breakdown to
work. See "Before you start" in `demo-video/toolkit/README.md`.

---

Make a demo video for my web app **Who's Carrying?**, which is in this repository. It's a
Bun + SQLite app with a vanilla JS front end in `public/`. It lets students split a group
assignment fairly:

- AI breaks the brief into tasks with effort points.
- One link is shared with the group.
- Members claim tasks or use Fair split.
- Members hand in work with evidence.
- The app produces a receipt for the lecturer.

**A working toolkit for this video is already in `demo-video/toolkit/`. Follow its README.**
Use it rather than starting over. Fix it only where it no longer matches the app, for example
a renamed selector. Run a dry run first, look at the stills, then record.

## Deliverable

- One MP4, **under 2 minutes** (the reference cut is 1:48): 1920×1080, 30 fps, H.264 yuv420p
  (bt709, limited range), stereo AAC 48 kHz, faststart.
- A matching `.srt` caption file.

## Look

- **Real screen recording** of the running app. No mock-ups or slides, except for the intro and
  outro cards.
- Background: teal "exercise-book cloth" (`#0e4a4c`) with a faint diagonal weave.
- The app sits in a rounded **browser-window mockup** centred near the top. It has traffic-light
  dots and a tab that shows the app's favicon and live page title. The app viewport is 1280×720
  scaled to 1.15.
- An **animated fake cursor** (dark arrow, white outline) glides between targets. A yellow ring
  ripples on each click, with a soft click sound.
- Under the window:
  - A **yellow handwritten label chip** (Kalam 700, `#ffcf33`, tilted −2°) names the feature in
    each scene.
  - **Karaoke captions** below it: Atkinson Hyperlegible 700 at 44 px, cream text, up to 7 words
    per line. The word being spoken gets a yellow highlight, words already said are full
    opacity, and words still to come are dimmed.
- **Zoom-ins** on details: the fair-share side panel at 1.3×, the summary card at 1.55×.
- **Intro and outro cards** look like an exercise-book name label: a cream label with a teal
  inner border, "NAME" in small caps, and "Who's **Carrying?**" in Kalam with "Carrying?"
  highlighted yellow.
  - The intro tagline is "Split group assignments fairly, with the receipts."
  - The outro has four pills (AI task breakdown · Fair split · Evidence · Receipts) and the line
    "No sign-up. One link for the whole group."

## Sound

- **Voiceover:** Kokoro TTS (open source, runs offline), voice `af_heart`, speed 1.06. Generate
  each sentence separately, so captions and on-screen actions can be timed to the exact length of
  each sentence.
- **Music:** a soft generated bed at 90 bpm. It has a C–Am–F–G warm pad and a kalimba-like
  eighth-note arpeggio, low-passed. It ducks to about 38% while the voice is speaking, and fades
  in and out.
- Normalise the voice to about −1 dBFS peak. Nothing should clip.

## Story

Make realistic data:

- Before recording, create 8 older groups through the API so "Your groups" has something to page
  through. Use real-sounding course names, for example "ECO2002 Macroeconomics Policy Brief".
- The main group is "Marketing Strategy Report", course BUS2003, created by Aisha, with teammates
  Ben, Chen and Dev, due 3 weeks out.
- The brief is uploaded as a PDF made from the sample brief in `src/sample.ts`.
- Ben's and Chen's hand-ins happen through the API during the "live" scene, so the board updates
  on camera.
- Afterwards, delete every group the recording created.

**Cut the AI wait.** Pause the recording while the AI thinks. When it resumes, show a small
"⏩ N seconds later" chip so the cut is honest. Show **Leave group** up to the confirm dialog,
then press Stay so the story carries on.

| # | Label chip | Narration | On screen |
| --- | --- | --- | --- |
| 1 | – | Every group assignment has one big question. Who's actually carrying? | Intro card |
| 2 | No sign-up | Who's Carrying splits group work fairly. No sign-up, just one link for the whole group. | Home page, cursor over the sample receipt |
| 3 | Start a group | Start a group, name the assignment, and add your teammates. | Click Start a group, type the title, course, name, due date and team |
| 4 | Paste or upload the brief | Then paste the brief or upload the PDF, and we pull the text straight out. | Upload the PDF, the text fills the box |
| 5 | AI breakdown | Hit Break it down, and AI turns the brief into tasks, each worth one to eight effort points. | Submit, cut the wait, point at task points |
| 6 | One link | Share one link in the group chat, and everyone joins from there. | Click Share |
| 7 | Claim & Fair split | Claim tasks yourself, or press Fair split. The biggest jobs go to whoever has the lightest load. | Claim one, then Fair split and confirm |
| 8 | Live updates | The board updates live, so when a teammate finishes something, everyone sees it. | Ben and Chen finish tasks through the API, the board refreshes |
| 9 | Hand in with evidence | Done with your part? Hand it in with a link, a file, or a note as evidence. | Mark done, the evidence dialog, paste a link |
| 10 | Fair share & change log | Load bars show who's above or below their fair share, and every change is timestamped. | Zoom into the side panel |
| 11 | The receipt | Then open the receipt. It shows who did what, with the evidence, ready to print for peer evaluation. Or send your lecturer a read-only link. | Receipt table, evidence, Print, copy the lecturer link |
| 12 | Summary card | There's even a summary card for the group chat. | Scroll down, zoom into the card image |
| 13 | Leave group | Leave a group any time, and your finished work stays credited. | Leave dialog, then Stay |
| 14 | Your groups & dark mode | Find all your groups in one place, and switch to dark mode for late nights. | See all, then Older page, then the theme toggle |
| 15 | Try a sample | Just curious? Try a sample assignment first. | Home, Try a sample, the guide |
| 16 | Hide tutorial | And once you know your way around, hide the tutorial in settings. | Settings, Hide tutorial |
| 17 | – | Who's Carrying. Fair group work, with the receipts. | Outro card |

## How the toolkit does it, if you need to rebuild it

1. Write the stage as a standalone HTML page served on the app's own origin, for example by
   intercepting `/__stage` in Playwright. This makes the app iframe same-origin, so the recorder
   can read element positions inside it and the tab title can mirror the app.
2. The stage exposes a small API (`S.play`, `S.cursor`, `S.click`, `S.zoom`, `S.card`,
   `S.pause`, `S.resume`, `S.skip`). Its caption clock stops while the recording is paused.
3. Record with the Chrome DevTools `Page.startScreencast` (JPEG q92) and keep each frame's
   timestamp. Mark scene starts, clicks, pauses and resumes.
4. Assemble with ffmpeg's concat demuxer, using per-frame durations so the timing is exact and
   paused stretches are dropped. Place each sentence's audio at its scene's start, plus a
   0.28-second gap between sentences. Then mix and encode.
5. Check your own output: extract stills at several timestamps and look at them, and measure the
   audio peak and loudness before you call it done.
