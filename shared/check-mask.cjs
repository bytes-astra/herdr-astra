// mask.js in a fake herdr: the switch's state, and a name that leaves nothing of itself behind.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { strip } = require("./check-kit.js");

const state = {};
const src = strip(fs.readFileSync(path.join(__dirname, "mask.js"), "utf8"))
  + "\nglobalThis.mask = { MASK_KEY, maskOn, setMask, maskLabel, maskText };";
const context = vm.createContext({ shared: (k) => state[k] ?? null, setShared: (k, v) => { state[k] = v; } });
vm.runInContext(src, context);
const { MASK_KEY, maskOn, setMask, maskLabel, maskText } = context.mask;

// The switch: off until it's set, and only a true turns it on.
assert.equal(MASK_KEY, "astra.mask-names");
assert.equal(maskOn(), false);
setMask(true);
assert.equal(maskOn(), true);
assert.equal(state[MASK_KEY], true);
setMask("on");
assert.equal(maskOn(), false, "only a true is on");
setMask(false);
assert.equal(maskOn(), false);

// A placeholder is one of five fixed ones, and no run of the name survives in it: nothing of the length or the initials.
const PLACEHOLDERS = ["space", "agent", "machine", "~/\u2026", "\u00b7"];
const keeps = (masked, original) => {
  assert.ok(PLACEHOLDERS.includes(masked), masked + ": a fixed placeholder");
  for (let i = 0; i < original.length; i++)
    for (let j = i + 2; j <= original.length; j++)
      assert.equal(masked.includes(original.slice(i, j)), false, masked + ' keeps "' + original.slice(i, j) + '" of "' + original + '"');
};

assert.equal(maskLabel("herdr-astra"), "space");
keeps(maskLabel("herdr-astra"), "herdr-astra");
assert.equal(maskLabel("/Users/hugh/Projects/x"), "~/\u2026");
keeps(maskLabel("/Users/hugh/Projects/x"), "/Users/hugh/Projects/x");
assert.equal(maskLabel("Claude", "agent"), "agent");
keeps(maskLabel("Claude", "agent"), "Claude");
assert.equal(maskLabel("build-box", "machine"), "machine");
keeps(maskLabel("build-box", "machine"), "build-box");
assert.equal(maskLabel("anything else", "note"), "\u00b7");
assert.equal(maskLabel("", "space"), "\u00b7", "no name, nothing to mask");
assert.equal(maskLabel(null), "\u00b7");

// The switch decides: on masks, off leaves the name as it was.
setMask(true);
assert.equal(maskText("herdr-astra"), "space");
assert.equal(maskText("/Users/hugh/Projects/x"), "~/\u2026");
assert.equal(maskText("herdr-astra", "agent"), "agent");
setMask(false);
assert.equal(maskText("herdr-astra"), "herdr-astra");
assert.equal(maskText("/Users/hugh/Projects/x"), "/Users/hugh/Projects/x");
console.log("ok: the switch masks names and leaves nothing of them behind.");
