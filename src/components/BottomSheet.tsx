import { Drawer, type DrawerProps, type SxProps, type Theme } from '@mui/material'
import { useKeyboardOpen } from '../lib/appViewport'
import { corner } from '../theme/tokens'

// Wraps MUI's bottom Drawer with the app's existing bottom-sheet look
// (rounded top corners only, safe-area-aware bottom padding, capped at the
// app shell's max width) — replaces the hand-rolled `fixed inset-0 z-50`
// overlay previously duplicated identically across ExerciseDetail,
// ExerciseForm, and ExercisePicker. Drawer already handles backdrop-click-
// to-dismiss, focus trapping, and Escape, which that hand-rolled version
// didn't.
export function BottomSheet({
  children,
  paperSx,
  ...props
}: DrawerProps & { paperSx?: SxProps<Theme> }) {
  const keyboardOpen = useKeyboardOpen()
  return (
    <Drawer
      anchor="bottom"
      slotProps={{
        paper: {
          sx: [
            {
              borderTopLeftRadius: corner(16),
              borderTopRightRadius: corner(16),
              mx: 'auto',
              width: '100%',
              maxWidth: '32rem', // matches AppLayout's max-w-lg shell
              // Sits on top of the keyboard rather than behind it.
              bottom: 'var(--app-bottom-inset, 0px)',
              maxHeight: 'calc(var(--app-height, 100svh) * 0.85)',
              pb: keyboardOpen ? '1rem' : 'max(1rem, env(safe-area-inset-bottom))',
            },
            ...(Array.isArray(paperSx) ? paperSx : [paperSx]),
          ],
        },
      }}
      {...props}
    >
      {children}
    </Drawer>
  )
}
