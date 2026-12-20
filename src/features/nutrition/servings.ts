// "1½", "¾", "2" — how a number of servings reads in the UI.
export function formatServings(servings: number): string {
  const whole = Math.floor(servings)
  const frac = servings - whole
  const fracLabel =
    frac === 0.5 ? '½' : frac === 0.25 ? '¼' : frac === 0.75 ? '¾' : frac ? String(frac) : ''
  if (!whole) return fracLabel || '0'
  return `${whole}${fracLabel}`
}

/** "Rice × 1½", or a stand-in for an entry logged without a name. */
export function entryName(entry: { description: string | null; servings: number | null }): string {
  const name = entry.description ?? 'Quick add'
  return entry.servings != null && entry.servings !== 1
    ? `${name} × ${formatServings(entry.servings)}`
    : name
}

/** "Plantain, raw (1 whole, 180g)" as its name and its portion, if it ends in one. */
export function splitPortion(foodName: string): { name: string; portion: string | null } {
  const match = /^(.*\S)\s*\((\d[^()]*)\)$/.exec(foodName)
  return match ? { name: match[1]!, portion: match[2]! } : { name: foodName, portion: null }
}
