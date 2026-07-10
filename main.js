/*
 * main.js - BubblR Trainer panel (Photoshop CEP).
 *
 * The panel is the whole tool: an HTML <canvas> box editor over a preview of
 * the active page. host.jsx (ExtendScript) only does the Photoshop-side bits
 * (export the page PNG, read the selection bounds, folder dialog). Files are
 * written straight from here with Node's fs (Node is enabled in the manifest).
 *
 * Export format (matches the Krita BubblR Trainer + what BubblR trains on):
 *   <folder>/images/train/<stem>.png   the page
 *   <folder>/labels/train/<stem>.txt   YOLO: "class cx cy w h", 0..1
 *   <folder>/preview/<stem>.png        page with boxes drawn
 *   classes: bubble = 0, sfx = 1
 */

var CS = new CSInterface();

var fs = null, path = null, os = null;
try { fs = require("fs"); path = require("path"); os = require("os"); } catch (e) {}

var VERSION = "1.1";   // human-facing version (bump on releases)
var KIND_CLASS = { bubble: 0, sfx: 1 };
var COLOR = { bubble: "#e63c3c", sfx: "#4682e6" };

// -------------------------------------------------------------- i18n
var LANG = {
  en: {
    intro: "Draw boxes around every speech bubble and every SFX, label them, then export. No AI here – this only makes the training data.",
    grab: "Load current page",
    add_sel: "Add box from selection",
    edit: "Draw / edit boxes",
    set_order: "Set reading order",
    delete: "Delete selected",
    clear_order: "Clear order",
    clear: "Clear all",
    order_hint: "Click the bubbles in reading order (1, 2, 3 …).",
    order_cleared: "Reading order cleared.",
    auto_order: "Auto order",
    rtl: "R→L (manga)",
    ranked: "Auto-ranked {n} box(es) - adjust as needed.",
    kind: "New box is:",
    bubble: "Bubble",
    sfx: "SFX",
    relabel: "(click a box first to relabel it)",
    counts: "Bubbles: {b}    SFX: {s}",
    save: "Save boxes",
    load: "Load boxes",
    folder_none: "Dataset folder: (none chosen)",
    folder: "Dataset folder: {path}",
    choose: "Choose folder…",
    export: "Export training page",
    ready: "Load a page, draw boxes, then export.",
    no_doc: "Open a page in Photoshop first.",
    grabbed: "Page loaded ({w}x{h}). Turn on 'Draw / edit boxes'.",
    grab_fail: "Could not read the page: {msg}",
    no_sel: "Make a selection in Photoshop first.",
    added: "Box added from the selection.",
    no_page: "Load a page first.",
    no_boxes: "Draw at least one box first.",
    no_folder: "Choose a dataset folder first.",
    no_node: "Node file access is off - reinstall so the manifest enables Node.",
    exported: "Exported: {name}  ({n} box(es))",
    export_fail: "Export failed: {msg}",
    saved: "Saved {n} box(es).",
    loaded: "Loaded {n} box(es).",
    load_fail: "Could not load boxes: {msg}"
  },
  de: {
    intro: "Zieh um jede Sprechblase und jeden SFX eine Box, gib ihr ein Label und exportiere. Hier läuft keine KI – das erzeugt nur die Trainingsdaten.",
    grab: "Aktuelle Seite laden",
    add_sel: "Box aus Auswahl hinzufügen",
    edit: "Boxen zeichnen / bearbeiten",
    set_order: "Lesereihenfolge festlegen",
    delete: "Ausgewählte löschen",
    clear_order: "Reihenfolge löschen",
    clear: "Alle löschen",
    order_hint: "Klicke die Bubbles in Lesereihenfolge an (1, 2, 3 …).",
    order_cleared: "Lesereihenfolge gelöscht.",
    auto_order: "Auto-Reihenfolge",
    rtl: "R→L (Manga)",
    ranked: "{n} Box(en) automatisch geordnet – bei Bedarf anpassen.",
    kind: "Neue Box ist:",
    bubble: "Bubble",
    sfx: "SFX",
    relabel: "(erst eine Box anklicken, um sie umzulabeln)",
    counts: "Bubbles: {b}    SFX: {s}",
    save: "Boxen speichern",
    load: "Boxen laden",
    folder_none: "Datensatz-Ordner: (keiner gewählt)",
    folder: "Datensatz-Ordner: {path}",
    choose: "Ordner wählen…",
    export: "Trainingsseite exportieren",
    ready: "Seite laden, Boxen zeichnen, dann exportieren.",
    no_doc: "Bitte zuerst eine Seite in Photoshop öffnen.",
    grabbed: "Seite geladen ({w}x{h}). Schalte den Zeichenmodus ein.",
    grab_fail: "Seite konnte nicht gelesen werden: {msg}",
    no_sel: "Bitte zuerst in Photoshop eine Auswahl treffen.",
    added: "Box aus der Auswahl hinzugefügt.",
    no_page: "Bitte zuerst eine Seite laden.",
    no_boxes: "Bitte zuerst mindestens eine Box zeichnen.",
    no_folder: "Bitte zuerst einen Datensatz-Ordner wählen.",
    no_node: "Node-Dateizugriff ist aus - neu installieren, damit das Manifest Node aktiviert.",
    exported: "Exportiert: {name}  ({n} Box(en))",
    export_fail: "Export fehlgeschlagen: {msg}",
    saved: "{n} Box(en) gespeichert.",
    loaded: "{n} Box(en) geladen.",
    load_fail: "Boxen konnten nicht geladen werden: {msg}"
  }
};

var state = {
  lang: localStorage.getItem("bt_lang") || "en",
  folder: localStorage.getItem("bt_folder") || "",
  boxes: [],
  current: -1,
  newKind: "bubble",
  editMode: false,
  orderMode: false,
  orderCounter: 1,
  img: null,            // loaded Image of the page
  tempPng: "",          // path of the exported page PNG (reused for the dataset)
  docW: 0,
  docH: 0,
  pageName: "page",
  drag: null
};

function t(key, p) {
  var s = (LANG[state.lang] && LANG[state.lang][key]) || LANG.en[key] || key;
  if (p) for (var k in p) s = s.replace("{" + k + "}", p[k]);
  return s;
}

function $(id) { return document.getElementById(id); }
function status(msg, err) {
  var el = $("status");
  el.textContent = msg;
  el.style.color = err ? "#e77" : "var(--muted)";
}

// -------------------------------------------------------------- host bridge
function host(call, cb) {
  CS.evalScript(call, function (res) { cb(res == null ? "" : String(res)); });
}

// -------------------------------------------------------------- canvas
var cv = $("cv");
var ctx = cv.getContext("2d");
var view = { w: 1, h: 1 };     // logical (CSS-pixel) canvas size

function fitCanvas() {
  var wrap = $("canvasWrap");
  var dpr = window.devicePixelRatio || 1;
  view.w = Math.max(1, wrap.clientWidth);
  view.h = Math.max(1, wrap.clientHeight);
  // Back the canvas with device pixels so the scaled page stays crisp, but keep
  // drawing in CSS-pixel units. The page fills whatever size the panel is now -
  // make the panel bigger and the image (and boxes) scale up with it.
  cv.width = Math.round(view.w * dpr);
  cv.height = Math.round(view.h * dpr);
  cv.style.width = view.w + "px";
  cv.style.height = view.h + "px";
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  draw();
}

// Keep the canvas glued to the panel size on every CEP version: ResizeObserver
// where available (newer PS), otherwise a window-resize hook plus a light poll
// (PS 2019's Chromium predates ResizeObserver).
function startAutoFit() {
  var wrap = $("canvasWrap");
  if (window.ResizeObserver) {
    try { new ResizeObserver(fitCanvas).observe(wrap); return; } catch (e) {}
  }
  window.addEventListener("resize", fitCanvas);
  var lastW = -1, lastH = -1;
  setInterval(function () {
    if (wrap.clientWidth !== lastW || wrap.clientHeight !== lastH) {
      lastW = wrap.clientWidth; lastH = wrap.clientHeight; fitCanvas();
    }
  }, 400);
}

function target() {
  var cw = view.w, ch = view.h;
  var dw = Math.max(1, state.docW), dh = Math.max(1, state.docH);
  var scale = Math.min(cw / dw, ch / dh);
  var tw = dw * scale, th = dh * scale;
  return { x: (cw - tw) / 2, y: (ch - th) / 2, w: tw, h: th, s: scale };
}

function toDoc(px, py) {
  var tg = target();
  if (tg.s <= 0) return [0, 0];
  return [(px - tg.x) / tg.s, (py - tg.y) / tg.s];
}

function draw() {
  ctx.fillStyle = "#3c3c3c";
  ctx.fillRect(0, 0, view.w, view.h);
  var tg = target();
  if (state.img) ctx.drawImage(state.img, tg.x, tg.y, tg.w, tg.h);
  ctx.font = "bold 12px Segoe UI, sans-serif";
  ctx.textBaseline = "top";
  for (var k = 0; k < state.boxes.length; k++) {
    var b = state.boxes[k];
    var rx = tg.x + b.x * tg.s, ry = tg.y + b.y * tg.s;
    var rw = b.w * tg.s, rh = b.h * tg.s;
    var col = COLOR[b.kind] || COLOR.bubble;
    ctx.lineWidth = (k === state.current) ? 3 : 2;
    ctx.strokeStyle = col;
    ctx.strokeRect(rx, ry, rw, rh);
    // badge: reading-order number once set, else the class letter (B/S)
    var label = b.order ? String(b.order) : (b.kind === "sfx" ? "S" : "B");
    var bw = Math.max(18, 8 + 8 * label.length);
    ctx.fillStyle = col;
    ctx.fillRect(rx, ry, bw, 16);
    ctx.fillStyle = "#fff";
    ctx.fillText(label, rx + 4, ry + 2);
    if (state.editMode) {
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = "#1e1e1e";
      ctx.lineWidth = 1;
      var cs = [[rx, ry], [rx + rw, ry], [rx, ry + rh], [rx + rw, ry + rh]];
      for (var c = 0; c < 4; c++) {
        ctx.fillRect(cs[c][0] - 3, cs[c][1] - 3, 6, 6);
        ctx.strokeRect(cs[c][0] - 3, cs[c][1] - 3, 6, 6);
      }
    }
  }
  var r = rectOf(state.drag);
  if (r) {
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = "#3cc85a";
    ctx.lineWidth = 2;
    ctx.strokeRect(tg.x + r[0] * tg.s, tg.y + r[1] * tg.s, r[2] * tg.s, r[3] * tg.s);
    ctx.setLineDash([]);
  }
}

function norm(ax, ay, bx, by) {
  return [Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay)];
}
function rectOf(d) {
  if (!d) return null;
  if (d.mode === "new") return norm(d.x0, d.y0, d.cx, d.cy);
  if (d.mode === "move") return [d.bx + (d.cx - d.px), d.by + (d.cy - d.py), d.bw, d.bh];
  return norm(d.fx, d.fy, d.cx, d.cy);
}

function hit(px, py) {
  var d = toDoc(px, py), x = d[0], y = d[1], best = -1, bestA = null;
  for (var k = 0; k < state.boxes.length; k++) {
    var b = state.boxes[k];
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      var a = b.w * b.h;
      if (bestA === null || a < bestA) { best = k; bestA = a; }
    }
  }
  return best;
}

function handleAt(px, py) {
  var tg = target(), H = 9, best = null, bestA = null;
  for (var k = 0; k < state.boxes.length; k++) {
    var b = state.boxes[k];
    var x0 = tg.x + b.x * tg.s, y0 = tg.y + b.y * tg.s;
    var x1 = x0 + b.w * tg.s, y1 = y0 + b.h * tg.s;
    var corners = { nw: [x0, y0], ne: [x1, y0], sw: [x0, y1], se: [x1, y1] };
    for (var name in corners) {
      if (Math.abs(px - corners[name][0]) <= H && Math.abs(py - corners[name][1]) <= H)
        return [k, name];
    }
    if (px >= x0 && px <= x1 && py >= y0 && py <= y1) {
      var a = b.w * b.h;
      if (bestA === null || a < bestA) { best = [k, "move"]; bestA = a; }
    }
  }
  return best;
}

function localPos(ev) {
  var r = cv.getBoundingClientRect();
  return [ev.clientX - r.left, ev.clientY - r.top];
}

cv.addEventListener("contextmenu", function (ev) { ev.preventDefault(); });

cv.addEventListener("mousedown", function (ev) {
  var p = localPos(ev);
  if (ev.button === 2) {                       // right-click deletes
    var idx = hit(p[0], p[1]);
    if (idx >= 0) { state.boxes.splice(idx, 1); state.current = Math.min(state.current, state.boxes.length - 1); refresh(); }
    return;
  }
  if (ev.button !== 0) return;
  if (state.editMode) { beginEdit(p); return; }
  var h = hit(p[0], p[1]);
  if (h < 0) return;
  if (state.orderMode) {                 // stamp the next reading-order number
    state.boxes[h].order = state.orderCounter++;
    state.current = h;
    refresh();
    return;
  }
  selectBox(h);
});

cv.addEventListener("mousemove", function (ev) {
  if (!state.editMode || !state.drag) return;
  var d = toDoc.apply(null, localPos(ev));
  state.drag.cx = d[0]; state.drag.cy = d[1];
  draw();
});

window.addEventListener("mouseup", function () {
  if (!state.editMode || !state.drag) return;
  var d = state.drag; state.drag = null;
  var r = rectOf(d);
  draw();
  if (!r) return;
  var x = r[0], y = r[1], w = r[2], h = r[3];
  if (w < 8 || h < 8) return;
  x = Math.max(0, Math.min(x, state.docW - 1));
  y = Math.max(0, Math.min(y, state.docH - 1));
  w = Math.min(w, state.docW - x);
  h = Math.min(h, state.docH - y);
  if (d.mode === "new") {
    state.boxes.push({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), kind: state.newKind, order: 0 });
    state.current = state.boxes.length - 1;
  } else {
    var b = state.boxes[d.idx];
    if (b) { b.x = Math.round(x); b.y = Math.round(y); b.w = Math.round(w); b.h = Math.round(h); state.current = d.idx; }
  }
  refresh();
});

function beginEdit(p) {
  var d = toDoc(p[0], p[1]);
  var h = handleAt(p[0], p[1]);
  if (!h) {
    state.drag = { mode: "new", x0: d[0], y0: d[1], cx: d[0], cy: d[1] };
  } else if (h[1] === "move") {
    var b = state.boxes[h[0]];
    state.drag = { mode: "move", idx: h[0], bx: b.x, by: b.y, bw: b.w, bh: b.h, px: d[0], py: d[1], cx: d[0], cy: d[1] };
  } else {
    var idx = h[0], corner = h[1], b2 = state.boxes[idx];
    var fx = (corner === "nw" || corner === "sw") ? b2.x + b2.w : b2.x;
    var fy = (corner === "nw" || corner === "ne") ? b2.y + b2.h : b2.y;
    state.drag = { mode: "resize", idx: idx, fx: fx, fy: fy, cx: d[0], cy: d[1] };
  }
  draw();
}

function selectBox(idx) {
  state.current = idx;
  var b = state.boxes[idx];
  if (b) { state.newKind = b.kind; setKindButtons(b.kind); }
  refresh();
}

// -------------------------------------------------------------- state ui
function refresh() {
  draw();
  var b = 0, s = 0;
  for (var i = 0; i < state.boxes.length; i++) (state.boxes[i].kind === "sfx" ? s++ : b++);
  $("counts").textContent = t("counts", { b: b, s: s });
}

function setKindButtons(kind) {
  $("bubbleBtn").classList.toggle("on", kind !== "sfx");
  $("sfxBtn").classList.toggle("on", kind === "sfx");
}

function setKind(kind) {
  state.newKind = kind;
  setKindButtons(kind);
  if (state.current >= 0 && state.current < state.boxes.length) {
    state.boxes[state.current].kind = kind;
    refresh();
  }
}

function setFolderLabel() {
  $("folderLbl").textContent = state.folder ? t("folder", { path: state.folder }) : t("folder_none");
}

// -------------------------------------------------------------- actions
function grabPage() {
  host("bt_pageInfo()", function (res) {
    var parts = res.split("|");
    if (parts[0] !== "ok") { status(t("no_doc"), true); return; }
    var w = parseInt(parts[1], 10), h = parseInt(parts[2], 10);
    var name = (parts[3] || "page").replace(/\.[^.]+$/, "");
    state.pageName = name.replace(/[^A-Za-z0-9_-]/g, "_") || "page";
    if (!os || !fs) { status(t("no_node"), true); return; }
    var tmp = (os.tmpdir() + "/bubblr_page_" + Date.now() + ".png");
    var tmpFwd = tmp.replace(/\\/g, "/");
    host("bt_exportPage(" + JSON.stringify(tmpFwd) + ")", function (r2) {
      if (r2.indexOf("ok") !== 0) { status(t("grab_fail", { msg: r2 }), true); return; }
      try {
        var buf = fs.readFileSync(tmp);
        var img = new Image();
        img.onload = function () {
          state.img = img; state.docW = w; state.docH = h; state.tempPng = tmp;
          draw();
          status(t("grabbed", { w: w, h: h }));
        };
        img.onerror = function () { status(t("grab_fail", { msg: "image decode" }), true); };
        img.src = "data:image/png;base64," + buf.toString("base64");
      } catch (e) { status(t("grab_fail", { msg: e }), true); }
    });
  });
}

function addFromSelection() {
  if (!state.img) { status(t("no_page"), true); return; }
  host("bt_selectionBounds()", function (res) {
    var parts = res.split("|");
    if (parts[0] !== "ok") { status(t("no_sel"), true); return; }
    var x = Math.max(0, Math.min(parseInt(parts[1], 10), state.docW - 1));
    var y = Math.max(0, Math.min(parseInt(parts[2], 10), state.docH - 1));
    var w = Math.min(parseInt(parts[3], 10), state.docW - x);
    var h = Math.min(parseInt(parts[4], 10), state.docH - y);
    if (w <= 0 || h <= 0) { status(t("no_sel"), true); return; }
    state.boxes.push({ x: x, y: y, w: w, h: h, kind: state.newKind, order: 0 });
    state.current = state.boxes.length - 1;
    refresh();
    status(t("added"));
  });
}

function chooseFolder() {
  host("bt_chooseFolder()", function (res) {
    if (!res) return;
    state.folder = res;
    localStorage.setItem("bt_folder", res);
    setFolderLabel();
  });
}

// Recursive mkdir that works on the older Node bundled with CEP 9 (no reliance
// on the fs.mkdirSync {recursive:true} option, added only in newer Node).
function mkdirp(dir) {
  if (!dir || fs.existsSync(dir)) return;
  var parent = path.dirname(dir);
  if (parent && parent !== dir) mkdirp(parent);
  try { fs.mkdirSync(dir); } catch (e) { if (!fs.existsSync(dir)) throw e; }
}

function clamp01(v) { return Math.min(1, Math.max(0, v)); }
function yoloLabel(boxes, w, h) {
  var out = [];
  for (var i = 0; i < boxes.length; i++) {
    var b = boxes[i], cls = KIND_CLASS[b.kind] || 0;
    var cx = clamp01((b.x + b.w / 2) / w), cy = clamp01((b.y + b.h / 2) / h);
    var ww = clamp01(b.w / w), hh = clamp01(b.h / h);
    out.push(cls + " " + cx.toFixed(6) + " " + cy.toFixed(6) + " " + ww.toFixed(6) + " " + hh.toFixed(6));
  }
  return out.length ? out.join("\n") + "\n" : "";
}

// Reading-order sidecar: boxes sorted by their order number (unset ones last,
// keeping their existing sequence) so the AI can learn the reading sequence.
function orderData(boxes, w, h) {
  var idx = [];
  for (var i = 0; i < boxes.length; i++) idx.push([i, boxes[i]]);
  idx.sort(function (a, b) {
    var oa = a[1].order || 1e9, ob = b[1].order || 1e9;
    return oa !== ob ? oa - ob : a[0] - b[0];
  });
  var out = [];
  for (var s = 0; s < idx.length; s++) {
    var b = idx[s][1], kind = b.kind || "bubble";
    out.push({
      order: s + 1, set: !!b.order, kind: kind, "class": KIND_CLASS[kind] || 0,
      x: b.x, y: b.y, w: b.w, h: b.h,
      cx: (b.x + b.w / 2) / w, cy: (b.y + b.h / 2) / h,
      nw: b.w / w, nh: b.h / h
    });
  }
  return { width: w, height: h, boxes: out };
}

// Rank all boxes into a reading order automatically: group into rows (top to
// bottom), then within a row right-to-left for manga (rtl) or left-to-right.
function autoOrder(boxes, rtl) {
  var n = boxes.length;
  if (!n) return;
  var byY = boxes.map(function (b, i) { return i; }).sort(function (a, b) {
    return (boxes[a].y + boxes[a].h / 2) - (boxes[b].y + boxes[b].h / 2);
  });
  var hs = boxes.map(function (b) { return b.h; }).sort(function (a, b) { return a - b; });
  var band = Math.max(1, hs[n >> 1] * 0.6);
  var rows = [];
  for (var k = 0; k < byY.length; k++) {
    var i = byY[k], cy = boxes[i].y + boxes[i].h / 2;
    if (rows.length && cy - rows[rows.length - 1].anchor <= band) {
      rows[rows.length - 1].items.push(i);
    } else {
      rows.push({ anchor: cy, items: [i] });
    }
  }
  var rank = 1;
  for (var r = 0; r < rows.length; r++) {
    rows[r].items.sort(function (a, b) {
      var d = (boxes[a].x + boxes[a].w / 2) - (boxes[b].x + boxes[b].w / 2);
      return rtl ? -d : d;
    });
    for (var m = 0; m < rows[r].items.length; m++) boxes[rows[r].items[m]].order = rank++;
  }
}

function previewPng() {
  var oc = document.createElement("canvas");
  oc.width = state.docW; oc.height = state.docH;
  var octx = oc.getContext("2d");
  if (state.img) octx.drawImage(state.img, 0, 0, state.docW, state.docH);
  var lw = Math.max(2, Math.round(state.docW / 400));
  octx.lineWidth = lw;
  for (var i = 0; i < state.boxes.length; i++) {
    var b = state.boxes[i];
    octx.strokeStyle = COLOR[b.kind] || COLOR.bubble;
    octx.strokeRect(b.x, b.y, b.w, b.h);
  }
  return oc.toDataURL("image/png");
}

function doExport() {
  if (!state.img) { status(t("no_page"), true); return; }
  if (!state.boxes.length) { status(t("no_boxes"), true); return; }
  if (!state.folder) { status(t("no_folder"), true); return; }
  if (!fs || !path) { status(t("no_node"), true); return; }
  try {
    var stem = state.pageName + "_" + Math.floor(Date.now() / 1000);
    var imagesDir = path.join(state.folder, "images", "train");
    var labelsDir = path.join(state.folder, "labels", "train");
    var previewDir = path.join(state.folder, "preview");
    var orderDir = path.join(state.folder, "order");
    mkdirp(imagesDir);
    mkdirp(labelsDir);
    mkdirp(orderDir);
    mkdirp(previewDir);
    fs.writeFileSync(path.join(imagesDir, stem + ".png"), fs.readFileSync(state.tempPng));
    fs.writeFileSync(path.join(labelsDir, stem + ".txt"),
      yoloLabel(state.boxes, state.docW, state.docH), "utf8");
    fs.writeFileSync(path.join(orderDir, stem + ".json"),
      JSON.stringify(orderData(state.boxes, state.docW, state.docH), null, 2), "utf8");
    try {
      var data = previewPng().split(",")[1];
      fs.writeFileSync(path.join(previewDir, stem + ".png"), Buffer.from(data, "base64"));
    } catch (e2) { /* preview is a nicety */ }
    status(t("exported", { name: stem + ".png", n: state.boxes.length }));
  } catch (e) {
    status(t("export_fail", { msg: e }), true);
  }
}

function boxesFile() {
  if (!state.folder || !path) return "";
  return path.join(state.folder, "boxes", state.pageName + ".json");
}
function saveBoxes() {
  if (!state.folder) { status(t("no_folder"), true); return; }
  if (!fs || !path) { status(t("no_node"), true); return; }
  try {
    mkdirp(path.join(state.folder, "boxes"));
    fs.writeFileSync(boxesFile(),
      JSON.stringify({ width: state.docW, height: state.docH, boxes: state.boxes }, null, 2), "utf8");
    status(t("saved", { n: state.boxes.length }));
  } catch (e) { status(t("load_fail", { msg: e }), true); }
}
function loadBoxes() {
  if (!state.folder) { status(t("no_folder"), true); return; }
  if (!fs) { status(t("no_node"), true); return; }
  try {
    var data = JSON.parse(fs.readFileSync(boxesFile(), "utf8"));
    var out = [];
    var arr = data.boxes || [];
    for (var i = 0; i < arr.length; i++) {
      var b = arr[i];
      out.push({ x: b.x | 0, y: b.y | 0, w: b.w | 0, h: b.h | 0, kind: b.kind === "sfx" ? "sfx" : "bubble", order: b.order | 0 });
    }
    state.boxes = out; state.current = -1;
    refresh();
    status(t("loaded", { n: out.length }));
  } catch (e) { status(t("load_fail", { msg: e }), true); }
}

// -------------------------------------------------------------- wiring
// "Set order" and "Draw/edit" both use clicks, so they are mutually exclusive.
function setOrderMode(on) {
  state.orderMode = !!on;
  $("orderBtn").classList.toggle("active", state.orderMode);
  if (state.orderMode) {
    state.editMode = false;
    $("editBtn").classList.remove("active");
    cv.style.cursor = "default";
    state.orderCounter = 1;
    for (var i = 0; i < state.boxes.length; i++) state.boxes[i].order = 0;
    refresh();
    status(t("order_hint"));
  }
}

function retranslate() {
  $("intro").textContent = t("intro");
  $("grabBtn").textContent = t("grab");
  $("addSelBtn").textContent = t("add_sel");
  $("editBtn").textContent = t("edit");
  $("orderBtn").textContent = t("set_order");
  $("autoOrderBtn").textContent = t("auto_order");
  $("rtlLbl").textContent = t("rtl");
  $("delBtn").textContent = t("delete");
  $("clearOrderBtn").textContent = t("clear_order");
  $("clearBtn").textContent = t("clear");
  $("kindLbl").textContent = t("kind");
  $("bubbleBtn").textContent = t("bubble");
  $("sfxBtn").textContent = t("sfx");
  $("relabelHint").textContent = t("relabel");
  $("saveBtn").textContent = t("save");
  $("loadBtn").textContent = t("load");
  $("folderBtn").textContent = t("choose");
  $("exportBtn").textContent = t("export");
  setFolderLabel();
  refresh();
}

function init() {
  $("title").textContent = "BubblR Trainer v" + VERSION;
  $("lang").value = state.lang;
  $("lang").addEventListener("change", function () {
    state.lang = $("lang").value;
    localStorage.setItem("bt_lang", state.lang);
    retranslate();
  });
  $("grabBtn").addEventListener("click", grabPage);
  $("addSelBtn").addEventListener("click", addFromSelection);
  $("editBtn").addEventListener("click", function () {
    state.editMode = !state.editMode;
    if (state.editMode) setOrderMode(false);
    $("editBtn").classList.toggle("active", state.editMode);
    cv.style.cursor = state.editMode ? "crosshair" : "default";
  });
  $("orderBtn").addEventListener("click", function () {
    setOrderMode(!state.orderMode);
  });
  $("autoOrderBtn").addEventListener("click", function () {
    if (!state.boxes.length) { status(t("no_boxes"), true); return; }
    autoOrder(state.boxes, $("rtlChk").checked);
    state.orderCounter = state.boxes.length + 1;
    refresh();
    status(t("ranked").replace("{n}", state.boxes.length));
  });
  $("delBtn").addEventListener("click", function () {
    if (state.current >= 0 && state.current < state.boxes.length) {
      state.boxes.splice(state.current, 1);
      state.current = Math.min(state.current, state.boxes.length - 1);
      refresh();
    }
  });
  $("clearOrderBtn").addEventListener("click", function () {
    for (var i = 0; i < state.boxes.length; i++) state.boxes[i].order = 0;
    state.orderCounter = 1;
    refresh();
    status(t("order_cleared"));
  });
  $("clearBtn").addEventListener("click", function () {
    state.boxes = []; state.current = -1; refresh();
  });
  $("bubbleBtn").addEventListener("click", function () { setKind("bubble"); });
  $("sfxBtn").addEventListener("click", function () { setKind("sfx"); });
  $("saveBtn").addEventListener("click", saveBoxes);
  $("loadBtn").addEventListener("click", loadBoxes);
  $("folderBtn").addEventListener("click", chooseFolder);
  $("exportBtn").addEventListener("click", doExport);

  startAutoFit();
  retranslate();
  setKindButtons("bubble");
  status(t("ready"));
  fitCanvas();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
