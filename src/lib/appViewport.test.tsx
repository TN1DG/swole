import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bottomStrip, trackAppViewport, useKeyboardOpen } from './appViewport'

// A real phone keyboard can't be reproduced here. This covers what the app does
// with what the browser reports; the real keyboard still needs a phone.
function stubViewport(height = 800, width = 400) {
  const vv = Object.assign(new EventTarget(), { height, width, offsetTop: 0, scale: 1 })
  vi.stubGlobal('visualViewport', vv)
  vi.stubGlobal('innerHeight', height)
  Object.defineProperty(document.documentElement, 'clientHeight', { value: height, configurable: true })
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

  it('reveals the focused field by scrolling only the area it is in', () => {
    const { change } = stubViewport()
    stop = trackAppViewport()
    const area = document.createElement('div')
    area.style.overflowY = 'auto'
    const input = document.createElement('input')
    area.append(input)
    document.body.append(area)
    area.getBoundingClientRect = () => ({ top: 60, bottom: 460 }) as DOMRect
    input.getBoundingClientRect = () => ({ top: 560, bottom: 600 }) as DOMRect
    input.scrollIntoView = vi.fn()
    act(() => input.focus())

    change({ height: 460 })

    expect(area.scrollTop).toBe(600 + 64 - 460)
    // It would scroll the shell and the document too.
    expect(input.scrollIntoView).not.toHaveBeenCalled()
  })

  it('undoes the pan iOS makes to show a field', () => {
    const { change } = stubViewport()
    stop = trackAppViewport()
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    act(() => void focusInput())
    change({ height: 460, offsetTop: 150 })
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
    scrollTo.mockRestore()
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

// Sizes from an iPhone 16 Pro: https://bugs.webkit.org/show_bug.cgi?id=313800
describe('bottomStrip', () => {
  const portrait = { width: 402, height: 812 }
  beforeEach(() => {
    vi.stubGlobal('screen', { width: 402, height: 874 })
    vi.stubGlobal('navigator', { standalone: true })
  })

  it('finds the strip iOS leaves under an installed app', () => {
    expect(bottomStrip(portrait, 62)).toBe(62)
  })

  it('is 0 when the app reaches the bottom', () => {
    expect(bottomStrip({ width: 402, height: 874 }, 62)).toBe(0)
    // Starts below the status bar instead: just as short, but not at the bottom.
    expect(bottomStrip(portrait, 0)).toBe(0)
  })

  it('is 0 in landscape, with something else covering the screen, and in a browser', () => {
    expect(bottomStrip({ width: 874, height: 402 }, 62)).toBe(0)
    expect(bottomStrip({ width: 402, height: 480 }, 62)).toBe(0)
    vi.stubGlobal('navigator', {})
    expect(bottomStrip(portrait, 62)).toBe(0)
  })
})
