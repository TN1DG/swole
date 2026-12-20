import { Box, Button, Typography } from '@mui/material'
import { SegmentedControl } from '../../components/SegmentedControl'
import type { CardVariant } from './cardVariant'
import { FORMAT_HINTS, type ShareFormat } from './cardFormat'

const VARIANT_HINTS: Record<CardVariant, string> = {
  card: 'A solid card, ready to post as-is.',
  transparent: 'No background — drop it straight onto another photo.',
}

/** Shape and Card/Transparent pickers, shared by both card pages. */
export function CardOptions<F extends ShareFormat>({
  options,
  format,
  onFormatChange,
  variant,
  onVariantChange,
}: {
  options: { value: F; label: string }[]
  format: F
  onFormatChange: (format: F) => void
  variant: CardVariant
  onVariantChange: (variant: CardVariant) => void
}) {
  return (
    <>
      <Box sx={{ mt: 1.5 }}>
        <SegmentedControl value={format} onChange={onFormatChange} options={options} />
      </Box>
      <Box sx={{ mt: 1 }}>
        <SegmentedControl
          value={variant}
          onChange={onVariantChange}
          options={[
            { value: 'card', label: 'Card' },
            { value: 'transparent', label: 'Transparent' },
          ]}
        />
      </Box>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
        {FORMAT_HINTS[format]} {VARIANT_HINTS[variant]}
      </Typography>
    </>
  )
}

/** Save to Photos (fewest taps) and Share to… (the OS share sheet). */
export function CardExportButtons({
  busy,
  photoLoading = false,
  error,
  onSave,
  onShare,
}: {
  busy: boolean
  /** Saving now would leave the photo out, so wait for it. */
  photoLoading?: boolean
  error?: string | null
  onSave: () => void
  onShare: () => void
}) {
  return (
    <>
      <Box sx={{ mt: 2, display: 'flex', gap: 1 }}>
        <Button variant="contained" fullWidth disabled={busy || photoLoading} onClick={onSave}>
          {busy ? 'Rendering…' : photoLoading ? 'Loading photo…' : 'Save to Photos'}
        </Button>
        <Button variant="outlined" color="inherit" fullWidth disabled={busy || photoLoading} onClick={onShare}>
          Share to…
        </Button>
      </Box>
      {error && (
        <Typography role="alert" variant="body2" color="error" sx={{ mt: 1 }}>
          {error}
        </Typography>
      )}
    </>
  )
}
