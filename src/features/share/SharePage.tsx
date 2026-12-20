import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from 'convex/react'
import { Box, Button, Typography } from '@mui/material'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { ShareCard } from './ShareCard'
import { useCardExport } from './useCardExport'
import { CHECKERBOARD_SX, type CardVariant } from './cardVariant'
import { cardFileName, isRectFormat, SHARE_FORMAT_OPTIONS, type ShareFormat } from './cardFormat'
import { RectCard } from './RectCard'
import { computeShareStats } from './shareStats'
import { useCoverBlob } from './useCoverBlob'
import { blobToDataUrl } from '../../lib/blobToDataUrl'
import { formatShortDate } from '../../lib/dates'
import { errorMessage } from '../../lib/errors'
import { optimizeImage } from '../../lib/optimizeImage'
import { CardExportButtons, CardOptions } from './CardExportControls'
import { GlassTile } from '../../components/GlassTile'
import { BackIcon, CameraIcon, ImageIcon } from '../../components/icons'
import { LoadingPage } from '../../components/LoadingRows'

export function SharePage() {
  const { workoutId } = useParams()
  const detail = useQuery(api.history.getDetail, {
    workoutId: workoutId as Id<'workouts'>,
  })

  const [format, setFormat] = useState<ShareFormat>('portrait')
  const { frameRef, busy, error: exportError, share, save } = useCardExport(cardFileName(detail?.name ?? 'workout', format))
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const galleryInputRef = useRef<HTMLInputElement>(null)

  // Undefined until you choose: the workout's own cover photo. Null is "no photo".
  const [picked, setPicked] = useState<string | null | undefined>(undefined)
  const { cover, loading: coverLoading, failed: coverFailed } = useCoverBlob(
    detail?.exercises.find((e) => e.photo)?.photo,
  )
  const [processing, setProcessing] = useState(false)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const photoUrl = picked === undefined ? (cover?.url ?? null) : picked
  const [variant, setVariant] = useState<CardVariant>('card')

  // Shrunk first: a full-size phone photo is too heavy to embed in the export
  // reliably. A data: URL rather than blob:, for the reason in useCoverBlob.
  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // allow re-picking the same file
    if (!file) return
    setPhotoError(null)
    setProcessing(true)
    try {
      setPicked(await blobToDataUrl((await optimizeImage(file, 'post')).blob))
    } catch (err) {
      setPhotoError(errorMessage(err, 'Could not read that photo.'))
    } finally {
      setProcessing(false)
    }
  }

  if (detail === undefined)
    return (
      <LoadingPage />
    )
  if (detail === null)
    return (
      <Box sx={{ mt: 4, textAlign: 'center' }}>
        <Typography color="text.secondary">Workout not found.</Typography>
        <Typography component={Link} to="/history" color="primary.main" sx={{ textDecoration: 'underline' }}>
          Back to history
        </Typography>
      </Box>
    )

  return (
    <Box>
      <Typography component={Link} to={`/history/${detail._id}`} variant="body2" color="text.secondary" sx={{ textDecoration: 'none' }}>
        <BackIcon /> Workout
      </Typography>
      <Typography variant="h4" sx={{ mt: 1, fontWeight: 'bold' }}>
        Share Workout
      </Typography>

      {/* Hidden inputs: camera vs. gallery */}
      <Box
        component="input"
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => void handleFile(e)}
        sx={{ display: 'none' }}
      />
      <Box
        component="input"
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => void handleFile(e)}
        sx={{ display: 'none' }}
      />

      {/* The exportable preview. The checkerboard is on this wrapper, which
          sits OUTSIDE frameRef and so never reaches the PNG — without it a
          transparent card looks identical to a solid one against the app's
          own dark page. */}
      <Box
        sx={{
          mt: 2,
          overflow: 'hidden',
          borderRadius: '12px',
          border: '1px solid',
          borderColor: 'divider',
          ...(variant === 'transparent' ? CHECKERBOARD_SX : null),
        }}
      >
        {isRectFormat(format) ? (
          <RectCard
            ref={frameRef}
            format={format}
            variant={variant}
            photoUrl={photoUrl}
            title={detail.name}
            date={formatShortDate(detail.startedAt)}
            durationMs={(detail.endedAt ?? detail.startedAt) - detail.startedAt}
            prCount={detail.prExerciseIds.length}
            {...computeShareStats(detail.exercises, detail.prExerciseIds)}
          />
        ) : (
          <ShareCard ref={frameRef} detail={detail} photoUrl={photoUrl} variant={variant} format={format} />
        )}
      </Box>

      <CardExportButtons
        busy={busy}
        photoLoading={processing || (picked === undefined && coverLoading)}
        error={
          exportError ??
          photoError ??
          (picked === undefined && coverFailed ? "Couldn't load your workout photo, so it isn't on this card." : null)
        }
        onSave={() => void save()}
        onShare={() => void share()}
      />

      <Typography variant="overline" color="text.secondary" component="h2" sx={{ display: 'block', mt: 3 }}>
        Photo and style
      </Typography>
      <Box sx={{ mt: 0.5, display: 'flex', gap: 1 }}>
        <GlassTile
          component="button"
          onClick={() => cameraInputRef.current?.click()}
          sx={{ flex: 1, py: 1.5, fontSize: '0.875rem', fontWeight: 600, border: 'none', cursor: 'pointer', font: 'inherit', color: 'text.primary' }}
        >
          <CameraIcon /> Take Photo
        </GlassTile>
        <GlassTile
          component="button"
          onClick={() => galleryInputRef.current?.click()}
          sx={{ flex: 1, py: 1.5, fontSize: '0.875rem', fontWeight: 600, border: 'none', cursor: 'pointer', font: 'inherit', color: 'text.primary' }}
        >
          <ImageIcon /> Choose Photo
        </GlassTile>
      </Box>

      {photoUrl && (
        <Button size="small" color="inherit" sx={{ mt: 0.5, color: 'text.secondary' }} onClick={() => setPicked(null)}>
          Remove photo
        </Button>
      )}

      <CardOptions options={SHARE_FORMAT_OPTIONS} format={format} onFormatChange={setFormat} variant={variant} onVariantChange={setVariant} />

    </Box>
  )
}
