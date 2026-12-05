// context-readout.js in a fake herdr: one readout for every agent, kept, refreshed, and shared by every mod's copy.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { spawnSync } = require("node:child_process");

const kit = require("./check-kit.js");
const source = kit.bundle((file) => fs.readFileSync(path.join(__dirname, file), "utf8"), "context-readout.js");

// The transcripts the probe reads, in a home of its own, so the real ones are never touched.
const home = fs.mkdtempSync(path.join(os.tmpdir(), "astra-readout-"));
const claudeHome = path.join(home, "claude"), codexHome = path.join(home, "codex");
const calls = [];
let broken = false;
const exec = (cmd, args, options = {}) => {
  calls.push({ cmd, args, options });
  if (broken) return { code: 1, stdout: "", stderr: "" };
  const run = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, HOME: home, CLAUDE_CONFIG_DIR: claudeHome, CODEX_HOME: codexHome } });
  return { code: run.status ?? 1, stdout: run.stdout ?? "", stderr: run.stderr ?? "" };
};

// Claude Code names a project's folder after its path: every character but letters and digits becomes a dash.
const wide = (cwd) => cwd.replace(/[^a-zA-Z0-9]/g, "-");
const write = (cwd, usage, model = "claude-test") => {
  const file = path.join(claudeHome, "projects", wide(cwd), "s.jsonl");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ type: "assistant", cwd, message: { role: "assistant", model, usage } }) + "\n");
};
write("/work/one", { input_tokens: 1000, cache_read_input_tokens: 2000, cache_creation_input_tokens: 500 });
write("/work/two", { input_tokens: 812 });

const spaces = () => [{ id: "s1", machine: null }];
const panes = () => [{ pane: "p1", cwd: "/work/one" }, { pane: "p2", cwd: "/work/two" }, { pane: "p3", cwd: "/work/none" }];
const agent = (address, pane, space = "s1") => ({ address, pane, space, program: { key: "claude" } });

// Two copies of the module in one context, as two mods have them: their own scopes, one globalThis.
function harness() {
  const clock = { at: 1000 };
  const ctx = vm.createContext({ Date: { now: () => clock.at } });
  vm.runInContext(source + "\nglobalThis.copy1 = { contextReadout, formatTokens };", ctx, { filename: "context-readout.js" });
  vm.runInContext("(() => {\n" + source + "\nglobalThis.copy2 = { contextReadout, formatTokens };\n})();", ctx, { filename: "context-readout.js" });
  return { ctx, clock };
}

async function check() {
  const { ctx, clock } = harness();
  const one = ctx.copy1.contextReadout({ exec, spaces, panes });

  // Nothing is read before a probe, and reading sends no command.
  assert.equal(one.read([agent("t1", "p1")]).size, 0, "nothing is read before a probe");
  assert.equal(calls.length, 0, "reading sends no command");

  // The number comes from the session file of the agent's directory.
  await one.refresh([agent("t1", "p1")]);
  assert.equal(calls.length, 1, "one probe for the agent's directory");
  const got = one.read([agent("t1", "p1")]).get("t1");
  assert.equal(got?.tokens, 3500, "the number the transcript says");
  assert.equal(got?.model, "claude-test", "and the model that said it");

  // A number that is still good is not probed again.
  await one.refresh([agent("t1", "p1")]);
  assert.equal(calls.length, 1, "a fresh number is not probed again");

  // Two refreshes while a probe is in flight are one probe, and the same promise: a caller tells one answer once.
  const first = one.refresh([agent("t1", "p2")]);
  const second = one.refresh([agent("t1", "p2")]);
  assert.equal(first, second, "the in-flight probe is the same promise every time");
  assert.equal(calls.length, 2, "one probe for the two refreshes");
  await Promise.all([first, second]);
  assert.equal(calls.length, 2, "and no more");
  assert.equal(one.read([agent("t1", "p2")]).get("t1")?.tokens, 812, "the other directory's own number");

  // Another mod's copy reads the same cache and sends no command of its own.
  const two = ctx.copy2.contextReadout({ exec, spaces, panes });
  assert.equal(two.read([agent("t1", "p1")]).get("t1")?.tokens, 3500, "the second copy reads the shared cache");
  assert.equal(calls.length, 2, "and sends no second command");
  await two.refresh([agent("t1", "p1")]);
  assert.equal(calls.length, 2, "and probes nothing while the number is good");

  // An expired number is still read, and only a refresh probes again.
  clock.at += 61000;
  assert.equal(one.read([agent("t1", "p1")]).get("t1")?.tokens, 3500, "the old number is still read");
  await one.refresh([agent("t1", "p1")]);
  assert.equal(calls.length, 3, "an expired number is probed again");

  // A probe that fails keeps the old number.
  broken = true;
  clock.at += 61000;
  await one.refresh([agent("t1", "p1")]);
  assert.equal(calls.length, 4, "the expired number was probed");
  assert.equal(one.read([agent("t1", "p1")]).get("t1")?.tokens, 3500, "a failed probe keeps the old number");
  const afterFail = calls.length;
  await one.refresh([agent("t1", "p1")]);
  assert.equal(calls.length, afterFail, "a failed probe is not sent again while the answer stands");
  broken = false;

  // A directory with no transcript is asked once, not once a frame.
  const beforeNone = calls.length;
  await one.refresh([agent("t11", "p3")]);
  assert.equal(calls.length, beforeNone + 1, "the directory is asked once");
  await one.refresh([agent("t11", "p3")]);
  assert.equal(calls.length, beforeNone + 1, "and not asked again while the answer stands");
  assert.equal(one.read([agent("t11", "p3")]).size, 0, "a directory with no transcript has no number");

  // Two agents in one directory share a number: it is the directory's file, not the agent's.
  const same = one.read([agent("t1", "p1"), agent("t2", "p1")]);
  assert.equal(same.get("t1")?.tokens, 3500);
  assert.equal(same.get("t2")?.tokens, 3500, "the same directory, the same number");

  // A machine that can't be named: the agent has no number and is not probed.
  const before = calls.length;
  assert.equal(one.read([agent("t9", "p1", "gone")]).size, 0, "an agent whose machine is unknown gets no number");
  await one.refresh([agent("t9", "p1", "gone")]);
  assert.equal(calls.length, before, "and is not probed on any machine");

  // An agent with no pane has no directory to read.
  assert.equal(one.read([agent("t10", "nowhere")]).size, 0, "an agent with no pane gets no number");

  // The number as it is written.
  assert.equal(ctx.copy1.formatTokens(999), "999");
  assert.equal(ctx.copy1.formatTokens(1000), "1k");
  assert.equal(ctx.copy1.formatTokens(3500), "3.5k");
  assert.equal(ctx.copy1.formatTokens(1500000), "1.5M");

  console.log("ok: one readout for every agent, kept, refreshed and shared by every mod's copy.");
}

check().catch((e) => { console.error(e); process.exit(1); });
