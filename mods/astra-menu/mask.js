// Names masked for a screen share: a fixed placeholder by kind, never the name itself.
import { shared, setShared } from "herdr";
import { KEY } from "./store.js";

export const maskOn = () => shared(KEY.maskNames) === true;
export const setMask = (on) => setShared(KEY.maskNames, on === true);

/** @type {Record<string, string>} */
const PLACEHOLDERS = { space: "space", agent: "agent", machine: "machine", dir: "~/\u2026" };

// A path is a directory; a bare name is a Space's, unless the caller says what it is.
const isPath = (text) => text.startsWith("/") || text.startsWith("~") || text.includes("/");

// A directory's name is its last part: the path before it is what the placeholder stands for.
const nameOf = (text) => (isPath(text) ? text.split("/").filter(Boolean).at(-1) ?? text : text);

// A placeholder that echoes the name, all of it or any stretch of it, is no mask at all.
const echoes = (placeholder, text) => {
  const name = nameOf(text);
  for (let i = 0; i + 2 <= name.length; i++) if (placeholder.includes(name.slice(i, i + 2))) return true;
  return placeholder === text;
};

export function maskLabel(text, kind) {
  if (typeof text !== "string" || !text.trim()) return "\u00b7";
  const placeholder = kind ? PLACEHOLDERS[kind] ?? "\u00b7" : PLACEHOLDERS[isPath(text) ? "dir" : "space"];
  return echoes(placeholder, text) ? "\u00b7" : placeholder;
}

export const maskText = (text, kind) => (maskOn() ? maskLabel(text, kind) : text);
