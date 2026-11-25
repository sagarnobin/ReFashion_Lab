import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AUTO_DISMISS_MS, toast, useToasts } from '../state/toasts'
import { ADMIN, signedInAs } from '../test/helpers'
import { Toaster } from './Toaster'

describe('Toaster', () => {
  it('a success toast goes away on its own', () => {
    vi.useFakeTimers()
    render(<Toaster />)
    act(() => {
      toast.success('RF-0161 approved')
    })
    expect(screen.getByRole('status')).toHaveTextContent('RF-0161 approved')
    act(() => {
      vi.advanceTimersByTime(AUTO_DISMISS_MS + 10)
    })
    expect(screen.queryByText('RF-0161 approved')).not.toBeInTheDocument()
  })

  it('an error with Retry stays and calls the retry', async () => {
    const retry = vi.fn()
    render(<Toaster />)
    act(() => {
      toast.error("The station isn't answering", { retry })
    })
    expect(screen.getByRole('alert')).toHaveTextContent("The station isn't answering")
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }))
    expect(retry).toHaveBeenCalledOnce()
    expect(useToasts.getState().toasts).toEqual([])
  })

  it('keeps at most three and can be dismissed', async () => {
    render(<Toaster />)
    act(() => {
      for (const n of [1, 2, 3, 4]) toast.error(`Error ${n}`, { retry: () => {} })
    })
    expect(screen.getAllByRole('alert').map((a) => a.textContent)).toEqual([
      expect.stringContaining('Error 2'),
      expect.stringContaining('Error 3'),
      expect.stringContaining('Error 4'),
    ])
    await userEvent.setup().click(screen.getAllByRole('button', { name: 'Dismiss' })[0]!)
    expect(screen.getAllByRole('alert')).toHaveLength(2)
  })

  it('Lab staff get the dark Lab style', () => {
    signedInAs(ADMIN)
    render(<Toaster />)
    act(() => {
      toast.success('CH-033 published')
    })
    expect(screen.getByRole('status').className).toContain('lab')
  })
})
