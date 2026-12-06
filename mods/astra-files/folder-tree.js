// The tree's shape: which folders are open, which row is picked, and how far down to the row in view.
// What is open is `st.expanded`, what is picked is `st.selected`, where it is is `st.focus` (docs/adr/0022).
import { treeRows, treeIndex, pathEntries, sortEntries, revealRow } from "./file-tree.js";
import { folderEntries, ancestors, ticket, EXPAND_MAX } from "./model.js";
import { join } from "./file-listing.js";

export function folderTree(view) {
  function toggle(st, path, cx) {
    view.supersedeReveal(st);
    ticket(st, "expand"); st.expanding = false; st.expandAll = false;
    const row = rows(st).find(r => r.path === path), top = row?.top ?? path;
    const chain = [...new Set([top, ...ancestors(path).filter(p => p.startsWith(`${top}/`)), path])];
    if (st.query.trim()) {
      st.searchClosed ??= new Set();
      if (row?.open) st.searchClosed.add(top); else for (const p of chain) st.searchClosed.delete(p);
      view.changed(st); cx.notify(); return;
    }
    if (st.expanded.has(path)) for (const p of chain) st.expanded.delete(p);
    else {
      for (const p of chain) st.expanded.add(p);
      // A folder holding just a folder opens with it, as the tree shows them as one row.
      const go = view.fresh(st, "expand");
      cx.spawn(async (cx) => {
        for (let p = path, kids; p && go(); p = kids?.length === 1 && kids[0].dir ? join(p, kids[0].name) : null) {
          await view.listing.list(st, p);
          if (!go()) return;
          kids = st.entries.get(p);
          if (kids?.length === 1 && kids[0].dir) st.expanded.add(join(p, kids[0].name));
        }
        if (!go()) return;
        view.changed(st);
        cx.notify();
      });
    }
    view.changed(st);
    cx.notify();
  }

  // Opens the folders down to `path` (a file's, or a folder lit until the next click) and brings its row into view; `focus`,
  // the person went there from the tree or the breadcrumbs, so the tree takes the keyboard.
  function reveal(st, path, cx, focus = false) {
    const parents = ancestors(path), latest = select(st, path || null);
    st.focus = path || null;
    view.changed(st);
    const visible = view.going(st), tab = view.tabKey(view.activeTab(st.id));
    // The tab can change before Files is drawn again. The ticket also covers moves within the same tab.
    const go = () => latest() && visible() && view.tabKey(view.activeTab(st.id)) === tab;
    cx.spawn(async (cx) => {
      for (const p of parents) {
        if (!go()) return;
        if (!st.entries.has(p)) await view.listing.list(st, p);
      }
      if (!go()) return;
      for (const p of parents) st.expanded.add(p);
      view.changed(st);
      const id = `astra-files-tree-${st.id}`;
      if (path) revealRow(view, id, path); else view.scrollTop = { ...view.scrollTop, [id]: 0 };
      if (focus) view.treeHandle.focus();
      cx.notify();
    });
    cx.notify();
  }

  function rows(st) {
    if (st.rows) return st.rows;
    let next;
    const results = view.found(st)?.results;
    if (results) {
      const kids = pathEntries(results);
      next = treeRows(p => sortEntries(kids.get(p) ?? []), p => !st.searchClosed?.has(p), true);
    }
    else next = treeRows(folderEntries(st), p => st.expanded.has(p), true);
    st.index = treeIndex(next);
    return st.rows = next;
  }

  function select(st, path) { st.selected = path; return view.supersedeReveal(st); }

  // Collapse all while any folder is open; else open every folder, Git-ignored ones aside, EXPAND_MAX at most.
  function allExpanded(st) { rows(st); return Boolean(st.expandAll || st.index.allExpanded); }

  function foldAll(st, cx) {
    view.supersedeReveal(st);
    const collapse = allExpanded(st);
    st.expandAll = !collapse;
    const go = view.fresh(st, "expand"); // Collapse invalidates the in-flight expansion before any awaited read can reopen a folder.
    st.expanding = !collapse;
    const results = view.found(st)?.results;
    if (results) { st.expanding = false; st.searchClosed = collapse ? new Set([...pathEntries(results).keys()].filter(Boolean)) : new Set(); view.changed(st); cx.notify(); return; }
    if (collapse) { st.expanded.clear(); view.changed(st); cx.notify(); return; }
    cx.notify();
    cx.spawn(async (cx) => {
      const queue = [""];
      for (let n = 0; queue.length && n < EXPAND_MAX && go();) {
        const batch = queue.splice(0, Math.min(4, EXPAND_MAX - n));
        n += batch.length;
        await Promise.all(batch.map(async rel => {
          if (!go()) return;
          if (!st.entries.has(rel)) await view.listing.list(st, rel);
          if (!go()) return;
          if (rel) st.expanded.add(rel);
          for (const e of st.entries.get(rel) ?? []) if (e.dir && !st.ignored.has(join(rel, e.name))) queue.push(join(rel, e.name));
        }));
      }
      if (!go()) return;
      st.expanding = false;
      view.changed(st);
      cx.notify();
    });
  }

  return { toggle, reveal, rows, select, allExpanded, foldAll };
}
