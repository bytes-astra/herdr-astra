const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const kit = require("./check-kit.js");
const element = kit.elements(), { find, strings } = kit;

function texts(node, out = []) {
  if (typeof node === "string") out.push(node);
  else if (node && typeof node === "object") for (const child of node.items) texts(child, out);
  return out;
}

const calls = [], images = [];
const program = { name: "Pi", key: "pi", agent: true };
const pane = { pane: "p2", terminal: "t2", tab: "b", title: "pi", cwd: "/home/me/project", branch: null, program, status: "working" };
const notes = { pane: "p4", terminal: null, mod: "notes-pane", tab: "b", title: "notes-pane", cwd: null };
let sharedValues = {};
const shell = { pane: "p3", terminal: "t3", tab: "b", title: "me@mac: ~/project", cwd: "/home/me/project", program: { name: "zsh", key: "shell", shell: true }, status: null };
let terms = [{ address: "t2", labels: {} }, { address: "t3", labels: {} }];
let tab = { id: "b", name: "Release", named: true };
let agentList = [];
let sidebar = { id: "root", children: [{ id: "sidebar-lists", active: "lists" }] };
// What git says about the pane's place, and what it was asked.
let gitAnswer = { code: 0, stdout: "2\t1\n", stderr: "" };
// What the agent's session file says, as the context probe reads it: the index, the path, the file's tail.
let sessionAnswer = { code: 0, stdout: "", stderr: "" };
const usage = { type: "assistant", message: { role: "assistant", model: "claude-test", usage: { input_tokens: 1000, cache_read_input_tokens: 2000, cache_creation_input_tokens: 500 } } };
const gitCalls = [];
let props = { pane: "p2" };
let pointer = { x: 50, y: 10 };
let bound = [];
// Host reads a header's draw makes: each copies every pane or agent, and every pane has a header.
const reads = { panes: 0, agents: 0, terminals: 0, spaces: 0 };
const env = {
  View: class {}, div: element, svg: (src) => { const el = element(); el.svg = src; return el; }, image: (src) => { images.push(src); return element(); }, h_flex: element, v_flex: element, Popup: { new: (id, trigger) => element().id(id).child(trigger) }, keys: () => bound,
  theme: () => ({ selected: "#123456", dim: "#777777", ansi1: "#ff5555", ansi2: "#55ff55" }), props: () => props, panes: () => { reads.panes++; return [pane, shell, notes]; }, shared: (k) => sharedValues[k] ?? null, home: () => "/home/me",
  // A new list each call, as Herdr gives (tree.js indexes each list once).
  terminals: () => { reads.terminals++; return [...terms]; }, agents: () => { reads.agents++; return agentList; }, spaces: () => { reads.spaces++; return [{ id: "s1", name: "project", machine: "vps", tabs: [tab] }]; }, layout: () => sidebar,
  exec: (cmd, args, options) => { gitCalls.push([cmd, [...args], { ...options }]); return Promise.resolve().then(() => cmd === "sh" ? sessionAnswer : gitAnswer); },
  run: (name, args) => calls.push([name, args]), openOverlay: (o) => calls.push(["overlay", o]), closeOverlay: (id) => calls.push(["close", id]), settings: () => ({ zoom: 1 }), setShared: (k, v) => { sharedValues[k] = v; },
  window: Object.assign(() => ({ platform: "macos", active: true }), { mouse_position: () => pointer, viewport_size: () => ({ width: 1000, height: 800 }) }),
};
const now = Date.now();
env.Date = class extends Date { static now() { return now; } };
const ticks = [];
const tick = () => ticks.filter((w) => !w.gone).forEach((w) => w.fn(cx));
const afters = [];
const later = () => afters.splice(0).filter((w) => !w.gone).forEach((w) => w.fn(cx));
const due = () => afters.filter((w) => !w.gone).map((w) => w.at - now);
let notifies = 0;
const cx = { notify() { notifies++; }, stop_propagation() {}, focus_handle: () => ({ focus() {}, is_focused: () => false }), timer: {
  every(ms, fn) { const w = { ms, fn, cancel() { w.gone = true; } }; ticks.push(w); return w; },
  after(ms, fn) { const w = { at: now + ms, fn, cancel() { w.gone = true; } }; afters.push(w); return w; } } };
// The shared modules are inlined as the mod's own copies are.
function load(...files) {
  const src = files.map((f) => fs.readFileSync(f, "utf8")).join("\n")
    .replace(/^import .*;\r?\n/gm, "").replace(/export (function|const) /g, "$1 ").replace("export default class", "globalThis.Mod = class");
  const context = vm.createContext({ ...env });
  // Load the real synced helper, including the alias main.js imports.
  vm.runInContext("(() => {\n" + ["color.js", "button.js", "trigger.js", "context-facts.js", "context-readout.js"].map((f) => fs.readFileSync(path.join(__dirname, f), "utf8")).join("\n").replace(/^import .*;\r?\n/gm, "").replace(/^export /gm, "") + "\nglobalThis.drawButton = button; globalThis.radiusOf = radiusOf; globalThis.DISABLED = DISABLED; globalThis.GROUP_GAP = GROUP_GAP; globalThis.trigger = trigger; globalThis.hang = hang; globalThis.contextReadout = contextReadout; globalThis.formatTokens = formatTokens;\n})();", context);
  vm.runInContext(src, context, { filename: files.at(-1) });
  const mod = new context.Mod(); mod.init({}, cx);
  // Drawn with a cx, as Herdr draws it: a draw may arrange a one-shot.
  const draw = mod.render;
  mod.render = () => draw.call(mod, cx);
  return mod;
}
const take = () => JSON.parse(JSON.stringify(calls.splice(0)));
const parts = ["store.js", "mask.js", "name.js", "tree.js", "color.js", "status-mark.js", "tip.js", "focus.js", "list.js", "menu-row.js", "program.js", "menu.js", "sidebar.js", "git.js", "main.js"].map((f) => path.join(__dirname, f));
const header = load(...parts);
// Pane headers never schedule timers on render.
const repeats = (draw) => { const before = ticks.length; draw(); return ticks.length - before; };
assert.deepEqual([repeats(() => header.render()), due()], [0, []], "no render timer");
header.hovered = true;
find(header.render(), "pane-head-p2").handlers.on_click({}, cx);
assert.deepEqual(take(), [["pane.focus", { pane: "p2" }]]);
find(header.render(), "ph-r-p2").handlers.on_click({}, cx);
assert.deepEqual(take(), [["pane.split", { direction: "right", pane: "p2" }]]);
find(header.render(), "ph-d-p2").handlers.on_click({}, cx);
assert.deepEqual(take(), [["pane.split", { direction: "down", pane: "p2" }]]);
find(header.render(), "ph-z-p2").handlers.on_click({}, cx);
assert.deepEqual(take(), [["pane.zoom", { pane: "p2" }]]);
header.hot = "ph-x-p2";
find(header.render(), "ph-x-p2").handlers.on_click({}, cx);
assert.equal(header.hot, null, "the dialog covers it and the pointer may not move, so its label goes with the click");
assert.deepEqual(take(), [["astra-tabs.close-pane:p2", null]], "the tab bar asks first");
find(header.render(), "pane-head-p2").handlers["on_mouse_down:right"]({}, cx);
assert.deepEqual(take(), [["overlay", { mod: "astra-menu", kind: "popup", width: 220, height: 260, props: { tab: "pane", target: { pane: "p2", terminal: "t2" } } }]], "right-click opens the terminal's menu");
// The × runs the tab bar's close, which asks first: its label names that command's key, not Herdr's own pane.close.
{
  bound = [{ section: "", keys: "cmd-shift-q", action: "pane.close" }, { section: "layout:astra", keys: "cmd-shift-w", action: "astra-tabs.close-pane" }];
  const tipped = load(...parts);
  tipped.hovered = true; tipped.hot = "ph-x-p2";
  find(tipped.render(), "tip-over-ph-x-p2").handlers.on_hover(true, cx);
  later();
  assert.deepEqual(texts(find(tipped.render(), "tip-ph-x-p2")), ["Close pane (⇧⌘W)"]);
  find(tipped.render(), "tip-over-ph-x-p2").handlers.on_hover(false, cx);
  later();
  bound = [];
}
// One draw reads each host list once, the namer taking the draw's own: split in Lists, or alone with the Inbox.
for (const alone of [false, true]) {
  pane.zoomed = alone; sidebar.children[0].active = alone ? "inbox" : "lists";
  for (const k in reads) reads[k] = 0;
  header.render();
  assert.deepEqual(reads, { panes: 1, agents: 1, terminals: 1, spaces: 1 }, alone ? "alone with the Inbox" : "split");
}
pane.zoomed = false; sidebar.children[0].active = "lists";

// The agent's name, then its folder; no address, which the right-click menu copies.
assert.deepEqual(texts(header.render()), ["Release", "~/project"]);
// A shared screen names no folder: the header's path is a placeholder, not the path.
sharedValues["astra.maskNames"] = true;
const shared = texts(header.render());
assert.ok(shared.includes("~/\u2026") && !shared.some((w) => w.includes("project")), "a shared screen shows a placeholder for the folder");
delete sharedValues["astra.maskNames"];
assert.ok(texts(header.render()).includes("~/project"), "with the screen to itself, the folder is its own");
// A name that is only the program's goes when its icon says it.
tab.named = false; pane.program = { ...program, icon: "pi.svg", tint: true };
assert.deepEqual(texts(header.render()), ["~/project"]);
pane.program = program; tab.named = true;
// A mod pane, named by its mod.
props = { pane: "p4" };
sharedValues["notes-pane.titles"] = { a: "notes · other", b: "notes · fix" };
assert.equal(texts(header.render())[0], "notes · fix");
// Its icon, the one its mod gives.
sharedValues["notes-pane.program"] = { icon: "mods/notes-pane/logo.svg", tint: false };
images.length = 0; header.render();
assert.deepEqual(images, ["mods/notes-pane/logo.svg"]);
// Pane headers never draw a right-end status mark (status lives in the sidebar and tabs).
for (const word of ["working", "blocked", "done"]) {
  sharedValues["notes-pane.status"] = { b: word };
  assert.equal(find(header.render(), "ph-mark-p4"), null, `mod pane draws no header mark for ${word}`);
}
delete sharedValues["notes-pane.status"];

props = { pane: "p2" }; header.hovered = false;
const svgs = (node, out = []) => { if (node && typeof node === "object") { if (typeof node.svg === "string") out.push(node.svg); node.items.forEach((c) => svgs(c, out)); } return out; };
for (const mode of ["lists", "inbox"]) {
  sidebar.children[0].active = mode;
  for (const status of ["working", "blocked", "done", "idle"]) {
    pane.status = status;
    assert.equal(find(header.render(), "ph-mark-p2"), null, `${mode}/${status}: no header status mark`);
  }
  pane.status = "done";
  terms[0].labels.settled = "1:1";
  assert.equal(find(header.render(), "ph-mark-p2"), null, `${mode}/settled: no header status mark`);
  delete terms[0].labels.settled;
  terms[0].labels.snoozed = String(now + 90000);
  assert.equal(repeats(() => assert.equal(find(header.render(), "ph-mark-p2"), null, `${mode}/snoozed: no header status mark`)), 0);
  assert.deepEqual(due(), [], `${mode}/snoozed: no header timer`);
  delete terms[0].labels.snoozed;
}
sidebar.children[0].active = "inbox";
pane.status = "done";

// The buttons go with the pointer, even when the header's leave never comes (tip.js).
{
  const hover = load(...parts);
  const head = () => find(hover.render(), "pane-head-p2");
  head().handlers.on_hover(true, cx);
  head().handlers.on_mouse_move({ position: pointer, bounds: { x: 0, y: 0, width: 100, height: 30 } });
  tick();
  assert.ok(find(hover.render(), "ph-x-p2"), "the pointer on the header keeps them");
  pointer = { x: 50, y: 200 };
  tick();
  assert.equal(find(hover.render(), "ph-x-p2"), null, "off it with no leave reported, they go");
  // Under a still pointer, no move yet: no box to go by, so the first move away decides.
  head().handlers.on_hover(true, cx);
  tick();
  assert.ok(find(hover.render(), "ph-x-p2"));
  pointer = { x: 60, y: 300 };
  tick();
  assert.equal(find(hover.render(), "ph-x-p2"), null);
}

// The folder stops short of the controls while they show, and the cover over them paints nothing: a theme with a transparent
// `background` has only the glass they both stand on.
{
  const wide = load(...parts);
  props = { pane: "p2" };
  assert.equal(find(wide.render(), "ph-folder-p2").style.pr, 12, "without them the folder keeps its 12");
  wide.hovered = true;
  const drawn = wide.render();
  assert.equal(find(drawn, "ph-folder-p2").style.pr, 120, "with them it stops short of the four controls");
  assert.equal("bg" in find(drawn, "ph-tools-p2").style, false, "and the cover over them paints nothing");
}

// The mode's owner closing ends the mode: a pane's × can close the pane it's on.
{
  const owner = load(...parts);
  sharedValues["astra.focus"] = owner.fs.me;
  owner.render();
  owner.close();
  assert.equal(sharedValues["astra.focus"], null);
}

// The buttons come with the keyboard on the header, the stop that gets there, and only in keyboard mode.
{
  const quiet = load(...parts);
  props = { pane: "p2" };
  assert.equal(find(quiet.render(), "ph-x-p2"), null);
  assert.equal(find(quiet.render(), "pane-head-p2").style?.tab_index, undefined);
  sharedValues["astra.focus"] = "on";
  assert.equal(find(quiet.render(), "ph-x-p2"), null);
  quiet.fs.keyboard = true; quiet.fs.handles.set("pane-head-p2", { focus() {}, is_focused: () => true });
  assert.ok(find(quiet.render(), "ph-x-p2"), "the buttons show");
  delete sharedValues["astra.focus"];
}

// Its sub-agents, all the way down: how many, or how many need the person, that opens their list.
props = { pane: "p2" }; pane.status = "working"; header.hovered = false;
assert.equal(find(header.render(), "ph-kids-p2"), null, "none, no button");
terms.push({ address: "child", parent: "t2", state: "live", status: "working", status_ms: now - 4 * 60000, name: "child task", labels: {} },
  { address: "grandchild", parent: "child", state: "live", status: "idle", name: "grandchild task", labels: {} },
  { address: "gone", parent: "t2", state: "exited", status: "idle", name: "ended", labels: {} });
{
  const kids = find(header.render(), "ph-kids-p2");
  // What it draws, in order: an svg by its file, words as they are.
  const shown = () => { const out = [], walk = (n) => typeof n === "string" ? out.push(n) : n && typeof n === "object" && (typeof n.svg === "string" ? out.push(path.basename(n.svg)) : n.items.forEach(walk)); walk(find(header.render(), "ph-kids-p2")); return out; };
  assert.equal(kids.style.accessibility_label, "2 sub-agents, 1 working", "the button says how many are at work");
  // Whenever any sub-agent is at work, the button shows the working mark before the count (even if its own agent is working too).
  const working = () => svgs(header.render()).filter((s) => path.basename(s) === "circle-dashed.svg").length;
  assert.equal(working(), 1, "one working mark in the header, inside the sub-agent button");
  assert.deepEqual(shown(), ["circle-dashed.svg", "2", "chevron-down.svg"], "shown even while its own agent is working");
  assert.equal(find(header.render(), "ph-kids-p2").style.accessibility_label, "2 sub-agents, 1 working", "its tooltip still says one is at work");
  pane.status = "idle";
  assert.deepEqual(shown(), ["circle-dashed.svg", "2", "chevron-down.svg"], "one at work, anywhere down: the shared working mark before the count");
  terms.find((k) => k.address === "child").status = "idle";
  assert.deepEqual(shown(), ["2", "chevron-down.svg"], "none at work: the count alone");
  assert.equal(find(header.render(), "ph-kids-p2").style.accessibility_label, "2 sub-agents");
  terms.find((k) => k.address === "grandchild").status = "working";
  assert.deepEqual(shown(), ["circle-dashed.svg", "2", "chevron-down.svg"], "a grandchild at work marks it too");
  terms.find((k) => k.address === "grandchild").status = "idle";
  terms.find((k) => k.address === "child").status = "working";
  pane.status = "blocked";
  assert.equal(find(header.render(), "ph-mark-p2"), null, "its own blocked state draws no separate header mark");
  pane.status = "idle";
  terms.find((k) => k.address === "grandchild").status = "blocked";
  assert.equal(find(header.render(), "ph-mark-p2"), null);
  assert.equal(find(header.render(), "ph-kids-p2").style.accessibility_label, "2 sub-agents, 1 needs you, 1 working", "the button says it");
  assert.deepEqual(shown(), ["circle-dashed.svg", "2", "chevron-down.svg"], "needing the person adds no `!` of its own: the count's colour says it");
  pane.status = "working";
  // Hung from the button, right edges together, as the agents list's sort menu.
  const k = find(header.render(), "ph-kids-p2");
  k.handlers["on_mouse_down:left"]({ bounds: { x: 300, y: 2, width: 40, height: 24 } }, cx);
  k.handlers.on_click({}, cx);
  assert.deepEqual(take(), [["overlay", { mod: "astra-pane", kind: "popup", width: 280, at: { x: 60, y: 30 }, props: { kids: "t2" } }]], "it opens the list, not the pane's focus; no height, so it grows and shrinks with its rows");
  // The list: every one a step in for each level with its own status; a click or Enter peeks it and closes the list.
  props = { kids: "t2", overlay: "o1" };
  const menu = load(...parts);
  const list = () => menu.render();
  assert.equal(find(list(), "kid-grandchild").style.bg, undefined, "opening lights no row");
  assert.equal(find(list(), "kid-gone"), null, "an ended one isn't listed");
  assert.deepEqual(["kid-child", "kid-grandchild"].map((id) => find(list(), id).items[0]?.style.w ?? 0), [0, 8], "a level in: 8 more and the gap's 8");
  assert.ok(texts(find(list(), "kid-child")).includes("4m"), "working, how long");
  const child = terms.find((k) => k.address === "child");
  child.created_ms = child.status_ms - 60 * 60000; child.status_ms = null;
  assert.ok(texts(find(list(), "kid-child")).includes("1h"), "no status change yet: working since it was made");
  const mark = (address) => find(list(), `kid-status-${address}`);
  assert.equal(mark("child").style.accessibility_label, "Working");
  assert.equal(mark("child").items[0].items[0].svg, "mods/astra-pane/icons/circle-dashed.svg");
  assert.equal(mark("grandchild").style.accessibility_label, "Needs you");
  assert.deepEqual(texts(mark("grandchild")), ["!", "Needs you"]);
  find(list(), "kid-grandchild").handlers.on_click({}, cx);
  assert.deepEqual(take(), [["close", "o1"], ["terminal.peek", { terminal: "grandchild" }]]);
  find(list(), "kid-grandchild").handlers["on_mouse_down:right"]({}, cx);
  assert.deepEqual(take(), [["close", "o1"], ["overlay", { mod: "astra-menu", kind: "popup", width: 220, height: 260,
    props: { tab: "agent", target: { address: "grandchild" } } }]], "right-click replaces the list with the shared agent menu, without peeking");
  const keys = find(list(), "pane-kids").handlers.on_key_down;
  keys({ key: "enter" }, cx);
  assert.deepEqual(take(), [], "Enter before a row is lit peeks nothing");
  keys({ key: "down" }, cx); keys({ key: "enter" }, cx);
  assert.deepEqual(take(), [["close", "o1"], ["terminal.peek", { terminal: "child" }]]);
  keys({ key: "escape" }, cx);
  assert.deepEqual(take(), [["close", "o1"]]);
  find(list(), "kid-grandchild").handlers.on_hover(true, cx);
  assert.equal(find(list(), "kid-grandchild").style.bg, env.theme().selected, "the pointer lights its row");
  find(list(), "kid-grandchild").handlers.on_hover(false, cx);
  // A command an agent ran in a shell of its own isn't an agent; an agent that shell started still is, a level in from it.
  terms.push({ address: "job", parent: "t2", state: "live", status: null, name: "e2e-run", program: { key: "shell", shell: true, agent: false }, labels: {} },
    { address: "job-kid", parent: "job", state: "live", status: "idle", name: "docs", program: { key: "pi", agent: true }, labels: {} });
  assert.equal(find(list(), "kid-job"), null, "a shell isn't listed");
  assert.equal(find(list(), "kid-job-kid").items[0]?.style.w, undefined, "what it started stands where the shell would have");
  const jobKid = terms.find((k) => k.address === "job-kid");
  jobKid.status_ms = now - 12 * 60000;
  assert.deepEqual(texts(mark("job-kid")), ["12m"], "idle shows how long, no mark");
  jobKid.status = "done"; jobKid.turn = 2;
  assert.equal(mark("job-kid").style.accessibility_label, "Done", "an unread done is a dot");
  jobKid.labels["herdr.seen"] = "2";
  assert.deepEqual(texts(mark("job-kid")), ["12m"], "read, it's idle again");
  jobKid.status = "error";
  assert.deepEqual(texts(mark("job-kid")), ["!", "Failed"], "failed: the same `!`, its own word");
  assert.deepEqual(list().items[0].items.map((row) => row.key), ["kid-child", "kid-grandchild", "kid-job-kid"], "a failure keeps its place in the tree");
  jobKid.status = null;
  assert.equal(mark("job-kid"), null, "nothing before its first report");
  jobKid.status = "idle";
  props = { pane: "p2" };
  assert.equal(find(header.render(), "ph-kids-p2").style.accessibility_label, "3 sub-agents, 1 needs you, 1 working");
  // All of them ended with the list open: it closes on the next tick.
  props = { kids: "t2", overlay: "o1" };
  const left = terms.splice(-5);
  tick();
  assert.deepEqual(take(), [["close", "o1"]]);
  terms.push(...left); tick();
  assert.deepEqual(take(), [], "while there are some, it stays");
  terms.splice(-5);
  props = { pane: "p2" };
}

// A changing tree doesn't turn an old highlight or a click into a different terminal's action.
{
  props = { kids: "t2", overlay: "kid-list" };
  const kid = (address) => ({ address, parent: "t2", state: "live", status: "idle", labels: {} });
  terms.push(kid("first"), kid("second"));
  let menu = load(...parts);
  const press = (frame, key) => frame.handlers.on_key_down({ key }, cx);
  press(menu.render(), "down");
  const first = terms.findIndex(k => k.address === "first");
  terms.splice(first, 0, kid("inserted"));
  const inserted = menu.render();
  press(inserted, "enter");
  assert.deepEqual(take(), [["close", "kid-list"], ["terminal.peek", { terminal: "first" }]], "insertion keeps the highlighted address");

  menu = load(...parts);
  const stale = menu.render();
  press(stale, "down");
  terms.splice(first, 1);
  press(stale, "enter");
  find(stale, "kid-inserted").handlers.on_click({}, cx);
  find(stale, "kid-inserted").handlers["on_mouse_down:right"]({}, cx);
  assert.deepEqual(take(), [], "the terminal that left can't be peeked or opened in the agent menu even before redraw");
  press(menu.render(), "enter");
  assert.deepEqual(take(), [], "nothing takes over the highlight");
  // Losing a highlighted agent during a redraw also clears it without a preceding action.
  press(menu.render(), "down");
  terms.splice(first, 1);
  press(menu.render(), "enter");
  assert.deepEqual(take(), []);
  terms.splice(first, 1);
  props = { pane: "p2" };
}

// Split, the panes beside the focused one recede, as T3's split terminals do, with no ring: their icon, name and folder a step
// down, back up while hovered. The buttons keep full opacity.
{
  props = { pane: "p2" };
  const step = () => ["ph-icon-p2", "ph-name-p2", "ph-folder-p2"].map((id) => find(header.render(), id)?.style.opacity);
  header.hovered = false;
  assert.deepEqual(step(), [0.5, 0.5, 0.5], "beside the focused one: a step down");
  pane.focused = true;
  assert.deepEqual(step(), [undefined, undefined, undefined], "the focused one as it is");
  pane.focused = false;
  header.hovered = true;
  assert.deepEqual(step(), [undefined, undefined, undefined], "hovered, it's back up");
}

props = { pane: "missing" };
assert.equal(find(header.render(), "pane-head-p2"), null);

// The branch and how far it is from its remote, after the folder: the name always, the arrows when git knows.
async function branchCases() {
  const settle = async () => { for (let i = 0; i < 4; i++) await new Promise(setImmediate); };
  props = { pane: "p2" };
  pane.branch = "main";
  {
    gitAnswer = { code: 0, stdout: "2\t1\n", stderr: "" };
    gitCalls.length = 0;
    const head = load(...parts);
    head.render();
    await settle();
    const words = strings(head.render());
    assert.ok(words.includes("main"), "the branch's name is drawn");
    assert.ok(words.includes("↑2"), "two commits ahead");
    assert.ok(words.includes("↓1"), "one commit behind");
    const name = find(head.render(), "ph-branch-p2");
    assert.equal(name.style.min_w, 0, "a long branch name shrinks instead of pushing the path away");
    assert.ok("truncate" in name.style, "and is cut short");
    assert.deepEqual(gitCalls.map((c) => c[2]), [{ cwd: "/home/me/project", on: "vps" }], "asked of the machine the pane's space is on");
    // The arrows keep the colours the sidebar gives them: up green, down red.
    const colourOf = (id) => find(head.render(), id).items.map((c) => c.style?.text_color).find(Boolean);
    assert.equal(colourOf("ph-ahead-p2"), "#55ff55", "the ahead arrow is green");
    assert.equal(colourOf("ph-behind-p2"), "#ff5555", "the behind arrow is red");
    // The arrows say how many, in the sidebar's words.
    find(head.render(), "ph-ahead-p2").handlers.on_hover(true, cx);
    find(head.render(), "tip-over-ph-ahead-p2").handlers.on_hover(true, cx);
    later();
    assert.ok(texts(find(head.render(), "tip-ph-ahead-p2")).includes("2 commits to push"), "the ahead arrow says how many to push");
    find(head.render(), "ph-behind-p2").handlers.on_hover(true, cx);
    find(head.render(), "tip-over-ph-behind-p2").handlers.on_hover(true, cx);
    later();
    assert.ok(texts(find(head.render(), "tip-ph-behind-p2")).includes("1 commit to pull"), "the behind arrow says how many to pull");
  }
  {
    gitAnswer = { code: 128, stdout: "", stderr: "fatal: no upstream configured for branch 'main'" };
    const head = load(...parts);
    head.render();
    await settle();
    const words = strings(head.render());
    assert.ok(words.includes("main"), "no upstream: the branch is still drawn");
    assert.ok(!words.some((w) => w.startsWith("↑") || w.startsWith("↓")), "no upstream: no arrows");
  }
  {
    gitAnswer = { code: 128, stdout: "", stderr: "fatal: not a git repository (or any of the parent directories): .git" };
    const head = load(...parts);
    head.render();
    await settle();
    const words = strings(head.render());
    assert.ok(!words.includes("main"), "not a repository: no branch");
    assert.ok(!words.some((w) => w.startsWith("↑") || w.startsWith("↓")), "not a repository: no arrows");
  }
  {
    // Herdr knows no branch: git's answer is not the header's to show.
    gitAnswer = { code: 0, stdout: "2\t1\n", stderr: "" };
    const head = load(...parts);
    pane.branch = null;
    head.render();
    await settle();
    const words = strings(head.render());
    assert.ok(!words.includes("main"), "no branch: the header names no branch");
    assert.ok(!words.some((w) => w.startsWith("↑") || w.startsWith("↓")), "no branch: no arrows, though git answered");
    pane.branch = "main";
  }
  {
    // One promise, one .then: however often the frame asks, the answer is told once.
    gitAnswer = { code: 0, stdout: "2\t1\n", stderr: "" };
    const head = load(...parts);
    const facts = head.git, wrapped = new Map();
    let thens = 0;
    const settled = facts.settled.bind(facts);
    facts.settled = (on, cwd) => {
      const promise = settled(on, cwd);
      let told = wrapped.get(promise);
      if (!told) { told = { then: (...a) => { thens++; return promise.then(...a); } }; wrapped.set(promise, told); }
      return told;
    };
    head.render();
    head.render();
    head.render();
    assert.equal(thens, 1, "the same promise is told once, however many frames asked for it");
    await settle();
  }
  {
    // The agent in this pane: how much context it has used, read from the session file of its directory.
    pane.branch = null;
    sessionAnswer = { code: 0, stdout: "0\x01/home/me/project\x01" + JSON.stringify(usage) + "\0", stderr: "" };
    agentList = [{ address: "t2", pane: "p2", space: "s1", program: { key: "claude" } }];
    const head = load(...parts);
    head.render();
    await settle();
    assert.ok(strings(head.render()).includes("3.5k"), "the header says how much context the agent has used");
    find(head.render(), "ph-context-p2").handlers.on_hover(true, cx);
    find(head.render(), "tip-over-ph-context-p2").handlers.on_hover(true, cx);
    later();
    assert.ok(texts(find(head.render(), "tip-ph-context-p2")).includes("Context used by this agent (from its session file)"), "the readout says where its number comes from");
    // One answer, one tell: however many frames asked for it, the answer is told once.
    const fresh = load(...parts);
    const facts = fresh.readout, wrapped = new Map();
    let thens = 0;
    const refresh = facts.refresh.bind(facts);
    facts.refresh = (agents) => {
      const promise = refresh(agents);
      if (!promise) return null;
      let told = wrapped.get(promise);
      if (!told) { told = { then: (...a) => { thens++; return promise.then(...a); } }; wrapped.set(promise, told); }
      return told;
    };
    fresh.render();
    fresh.render();
    fresh.render();
    assert.equal(thens, 1, "the answer is told once, however many frames asked for it");
    await settle();
    // An agent whose directory has no session file says nothing: no number, and not a zero either.
    sessionAnswer = { code: 0, stdout: "", stderr: "" };
    const bare = load(...parts);
    bare.render();
    await settle();
    assert.equal(find(bare.render(), "ph-context-p2"), null, "no session file: the header says no context");
    assert.ok(!strings(bare.render()).includes("0"), "and no zero either");
    // A pane with no agent in it says nothing: no number, and no probe.
    const before = gitCalls.length;
    agentList = [];
    const plain = load(...parts);
    plain.render();
    await settle();
    assert.ok(!strings(plain.render()).includes("3.5k"), "a pane with no agent in it says nothing");
    assert.equal(gitCalls.length, before, "and is not asked about");
  }
  pane.branch = null;
  props = { pane: "missing" };
}

branchCases()
  .then(() => console.log("ok: a lone pane keeps zoom and close; focus, both splits and close target their own pane; names follow the shared rule, a mod pane's its own title and icon; no right-end status mark or snooze timer; sub-agents' button marks working descendants and opens their nested list; a missing pane renders nothing; the header shows the branch and its distance from the remote."))
  .catch((e) => { console.error(e); process.exit(1); });
