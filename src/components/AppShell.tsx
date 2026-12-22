import { useLayoutEffect } from 'react'
import { Box } from '@mui/material'

// How many shells are mounted, so moving from one to another (tabs to chat)
// never unlocks the document in between.
let mounted = 0

/**
 * The frame every signed-in screen sits in: a fixed column exactly as tall as
 * the visible area (see lib/appViewport.ts), so a keyboard shortens it rather
 * than pushing it around. Out of document flow, so it adds no scrollable
 * height; only what's inside it scrolls.
 *
 * The document is locked only while a shell is mounted, because sign-in and
 * onboarding are ordinary pages that do need to scroll.
 */
export function AppShell({ children, ...props }: { children: React.ReactNode; 'data-chat'?: boolean }) {
  useLayoutEffect(() => {
    mounted++
    document.documentElement.classList.add('app-shell')
    return () => {
      mounted--
      if (mounted === 0) document.documentElement.classList.remove('app-shell')
    }
  }, [])

  return (
    <Box
      {...props}
      sx={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        height: 'var(--app-height, 100dvh)',
        // A margin rather than a transform: a transformed ancestor would become
        // the containing block of any fixed element inside it.
        marginTop: 'var(--app-offset-top, 0px)',
        mx: 'auto',
        display: 'flex',
        maxWidth: '32rem',
        flexDirection: 'column',
        // `clip`, not `hidden`: a hidden box can still be scrolled by the browser
        // to reveal a focused field, which slides the whole app up.
        overflow: 'clip',
      }}
    >
      {children}
    </Box>
  )
}
