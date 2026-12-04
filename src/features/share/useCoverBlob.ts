import { useEffect, useState } from 'react'
import type { WorkoutPhoto } from '../../../convex/workoutPhotos'

export type CoverBlob = { blob: Blob; url: string; width: number; height: number }

/**
 * A workout's cover as a local blob. Fetched rather than linked because drawing a
 * cross-origin image into the exported PNG can fail, and because a post needs a
 * copy of its own to upload. Null until it's here, or if it can't be fetched.
 */
export function useCoverBlob(photo: WorkoutPhoto | null | undefined): CoverBlob | null {
  const [cover, setCover] = useState<CoverBlob | null>(null)
  const src = photo?.url
  const width = photo?.width ?? 0
  const height = photo?.height ?? 0

  useEffect(() => {
    if (!src) return
    const abort = new AbortController()
    let url: string | undefined
    void (async () => {
      try {
        const response = await fetch(src, { signal: abort.signal })
        if (!response.ok) return
        const blob = await response.blob()
        if (abort.signal.aborted) return
        url = URL.createObjectURL(blob)
        setCover({ blob, url, width, height })
      } catch {
        // Offline or aborted: the page works without it.
      }
    })()
    return () => {
      abort.abort()
      if (url) URL.revokeObjectURL(url)
      setCover(null)
    }
  }, [src, width, height])

  return cover
}
