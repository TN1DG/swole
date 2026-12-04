import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { trackAppViewport, useKeyboardOpen } from './appViewport'

// A real phone keyboard can't be reproduced here. This covers what the app does
// with what the browser reports; the real keyboard still needs a phone.
function stubViewport(height = 800, width = 400) {
  const vv = Object.assign(new EventTarget(), { height, width, offsetTop: 0, scale: 1 })
  vi.stubGlobal('visualViewport', vv)
  vi.stubGlobal('innerHeight', height)
  return {
    vv,
    change(values: Partial<{ height: number; width: number; offsetTop: number; scale: number }>) {
      act(() => {
        Object.assign(vv, values)
        vv.dispatchEvent(new Event('resize'))
      })
    },
  }
}

const cssVar = (name: string) => document.documentElement.style.getPropertyValue(name)
let stop = () => {}

function focusInput(type = 'text') {
  const input = document.createElement('input')
  input.type = type
  document.body.append(input)
  input.focus()
  return input
}

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
    fn(0)
    return 0
  })
})
afterEach(() => {
  stop()
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('appViewport', () => {
  it('publishes the visible area, and follows the keyboard and iOS panning', () => {
    const { change } = stubViewport()
    stop = trackAppViewport()
    expect(cssVar('--app-height')).toBe('800px')

    change({ height: 460, offsetTop: 120 })
    expect(cssVar('--app-height')).toBe('460px')
    expect(cssVar('--app-offset-top')).toBe('120px')
    expect(cssVar('--app-bottom-inset')).toBe('220px')
  })

  it('reports the keyboard opening and closing', () => {
    const { change } = stubViewport()
    stop = trackAppViewport()
    const { result } = renderHook(() => useKeyboardOpen())
    act(() => void focusInput())
    expect(result.current).toBe(false)

    change({ height: 460 })
    expect(result.current).toBe(true)
    change({ height: 800 })
    expect(result.current).toBe(false)
  })

  it('brings the focused field into view when the keyboard opens', () => {
    const { change } = stubViewport()
    stop = trackAppViewport()
    const input = focusInput()
    input.scrollIntoView = vi.fn()
    change({ height: 460 })
    expect(input.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
  })

  it('ignores a collapsing URL bar, and shrinking with nothing being typed in', () => {
    const { change } = stubViewport()
    stop = trackAppViewport()
    const { result } = renderHook(() => useKeyboardOpen())
    change({ height: 460 })
    expect(result.current).toBe(false)
    change({ height: 800 })
    act(() => void focusInput())
    change({ height: 730 })
    expect(result.current).toBe(false)
  })

  it('does not count a file picker or checkbox as typing', () => {
    const { change } = stubViewport()
    stop = trackAppViewport()
    const { result } = renderHook(() => useKeyboardOpen())
    act(() => void focusInput('checkbox'))
    change({ height: 460 })
    expect(result.current).toBe(false)
  })

  it('does not take rotating the phone for a keyboard', () => {
    const { change } = stubViewport()
    stop = trackAppViewport()
    const { result } = renderHook(() => useKeyboardOpen())
    act(() => void focusInput())
    vi.stubGlobal('innerHeight', 400)
    change({ width: 800, height: 400 })
    expect(result.current).toBe(false)
  })

  it('leaves the app alone while pinch-zoomed', () => {
    const { change } = stubViewport()
    stop = trackAppViewport()
    change({ scale: 2, height: 400 })
    expect(cssVar('--app-height')).toBe('800px')
  })

  it('cleans up, and copes with no visual viewport', () => {
    const { vv } = stubViewport()
    const remove = vi.spyOn(vv, 'removeEventListener')
    trackAppViewport()()
    expect(remove).toHaveBeenCalledWith('resize', expect.any(Function))
    expect(cssVar('--app-height')).toBe('')

    vi.stubGlobal('visualViewport', undefined)
    expect(() => trackAppViewport()()).not.toThrow()
  })
})
