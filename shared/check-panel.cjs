// panel.js on a fake layout: what each space's panel shows as its tabs come and go.
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const saved = {}, ui = { open: false, page: 'panel-empty', wide: false, space: 'a', slots: ['files', 'changes', 'panel-empty'], end: 28, buttons: false, panelSize: { px: 540 } };
const ids = ['a', 'b', 'home'];
let spaceReads = 0;
const layout = () => ({ id: 'root', children: [{ id: 'work', hidden: ui.wide, children: [{ id: 'window-end', size: { px: ui.end } }] }, { id: 'panel', hidden: !ui.open, size: { ...ui.panelSize }, children: [{ id: 'panel-body', active: ui.page, children: ui.slots.map(id => ({ id })) }] }] });
const context = vm.createContext({ KEY: { panels: 'astra.panels' }, GROUP_GAP: 4, layout, Map, Date, Math, window: () => ({ buttons: ui.buttons }),
  spaces: () => (spaceReads++, ids.map(id => ({ id, active: id === ui.space, folder: '/space', tabs: [{ id: `${id}-tab`, active: true }] }))),
  shared: k => saved[k], setShared: (k, v) => { saved[k] = v; },
  run: (cmd, a = {}) => { if (cmd === 'layout.select') ui.page = a.child; else if (cmd === 'layout.resize' && a.id === 'window-end') ui.end = a.px; else if (cmd === 'layout.resize' && a.id === 'panel') ui.panelSize = a.weight != null ? { weight: a.weight } : { px: a.px }; else if (a.id === 'panel') ui.open = cmd === 'layout.show'; else if (a.id === 'work') ui.wide = cmd === 'layout.hide'; },
});
// Each step that shows or hides the panel sizes the tab bar's window part for that state in the same go (astra-tabs draws the
// closed panel's toggle after Details (P3), then the window's buttons; nothing while the panel is open): the frame that
// shows the change has Details and the toggle where they end up. Checked at every step below.
const endFits = () => assert.equal(ui.end, ui.open ? 0 : 4 + 28 + (ui.buttons ? 8 + 3 * 28 : 0), `window-end for a panel ${ui.open ? 'open' : 'closed'}`);
for (const f of ['surfaces.js', 'panel.js']) vm.runInContext(fs.readFileSync(`${__dirname}/${f}`, 'utf8').replace(/^import [^;]*;\n/gm, '').replace(/^export /gm, ''), context);
const p = vm.runInContext('({ panelState, showPage, openFile, closeSurface, togglePanel, toggleWide, restorePanel, syncPanel, activateSurface, resetFilesTabs })', context);
for (const k of ['showPage', 'openFile', 'closeSurface', 'togglePanel', 'toggleWide', 'restorePanel', 'syncPanel', 'activateSurface']) { const f = p[k]; p[k] = (...a) => { const r = f(...a); endFits(); return r; }; }
const tabs = () => p.panelState().tabs.map(t => (t.id === p.panelState().active ? '*' : '') + t.id).join(' ');

(async () => {
  // First open: the empty page, no tabs. Files, two files, the first again: two tabs. Changes: its own slot.
  p.togglePanel(); assert.deepEqual([ui.open, ui.page, tabs()], [true, 'panel-empty', '']);
  p.showPage('files'); p.openFile('a.js'); p.openFile('b.js'); p.openFile('a.js');
  assert.deepEqual([ui.page, tabs()], ['files', '*file:a.js file:b.js']);
  p.showPage('changes'); assert.deepEqual([ui.page, tabs()], ['changes', 'file:a.js file:b.js *changes']);
  // Its tab picked again: shown, and revealed again.
  p.activateSurface('file:b.js'); p.activateSurface('file:b.js');
  assert.equal(p.panelState().tabs[1].reveal, 2);
  // Hidden: the tabs stay, wide goes. Widening switches the px panel to weight: 1 so it fills the work area, and restoring puts back its dragged px width.
  ui.panelSize = { px: 620 };
  p.toggleWide(); assert.deepEqual([ui.wide, ui.panelSize], [true, { weight: 1 }], 'widening fills the work area');
  p.toggleWide(); assert.deepEqual([ui.wide, ui.panelSize], [false, { px: 620 }], 'restoring keeps the dragged px width');
  p.toggleWide(); p.togglePanel(); assert.deepEqual([ui.open, ui.wide, ui.panelSize], [false, false, { px: 620 }]);
  p.togglePanel(); assert.deepEqual([ui.open, ui.wide, ui.page, tabs()], [true, false, 'files', 'file:a.js *file:b.js changes']);
  p.closeSurface('file:a.js', 'all'); assert.deepEqual([ui.open, tabs()], [false, '']);
  p.togglePanel(); assert.deepEqual([ui.open, ui.page], [true, 'panel-empty']);
  // Each space keeps its own, wide too; a new one starts closed and empty.
  p.showPage('files'); p.openFile('a.js'); p.toggleWide();
  const view = {}; p.syncPanel(view);
  ui.space = 'b'; p.syncPanel(view); p.syncPanel(view); assert.deepEqual([ui.open, ui.wide, ui.panelSize, tabs()], [false, false, { px: 620 }, '']);
  ui.space = 'a'; p.syncPanel(view); p.syncPanel(view); assert.deepEqual([ui.open, ui.wide, ui.panelSize, ui.page, tabs()], [true, true, { weight: 1 }, 'files', '*file:a.js']);
  // Settled on a space, the keys copy's draw reads spaces() once: it draws on every change, and each read copies every space.
  spaceReads = 0; p.syncPanel(view);
  assert.equal(spaceReads, 1, `${spaceReads} reads of spaces() for a draw that changes nothing`);
  // Fast there and back, before the layout's clicks land: what shows isn't recorded as a choice.
  ui.space = 'b'; p.syncPanel(view); ui.space = 'a'; p.syncPanel(view); p.syncPanel(view);
  assert.deepEqual([ui.open, ui.wide], [true, true]); assert.equal(saved['astra.panels'].a.wide, true);
  // Home: laid out with the select that shows it, kept while spaces() still lists the old space.
  p.restorePanel(view, 'home'); p.syncPanel(view); assert.equal(ui.open, false); assert.equal(saved['astra.panels'].a.open, true);
  ui.space = 'home'; p.syncPanel(view); ui.space = 'a'; p.syncPanel(view); p.syncPanel(view); assert.deepEqual([ui.open, tabs()], [true, '*file:a.js']);
  // The model can skip Home and report a third space. It is not the source, even within the arrival grace period.
  saved['astra.panels'].b = { open: true, active: 'changes', wide: false, tabs: [{ id: 'changes', born: 1 }] };
  p.restorePanel(view, 'home'); p.syncPanel(view);
  ui.space = 'b'; p.syncPanel(view);
  assert.deepEqual([ui.open, ui.page, ui.wide], [true, 'changes', false], 'restore a third space without waiting for Home');
  assert.equal(saved['astra.panels'].a.wide, true, 'preparing Home did not change the source record');
  // An older build's record: its page isn't a tab; its fields go at the first write.
  saved['astra.panels'].b = { open: true, page: 'changes', wide: false, selected: 'x' }; ui.space = 'b';
  assert.equal(tabs(), ''); p.showPage('files'); assert.deepEqual(Object.keys(saved['astra.panels'].b).sort(), ['active', 'open', 'tabs', 'wide']);
  // With the window's own buttons (Windows, Linux) the closed part is wider; open, the panel head has them.
  ui.buttons = true; p.togglePanel(); p.togglePanel(); ui.buttons = false; p.togglePanel(); p.togglePanel();
  // Root change resets file/folder tabs for that space while keeping Changes and falling back to generic Files.
  {
    ui.space = 'a';
    saved['astra.panels'].a = { open: true, wide: false, active: 'file:a.js', tabs: [{ id: 'file:a.js', path: 'a.js', born: 1 }, { id: 'file:src', path: 'src', folder: true, born: 2 }, { id: 'changes', born: 3 }] };
    assert.equal(p.resetFilesTabs('a'), true);
    assert.deepEqual([...saved['astra.panels'].a.tabs.map(t => t.id)], ['changes', 'files']);
    assert.equal(saved['astra.panels'].a.active, 'files');
    assert.equal(p.resetFilesTabs('a'), false, 'no-op once already clean');
    // Preserves the active Changes tab while still pruning stale file tabs.
    saved['astra.panels'].a = { open: true, wide: false, active: 'changes', tabs: [{ id: 'file:a.js', path: 'a.js', born: 4 }, { id: 'changes', born: 5 }] };
    assert.equal(p.resetFilesTabs('a'), true);
    assert.deepEqual([...saved['astra.panels'].a.tabs.map(t => t.id)], ['changes']);
    assert.equal(saved['astra.panels'].a.active, 'changes');
  }
  // Changes: its own slot where the layout has it; without the slot, no tab and no page.
  {
    ui.space = 'a'; ui.slots = ['files', 'changes', 'panel-empty']; ui.open = false; ui.wide = false; ui.page = 'panel-empty';
    saved['astra.panels'].a = { open: false, wide: false, active: null, tabs: [] };
    p.togglePanel(); assert.equal(p.showPage('changes'), true);
    assert.deepEqual([ui.open, ui.page, tabs()], [true, 'changes', '*changes']);
    p.activateSurface('changes'); assert.deepEqual([ui.page, tabs()], ['changes', '*changes']);
    p.closeSurface('changes'); assert.deepEqual([ui.open, ui.page, tabs()], [false, 'panel-empty', '']);
    // A record that kept a Changes tab from a layout that had the slot: gone where the layout doesn't have it.
    saved['astra.panels'].a = { open: true, wide: false, active: 'changes', tabs: [{ id: 'changes', born: 1 }] };
    ui.slots = ['files', 'panel-empty'];
    assert.equal(tabs(), ''); assert.equal(p.showPage('changes'), false); assert.equal(ui.page, 'panel-empty');
  }
  // A tab an older build kept for a page this one doesn't have (Review): not shown, and gone from the record at the next write.
  {
    ui.space = 'a'; ui.slots = ['files', 'changes', 'panel-empty']; ui.open = true; ui.wide = false;
    saved['astra.panels'].a = { open: true, wide: false, active: 'review', tabs: [{ id: 'review', born: 1 }, { id: 'files', born: 2 }] };
    assert.equal(tabs(), '*files');
    p.activateSurface('files');
    assert.deepEqual(saved['astra.panels'].a.tabs.map(t => t.id), ['files'], 'the stale tab is gone from the record');
  }
  // A layout that docks another mod's page in its stack (no `panel-empty` slot): a page shown, the panel put away; no tabs kept.
  ui.slots = ['changes']; ui.open = false; ui.space = 'b'; const before = JSON.stringify(saved['astra.panels'].b);
  assert.equal(p.showPage('changes'), true);
  assert.deepEqual([ui.open, ui.page], [true, 'changes']);
  p.togglePanel('changes'); assert.equal(ui.open, false);
  p.showPage('changes'); p.closeSurface(); assert.equal(ui.open, false);
  assert.equal(JSON.stringify(saved['astra.panels'].b), before);
  // newBorn shares globalThis.astraLastBorn across mod copies, stays strictly > Date.now(), previous astraLastBorn, and existing tab borns.
  {
    const sharedSaved = {}, frozenNow = 10000;
    const sharedUi = { open: false, page: 'panel-empty', wide: false, space: 'a', slots: ['files', 'changes', 'panel-empty'], end: 28, buttons: false, panelSize: { px: 540 } };
    const sharedLayout = () => ({ id: 'root', children: [{ id: 'work', hidden: sharedUi.wide, children: [{ id: 'window-end', size: { px: sharedUi.end } }] }, { id: 'panel', hidden: !sharedUi.open, size: { ...sharedUi.panelSize }, children: [{ id: 'panel-body', active: sharedUi.page, children: sharedUi.slots.map(id => ({ id })) }] }] });
    const sharedCtx = vm.createContext({
      KEY: { panels: 'astra.panels' }, GROUP_GAP: 4, layout: sharedLayout, Map, Math, Date: { now: () => frozenNow },
      window: () => ({ buttons: sharedUi.buttons }),
      spaces: () => ['a', 'b'].map(id => ({ id, active: id === sharedUi.space, folder: '/space', tabs: [{ id: `${id}-tab`, active: true }] })),
      shared: k => sharedSaved[k], setShared: (k, v) => { sharedSaved[k] = v; }, run: () => {},
    });
    const modCode = ['surfaces.js', 'panel.js']
      .map(f => fs.readFileSync(`${__dirname}/${f}`, 'utf8').replace(/^import [^;]*;\n/gm, '').replace(/^export /gm, ''))
      .join('\n');
    vm.runInContext(`(() => {\n${modCode}\nglobalThis.c1 = { showPage, closeSurface, openFile, resetFilesTabs };\n})();`, sharedCtx);
    vm.runInContext(`(() => {\n${modCode}\nglobalThis.c2 = { showPage, closeSurface, openFile, resetFilesTabs };\n})();`, sharedCtx);
    assert.equal(sharedCtx.astraLastBorn, 0);
    sharedCtx.c1.showPage('changes');
    const born1 = sharedSaved['astra.panels'].a.tabs.find(t => t.id === 'changes').born;
    assert.ok(born1 > frozenNow, `born1 (${born1}) must be strictly > Date.now() (${frozenNow})`);
    sharedCtx.c2.closeSurface('changes');
    sharedCtx.c2.showPage('changes');
    const born2 = sharedSaved['astra.panels'].a.tabs.find(t => t.id === 'changes').born;
    assert.ok(born2 > born1, `second copy at same ms (${born2}) must be > first copy (${born1})`);
    assert.equal(sharedCtx.astraLastBorn, born2);
    // Strictly greater than any existing tab's born in that space even if astraLastBorn is lower.
    sharedCtx.astraLastBorn = 0;
    sharedSaved['astra.panels'].a = { open: true, wide: false, active: 'files', tabs: [{ id: 'files', born: 50000 }] };
    sharedCtx.c1.openFile('x.js');
    const born3 = sharedSaved['astra.panels'].a.tabs.find(t => t.id === 'file:x.js').born;
    assert.equal(born3, 50001);
    // Also respects existing tab born in an explicit non-active space passed to resetFilesTabs(space).
    sharedCtx.astraLastBorn = 0;
    sharedSaved['astra.panels'].b = { open: true, wide: false, active: 'file:y.js', tabs: [{ id: 'file:y.js', path: 'y.js', born: 60000 }] };
    assert.equal(sharedCtx.c1.resetFilesTabs('b'), true);
    assert.equal(sharedSaved['astra.panels'].b.tabs.find(t => t.id === 'files').born, 60001);
  }
  console.log('ok: each space keeps its panel and tabs, hides, widens and restores; Changes only where the layout has its slot; a stack that docks another mod\'s page');
})().catch(e => { console.error(e); process.exit(1); });
