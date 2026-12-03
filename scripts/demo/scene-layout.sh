# The layout scene, sourced by `stage.sh scene layout`: the whole window, for astra's cover. Five repos as spaces (this one,
# its two standalone mods, and two that are not ours), fourteen agents working out of sight, the cards that need the person,
# three settled, and in view one tab: a real pi reading a repo's recent history, and beside it the space panel's Files.
clear_stage
# The Settled shelf open, so its rows show.
open_shelf() { for f in "$A"/data/astra-inbox/store-*.json; do jq '{open: "true"}' "$f" > "$f.new" && mv "$f.new" "$f"; done; }
# As the other scenes may have left them.
git -C "$code/astra" reset -q --hard; git -C "$code/astra-inbox" checkout -q main

open_tab astra-actions "Read the last five commits" pi "From \`git log --stat -5\` only, say in a few short lines what the last five commits changed and which files a reader should open first. Print only that. Don't edit anything."
pi=$t
fake astra "Fold the tab bar's controls at 768px" claude working
fake astra "Tests for the close dialog" codex working
fake astra "Release notes" pi working
fake astra-inbox "Walk the shelves with cmd-]" pi working
fake astra-inbox "Settle from a tab's menu" codex working
fake astra-inbox "Undo notice for Unpin" claude working
fake herdling "Menu bar badge for blocked agents" codex working
fake herdling "Notarize the release build" codex working
fake herdling "Launch at login" pi working
fake astra-actions "Menu anchor at the bar's edge" claude working
fake astra-actions "Cache the last run's output" codex working
fake pi-stuff "Permission policy for skills" claude working
fake pi-stuff "Bump to pi 1.4" pi working
fake pi-stuff "Footer width in narrow terminals" codex working
fake herdling "Release notes for 0.4" claude done; settle "$t" 130
fake astra-actions "Fix the empty output view" codex done; settle "$t" 25
fake pi-stuff "Trim the skill catalog" pi done; settle "$t" 4
fake astra-inbox "PR #12: the Working pill past a day" claude done
# Its "needs you" toast is gone by the time pi is done.
fake pi-stuff "Reproduce the Linux install bug" codex blocked
# The Inbox keeps the shelf's state in a store it first writes when its rows change, so a new demo has one only now.
for _ in $(seq 20); do ls "$A"/data/astra-inbox/store-*.json >/dev/null 2>&1 && break; sleep 1; done
ls "$A"/data/astra-inbox/store-*.json >/dev/null 2>&1 || { echo "the Inbox wrote no store: the Settled shelf can't be opened" >&2; exit 1; }
reopen open_shelf
demo herdr-app do demo-stage.actions-last:test >/dev/null

first_turn "$pi"; focus "$pi"
# The space panel's Files, on pi's folder.
demo herdr-app do layout.select '{"stack":"panel-body","child":"files"}' >/dev/null
sleep 3; focus "$pi"; sleep 5
demo herdr-app shot "$D/layout.png"
