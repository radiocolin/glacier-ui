/** Returns true the first time it is called for a given element and key. */
const seen = new Map();
export function once(el, key) {
  let set = seen.get(key);
  if (!set) seen.set(key, (set = new WeakSet()));
  if (set.has(el)) return false;
  set.add(el);
  return true;
}

export function emit(el, name, detail = {}, cancelable = false) {
  return el.dispatchEvent(new CustomEvent(name, { bubbles: true, cancelable, detail }));
}
