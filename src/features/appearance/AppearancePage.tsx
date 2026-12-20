import { Link } from 'react-router-dom'
import { Box, Button, ButtonBase, Switch, Typography } from '@mui/material'
import { GlassCard } from '../../components/GlassCard'
import { BackIcon } from '../../components/icons'
import { pickTheme, setFollowPhone } from '../../theme/appearance'
import { customToTheme, THEME_GROUPS, THEME_PRESETS, themeMode, type AppTheme } from '../../theme/presets'
import { corner } from '../../theme/tokens'
import { usePhoneMode } from '../../theme/useAppearance'
import { ThemeThumbnail } from './ThemePreview'
import { useSaveAppearance } from './useSaveAppearance'

export function AppearancePage() {
  const { appearance, save, error } = useSaveAppearance()
  const phone = usePhoneMode()
  const following = appearance.other !== null
  const custom = appearance.custom && customToTheme(appearance.custom)

  function tile(theme: AppTheme, note: string) {
    const selected = theme.id === appearance.theme || theme.id === appearance.other
    // While following the phone two are selected, so say which is which.
    const when = themeMode(theme) === 'light' ? 'Light mode' : 'Dark mode'
    return (
      <ButtonBase
        key={theme.id}
        aria-pressed={selected}
        onClick={() => void save(pickTheme(appearance, theme.id))}
        sx={{ display: 'block', minWidth: 0, textAlign: 'left', borderRadius: corner(12) }}
      >
        <Box
          sx={{
            overflow: 'hidden',
            borderRadius: corner(12),
            border: '2px solid',
            borderColor: selected ? 'primary.light' : 'divider',
          }}
        >
          <ThemeThumbnail theme={theme} />
        </Box>
        <Typography variant="body2" sx={{ mt: 0.5, fontWeight: 600 }}>
          {theme.label}
        </Typography>
        <Typography variant="caption" color={selected ? 'primary.main' : 'text.secondary'} sx={{ display: 'block', lineHeight: 1.3 }}>
          {selected ? (following ? when : 'In use') : note}
        </Typography>
      </ButtonBase>
    )
  }

  return (
    <Box>
      <Typography component={Link} to="/profile" variant="body2" color="text.secondary">
        <BackIcon /> Profile
      </Typography>
      <Typography variant="h4" sx={{ mt: 1, fontWeight: 'bold' }}>
        Appearance
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        On every device you sign in to. Only you see it.
      </Typography>

      {error && (
        <Typography role="alert" variant="body2" color="error.main" sx={{ mt: 1 }}>
          {error}
        </Typography>
      )}

      <GlassCard component="label" sx={{ mt: 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, cursor: 'pointer' }}>
        <Box>
          <Typography sx={{ fontWeight: 600 }}>Match my phone</Typography>
          <Typography variant="body2" color="text.secondary">
            {following
              ? 'Pick one light and one dark theme below. Swole switches when your phone does.'
              : 'Switch between a light and a dark theme when your phone does.'}
          </Typography>
        </Box>
        <Switch
          checked={following}
          onChange={(e) => void save(setFollowPhone(appearance, e.target.checked, phone))}
          sx={{ flexShrink: 0 }}
        />
      </GlassCard>

      <GlassCard sx={{ mt: 2 }}>
        <Typography sx={{ fontWeight: 600 }}>{custom ? 'Your own theme' : 'Make your own'}</Typography>
        <Typography variant="body2" color="text.secondary">
          Choose every colour, the lettering, corners, outlines and more.
        </Typography>
        <Box sx={{ mt: 1.5, display: 'grid', gridTemplateColumns: custom ? '1fr 1fr' : '1fr', gap: 1.5, alignItems: 'center' }}>
          {custom && tile(custom, 'Tap to use')}
          <Button component={Link} to="/profile/appearance/custom" variant={custom ? 'outlined' : 'contained'}>
            {custom ? 'Edit' : 'Customise'}
          </Button>
        </Box>
      </GlassCard>

      {THEME_GROUPS.map((group) => (
        <Box key={group.title} component="section" sx={{ mt: 3 }}>
          <Typography variant="overline" color="text.secondary" component="h2">
            {group.title}
          </Typography>
          <Box sx={{ mt: 1, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 1.5 }}>
            {group.ids.map((id) => tile(THEME_PRESETS[id], THEME_PRESETS[id].note))}
          </Box>
        </Box>
      ))}
    </Box>
  )
}
