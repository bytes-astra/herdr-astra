// Names masked for a screen share: a fixed placeholder by kind, never the name itself.
import { shared, setShared } from "herdr";
import { KEY } from "./store.js";

export const maskOn = () => shared(KEY.maskNames) === true;
export const setMask = (on) => setShared(KEY.maskNames, on === true);

/** @type {Record<string, string>} */
const MASK_PLACEHOLDERS = { space: "space", agent: "agent", machine: "machine", dir: "~/\u2026" };

// A path is a directory; a bare name is a Space's, unless the caller says what it is.
const maskIsPath = (text) => text.startsWith("/") || text.startsWith("~") || text.includes("/");

// A directory's name is its last part: the path before it is what the placeholder stands for.
const maskNameOf = (text) => (maskIsPath(text) ? text.split("/").filter(Boolean).at(-1) ?? text : text);

// A placeholder that shows the name, all of it, is no mask at all: a stretch of it is a coincidence, not the name.
const maskEchoes = (placeholder, text) => placeholder.includes(maskNameOf(text));

export function maskLabel(text, kind) {
  if (typeof text !== "string" || !text.trim()) return "\u00b7";
  const placeholder = kind ? MASK_PLACEHOLDERS[kind] ?? "\u00b7" : MASK_PLACEHOLDERS[maskIsPath(text) ? "dir" : "space"];
  return maskEchoes(placeholder, text) ? "\u00b7" : placeholder;
}

export const maskText = (text, kind) => (maskOn() ? maskLabel(text, kind) : text);
