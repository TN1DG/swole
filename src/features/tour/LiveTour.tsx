import { useEffect, useRef, useState } from 'react'
import { Box, Button, Modal, Typography } from '@mui/material'
import { corner } from '../../theme/tokens'

export type TourStep = { target: string; title: string; body: string }

const PAD = 6

const find = (target: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`)].find(
    (el) => el.getClientRects().length > 0,
  )

/**
 * Walks through real controls on screen, spotlighting each in turn. A step points
 * at an element by its `data-tour` attribute; steps whose element isn't there are
 * left out. The app underneath can't be tapped until the tour is done or skipped.
 */
export function LiveTour({ steps, onDone }: { steps: TourStep[]; onDone: () => void }) {
  const [present, setPresent] = useState<TourStep[] | null>(null)
  const [index, setIndex] = useState(0)
  const [rect, setRect] = useState<{ top: number; left: number; width: number; height: number } | null>(null)
  const step = present?.[index]
  const done = useRef(onDone)
  useEffect(() => {
    done.current = onDone
  })

  // Decided once the screen is drawn. Nothing to point at means nothing to show.
  useEffect(() => {
    const found = steps.filter((s) => find(s.target))
    if (found.length === 0) done.current()
    else setPresent(found)
  }, [steps])

  // Followed every frame rather than measured once: photos loading, notices
  // arriving and the address bar hiding all move things after the step opens.
  useEffect(() => {
    if (!step) return
    find(step.target)?.scrollIntoView({ block: 'center' })
    let frame = 0
    const follow = () => {
      const box = find(step.target)?.getBoundingClientRect()
      if (box) {
        setRect((old) =>
          old && old.top === box.top && old.left === box.left && old.width === box.width && old.height === box.height
            ? old
            : { top: box.top, left: box.left, width: box.width, height: box.height },
        )
      }
      frame = requestAnimationFrame(follow)
    }
    follow()
    return () => cancelAnimationFrame(frame)
  }, [step])

  if (!present || !step || !rect) return null
  const isLast = index === present.length - 1
  // The card goes on whichever side of the target has more room.
  const below = rect.top + rect.height / 2 < window.innerHeight / 2

  return (
    <Modal open hideBackdrop onClose={onDone} aria-labelledby="live-tour-title" aria-describedby="live-tour-body">
      <Box sx={{ position: 'fixed', inset: 0, outline: 'none' }}>
        <Box
          aria-hidden
          sx={{
            position: 'fixed',
            borderRadius: corner(12),
            border: '2px solid',
            borderColor: 'primary.main',
            // Darkens everything except the target.
            boxShadow: '0 0 0 200vmax rgb(0 0 0 / 0.72)',
            transition: 'top 0.2s ease, left 0.2s ease, width 0.2s ease, height 0.2s ease',
            '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
          }}
          style={{
            top: rect.top - PAD,
            left: rect.left - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
          }}
        />
        <Box
          data-testid="tour-card"
          sx={{
            position: 'fixed',
            left: 16,
            right: 16,
            mx: 'auto',
            maxWidth: '26rem',
            p: 2,
            borderRadius: corner(16),
            border: '1px solid',
            borderColor: 'divider',
            bgcolor: 'background.paper',
          }}
          style={
            below
              ? { top: rect.top + rect.height + PAD + 12 }
              : { bottom: window.innerHeight - rect.top + PAD + 12 }
          }
        >
          <Typography variant="caption" color="text.secondary">
            {index + 1} of {present.length}
          </Typography>
          <Typography id="live-tour-title" sx={{ fontWeight: 700 }}>
            {step.title}
          </Typography>
          <Typography id="live-tour-body" variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {step.body}
          </Typography>
          <Box sx={{ mt: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
            {!isLast && (
              <Button color="inherit" onClick={onDone} sx={{ mr: 'auto', color: 'text.secondary' }}>
                Skip tour
              </Button>
            )}
            {index > 0 && (
              <Button color="inherit" onClick={() => setIndex(index - 1)} sx={{ ml: isLast ? 'auto' : 0 }}>
                Back
              </Button>
            )}
            <Button variant="contained" autoFocus onClick={isLast ? onDone : () => setIndex(index + 1)}>
              {isLast ? 'Got it' : 'Next'}
            </Button>
          </Box>
        </Box>
      </Box>
    </Modal>
  )
}
