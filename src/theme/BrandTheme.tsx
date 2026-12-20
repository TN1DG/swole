import type { ReactNode } from 'react'
import { Box, ThemeProvider } from '@mui/material'
import { buildTheme } from './index'
import { THEME_PRESETS } from './presets'

const brandTheme = buildTheme(THEME_PRESETS.rust)

/**
 * Swole's own fonts and colours, whatever theme the user picked. Around the cards
 * people export and send to others, which should always look like Swole.
 */
export function BrandTheme({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider theme={brandTheme}>
      <Box sx={{ fontFamily: brandTheme.typography.fontFamily }}>{children}</Box>
    </ThemeProvider>
  )
}
