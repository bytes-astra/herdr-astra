// The words in the search field: what they match, and what they matched last.
// The words themselves are `st.query`; what they found is `st.found` (docs/adr/0022).
import { exec } from "herdr";
import { REMOTE_SEARCH, REMOTE_MAX, terms, narrows, filterPaths, rankPaths, ticket } from "./model.js";

const RESULTS = 200;
const GIT = ["--no-optional-locks", "-c", "core.fsmonitor=false"]; // keep reads from updating the index or filesystem-monitor state

export function searching(view) {
  // Every term, case aside, ranked (model.js rankPaths): over the folder's whole list here, on the machine itself elsewhere. The words go in
  // with what they found (st.found), so results never show under another search's words; words not searched yet show as being searched.
  function find(st, query, cx, quiet = false) {
    query = query.slice(0, 256);
    setQuery(st, query);
    const words = terms(query), fresh = view.fresh(st, "search");
    if (!quiet) { view.changed(st); cx.notify(); }
    if (!words.length || !fresh()) return;
    return cx.spawn(async (cx) => {
      await cx.sleep(200);
      if (!fresh()) return;
      const done = (found) => {
        const next = { query, ...found };
        if (quiet && JSON.stringify(next) === JSON.stringify(st.found)) return;
        st.found = next; view.changed(st); cx.notify();
      };
      let found, more = false;
      if (st.on) {
        const r = await exec("sh", ["-c", REMOTE_SEARCH, "search", query], { cwd: st.root, on: st.on }).catch(() => null);
        if (!fresh()) return;
        if (!r || r.code !== 0) return done({ error: "Files can't be searched. Click to retry." });
        found = r.stdout.split("\n").filter(Boolean);
        more = found.length >= REMOTE_MAX;
      } else {
        if (!st.paths) {
          const r = st.git
            ? await exec("git", [...GIT, "ls-files", "-co", "--exclude-standard", "-z"], { cwd: st.root }).catch(() => null)
            : await exec("sh", ["-c", "find . -name .git -prune -o -type f -print | sed 's|^\\./||' | head -n 200000"], { cwd: st.root }).catch(() => null);
          if (!fresh()) return;
          if (!r || r.code !== 0) return done({ error: "Files can't be searched. Click to retry." });
          st.paths = r.stdout.split(st.git ? "\0" : "\n").filter(Boolean);
          st.lower = st.paths.map((p) => p.toLowerCase());
          st.last = null;
        }
        const from = narrows(query, st.last?.query) ? st.last.idx : null;
        const idx = await filterPaths(st.lower, words, from, () => cx.sleep(0), fresh);
        if (!idx) return;
        st.last = { query, idx };
        found = idx.map((i) => st.paths[i]);
      }
      const ranked = await rankPaths(found, words, RESULTS, () => cx.sleep(0));
      if (!fresh()) return;
      done({ results: ranked.map(path => ({ path })), total: found.length, more });
    });
  }

  function setQuery(st, query) {
    if (st.query === query) return;
    view.supersedeReveal(st); st.searchClosed = new Set(); ticket(st, "expand"); st.expanding = false; st.expandAll = false;
    st.query = query;
  }

  function clear(st) {
    setQuery(st, ""); st.found = null;
  }

  // Draw the model's words now. Updating the native field waits until after the draw and uses the latest space and query.
  function sync(st, cx) {
    if (view.search.value() === st.query || view.searchQueued) return;
    view.searchQueued = true;
    cx.timer.after(0, cx => {
      view.searchQueued = false;
      const current = view.inPanel() && view.current();
      if (!current || view.search.value() === current.query) return;
      view.search.set_value(current.query); cx.notify();
    });
  }

  function found(st) { return st.query.trim() && st.found?.query === st.query ? st.found : null; }

  return { find, setQuery, clear, sync, found };
}
