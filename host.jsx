/*
 * host.jsx - ExtendScript side of BubblR Trainer. Runs INSIDE Photoshop
 * (PS 2019+) and is called from the panel via CSInterface.evalScript.
 *
 * ExtendScript is ES3: no let/const/arrow/JSON. These functions only touch
 * Photoshop; all the annotation logic lives in the panel (main.js). Results
 * are returned as simple "ok|a|b|..." strings and split in the panel.
 */

// Active document size in pixels + base name: "ok|w|h|name" or "err|msg".
function bt_pageInfo() {
    try {
        if (!app.documents.length) return "err|no document open";
        var d = app.activeDocument;
        var old = app.preferences.rulerUnits;
        app.preferences.rulerUnits = Units.PIXELS;
        var w = parseInt(d.width, 10);
        var h = parseInt(d.height, 10);
        app.preferences.rulerUnits = old;
        var name = "";
        try { name = d.name; } catch (e) { name = "page"; }
        return "ok|" + w + "|" + h + "|" + name;
    } catch (e) {
        return "err|" + e;
    }
}

// Save a flattened PNG copy of the active document to pngPath (does NOT change
// the open document). Returns "ok" or "err|msg".
function bt_exportPage(pngPath) {
    try {
        if (!app.documents.length) return "err|no document open";
        var d = app.activeDocument;
        var f = new File(pngPath);
        var opt = new PNGSaveOptions();
        opt.interlaced = false;
        d.saveAs(f, opt, true, Extension.LOWERCASE);   // true = save a copy
        return "ok";
    } catch (e) {
        return "err|" + e;
    }
}

// Current selection's bounding box in pixels: "ok|x|y|w|h" or "none".
function bt_selectionBounds() {
    try {
        if (!app.documents.length) return "none";
        var d = app.activeDocument;
        var old = app.preferences.rulerUnits;
        app.preferences.rulerUnits = Units.PIXELS;
        var b = null;
        try { b = d.selection.bounds; } catch (e) { b = null; }
        app.preferences.rulerUnits = old;
        if (!b) return "none";
        var left = parseInt(b[0], 10), top = parseInt(b[1], 10);
        var right = parseInt(b[2], 10), bottom = parseInt(b[3], 10);
        var w = right - left, h = bottom - top;
        if (w <= 0 || h <= 0) return "none";
        return "ok|" + left + "|" + top + "|" + w + "|" + h;
    } catch (e) {
        return "none";
    }
}

// Folder picker; returns the chosen folder path or "" if cancelled.
function bt_chooseFolder() {
    try {
        var f = Folder.selectDialog("Choose the dataset folder");
        if (f) return f.fsName;
        return "";
    } catch (e) {
        return "";
    }
}
