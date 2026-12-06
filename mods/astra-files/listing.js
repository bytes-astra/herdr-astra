// What a folder holds: listing it, and reading it again when it may have changed.
// The read gate (how many listings run at once) is this module's own state (docs/adr/0022).
import { exec, window } from "herdr";
import { LIST, join, parseListing } from "./file-listing.js";
import { IGNORED, ancestors, parseIgnored, markIgnored, kindOf } from "./model.js";

// Expand all opens at most this many folders, leaving closed the ones Git ignores in their own repository (a nested clone's too), as T3's.
// shortcut: a folder past it stays closed; list more in batches if a big repo wants it all.
export const EXPAND_MAX = 200;
const LOCAL_EVERY = 5000, REMOTE_EVERY = 10000, SLOWEST = 60000;
// Herdr runs each exec with two pipes and leaves a GUI app at launchd's 256 open files, so listing every folder Expand all opened
// at once fails with "Too many open files". Reads go READ_AT_ONCE at a time, across every space this copy reads.
const READ_AT_ONCE = 8;
let reading = 0;
const waiting = [];
const limited = async (fresh, read) => {
  while (reading >= READ_AT_ONCE) await new Promise((go) => waiting.push(go));
  if (!fresh()) { waiting.shift()?.(); return null; }
  reading++;
  try { return await read(); } finally { reading--; waiting.shift()?.(); }
};

export function listing(view) {
  // Whether what the folder's rows draw moved; `quiet`, a poll's, shows no loader.
  async function list(st, rel, quiet = false) {
    const fresh = view.fresh(st, `list:${rel}`), dir = join(st.root, rel);
    if (!fresh()) return false;
    if (!quiet) st.loading.add(rel);
    const drawn = () => JSON.stringify([st.entries.get(rel), st.errors.get(rel), st.entries.get(rel)?.map(e => st.ignored.has(join(rel, e.name)))]);
    const before = drawn();
    const inIgnored = [rel, ...ancestors(rel)].some((p) => p && st.ignored.has(p));
    const [r, ig] = await Promise.all([
      limited(fresh, () => exec("sh", ["-c", LIST, "files", dir], { on: st.on })).catch((e) => ({ code: 1, stdout: "", stderr: String(e?.message ?? e) })),
      // Asked in the folder itself, so Git answers for the repository it's in, a clone inside the space's folder too, as T3's;
      // in none, it says nothing is ignored.
      !inIgnored ? limited(fresh, () => exec("sh", ["-c", IGNORED, "files", dir, ""], { cwd: dir, on: st.on })).catch(() => null) : null,
    ]);
    if (!fresh()) return false;
    if (r.code !== 0) {
      // Why, for the folder's row to say on hover: what the shell or the host said.
      st.errors.set(rel, r.stderr?.trim() || `Listing it ended with code ${r.code}.`);
    } else {
      const entries = parseListing(r.stdout);
      st.entries.set(rel, entries);
      st.errors.delete(rel);
      if (ig) {
        markIgnored(st.ignored, rel, entries, new Set([...parseIgnored(ig.stdout)].map((name) => join(rel, name))));
      }
    }
    const moved = st.loading.delete(rel) || drawn() !== before;
    if (moved) view.changed(st);
    return moved;
  }

  function poll(cx) {
    const st = view.awake;
    if (!st || !window()?.active || st.git === undefined || st.expanding) return;
    const every = Math.min(SLOWEST, Math.max(st.on ? REMOTE_EVERY : LOCAL_EVERY, 10 * (st.took ?? 0)));
    if (Date.now() - (st.refreshed ?? 0) >= every) recheck(st, cx, false, true);
  }

  // One batch per space while it shows. A new visibility period can start fresh even when old execs have yet to finish.
  function recheck(st, cx, returning = false, quiet = false) {
    const go = view.going(st);
    if (!go() || st.refresh?.some(task => !task.is_done())) return;
    const readingPick = Boolean(st.pick); // The just-selected tab will load its own preview after the draw.
    const tasks = st.refresh = [], track = task => { if (task) tasks.push(task); };
    track(cx.spawn(async (cx) => {
      if (!go()) return;
      if (st.git === undefined) {
        const top = await exec("git", ["rev-parse", "--show-toplevel", "--show-prefix"], { cwd: st.root, on: st.on }).catch(() => null);
        if (!go()) return;
        const [dir, prefix] = top?.code === 0 ? top.stdout.split("\n") : [];
        st.git = dir ? { top: dir, prefix: prefix ?? "" } : null;
      }
      const began = Date.now();
      const shown = ["", ...st.expanded].filter(p => p === "" || ancestors(p).every(a => st.expanded.has(a)));
      const firstTree = !st.entries.has("") && !st.errors.has("");
      let moved = false;
      await Promise.all(shown.map(async p => {
        if (await list(st, p, quiet)) moved = true;
        // A restored tree can already show its first rows or its root error while children are still listing.
        if (p === "" && firstTree && shown.length > 1 && go()) cx.notify();
      }));
      if (!go()) return;
      st.refreshed = Date.now(); st.took = st.refreshed - began; st.paths = null;
      if (moved || !quiet) cx.notify();
      if (st.query) track(view.searching.find(st, st.query, cx, quiet));
      // Images are copied on selection. Returning also restores a preview that didn't finish or was evicted.
      if (!readingPick && st.file && (kindOf(st.file) !== "image" || returning && !st.view?.image)) track(view.preview.loadPreview(st, st.file, cx, true));
    }));
  }

  return { list, poll, recheck };
}
