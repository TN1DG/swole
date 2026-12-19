import { useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { api } from '../../../convex/_generated/api'
import { GUIDE_RELEASED_AT } from '../releases/releaseNotes'

/**
 * Whether to show a guide by itself: once per account, and only to accounts made
 * since the guide shipped. Everyone else already knows their way around, and can
 * open it from Profile.
 *
 * Kept with the first-visit tips (profiles.seenTips), so it holds on every device.
 */
export function useOneTimeTour(key: 'app-tour' | 'session-tour') {
  const profile = useQuery(api.profiles.getMine)
  const seenTips = useQuery(api.profiles.getSeenTips)
  const markTipSeen = useMutation(api.profiles.markTipSeen)
  const [finished, setFinished] = useState(false)

  return {
    due:
      !finished &&
      !!profile &&
      !!seenTips &&
      profile.memberSince >= GUIDE_RELEASED_AT &&
      !seenTips.includes(key),
    markSeen: () => {
      setFinished(true)
      void markTipSeen({ tip: key })
    },
  }
}
