// mask.js in a fake herdr: the switch's state, and a name that is never shown whole.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { strip } = require("./check-kit.js");

const state = {};
const src = ["store.js", "mask.js"].map((f) => strip(fs.readFileSync(path.join(__dirname, f), "utf8"))).join("\n")
  + "\nglobalThis.mask = { KEY, maskOn, setMask, maskLabel, maskText };";
const context = vm.createContext({ shared: (k) => state[k] ?? null, setShared: (k, v) => { state[k] = v; } });
vm.runInContext(src, context);
const { KEY, maskOn, setMask, maskLabel, maskText } = context.mask;

// The key is persisted, so its name is pinned here: renaming it drops what the person has saved.
assert.equal(KEY.maskNames, "astra.maskNames");

// The switch: off until it's set, and only a true turns it on.
assert.equal(maskOn(), false);
setMask(true);
assert.equal(maskOn(), true);
assert.equal(state[KEY.maskNames], true);
setMask("on");
assert.equal(maskOn(), false, "only a true is on");
setMask(false);
assert.equal(maskOn(), false);

// A masked name is never shown whole: the placeholder is one of five fixed ones, it isn't the name, and the name isn't
// in it. A stretch of the name in the placeholder is a coincidence, not the name: "space" and "place" share "pa".
const PLACEHOLDERS = ["space", "agent", "machine", "~/…", "·"];
// A directory's name is its last part: the path before it is what the placeholder stands for.
const nameOf = (text) => (text.includes("/") ? text.split("/").filter(Boolean).at(-1) ?? text : text);
const noTrace = (masked, original) => {
  assert.ok(PLACEHOLDERS.includes(masked), masked + ": a fixed placeholder");
  assert.notEqual(masked, original, "the placeholder is not the name");
  assert.equal(masked.includes(nameOf(original)), false, masked + ' shows "' + nameOf(original) + '"');
};

assert.equal(maskLabel("herdr-astra"), "space");
noTrace(maskLabel("herdr-astra"), "herdr-astra");
assert.equal(maskLabel("/Users/hugh/Projects/x"), "~/…");
noTrace(maskLabel("/Users/hugh/Projects/x"), "/Users/hugh/Projects/x");
assert.equal(maskLabel("~/Projects/x"), "~/…");
noTrace(maskLabel("~/Projects/x"), "~/Projects/x");
assert.equal(maskLabel("Claude", "agent"), "agent");
noTrace(maskLabel("Claude", "agent"), "Claude");
assert.equal(maskLabel("build-box", "machine"), "machine");
noTrace(maskLabel("build-box", "machine"), "build-box");
assert.equal(maskLabel("anything else", "note"), "·");
assert.equal(maskLabel("", "space"), "·", "no name, nothing to mask");
assert.equal(maskLabel(null), "·");

// A name that is a placeholder itself: masked to that word, it would show the whole name, so it falls back to "·".
assert.equal(maskLabel("space"), "·");
assert.equal(maskLabel("agent", "agent"), "·");
assert.equal(maskLabel("machine", "machine"), "·");
assert.equal(maskLabel("~/…"), "·");
for (const [name, kind] of [["space"], ["agent", "agent"], ["machine", "machine"], ["~/…"]])
  noTrace(kind ? maskLabel(name, kind) : maskLabel(name), name);

// A name that only shares a stretch with a placeholder keeps its type: the placeholder doesn't show the name.
assert.equal(maskLabel("workspace"), "space");
assert.equal(maskLabel("place"), "space");
assert.equal(maskLabel("machine"), "space");
for (const name of ["workspace", "place", "machine"]) noTrace(maskLabel(name), name);
// "ace" is a name of its own inside "space": the placeholder shows it whole, so it falls back like the others.
assert.equal(maskLabel("ace"), "·");

// The switch decides: on masks, off leaves the name as it was.
setMask(true);
assert.equal(maskText("herdr-astra"), "space");
assert.equal(maskText("/Users/hugh/Projects/x"), "~/…");
assert.equal(maskText("agent", "agent"), "·");
setMask(false);
assert.equal(maskText("herdr-astra"), "herdr-astra");
assert.equal(maskText("/Users/hugh/Projects/x"), "/Users/hugh/Projects/x");
assert.equal(maskText("agent", "agent"), "agent");
console.log("ok: the switch masks names, and no masked name is shown whole.");
