import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Box, Button, MenuItem, TextField, Typography } from '@mui/material'
import {
  CUSTOM_THEME_ID,
  THEME_COLOR_KEYS,
  THEME_PRESET_IDS,
  THEME_STYLE_KEYS,
  THEME_STYLE_OPTIONS,
  type CustomTheme,
  type ThemeColorKey,
  type ThemeId,
  type ThemeStyle,
  type ThemeStyleKey,
} from '../../../convex/themePresets'
import { GlassCard } from '../../components/GlassCard'
import { BackIcon } from '../../components/icons'
import { SegmentedControl } from '../../components/SegmentedControl'
import { activeTheme, pickTheme } from '../../theme/appearance'
import { FONTS } from '../../theme/fonts'
import { customToTheme, THEME_PRESETS, themeFor, unreadableColors } from '../../theme/presets'
import { corner } from '../../theme/tokens'
import { usePhoneMode } from '../../theme/useAppearance'
import { ThemePreview } from './ThemePreview'
import { useSaveAppearance } from './useSaveAppearance'

// Most noticeable first.
const COLORS: [ThemeColorKey, string][] = [
  ['accent', 'Main colour'],
  ['accentFg', 'Words on buttons'],
  ['bg', 'Background'],
  ['surface', 'Cards'],
  ['surface2', 'Tiles and tracks'],
  ['border', 'Outlines'],
  ['text', 'Text'],
  ['muted', 'Quieter text'],
]
const COLOR_LABELS = Object.fromEntries(COLORS) as Record<ThemeColorKey, string>

type ChoiceKey = Exclude<ThemeStyleKey, 'headingFont' | 'bodyFont'>
const CHOICES: { key: ChoiceKey; title: string; labels: Record<string, string> }[] = [
  { key: 'corners', title: 'Corners', labels: { sharp: 'Sharp', slight: 'Slight', round: 'Round', extra: 'Extra' } },
  { key: 'lines', title: 'Outlines', labels: { thin: 'Thin', bold: 'Bold', double: 'Double' } },
  { key: 'depth', title: 'Card style', labels: { glass: 'Glass', flat: 'Flat', hard: 'Block shadow' } },
  { key: 'bars', title: 'Progress bars', labels: { solid: 'Solid', striped: 'Striped', segmented: 'Blocks' } },
  { key: 'backdrop', title: 'Behind everything', labels: { glow: 'Glow', plain: 'Plain', ruled: 'Lines', grid: 'Grid' } },
]

/** Just the parts that get saved, without a preset's id, label and note. */
function toCustom(theme: CustomTheme): CustomTheme {
  return Object.fromEntries(
    [...THEME_COLOR_KEYS, ...THEME_STYLE_KEYS].map((key) => [key, theme[key]]),
  ) as CustomTheme
}

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (hex: string) => void }) {
  // What's being typed, until it's a whole colour. Null shows the real value.
  const [typing, setTyping] = useState<string | null>(null)
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, py: 0.5 }}>
      <Box
        component="input"
        type="color"
        aria-label={label}
        value={value}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
          setTyping(null)
          onChange(e.target.value)
        }}
        sx={{
          flexShrink: 0,
          width: 48,
          height: 44,
          p: 0,
          border: '1px solid',
          borderColor: 'divider',
          borderRadius: corner(10),
          bgcolor: 'transparent',
          cursor: 'pointer',
          '&::-webkit-color-swatch-wrapper': { p: 0 },
          '&::-webkit-color-swatch': { border: 0, borderRadius: corner(9) },
          '&::-moz-color-swatch': { border: 0, borderRadius: corner(9) },
        }}
      />
      <Typography sx={{ flex: 1, minWidth: 0 }}>{label}</Typography>
      <TextField
        size="small"
        value={typing ?? value}
        onChange={(e) => {
          const text = e.target.value.trim()
          const hex = `#${text.replace(/^#/, '')}`.toLowerCase()
          const whole = /^#[0-9a-f]{6}$/.test(hex)
          setTyping(whole ? null : text)
          if (whole) onChange(hex)
        }}
        onBlur={() => setTyping(null)}
        slotProps={{
          htmlInput: { 'aria-label': `${label} code`, maxLength: 7, autoCapitalize: 'off', spellCheck: false },
        }}
        sx={{ width: 112, flexShrink: 0 }}
      />
    </Box>
  )
}

export function CustomThemePage() {
  const { appearance, save, error } = useSaveAppearance()
  const navigate = useNavigate()
  const phone = usePhoneMode()
  const [startedFrom, setStartedFrom] = useState<ThemeId>(() =>
    appearance.custom ? CUSTOM_THEME_ID : activeTheme(appearance, phone).id,
  )
  const [draft, setDraft] = useState<CustomTheme>(() =>
    toCustom(appearance.custom ?? activeTheme(appearance, phone)),
  )
  const [saving, setSaving] = useState(false)
  const moved = unreadableColors(draft)

  const set = (change: Partial<CustomTheme>) => setDraft((current) => ({ ...current, ...change }))

  async function handleSave() {
    setSaving(true)
    const ok = await save(pickTheme({ ...appearance, custom: draft }, CUSTOM_THEME_ID))
    setSaving(false)
    if (ok) void navigate('/profile/appearance')
  }

  const fontField = (key: 'headingFont' | 'bodyFont', label: string) => (
    <TextField
      select
      fullWidth
      size="small"
      label={label}
      value={draft[key]}
      onChange={(e) => set({ [key]: e.target.value } as Partial<ThemeStyle>)}
    >
      {THEME_STYLE_OPTIONS[key].map((font) => (
        <MenuItem key={font} value={font} sx={{ fontFamily: FONTS[font].family }}>
          {FONTS[font].label}
        </MenuItem>
      ))}
    </TextField>
  )

  return (
    <Box>
      <Typography component={Link} to="/profile/appearance" variant="body2" color="text.secondary">
        <BackIcon /> Appearance
      </Typography>
      <Typography variant="h4" sx={{ mt: 1, fontWeight: 'bold' }}>
        Your theme
      </Typography>

      {/* Stays in view, so every change can be seen as it's made. */}
      <Box sx={{ position: 'sticky', top: 0, zIndex: 2, pt: 1.5, pb: 1 }}>
        <ThemePreview theme={customToTheme(draft)} />
      </Box>
      {moved.length > 0 && (
        <Typography role="status" variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          Adjusted so everything stays readable: {moved.map((key) => COLOR_LABELS[key].toLowerCase()).join(', ')}.
        </Typography>
      )}

      <TextField
        select
        fullWidth
        size="small"
        label="Start from"
        value={startedFrom}
        onChange={(e) => {
          const id = e.target.value as ThemeId
          setStartedFrom(id)
          setDraft(toCustom(id === CUSTOM_THEME_ID && appearance.custom ? appearance.custom : themeFor(id, null)))
        }}
        sx={{ mt: 1 }}
      >
        {appearance.custom && <MenuItem value={CUSTOM_THEME_ID}>Your saved theme</MenuItem>}
        {THEME_PRESET_IDS.map((id) => (
          <MenuItem key={id} value={id}>
            {THEME_PRESETS[id].label}
          </MenuItem>
        ))}
      </TextField>

      <GlassCard sx={{ mt: 2 }}>
        <Typography variant="h6" component="h2" sx={{ mb: 0.5 }}>
          Colours
        </Typography>
        {COLORS.map(([key, label]) => (
          <ColorRow key={key} label={label} value={draft[key]} onChange={(hex) => set({ [key]: hex })} />
        ))}
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          Green for done, red for problems and gold for records stay, so they always mean the same thing.
        </Typography>
      </GlassCard>

      <GlassCard sx={{ mt: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Typography variant="h6" component="h2">
          Lettering
        </Typography>
        {fontField('headingFont', 'Titles')}
        {fontField('bodyFont', 'Everything else')}
      </GlassCard>

      <GlassCard sx={{ mt: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Typography variant="h6" component="h2">
          Shape
        </Typography>
        {CHOICES.map(({ key, title, labels }) => (
          <Box key={key} role="group" aria-label={title}>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
              {title}
            </Typography>
            <SegmentedControl
              value={draft[key] as string}
              onChange={(value) => set({ [key]: value } as Partial<ThemeStyle>)}
              options={Object.entries(labels).map(([value, label]) => ({ value, label }))}
            />
          </Box>
        ))}
      </GlassCard>

      {error && (
        <Typography role="alert" variant="body2" color="error.main" sx={{ mt: 2 }}>
          {error}
        </Typography>
      )}
      <Box sx={{ mt: 2, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
        <Button component={Link} to="/profile/appearance" variant="outlined">
          Cancel
        </Button>
        <Button variant="contained" disabled={saving} onClick={() => void handleSave()}>
          Save and use
        </Button>
      </Box>
    </Box>
  )
}
