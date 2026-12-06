// Checking must keep view state but never send a process or file write to the host.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const { strip, elements } = require("./check-kit.js");
const root = path.join(__dirname, "..");
const element = elements();

async function check(checking) {
  const effects = [];
  const env = {
    checking: () => checking, View: class {}, div: element, closedKey: () => "closed", MOD: "asciicn-wallpaper",
    props: () => ({}), appHome: () => "/app", home: () => "/home",
    theme: () => ({ background: "#000" }), settings: () => ({ theme: "test", zoom: 2 }),
    shared: key => key === "layout" ? "astra" : undefined, layout: () => ({ titlebar: "none", traffic_lights: [16, 12] }),
    window: () => ({ platform: "macos", active: true }),
    sidebarParts: () => ({}), toggleLeft: () => 8, BRAND_FIXED: 17,
    exec: async (...args) => { effects.push(["exec", ...args]); return { code: 0, stdout: "", stderr: "" }; },
    hc: async (...args) => { effects.push(["hc", ...args]); return { code: 0, stdout: '{"machines":[]}' }; },
    readTextFile: async () => '{"titlebar":"none","traffic_lights":[16,12]}',
    writeTextFile: async (...args) => effects.push(["write", ...args]), notify() {},
    setShared() {},
    workFolder: () => "/repo", spaces: () => [{ id: "s", active: true }],
    stopsInit(v) { v.fs = {}; }, navOpen: () => true, nextCommand: () => new Promise(() => {}),
    InputState: { new: () => ({ on() {}, focus() {} }) },
    KEY: {}, MENU_ROW: 28, propsLit: () => -1, knownTargets: () => null, installedTargets: async () => ["Finder"],
    LIST: "list", join: (root, rel) => `${root}/${rel}`, parseListing: () => [],
    focused: () => ({}), panes: () => [],
  };
  const cx = { notify() {}, focus_handle: () => ({ focus() {}, is_focused: () => false }),
    timer: { every() {}, after(_ms, fn) { fn(cx); } }, spawn(fn) { return fn(cx); } };
  const load = (file) => {
    const c = vm.createContext({ ...env });
    vm.runInContext(strip(fs.readFileSync(path.join(root, file), "utf8")).replace("export default class", "globalThis.Mod = class"), c);
    return c;
  };
  // A mod with its own modules (mods/astra-files): each file in one scope, as Herdr loads them, imports gone.
  const loadMod = (file, modules) => {
    const c = vm.createContext({ ...env });
    const dir = path.dirname(file);
    for (const name of modules) vm.runInContext(strip(fs.readFileSync(path.join(root, dir, name), "utf8")), c);
    vm.runInContext(strip(fs.readFileSync(path.join(root, file), "utf8")).replace("export default class", "globalThis.Mod = class"), c);
    return c;
  };
  const files = loadMod("mods/astra-files/main.js", ["space-state.js", "preview.js", "search.js", "listing.js", "folder-tree.js"]), view = new files.Mod();
  // LaunchServices is exercised separately below, with its real implementation.
  files.installedTargets = async () => ["Finder"];
  view.init({}, cx);
  assert.ok(view.states instanceof vm.runInContext("Map", files), "Files state still initializes");
  const library = load("extras/mods/asciicn-wallpaper/library.js");
  await vm.runInContext('new Library("/app/asciicn-wallpaper").ready', library);
  const wallpaper = load("extras/mods/asciicn-wallpaper/main.js");
  new wallpaper.Mod().screenScale(cx);
  const exporter = load("extras/mods/astra-theme-export/main.js"), exportView = new exporter.Mod();
  exportView.init(); assert.ok(exportView.render(), "theme exporter still renders");
  const chrome = load("mods/astra-chrome/main.js"), chromeView = new chrome.Mod();
  chromeView.alignLayout(cx);
  const spaces = load("mods/astra-spaces/main.js"), spacesView = new spaces.Mod();
  spacesView.reconnecting = {}; spacesView.refreshMachines(cx);
  const targets = load("shared/open-in.js");
  await vm.runInContext("installedTargets()", targets);
  if (checking) {
    const labels = load("shared/labels.js");
    await vm.runInContext('writeLabel("t", "settled", "")', labels);
    const project = load("shared/project.js");
    vm.runInContext('projectIcon({ id: "s", folder: "/repo" }, [], false)', project);
    const details = load("mods/astra-actions/workspace-details.js");
    details.props = () => ({ source: { root: "/repo" } });
    vm.runInContext("initDetails({}, cx)", Object.assign(details, { cx }));
    const menus = load("mods/astra-files/menus.js");
    menus.props = () => ({ source: { root: "/repo" } });
    vm.runInContext('readFolder({ dir: "" }, cx)', Object.assign(menus, { cx }));
    const spaceMenu = load("mods/astra-menu/main.js");
    spaceMenu.props = () => ({ tab: "space", target: { id: "s" } });
    spaceMenu.spaces = () => [{ id: "s", folder: "/repo" }];
    new spaceMenu.Mod().init({}, cx);
  }
  // Every fake here settles by promise alone, so one macrotask turn lets the started chains drain.
  await new Promise(r => setImmediate(r));
  if (checking) assert.deepEqual(effects, [], "checking must not execute commands or write files");
  else {
    assert.ok(effects.some(([kind, cmd, args]) => kind === "exec" && cmd === "rm" && args.includes("/app/cache/astra-files")));
    assert.ok(effects.some(([kind, cmd, args]) => kind === "exec" && cmd === "rm" && args.includes("/app/asciicn-wallpaper/.preview")));
    assert.ok(effects.some(([kind, file]) => kind === "write" && file === "/home/.cache/herdr-app-theme.json"));
    assert.ok(effects.some(([kind]) => kind === "hc"));
  }
}
check(true).then(() => check(false)).then(() => console.log("ok: checking isolates side effects; live initialization retained"))
  .catch(e => { console.error(e); process.exitCode = 1; });
