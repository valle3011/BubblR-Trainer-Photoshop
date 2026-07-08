# BubblR Trainer for Photoshop

A small **Photoshop panel** (CEP extension) for making training pages for the
BubblR bubble/SFX detector. Same job as the Krita version — **no AI, no
typesetting**, just draw and label boxes and export a YOLO dataset. Works in
Photoshop 2019+ (CC).

## Install

1. Close Photoshop.
2. Double-click **`install_win.cmd`**. It enables unsigned CEP extensions
   (`PlayerDebugMode`, current user only — no admin) and copies the panel into
   `%APPDATA%\Adobe\CEP\extensions\bubblrtrainer`.
3. Start Photoshop → **Window → Extensions → BubblR Trainer**.

Remove it again with `uninstall_win.cmd`.

## How to label a page

1. Open a manga page in Photoshop.
2. Click **Load current page** — a preview appears in the panel.
3. **Draw / edit boxes** (toggle on):
   - drag on empty space = new box,
   - drag inside a box = move,
   - drag a corner = resize,
   - right-click a box = delete.
   Or select a region with a Photoshop selection tool and click
   **Add box from selection**.
4. Set the class for new boxes with **Bubble** (red) / **SFX** (blue). Click an
   existing box first, then a class button, to relabel it.
5. Choose a **dataset folder** once (can be a shared Drive folder).
6. **Export training page**.

**Save boxes / Load boxes** stores the boxes as JSON in
`<folder>/boxes/<page>.json` so you can pause and resume.

## What export writes

```
<folder>/images/train/<page>_<timestamp>.png   the page
<folder>/labels/train/<page>_<timestamp>.txt   YOLO: "class cx cy w h" (0..1)
<folder>/preview/<page>_<timestamp>.png        page with boxes drawn
```

Classes: **bubble = 0**, **sfx = 1** — identical to the Krita BubblR Trainer, so
both tools feed the same dataset.

## Notes / troubleshooting

- The panel writes files with Node (`fs`), which the manifest enables via
  `--enable-nodejs`. If you see "Node file access is off", reinstall so the
  manifest is picked up.
- If the panel doesn't appear in the Extensions menu, make sure Photoshop was
  fully closed during install (so `PlayerDebugMode` takes effect), then restart.
- Bilingual (English / Deutsch) — switch with the dropdown at the top.
