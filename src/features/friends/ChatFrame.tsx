import { Box } from '@mui/material'
import { AppShell } from '../../components/AppShell'

// The full-screen frame every conversation sits in, in place of the app's
// header and tab bar: a header row, then the thread and composer. Shared by
// 1:1 chats (ChatShell) and clan chat (ClanChatPage).
export function ChatFrame({ header, children }: { header: React.ReactNode; children: React.ReactNode }) {
  return (
    <AppShell data-chat>
      <Box
        component="header"
        sx={{
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          borderBottom: '1px solid',
          borderColor: 'divider',
          bgcolor: 'background.paper',
          pl: 'max(0.25rem, env(safe-area-inset-left))',
          pr: 'max(0.25rem, env(safe-area-inset-right))',
          pt: 'max(0.5rem, env(safe-area-inset-top))',
          pb: 0.75,
        }}
      >
        {header}
      </Box>
      {children}
    </AppShell>
  )
}
