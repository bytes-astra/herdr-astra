// 这一格所在的目录，和它的 upstream 差多少。只读，不 fetch，不写 .git。
const TTL = 60000;
const GIT = ["git", "--no-optional-locks", "-c", "core.fsmonitor=false", "rev-list", "--left-right", "--count", "HEAD...@{upstream}"];

export function branchFacts({ exec }) {
  const places = new Map();

  function entry(on, cwd) {
    const key = JSON.stringify([on ?? null, cwd]);
    let p = places.get(key);
    if (!p) {
      p = { fact: undefined, change: 0, drawn: 0, at: 0, probe: null, gen: 0, promise: null, wake: null };
      places.set(key, p);
    }
    return p;
  }

  function changed(p, fact) {
    if (JSON.stringify(p.fact) === JSON.stringify(fact)) return;
    p.fact = fact;
    p.change++;
  }

  async function ask(p, on, cwd) {
    const gen = ++p.gen;
    const run = (async () => {
      let r = null;
      // The C locale: git says its own "no" in English only there.
      try { r = await exec("env", ["LC_ALL=C", ...GIT], { cwd, on: on ?? null }); }
      catch { r = null; }
      // Invalidated while it was asked: its answer is stale.
      if (p.gen !== gen) return;
      const parts = String(r?.stdout ?? "").trim().split(/\s+/);
      if (r?.code === 0 && parts.length === 2 && parts.every((n) => /^\d+$/.test(n))) changed(p, { ahead: Number(parts[0]), behind: Number(parts[1]) });
      // Detached, git names no branch at all: there is nothing to count, and an old count would be a lie.
      else if (r?.code === 128 && /no upstream|HEAD does not point to a branch/.test(r.stderr ?? "")) changed(p, { ahead: null, behind: null });
      else if (r?.code === 128 && /not a git repository/.test(r.stderr ?? "")) changed(p, null);
      // Any other failure keeps the last answer; it is asked again after the TTL.
      p.at = Date.now();
    })();
    p.probe = run;
    run.then(() => {
      if (p.probe === run) p.probe = null;
      p.wake?.();
      p.promise = null;
      p.wake = null;
    });
    return run;
  }

  return {
    forPlace(on, cwd) {
      if (!cwd) return null;
      const p = entry(on, cwd);
      if (!p.probe && Date.now() - p.at >= TTL) ask(p, on, cwd);
      p.drawn = p.change;
      return p.fact ?? null;
    },
    settled(on, cwd) {
      const p = entry(on, cwd);
      if (p.change > p.drawn) return Promise.resolve();
      if (!p.promise) p.promise = new Promise((resolve) => { p.wake = resolve; });
      return p.promise;
    },
    invalidate(on, cwd) {
      const p = places.get(JSON.stringify([on ?? null, cwd]));
      if (!p) return;
      p.gen++;
      p.at = 0;
    },
  };
}
