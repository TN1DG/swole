import { useState } from 'react'
import { useMutation } from 'convex/react'
import { api } from '../../../convex/_generated/api'
import { errorMessage } from '../../lib/errors'
import type { Appearance } from '../../theme/appearance'
import { useAppearance } from '../../theme/useAppearance'

/**
 * Changes the theme on this device at once and saves it to the account behind
 * that, so tapping through themes never waits on the network. Undone if it fails.
 */
export function useSaveAppearance() {
  const { appearance, setAppearance } = useAppearance()
  const setTheme = useMutation(api.profiles.setTheme)
  const [error, setError] = useState<string | null>(null)

  async function save(next: Appearance): Promise<boolean> {
    setError(null)
    setAppearance(next)
    try {
      await setTheme({
        theme: next.theme,
        other: next.other,
        ...(next.custom && next.custom !== appearance.custom && { customTheme: next.custom }),
      })
      return true
    } catch (err) {
      setAppearance(appearance)
      setError(errorMessage(err, 'Could not save your theme.'))
      return false
    }
  }

  return { appearance, save, error }
}
