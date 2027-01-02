export const TINT = ["#ffd9c2", "#cfe0ff", "#ffd3e2", "#cdeebf", "#ffe9a3", "#dcd5ff", "#c3eff0", "#ffe0a6"] as const;

/** Stable across category ordering, pagination and reloads. */
export function categoryTint(id = "") {
  let hash = 0;
  for (const character of id) hash = (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0;
  return TINT[hash % TINT.length];
}
