import { useEffect, useState } from 'react'
import type { WorkoutPhoto } from '../../../convex/workoutPhotos'
import { blobToDataUrl } from '../../lib/blobToDataUrl'

/**
 * `url` is a data: URL, never blob:. The exporter has to fetch() anything else to
 * embed it, and the production CSP (connect-src) refuses blob:, which left the
 * photo out of every saved image. Dev serves no CSP, so it looked fine there.
 */
export type CoverBlob = { blob: Blob; url: string; width: number; height: number }

type CoverState = { cover: CoverBlob | null; loading: boolean; failed: boolean }

/**
 * A workout's cover as a local copy: the exported PNG needs its bytes, and a post
 * needs a copy of its own to upload. `cover` is null until it's here, or if it
 * can't be fetched.
 */
export function useCoverBlob(photo: WorkoutPhoto | null | undefined): CoverState {
  const src = photo?.url
  const width = photo?.width ?? 0
  const height = photo?.height ?? 0
  // Tagged with the photo it answers for, so a result for an older one is ignored.
  const [result, setResult] = useState<{ src: string; cover: CoverBlob | null } | null>(null)

  useEffect(() => {
    if (!src) return
    const abort = new AbortController()
    void (async () => {
      let cover: CoverBlob | null = null
      try {
        const response = await fetch(src, { signal: abort.signal })
        if (response.ok) {
          const blob = await response.blob()
          cover = { blob, url: await blobToDataUrl(blob), width, height }
        }
      } catch {
        // Offline or aborted: reported as failed below.
      }
      if (!abort.signal.aborted) setResult({ src, cover })
    })()
    return () => abort.abort()
  }, [src, width, height])

  if (!src) return { cover: null, loading: false, failed: false }
  const settled = result?.src === src ? result : null
  return { cover: settled?.cover ?? null, loading: !settled, failed: settled !== null && !settled.cover }
}
