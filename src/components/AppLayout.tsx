import { Suspense } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useQuery } from 'convex/react'
import { Badge, Box, useTheme } from '@mui/material'
import { api } from '../../convex/_generated/api'
import { NotificationsBanner } from './NotificationsBanner'
import { AppShell } from './AppShell'
import { LoadingPage } from './LoadingRows'
import { Avatar } from './Avatar'
import { useKeyboardOpen } from '../lib/appViewport'
import { AppTour } from '../features/tour/AppTour'
import { WhatsNewGate } from '../features/releases/WhatsNewDialog'
import { BarbellIcon, BellIcon, BookIcon, FlameIcon, HistoryIcon, PeopleIcon, ProfileIcon } from './icons'
import { tokens } from '../theme/tokens'
import { GlassCard } from './GlassCard'

// Each tab: route path, label, and a simple inline SVG icon.
const tabs = [
  { to: '/', label: 'Workout', icon: BarbellIcon },
  { to: '/history', label: 'History', icon: HistoryIcon },
  { to: '/nutrition/consistency', label: 'Nutrition', icon: FlameIcon },
  { to: '/friends', label: 'Friends', icon: PeopleIcon },
  { to: '/library', label: 'Library', icon: BookIcon },
]

export function AppLayout() {
  const theme = useTheme()
  const activeColor = theme.palette.primary.light
  const mutedColor = theme.palette.text.secondary
  // Already subscribed to on most screens, so this is a cache hit rather
  // than an extra round trip.
  const profile = useQuery(api.profiles.getMine)
  // Drives the header bell's unread dot — same query the in-page banner
  // already subscribes to, so this doesn't add a new round trip either.
  const unreadNotifications = useQuery(api.notifications.listUnread, { includeTraining: true })
  // So a new message is noticed from anywhere in the app, not only on Friends.
  const unreadChats = useQuery(api.friendThread.unreadFriendIds)
  const keyboardOpen = useKeyboardOpen()

  return (
    <AppShell>
      {/* Top bar. iOS status bar is translucent (viewport-fit=cover), so this
          needs its own safe-area padding or it renders under the notch/clock.
          Sticky (not fixed) — the page itself is the scroll container, so this
          avoids having to hand-sync main's padding to the header's real,
          safe-area-variable height. */}
      <Box
        component="header"
        sx={{
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: `1px solid ${tokens.borderGlass}`,
          bgcolor: tokens.surfaceGlass,
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          pl: 'var(--app-gutter-left)',
          pr: 'var(--app-gutter-right)',
          pt: 'max(1rem, env(safe-area-inset-top))',
          // Was top-padding only, which left the logo and avatar sitting
          // flush against the bottom border.
          pb: 1,
        }}
      >
        <Box
          component="span"
          sx={{
            fontSize: '1.125rem',
            fontWeight: 900,
            fontFamily: 'var(--font-heading)',
            fontSynthesisWeight: 'none',
            textTransform: 'uppercase',
            letterSpacing: '0.15em',
            color: 'primary.light',
          }}
        >
          SWOLE
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {/* Persistent entry point to the notifications inbox — previously
              only reachable via the in-page banner's overflow link once 4+
              notices stacked up. */}
          <NavLink
            to="/notifications"
            aria-label="Notifications"
            data-tour="notifications"
            style={({ isActive }) => ({
              display: 'flex',
              borderRadius: tokens.pill,
              border: `1px solid ${tokens.border}`,
              padding: 8,
              color: isActive ? activeColor : mutedColor,
            })}
          >
            <Badge
              color="error"
              variant="dot"
              invisible={!unreadNotifications || unreadNotifications.length === 0}
            >
              <BellIcon size={20} />
            </Badge>
          </NavLink>
          {/* Your own photo once you've set one; the generic silhouette until
              then. Sized to match the icon's outer circle so the header height
              doesn't shift when an avatar loads. */}
          {profile?.avatarUrl ? (
            <NavLink to="/profile" aria-label="Profile" data-tour="profile" style={{ display: 'flex' }}>
              <Avatar
                src={profile.avatarUrl}
                name={profile.displayName ?? profile.email}
                size={34}
              />
            </NavLink>
          ) : (
            <NavLink
              to="/profile"
              aria-label="Profile"
              data-tour="profile"
              style={({ isActive }) => ({
                display: 'flex',
                borderRadius: tokens.pill,
                border: `1px solid ${tokens.border}`,
                padding: 8,
                color: isActive ? activeColor : mutedColor,
              })}
            >
              <ProfileIcon size={20} />
            </NavLink>
          )}
        </Box>
      </Box>

      {/* Page content. Bottom padding clears the fixed tab bar — derived from
          the tab bar's measured height rather than a fixed 6rem, which was
          both a guess and noticeably more dead space than needed. */}
      <Box
        component="main"
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          // Keeps a focused field clear of the keyboard's edge and the header.
          scrollPaddingBlock: '4rem',
          pl: 'var(--app-gutter-left)',
          pr: 'var(--app-gutter-right)',
          pt: 2,
          pb: 2,
        }}
      >
        <NotificationsBanner />
        <WhatsNewGate />
        <AppTour />
        {/* Inside the shell, so opening a page for the first time never blanks
            the header and tab bar while its code downloads. */}
        <Suspense fallback={<LoadingPage />}>
          <Outlet />
        </Suspense>
      </Box>

      {/* Bottom tab bar — floating pill, inset from the screen edges. This
          outer element is a pure padding wrapper for the horizontal gutter +
          bottom safe-area inset; the pill look lives on the GlassCard nested
          inside. Hidden (not unmounted) while typing: there's no room for it
          above a keyboard, and it would sit right where a thumb is typing. */}
      <Box
        component="nav"
        sx={{
          display: keyboardOpen ? 'none' : 'block',
          flexShrink: 0,
          pl: 'var(--app-gutter-left)',
          pr: 'var(--app-gutter-right)',
          pb: 'max(1rem, env(safe-area-inset-bottom))',
          pt: 1,
        }}
      >
        <GlassCard
          sx={{
            mx: 'auto',
            display: 'flex',
            alignItems: 'center',
            maxWidth: '32rem',
            borderRadius: tokens.pill,
            p: 1,
          }}
        >
          {tabs.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              data-tour={`tab-${label.toLowerCase()}`}
              to={to}
              end={to === '/'}
              style={{ display: 'flex', flex: 1, minWidth: 0, textDecoration: 'none' }}
            >
              {({ isActive }) => (
                <Box
                  sx={{
                    display: 'flex',
                    width: '100%',
                    minWidth: 0,
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 0.5,
                    py: 0.5,
                    fontSize: 10,
                    lineHeight: 1.2,
                    color: isActive ? activeColor : mutedColor,
                    transition: 'color 0.15s ease',
                  }}
                >
                  {/* Oval "pill" hugging just the icon — sized by its own
                      padding rather than the column's full width, so it
                      doesn't stretch into a rectangle sized by the widest
                      label (e.g. "Exercises"). Mirrors GlassTile's Tier B
                      look (a nested, unblurred tile) for just the active
                      tab, rather than importing the component here —
                      GlassTile can't take the isActive ternary and still
                      compose inside NavLink's function-as-children render
                      prop as cleanly as an inline sx. */}
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      px: 1.5,
                      py: 0.5,
                      borderRadius: tokens.pill,
                      border: '1px solid transparent',
                      transition: 'background-color 0.15s ease, border-color 0.15s ease',
                      '& svg': { width: 22, height: 22 },
                      ...(isActive && {
                        bgcolor: tokens.surface2Glass,
                        borderColor: 'rgb(var(--color-border-rgb) / 0.3)',
                      }),
                    }}
                  >
                    <Badge
                      color="error"
                      variant="dot"
                      invisible={to !== '/friends' || !unreadChats || unreadChats.length === 0}
                    >
                      <Icon />
                    </Badge>
                  </Box>
                  <Box
                    component="span"
                    sx={{
                      width: '100%',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      textAlign: 'center',
                    }}
                  >
                    {label}
                  </Box>
                </Box>
              )}
            </NavLink>
          ))}
        </GlassCard>
      </Box>
    </AppShell>
  )
}
