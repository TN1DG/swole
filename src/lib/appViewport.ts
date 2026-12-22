import { useSyncExternalStore } from 'react'

/**
 * The part of the screen the app may use, kept in CSS variables.
 *
 * A phone keyboard covers the page instead of shrinking it, and the browser
 * then pans the whole page to reveal the focused field, taking any
 * `position: fixed` shell with it. Sizing the shell to the *visual* viewport
 * leaves nothing to pan to. CSS variables rather than React state, because the
 * viewport fires many times while a keyboard slides in and none of those
 * should re-render the app.
 *
 *   --app-height       height of the visible area
 *   --app-offset-top   how far the browser has panned down the page
 *   --app-bottom-inset space below the visible area (the keyboard), for
 *                      anything anchored to the bottom of the page
 *   --app-safe-bottom  room to leave for the home indicator. Use it instead of
 *                      env(safe-area-inset-bottom); see bottomStrip below.
 *   --app-nav-gap      space under the floating tab bar
 */

// Shorter than any phone keyboard, taller than a collapsing URL bar.
const KEYBOARD_MIN_HEIGHT = 120

// Inputs that open a picker or nothing at all rather than a keyboard.
const NO_KEYBOARD_TYPES = new Set([
  'button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit',
])

export function isKeyboardTarget(el: Element | null): el is HTMLElement {
  if (el instanceof HTMLInputElement) return !NO_KEYBOARD_TYPES.has(el.type)
  return el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable === true)
}

// How much clear space to leave above and below a field scrolled into view.
const FIELD_MARGIN = 64

/**
 * Brings a field into view by scrolling only the area it lives in. Not
 * scrollIntoView, which scrolls *every* ancestor it can, the fixed shell and the
 * document included, and so shifts the whole app.
 */
export function revealField(field: HTMLElement) {
  let area = field.parentElement
  while (area && !/auto|scroll/.test(getComputedStyle(area).overflowY)) area = area.parentElement
  if (!area || area === document.body || area === document.documentElement) return
  const inner = field.getBoundingClientRect()
  const outer = area.getBoundingClientRect()
  const below = inner.bottom + FIELD_MARGIN - outer.bottom
  const above = outer.top + FIELD_MARGIN - inner.top
  if (below > 0) area.scrollTop += below
  else if (above > 0) area.scrollTop -= above
}

// Taller than any status bar, shorter than a split-screen window or a keyboard.
const STRIP_MAX_HEIGHT = 100

/**
 * Height of the dead strip iOS leaves under an installed app, or 0.
 *
 * Since iOS 26, an app with a black-translucent status bar is drawn from the very
 * top of the screen but is still only given the height *below* the status bar. So
 * it stops about 60px short of the bottom, on space no page can draw in
 * (https://bugs.webkit.org/show_bug.cgi?id=313800). iOS goes on reporting the full
 * home indicator inset, and adding that on top is what left the tab bar floating
 * ~96px up. The strip already clears the indicator, so nothing more is needed.
 *
 * A top inset is what tells this apart from an app that starts below the status
 * bar, which is just as short but does reach the bottom.
 */
export function bottomStrip(viewport: { width: number; height: number }, topInset: number): number {
  // Only iOS defines it.
  if ((navigator as Navigator & { standalone?: boolean }).standalone !== true) return 0
  if (viewport.width > viewport.height || topInset === 0) return 0
  // iOS always gives these for portrait, but don't count on it.
  const missing = Math.max(screen.width, screen.height) - viewport.height
  return missing >= 20 && missing <= STRIP_MAX_HEIGHT ? missing : 0
}

// env() can only be read by using it somewhere.
function topSafeInset(): number {
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;visibility:hidden;height:env(safe-area-inset-top)'
  document.body.append(probe)
  const height = probe.getBoundingClientRect().height
  probe.remove()
  return height
}

let keyboardOpen = false
const listeners = new Set<() => void>()

function setKeyboardOpen(open: boolean) {
  if (open === keyboardOpen) return
  keyboardOpen = open
  for (const listener of listeners) listener()
}

/** Starts tracking. Call once; returns a stop function. */
export function trackAppViewport(): () => void {
  const vv = window.visualViewport
  if (!vv) return () => {}

  const root = document.documentElement
  // Tallest height seen at each width: the size with no keyboard. Keyed by
  // width so rotating the phone starts afresh.
  let tallest = 0
  let tallestWidth = 0
  let frame = 0

  const update = () => {
    frame = 0
    // Pinch-zoomed: the viewport is small because the user zoomed in. Resizing
    // the app to it would fight them.
    if (vv.scale > 1.01) return

    if (Math.abs(vv.width - tallestWidth) > 1) {
      tallestWidth = vv.width
      // Rotating with the keyboard up: the visible height already excludes it,
      // so the layout height is the better no-keyboard baseline.
      tallest = Math.max(vv.height, window.innerHeight)
    }
    tallest = Math.max(tallest, vv.height)

    // The layout viewport, which a keyboard never changes on iOS. Not innerHeight:
    // some iOS browsers shrink it along with the visual viewport.
    const bottomInset = Math.max(0, root.clientHeight - vv.height - vv.offsetTop)
    root.style.setProperty('--app-height', `${vv.height}px`)
    root.style.setProperty('--app-offset-top', `${vv.offsetTop}px`)
    root.style.setProperty('--app-bottom-inset', `${bottomInset}px`)

    const focused = document.activeElement
    const open = tallest - vv.height > KEYBOARD_MIN_HEIGHT && isKeyboardTarget(focused)
    const opening = open && !keyboardOpen
    setKeyboardOpen(open)
    // While typing, nothing at the bottom is showing.
    if (!open) {
      const strip = bottomStrip(vv, topSafeInset())
      root.classList.toggle('app-bottom-strip', strip > 0)
      if (strip > 0) {
        root.style.setProperty('--app-safe-bottom', '0px')
        // Just clear of the edge, which a hard shadow would otherwise be cut off by.
        root.style.setProperty('--app-nav-gap', '6px')
      } else {
        root.style.removeProperty('--app-safe-bottom')
        root.style.removeProperty('--app-nav-gap')
      }
    }
    if (opening) {
      // After the shell has taken its new size.
      requestAnimationFrame(() => {
        revealField(focused)
        // The field is visible where it is, so undo the pan iOS made to show it.
        if (vv.offsetTop > 0) window.scrollTo(0, 0)
      })
    }
  }
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update)
  }

  update()
  vv.addEventListener('resize', schedule)
  vv.addEventListener('scroll', schedule)
  // Moving between fields, or losing focus, without the viewport changing.
  document.addEventListener('focusin', schedule)
  document.addEventListener('focusout', schedule)

  return () => {
    if (frame) cancelAnimationFrame(frame)
    vv.removeEventListener('resize', schedule)
    vv.removeEventListener('scroll', schedule)
    document.removeEventListener('focusin', schedule)
    document.removeEventListener('focusout', schedule)
    root.classList.remove('app-bottom-strip')
    for (const name of ['--app-height', '--app-offset-top', '--app-bottom-inset', '--app-safe-bottom', '--app-nav-gap']) {
      root.style.removeProperty(name)
    }
    setKeyboardOpen(false)
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useKeyboardOpen(): boolean {
  return useSyncExternalStore(subscribe, () => keyboardOpen, () => false)
}
