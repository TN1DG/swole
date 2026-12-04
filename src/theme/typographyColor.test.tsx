import { ThemeProvider, Typography } from '@mui/material'
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { buildTheme } from './index'
import { THEME_PRESETS } from './presets'

const theme = buildTheme(Object.values(THEME_PRESETS)[0]!)

// MUI 9 ignores palette paths, so the theme has to resolve them.
it.each([
  ['text.secondary', theme.palette.text.secondary],
  // Accent-coloured words get the readable shade of the accent.
  ['primary.main', theme.palette.primary.light],
  ['success.main', theme.palette.success.main],
])('resolves color="%s"', (color, expected) => {
  render(
    <ThemeProvider theme={theme}>
      <Typography color={color}>hi</Typography>
    </ThemeProvider>,
  )
  expect(screen.getByText('hi')).toHaveStyle({ color: expected })
})

it('lets sx win', () => {
  render(
    <ThemeProvider theme={theme}>
      <Typography color="text.secondary" sx={{ color: '#010203' }}>hi</Typography>
    </ThemeProvider>,
  )
  expect(screen.getByText('hi')).toHaveStyle({ color: '#010203' })
})
