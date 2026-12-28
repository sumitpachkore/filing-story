// Small helpers written in long-supported JavaScript.
// The built-in versions (Map.groupBy, toSorted, at) would crash the page in older browsers.
export const last = (items) => items[items.length - 1];

export const sorted = (items, compare) => [...items].sort(compare);

export function groupBy(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (groups.has(key)) groups.get(key).push(item);
    else groups.set(key, [item]);
  }
  return groups;
}
