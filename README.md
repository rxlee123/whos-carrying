# Who's Carrying?

Split a university group assignment fairly and keep an honest record of who did what.

1. Paste or upload the brief (PDF, Word or text). AI splits it into tasks worth 1–8 effort points.
2. Share one group link. Everyone picks their name, claims tasks, or hits **Fair split** to balance the points.
3. Hand in each task with a link, file or note as evidence. Every change is timestamped in the change log.
4. Open the **Receipt** to print it or save it as a PDF, send the lecturer a read-only link, or download the summary card (PNG).

## Structure

- `index.ts`: Bun server, REST API and static file serving
- `src/db.ts`: SQLite schema (`bun:sqlite`)
- `src/breakdown.ts`: brief → tasks prompt and parsing
- `src/ai.ts`: model helper (Santai AI broker or the author's own key)
- `src/files.ts`: uploads through the Santai file broker
- `public/`: single-page client (`index.html`, `app.css`, `app.js`)

## Run locally

```sh
bun install
bun run dev
```

There are no accounts. Anyone with a group link can edit that group, and the `/r/…` receipt link is read-only.

Members can **Leave group** from the board. Their unfinished tasks go back up for grabs, while finished ones stay credited to them on the receipt (marked “left”). Rejoining with the same name restores their label. **Your groups** (`/groups`) lists every group opened on this device, six per page.

The home page only introduces the app and shows your latest group. **Start a group** opens `/new`, which holds the form and the brief upload. **Try a sample assignment** creates a ready-made demo group (pre-written tasks, no AI call, some work already claimed and done) and opens it with a short guide. Demo groups untouched for a week are cleared, and only the latest one stays in Your groups.
