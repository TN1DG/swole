import { forwardRef, useState } from 'react'
import { Box, Typography } from '@mui/material'
import { BarbellIcon, TrophyIcon } from '../../components/icons'
import { formatDuration } from '../../../convex/fitness'
import { photoShape, type PhotoShape } from '../../lib/photoShape'
import { useWeightUnit } from '../../lib/useWeightUnit'
import { BrandTheme } from '../../theme/BrandTheme'
import { brandTokens as tokens } from '../../theme/tokens'
import { TRANSPARENT_TEXT_SX, type CardVariant } from './cardVariant'
import { FORMAT_ASPECT, type RectFormat } from './cardFormat'
import { listLayout } from './listLayout'
import { repsText } from '../workouts/setDisplay'
import type { computeShareStats } from './shareStats'

type Line = ReturnType<typeof computeShareStats>['lines'][number]

// Every length in this card is in cqw (hundredths of the card's width), so it
// looks the same in a phone preview and in the 1080px export.
const PHOTO_SIZE: Record<RectFormat, Record<PhotoShape, [width: number, height: number]>> = {
  portrait: { portrait: [27, 36], square: [36, 36], landscape: [44, 33] },
  landscape: { portrait: [36, 48.25], square: [36, 36], landscape: [32, 27] },
}

/**
 * The rectangular export: a small photo beside the exercises, rather than one
 * filling the card, so a long session still fits. Same rules as CardFrame: the
 * geometry never depends on the variant, and colors are hardcoded because the
 * card is always dark.
 */
export const RectCard = forwardRef<
  HTMLDivElement,
  {
    format: RectFormat
    variant: CardVariant
    photoUrl: string | null
    title: string
    date: string
    durationMs: number
    volumeKg: number
    setCount: number
    prCount: number
    lines: Line[]
  }
>(function RectCard(
  { format, variant, photoUrl, title, date, durationMs, volumeKg, setCount, prCount, lines },
  ref,
) {
  const { formatWeightWithUnit } = useWeightUnit()
  // Measured rather than passed in, because a just-picked photo has no stored size.
  const [shape, setShape] = useState<PhotoShape>('portrait')
  const [photoWidth, photoHeight] = PHOTO_SIZE[format][shape]
  const layout = listLayout(format, lines.length)
  const shown = lines.slice(0, layout.max)
  const transparent = variant === 'transparent'

  const photo = photoUrl && (
    <Box
      component="img"
      src={photoUrl}
      alt=""
      onLoad={(e: React.SyntheticEvent<HTMLImageElement>) =>
        setShape(
          photoShape({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight }),
        )
      }
      sx={{
        flexShrink: 0,
        width: `${photoWidth}cqw`,
        height: `${photoHeight}cqw`,
        objectFit: 'cover',
        borderRadius: '2cqw',
      }}
    />
  )

  const heading = (
    <Box sx={{ minWidth: 0, flex: format === 'portrait' ? 1 : undefined }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: '1.5cqw', color: tokens.accent }}>
        <BarbellIcon size={14} />
        <Typography
          component="span"
          sx={{ fontSize: '2.4cqw', fontWeight: 900, letterSpacing: '0.2em', textTransform: 'uppercase' }}
        >
          Swole
        </Typography>
      </Box>
      <Typography noWrap sx={{ fontSize: '5cqw', fontWeight: 900, lineHeight: 1.25 }}>
        {title}
      </Typography>
      <Typography sx={{ fontSize: '2.8cqw', lineHeight: 1.4, color: 'rgb(255 255 255 / 0.75)' }}>
        {date} · {formatDuration(durationMs)} · {formatWeightWithUnit(volumeKg)} · {setCount} sets
        {prCount > 0 && ` · ${prCount} PR${prCount > 1 ? 's' : ''}`}
      </Typography>
    </Box>
  )

  const list = (
    <Box sx={{ minWidth: 0, fontSize: `${layout.font}cqw`, lineHeight: 1.4 }}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`,
          columnGap: '3cqw',
        }}
      >
        {shown.map((line) => (
          <Box key={line.id} sx={{ display: 'flex', justifyContent: 'space-between', gap: '2cqw', minWidth: 0 }}>
            <Box
              component="span"
              sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500 }}
            >
              {line.setCount} × {line.name}
              {line.isPr && <> <TrophyIcon color="#fbbf24" label="Record" /></>}
            </Box>
            {layout.columns === 1 && line.top && line.top.weightKg > 0 && (
              <Box component="span" sx={{ flexShrink: 0, color: 'rgb(255 255 255 / 0.75)' }}>
                {formatWeightWithUnit(line.top.weightKg)} × {repsText(line.top)}
              </Box>
            )}
          </Box>
        ))}
      </Box>
      {lines.length > shown.length && (
        <Box sx={{ color: 'rgb(255 255 255 / 0.65)' }}>+{lines.length - shown.length} more</Box>
      )}
    </Box>
  )

  return (
    <BrandTheme>
      <Box
        ref={ref}
        data-format={format}
        sx={{
          containerType: 'inline-size',
          position: 'relative',
          width: '100%',
          aspectRatio: FORMAT_ASPECT[format],
          overflow: 'hidden',
          color: '#fff',
          bgcolor: transparent ? 'transparent' : tokens.surface,
          ...(transparent ? (TRANSPARENT_TEXT_SX as object) : null),
        }}
      >
        {format === 'portrait' ? (
          <Box sx={{ position: 'absolute', inset: '4cqw', display: 'flex', flexDirection: 'column', gap: '4cqw' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: '4cqw' }}>
              {photo}
              {heading}
            </Box>
            <Box sx={{ height: '1px', bgcolor: 'rgb(255 255 255 / 0.2)' }} />
            {list}
          </Box>
        ) : (
          <Box sx={{ position: 'absolute', inset: '4cqw', display: 'flex', alignItems: 'center', gap: '4cqw' }}>
            {photo}
            <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '2cqw' }}>
              {heading}
              {list}
            </Box>
          </Box>
        )}
      </Box>
    </BrandTheme>
  )
})
