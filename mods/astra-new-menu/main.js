// New: open a tab in a live space, reopen a bookmarked project, or start a space on a chosen machine.
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex, InputState, Input, Popup } from "gpui-base";
import { checking, exec, notify, theme, spaces, panes, machines, terminals, focused, layout, settings, run, closeOverlay, props, home, window, shared, setShared } from "herdr";
import { projectMark, placeOf } from "./project.js";
import { maskText } from "./mask.js";
import { dormantProjects, forgetProject } from "./projects.js";
import { newSpacePlan } from "./new-space.js";
import { step } from "./list.js";
import { keyOf, keyLabel, tip } from "./tip.js";
import { button, ghostButton } from "./button.js";
import { stopsInit, stop, focusRoot } from "./focus.js";
import { KEY, closedKey } from "./store.js";
import { keycap, footAction, paletteFooter } from "./palette.js";
import { recentSessions, sessionFolder, sessionPreview, resumeArgv, resumeProblem, deleteSession, sessionTimeline, SESSION_LABELS } from "./sessions.js";

// As T3's command item: 6 + a 20px title + a 16px line + 6.
const ROW = 48;
// Sessions Surface rows get a little more air top and bottom; the New popup keeps T3's 48.
const SURFACE_ROW = 56;
const HEAD = 28;
// The list's share of T3's 420 once its border, search, top inset and heading, bottom inset and footer are in; the popup hugs its content.
const LIST_MAX = 420 - 2 - 48 - 8 - 28 - 8 - 41;
const STATE = { ready: "Connected", loading: "Loading…", unavailable: "Unavailable" };
const RECENT_KEY = "r";
const SCOPES = { folder: "This folder", space: "This space", all: "All sessions" };
const SESSION_ICONS = { codex: "icons/codex.svg", claude: "icons/claude.svg", pi: "icons/pi.svg", omp: "icons/omp.svg", grok: "icons/grok.svg", opencode: "icons/opencode.svg" };

// A session's timeline: one 18px line a prompt, at most twenty of them.
const TL_LINE = 18, TL_SHOWN = 20;
const clockOf = (at) => { const d = new Date(at); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const tookOf = (ms) => ms === null || ms === undefined ? "" : ms < 1000 ? `${ms}ms` : ms < 60000 ? `${Math.round(ms / 1000)}s` : `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`;

// The last twenty prompts, then what was left out: the reader's own notes come last.
function timelineLines(entries) {
  const prompts = entries.filter((e) => e.role !== "note"), notes = entries.filter((e) => e.role === "note"), shown = prompts.slice(-TL_SHOWN);
  const lines = shown.map((e) => ({ at: e.at, role: e.role, ms: e.ms, note: null }));
  if (prompts.length > shown.length) lines.unshift({ at: null, role: "note", ms: null, note: `${prompts.length - shown.length} more` });
  for (const note of notes) lines.push({ at: null, role: "note", ms: null, note: note.text });
  return lines;
}

function sessionAge(updated) {
  const minutes = Math.floor((Date.now() / 1000 - updated) / 60);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / 1440)}d`;
}

function sessionIcon(agent, foreground) {
  const path = SESSION_ICONS[agent];
  return agent === "grok" || agent === "opencode"
    ? svg(path).size(16).text_color(foreground)
    : image(path).w(16).h(16);
}

// A folder is a project's name, so a shared screen says only that it is one.
const shownFolder = (folder) => (folder ? maskText(shortFolder(folder), "dir") : "");

function shortFolder(folder) {
  const h = home();
  if (!folder) return "";
  if (h && (folder === h || folder.startsWith(`${h}/`) || folder.startsWith(`${h}\\`))) return "~" + folder.slice(h.length);
  return folder;
}

// Batch-checks local folders via `sh` (`fs/promises` is sandboxed to manifest read roots and has no stat).
// Fails open (null) if `sh` cannot run so shell issues never block opening valid folders.
async function missingFolders(folders) {
  if (!folders.length) return new Set();
  try {
    const r = await exec("sh", ["-c", 'for d; do [ -d "$d" ] || printf "%s\\0" "$d"; done', "sh", ...folders]);
    if (r.code !== 0) return null;
    return new Set(r.stdout.split("\0").filter(Boolean));
  } catch {
    return null;
  }
}

export default class NewMenu extends View {
  init(_props, cx) {
    this.surface = Boolean(props()?.surface);
    this.scope = this.surface ? "space" : "all";
    stopsInit(this, cx, this.surface ? undefined : "modal");
    this.at = 0;
    this.hot = null;
    this.filter = "";
    this.missing = new Set();
    this.probed = new Set();
    this.choosing = false;
    this.closed = false;
    this.sessions = null;
    this.preview = null;
    this.hoverKey = null;
    this.hoverMessages = null;
    this.hoverBusy = false;
    this.confirmKey = null;
    this.busyKey = null;
    this.resumeFocus = cx.focus_handle();
    this.scrollTop = /** @type {Record<string, number>} */ ({});
    this.pointerY = /** @type {Record<string, number | undefined>} */ ({});
    this.picking = Boolean(props()?.pick); // choosing the machine for a new space; the sidebar's New space opens here
    const field = (placeholder) => {
      const input = InputState.new({ placeholder });
      input.on("change", (_e, cx) => { this.filter = input.value(); this.at = 0; cx.notify(); });
      input.on("submit", (_e, cx) => { const it = this.items()[this.at]; if (this.sessions && it?.session) { this.resumeSession(it.session, cx); return; } this.choose(it, cx); });
      return input;
    };
    this.spaceInput = field("Search spaces…");
    this.machineInput = field("Search machines…");
    this.sessionInput = field("Search sessions…");
    if (this.surface) {
      this.showSessions(cx, false);
      if (!checking()) cx.timer.every(500, cx => this.syncScope(cx));
      return;
    }
    (this.picking ? this.machineInput : this.spaceInput).focus();
    if (!this.picking && !checking()) this.probeFolders(cx);
  }

  // For the buttons that open this: see justClosed in focus.js. New space's and New tab in…'s apart, as each opens the other's step.
  close() {
    this.closed = true;
    if (!this.surface) setShared(closedKey("astra-new-menu", this.picking ? "pick" : undefined), Date.now());
  }

  probeFolders(cx) {
    if (checking()) return;
    const ps = panes(), all = spaces(), homeId = shared(KEY.home);
    const folders = [], seen = new Set();
    const add = (folder) => {
      if (!folder || seen.has(folder) || this.probed.has(folder)) return;
      seen.add(folder);
      folders.push(folder);
    };
    for (const s of all) if (s.id !== homeId && !s.machine) add(placeOf(s, ps));
    for (const p of dormantProjects(all, ps, homeId, shared(KEY.projects), machines())) if (!p.machine) add(p.folder);
    if (!folders.length) return;
    cx.spawn(async (cx) => {
      const gone = await missingFolders(folders);
      if (this.closed || !gone) return;
      let changed = false;
      for (const f of folders) {
        this.probed.add(f);
        if (gone.has(f)) { if (!this.missing.has(f)) { this.missing.add(f); changed = true; } }
        else if (this.missing.delete(f)) changed = true;
      }
      if (changed) cx.notify();
    });
  }

  // The current space first, then its machine's, so a machine's spaces stay together. `ps`: panes(), read once a draw.
  items(plan = undefined, ps = panes()) {
    const q = this.filter.toLowerCase();
    if (this.sessions) return this.sessions.items.filter(({ session }) => `${session.title} ${session.folder} ${session.agent} ${SESSION_LABELS[session.agent]}`.toLowerCase().includes(q));
    if (this.picking) return (plan ?? newSpacePlan()).candidates.map(({ machine, layout }) => ({
      key: `machine:${machine ?? ""}`, machine, name: machine ?? "This computer", sub: machine ? STATE[layout] : "Local", off: layout !== "ready",
    })).filter((m) => m.name.toLowerCase().includes(q));
    const all = spaces(), homeId = shared(KEY.home), here = all.find(s => s.active)?.machine ?? null;
    const rank = (s) => (s.active ? 0 : (s.machine ?? null) === here ? 1 : 2);
    const live = all.filter(s => s.id !== homeId && `${s.name} ${s.machine ?? ""} ${placeOf(s, ps)}`.toLowerCase().includes(q))
      .sort((a, b) => rank(a) - rank(b) || (a.machine ?? "").localeCompare(b.machine ?? ""))
      .map(s => ({ key: `space:${s.id}`, space: s }));
    const dormant = dormantProjects(all, ps, homeId, shared(KEY.projects), machines())
      .filter(p => `${p.name} ${p.machine ?? ""} ${p.folder}`.toLowerCase().includes(q))
      .map(p => {
        const key = `project:${p.machine ?? ""}:${p.folder}`;
        // The project mark remembers its last icon by id.
        return { key, project: { ...p, id: key }, off: p.off };
      });
    return [...live, ...dormant];
  }

  choose(item, cx) {
    if (!item) return;
    if (item.session) return; // a session row selects on click; Resume is its hover button or Enter
    if (item.off) {
      if (item.project?.machine) notify({ title: "Machine unavailable", body: `${item.project.machine} is not connected.`, level: "warning" });
      return;
    }
    const entry = item.space ?? item.project;
    const folder = entry && !entry.machine ? (item.space ? placeOf(item.space, panes()) : item.project?.folder) : null;
    const warn = (f) => notify({ title: "Folder not found", body: `${shownFolder(f)} no longer exists on this computer.`, level: "warning" });
    const openItem = () => {
      closeOverlay(props().overlay);
      const p = item.project;
      // Through astra-tabs, which opens the tab and has the Inbox bar read it as something started there (`fresh`).
      if (item.space) run(`astra-tabs.new:${item.space.id}`);
      else if (p) run("space.new", { folder: p.folder, machine: p.machine ?? "", ...(p.named ? { name: p.name } : {}) });
      else run("space.new", { machine: item.machine ?? "" });
    };
    if (folder && this.missing.has(folder)) {
      warn(folder);
      return;
    }
    if (folder && !checking() && !this.probed.has(folder)) {
      if (this.choosing) return;
      this.choosing = true;
      const verify = async (acx) => {
        try {
          const gone = await missingFolders([folder]);
          if (this.closed) return;
          if (gone) {
            this.probed.add(folder);
            if (gone.has(folder)) {
              this.missing.add(folder);
              warn(folder);
              acx?.notify();
              return;
            }
          }
          openItem();
        } finally {
          this.choosing = false;
        }
      };
      if (cx?.spawn) cx.spawn(verify);
      else void verify(cx);
      return;
    }
    openItem();
  }

  forget(project, cx) {
    if (!project) return;
    const next = forgetProject(shared(KEY.projects), project.machine, project.folder);
    if (next === null) return;
    setShared(KEY.projects, next);
    const remaining = this.items();
    this.at = Math.max(0, Math.min(this.at, remaining.length - 1));
    cx.notify();
  }

  showMachines(on, cx) {
    this.picking = on;
    this.at = 0;
    this.filter = "";
    const input = on ? this.machineInput : this.spaceInput;
    input.set_value("");
    input.focus();
    if (!on && !checking()) this.probeFolders(cx);
    cx.notify();
  }

  scopeFolder(scope = this.scope) {
    if (scope === "all") return null;
    const space = spaces().find(entry => entry.active);
    if (!space || space.machine || space.id === shared(KEY.home)) return null;
    if (scope === "space") return sessionFolder(space.folder);
    const current = focused();
    return current?.space === space.id && current.terminal ? sessionFolder(current.cwd) : null;
  }

  syncScope(cx, drawing = false) {
    if (this.closed || this.scope === "all") return;
    if (!drawing) {
      const panel = /** @type {any} */ (layout())?.children?.find(node => node.id === "panel");
      if (!panel || panel.hidden || panel.children?.find(node => node.id === "panel-body")?.active !== "sessions") return;
    }
    if (this.scopeFolder() !== this.sessions?.folder) this.showSessions(cx, false, true, drawing);
  }

  showSessions(cx, focus = true, keepQuery = false, drawing = false) {
    const folder = this.scopeFolder(), canRead = this.scope === "all" || Boolean(folder);
    const current = this.sessions = { folder, items: [], loading: !checking() && canRead, error: false };
    this.preview = null;
    this.at = 0;
    if (!keepQuery) {
      this.filter = "";
      this.sessionInput.set_value("");
    }
    if (focus) this.sessionInput.focus();
    this.scrollTop = {};
    this.pointerY = {};
    if (!drawing) cx.notify();
    if (!current.loading) return;
    const descendants = this.scope === "space";
    const isCurrent = () => !this.closed && this.sessions === current;
    const load = (cx) => cx.spawn(async (cx) => {
      if (!isCurrent()) return;
      try {
        const found = await recentSessions(folder, descendants, isCurrent);
        if (!isCurrent()) return;
        current.items = found.map((session) => ({ key: `session:${session.agent}:${session.id}`, session }));
      } catch {
        current.error = true;
      } finally {
        current.loading = false;
        if (isCurrent()) cx.notify();
      }
    });
    if (drawing) cx.timer.after(0, load);
    else load(cx);
  }

  scopeBar(t, count) {
    const refresh = "sessions-refresh";
    return h_flex().min_w(0).flex_none().px(12).pt(4).gap(6).items_center()
      .child(h_flex().gap(2).p(2).rounded(8).border_1().border_color(t.border)
        .children(Object.entries(SCOPES).map(([scope, label]) => {
          const id = `sessions-scope-${scope}`;
          return stop(this, t, id, button(t, id, { text: label, on: scope === this.scope, act: cx => {
            if (scope === this.scope) return;
            this.scope = scope;
            this.showSessions(cx, false, true);
          } }).px(6), 8);
        })))
      .child(div().flex_1().min_w(0).truncate().text_right().text_size(12).text_color(t.dim)
        .child(this.sessions.loading || this.sessions.error ? "" : `${count} ${count === 1 ? "session" : "sessions"}`))
      .child(tip(this, t, refresh, "Refresh sessions", stop(this, t, refresh, ghostButton(this, t, refresh, {
        icon: "mods/astra-new-menu/icons/refresh-cw.svg", label: "Refresh sessions", surface: "chrome",
        act: cx => this.showSessions(cx, false, true),
      }), 8), { below: true }));
  }

  openPreview(session, cx) {
    const preview = this.preview = { session, messages: [], loading: !checking(), busy: false, error: "", confirming: false };
    cx.notify();
    if (checking()) return;
    cx.spawn(async (cx) => {
      try { preview.messages = await sessionPreview(session); }
      catch { preview.error = "Preview unavailable"; }
      finally {
        preview.loading = false;
        if (!this.closed && this.preview === preview) cx.notify();
      }
    });
  }

  backFromSessions(cx) {
    if (this.preview) {
      if (this.preview.busy) return;
      this.preview = null;
      this.sessionInput.focus();
    } else if (!this.surface) {
      this.sessions = null;
      this.scrollTop = {};
      this.pointerY = {};
      this.showMachines(false, cx);
      return;
    }
    cx.notify();
  }

  resume(cx) {
    const preview = this.preview;
    if (!preview || preview.busy || checking()) return;
    const session = preview.session, argv = resumeArgv(session);
    preview.busy = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const problem = await resumeProblem(session);
        if (this.closed || this.preview !== preview) return;
        if (problem) { preview.error = problem; return; }
        const live = terminals().find((terminal) => terminal.address && !terminal.address.includes("/")
          && terminal.status && argv.every((part, index) => terminal.argv?.[index] === part));
        const all = spaces(), ps = panes(), homeId = shared(KEY.home);
        const space = all.find((entry) => !entry.machine && entry.id !== homeId
          && (entry.folder === session.folder || placeOf(entry, ps) === session.folder));
        if (live) run("agent.focus", { terminal: live.address });
        else if (space) run("tab.new", { space: space.id, folder: session.folder, name: session.title, argv });
        else run("space.new", { machine: "", folder: session.folder, tab: session.title, argv });
        if (this.surface) { this.preview = null; cx.notify(); }
        else closeOverlay(props().overlay);
      } catch {
        if (!this.closed && this.preview === preview) preview.error = "Couldn't resume the session";
      } finally {
        preview.busy = false;
        if (!this.closed && this.preview === preview) cx.notify();
      }
    });
  }

  // Pointing at a session floats its latest messages beside the row, as Inbox's hover card; nothing opens on a click.
  hoverSession(item, cx) {
    if (!item?.session || this.hoverKey === item.key) return;
    this.hoverKey = item.key;
    this.hoverMessages = null;
    this.hoverBusy = true;
    cx.notify();
    cx.spawn(async (cx) => {
      let messages = [];
      try { messages = await sessionPreview(item.session); } catch { /* no messages to show */ }
      if (this.closed || this.hoverKey !== item.key) return;
      this.hoverMessages = messages;
      this.hoverBusy = false;
      cx.notify();
    });
  }

  // Resume is the row's hover button and Enter: it opens the session where it was recorded.
  resumeSession(session, cx) {
    if (!session || checking() || this.busyKey) return;
    const argv = resumeArgv(session);
    this.busyKey = session;
    cx.notify();
    cx.spawn(async (cx) => {
      let problem = null;
      try { problem = await resumeProblem(session); }
      catch { problem = "Couldn't resume the session"; }
      if (this.closed || this.busyKey !== session) return;
      this.busyKey = null;
      if (problem) { notify({ title: "Can't resume", body: problem, level: "warning" }); cx.notify(); return; }
      // Match on the program (argv[0]'s basename) so a full path and a bare name are the same command; the trailing
      // id/path or a pane in the same folder tells apart open copies of that agent.
      const tail = (list) => (list && list.length ? list[list.length - 1] : null);
      const program = (path) => (path ?? "").split("/").pop();
      const want = tail(argv);
      const ps = panes();
      const cwdOf = new Map(ps.filter((pane) => pane.terminal).map((pane) => [pane.terminal, pane.cwd]));
      const live = terminals().find((terminal) => terminal.address && !terminal.address.includes("/")
        && program(terminal.argv?.[0]) === session.agent
        && (tail(terminal.argv) === want || cwdOf.get(terminal.address) === session.folder));
      const all = spaces(), homeId = shared(KEY.home);
      const space = all.find((entry) => !entry.machine && entry.id !== homeId
        && (entry.folder === session.folder || placeOf(entry, ps) === session.folder));
      if (live) run("agent.focus", { terminal: live.address });
      else if (space) run("tab.new", { space: space.id, folder: session.folder, name: session.title, argv });
      else run("space.new", { machine: "", folder: session.folder, tab: session.title, argv });
      cx.notify();
    });
  }

  // A deleted session can't come back: the row asks first, then its files go and it leaves the list.
  deleteRow(session, cx) {
    if (!session || this.busyKey) return;
    this.busyKey = session;
    cx.notify();
    cx.spawn(async (cx) => {
      let result;
      try { result = await deleteSession(session); }
      catch { result = { ok: false, error: "Couldn't delete the session" }; }
      if (this.closed || this.busyKey !== session) return;
      this.busyKey = null;
      this.confirmKey = null;
      if (!result.ok) { notify({ title: "Can't delete", body: result.error, level: "warning" }); cx.notify(); return; }
      this.sessions.items = this.sessions.items.filter(({ session: other }) => !(other.agent === session.agent && other.id === session.id));
      this.at = Math.min(this.at, Math.max(0, this.items().length - 1));
      this.sessionInput.focus();
      cx.notify();
    });
  }

  // A deleted session can't come back, so the preview asks first; the second press removes its files and its row.
  deletePreview(cx) {
    const preview = this.preview;
    if (!preview || preview.busy || checking()) return;
    preview.busy = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const result = await deleteSession(preview.session);
        if (this.closed || this.preview !== preview) return;
        if (!result.ok) {
          preview.error = result.error;
          preview.busy = false;
          preview.confirming = false;
          cx.notify();
          return;
        }
        const gone = preview.session;
        this.sessions.items = this.sessions.items.filter(({ session }) => !(session.agent === gone.agent && session.id === gone.id));
        this.preview = null;
        this.at = Math.min(this.at, Math.max(0, this.items().length - 1));
        this.sessionInput.focus();
        cx.notify();
      } catch {
        if (!this.closed && this.preview === preview) {
          preview.error = "Couldn't delete the session";
          preview.busy = false;
          preview.confirming = false;
          cx.notify();
        }
      }
    });
  }

  previewView(t) {
    const { session, messages, loading, error, confirming } = this.preview;
    return v_flex().id("session-preview").px(16).pb(8).gap(4).min_w(0)
      .child(div().truncate().font_medium().text_color(t.foreground).child(maskText(session.title, "agent")))
      .child(div().truncate().text_size(12).text_color(t.dim).child(shownFolder(session.folder)))
      .children(messages.map(({ role, text }) => div().when(!this.surface, el => el.truncate()).text_color(t.muted).child(`${role === "user" ? "You" : SESSION_LABELS[session.agent]}: ${text}`)))
      .when(!messages.length && !error, (el) => el.child(div().text_color(t.dim).child(loading ? "Loading preview…" : "No recent messages to preview.")))
      .when(Boolean(error), (el) => el.child(div().text_color(t.ansi1).child(error)))
      .child(h_flex().id("session-preview-actions").mt(8).gap(8).items_center()
        .when(!confirming, (el) => el.child(button(t, "session-delete", { variant: "danger", size: "xs", text: "Delete", act: cx => { this.preview.confirming = true; cx.notify(); } })))
        .when(confirming, (el) => el
          .child(div().text_size(13).text_color(t.ansi1).child("Delete this session permanently?"))
          .child(button(t, "session-delete-cancel", { size: "xs", text: "Cancel", act: cx => { this.preview.confirming = false; cx.notify(); } }))
          .child(button(t, "session-delete-confirm", { variant: "danger", size: "xs", text: "Delete", act: cx => this.deletePreview(cx) }))));
  }

  row(item, i, ps, hasProjects) {
    const t = theme(), on = this.at === i, { space, project, session } = item, entry = space ?? project;
    const folder = space ? placeOf(space, ps) : project?.folder;
    const missing = Boolean(entry && !entry.machine && folder && this.missing.has(folder));
    // Another machine's folder is said whole: `~` here is this computer's home. An empty one on a live remote space is its home.
    const sub = session ? `${SESSION_LABELS[session.agent]} · ${shownFolder(session.folder)}` : entry ? (entry.machine ? (folder ? maskText(folder, "dir") : "~") : shownFolder(folder)) : item.sub;
    const title = session?.title ?? entry?.name ?? item.name;
    const shown = session ? maskText(title, "agent") : project ? maskText(title, "dir") : entry ? maskText(title, "space") : maskText(item.name, "machine");
    return h_flex().id(item.key).w_full().h(this.surface ? SURFACE_ROW : ROW).px(8).py(6).gap(8).rounded(4).items_center().flex_none()
      .role("button").accessibility_label(title)
      .when(on, el => el.bg(t.selected))
      .when(Boolean(item.off) || missing, el => el.opacity(0.64))
      .on_hover((over, cx) => {
        if (over) { if (this.at !== i) this.at = i; if (session) this.hoverSession(item, cx); cx.notify(); }
        else if (session && this.hoverKey === item.key) { this.hoverKey = null; this.hoverMessages = null; cx.notify(); }
      })
      .on_click((_e, cx) => {
        if (session) { if (this.at !== i) { this.at = i; cx.notify(); } return; }
        this.choose(item, cx);
      })
      // As T3's CommandPaletteTitleIcon: level with the title, not the row.
      .when(Boolean(session), el => el.child(stop(this, t, `session-open-${item.key}`, ghostButton(this, t, `session-open-${item.key}`, {
        icon: `mods/astra-new-menu/icons/chevron-${this.openKey === item.key ? "down" : "right"}.svg`, label: this.openKey === item.key ? "Hide its prompts" : "Show its prompts", size: "micro",
        act: (cx) => this.toggleTimeline(item, cx),
      }))))
      .child(h_flex().w(16).h(20).pt(2).self_start().flex_none().items_center().justify_center()
        .child(session ? sessionIcon(session.agent, t.foreground)
          : entry ? projectMark("mods/astra-new-menu", entry, 16, t, ps) : svg(`mods/astra-new-menu/icons/${item.machine ? "server" : "monitor"}.svg`).size(16).text_color(t.muted)))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().text_color(t.foreground).child(shown))
        .child(h_flex().min_w(0).gap(4).items_center().text_size(12).line_height("16px").text_color(t.dim)
          // As T3 marks a remote thread: a server icon, then the name.
          .when(Boolean(entry?.machine), el => el
            .child(svg("mods/astra-new-menu/icons/server.svg").size(12).flex_none().text_color(t.muted))
            .child(div().flex_none().text_color(t.muted).child(`${maskText(entry.machine, "machine")} ·`)))
          .child(div().min_w(0).truncate().child(sub))
          .when(missing, el => el.child(div().flex_none().text_color(t.ansi1).child("· Folder not found")))))
      .when(Boolean(session), el => {
        const key = item.key;
        if (this.confirmKey === key) return el.child(h_flex().gap(2).items_center().flex_none()
          .child(tip(this, t, `session-delete-yes-${key}`, "Delete permanently", ghostButton(this, t, `session-delete-yes-${key}`, { icon: "mods/astra-new-menu/icons/check.svg", color: t.ansi1, label: "Delete permanently", size: "micro", act: cx => this.deleteRow(session, cx) }), { delay: 0 }))
          .child(tip(this, t, `session-delete-no-${key}`, "Cancel", ghostButton(this, t, `session-delete-no-${key}`, { icon: "mods/astra-new-menu/icons/x.svg", label: "Cancel", size: "micro", act: cx => { this.confirmKey = null; cx.notify(); } }), { delay: 0 })));
        if (this.hoverKey === key && !this.busyKey) return el.child(h_flex().gap(2).items_center().flex_none()
          .child(tip(this, t, `session-resume-${key}`, "Resume session", ghostButton(this, t, `session-resume-${key}`, { icon: "mods/astra-new-menu/icons/arrow-left.svg", label: "Resume session", size: "micro", act: cx => this.resumeSession(session, cx) }), { delay: 0 }))
          .when(session.agent !== "opencode", h => h.child(tip(this, t, `session-delete-${key}`, "Delete session", ghostButton(this, t, `session-delete-${key}`, { icon: "mods/astra-new-menu/icons/trash.svg", color: t.ansi1, label: "Delete session", size: "micro", act: cx => { this.confirmKey = key; cx.notify(); } }), { delay: 0 }))));
        return this.surface ? el.child(div().flex_none().text_size(12).text_color(t.dim).child(sessionAge(session.updated))) : el;
      })
      .when(Boolean(entry) && i < 9, el => el.child(div().flex_none().text_size(12).font_medium().text_color(t.muted).child(keyLabel(`cmd-${i + 1}`))))
      .when(Boolean(space) && hasProjects, el => el.child(div().w(20).flex_none()))
      .when(Boolean(project), el => {
        const removeId = `remove-${item.key}`;
        return el.child(stop(this, t, removeId, ghostButton(this, t, removeId, {
          icon: "mods/astra-new-menu/icons/x.svg", label: `Remove ${project.name}`, size: "micro", surface: "card",
          act: (cx) => this.forget(project, cx),
        }), 4));
      })
      // A session's hover card floats left of the row (this panel is at the window's right), as Inbox's card does from a row.
      .when(Boolean(session), el => el.child(
        Popup.new(`session-card-${item.key}`, div()).absolute().top(-1).left(-1).size(1).anchor("top_right")
          .when(this.hoverKey === item.key, pop => pop.content(
            v_flex().id(`session-details-${item.key}`).max_w(340).p(12).gap(6).rounded(6).border(1).border_color(t.border).bg(t.chrome).shadow_xl().text_size(12).line_height("16px")
              .child(div().font_medium().text_color(t.foreground).child(maskText(title, "agent")))
              .child(h_flex().gap(6).items_center().text_color(t.dim)
                .child(sessionIcon(session.agent, t.muted))
                .child(div().min_w(0).truncate().child(`${SESSION_LABELS[session.agent]} · ${shownFolder(session.folder)}`)))
              .children((this.hoverMessages ?? []).slice(-4).map(({ role, text }) => div().min_w(0).truncate().text_color(t.muted).child(`${role === "user" ? "You" : SESSION_LABELS[session.agent]}: ${text}`)))
              .when(!(this.hoverMessages ?? []).length, el2 => el2.child(div().text_color(t.dim).child(this.hoverBusy ? "Loading…" : "No recent messages.")))))));
  }

  // The arrow: one session open at a time, its prompts read once and kept for the next look.
  toggleTimeline(item, cx) {
    const key = item.key;
    if (this.openKey === key) { this.openKey = null; cx.notify(); return; }
    this.openKey = key;
    cx.notify();
    const session = item.session;
    if (!session || this.timelines?.[key] || this.timelineBusy?.[key]) return;
    this.timelineBusy = { ...this.timelineBusy, [key]: true };
    cx.spawn(async (cx) => {
      let entries;
      try { entries = await sessionTimeline(session.path, session.agent); }
      catch { entries = [{ at: null, role: "note", chars: 0, ms: null, text: "Its prompts could not be read" }]; }
      this.timelines = { ...this.timelines, [key]: entries };
      this.timelineBusy = { ...this.timelineBusy, [key]: false };
      cx.notify();
    });
  }

  timelineHeight(item) {
    const entries = this.timelines?.[item.key];
    return (entries ? timelineLines(entries).length : 1) * TL_LINE + 6;
  }

  timelineBlock(t, item) {
    const key = item.key, entries = this.timelines?.[key];
    const box = v_flex().id(`timeline-${key}`).w_full().flex_none().pl(40).pr(8).pb(6).text_size(12).line_height("16px").text_color(t.dim);
    if (!entries) return box.child(div().h(TL_LINE).child(this.timelineBusy?.[key] ? "Reading its prompts…" : "No prompts to show."));
    const lines = timelineLines(entries);
    if (!lines.length) return box.child(div().h(TL_LINE).child("No prompts to show."));
    return box.children(lines.map((line, n) => h_flex().id(`timeline-${key}-${n}`).h(TL_LINE).gap(8).items_center()
      .when(line.role === "note", el => el.text_color(t.muted).child(div().min_w(0).truncate().child(line.note)))
      .when(line.role !== "note", el => el
        .child(div().flex_none().w(34).child(line.at === null ? "" : clockOf(line.at)))
        .child(div().flex_none().w(56).text_color(t.muted).child(line.role === "user" ? "You" : SESSION_LABELS[item.session.agent]))
        .child(div().flex_1().min_w(0))
        .child(div().flex_none().child(tookOf(line.ms))))));
  }

  rowsView(t, items, ps, liveCount, dormantCount) {
    const id = "new-rows";
    const H = this.surface ? SURFACE_ROW : ROW;
    const hasProjects = !this.picking && dormantCount > 0;
    const hasProjectsHead = !this.picking && liveCount > 0 && dormantCount > 0;
    // An expanded session makes its row taller, so the pitch is no longer one number: each row keeps its own height.
    const heights = items.map((it) => H + (it.session && this.openKey === it.key ? this.timelineHeight(it) : 0));
    const tops = [];
    for (let i = 0, at = 0; i < heights.length; i++) { tops.push(at); at += heights[i]; }
    const all = tops.reduce((sum, _at, i) => sum + heights[i], 0);
    const headTop = liveCount < items.length ? tops[liveCount] : all;
    const rowTop = (i) => tops[i] + (hasProjectsHead && i >= liveCount ? HEAD : 0);
    const needTop = (i) => hasProjectsHead && i === liveCount ? headTop : rowTop(i);
    const totalH = all + (hasProjectsHead ? HEAD : 0);
    const seen = Math.min(totalH, this.surface ? this.sessionListHeight ?? LIST_MAX : LIST_MAX);
    const max = Math.max(0, totalH - seen);
    let top = Math.max(0, Math.min(this.scrollTop?.[id] ?? 0, max));
    const py = this.pointerY?.[id];
    let pointed = -1;
    if (py !== undefined) {
      const y = py + top;
      if (y >= 0 && y < totalH) {
        const at = !hasProjectsHead || y < headTop ? y : y >= headTop + HEAD ? y - HEAD : -1;
        for (let i = 0; at >= 0 && i < items.length; i++) if (at >= tops[i] && at < tops[i] + heights[i]) { pointed = i; break; }
      }
    }
    if (this.at >= 0 && this.at < items.length && this.at !== pointed) {
      top = Math.max(0, Math.min(top, needTop(this.at), max), rowTop(this.at) + H - seen);
    }
    this.scrollTop = { ...this.scrollTop, [id]: top };
    const rows = [];
    for (let i = 0; i < items.length; i++) {
      if (hasProjectsHead && i === liveCount && headTop + HEAD > top && headTop < top + seen) {
        rows.push(div().id("new-projects-heading").h(HEAD).px(8).pt(8).pb(4)
          .text_size(12).line_height("16px").font_medium().text_color(t.muted).child("Projects")
          .absolute().left(0).right(0).top(headTop - top));
      }
      const y = rowTop(i);
      if (y + heights[i] > top && y < top + seen) {
        rows.push(this.row(items[i], i, ps, hasProjects).absolute().left(0).right(0).top(y - top));
        if (items[i].session && this.openKey === items[i].key) rows.push(this.timelineBlock(t, items[i]).absolute().left(0).right(0).top(y - top + H));
      }
    }
    return div().id(id).relative().overflow_hidden().flex_none().h(seen)
      .on_mouse_move((e) => { this.pointerY = { ...this.pointerY, [id]: e.local_position.y / (Number(settings()?.zoom) || 1) }; })
      .on_hover((on) => { if (!on) this.pointerY = { ...this.pointerY, [id]: undefined }; })
      .on_scroll_wheel((e, cx) => {
        // Herdr hands a wheel to what's under a popup too.
        cx.stop_propagation();
        const from = this.scrollTop[id], next = Math.max(0, Math.min(from - e.delta.y / (Number(settings()?.zoom) || 1), max));
        if (next === from) return;
        this.scrollTop = { ...this.scrollTop, [id]: next };
        let firstFull = -1, lastFull = -1;
        for (let i = 0; i < items.length; i++) {
          if (needTop(i) >= next && rowTop(i) + heights[i] <= next + seen) {
            if (firstFull < 0) firstFull = i;
            lastFull = i;
          }
        }
        if (this.at >= 0 && firstFull >= 0) this.at = Math.min(Math.max(this.at, firstFull), lastFull);
        cx.notify();
      })
      .children(rows);
  }

  render(cx) {
    if (this.surface) this.syncScope(cx, true);
    const t = theme(), ps = panes(), plan = newSpacePlan(), items = this.items(plan, ps);
    const liveCount = this.picking || this.sessions ? 0 : items.filter(it => Boolean(it.space)).length;
    const dormantCount = this.picking || this.sessions ? 0 : items.length - liveCount;
    const hasProjects = !this.picking && dormantCount > 0;
    const heading = this.sessions ? "Sessions" : this.picking ? "Machines" : liveCount === 0 && dormantCount > 0 ? "Projects" : "Spaces";
    // ⌘N doesn't ask: it only names what this button does when there's nothing to ask.
    const newKey = plan.ask ? "" : keyOf("space.new");
    const hints = [
      ["↑ ↓", "Navigate"],
      ["Enter", this.sessions ? "Resume" : this.picking ? "New space" : "New tab"],
      ...(hasProjects ? [[window()?.platform === "macos" ? "⌃D" : "Ctrl+D", "Remove"]] : []),
      ["Esc", this.sessions ? "Back" : "Close"],
    ];
    return focusRoot(this, v_flex().id("new-menu").size_full().min_h(0)
      .when(!this.surface, el => el.rounded(16).border(1).border_color(t.border).bg(t.popover).shadow_2xl())
      .text_size(14).line_height("20px")
      .on_key_down((e, cx) => {
        if (e.key === "escape") {
          if (this.confirmKey) { cx.stop_propagation(); this.confirmKey = null; cx.notify(); return; }
          if (this.preview?.confirming) { cx.stop_propagation(); this.preview.confirming = false; cx.notify(); return; }
          if (this.surface && !this.preview) return;
          if (this.sessions) { cx.stop_propagation(); return this.backFromSessions(cx); }
          return closeOverlay(props().overlay);
        }
        if (this.preview) {
          if (this.preview.confirming) {
            if (e.key === "enter") { cx.stop_propagation(); this.deletePreview(cx); }
            return;
          }
          if (e.key === "enter") { cx.stop_propagation(); this.resume(cx); return; }
          if (e.key === "backspace" && e.modifiers?.platform) { cx.stop_propagation(); this.preview.confirming = true; cx.notify(); return; }
          return;
        }
        const mods = e.modifiers;
        if (this.sessions && !this.picking) {
          if (e.key === "enter" && items[this.at]?.session) { cx.stop_propagation(); return this.resumeSession(items[this.at].session, cx); }
          if (e.key === "backspace" && mods?.platform && items[this.at]?.session && items[this.at].session.agent !== "opencode") { cx.stop_propagation(); this.confirmKey = items[this.at].key; cx.notify(); return; }
        }
        if (!this.sessions && !this.picking && e.key === RECENT_KEY && mods?.platform && !mods.shift && !mods.alt && !mods.control) {
          cx.stop_propagation();
          return this.showSessions(cx);
        }
        const to = step(e, this.at, items.length);
        if (to >= 0) this.at = to;
        else if (!this.picking && e.key === "d" && e.modifiers?.control) {
          if (!items[this.at]?.project) return;
          cx.stop_propagation();
          return this.forget(items[this.at].project, cx);
        }
        else if (!this.sessions && !this.picking && /^[1-9]$/.test(e.key) && e.modifiers?.platform) { cx.stop_propagation(); return this.choose(items[Number(e.key) - 1], cx); }
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .when(this.surface && !this.preview, el => el.child(this.scopeBar(t, items.length)))
      .when(!this.preview, el => el.child(h_flex().h(36).my(6).flex_none().pl(18).pr(20).gap(7).items_center()
        .child(svg("mods/astra-new-menu/icons/search.svg").size(16).flex_none().text_color(t.dim))
        .child(Input.new(this.sessions ? this.sessionInput : this.picking ? this.machineInput : this.spaceInput).flex_1().min_w(0).h_full().text_size(14).text_color(t.foreground))))
      .when(!this.surface || Boolean(this.preview), el => el.child(div().mt(8).px(16).py(6).flex_none().text_size(12).line_height("16px").font_medium().text_color(t.muted).child(heading)))
      .when(Boolean(this.preview), el => el.child(this.surface ? div().id("surface-session-preview").flex_1().min_h(0).overflow_y_scroll().child(this.previewView(t)) : this.previewView(t)))
      .when(!this.preview, el => el.child(div().mb(8).px(8)
        .when(this.surface, el => el.id("surface-session-rows").flex_1().min_h(0).overflow_hidden().on_size_change((size, cx) => {
          const height = Math.max(0, Math.floor(size.height / (Number(settings()?.zoom) || 1)));
          if (this.sessionListHeight === height) return;
          this.sessionListHeight = height;
          cx.notify();
        }))
        .when(!this.surface, el => el.flex_none())
        .when(items.length > 0, el => el.child(this.rowsView(t, items, ps, liveCount, dormantCount)))
        .when(items.length === 0, el => el.child(div().py(40).text_center().text_color(t.dim).child(this.sessions
          ? this.sessions.loading ? "Loading sessions…" : this.sessions.error ? "Couldn't read recent sessions."
            : this.scope !== "all" && !this.sessions.folder ? this.scope === "folder" ? "No local terminal folder." : "No local space folder." : "No matching sessions."
          : this.picking ? "No matching machines." : "No matching spaces.")))))
      .when(!this.surface || Boolean(this.preview), el => el.child(paletteFooter(t, this.surface ? [] : this.preview ? [["Esc", "Back"]] : hints, this.sessions
        ? h_flex().gap(4).items_center()
          .child(stop(this, t, "sessions-back", footAction(t, "sessions-back", this.preview ? "Back to sessions" : "Back to spaces")
            .on_click((_e, cx) => this.backFromSessions(cx)).child(this.preview ? "← Sessions" : "← Spaces"), 8))
          .when(Boolean(this.preview), el => el.child(stop(this, t, "session-resume", footAction(t, "session-resume", "Resume")
            .on_size_change(() => {
              if (!this.preview || this.preview.focused) return;
              this.preview.focused = true;
              this.resumeFocus.focus();
            })
            .on_click((_e, cx) => this.resume(cx)).child(this.preview.busy ? "Opening…" : "Resume").child(keycap(t, "Enter")), 8, { handle: this.resumeFocus })))
        : this.picking
        ? stop(this, t, "new-back", footAction(t, "new-back", "Back to spaces").on_click((_e, cx) => this.showMachines(false, cx)).child("← Spaces"), 8)
        : h_flex().gap(4).items_center()
          .child(stop(this, t, "recent-sessions", footAction(t, "recent-sessions", "Sessions")
            .on_click((_e, cx) => this.showSessions(cx)).child("Sessions").child(keycap(t, keyLabel(`cmd-${RECENT_KEY}`))), 8))
          .child(stop(this, t, "space-new", footAction(t, "space-new", "New space").on_click((_e, cx) => plan.ask ? this.showMachines(true, cx) : this.choose(plan.candidates[0], cx))
            .child(svg("mods/astra-new-menu/icons/folder-plus.svg").size(14).text_color(t.muted))
            .child("New space")
            .when(Boolean(newKey), row => row.child(keycap(t, newKey))), 8))))));
  }
}
