import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery } from 'convex/react'
import { Box, Button, IconButton, Menu, MenuItem, Typography } from '@mui/material'
import type { FunctionReturnType } from 'convex/server'
import { api } from '../../../convex/_generated/api'
import { ClipboardIcon, MoreIcon } from '../../components/icons'
import { FirstVisitTip } from '../../components/FirstVisitTip'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { GlassTile } from '../../components/GlassTile'
import { RoutineEditor, type RoutineDraft } from './RoutineEditor'
import { LoadingRows } from '../../components/LoadingRows'

type SavedRoutine = FunctionReturnType<typeof api.routines.list>[number]

export function RoutinesTab() {
  const routines = useQuery(api.routines.list)
  const startFromRoutine = useMutation(api.routines.startFromRoutine)
  const removeRoutine = useMutation(api.routines.remove)
  const navigate = useNavigate()

  // null = list view; otherwise the editor is open ('new' or an existing draft).
  const [editing, setEditing] = useState<RoutineDraft | 'new' | null>(null)
  const [startError, setStartError] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ anchor: HTMLElement; routine: SavedRoutine } | null>(null)
  const [deleting, setDeleting] = useState<SavedRoutine | null>(null)

  if (editing !== null) {
    return (
      <RoutineEditor
        initial={editing === 'new' ? null : editing}
        onClose={() => setEditing(null)}
      />
    )
  }

  async function handleStart(routineId: (typeof routines & object)[number]['_id']) {
    setStartError(null)
    try {
      await startFromRoutine({ routineId })
      navigate('/') // jump to the Workout tab, which now shows the active session
    } catch {
      setStartError('Finish your current workout first.')
    }
  }

  return (
    <Box sx={{ mt: 2 }}>
      <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button variant="contained" size="small" onClick={() => setEditing('new')}>
          + New
        </Button>
      </Box>
      <FirstVisitTip tabKey="routines" />

      {startError && (
        <Typography variant="body2" color="error" sx={{ mt: 1.5 }}>
          {startError}
        </Typography>
      )}

      {routines === undefined ? (
        <LoadingRows />
      ) : routines.length === 0 ? (
        <Box sx={{ mt: 4, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, textAlign: 'center' }}>
          <ClipboardIcon size={32} />
          <Typography color="text.secondary">No routines yet. Build one and start workouts with two taps.</Typography>
        </Box>
      ) : (
        <Box sx={{ mt: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          {routines.map((routine) => (
            <GlassTile key={routine._id} sx={{ p: 2 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Typography sx={{ flex: 1, minWidth: 0, fontWeight: 600 }}>{routine.name}</Typography>
                <IconButton
                  aria-label={`Options for ${routine.name}`}
                  sx={{ flexShrink: 0, width: 44, height: 44, my: -1.25, mr: -1.25, color: 'text.secondary' }}
                  onClick={(e) => setMenu({ anchor: e.currentTarget, routine })}
                >
                  <MoreIcon />
                </IconButton>
              </Box>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                {routine.exercises.map((ex) => `${ex.targetSets}×${ex.name}`).join(' · ')}
              </Typography>
              <Box sx={{ mt: 1.5, display: 'flex', gap: 1 }}>
                <Button variant="contained" fullWidth onClick={() => void handleStart(routine._id)}>
                  Start
                </Button>
                <Button variant="outlined" color="inherit" fullWidth onClick={() => setEditing(routine)}>
                  Edit
                </Button>
              </Box>
            </GlassTile>
          ))}
        </Box>
      )}

      <Menu anchorEl={menu?.anchor} open={menu !== null} onClose={() => setMenu(null)}>
        <MenuItem
          onClick={() => {
            // Opens as a new, unsaved routine, so it can be changed first.
            if (menu) setEditing({ name: `${menu.routine.name} copy`.slice(0, 80), exercises: menu.routine.exercises })
            setMenu(null)
          }}
        >
          Duplicate
        </MenuItem>
        <MenuItem
          sx={{ color: 'error.main' }}
          onClick={() => {
            setDeleting(menu?.routine ?? null)
            setMenu(null)
          }}
        >
          Delete
        </MenuItem>
      </Menu>
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={`Delete routine "${deleting?.name ?? ''}"?`}
        description="Workouts you've already done with it stay in your history."
        confirmLabel="Delete"
        destructive
        onConfirm={() => {
          if (!deleting) return
          setStartError(null)
          removeRoutine({ routineId: deleting._id }).catch(() => setStartError("Couldn't delete that. Try again."))
        }}
      />
    </Box>
  )
}
