#!/bin/sh
# The demo's projects in <home>/code: this repo, two made-up projects the scenes use as spaces (named after the mods they grew
# out of), and two repos that are not ours, cloned from GitHub: herdling, and pi-stuff for pi-herdr-theme. astra-inbox also gets a
# contributor's branch.
set -eu
home=$1
src=$(cd "$(dirname "$0")/../.." && pwd)
code=$home/code remotes=$home/remotes
mkdir -p "$code" "$remotes"

# Recent history only: enough for a log and release notes.
git clone -q --bare --depth 150 "file://$src" "$remotes/astra.git"
git clone -q "file://$remotes/astra.git" "$code/astra"
for r in herdling pi-stuff; do
  git clone -q --bare --depth 150 "https://github.com/JinJieBeWater/$r.git" "$remotes/$r.git"
  git clone -q "file://$remotes/$r.git" "$code/$r"
done

# The two made-up projects: the mod's folder under mods/, and the types it is checked against. The scenes only need them to
# be repos with an agent's work in them; astra-inbox drops mod.json, which says where the layout places it.
for m in astra-inbox astra-actions; do
  extra=""
  [ "$m" = astra-inbox ] && extra="--exclude mod.json"
  mkdir -p "$code/$m/mods/$m" "$code/$m/types"
  rsync -a --delete --exclude gpui-kit.d.ts --exclude jsconfig.json $extra "$src/mods/$m/" "$code/$m/mods/$m/"
  cp "$src"/types/*.d.ts "$code/$m/types/"
  git -C "$code/$m" init -q -b main
  git -C "$code/$m" add -A
  git -C "$code/$m" commit -qm "feat($m): the project as it stands"
done

# astra-inbox: a contributor's one-line fix, on a branch of its own.
cd "$code/astra-inbox"
git checkout -q -b fix/working-pill-days
python3 -I - mods/astra-inbox/status-mark.js <<'PY'
import sys
p = sys.argv[1]; s = open(p).read()
old = "  return s < 60 ? `${s}s` : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;\n"
new = "  const h = Math.floor(m / 60);\n  return s < 60 ? `${s}s` : m < 60 ? `${m}m` : h < 24 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)}d ${h % 24}h`;\n"
assert old in s, "took() changed: update the branch"
open(p, "w").write(s.replace(old, new).replace("the sub-agent menus too: 9s, 4m, 1h 5m.", "the sub-agent menus too: 9s, 4m, 1h 5m, 2d 3h."))
PY
git commit -q -am "fix(astra-inbox): a run over a day reads 2d 3h, not 51h 12m"
git checkout -q main
