#!/bin/sh
# After editing this repo: copy astra-inbox and astra-actions to their standalone repos, then update the local Herdr App (update.sh).
# Real copies, not symlinks: Herdr App doesn't load a mod's own SVGs through a symlink.
set -eu
src=$(cd "$(dirname "$0")/.." && pwd)
inbox=${ASTRA_INBOX:-$src/../astra-inbox}
actions=${ASTRA_ACTIONS:-$src/../astra-actions}
gen="--exclude gpui-kit.d.ts --exclude jsconfig.json"

# shared/ holds one source for what several mods use; a mod can't import outside its folder, so each gets a copy.
share() { f=$1; shift; for d; do cp "$src/shared/$f.js" "$src/$d/"; done; }
share name mods/astra-inbox mods/astra-agents mods/astra-tabs mods/astra-pane mods/astra-picker mods/astra-menu
share program mods/astra-inbox mods/astra-agents mods/astra-tabs mods/astra-pane mods/astra-picker mods/astra-menu mods/astra-actions
share tree mods/astra-inbox mods/astra-agents mods/astra-tabs mods/astra-pane mods/astra-picker mods/astra-menu mods/astra-actions
share status-mark mods/astra-pane mods/astra-agents mods/astra-tabs mods/astra-picker mods/astra-inbox mods/astra-menu
share project mods/astra-inbox mods/astra-agents mods/astra-picker mods/astra-spaces mods/astra-new-menu mods/astra-tabs mods/astra-actions
share projects mods/astra-tabs mods/astra-new-menu
share new-space mods/astra-inbox mods/astra-spaces mods/astra-new-menu
share tip mods/astra-menu mods/astra-inbox mods/astra-agents mods/astra-tabs mods/astra-pane mods/astra-chrome mods/astra-spaces mods/astra-actions mods/astra-home mods/astra-new-menu mods/astra-files extras/mods/asciicn-wallpaper
share details mods/astra-inbox mods/astra-agents mods/astra-tabs
share measured-text mods/astra-actions mods/astra-chrome mods/astra-tabs
share tab mods/astra-tabs mods/astra-chrome
share agent-step mods/astra-home mods/astra-tabs
share motion mods/astra-inbox mods/astra-agents mods/astra-spaces
share focus mods/astra-inbox mods/astra-agents mods/astra-tabs mods/astra-pane mods/astra-chrome mods/astra-spaces mods/astra-actions mods/astra-home mods/astra-new-menu mods/astra-picker mods/astra-files extras/mods/asciicn-wallpaper
share list mods/astra-chrome mods/astra-tabs mods/astra-inbox mods/astra-agents mods/astra-pane mods/astra-actions mods/astra-menu mods/astra-new-menu mods/astra-picker mods/astra-files extras/mods/asciicn-wallpaper
share zoom mods/astra-inbox mods/astra-agents mods/astra-tabs mods/astra-picker mods/astra-menu
share space-arrival mods/astra-inbox mods/astra-agents mods/astra-tabs mods/astra-picker mods/astra-menu mods/astra-spaces mods/astra-new-menu mods/astra-actions
share sidebar mods/astra-chrome mods/astra-home mods/astra-tabs mods/astra-spaces mods/astra-agents mods/astra-inbox mods/astra-pane mods/astra-menu
share layout-settings mods/astra-chrome mods/astra-tabs mods/astra-inbox
share snooze-presets mods/astra-inbox mods/astra-menu
share store mods/astra-inbox mods/astra-agents mods/astra-tabs mods/astra-pane mods/astra-chrome mods/astra-spaces mods/astra-actions mods/astra-home mods/astra-new-menu mods/astra-picker mods/astra-menu mods/astra-files extras/mods/asciicn-wallpaper
share labels mods/astra-inbox mods/astra-agents mods/astra-tabs mods/astra-menu
share pins mods/astra-inbox mods/astra-agents mods/astra-tabs mods/astra-menu
share notice mods/astra-tabs mods/astra-inbox
share menu mods/astra-inbox mods/astra-agents mods/astra-spaces mods/astra-tabs mods/astra-pane
share panel mods/astra-chrome mods/astra-tabs mods/astra-actions mods/astra-files
share terminal-context mods/astra-tabs mods/astra-actions mods/astra-files
share surfaces mods/astra-chrome mods/astra-tabs mods/astra-actions mods/astra-files
share scroll-strip mods/astra-tabs mods/astra-chrome
share submenu mods/astra-menu mods/astra-files mods/astra-actions
share pierre-icons mods/astra-files mods/astra-chrome
share pierre-icons-data mods/astra-files mods/astra-chrome
share file-tree mods/astra-files
share file-listing mods/astra-files
share menus mods/astra-files
share nav-column mods/astra-files
share menu-row mods/astra-pane mods/astra-files mods/astra-actions mods/astra-chrome mods/astra-menu mods/astra-inbox extras/mods/asciicn-wallpaper
share open-in mods/astra-files mods/astra-actions
share panel-states mods/astra-files
share color mods/astra-menu mods/astra-actions mods/astra-agents mods/astra-spaces mods/astra-inbox mods/astra-tabs mods/astra-pane mods/astra-chrome mods/astra-files mods/astra-home mods/astra-new-menu mods/astra-picker extras/mods/asciicn-wallpaper
share button mods/astra-menu mods/astra-actions mods/astra-agents mods/astra-spaces mods/astra-inbox mods/astra-tabs mods/astra-pane mods/astra-chrome mods/astra-files mods/astra-new-menu extras/mods/asciicn-wallpaper
share trigger mods/astra-actions mods/astra-chrome mods/astra-pane mods/astra-tabs mods/astra-inbox mods/astra-spaces mods/astra-agents mods/astra-files extras/mods/asciicn-wallpaper
share popup-menu mods/astra-menu mods/astra-files mods/astra-actions
share titlebar mods/astra-chrome mods/astra-actions
share palette mods/astra-home mods/astra-chrome mods/astra-new-menu mods/astra-picker
# The checks' fake elements and loader, beside each mod's checks: a standalone repo has no shared/.
share check-kit mods/astra-actions mods/astra-chrome mods/astra-files mods/astra-inbox mods/astra-new-menu mods/astra-pane mods/astra-picker mods/astra-spaces mods/astra-tabs
# The file tree's icons (pierre-icons.js's, scripts/vendor-files-icons.ts makes them; a folder's two): each mod draws only its own.
for d in mods/astra-files mods/astra-chrome; do rsync -a --delete "$src/shared/icons/pierre/" "$src/$d/icons/pierre/"; done
for d in mods/astra-files; do rsync -a --delete "$src/shared/icons/tree/" "$src/$d/icons/tree/"; done
# What shared modules draw from the mod's own icons/ (they name `${mod}/icons/…`), for the mods that pass them: menu-row.js's
# submenu chevron, project.js's plain folder, status-mark.js's working circle, panel-states.js's loader. The last two also go
# to the mods that draw them themselves. Herdr's own are drawn at 2, not the layout's 1.75 (check.sh).
for d in mods/astra-menu mods/astra-files mods/astra-actions; do mkdir -p "$src/$d/icons"; cp "$src/shared/icons/ui/chevron-right.svg" "$src/$d/icons/"; done
for d in mods/astra-inbox mods/astra-agents mods/astra-picker mods/astra-spaces mods/astra-new-menu mods/astra-tabs mods/astra-menu; do mkdir -p "$src/$d/icons"; cp "$src/shared/icons/ui/folder.svg" "$src/$d/icons/"; done
for d in mods/astra-pane mods/astra-agents mods/astra-tabs mods/astra-picker mods/astra-inbox mods/astra-menu; do mkdir -p "$src/$d/icons"; cp "$src/shared/icons/ui/circle-dashed.svg" "$src/$d/icons/"; done
for d in mods/astra-files extras/mods/asciicn-wallpaper; do mkdir -p "$src/$d/icons"; cp "$src/shared/icons/ui/loader-circle.svg" "$src/$d/icons/"; done
# Open in's app artwork, the ones Details uses, copied into Files' own folder.
for icon in finder vscode vscodium cursor zed app-window; do cp "$src/mods/astra-actions/icons/$icon.svg" "$src/mods/astra-files/icons/$icon.svg"; done

# mod.json stays per repo: here the layout places it ("none"), alone it docks left.
rsync -a --delete $gen --exclude mod.json "$src/mods/astra-inbox/" "$inbox/mods/astra-inbox/"
rsync -a --delete $gen "$src/mods/astra-actions/" "$actions/mods/astra-actions/"
# Their jsconfig.json (each person's own, never copied) includes these, and no mod folder ships them.
for r in "$inbox" "$actions"; do mkdir -p "$r/types"; cp "$src"/types/*.d.ts "$r/types/"; done
"$src/scripts/update.sh"
