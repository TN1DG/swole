import { useEffect, useMemo, useState } from 'react'
import { CssBaseline, GlobalStyles, ThemeProvider } from '@mui/material'
import { useQuery } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { activeTheme, DEFAULT_APPEARANCE, readAppearance, type Appearance } from './appearance'
import './fonts.css'
import { buildGlobalStyles } from './globalStyles'
import { buildTheme } from './index'
import { AppearanceContext, useAppearance, usePhoneMode } from './useAppearance'

const STORAGE_KEY = 'swole.appearance'
// Just a preset id, from before custom themes. Read so that updating the app
// doesn't flash the default colours once.
const OLD_STORAGE_KEY = 'swole.themePreset'

// localStorage rather than waiting on the profile, which only arrives after
// auth and a network round trip: otherwise every launch would flash the default
// colours first. It's only ever a cache of what the account says (see
// ThemeSync). Read before first render because the CSP rules out the usual
// inline <script> in index.html.
function readCached(): Appearance {
  try {
    const cached = localStorage.getItem(STORAGE_KEY)
    if (cached) return readAppearance(JSON.parse(cached) ?? {})
    return readAppearance({ theme: localStorage.getItem(OLD_STORAGE_KEY) })
  } catch {
    return DEFAULT_APPEARANCE // storage blocked, e.g. private browsing, or not ours
  }
}

export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const [appearance, setAppearance] = useState(readCached)
  const phone = usePhoneMode()
  const active = useMemo(() => activeTheme(appearance, phone), [appearance, phone])
  const theme = useMemo(() => buildTheme(active), [active])
  const globalStyles = useMemo(() => buildGlobalStyles(active), [active])
  const context = useMemo(() => ({ appearance, setAppearance }), [appearance])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(appearance))
    } catch {
      // Only costs a flash of the default theme on the next launch.
    }
  }, [appearance])

  useEffect(() => {
    // The browser/OS chrome around the app. The header's colour, because an installed
    // iPhone app paints the status bar with it: the two then read as one header.
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', active.surface)
  }, [active.surface])

  return (
    <AppearanceContext.Provider value={context}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <GlobalStyles styles={globalStyles} />
        {children}
      </ThemeProvider>
    </AppearanceContext.Provider>
  )
}

// Rendered once signed in: the account's saved theme wins over this device's
// cache, so a theme follows you to a new device and one account's choice doesn't
// stick to a shared device. Keyed on the saved value changing, so it can't undo
// a tap while that tap's mutation is still in flight.
export function ThemeSync() {
  const profile = useQuery(api.profiles.getMine)
  const { setAppearance } = useAppearance()
  // No profile (still loading, or mid sign-out) says nothing about the theme.
  // A loaded profile with no saved theme does: this account never chose one.
  const saved = profile
    ? JSON.stringify(
        readAppearance({ theme: profile.themePreset, other: profile.themeOther, custom: profile.customTheme }),
      )
    : undefined

  useEffect(() => {
    if (saved !== undefined) setAppearance(JSON.parse(saved) as Appearance)
  }, [saved, setAppearance])

  return null
}
