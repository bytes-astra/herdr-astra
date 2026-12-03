// The floating Tabs keys block owns the window's work frame. The host currently shares one JS context across a window's
// mods (as for focus.js); the callback lives only for that block's run. Standalone mods go straight to the host command.
export function registerSpaceArrival(prepare) {
  globalThis.astraPrepareSpace = prepare;
  return () => { if (globalThis.astraPrepareSpace === prepare) delete globalThis.astraPrepareSpace; };
}

export function prepareSpace(id) {
  if (id) globalThis.astraPrepareSpace?.(id);
}
