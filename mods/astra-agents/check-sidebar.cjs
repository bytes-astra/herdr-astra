// The Agents list: a shared screen names no space, in a row, a group's heading or the panel.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// The checks' shared kit; this mod's folder has no copy of its own.
const kit = require("../../shared/check-kit.js");
const element = kit.elements(), { find, strings } = kit;

const calls = [], execs = [], timers = [];
let agentList = [], termList = [], paneList = [], spaceList = [], sharedValues = {};

let notifies = 0;
const cx = {
  notify() { notifies++; }, stop_propagation() {}, bind_keys() {},
  focus_handle: () => ({ focus() {}, is_focused: () => false }),
  spawn: () => ({}),
  timer: {
    every: () => ({ cancel() {} }),
    after: (ms, fn) => { const t = { at: Date.now() + ms, fn, cancel() { t.gone = true; } }; timers.push(t); return t; },
  },
};
const later = () => timers.splice(0).filter((t) => !t.gone).forEach((t) => t.fn(cx));

const env = {
  View: class {}, div: element, svg: (src) => { const el = element(); el.svg = src; return el; }, image: () => element(),
  h_flex: element, v_flex: element, ScrollHandle: { new: () => ({ scroll_to_item() {}, release() {} }) },
  Popup: { new: (id, trigger) => element().id(id).child(trigger) },
  theme: () => ({ foreground: "#ffffff", muted: "#aaaaaa", dim: "#777777", selected: "#123456", hover: "#222222", input: "#333333", idle: "#444444", blocked: "#ff6666", working: "#66ff66", ansi1: "#ff5555", ansi2: "#55ff55", chrome: "#111111", border: "#222222", popover: "#222222", accent: "#00aaff" }),
  agents: () => agentList, terminals: () => [...termList], panes: () => [...paneList], spaces: () => [...spaceList],
  focused: () => null, layout: () => ({ id: "sidebar", hidden: false, children: [{ id: "sidebar-lists", active: "lists" }] }),
  shared: (k) => sharedValues[k] ?? null, setShared: (k, v) => { sharedValues[k] = v; }, setAgentOrder() {},
  settings: () => ({ zoom: 1 }), props: () => ({}), openOverlay() {}, closeOverlay() {}, run: (n, a) => calls.push([n, a]),
  nextCommand: () => new Promise(() => {}),
  window: Object.assign(() => ({ platform: "macos", active: true }), { mouse_position: () => ({ x: 0, y: 0 }), viewport_size: () => ({ width: 1000, height: 800 }) }),
  checking: () => false, hc: async () => ({ code: 0 }), notify() {}, keys: () => [], readTextFile: async () => null, appHome: () => "/home/test", home: () => "/home/test",
  exec: (cmd, args, options) => { execs.push([cmd, [...args], { ...options }]); return Promise.resolve().then(() => cmd === "sh" ? session : { code: 128, stdout: "", stderr: "not a git repository" }); },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
};

function load() {
  const src = kit.bundle((name) => fs.readFileSync(path.join(__dirname, name), "utf8"), "main.js");
  const context = vm.createContext({ ...env });
  vm.runInContext(src, context, { filename: "astra-agents/main.js" });
  const mod = new context.Mod();
  // Each list counts its own notices: another's answer landing here is not this list's news.
  let told = 0;
  mod.cx = { ...cx, notify() { told++; } };
  mod.told = () => told;
  mod.init({}, mod.cx);
  return mod;
}

function fixture(cwd) {
  agentList = [{ address: "t1", pane: "p1", space: "s1", space_name: "One", tab: "b", status: "working", seq: 1, program: { key: "claude", name: "Claude" }, focused: false }];
  termList = [{ address: "t1", labels: {}, title: "Claude" }];
  paneList = [{ pane: "p1", terminal: "t1", tab: "b", title: "Claude", cwd, program: { key: "claude" }, status: "working", focused: false }];
  spaceList = [{ id: "s1", name: "One", machine: null, tabs: [{ id: "b" }] }];
  sharedValues = {};
  execs.length = 0;
  return load();
}

async function check() {
  // A shared screen names no space: the row's dim space is a placeholder, and back with the screen to itself.
  const masked = fixture("/work/one");
  sharedValues["agents.sort"] = "priority";
  masked.render(masked.cx);
  assert.ok(strings(find(masked.render(masked.cx), "ag-t1")).includes("One"), "the row names its space");
  sharedValues["astra.maskNames"] = true;
  const maskedRow = strings(find(masked.render(masked.cx), "ag-t1"));
  assert.ok(maskedRow.includes("space") && !maskedRow.includes("One"), "a shared screen shows a placeholder for the space");
  // Nowhere in the panel either: a group's heading, a row's fallback, a card's line.
  assert.deepEqual(strings(masked.render(masked.cx)).filter((s) => s.includes("One")), [], "no space name left anywhere in the panel");
  sharedValues["astra.maskNames"] = false;
  assert.ok(strings(find(masked.render(masked.cx), "ag-t1")).includes("One"), "with the screen to itself, the space is its own");

  // Grouped, the heading over a space's rows names it, so it is a placeholder too.
  sharedValues["agents.sort"] = "grouped";
  assert.ok(strings(masked.render(masked.cx)).includes("One"), "grouped, the heading names its space");
  sharedValues["astra.maskNames"] = true;
  assert.deepEqual(strings(masked.render(masked.cx)).filter((s) => s.includes("One")), [], "a shared screen names no space in a group's heading");
  sharedValues["astra.maskNames"] = false;
  sharedValues["agents.sort"] = "priority";

  console.log("ok: a shared screen names no space in the Agents list.");
}

check().catch((e) => { console.error(e); process.exit(1); });
