import { useRef, useState } from 'react'
import { Box, Button, Dialog, Typography } from '@mui/material'
import { SLIDES } from './slides'
import { corner, tokens } from '../../theme/tokens'

const SWIPE_PX = 50

/** The screenshot slideshow. Skip leaves the guide; the last slide starts the live tour. */
export function TourSlides({ onSkip, onStartTour }: { onSkip: () => void; onStartTour: () => void }) {
  const [index, setIndex] = useState(0)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const slide = SLIDES[index]!
  const isLast = index === SLIDES.length - 1

  const go = (delta: number) => setIndex((i) => Math.min(SLIDES.length - 1, Math.max(0, i + delta)))

  return (
    <Dialog
      open
      fullScreen
      onClose={onSkip}
      // globalStyles keeps ordinary dialogs off the screen's edges; this fills it.
      sx={{
        '& .MuiDialog-container.MuiDialog-container': { p: 0 },
        '& .MuiDialog-container .MuiDialog-paper.MuiDialog-paper': { maxHeight: 'none' },
      }}
      aria-labelledby="tour-title"
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') go(1)
        if (e.key === 'ArrowLeft') go(-1)
      }}
    >
      <Box
        onTouchStart={(e) => {
          const t = e.touches[0]
          touch.current = t ? { x: t.clientX, y: t.clientY } : null
        }}
        onTouchEnd={(e) => {
          const t = e.changedTouches[0]
          if (!t || !touch.current) return
          const dx = t.clientX - touch.current.x
          const dy = t.clientY - touch.current.y
          // Mostly sideways, so scrolling the text never turns the page.
          if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1)
        }}
        sx={{
          mx: 'auto',
          width: '100%',
          maxWidth: '32rem',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          px: 2.5,
          pt: 'max(0.75rem, env(safe-area-inset-top))',
          pb: 'max(1rem, env(safe-area-inset-bottom))',
        }}
      >
        <Box sx={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Typography variant="body2" color="text.secondary" aria-live="polite">
            {index + 1} of {SLIDES.length}
          </Typography>
          <Button color="inherit" onClick={onSkip} sx={{ color: 'text.secondary', minHeight: 44 }}>
            Skip
          </Button>
        </Box>

        <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          <Box
            component="img"
            key={slide.image}
            src={slide.image}
            alt={slide.alt}
            width={780}
            height={720}
            sx={{
              display: 'block',
              mx: 'auto',
              width: 'auto',
              height: 'auto',
              maxWidth: '100%',
              // Leaves room for the text on short phones.
              maxHeight: 'max(9rem, min(42svh, calc(100svh - 27rem)))',
              borderRadius: corner(16),
              border: '1px solid',
              borderColor: 'divider',
            }}
          />
          <Typography id="tour-title" variant="h5" component="h2" sx={{ mt: 2, fontWeight: 900, letterSpacing: '-0.02em' }}>
            {slide.title}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 0.5 }}>
            {slide.body}
          </Typography>
          <Box component="ul" sx={{ m: 0, mt: 1.5, pl: 2.5, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
            {slide.steps.map((step) => (
              <Typography key={step} component="li" variant="body2">
                {step}
              </Typography>
            ))}
          </Box>
        </Box>

        {/* Fetched ahead, so Next never shows an empty frame. */}
        {!isLast && <link rel="preload" as="image" href={SLIDES[index + 1]!.image} />}

        <Box aria-hidden sx={{ flexShrink: 0, mt: 1.5, display: 'flex', justifyContent: 'center', gap: 0.75 }}>
          {SLIDES.map((s, i) => (
            <Box
              key={s.image}
              sx={{
                height: 6,
                width: i === index ? 24 : 6,
                borderRadius: tokens.pill,
                bgcolor: i === index ? 'primary.main' : 'surface2.main',
              }}
            />
          ))}
        </Box>
        <Box sx={{ flexShrink: 0, mt: 1.5, display: 'flex', gap: 1 }}>
          {index > 0 && (
            <Button variant="outlined" color="inherit" onClick={() => go(-1)} sx={{ flex: 1 }}>
              Back
            </Button>
          )}
          <Button variant="contained" onClick={isLast ? onStartTour : () => go(1)} sx={{ flex: 2 }}>
            {isLast ? 'Show me around' : 'Next'}
          </Button>
        </Box>
      </Box>
    </Dialog>
  )
}
