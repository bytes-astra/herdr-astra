# Pane header and sub-agent list

Geometry and edge rules of the pane header (`astra-pane`) and its sub-agent list. The [RECIPE](../../../RECIPE.md) says what the header shows; shared sizes are in [t3-tokens](../t3-tokens.md).

## Header

- 28px, inside the pane, on every pane outside Home.
- Order: program icon, name (14px medium), folder (14px), branch and its readouts, sub-agent button, then split right, split down, zoom/unzoom and close on hover or keyboard focus (over the folder's end). While they show, the folder's right padding becomes their 120 (12 + four 24px controls + three gaps of 4), so its text stops short of them, and the cover over them paints nothing: a theme whose `background` is transparent keeps its glass unbroken. Pane headers show no right-end status mark of their own; agent status lives in the sidebar and tabs.
- Header controls are 24px with 14px icons, shown on hover or keyboard focus.
- The header starts 8px in from the pane's inner edge, matching the terminal's horizontal padding and clearing the rounded corner. The last control sits 12 from the window edge (t3-tokens R1).
- The name follows what the terminal reports: for a lone top-level agent, a named tab before a telling title; when top-level agents share a tab, each telling title before the tab's name; then the title the session itself records, as Sessions reads it (Claude Code's `custom-title`, else its `ai-title`, else the first prompt, cut at 40 characters), and last the program. Codex's title loses the `| project` tail its space already names.
- A name equal to its program's name is left out. In Inbox, a lone or zoomed agent's name is already in the breadcrumb and is left out; split panes keep their names.
- In a split, unfocused headers fade icon, name and folder to 50%, back on hover; controls keep full opacity.
- Terminal addresses never show here; Copy address is on the terminal and header menu (not on mod panes).
- The branch follows the folder: its name in the dim 12px of the sidebar's readouts, `↑N` in `ansi2` and `↓N` in `ansi1`, each saying `2 commits to push` or `1 commit to pull` on hover. Git answers about the place first: until it does, and where the place is not a repository or its HEAD is detached, the header shows no branch and no arrows.
- The agent in the pane says how much context it has used, in the dim 12px of the sidebar's readouts: `3.5k`, `812`, `1.2M`. It is read from the session file of the agent's directory, and the tooltip says so. A pane with no agent in it says nothing.

## Sub-agent button

- `3 ⌄`: live descendants only, tinted `blocked` if any need the person (no `!` of its own). While any descendant, at any depth, is working, the 12px `statusMark` working mark stands before the count, 4 apart, so the button grows 16. Tooltip and aria give the total, the attention count and the working count (`3 sub-agents, 1 needs you, 2 working`).
- 24px control, 12px medium text, padding 8, gap 4, 14px chevron, radius 8. A `trigger()`: on while its list is open.

## Sub-agent list

- A popup 280 wide, 4 below the button, right-aligned to it; padding 4, 28px rows, no heading. Ten rows, then it scrolls. It closes when no descendant is left.
- Depth-first tree order, never sorted by urgency. Each level indents 16: `menuRow`'s `lead` holds a `16 × depth − 8` spacer (plus the row's gap of 8).
- Row: program icon (16), name, then the Agents rows' mark in `trail`: working mark and duration; `!` and `Needs you`; `!` and `Failed` in `ansi1` (same badge, see t3-tokens「有意不同」); an unread done dot; idle age (`12m`). Blank before the first report.
- The pointer or arrows light a row; leaving clears it. Click or Enter peeks (`terminal.peek`) and closes. Right-click closes the list and opens the shared `astra-menu` agent menu.
- The highlight follows the terminal address across changes to tree order. If that sub-agent leaves the tree, clear the highlight rather than moving it to another row. A click, Enter or right-click does nothing if its target has already left the tree, even before the next draw.
- Command shells aren't agents and are skipped.
- Built from each frame's `terminals()` through `shared/tree.js` `kidTree`, with no snapshot; a 1s timer only refreshes durations (see [layout implementation](../layout-implementation.md)).
