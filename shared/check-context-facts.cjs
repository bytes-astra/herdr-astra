// context-facts.js in a fake herdr: fake transcripts on disk, read by the module's own shell script.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { spawnSync } = require("node:child_process");

const kit = require("./check-kit.js");
const source = kit.bundle((file) => fs.readFileSync(path.join(__dirname, file), "utf8"), "context-facts.js")
  + "\nglobalThis.contextFacts = contextFacts;";

const scope = vm.createContext({});
vm.runInContext(source, scope, { filename: "context-facts.js" });
const { contextFacts } = scope;

// The machine the transcripts are on: its own Claude and Codex homes, so the real files are never touched.
const home = fs.mkdtempSync(path.join(os.tmpdir(), "astra-context-"));
const claudeHome = path.join(home, "claude"), codexHome = path.join(home, "codex");
const calls = [];
const exec = (cmd, args, options = {}) => {
  calls.push({ cmd, args, options });
  const run = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, env: { ...process.env, HOME: home, CLAUDE_CONFIG_DIR: claudeHome, CODEX_HOME: codexHome } });
  return { code: run.status ?? 1, stdout: run.stdout ?? "", stderr: run.stderr ?? "" };
};

const spaces = () => [
  { id: "s1", machine: null, tabs: [{ id: "b1" }] },
  { id: "s2", machine: "vps", tabs: [{ id: "b2" }] },
];

const now = Date.now() / 1000;
const write = (file, lines, age = 10) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, lines.join("\n") + "\n");
  const at = now - age;
  fs.utimesSync(file, at, at);
};

// Claude Code names a project's folder after its path: every character but letters and digits is a dash. The rule the
// brief gives literally (only the slashes) names another folder, and a transcript in either one has to be found.
const wide = (cwd) => cwd.replace(/[^a-zA-Z0-9]/g, "-");
const literal = (cwd) => cwd.replace(/\//g, "-");
const claude = (cwd, usage, model = "claude-test") => ({ type: "assistant", ...(cwd ? { cwd } : {}), message: { role: "assistant", model, usage } });
const codex = (cwd, usage, model = "codex-test") => [
  ...(cwd ? [{ type: "session_meta", payload: { cwd, id: "id-" + cwd } }] : []),
  { type: "token_usage_record", payload: { model, usage } },
];

write(path.join(claudeHome, "projects", wide("/work/one"), "s1.jsonl"), [
  JSON.stringify(claude("/work/one", { input_tokens: 1000, cache_read_input_tokens: 2000, cache_creation_input_tokens: 500, output_tokens: 50 })),
]);
write(path.join(codexHome, "sessions", "2026", "12", "05", "rollout-a.jsonl"),
  codex("/work/two", { input_tokens: 4000, cached_input_tokens: 1500, output_tokens: 200, total_tokens: 4200 }).map(JSON.stringify), 20);
write(path.join(codexHome, "sessions", "2026", "12", "05", "rollout-b.jsonl"),
  codex("/work/three", { input_tokens: 400, output_tokens: 50 }).map(JSON.stringify), 30);
write(path.join(codexHome, "sessions", "2026", "12", "05", "rollout-nocwd.jsonl"),
  codex(null, { input_tokens: 999, output_tokens: 1, total_tokens: 1000 }).map(JSON.stringify), 5);
write(path.join(codexHome, "sessions", "2026", "12", "05", "rollout-old.jsonl"),
  codex("/work/old", { input_tokens: 5, output_tokens: 5, total_tokens: 10 }).map(JSON.stringify), 40 * 86400);
// Two paths that name the same folder: the transcripts say which one they are.
write(path.join(claudeHome, "projects", wide("/a-b/c"), "x.jsonl"), [JSON.stringify(claude("/a-b/c", { input_tokens: 10 }))], 20);
write(path.join(claudeHome, "projects", wide("/a/b-c"), "y.jsonl"), [JSON.stringify(claude("/a/b-c", { input_tokens: 20 }))], 5);
// A transcript only in the folder the literal rule names.
write(path.join(claudeHome, "projects", literal("/work/dot.dir"), "dot.jsonl"), [JSON.stringify(claude("/work/dot.dir", { input_tokens: 77 }))]);
// A transcript that doesn't say where it is.
write(path.join(claudeHome, "projects", wide("/work/nocwd"), "nocwd.jsonl"), [JSON.stringify(claude(null, { input_tokens: 888 }))]);

async function check() {
  const facts = contextFacts({ exec, spaces });

  // Claude's used context is its input plus what it cached, read back and written.
  const one = await facts.forAgents([{ address: "t1", cwd: "/work/one", program: { key: "claude" }, space: "s1" }]);
  assert.equal(one.get("t1").tokens, 3500);
  assert.equal(one.get("t1").model, "claude-test");
  assert.equal(typeof one.get("t1").at, "number");

  // Codex counts the total it reported: the cached part is already in it.
  const two = await facts.forAgents([{ address: "t2", cwd: "/work/two", program: { key: "codex" }, space: "s1" }]);
  assert.equal(two.get("t2").tokens, 4200);
  assert.equal(two.get("t2").model, "codex-test");

  // A record without a total falls back to what it read and wrote.
  const three = await facts.forAgents([{ address: "t7", cwd: "/work/three", program: { key: "codex" }, space: "s1" }]);
  assert.equal(three.get("t7").tokens, 450);

  // A transcript that isn't there leaves the agent without a number: 0 would say it used nothing.
  const missing = await facts.forAgents([{ address: "t3", cwd: "/work/none", program: { key: "claude" }, space: "s1" }]);
  assert.equal(missing.has("t3"), false);
  assert.equal(missing.size, 0);

  // A machine that can't be named: the agent is skipped, not read on this machine.
  calls.length = 0;
  const unnamed = await facts.forAgents([{ address: "t8", cwd: "/work/one", program: { key: "claude" }, space: "gone" }]);
  assert.equal(unnamed.has("t8"), false, "an agent whose machine is unknown gets no number");
  assert.equal(calls.length, 0, "and is not probed on any machine");

  // A transcript that doesn't say where it is: nobody claims it.
  const silent = await facts.forAgents([
    { address: "t10", cwd: "/work/nocwd", program: { key: "claude" }, space: "s1" },
    { address: "t11", cwd: "/work/nowhere", program: { key: "claude" }, space: "s1" },
    { address: "t12", cwd: "/work/nowhere", program: { key: "codex" }, space: "s1" },
  ]);
  assert.equal(silent.has("t10"), false, "a transcript without a cwd is not claimed");
  assert.equal(silent.has("t11"), false);
  assert.equal(silent.has("t12"), false, "a rollout without a cwd is claimed by nobody");

  // A transcript only in the folder the literal rule names is found too.
  const only = await facts.forAgents([{ address: "t13", cwd: "/work/dot.dir", program: { key: "claude" }, space: "s1" }]);
  assert.equal(only.get("t13").tokens, 77);

  // A rollout older than the scan's range is out of it.
  const old = await facts.forAgents([{ address: "t14", cwd: "/work/old", program: { key: "codex" }, space: "s1" }]);
  assert.equal(old.has("t14"), false, "a rollout older than 30 days is out of range");

  // One probe for every agent on the machine, not one for each agent.
  calls.length = 0;
  const both = await facts.forAgents([
    { address: "t1", cwd: "/work/one", program: { key: "claude" }, space: "s1" },
    { address: "t2", cwd: "/work/two", program: { key: "codex" }, space: "s1" },
  ]);
  assert.equal(calls.length, 1, "one probe for all the agents on a machine");
  assert.equal(both.get("t1").tokens, 3500);
  assert.equal(both.get("t2").tokens, 4200);

  // Two paths that name the same folder: each agent gets its own transcript's number.
  const clash = await facts.forAgents([
    { address: "t4", cwd: "/a-b/c", program: { key: "claude" }, space: "s1" },
    { address: "t5", cwd: "/a/b-c", program: { key: "claude" }, space: "s1" },
  ]);
  assert.equal(clash.get("t4").tokens, 10);
  assert.equal(clash.get("t5").tokens, 20);

  // A space on another machine is read there.
  calls.length = 0;
  const away = await facts.forAgents([{ address: "t6", cwd: "/work/one", program: { key: "claude" }, space: "s2" }]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.on, "vps", "the probe runs on the machine the agent's space is on");
  assert.equal(away.get("t6").tokens, 3500);

  // One machine at a time: a local agent and one away are two probes.
  calls.length = 0;
  await facts.forAgents([
    { address: "t1", cwd: "/work/one", program: { key: "claude" }, space: "s1" },
    { address: "t6", cwd: "/work/one", program: { key: "claude" }, space: "s2" },
  ]);
  assert.deepEqual(calls.map((c) => c.options.on), [null, "vps"]);

  // A program with no transcript to read is not asked about at all.
  calls.length = 0;
  const other = await facts.forAgents([{ address: "t9", cwd: "/work/one", program: { key: "pi" }, space: "s1" }]);
  assert.equal(calls.length, 0, "a program we can't read is not probed");
  assert.equal(other.size, 0);

  console.log("ok: an agent's context usage is read from its own transcript, one probe per machine.");
}

check().catch((e) => { console.error(e); process.exit(1); });
