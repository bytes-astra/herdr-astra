// One file's content: what it says, the editor that shows it, and when it is coloured.
// The preview's own state (the copied images, the last image's name) lives here; the content itself is `st.view` (docs/adr/0022).
import { exec, readTextFile, theme, settings, shared, appHome } from "herdr";
import * as fs from "fs/promises";
import { Buffer } from "buffer";
import { EditorState } from "gpui-base";
import { openFile } from "./panel.js";
import { KEY, wrapLines } from "./store.js";
import { join } from "./file-listing.js";
import { PROBE, kindOf, languageOf, nameOf, readProblem, failedRead } from "./model.js";

// Herdr colors code on the UI thread, the whole file each time (~1.5 ms a KB), and a new editor starts at the top. Up to AUTO_MAX
// characters a file is colored when opened; over SYNC_MAX it shows plain first and is colored once left alone, never once scrolled.
// shortcut: it only moves the stall; drop it once the host colors off the UI thread.
export const SYNC_MAX = 16 * 1024, AUTO_MAX = 256 * 1024, IDLE = 300, SETTLED = 10000;
export const TEXT_MAX = 1024 * 1024, REMOTE_IMAGE = 512 * 1024;

// The view's code, wrapped as this page's Wrap choice says (store.js), which it notes: the editor takes it only when made.
// Colored if `color` and it has a language; else plain, for colorLater. Its old editor goes.
export const editorStyle = (t = theme(), font = settings().font_family) =>
  JSON.stringify([t.ansi5, t.ansi2, t.dim, t.ansi4, t.ansi3, t.ansi1, t.ansi6, font]);

export function preview(view, CACHE) {
  let lastImage = 0; // The host caches decoded images by path, even after the copied file is deleted.
  const cached = new Set(); // the copied images this page made, to delete when it closes.

  // Selects the preview using memory only: safe during a draw, even when the file has never been read.
  function show(st, rel, tab) {
    const kept = st.previews.get(rel);
    st.file = rel; st.fileBorn = tab?.born; st.folder = null; st.trail = null;
    st.view = kept && kept.born === tab?.born ? kept.view : { loading: true };
  }

  function open(st, rel, cx) {
    st.flushReset?.();
    openFile(rel);
    // Opened here: what the panel shows now is this, not a pick to answer.
    const tab = view.activeTab(st.id);
    st.seen = view.tabKey(tab); st.pick = null;
    show(st, rel, tab);
    view.changed(st);
    cx.notify();
    return loadPreview(st, rel, cx);
  }

  // Use the selected preview or read it; `again` checks for changes without replacing identical text.
  function loadPreview(st, rel, cx, again = false) {
    const pending = view.fresh(st, "file"), id = `file:${rel}`, born = st.fileBorn, abs = join(st.root, rel), kind = kindOf(rel);
    // A close or tab switch can reach the panel before Files syncs. Polling still reads for the instance Files was showing.
    const fresh = () => {
      if (!pending() || st.file !== rel) return false;
      const tab = view.activeTab(st.id);
      return tab?.id === id && tab.born === born && !tab.folder;
    };
    if (!fresh()) return;
    if (!again && kind !== "image" && !st.view.loading) {
      if (st.view.text !== undefined && !st.view.code && (kind === "text" || shared(KEY.markdown) === "code")) {
        editor(st.view, rel, fits(st.view)); cx.notify();
      }
      // Plain, picked again: colored now, as it's opened.
      else if (st.view.code && st.view.lang && !st.view.colored && fits(st.view)) {
        st.view.scrolled = false; editor(st.view, rel, true); cx.notify();
      }
      keepPreview(st, rel, st.view); return;
    }
    return cx.spawn(async (cx) => {
      if (!fresh()) return;
      const content = await read(st, abs, rel, kind, fresh).catch(() => ({ problem: "This file can't be read." }));
      if (content?.problem) content.failed = failedRead(content.problem);
      if (!content) return;
      if (!fresh()) { release(content); return; }
      const old = st.view;
      if (again && old && (content.text !== undefined ? content.text === old.text : content.problem && content.problem === old.problem)) return;
      if (old?.image && old.image !== content.image) uncache(old.image);
      // Asked to color, or scrolled while plain: still so for its new text, until it's opened again.
      content.force = again && old?.force; content.scrolled = again && old?.scrolled;
      if (content.text !== undefined && (kind === "text" || shared(KEY.markdown) === "code")) editor(content, rel, (!old?.code || small(content)) && fits(content));
      if (old?.code) old.code.release();
      st.view = content; keepPreview(st, rel, content);
      // Rewritten: colored again only once it holds, so an agent writing it stalls the window once, not every read.
      if (again && wantsColor(content)) colorLater(st, content, SETTLED, cx);
      cx.notify();
    });
  }

  function release(content) { content?.code?.release(); if (content?.image) uncache(content.image); }

  function keepPreview(st, rel, content) {
    st.previews.delete(rel); st.previews.set(rel, { born: st.fileBorn, view: content });
    for (const [path, kept] of [...st.previews].slice(0, -3)) { release(kept.view); st.previews.delete(path); }
  }

  /** @returns {Promise<any>} */
  async function read(st, abs, rel, kind, fresh) {
    let size = null;
    if (st.on) {
      const p = await exec("sh", ["-c", PROBE, "probe", abs], { on: st.on });
      if (!fresh()) return null;
      if (p.code !== 0) return { problem: "This file can't be read." };
      const [bytes, nuls] = p.stdout.trim().split(" ").map(Number);
      size = bytes;
      if (kind !== "image" && bytes > TEXT_MAX) return { problem: "This file is larger than 1 MB, too large to preview." };
      if (kind !== "image" && nuls > 0) return { problem: "This is a binary file, so there's no text to show." };
    }
    if (kind === "image") {
      if (st.on && size > REMOTE_IMAGE) return { problem: `This image is larger than 512 KB, too large to bring over from ${st.on}.` };
      lastImage = Math.max(Date.now(), lastImage + 1);
      const name = `${CACHE}/${lastImage}-${nameOf(rel).replace(/[^\w.-]/g, "_")}`, dest = `${appHome()}/${name}`;
      await fs.mkdir(`${appHome()}/${CACHE}`, { recursive: true }).catch(() => null);
      if (!fresh()) return null;
      if (st.on) {
        const r = await exec("sh", ["-c", 'base64 < "$1"', "image", abs], { on: st.on, timeout: 60000 });
        if (!fresh()) return null;
        if (r.code !== 0) return { problem: "This image can't be read." };
        await fs.writeFile(dest, Buffer.from(r.stdout.replace(/\s+/g, ""), "base64"));
      } else {
        const r = await exec("cp", [abs, dest]);
        if (r.code !== 0) return { problem: "This image can't be read." };
      }
      if (!fresh()) { await fs.unlink(dest).catch(() => null); return null; }
      cached.add(name);
      return { image: name };
    }
    let text;
    try { text = await readTextFile(abs, { on: st.on }); }
    catch (e) { return { problem: readProblem(e) }; }
    if (text === null) return { problem: "This file isn't there anymore." };
    if (st.on && text.includes("\uFFFD")) return { problem: "This file isn't UTF-8 text, so there's nothing to show." };
    return { text };
  }

  function uncache(name) {
    cached.delete(name);
    fs.unlink(`${appHome()}/${name}`).catch(() => null);
  }

  function editor(content, rel, color) {
    const t = theme(), old = content.code, font = /** @type {string} */ (settings().font_family);
    content.wrap = wrapLines(); content.lang = languageOf(nameOf(rel));
    content.colored = Boolean(content.lang) && color;
    content.style = editorStyle(t, font);
    content.code = EditorState.new({ language: content.colored ? content.lang : undefined, value: content.text, readonly: true, soft_wrap: content.wrap, font_family: font, font_size: 12,
      syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 } });
    old?.release();
  }

  function fits(v) { return Boolean(v.force || v.text.length <= AUTO_MAX); }
  // Colored at once even where plain would do: a few ms.
  function small(v) { return v.text.length <= SYNC_MAX; }
  // Plain code to color once left alone: not once scrolled, as the colored editor would start at the top.
  function wantsColor(v) { return Boolean(v?.code && v.lang && !v.colored && !v.scrolled && fits(v)); }

  // Colored `ms` after the last call, if it's still what shows; else render asks again once it does.
  function colorLater(st, content, ms, cx) {
    const stamp = content.stamp = (content.stamp ?? 0) + 1;
    content.waiting = true;
    cx.timer.after(ms, (cx) => {
      if (content.stamp !== stamp) return;
      content.waiting = false;
      if (st.view !== content || view.current() !== st || !view.shown() || !wantsColor(content) || content.wrap !== wrapLines()) return cx.notify();
      editor(content, st.file, true);
      cx.notify();
    });
  }

  return { show, open, loadPreview, release, keepPreview, read, uncache, editor, fits, small, wantsColor, colorLater, cached, CACHE, IDLE };
}
