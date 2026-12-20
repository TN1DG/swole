import { useRef, useState } from 'react'
import { useMutation } from 'convex/react'
import { ConvexError } from 'convex/values'
import { Box, Button, ButtonBase, Dialog, Typography } from '@mui/material'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import type { WorkoutPhoto } from '../../../convex/workoutPhotos'
import { errorMessage } from '../../lib/errors'
import { optimizeImage } from '../../lib/optimizeImage'
import { uploadBlob } from '../../lib/uploadBlob'
import { CameraIcon } from '../../components/icons'
import { corner } from '../../theme/tokens'

const SIZE = 40

function Viewer({
  photo,
  onClose,
  children,
}: {
  photo: WorkoutPhoto
  onClose: () => void
  children?: React.ReactNode
}) {
  return (
    <Dialog fullScreen open onClose={onClose}>
      <Box
        role="button"
        aria-label="Close photo"
        onClick={onClose}
        sx={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          bgcolor: '#000',
        }}
      >
        <Box
          component="img"
          src={photo.url}
          alt="Exercise"
          sx={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
        />
      </Box>
      {children && (
        <Box
          sx={{
            display: 'flex',
            gap: 1,
            p: 2,
            pb: 'max(1rem, env(safe-area-inset-bottom))',
            bgcolor: 'background.default',
          }}
        >
          {children}
        </Box>
      )}
    </Dialog>
  )
}

function Thumbnail({ photo, label, onClick }: { photo: WorkoutPhoto; label: string; onClick: () => void }) {
  return (
    <ButtonBase aria-label={label} onClick={onClick} sx={{ flexShrink: 0, borderRadius: corner(6) }}>
      <Box
        component="img"
        src={photo.url}
        alt=""
        loading="lazy"
        sx={{ width: SIZE, height: SIZE, objectFit: 'cover', borderRadius: corner(6), display: 'block' }}
      />
    </ButtonBase>
  )
}

/** Someone else's exercise photo: look, don't touch. */
export function ExercisePhotoView({ photo, name }: { photo: WorkoutPhoto; name: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Thumbnail photo={photo} label={`Photo of ${name}`} onClick={() => setOpen(true)} />
      {open && <Viewer photo={photo} onClose={() => setOpen(false)} />}
    </>
  )
}

/** Your own exercise's photo: add one, or view, replace and remove it. */
export function ExercisePhoto({
  workoutExerciseId,
  photo,
  name,
}: {
  workoutExerciseId: Id<'workoutExercises'>
  photo: WorkoutPhoto | null | undefined
  name: string
}) {
  const generateUploadUrl = useMutation(api.workoutPhotos.generateUploadUrl)
  const setPhoto = useMutation(api.workoutPhotos.setPhoto)
  const removePhoto = useMutation(api.workoutPhotos.removePhoto)
  const fileRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(action: () => Promise<unknown>, fallback: string) {
    setError(null)
    setBusy(true)
    setOpen(false)
    try {
      await action()
    } catch (err) {
      setError(errorMessage(err, fallback))
    } finally {
      setBusy(false)
    }
  }

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // allow re-picking the same file
    if (!file) return
    void run(async () => {
      const { blob, width, height } = await optimizeImage(file, 'workout')
      const storageId = await uploadBlob(() => generateUploadUrl({}), blob)
      const result = await setPhoto({ workoutExerciseId, storageId, width, height })
      if (!result.ok) throw new ConvexError(result.error)
    }, 'Could not add that photo.')
  }

  return (
    <>
      {/* No `capture`, so a phone offers both the camera and the gallery. */}
      <Box
        component="input"
        ref={fileRef}
        type="file"
        accept="image/*"
        aria-label={`Choose a photo for ${name}`}
        onChange={pick}
        sx={{ display: 'none' }}
      />
      {photo && !busy ? (
        <Thumbnail photo={photo} label={`Photo of ${name}`} onClick={() => setOpen(true)} />
      ) : (
        <ButtonBase
          aria-label={busy ? 'Saving photo' : `Add a photo of ${name}`}
          disabled={busy}
          onClick={() => fileRef.current?.click()}
          sx={{
            flexShrink: 0,
            width: SIZE,
            height: SIZE,
            borderRadius: corner(6),
            border: '1px dashed',
            borderColor: 'divider',
            opacity: busy ? 0.6 : 1,
          }}
        >
          {busy ? '…' : <CameraIcon size={20} />}
        </ButtonBase>
      )}

      {error && (
        <Dialog open onClose={() => setError(null)}>
          <Typography sx={{ p: 3, pb: 1 }}>{error}</Typography>
          <Button sx={{ m: 1 }} onClick={() => setError(null)}>
            OK
          </Button>
        </Dialog>
      )}

      {open && photo && (
        <Viewer photo={photo} onClose={() => setOpen(false)}>
          <Button variant="contained" fullWidth onClick={() => fileRef.current?.click()}>
            Replace
          </Button>
          <Button
            variant="outlined"
            color="error"
            fullWidth
            onClick={() => void run(() => removePhoto({ workoutExerciseId }), 'Could not remove that photo.')}
          >
            Remove
          </Button>
        </Viewer>
      )}
    </>
  )
}
