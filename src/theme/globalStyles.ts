import type { CSSObject } from '@mui/material/styles'
import { contrastRatio } from './contrast'
import { cssVarsFor } from './cssVars'
import { themeMode, type AppTheme } from './presets'

// Re-published as plain CSS custom properties for consumers that can't read
// the MUI theme via React context: ProgressChart.tsx/ProgressRing.tsx/
// CalendarView.tsx (hand-rolled SVG reading var(--color-accent) etc.) and
// the modern-screenshot PNG-export pipeline (ShareCard/WorkoutBreakdown/
// FriendTrophyCard), which snapshots real computed CSS, and for tokens.ts, whose
// values are references to these. Same literal values as the MUI theme
// (src/theme/index.ts), both built from the active preset.
export const buildGlobalStyles = (theme: AppTheme): CSSObject => ({
  ':root': {
    // Horizontal page gutter. A plain 1rem on most phones, but widened to
    // clear the notch/rounded corner when a landscape iPhone reports a
    // left/right safe-area inset. Every full-bleed element (the chat header
    // and composer) cancels this with a negative margin, so it has to be one
    // shared value rather than a hardcoded 16px in each place.
    '--app-gutter-left': 'max(1rem, env(safe-area-inset-left))',
    '--app-gutter-right': 'max(1rem, env(safe-area-inset-right))',
    // Overridden by lib/appViewport.ts where iOS has already left the room.
    '--app-safe-bottom': 'env(safe-area-inset-bottom, 0px)',
    // Under the floating tab bar. About 21px on an iPhone, where iOS puts its own.
    '--app-nav-gap': 'max(12px, calc(env(safe-area-inset-bottom, 0px) - 13px))',
    ...cssVarsFor(theme),
  },
  'html, body, #root': {
    minHeight: '100svh',
  },
  'html, body': {
    // NOT `overflow: hidden` — pre-auth/onboarding screens (SignInPage,
    // WelcomeCarousel) render outside AppLayout as plain document-flow pages
    // with just a `minHeight`, and rely on the document itself being
    // scrollable when their content (e.g. the stats form with the keyboard
    // open) is taller than one viewport. AppShell locks the document itself,
    // through the `app-shell` class below, only while it's mounted.
    // `overscroll-behavior: none` kills rubber-band bounce past a scroll
    // boundary; the matching bg color is a last-resort fallback for any
    // sliver still visible through Safari's own chrome during that bounce.
    overscrollBehavior: 'none',
    backgroundColor: theme.bg,
  },
  'html.app-shell, html.app-shell body': {
    overflow: 'hidden',
  },
  // The strip iOS leaves under an installed app can't be drawn in, but it does
  // take this colour, so in a chat it reads as the lower part of the message box.
  'html.app-shell.app-bottom-strip:has([data-chat])': {
    backgroundColor: theme.surface,
  },
  // Dialogs centre themselves in, and stay within, what the keyboard leaves.
  '.MuiDialog-container': {
    height: 'var(--app-height, 100%)',
    marginTop: 'var(--app-offset-top, 0px)',
  },
  '.MuiDialog-container .MuiDialog-paper': {
    maxHeight: 'calc(100% - 32px)',
  },
  // No browser-blue, underlined links: each one says how it should look.
  a: {
    color: 'inherit',
    textDecoration: 'none',
  },
  // The browser's own clear button is bright blue whatever the theme.
  'input[type="search"]::-webkit-search-cancel-button': {
    filter: 'grayscale(1) brightness(1.4)',
  },
  html: {
    // Inherited, so it covers every scroll area. Not `color-scheme: dark`, which
    // would also paint an opaque backdrop behind embedded frames (Turnstile).
    scrollbarColor: 'var(--color-border) transparent',
    // Stops iOS Safari inflating body text when the phone is rotated to
    // landscape, which otherwise reflows every list row mid-workout.
    WebkitTextSizeAdjust: '100%',
    // Reserves the scrollbar's width permanently, whether or not the current
    // page actually scrolls. Without this, the floating bottom nav (centered
    // via `mx: auto` inside a fixed, viewport-wide bar) re-centers a few
    // pixels differently between a tall page (scrollbar present) and a short
    // one (no scrollbar) — the "nav jumps between pages" bug. No effect on
    // mobile, where scrollbars already overlay content at zero width.
    scrollbarGutter: 'stable',
  },
  body: {
    margin: 0,
    position: 'relative',
    // Removes the grey flash Chrome/Safari on Android paints over every
    // tapped button. MUI already renders its own ripple/hover feedback, so
    // the native highlight is pure double-up.
    WebkitTapHighlightColor: 'transparent',
  },
  // What's behind everything: a soft glow, ruled lines, or nothing.
  'body::before': {
    content: '""',
    position: 'fixed',
    inset: 0,
    zIndex: 0,
    pointerEvents: 'none',
    background: 'var(--backdrop-image)',
  },
  // Faint oxidized-metal grain on top of the glow; subliminal texture, not
  // noise you consciously notice. Both sit behind #root so neither blocks
  // interaction.
  'body::after': {
    content: '""',
    position: 'fixed',
    inset: 0,
    zIndex: 0,
    pointerEvents: 'none',
    opacity: 'var(--grain-opacity)',
    mixBlendMode: 'overlay',
    backgroundImage:
      'url("data:image/svg+xml;utf8,<svg xmlns=\'http://www.w3.org/2000/svg\'><filter id=\'n\'><feTurbulence type=\'fractalNoise\' baseFrequency=\'0.85\' numOctaves=\'2\' stitchTiles=\'stitch\'/></filter><rect width=\'100%25\' height=\'100%25\' filter=\'url(%23n)\'/></svg>")',
  },
  '#root': {
    position: 'relative',
    zIndex: 1,
  },
  // An icon added before 1.10.0 keeps the black-translucent status bar for good:
  // white clock and battery text over the page, which a light theme would hide. So
  // light themes put their accent behind it. Newer icons have no top inset, so this
  // has no height there. Touch-callout is iOS only.
  ...(themeMode(theme) === 'light' && {
    '@supports (-webkit-touch-callout: none)': {
      '@media (display-mode: standalone)': {
        'html::before': {
          content: '""',
          position: 'fixed',
          insetInline: 0,
          top: 0,
          height: 'env(safe-area-inset-top)',
          zIndex: 2000,
          pointerEvents: 'none',
          backgroundColor: contrastRatio(theme.accent, '#ffffff') >= 3 ? theme.accent : theme.text,
        },
      },
    },
  }),
})
