import { createContext, useContext, useSyncExternalStore } from 'react'
import { DEFAULT_APPEARANCE, type Appearance } from './appearance'
import type { ThemeMode } from './presets'

export const AppearanceContext = createContext<{
  appearance: Appearance
  /** This device only. Saving it to the account is useSaveAppearance. */
  setAppearance: (appearance: Appearance) => void
}>({ appearance: DEFAULT_APPEARANCE, setAppearance: () => {} })

export const useAppearance = () => useContext(AppearanceContext)

// Looked up each time: jsdom has no matchMedia, and a phone can't lack one.
const lightQuery = () => window.matchMedia?.('(prefers-color-scheme: light)')

function subscribe(onChange: () => void) {
  const query = lightQuery()
  query?.addEventListener('change', onChange)
  return () => query?.removeEventListener('change', onChange)
}

/** The phone's own light/dark setting, live. */
export function usePhoneMode(): ThemeMode {
  return useSyncExternalStore(subscribe, () => (lightQuery()?.matches ? 'light' : 'dark'))
}
