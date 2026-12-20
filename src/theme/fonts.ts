import type { ThemeStyle } from '../../convex/themePresets'

const SYSTEM = 'system-ui, "Segoe UI", Roboto, sans-serif'

type Font = {
  label: string
  family: string
  /** Heading size relative to the system font: some of these run much wider. */
  scale: number
  /** The weight headings use, for fonts that don't come in every weight. */
  weight?: number
}

// The files are declared in fonts.css and only downloaded by someone whose theme
// uses them. All are open licensed (SIL OFL) and served by us, never a font host.
export const FONTS: Record<ThemeStyle['headingFont'], Font> = {
  system: { label: 'Standard', family: SYSTEM, scale: 1 },
  clean: { label: 'Clean', family: `"Public Sans Variable", ${SYSTEM}`, scale: 1 },
  grotesk: { label: 'Techy', family: `"Space Grotesk Variable", ${SYSTEM}`, scale: 1 },
  rounded: { label: 'Rounded', family: `"Nunito Variable", ${SYSTEM}`, scale: 1 },
  athletic: { label: 'Athletic', family: `"Barlow Condensed", ${SYSTEM}`, scale: 1.12, weight: 700 },
  poster: { label: 'Poster', family: '"Alfa Slab One", Rockwell, Georgia, serif', scale: 0.84, weight: 400 },
  typewriter: { label: 'Typewriter', family: '"Courier Prime", "Courier New", monospace', scale: 0.94, weight: 700 },
  terminal: { label: 'Terminal', family: '"IBM Plex Mono", Consolas, monospace', scale: 0.86, weight: 600 },
}
