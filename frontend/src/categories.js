import { createContext, useContext } from 'react';

// Seven category colours (styles.css, .cat-1 to .cat-7). Red is left out so a
// category never looks like the "likely late" status.
export const CATEGORY_SLOTS = 7;

function hash(text) {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h;
}

/**
 * Gives each category a colour slot from 1 to 7. Each name starts from a slot
 * picked by a hash of the name and takes the next free one, so a category keeps
 * its colour on every page and mostly keeps it when categories are added.
 * Past seven categories, the rest share a neutral grey (slot 0) rather than
 * reusing a colour.
 */
export function assignSlots(names) {
  const slots = new Map();
  const taken = new Set();
  for (const name of [...new Set(names)].sort()) {
    if (taken.size >= CATEGORY_SLOTS) {
      slots.set(name, 0);
      continue;
    }
    let slot = hash(name) % CATEGORY_SLOTS;
    while (taken.has(slot)) slot = (slot + 1) % CATEGORY_SLOTS;
    taken.add(slot);
    slots.set(name, slot + 1);
  }
  return slots;
}

export const CategoryContext = createContext(new Map());

/** Returns a function from a category name to its colour class, e.g. "cat-3". */
export function useCategoryClass() {
  const slots = useContext(CategoryContext);
  return (name) => `cat-${slots.get(name) ?? 0}`;
}
