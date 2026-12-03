#!/bin/sh
# The demo's storage and teardown checks run without a window, a clone or agent credentials.
set -eu
src=$(cd "$(dirname "$0")/.." && pwd)
target=$(cd "${1:-$src}" && pwd)
stage=$target/scripts/demo/stage.sh
case $(uname -s) in Darwin) temporary=/private/tmp ;; *) temporary=/tmp ;; esac
scratch=$(mktemp -d "$temporary/astra-demo-check.XXXXXXXX")
trap 'rm -rf "$scratch"' EXIT

check_actions() {
  node "$src/scripts/demo/check-actions.cjs" "$target" "$scratch/actions/app" || return 1

  play() {
    DEMO=$scratch/actions sh -c '
      set -- do true; . "$0"
      clear_stage() { touch "$D/scene-began"; }
      reopen() { :; }
      rm() { :; }
      git() { :; }
      open_tab() { t=fake-agent; }
      first_turn() { :; }
      focus() { :; }
      sleep() { :; }
      demo() {
        case "$3" in
          terminal.open) printf "%s\n" "$4" > "$D/open.json"; printf "{\"terminal\":\"retro\"}\n" ;;
        esac
      }
      code=$H/code
      . "$src/scripts/demo/scene-actions.sh"
    ' "$stage"
  }

  play || return 1
  command=$(jq -r '."astra-actions.actions".list[] | select(.id == "retro") | .command' "$scratch/actions/app/shared.json") || return 1
  jq -e --arg command "$command" '(.name == "Retro") and (.place == "tab") and (.argv == ["sh", "-c", $command])' \
    "$scratch/actions/open.json" >/dev/null || return 1
  rm "$scratch/actions/scene-began" "$scratch/actions/open.json"
  store=$scratch/actions/app/shared.json
  jq '."astra-actions" = ."astra-actions.actions" | del(."astra-actions.actions".list[] | select(.id == "retro"))' "$store" > "$store.new" && mv "$store.new" "$store" || return 1
  if play > "$scratch/scene.log" 2>&1 || [ -e "$scratch/actions/scene-began" ]; then
    echo 'FAIL Actions scene started without Retro in the product menu' >&2
    return 1
  fi
  grep -q 'Retro' "$scratch/scene.log" || return 1
  echo 'demo Actions scene uses the product store and requires Retro before starting'
}

fail=0
mkdir -p "$scratch/actions/app/mods" "$scratch/actions/app/layouts" "$scratch/actions/app/themes"
DEMO=$scratch/actions sh -c 'set -- do true; . "$0"; install_app' "$stage"
check_actions || fail=1
exit "$fail"
