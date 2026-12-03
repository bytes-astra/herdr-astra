#!/bin/sh
# The demo's projects: the author's open-source repos as published, each with a local remote, and a contributor's
# branch in one of them. `repos.sh <home>` clones them into <home>/code.
set -eu
home=$1
code=$home/code remotes=$home/remotes
mkdir -p "$code" "$remotes"

# Recent history only: enough for a log and release notes.
for r in herdr-t3 herdr-t3-inbox herdr-t3-actions herdling pi-stuff; do
  git clone -q --bare --depth 150 "https://github.com/JinJieBeWater/$r.git" "$remotes/$r.git"
  git clone -q "file://$remotes/$r.git" "$code/$r"
done

# herdr-t3-inbox: a contributor's one-line fix, on a branch of its own.
cd "$code/herdr-t3-inbox"
git checkout -q -b fix/working-pill-days
python3 -I - mods/t3-inbox/status-mark.js <<'PY'
import sys
p = sys.argv[1]; s = open(p).read()
old = "  return s < 60 ? `${s}s` : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;\n"
new = "  const h = Math.floor(m / 60);\n  return s < 60 ? `${s}s` : m < 60 ? `${m}m` : h < 24 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)}d ${h % 24}h`;\n"
assert old in s, "took() changed upstream: update the branch"
open(p, "w").write(s.replace(old, new).replace("the sub-agent menus too: 9s, 4m, 1h 5m.", "the sub-agent menus too: 9s, 4m, 1h 5m, 2d 3h."))
PY
git commit -q -am "fix(t3-inbox): a run over a day reads 2d 3h, not 51h 12m"
git checkout -q main
