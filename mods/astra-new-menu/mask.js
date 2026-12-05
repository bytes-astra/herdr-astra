// Names masked for a screen share: a fixed placeholder by kind, so neither the length nor the initials show.
import { shared, setShared } from "herdr";

// Not one of store.js's keys: those are lowerCamel, and this one isn't.
export const MASK_KEY = "astra.mask-names";

export const maskOn = () => shared(MASK_KEY) === true;
export const setMask = (on) => setShared(MASK_KEY, on === true);

/** @type {Record<string, string>} */
const PLACEHOLDERS = { space: "space", agent: "agent", machine: "machine", dir: "~/\u2026" };

// A path is a directory; a bare name is a Space's, unless the caller says what it is.
const isPath = (text) => text.startsWith("/") || text.startsWith("~") || text.includes("/");

export function maskLabel(text, kind) {
  if (typeof text !== "string" || !text.trim()) return "\u00b7";
  if (kind) return PLACEHOLDERS[kind] ?? "\u00b7";
  return PLACEHOLDERS[isPath(text) ? "dir" : "space"];
}

export const maskText = (text, kind) => (maskOn() ? maskLabel(text, kind) : text);
