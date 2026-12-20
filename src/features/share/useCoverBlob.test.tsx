import { render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CardExportButtons } from './CardExportControls'
import { useCoverBlob } from './useCoverBlob'

const photo = { url: 'https://example.convex.cloud/p', width: 4, height: 3 } as never

afterEach(() => vi.unstubAllGlobals())

describe('useCoverBlob', () => {
  // A blob: URL here means no photo in any saved image: the production CSP stops
  // the exporter fetching it. Nothing but this test would notice in dev.
  it('gives the exporter a data: URL', async () => {
    // Not a real Response: that is Node's, and its Blob isn't one jsdom's FileReader
    // accepts on every Node version.
    const blob = new Blob(['x'], { type: 'image/webp' })
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, blob: () => Promise.resolve(blob) })))
    const { result } = renderHook(() => useCoverBlob(photo))
    expect(result.current).toEqual({ cover: null, loading: true, failed: false })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.cover!.url).toMatch(/^data:image\/webp/)
  })

  it('says so when the photo can’t be fetched', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('offline'))))
    const { result } = renderHook(() => useCoverBlob(photo))
    await waitFor(() => expect(result.current.failed).toBe(true))
    expect(result.current.cover).toBeNull()
  })
})

describe('CardExportButtons', () => {
  it('can’t save until the photo is in the card', () => {
    render(<CardExportButtons busy={false} photoLoading onSave={vi.fn()} onShare={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Loading photo…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: /share to/i })).toBeDisabled()
  })
})
