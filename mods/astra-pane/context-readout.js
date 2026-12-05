// An agent's used context, read from the session file of its directory: the number belongs to the directory, not to the agent.
import { contextFacts } from "./context-facts.js";

const TTL = 60000;

// Every mod's copy shares one cache and one probe: mods run in one JS context.
const state = () => (globalThis.astraContextReadout ??= { cache: new Map(), pending: null });

const keyOf = (machine, cwd) => JSON.stringify([machine, cwd]);

export function formatTokens(n) {
  if (!Number.isFinite(n)) return "";
  const value = Math.round(n);
  if (Math.abs(value) < 1000) return String(value);
  if (Math.abs(value) < 1e6) {
    const k = Math.round(value / 100) / 10;
    return k >= 1000 ? "1M" : `${k}k`;
  }
  return `${Math.round(value / 1e5) / 10}M`;
}

export function contextReadout({ exec, spaces, panes }) {
  const facts = contextFacts({ exec, spaces });

  // The machine comes from the agent's space, the directory from its pane: a space that isn't there means the machine is unknown.
  function keys(agents) {
    const all = spaces(), ps = panes(), out = new Map();
    for (const agent of agents ?? []) {
      if (!agent?.address) continue;
      const space = all.find((s) => s.id === agent.space);
      if (!space) continue;
      const pane = ps.find((p) => p.pane === agent.pane);
      if (!pane?.cwd) continue;
      out.set(agent.address, { key: keyOf(space.machine ?? null, pane.cwd), agent: { ...agent, cwd: pane.cwd } });
    }
    return out;
  }

  function read(agents) {
    const cache = state().cache, out = new Map();
    for (const [address, k] of keys(agents)) {
      const hit = cache.get(k.key);
      if (hit?.tokens != null) out.set(address, hit);
    }
    return out;
  }

  // A directory asked once is remembered even when it says nothing: the next frame doesn't ask again.
  // Not async: an async function hands out a new promise each call, so a caller could never tell one answer from the next.
  function refresh(agents) {
    const st = state(), due = [];
    for (const k of keys(agents).values()) {
      const hit = st.cache.get(k.key);
      if (hit && Date.now() - hit.at <= TTL) continue;
      due.push(k);
    }
    if (!due.length) return null;
    if (st.pending) return st.pending;
    st.pending = (async () => {
      const found = await facts.forAgents(due.map((k) => k.agent)).catch(() => new Map());
      const fresh = new Map();
      for (const [address, value] of found) {
        const k = due.find((d) => d.agent.address === address);
        if (k && !fresh.has(k.key)) fresh.set(k.key, value);
      }
      const at = Date.now();
      for (const k of due) {
        const got = fresh.get(k.key);
        const old = st.cache.get(k.key);
        st.cache.set(k.key, got ?? { tokens: old?.tokens ?? null, model: old?.model ?? null, at });
      }
    })().finally(() => { st.pending = null; });
    return st.pending;
  }

  return { read, refresh };
}
