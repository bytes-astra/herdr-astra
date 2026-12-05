import { exec, shared, setShared } from "herdr";
import { KEY } from "./store.js";

const SESSION_ID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const OPENCODE_ID = /^ses_[\da-z]+$/i;
const LIMIT = 30;
const HEADER_BYTES = "98304";
const PREVIEW_BYTES = "262144";
const FILE_AGENTS = ["codex", "claude", "pi", "omp", "grok"];
export const SESSION_LABELS = { codex: "Codex", claude: "Claude Code", pi: "Pi", omp: "OMP", grok: "Grok", opencode: "OpenCode" };
export const sessionFolder = (path) => typeof path === "string" && path.startsWith("/") && !/[\x00-\x1f\x7f]/.test(path)
  ? path.replace(/\/+$/, "") || "/" : null;

const withinFolder = (path, folder, descendants) => {
  const candidate = sessionFolder(path);
  return !folder || candidate === folder || (descendants && candidate?.startsWith(folder === "/" ? "/" : `${folder}/`));
};

function openCodeList(folder, descendants) {
  const quote = (value) => `'${value.replace(/'/g, "''")}'`;
  const exact = folder ? `rtrim(directory, '/') = ${quote(folder === "/" ? "" : folder)}` : "";
  const inside = folder && descendants ? ` OR instr(directory, ${quote(folder === "/" ? "/" : `${folder}/`)}) = 1` : "";
  return `SELECT id, directory AS folder, title, time_updated / 1000 AS updated FROM session_v2
    WHERE parent_id IS NULL AND time_archived IS NULL AND time_updated >= (unixepoch() - 2592000) * 1000
    ${exact ? `AND (${exact}${inside})` : ""} ORDER BY time_updated DESC LIMIT ${LIMIT}`;
}
const DISCOVER = `
codex="\${CODEX_HOME:-$HOME/.codex}"
claude="\${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
pi="\${PI_CODING_AGENT_SESSION_DIR:-\${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}/sessions}"
opencode="\${XDG_DATA_HOME:-$HOME/.local/share}/opencode/opencode.db"
query=$1
if [ "$(uname -s)" = Darwin ]; then
  set -- -f '%m %N'
else
  set -- -c '%Y %n'
fi
if [ -d "$codex/sessions" ]; then
  find "$codex/sessions" -type f -name 'rollout-*.jsonl' -mtime -30 -exec stat "$@" {} + || exit 1
fi
printf '\\0'
if [ -d "$claude/projects" ]; then
  find "$claude/projects" -mindepth 2 -maxdepth 2 -type f -name '*.jsonl' -mtime -30 -exec stat "$@" {} + || exit 1
fi
for root in "$pi" "$HOME/.omp/agent/sessions"; do
  printf '\\0'
  if [ -d "$root" ]; then
    find "$root" -type f -name '*.jsonl' -mtime -30 -exec stat "$@" {} + 2>/dev/null || :
  fi
done
printf '\\0'
if [ -d "$HOME/.grok/sessions" ]; then
  find "$HOME/.grok/sessions" -mindepth 3 -maxdepth 3 -type f -name summary.json -mtime -30 -exec stat "$@" {} + 2>/dev/null || :
fi
printf '\\0%s\\0' "$opencode"
if [ -f "$opencode" ] && command -v sqlite3 >/dev/null; then
  sqlite3 -readonly -json "$opencode" "$query" 2>/dev/null || :
fi`;

const READ_HEADERS = `
bytes=$1; shift
for file do
  head -c "$bytes" "$file" 2>/dev/null
  printf '\\0'
done`;

// The whole transcript, as QuickJS interrupts big work: past a megabyte only its tail is read.
const TIMELINE_BYTES = 1048576;
const TIMELINE_LIMIT = 50;
const READ_TIMELINE = `
bytes=$1; shift
for file do
  printf '%s\\n' "$(wc -c < "$file" 2>/dev/null | tr -d ' ')"
  tail -c "$bytes" "$file" 2>/dev/null
  printf '\\0'
done`;

// Sessions name their own work; the sidebar and panes take that name when nothing better is there.
function publishTitles(sessions) {
  const titles = {};
  for (const s of sessions) if (s.title && !titles[s.folder]) titles[s.folder] = s.title.length > 40 ? `${s.title.slice(0, 40)}\u2026` : s.title;
  if (JSON.stringify(shared(KEY.sessionTitles) ?? {}) !== JSON.stringify(titles)) setShared(KEY.sessionTitles, titles);
}

function rows(text) {
  return text.split("\n").flatMap((line) => {
    try { return [JSON.parse(line)]; } catch { return []; }
  });
}

function json(text, fallback) {
  try { return JSON.parse(text); } catch { return fallback; }
}

function sessionRecord(id, agent, folder, path, updated, name) {
  const idPattern = agent === "opencode" ? OPENCODE_ID : SESSION_ID;
  if (typeof id !== "string" || !idPattern.test(id) || typeof folder !== "string" || !folder.startsWith("/") || /[\x00-\x1f\x7f]/.test(folder)) return null;
  const title = (typeof name === "string" && name.trim() ? name : folder.split("/").filter(Boolean).at(-1) ?? id)
    .replace(/[\x00-\x1f\x7f]/g, " ").trim().slice(0, 120);
  return { id, agent, folder, path, updated, title };
}

function messageOf(row, agent) {
  if (agent === "codex" && (row?.type !== "response_item" || row.payload?.type !== "message")) return null;
  if (agent === "claude" && (row?.isSidechain || !["user", "assistant"].includes(row?.type))) return null;
  if ((agent === "pi" || agent === "omp") && row?.type !== "message") return null;
  const message = agent === "codex" ? row.payload : agent === "grok" ? { role: row?.type, content: row?.content } : row.message;
  const role = message?.role, content = message?.content;
  if (role !== "user" && role !== "assistant") return null;
  if (agent === "codex" && role === "assistant" && message.phase === "commentary") return null;
  const text = (typeof content === "string" ? content : Array.isArray(content) ? content
    .filter((part) => ["text", "input_text", "output_text"].includes(part?.type) && typeof part.text === "string")
    .map((part) => part.text).join(" ") : "").replace(/\s+/g, " ").trim();
  if (!text || /^(?:<environment_context>|<user_action>|<local-command-stdout>|<command-name>|<system-reminder>|# AGENTS\.md instructions)/.test(text)) return null;
  return { role, text };
}

export function sessionHeader(text, agent, path, updated) {
  if (agent === "grok") {
    const summary = json(text, null);
    if (summary?.info?.id !== path.split("/").at(-2)) return null;
    return sessionRecord(summary.info.id, agent, summary.info.cwd, path, updated, summary.generated_title);
  }
  const entries = rows(text);
  if (agent === "pi" || agent === "omp") {
    const meta = entries.find((row) => row?.type === "session");
    if (!meta || meta.id !== path.split("/").at(-1)?.slice(-42, -6)) return null;
    const name = entries.findLast((row) => agent === "pi" ? row?.type === "session_info" : row?.type === "title");
    const first = entries.map((row) => messageOf(row, agent)).find((message) => message?.role === "user");
    return sessionRecord(meta.id, agent, meta.cwd, path, updated, name?.name || name?.title || meta.title || first?.text);
  }
  const meta = agent === "codex" ? entries.find((row) => row?.type === "session_meta")?.payload : null;
  const fileId = path.split(/[\\/]/).pop()?.slice(-42, -6);
  const messages = entries.filter((row) => row?.sessionId === fileId && !row.isSidechain);
  const id = agent === "codex" ? meta?.id ?? meta?.session_id : fileId;
  const folder = agent === "codex" ? meta?.cwd : messages.find((row) => row.type === "user" && row.cwd)?.cwd;
  if (id !== fileId || (agent === "codex" && (!meta || typeof meta.source === "object" || (meta.source && !["cli", "vscode"].includes(meta.source))))) return null;
  const named = agent === "claude" ? messages.filter((row) => row.type === "custom-title").at(-1)?.customTitle : null;
  // Claude Code titles its own session from the first prompt; that name is better than the prompt itself.
  const aiNamed = agent === "claude" ? messages.filter((row) => row.type === "ai-title").at(-1)?.aiTitle : null;
  const first = (agent === "codex" ? entries : messages).map((row) => messageOf(row, agent)).find((message) => message?.role === "user");
  const name = typeof named === "string" && named.trim() ? named : typeof aiNamed === "string" && aiNamed.trim() ? aiNamed : first?.text;
  return sessionRecord(id, agent, folder, path, updated, name);
}

export async function recentSessions(folder = null, descendants = false, isCurrent = () => true) {
  const scope = sessionFolder(folder);
  if (folder !== null && !scope) return [];
  const found = await exec("sh", ["-c", DISCOVER, "sh", openCodeList(scope, descendants)], { timeout: 8000 });
  if (found.code !== 0) throw new Error(found.stderr || "Session discovery failed");
  const sections = found.stdout.split("\0");
  const candidates = FILE_AGENTS.flatMap((agent, index) => (sections[index] ?? "").split("\n").flatMap((line) => {
    const match = /^(\d+) (\/.*(?:\.jsonl|\/summary\.json))$/.exec(line);
    return match ? [{ updated: Number(match[1]), path: match[2], agent }] : [];
  })).sort((left, right) => right.updated - left.updated);
  if (!scope) candidates.length = Math.min(candidates.length, LIMIT * 4);
  const result = [];
  const seen = new Set();
  for (let start = 0; start < candidates.length && result.length < LIMIT; start += 12) {
    if (!isCurrent()) return [];
    const batch = candidates.slice(start, start + 12);
    const headers = await exec("sh", ["-c", READ_HEADERS, "sh", HEADER_BYTES, ...batch.map(({ path }) => path)], { timeout: 8000 });
    if (headers.code !== 0) throw new Error(headers.stderr || "Session headers could not be read");
    const parts = headers.stdout.split("\0");
    for (const [index, candidate] of batch.entries()) {
      const session = sessionHeader(parts[index] ?? "", candidate.agent, candidate.path, candidate.updated);
      const key = session && `${session.agent}:${session.id}`;
      if (key && !seen.has(key) && withinFolder(session.folder, scope, descendants)) { seen.add(key); result.push(session); }
    }
  }
  const database = sections[FILE_AGENTS.length];
  const openCode = json(sections[FILE_AGENTS.length + 1], []);
  if (database?.startsWith("/") && Array.isArray(openCode)) {
    for (const row of openCode) {
      if (!Number.isFinite(row?.updated)) continue;
      const session = sessionRecord(row.id, "opencode", row.folder, database, row.updated, row.title);
      if (session && withinFolder(session.folder, scope, descendants)) result.push(session);
    }
  }
  const kept = result.sort((left, right) => right.updated - left.updated).slice(0, LIMIT);
  publishTitles(kept);
  return kept;
}

// Each prompt's line and its reply's: when it was said, how much, and how long the reply took (null when nothing says).
function timelineOf(entries, agent) {
  const out = [];
  let promptAt = null, replyAt = null, reply = -1;
  const atOf = (row) => {
    const value = row?.timestamp;
    if (typeof value === "number") return value < 1e12 ? value * 1000 : value;
    if (typeof value !== "string") return null;
    const at = Date.parse(value);
    return Number.isFinite(at) ? at : null;
  };
  const close = () => {
    if (reply >= 0 && out[reply].ms === null && promptAt !== null && replyAt !== null) out[reply].ms = Math.max(0, replyAt - promptAt);
  };
  for (const row of entries) {
    if (agent === "codex" && row?.type === "event_msg" && row.payload?.type === "task_complete") {
      const p = row.payload;
      const ms = Number.isFinite(p.duration_ms) ? p.duration_ms
        : Number.isFinite(p.started_at) && Number.isFinite(p.completed_at) ? Math.round((p.completed_at - p.started_at) * 1000) : null;
      if (reply >= 0 && ms !== null && out[reply].ms === null) out[reply].ms = ms;
      continue;
    }
    const message = messageOf(row, agent), at = atOf(row);
    if (message?.role === "user") { close(); promptAt = at; replyAt = null; reply = -1; }
    else if ((message?.role === "assistant" || (agent === "claude" && row?.type === "assistant" && !row.isSidechain)) && at !== null) replyAt = at;
    if (!message) continue;
    out.push({ at, role: message.role, chars: message.text.length, ms: null });
    if (message.role === "assistant") reply = out.length - 1;
  }
  close();
  return out;
}

export async function sessionTimeline(path, agent) {
  if (agent === "opencode" || !path) return [];
  const file = agent === "grok" ? path.replace(/summary\.json$/, "chat_history.jsonl") : path;
  const result = await exec("sh", ["-c", READ_TIMELINE, "sh", String(TIMELINE_BYTES), file], { timeout: 8000 });
  if (result.code !== 0) throw new Error(result.stderr || "The session's transcript could not be read");
  const cut = result.stdout.indexOf("\n"), size = Number(result.stdout.slice(0, cut).trim());
  const entries = timelineOf(rows(cut < 0 ? "" : result.stdout.slice(cut + 1).replace(/\0+$/, "")), agent);
  const kept = entries.length > TIMELINE_LIMIT ? entries.slice(-TIMELINE_LIMIT) : entries;
  const note = (text) => ({ at: null, role: "note", chars: 0, ms: null, text });
  if (kept.length < entries.length) kept.push(note(`${entries.length - kept.length} more`));
  if (Number.isFinite(size) && size > TIMELINE_BYTES) kept.push(note("Earlier prompts weren't read"));
  return kept;
}

const openCodeWhere = (session) => OPENCODE_ID.test(session.id) ? `id = '${session.id}'` : "0";

async function openCodePreview(session) {
  const result = await exec("sqlite3", ["-readonly", "-json", session.path, `SELECT m.type AS role,
    substr(COALESCE(NULLIF(json_extract(m.data, '$.text'), ''),
      (SELECT group_concat(json_extract(p.data, '$.text'), ' ') FROM session_part p
        WHERE p.message_id = m.id AND json_extract(p.data, '$.type') = 'text')), 1, 170) AS text
    FROM session_message m
    WHERE m.session_id IN (SELECT id FROM session_v2 WHERE ${openCodeWhere(session)})
      AND m.type IN ('user', 'assistant')
    ORDER BY m.seq DESC LIMIT 20`], { timeout: 4000 });
  if (result.code !== 0) throw new Error(result.stderr || "Session preview could not be read");
  const messages = json(result.stdout, []);
  return messages.reverse().flatMap(({ role, text }) => typeof text === "string" && text.trim() ? [{ role, text: text.replace(/\s+/g, " ").trim() }] : []);
}

export async function sessionPreview(session) {
  let messages;
  if (session.agent === "opencode") messages = await openCodePreview(session);
  else {
    const path = session.agent === "grok" ? session.path.replace(/summary\.json$/, "chat_history.jsonl") : session.path;
    const result = await exec("tail", ["-c", PREVIEW_BYTES, path], { timeout: 4000 });
    if (result.code !== 0) throw new Error(result.stderr || "Session preview could not be read");
    messages = rows(result.stdout).filter((row) => session.agent !== "claude" || row?.sessionId === session.id)
      .map((row) => messageOf(row, session.agent)).filter(Boolean);
  }
  const lastUser = messages.findLastIndex((message) => message.role === "user");
  const lastReply = messages.slice(Math.max(0, lastUser)).findLast((message) => message.role === "assistant");
  return [messages[lastUser], lastReply].filter(Boolean).map(({ role, text }) => ({ role, text: text.slice(0, 170) }));
}

export function resumeArgv({ agent, id, path }) {
  if (agent === "codex") return [agent, "resume", id];
  if (agent === "pi") return [agent, "--session", path];
  if (agent === "omp") return [agent, "--resume", path];
  if (agent === "opencode") return [agent, "--session", id];
  return [agent, "--resume", id];
}

export async function resumeProblem(session) {
  const result = await exec("sh", ["-c", '[ -d "$1" ] || exit 2; [ -f "$2" ] || exit 3; command -v "$3" >/dev/null || exit 4',
    "sh", session.folder, session.path, session.agent], { timeout: 4000 });
  if (result.code === 0) {
    if (session.agent !== "opencode") return null;
    const check = await exec("sqlite3", ["-readonly", session.path,
      `SELECT 1 FROM session_v2 WHERE ${openCodeWhere(session)} AND time_archived IS NULL`], { timeout: 4000 });
    if (check.code !== 0) return "Couldn't check the session";
    return check.stdout.trim() === "1" ? null : "Session not found";
  }
  if (result.code === 2) return "Folder not found";
  if (result.code === 3) return "Session file not found";
  if (result.code === 4) return `${session.agent} is not available on PATH`;
  return "Couldn't check the session";
}

// The files a session's record lives in. Grok keeps the transcript beside the summary; OpenCode keeps a database row.
const DELETE_ROOTS = ["/.codex/sessions/", "/.claude/projects/", "/.pi/", "/.omp/agent/sessions/", "/.grok/sessions/"];
export function deleteTargets(session) {
  if (!session || session.agent === "opencode") return null;
  const files = [session.path];
  if (session.agent === "grok") files.push(session.path.replace(/summary\.json$/, "chat_history.jsonl"));
  return files;
}

// A deleted session can't come back: only paths the scan could have produced are removed. An OpenCode row isn't touched.
export async function deleteSession(session) {
  if (session?.agent === "opencode") return { ok: false, error: "OpenCode sessions can't be deleted here" };
  const files = deleteTargets(session);
  if (!files) return { ok: false, error: "This session can't be deleted" };
  const safe = files.every((file) => typeof file === "string" && file.startsWith("/")
    && !/[\x00-\x1f\x7f]/.test(file) && DELETE_ROOTS.some((root) => file.includes(root)));
  if (!safe) return { ok: false, error: "Refused to delete an unrecognised session file" };
  const result = await exec("sh", ["-c", 'for file do rm -f -- "$file"; done', "sh", ...files], { timeout: 4000 });
  return result.code === 0 ? { ok: true } : { ok: false, error: result.stderr?.trim() || "Couldn't delete the session" };
}
