const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const kit = require("./check-kit.js"), { plain } = kit;
const source = kit.bundle((file) => fs.readFileSync(path.join(__dirname, file), "utf8"), "git.js");

// A place's git, with a clock the test moves and an answer the test gives.
function fixture(answer) {
  const commands = [];
  let now = 1000000;
  const scope = vm.createContext({ Date: { now: () => now } });
  vm.runInContext(source, scope, { filename: "git.js" });
  const exec = (cmd, args, options) => {
    commands.push([cmd, [...args], { ...options }]);
    return Promise.resolve().then(() => answer(cmd, args, options));
  };
  const facts = scope.branchFacts({ exec });
  return {
    facts, commands,
    at(t) { now = t; },
    // The read is done: its answer has landed.
    async settle() { for (let i = 0; i < 4; i++) await new Promise(setImmediate); },
  };
}

const COUNT = ["git", "--no-optional-locks", "-c", "core.fsmonitor=false", "rev-list", "--left-right", "--count", "HEAD...@{upstream}"];

async function check() {
  {
    const f = fixture(() => ({ code: 0, stdout: "2\t1\n", stderr: "" }));
    assert.equal(f.facts.forPlace(null, "/work/a"), null, "nothing is known before the first answer");
    await f.settle();
    assert.deepEqual(plain(f.facts.forPlace(null, "/work/a")), { ahead: 2, behind: 1 }, "two commits ahead, one behind");
    assert.deepEqual(f.commands, [["env", ["LC_ALL=C", ...COUNT], { cwd: "/work/a", on: null }]], "one command, in the C locale, on the place's machine");
  }
  {
    const f = fixture(() => ({ code: 0, stdout: "0\t0\n", stderr: "" }));
    f.facts.forPlace(null, "/work/a");
    await f.settle();
    const fact = plain(f.facts.forPlace(null, "/work/a"));
    assert.notEqual(fact, null, "no difference is a number, not nothing to read");
    assert.deepEqual(fact, { ahead: 0, behind: 0 });
  }
  {
    const f = fixture(() => ({ code: 128, stdout: "", stderr: "fatal: no upstream configured for branch 'main'" }));
    f.facts.forPlace(null, "/work/a");
    await f.settle();
    assert.deepEqual(plain(f.facts.forPlace(null, "/work/a")), { ahead: null, behind: null }, "no upstream: the branch is drawn, the arrows are not");
  }
  {
    const f = fixture(() => ({ code: 128, stdout: "", stderr: "fatal: not a git repository (or any of the parent directories): .git" }));
    f.facts.forPlace(null, "/work/a");
    await f.settle();
    assert.equal(f.facts.forPlace(null, "/work/a"), null, "not a repository: nothing is drawn at all");
  }
  {
    let answer = () => ({ code: 0, stdout: "2\t1\n", stderr: "" });
    const f = fixture((...a) => answer(...a));
    f.facts.forPlace(null, "/work/a");
    await f.settle();
    assert.deepEqual(plain(f.facts.forPlace(null, "/work/a")), { ahead: 2, behind: 1 }, "a repository with a difference");
    answer = () => ({ code: 128, stdout: "", stderr: "fatal: not a git repository (or any of the parent directories): .git" });
    f.at(1000000 + 61000);
    f.facts.forPlace(null, "/work/a");
    await f.settle();
    assert.equal(f.facts.forPlace(null, "/work/a"), null, "a folder that is no longer a repository has no difference to show, not the last one");
  }
  {
    // Detached: git names no branch, so there is nothing to count; an old count would be a lie.
    let answer = () => ({ code: 0, stdout: "2\t1\n", stderr: "" });
    const f = fixture((...a) => answer(...a));
    f.facts.forPlace(null, "/work/a");
    await f.settle();
    assert.deepEqual(plain(f.facts.forPlace(null, "/work/a")), { ahead: 2, behind: 1 }, "a branch with a difference");
    answer = () => ({ code: 128, stdout: "", stderr: "fatal: HEAD does not point to a branch" });
    f.at(1000000 + 61000);
    f.facts.forPlace(null, "/work/a");
    await f.settle();
    assert.deepEqual(plain(f.facts.forPlace(null, "/work/a")), { ahead: null, behind: null }, "detached: the branch is drawn, the arrows are not, and no old count stays");
  }
  {
    let answer = () => ({ code: 0, stdout: "2\t1\n", stderr: "" });
    const f = fixture((...a) => answer(...a));
    f.facts.forPlace(null, "/work/a");
    await f.settle();
    assert.deepEqual(plain(f.facts.forPlace(null, "/work/a")), { ahead: 2, behind: 1 });
    for (const [i, bad] of [
      () => ({ code: 128, stdout: "", stderr: "fatal: unsafe repository" }),
      () => { throw new Error("the machine is away"); },
      () => ({ code: 0, stdout: "not numbers\n", stderr: "" }),
    ].entries()) {
      answer = bad;
      f.at(1000000 + 61000 * (i + 1));
      f.facts.forPlace(null, "/work/a");
      await f.settle();
      assert.deepEqual(plain(f.facts.forPlace(null, "/work/a")), { ahead: 2, behind: 1 }, "a failure keeps the last answer");
      assert.equal(f.commands.length, i + 2, "the place is asked again after the TTL");
      f.facts.forPlace(null, "/work/a");
      await f.settle();
      assert.equal(f.commands.length, i + 2, "and not on every frame");
    }
  }
  {
    const f = fixture(() => ({ code: 0, stdout: "1\t0\n", stderr: "" }));
    f.facts.forPlace(null, "/work/a");
    f.facts.forPlace(null, "/work/a");
    assert.equal(f.commands.length, 1, "one place is asked once, however often it is asked for");
    await f.settle();
    f.facts.forPlace(null, "/work/a");
    assert.equal(f.commands.length, 1, "and not again while the answer is fresh");
    f.facts.invalidate(null, "/work/a");
    f.facts.forPlace(null, "/work/a");
    assert.equal(f.commands.length, 2, "invalidated, it asks again at once");
    await f.settle();
    assert.deepEqual(plain(f.facts.forPlace(null, "/work/a")), { ahead: 1, behind: 0 });
  }
  {
    const f = fixture(() => ({ code: 0, stdout: "0\t2\n", stderr: "" }));
    f.facts.forPlace("vps", "/work/a");
    await f.settle();
    assert.deepEqual(f.commands[0][2], { cwd: "/work/a", on: "vps" }, "the answer comes from the machine the place is on");
    f.facts.forPlace(null, "/work/a");
    await f.settle();
    assert.equal(f.commands.length, 2, "the same path on another machine is another place");
  }
  {
    const f = fixture(() => ({ code: 0, stdout: "0\t0\n", stderr: "" }));
    assert.equal(f.facts.forPlace(null, null), null, "a place with no folder has no git to read");
    assert.deepEqual(f.commands, [], "and none is asked for");
  }
  {
    // The answer lands between the caller's read and its wait: the caller is behind it, and is told at once.
    let stdout = "1\t1\n";
    const f = fixture(() => ({ code: 0, stdout, stderr: "" }));
    f.facts.forPlace(null, "/work/a");
    await f.settle();
    let told = false;
    f.facts.settled(null, "/work/a").then(() => { told = true; });
    await f.settle();
    assert.equal(told, true, "the caller that read before the answer landed is told at once");
    f.facts.forPlace(null, "/work/a");
    told = false;
    f.facts.settled(null, "/work/a").then(() => { told = true; });
    await f.settle();
    assert.equal(told, false, "and having read it, it waits for the next read");
    stdout = "2\t2\n";
    f.facts.invalidate(null, "/work/a");
    f.facts.forPlace(null, "/work/a");
    await f.settle();
    told = false;
    f.facts.settled(null, "/work/a").then(() => { told = true; });
    await f.settle();
    assert.equal(told, true, "a new answer is announced as soon as it lands");
    assert.deepEqual(plain(f.facts.forPlace(null, "/work/a")), { ahead: 2, behind: 2 }, "and it is the new one");
  }
  {
    let stdout = "1\t1\n";
    const f = fixture(() => ({ code: 0, stdout, stderr: "" }));
    f.facts.forPlace(null, "/work/a");
    await f.settle();
    f.facts.forPlace(null, "/work/a");
    let told = false;
    f.facts.settled(null, "/work/a").then(() => { told = true; });
    await f.settle();
    assert.equal(told, false, "a caller that has read the answer waits for the next read");
    stdout = "2\t2\n";
    f.facts.invalidate(null, "/work/a");
    f.facts.forPlace(null, "/work/a");
    await f.settle();
    assert.equal(told, true, "and it is told when that read is done");
    assert.deepEqual(plain(f.facts.forPlace(null, "/work/a")), { ahead: 2, behind: 2 }, "the new answer is there");
  }
  console.log("ok: a place's distance from its upstream, its cache, and what a failure keeps.");
}

check().catch(e => { console.error(e); process.exit(1); });
