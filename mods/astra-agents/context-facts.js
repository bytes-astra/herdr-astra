// How much context an agent has used, read from the transcript the agent writes itself: nothing is asked of the agent
// and nothing is written to it. An agent whose transcript can't be read has no number to draw.
const CLAUDE = "claude";
const CODEX = "codex";

// Claude Code names a project's folder after its path: every character but letters and digits becomes a dash.
const foldersOf = (cwd) => [...new Set([cwd.replace(/[^a-zA-Z0-9]/g, "-"), cwd.replace(/\//g, "-")])];

// The program that writes a transcript we know how to read.
const kindOf = (program) => {
  const name = String(typeof program === "string" ? program : program?.key ?? program?.name ?? "").toLowerCase();
  if (name.includes("codex")) return CODEX;
  if (name.includes("claude")) return CLAUDE;
  return null;
};

// One probe for every agent on a machine: the transcripts that could be theirs and their tails, NUL apart.
const PROBE = `set -u
CLAUDE_DIR=\${CLAUDE_CONFIG_DIR:-$HOME/.claude}
CODEX_DIR=\${CODEX_HOME:-$HOME/.codex}
HEAD_BYTES=8192
TAIL_BYTES=65536
if [ "$(uname -s)" = Darwin ]; then STAT_OPT='-f'; STAT_FMT='%m %N'; else STAT_OPT='-c'; STAT_FMT='%Y %n'; fi
cwd_of() {
  head -c "$HEAD_BYTES" "$1" 2>/dev/null | grep -o '"cwd"[[:space:]]*:[[:space:]]*"[^"]*"' | head -1 | sed 's/^"cwd"[[:space:]]*:[[:space:]]*"//; s/"$//'
}
match() {
  rec=$(cwd_of "$1")
  if [ "$3" = exact ]; then
    if [ -n "$rec" ] && [ "$rec" = "$2" ]; then printf '%s\\n' "$1"; fi
  elif [ "$3" = under ]; then
    if [ -n "$rec" ]; then case "$2" in "$rec"/*) printf '%s\\n' "$1" ;; esac; fi
  elif [ -z "$rec" ]; then
    printf '%s\\n' "$1"
  fi
  return 0
}
codex_list() {
  [ -d "$CODEX_DIR/sessions" ] || return 0
  find "$CODEX_DIR/sessions" -type f -name 'rollout-*.jsonl' 2>/dev/null | while IFS= read -r f; do stat "$STAT_OPT" "$STAT_FMT" "$f" 2>/dev/null; done | sort -rn | head -n 20 | cut -d' ' -f2-
}
index=0
CODEX_LIST=""
for a in "$@"; do
  if [ "$a" = x ]; then CODEX_LIST=$(codex_list); break; fi
done
while [ $# -gt 0 ]; do
  kind=$1; shift
  if [ "$kind" = c ]; then want=$1; dir1=$2; dir2=$3; shift 3; else want=$1; shift; fi
  found=""
  for mode in exact under none; do
    if [ "$kind" = c ]; then
      for dir in "$dir1" "$dir2"; do
        [ -n "$dir" ] || continue
        hit=$(ls -t "$CLAUDE_DIR/projects/$dir"/*.jsonl 2>/dev/null | head -n 3 | while IFS= read -r f; do [ -n "$f" ] || continue; match "$f" "$want" "$mode"; done | head -n 1)
        if [ -n "$hit" ]; then found=$hit; break; fi
      done
    else
      hit=$(printf '%s\\n' "$CODEX_LIST" | while IFS= read -r f; do [ -n "$f" ] || continue; match "$f" "$want" "$mode"; done | head -n 1)
      if [ -n "$hit" ]; then found=$hit; break; fi
    fi
    [ -n "$found" ] && break
  done
  if [ -n "$found" ]; then printf '%s\\001%s\\001%s\\000' "$index" "$found" "$(tail -c "$TAIL_BYTES" "$found" 2>/dev/null)"; fi
  index=$((index + 1))
done
exit 0`;

const rows = (text) => text.split("\n").flatMap((line) => {
  try { return [JSON.parse(line)]; } catch { return []; }
});

// Claude's used context: what it read, what it cached and read back, and what it wrote to the cache.
const claudeUsage = (text) => {
  let last = null;
  for (const row of rows(text)) {
    const usage = row?.message?.usage;
    if (!usage) continue;
    const parts = ["input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"]
      .map((key) => usage[key]).filter((n) => Number.isFinite(n));
    if (!parts.length) continue;
    last = { tokens: parts.reduce((sum, n) => sum + n, 0), model: row.message.model ?? null };
  }
  return last;
};

// Codex's total already counts the cached part: adding the cache again would count it twice.
const codexUsage = (text) => {
  let last = null;
  for (const row of rows(text)) {
    if (row?.type !== "token_usage_record") continue;
    const usage = row?.payload?.usage;
    if (!usage) continue;
    let tokens = null;
    if (Number.isFinite(usage.total_tokens)) tokens = usage.total_tokens;
    else if (Number.isFinite(usage.input_tokens) || Number.isFinite(usage.output_tokens))
      tokens = (Number.isFinite(usage.input_tokens) ? usage.input_tokens : 0) + (Number.isFinite(usage.output_tokens) ? usage.output_tokens : 0);
    if (tokens === null) continue;
    last = { tokens, model: row.payload.model ?? null };
  }
  return last;
};

export function contextFacts({ exec, spaces = () => [] }) {
  // The machine the agent is on: the one its space is on, unless the caller says.
  const machineOf = (agent) => {
    if (agent.machine !== undefined) return agent.machine ?? null;
    const tab = agent.tab;
    if (!tab) return null;
    for (const space of spaces()) if ((space.tabs ?? []).some((t) => t.id === tab)) return space.machine ?? null;
    return null;
  };

  async function forAgents(agents) {
    const out = new Map();
    const groups = new Map();
    for (const agent of agents ?? []) {
      const kind = kindOf(agent?.program);
      if (!kind || !agent.cwd || !agent.address) continue;
      const on = machineOf(agent);
      const list = groups.get(on) ?? [];
      list.push({ agent, kind });
      groups.set(on, list);
    }
    await Promise.all([...groups].map(async ([on, list]) => {
      const specs = [];
      for (const { agent, kind } of list) {
        if (kind === CLAUDE) {
          const dirs = foldersOf(agent.cwd);
          specs.push("c", agent.cwd, dirs[0] ?? "", dirs[1] ?? "");
        } else specs.push("x", agent.cwd);
      }
      let stdout = "";
      try {
        const result = await exec("sh", ["-c", PROBE, "sh", ...specs], { on, timeout: 10000 });
        if (result?.code === 0) stdout = result.stdout ?? "";
      } catch { return; }
      const at = Date.now();
      for (const chunk of stdout.split("\0")) {
        if (!chunk) continue;
        const parts = chunk.split("\x01");
        const entry = list[Number(parts[0])];
        if (!entry) continue;
        const usage = entry.kind === CLAUDE ? claudeUsage(parts[2] ?? "") : codexUsage(parts[2] ?? "");
        if (!usage) continue;
        out.set(entry.agent.address, { tokens: usage.tokens, model: usage.model, at });
      }
    }));
    return out;
  }

  return { forAgents };
}