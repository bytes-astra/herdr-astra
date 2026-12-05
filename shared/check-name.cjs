// What a terminal is on (name.js) in a fake herdr: the one rule for Inbox cards, the agents list, tabs and pane headers,
// and the names a screen share masks of what name.js, project.js and details.js make.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const kit = require("./check-kit.js");
const { strip } = kit;
const element = kit.elements();

const program = { name: "Pi", key: "pi", agent: true };
const pane = { pane: "p2", terminal: "t2", tab: "b", title: "pi", cwd: "/home/me/project", program, status: "working" };
const shell = { pane: "p3", terminal: "t3", tab: "b", title: "me@mac: ~/project", cwd: "/home/me/project", program: { name: "zsh", key: "shell", shell: true }, status: null };
const notes = { pane: "p4", terminal: null, mod: "notes-pane", tab: "b", title: "notes-pane", cwd: null };
const tab = { id: "b", name: "Release", named: true };
let tabList = [tab];
let terms = [{ address: "t2", state: "live", status: "working", program, labels: {} }, { address: "t3", state: "live", status: null, program: shell.program, labels: {} }], agentList = [];
const sharedValues = {}, reads = { terminals: 0, spaces: 0, agents: 0 };
const lists = {
  terminals: () => { reads.terminals++; return [...terms]; },
  spaces: () => { reads.spaces++; return [{ id: "s1", name: "project", tabs: tabList }]; },
  agents: () => { reads.agents++; return agentList; },
};
const context = vm.createContext({
  ...lists, shared: (k) => sharedValues[k] ?? null, setShared: (k, v) => { sharedValues[k] = v; },
  image: (src) => element("image", src), svg: (src) => element("svg", src), div: () => element(),
  v_flex: () => element(), h_flex: () => element(), checking: () => false, settings: () => ({}),
  run() {}, exec: async () => ({ stdout: "", code: 0 }), readTextFile: async () => null, appHome: () => "", panes: () => [],
  Buffer, createHash: require("node:crypto").createHash, Date,
});
const src = ["store.js", "mask.js", "color.js", "project.js", "details.js", "name.js"]
  .map((f) => strip(fs.readFileSync(path.join(__dirname, f), "utf8"))).join("\n");
vm.runInContext(src + "\nglobalThis.name = { namer, programOf, modStatus, projectMark, detailsLine, setMask };", context);
const { namer, programOf, modStatus, projectMark, detailsLine, setMask } = context.name;
const named = (x = pane) => namer()(x);

// A caller that has read the lists for its own draw hands them in: each read copies every terminal, space or agent, and a
// pane header, a tab bar and both sidebars each name what they draw.
{
  const held = { terminals: lists.terminals(), spaces: lists.spaces(), agents: lists.agents() };
  reads.terminals = reads.spaces = reads.agents = 0;
  assert.equal(namer(held)(pane), "Release");
  assert.deepEqual(reads, { terminals: 0, spaces: 0, agents: 0 }, "handed the draw's lists, it reads none again");
  assert.equal(namer({ terminals: held.terminals })(pane), "Release");
  assert.deepEqual(reads, { terminals: 0, spaces: 1, agents: 1 }, "it reads only what it wasn't handed");
  reads.terminals = reads.spaces = reads.agents = 0;
  assert.equal(namer()(pane), "Release");
  assert.deepEqual(reads, { terminals: 1, spaces: 1, agents: 1 }, "handed nothing, it reads each once");
}

// Pi's session, else (agents only) a named tab, else a telling title, else the program.
// When alone in a named tab, the tab's name beats a telling title.
pane.title = "✳ Ship release";
agentList = [{ address: "t2", tab: "b" }];
assert.equal(named(), "Release", "lone top-level agent in a named tab keeps the tab name over a telling title");
terms[0].labels["pi.session"] = "Fix login";
assert.equal(named(), "Fix login");
delete terms[0].labels["pi.session"];

// Split tab with two top-level agents: telling titles beat the tab name so each shows its own,
// while unnamed agents (such as Pi without a session) fall back to the named tab.
{
  const claude = { name: "Claude Code", key: "claude", agent: true };
  const opencode = { name: "OpenCode", key: "opencode", agent: true };
  const piA = { pane: "p2", terminal: "t2", tab: "b", title: "π - project", cwd: "/home/me/project", program, status: "working" };
  const piB = { pane: "p5", terminal: "t5", tab: "b", title: "pi", cwd: "/home/me/project", program, status: "idle" };
  terms.push({ address: "t5", state: "live", status: "idle", program, labels: {} });
  agentList = [{ address: "t2", tab: "b" }, { address: "t5", tab: "b" }];
  assert.equal(named(piA), "Release", "first unnamed Pi in a split named tab keeps the tab name");
  assert.equal(named(piB), "Release", "second unnamed Pi in a split named tab keeps the tab name");

  // Two agents with telling titles each keep their own title instead of sharing the tab name.
  const tellingA = { ...piA, program: claude, title: "✳ Fix auth" };
  const tellingB = { ...piB, program: opencode, title: "OC | Ship release" };
  assert.equal(named(tellingA), "Fix auth", "telling title beats tab name in a shared tab");
  assert.equal(named(tellingB), "Ship release", "second telling title keeps its own name in a shared tab");

  // One telling title and one untitled: the telling one uses its title, the untitled falls back to the tab name.
  assert.equal(named(tellingA), "Fix auth");
  assert.equal(named(piB), "Release", "untitled peer still falls back to the named tab");

  // A Pi with pi.session in a split tab still prioritizes its session name.
  terms[0].labels["pi.session"] = "Fix login";
  assert.equal(named(piA), "Fix login", "pi.session still wins in a split tab");
  assert.equal(named(piB), "Release", "peer without session still falls back to the named tab");
  delete terms[0].labels["pi.session"];

  // A sub-agent beside its parent leaves the tab name to the parent and never inherits it.
  terms.at(-1).parent = "t2";
  assert.equal(named(tellingA), "Release", "parent stays lone top-level agent so tab name beats its telling title");
  assert.equal(named(piB), "Pi", "same-tab sub-agent never inherits its tab's name");

  // A sub-agent in its own separate named tab still never inherits the tab name.
  const kidTab = { id: "b2", name: "Worker tab", named: true };
  tabList = [tab, kidTab];
  agentList = [{ address: "t2", tab: "b" }, { address: "t5", tab: "b2" }];
  assert.equal(named({ ...piB, tab: "b2" }), "Pi", "separate-tab sub-agent never inherits its tab's name");
  assert.equal(named({ ...tellingB, tab: "b2" }), "Ship release", "separate-tab sub-agent uses its telling title");
  tabList = [tab];

  // An agent spawned from a live non-agent shell counts as a top-level agent.
  terms[0].parent = "t3";
  terms.pop();
  agentList = [{ address: "t2", tab: "b" }];
  assert.equal(named(tellingA), "Release", "shell-spawned agent alone in a named tab is top-level");
  delete terms[0].parent;

  // Grandchild agent whose root exited but whose middle pane-less parent is a live sub-agent stays a sub-agent.
  terms.push(
    { address: "t0", state: "exited", status: "idle", program, labels: {} },
    { address: "t1", parent: "t0", state: "live", status: "working", program, labels: {} },
    { address: "t6", parent: "t1", state: "live", status: "idle", program, labels: {} },
  );
  const grand = { pane: "p6", terminal: "t6", tab: "b2", title: "pi", cwd: "/home/me/project", program, status: "idle" };
  tabList = [tab, kidTab];
  agentList = [{ address: "t6", tab: "b2" }];
  assert.equal(named(grand), "Pi", "grandchild under a live pane-less sub-agent never inherits tab name");
  terms.splice(terms.length - 3, 3);
  tabList = [tab];

  // Parent cycle between non-agent shells terminates cleanly and treats the agent as top-level.
  terms.push({ address: "s-loop", parent: "t3", state: "live", status: null, program: shell.program, labels: {} });
  terms[1].parent = "s-loop";
  terms[0].parent = "s-loop";
  agentList = [{ address: "t2", tab: "b" }];
  assert.equal(named(tellingA), "Release", "cycle in non-agent parents does not loop or mark agent as sub-agent");
  delete terms[0].parent; delete terms[1].parent; terms.pop();
  agentList = [];
}
pane.title = "pi";

tab.named = false; pane.title = "π - Ship release - project";
assert.equal(named(), "Ship release");
pane.title = "π - project";
assert.equal(named(), "Pi", "Pi's unnamed title is only its folder, which the space already says");
pane.title = "⠋ project";
assert.equal(named(), "Pi", "nor Codex's: its spinner and project");
pane.title = "OC | Ship release";
assert.equal(named(), "Pi", "another agent's mark left behind in the same terminal is ignored");
pane.program = { name: "OpenCode", key: "opencode", agent: true };
assert.equal(named(), "Ship release");
pane.program = program;
pane.title = "✳ Ship release";
assert.equal(named(), "Ship release");
pane.title = "pi";
assert.equal(named(), "Pi");
terms[0].labels["pi.session"] = "Fix login"; pane.title = "π - Fix login - project";
pane.program = { name: "Git Changes", key: "lazygit", agent: false };
assert.equal(named(), "Git Changes", "lazygit after Pi in the same shell: Pi's session and title are left behind");
pane.title = "OC | old";
assert.equal(named(), "Git Changes", "lazygit after OpenCode in the same shell: OpenCode's title is left behind");
pane.program = null;
assert.equal(named(), "t2", "null program after OpenCode ignores leftover mark");
pane.title = "π - jinjiebewater";
assert.equal(named(), "t2", "null program after Pi ignores leftover mark");
for (const other of [
  { name: "Antigravity", key: "antigravity", agent: true },
  { name: "Claude Code", key: "claude", agent: true },
]) {
  pane.program = other;
  pane.title = "π - jinjiebewater";
  assert.equal(named(), other.name, `${other.name} after Pi in the same terminal ignores leftover Pi mark`);
  pane.title = "OC | old";
  assert.equal(named(), other.name, `${other.name} after OpenCode in the same terminal ignores leftover OpenCode mark`);
}
pane.program = program; delete terms[0].labels["pi.session"];

// A shell: its prompt's title and its own address tell nothing.
tab.named = true;
assert.equal(named(shell), "zsh");
shell.title = "t3";
assert.equal(named(shell), "zsh");

// A mod pane: the title, icon and status its mod gives for its tab; another tab's isn't its own.
assert.equal(named(notes), "notes-pane");
sharedValues["notes-pane.titles"] = { a: "notes · other", b: "notes · fix" };
assert.equal(named(notes), "notes · fix");
assert.equal(programOf(notes), null);
sharedValues["notes-pane.program"] = { icon: "mods/notes-pane/logo.svg", tint: false };
assert.equal(programOf(notes).icon, "mods/notes-pane/logo.svg");
assert.equal(programOf(pane), program);
sharedValues["notes-pane.status"] = { a: "working" };
assert.equal(modStatus(notes), null);
sharedValues["notes-pane.status"] = { b: "blocked" };
assert.equal(modStatus(notes), "blocked");

// A screen share masks the names where they are made: name.js's every name, a space's letters, and the lines a caller
// says are a name. What a caller doesn't name is left alone.
{
  const t = { background: "#000000", dim: "#9ca3af", foreground: "#ffffff" };
  tab.named = false;
  pane.program = program;
  pane.title = "\u2733 Ship release";
  agentList = [];
  terms[0].labels = {};
  assert.equal(named(), "Ship release", "off, a terminal is named as before");
  setMask(true);
  assert.equal(named(), "agent", "on, a terminal is named by a placeholder");
  assert.equal(named().includes("Ship release"), false, "on, its own name never comes through");
  // A space whose name is the placeholder word itself: masked to it, it would show the whole name.
  pane.title = "agent";
  assert.equal(named(), "\u00b7", "on, a name that is the placeholder shows nothing");
  pane.title = "\u2733 Ship release";

  const mark = projectMark("mods/astra-x", { id: "s1", name: "Acme", folder: "/acme" }, 16, t, [], true);
  assert.deepEqual(kit.strings(mark), ["\u00b7"], "on, a space's mark spells none of its name");
  assert.equal(kit.walk(mark).some((n) => n.kind === "image"), false, "on, nor shows a project's icon");
  assert.equal(mark.style.size, 16, "on, the mark keeps its size");

  assert.equal(kit.strings(detailsLine(t, element(), "acme", "space")).join(""), "space", "on, a line that names a space is masked");
  assert.equal(kit.strings(detailsLine(t, element(), "acme", "space")).join("").includes("acme"), false);
  assert.equal(kit.strings(detailsLine(t, element(), "main")).join(""), "main", "on, a line with no kind is left as it is");
  setMask(false);
  assert.equal(kit.strings(detailsLine(t, element(), "acme", "space")).join(""), "acme", "off, a line keeps its own text");
}

console.log("ok: one name for a terminal everywhere, from the lists its caller already read; a screen share masks the names.");

// A session's own title names the work when the terminal only numbers it, and it goes before the program's name.
{
  const loose = { pane: "p9", terminal: "t9", tab: "c", title: "t9", cwd: "/home/me/project", program: { name: "Claude Code", key: "claude", agent: true }, status: "working" };
  tabList = [{ id: "c", name: "", named: false }];
  assert.equal(named(loose), "Claude Code", "with nothing to say, the program names it");
  sharedValues["astra.sessionTitles"] = { "/home/me/project": "Read the docs" };
  assert.equal(named(loose), "Read the docs", "a session's own title names it");
  setMask(true);
  assert.equal(named(loose), "agent", "and a shared screen hides it with the rest");
  setMask(false);
  delete sharedValues["astra.sessionTitles"];
  tabList = [tab];
}