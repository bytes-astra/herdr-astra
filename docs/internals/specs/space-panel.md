# Space panel

The right-hand space panel's head (`astra-chrome` `part:"panel"`), its surface tabs, empty page and tab lifecycle. The Files page has its own spec, [files](files.md). Decisions: [ADR 0017](../../adr/0017-space-panel-surfaces.md); stored state: [storage](../storage.md) (`astra.panels`). Shared sizes are in [t3-tokens](../t3-tokens.md).

Sources: T3 `09a54f01` `RightPanelTabs.tsx`, `ui/panel-tab-close-button.tsx`, `RightPanelEmptyState`.

## Column

The rightmost column is initially hidden, 540px wide by default, at least 360px, with a draggable outside boundary. The 40px head and `panel-body` share the `chrome` card with a 16px radius and 1px border. The root leaves 10px around and between the cards. The head and pages put content 12px in from the column's edges. The body starts 9px below the head to align its first row with the pane header across the gap under the tab bar. The width is one for the whole window.

On a layout jump to a known space, restore the destination's panel slot, visibility and maximize state with its selection, not after its first frame. Until the selection comes back, an observation of the source is not a panel change to save. If a third space is observed instead, restore that space immediately; a more recent layout jump supersedes an earlier preparation.

## Head

- The head's ends sit 12 inside the column, by `panel-head`'s layout padding (t3-tokens R1): the first tab's box and the last button's box on the same edges as the page header below. The head's mod draws no inset of its own.
- Tabs: `shared/tab.js`, the tab bar's. 24 high, at most 144 wide, radius 6, padding 6 left and 8 right, children 2 apart, 12px text. A 16px slot on the left holds the 12px surface icon; on tab hover or keyboard focus it becomes a 12px `×` (radius 4, `tab` surface), a keyboard stop only then. A clipped name says itself whole in a tooltip below; any press hides it.
- Active and hovered tabs take the `chrome` on and hover fills, as the tab bar's (t3-tokens「按钮」); text `foreground` / `muted`, as the tab strip's unselected tabs.
- `+` follows the last tab, 4 apart, inside the same scrolled strip: `trigger()`, xs ghost (24 square, 14px icon).
- Overflow: wheel scrolls; T3's `‹ ›` (xs, 4 apart, P3) sit after the strip, greyed at the ends (`DISABLED`). Clipped edges fade over 16px only on opaque bars (`shared/scroll-strip.js`, shared with the tab bar). The active tab, and a last tab's `+`, scroll into view.
- Then maximize/restore and panel-right (sm, 4 apart, 16px icons), 8 after the arrows; their `chrome` hover and on are the bar's. Layout controls are rightmost. With the panel open, the window buttons move here too, under the tab bar's names (Minimize, Maximize or Restore, Close window).
- Same names aren't told apart (T3); a clipped name's tooltip gives it whole.

## Surface menu

- `+`'s menu: left-aligned, 6 below; opened by keyboard, it computes the same position from the head's width and scroll. 220 wide, rows × 28 + 8 high; rows from t3-tokens「菜单行」.
- Rows: Files (F), Changes (C) and Sessions (S), where the layout has each slot. Letters pick, arrows and Enter work; letters with modifiers, or with an input focused, pass through.
- In Files or Changes, `cmd-t` opens this menu under `+` and `cmd-w` closes the active tab, never the terminal: both through `keys.json`'s `mod:astra-files` / `mod:changes` contexts (`astra-chrome.surface-menu`, `astra-files.close`, `astra-chrome.close`), not `on_key_down`. Changes has no menus of its own, so its pane-close keys bind `astra-chrome.close:menu`, which the head takes and leaves at that.

## Empty page

- Centred "Open a surface", as T3's `RightPanelEmptyState` and Home: title `foreground`; a list at most 320 wide, rows 32, padding 10, gap 10, radius 8; key hints are 20px keycaps (radius 4, 12px medium, `foreground` 7% wash).
- The group is centred in the panel after leaving 40 at the bottom (T3's top-bar height).
- The page doesn't take the keyboard from the terminal.

## Tabs and their lifecycle

- No fixed pages: one tab per file, at most one generic Files, Changes and Sessions where the layout has their slots. A tab saved for a page this layout doesn't have isn't shown and goes from the record at the next write.
- Sessions shares local history, search, preview and Resume with New. Its scope bar shows **This folder**, **This space** (default), and **All sessions**, followed by the visible result count and Refresh. Folder scope follows the active terminal's exact `cwd`; space scope matches the local space's original directory and its descendants, not sibling worktrees. A scope without a local directory shows no sessions. A change of scoped directory clears the old rows and preview in the first frame; the new results arrive after the scan. Scope filtering precedes the 30-session limit; rows show the session title, agent and path, and compact time since modification. Pointing at a row floats a details card beside it (left of the row, since the panel is at the window's right) with its latest messages and reveals **Resume** and **Delete**; a click only selects the row, and Enter or **Resume** starts the session where it was recorded. Resume leaves the Surface tab open. **Delete** asks first, then removes the record file (Grok's transcript with its summary); OpenCode rows show no Delete, and a deleted session can't come back. Each row's left end carries a 12px arrow that opens the session in place into its prompts, one 18px line each: the clock time and who spoke on the left, how long the reply took on the right. It draws the last twenty, says above them how many were left out, and says when a transcript past a megabyte had its earlier prompts unread. One session is open at a time, and its row grows by its lines while the rows below move down.
- `+` Files adds or selects the full-width tree. Opening a file replaces generic Files, or selects the file's existing tab.
- All file tabs share one tree. Selecting a tab bumps its `reveal`: Files clears the search and reveals the file. Opening a file from the tree or search results isn't a selection and keeps the search.
- Close with `×` or a middle click. Closing the active tab picks the right neighbour, else the left; closing another keeps the active one. Closing the last hides the panel; reopening shows the empty page.
- Tab menu: Copy path (file or folder), Close, Close others, Close to the right, Close all; impossible items greyed; bulk closes in one step.
- A tab menu belongs to the space and tab instance (`id` and `born`) it was opened for. If the active space changes or the instance is gone, picking an item only dismisses the menu, even if that path was opened again. A surviving instance uses the current tab order for Close to the right.
- Hiding or switching keeps everything; closing lets go: each mod drops what a gone tab instance (`born`) held.
- Per space, the three most recently shown file tabs keep their preview, Editor and position; older ones reload at the top.
- A deleted or renamed file keeps its tab, showing the path and root, with Locate and Try again.
- Each space keeps its tabs, active tab, open state and maximized state; unused spaces start closed and empty. Hiding keeps the tabs and leaves maximize; returning to the space restores it.
- Terminal path clicks aren't done: the host has no link callback.

