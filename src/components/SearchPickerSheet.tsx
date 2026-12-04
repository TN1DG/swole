import { useState, type ReactNode } from 'react'
import { Box, Drawer, IconButton, List, ListItemButton, ListItemText, TextField, Typography } from '@mui/material'
import { useKeyboardOpen } from '../lib/appViewport'
import { CloseIcon } from './icons'
import { noScrollbarSx } from '../theme/noScrollbar'

type Props<T> = {
  title: string
  items: T[] | undefined
  getKey: (item: T) => string
  matchesSearch: (item: T, search: string) => boolean
  primary: (item: T) => ReactNode
  secondary: (item: T) => ReactNode
  emptyMessage: string
  onPick: (item: T) => void
  onClose: () => void
}

/**
 * A full-height panel with a client-side-filtered search list; tap a row to pick
 * it.
 *
 * Pinned to the top of the visible area rather than hung from the bottom of the
 * screen: when the keyboard opens, only the list's bottom edge moves, so the search
 * box and the rows stay exactly where they were. The search box isn't focused on a
 * touchscreen either. That would raise the keyboard mid-slide (which makes iOS pan
 * the page) and cover half of a list people usually just scroll.
 */
export function SearchPickerSheet<T>({
  title,
  items,
  getKey,
  matchesSearch,
  primary,
  secondary,
  emptyMessage,
  onPick,
  onClose,
}: Props<T>) {
  const [search, setSearch] = useState('')
  const keyboardOpen = useKeyboardOpen()

  const filtered = (items ?? []).filter((item) => matchesSearch(item, search))

  return (
    <Drawer
      open
      anchor="bottom"
      onClose={() => onClose()}
      slotProps={{
        paper: {
          role: 'dialog',
          'aria-label': title,
          sx: {
            top: 'var(--app-offset-top, 0px)',
            bottom: 'auto',
            height: 'var(--app-height, 100dvh)',
            maxHeight: 'none',
            mx: 'auto',
            width: '100%',
            maxWidth: '32rem', // matches AppShell
            display: 'flex',
            flexDirection: 'column',
            overflow: 'clip',
            pl: 'var(--app-gutter-left)',
            pr: 'var(--app-gutter-right)',
            pt: 'max(0.75rem, env(safe-area-inset-top))',
          },
        },
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
          {title}
        </Typography>
        <IconButton aria-label="Close" edge="end" sx={{ color: 'text.secondary', width: 44, height: 44 }} onClick={() => onClose()}>
          <CloseIcon size={20} />
        </IconButton>
      </Box>
      <TextField
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search…"
        autoFocus={!window.matchMedia?.('(pointer: coarse)').matches}
        fullWidth
        sx={{ flexShrink: 0, mt: 0.5 }}
        slotProps={{ htmlInput: { type: 'search', enterKeyHint: 'search', autoComplete: 'off', 'aria-label': 'Search' } }}
      />
      <List sx={{
          mt: 1.5,
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          pb: keyboardOpen ? 1 : 'max(1rem, env(safe-area-inset-bottom))',
          ...noScrollbarSx,
        }} disablePadding>
        {filtered.map((item) => (
          <ListItemButton
            key={getKey(item)}
            onClick={() => onPick(item)}
            sx={{ borderBottom: '1px solid', borderColor: 'divider', px: 0.5, py: 1.5 }}
          >
            <ListItemText primary={primary(item)} secondary={secondary(item)} />
          </ListItemButton>
        ))}
        {items !== undefined && filtered.length === 0 && (
          <Typography color="text.secondary" sx={{ mt: 3, textAlign: 'center' }}>
            {emptyMessage}
          </Typography>
        )}
      </List>
    </Drawer>
  )
}
