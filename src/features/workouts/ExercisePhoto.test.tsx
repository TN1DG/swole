import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName } from 'convex/server'
import { ConvexError } from 'convex/values'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ calls: [] as [string, unknown][], result: { ok: true } as unknown }))

vi.mock('convex/react', () => ({
  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => async (args: unknown) => {
    state.calls.push([getFunctionName(ref), args])
    return state.result
  },
}))
const optimizeImage = vi.hoisted(() => vi.fn())
vi.mock('../../lib/optimizeImage', () => ({ optimizeImage }))
vi.mock('../../lib/uploadBlob', () => ({ uploadBlob: async () => 'stored1' }))

const { ExercisePhoto, ExercisePhotoView } = await import('./ExercisePhoto')

const photo = { url: 'https://x/p', width: 600, height: 800 }
const file = new File(['x'], 'x.png', { type: 'image/png' })
const show = (current: typeof photo | null) =>
  render(<ExercisePhoto workoutExerciseId={'we1' as never} photo={current} name="Bench" />)

beforeEach(() => {
  state.calls = []
  state.result = { ok: true }
  optimizeImage.mockResolvedValue({ blob: new Blob(), width: 600, height: 800 })
})

describe('ExercisePhoto', () => {
  it('uploads an optimized photo', async () => {
    show(null)
    await userEvent.upload(screen.getByLabelText('Choose a photo for Bench'), file)
    expect(state.calls).toContainEqual([
      'workoutPhotos:setPhoto',
      { workoutExerciseId: 'we1', storageId: 'stored1', width: 600, height: 800 },
    ])
    expect(await screen.findByRole('button', { name: 'Add a photo of Bench' })).toBeEnabled()
  })

  it('says why a photo was refused', async () => {
    state.result = { ok: false, error: 'Too big' }
    show(null)
    await userEvent.upload(screen.getByLabelText('Choose a photo for Bench'), file)
    expect(await screen.findByText('Too big')).toBeInTheDocument()
  })

  it('says why a photo could not be read', async () => {
    optimizeImage.mockRejectedValue(new ConvexError('Unsupported'))
    show(null)
    await userEvent.upload(screen.getByLabelText('Choose a photo for Bench'), file)
    expect(await screen.findByText('Unsupported')).toBeInTheDocument()
  })

  it('opens the photo, and can remove it', async () => {
    show(photo)
    await userEvent.click(screen.getByRole('button', { name: 'Photo of Bench' }))
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(state.calls).toEqual([['workoutPhotos:removePhoto', { workoutExerciseId: 'we1' }]])
  })
})

describe('ExercisePhotoView', () => {
  it("shows a friend's photo without any way to change it", async () => {
    render(<ExercisePhotoView photo={photo} name="Bench" />)
    await userEvent.click(screen.getByRole('button', { name: 'Photo of Bench' }))
    expect(screen.getByAltText('Exercise')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
  })
})
