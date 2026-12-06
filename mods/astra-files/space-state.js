// A space's state in the Files page: made the first time, made again when its root moves, and let go of when the space goes.
// The state is one record, read and written by every part of the page (docs/adr/0022): this module owns its lifetime, not its fields.
import { spaces, panes, home } from "herdr";
import { filesRoot } from "./model.js";
import { spaceFolder } from "./terminal-context.js";
import { resetFilesTabs } from "./panel.js";
import { closeMenus } from "./menus.js";

const FULL = 3; // the spaces last shown that keep all they read; older ones keep their file, open folders and search

export function spaceState(view) {
  function blank(sp, root = sp.folder) {
    return { id: sp.id, root, on: sp.machine ?? null, git: undefined, entries: new Map(), expanded: new Set(), ignored: new Set(),
      version: 0, file: null, folder: null, trail: null, view: null, previews: new Map(), selected: null, focus: null, query: "", found: null, paths: null, loading: new Set(), errors: new Map() };
  }

  // A space's state, made the first time and made again when its root moves; the latest one last. The FULL last keep all
  // they read; older ones only how they were being read, and read again when back.
  function stateFor(sp, ps = panes(), cx = null, drawing = false) {
    let st = view.states.get(sp.id);
    const on = sp.machine ?? null, nextRoot = filesRoot(sp, st?.root ?? null, spaceFolder(sp, ps), home());
    const moved = Boolean(st && (st.root !== nextRoot || st.on !== on));
    if (!st || moved) {
      if (st) drop(st);
      st = blank(sp, nextRoot);
      if (moved) resetSpace(sp, st, cx, drawing);
    }
    else if ([...view.states.keys()].at(-1) === sp.id) return st;
    view.states.delete(sp.id);
    view.states.set(sp.id, st);
    for (const old of [...view.states.values()].slice(0, -FULL)) view.states.set(old.id, slim(old));
    return st;
  }

  // Root moved for `sp`: clear tree scroll/reveal state, drop stale file/folder tabs, close menus and clear search.
  // When called during render(), defer host writes (setShared, InputState.set_value) to the next tick and suppress stale tabs on this frame.
  function resetSpace(sp, st, cx, drawing) {
    const treeId = `astra-files-tree-${sp.id}`;
    delete view.treeReveal[treeId];
    if (view.scrollTop && treeId in view.scrollTop) {
      const next = { ...view.scrollTop };
      delete next[treeId];
      view.scrollTop = next;
    }
    const finish = () => {
      st.flushReset = null;
      resetFilesTabs(sp.id);
      closeMenus();
      if (spaces().some(s => s.active && s.id === sp.id) && view.search.value() !== st.query) view.search.set_value(st.query);
    };
    if (drawing && cx) {
      st.flushReset = finish;
      cx.timer.after(0, (cx) => {
        if (view.states.get(sp.id) !== st || !st.flushReset) return;
        st.flushReset();
        cx.notify();
      });
    } else {
      finish();
      if (!drawing && cx) cx.notify();
    }
  }

  // What `st` read let go, for whatever still holds it too (a read under way): its editor, image and lists.
  function drop(st) {
    for (const v of new Set([st.view, ...[...st.previews.values()].map(p => p.view)])) view.releasePreview(v);
    st.previews.clear();
    Object.assign(st, { view: null, entries: new Map(), ignored: new Set(), rows: null, index: null, paths: null, lower: null, last: null, found: null });
  }

  // A space let go of, keeping its file, open folders and search's words.
  function slim(st) {
    drop(st);
    return Object.assign(blank({ id: st.id, folder: st.root, machine: st.on }, st.root), { file: st.file, folder: st.folder, trail: st.trail, fileBorn: st.fileBorn, seen: st.seen, expanded: new Set(st.expanded), selected: st.selected, focus: st.focus, query: st.query });
  }

  return { blank, stateFor, resetSpace, drop, slim };
}
