import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SearchPickerSheet } from './SearchPickerSheet'

function show(onPick = vi.fn(), onClose = vi.fn()) {
  render(
    <SearchPickerSheet
      title="Add Exercise"
      items={['Bench', 'Squat']}
      getKey={(x) => x}
      matchesSearch={(x, q) => x.toLowerCase().includes(q.toLowerCase())}
      primary={(x) => x}
      secondary={() => ''}
      emptyMessage="None"
      onPick={onPick}
      onClose={onClose}
    />,
  )
  return { onPick, onClose }
}

afterEach(() => vi.unstubAllGlobals())

describe('SearchPickerSheet', () => {
  it('filters, picks and closes', async () => {
    const { onPick, onClose } = show()
    await userEvent.type(screen.getByRole('searchbox'), 'sq')
    expect(screen.queryByText('Bench')).not.toBeInTheDocument()
    await userEvent.click(screen.getByText('Squat'))
    expect(onPick).toHaveBeenCalledWith('Squat')
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalled()
  })

  // Hung from the bottom, it jumped up the screen when the keyboard opened.
  it('is pinned to the top of the visible area', () => {
    show()
    const panel = screen.getByRole('dialog', { name: 'Add Exercise' })
    expect(getComputedStyle(panel).bottom).toBe('auto')
  })

  it('does not raise the keyboard by itself on a touchscreen', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    show()
    expect(screen.getByRole('searchbox')).not.toHaveFocus()
  })
})
