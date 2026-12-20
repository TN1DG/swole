import { describe, expect, it } from 'vitest'
import { activeTheme, pickTheme, readAppearance, setFollowPhone, type Appearance } from './appearance'
import { THEME_PRESETS } from './presets'

const fixed = (theme: Appearance['theme']): Appearance => ({ theme, other: null, custom: null })

describe('matching the phone', () => {
  const pair: Appearance = { theme: 'ocean', other: 'oat', custom: null }

  it('shows the theme for the phone’s setting, whichever slot it’s in', () => {
    expect(activeTheme(pair, 'dark').id).toBe('ocean')
    expect(activeTheme(pair, 'light').id).toBe('oat')
    expect(activeTheme({ ...pair, theme: 'oat', other: 'ocean' }, 'dark').id).toBe('ocean')
  })

  it('ignores the phone when off', () => {
    expect(activeTheme(fixed('ocean'), 'light').id).toBe('ocean')
  })

  it('a pick replaces only the theme of the same kind', () => {
    const next = pickTheme(pair, 'blossom')
    expect(activeTheme(next, 'light').id).toBe('blossom')
    expect(activeTheme(next, 'dark').id).toBe('ocean')
  })

  it('always keeps one of each when your own theme turns from dark to light', () => {
    const before: Appearance = { theme: 'custom', other: 'chalk', custom: THEME_PRESETS.ocean }
    const next = pickTheme({ ...before, custom: THEME_PRESETS.blossom }, 'custom')
    expect(activeTheme(next, 'light').id).toBe('custom')
    expect(activeTheme(next, 'dark').id).toBe('rust')
  })

  it('turning it on keeps your theme, and off keeps what’s on screen', () => {
    const on = setFollowPhone(fixed('oat'), true, 'dark')
    expect(on).toMatchObject({ theme: 'oat', other: 'rust' })
    expect(setFollowPhone(on, false, 'dark')).toMatchObject({ theme: 'rust', other: null })
  })
})

describe('readAppearance', () => {
  it.each([
    [{}, fixed('rust')],
    [{ theme: 'from-a-newer-version' }, fixed('rust')],
    [{ theme: 'custom' }, fixed('rust')], // chosen, but there isn't one
    [{ theme: 'ocean', other: 'ocean' }, fixed('ocean')],
    [{ theme: 'oat', other: 'rust', custom: { bg: 'red' } }, { theme: 'oat', other: 'rust', custom: null }],
  ])('makes %j safe', (saved, expected) => {
    expect(readAppearance(saved)).toEqual(expected)
  })
})
