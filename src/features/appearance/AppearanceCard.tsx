import { Link } from 'react-router-dom'
import { Box, Button, Typography } from '@mui/material'
import { GlassCard } from '../../components/GlassCard'
import { activeTheme } from '../../theme/appearance'
import { corner } from '../../theme/tokens'
import { useAppearance, usePhoneMode } from '../../theme/useAppearance'
import { ThemeThumbnail } from './ThemePreview'

/** The way in to the Appearance page, from Profile. */
export function AppearanceCard() {
  const { appearance } = useAppearance()
  const active = activeTheme(appearance, usePhoneMode())
  return (
    <GlassCard sx={{ mt: 2, display: 'flex', alignItems: 'center', gap: 1.5 }}>
      <Box sx={{ width: 84, flexShrink: 0, overflow: 'hidden', borderRadius: corner(10), border: '1px solid', borderColor: 'divider' }}>
        <ThemeThumbnail theme={active} />
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontWeight: 600 }}>Appearance</Typography>
        <Typography variant="body2" color="text.secondary">
          {active.label}
          {appearance.other !== null && ', matching your phone'}
        </Typography>
      </Box>
      <Button component={Link} to="/profile/appearance" variant="outlined" size="small" sx={{ flexShrink: 0 }}>
        Change
      </Button>
    </GlassCard>
  )
}
