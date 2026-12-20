// Saved characters (body shape, hair, colours) and named poses, kept on the device.
// Every item carries an `updated` time and deletions leave a dated tombstone, so the
// library can later be merged with another device (newest change wins).
const KEY = 'pm1-lib';

function load() {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (o && o.v === 1 && Array.isArray(o.chars) && Array.isArray(o.poses)) {
      o.deleted = o.deleted || {};
      return o;
    }
  } catch (e) { /* start empty */ }
  return { v: 1, chars: [], poses: [], deleted: {} };
}

export const lib = load();

export function saveLib() {
  try {
    localStorage.setItem(KEY, JSON.stringify(lib));
    return true;
  } catch (e) {
    return false;
  }
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const listOf = (kind) => (kind === 'char' ? lib.chars : lib.poses);

export function addItem(kind, item) {
  const it = { id: uid(), ...item, updated: Date.now() };
  listOf(kind).push(it);
  return saveLib() ? it : null;
}

export function updateItem(kind, id, patch) {
  const it = listOf(kind).find((x) => x.id === id);
  if (!it) return null;
  Object.assign(it, patch, { updated: Date.now() });
  saveLib();
  return it;
}

export function removeItem(kind, id) {
  const L = listOf(kind);
  const i = L.findIndex((x) => x.id === id);
  if (i < 0) return;
  L.splice(i, 1);
  lib.deleted[id] = Date.now();
  // poses made with a deleted character stay, just no longer listed under it
  if (kind === 'char') for (const p of lib.poses) if (p.charId === id) { p.charId = null; p.updated = Date.now(); }
  saveLib();
}

export const findChar = (id) => lib.chars.find((c) => c.id === id) || null;
