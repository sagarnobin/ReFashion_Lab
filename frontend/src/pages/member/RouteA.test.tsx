import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { GarmentOut, GuideOptionOut, GuideOptionsOut, GuideStateOut, GuideStepOut } from '../../api/types'
import { PICTURE_KEYS, resolvePicture, StepPicture } from '../../components/steps/StepPicture'
import { AppRoutes } from '../../routes/AppRoutes'
import { useToasts } from '../../state/toasts'
import { entry } from '../../test/fixtures'
import { mockFetch, NOORA, renderAt, signedInAs } from '../../test/helpers'

const where = () => screen.getByTestId('location').textContent

const GARMENT: GarmentOut = {
  id: 'RF-0162',
  owner_id: 2,
  type: 'Jeans',
  fabric: 'Denim',
  size: 'Adult L–XL',
  issues: ['Hole or tear'],
  where: ['Knees / lower legs'],
  condition: 'Damaged',
  damage_size: 'Large or torn apart',
  description: '',
  photo_url: null,
  closeup_url: null,
  created_at: '2026-11-27T10:00:00Z',
}

function step(no: number, over: Partial<GuideStepOut> = {}): GuideStepOut {
  return {
    no,
    tag: 'cut',
    variant: 'straight',
    picture: 'cut-straight',
    picture_alt: 'Scissors following a straight dashed line; the scissors move along it.',
    title: `Step title ${no}`,
    text: `Do thing ${no}.`,
    done_when: `thing ${no} is done`,
    safety: 'Cut away from the hand holding the fabric.',
    tools: ['scissors'],
    note: null,
    ...over,
  }
}

function option(over: Partial<GuideOptionOut> = {}): GuideOptionOut {
  return {
    project_id: 'jeans_leg_tote_sewn',
    title: 'Jeans-leg tote, hand-sewn',
    why: 'Uses both upper legs above the tear.',
    level: 'beginner',
    minutes: 120,
    tools: ['scissors', 'needle_thread', 'pins'],
    label: 'lab_tailored',
    label_text: 'Lab method, tailored',
    category: 'Bags',
    steps: [step(1), step(2), step(3)],
    ...over,
  }
}

function options(over: Partial<GuideOptionsOut> = {}): GuideOptionsOut {
  return {
    scan_id: 41,
    source: 'model',
    model: 'gemini-3.5-flash-lite',
    latency_ms: 1240,
    approach: 'repurpose',
    approach_label: 'Repurpose',
    reason: 'major damage, large area',
    summary: 'Large tear at the knee; plenty of good fabric above it.',
    fabric_notes: 'denim · heavy, frays',
    profile: { type: 'jeans', issues: ['hole_tear'], damage_where: ['knees_lower_legs'], damage_size: 'large', usable_area: 'medium' },
    rulebook_version: 'v1',
    options: [
      option(),
      option({ project_id: 'custom', title: 'Knee-patch pouch', label: 'ai_suggestion', label_text: 'AI suggestion', minutes: 45, tools: ['scissors'] }),
    ],
    no_match: null,
    ...over,
  }
}

function guide(over: Partial<GuideStateOut> = {}): GuideStateOut {
  return {
    item_id: 22,
    garment_id: 'RF-0162',
    title: 'Jeans-leg tote, hand-sewn',
    label: 'lab_tailored',
    label_text: 'Lab method, tailored',
    rulebook_version: 'v1',
    status: 'making',
    steps: [step(1, { note: 'Mark both legs at the same height.' }), step(2, { tag: 'press', variant: null, picture: 'press', picture_alt: 'An iron gliding over a seam with a little steam.', tools: ['iron'], safety: 'Let the iron cool on its heel.' }), step(3)],
    done: [],
    current: 1,
    finished: false,
    kept: false,
    result_photo_url: null,
    ...over,
  }
}

describe('Route A options page', () => {
  function setup(extra: Record<string, unknown> = {}) {
    const sent: unknown[] = []
    mockFetch({
      'GET /api/garments/RF-0162': { body: GARMENT },
      'GET /api/me/route-a-answers': { body: { goal: 'bag_accessory', tools: ['scissors', 'needle_thread'], skill: 'first_time', time: 'afternoon' } },
      'POST /api/garments/RF-0162/guide-options': (init: RequestInit) => {
        sent.push(JSON.parse(String(init.body)))
        return { body: options() }
      },
      'POST /api/items': (init: RequestInit) => {
        sent.push(JSON.parse(String(init.body)))
        return { status: 201, body: { item_id: 22 } }
      },
      'GET /api/items/22/guide': { body: guide() },
      ...(extra as object),
    })
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/scan/RF-0162')
    return { sent, user: userEvent.setup() }
  }

  it('pre-fills the remembered setup, asks once, and shows the readout with its source', async () => {
    const { sent, user } = setup()
    expect(await screen.findByRole('heading', { name: 'Your jeans' })).toBeInTheDocument()
    expect(screen.getByText(/Jeans · Denim · Adult L–XL · hole or tear at the knees \/ lower legs \(large or torn apart\)/)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'A bag or accessory' })).toHaveAttribute('aria-pressed', 'true'))
    expect(screen.getByRole('button', { name: 'First time' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Get my options' }))

    const readout = await screen.findByRole('status', { name: 'Station scan result' })
    await within(readout).findByText(/source: gemini-3.5-flash-lite · 1.2 s/)
    expect(within(readout).getByText('denim · heavy, frays', { exact: false })).toBeInTheDocument()
    expect(within(readout).getByText(/REPURPOSE/)).toBeInTheDocument()
    expect(within(readout).getByText('rulebook v1')).toBeInTheDocument()
    expect(sent[0]).toEqual({ goal: 'bag_accessory', tools: ['scissors', 'needle_thread'], skill: 'first_time', time: 'afternoon' })
    expect(screen.getByText('Your setup', { selector: 'dt' })).toBeInTheDocument()
  })

  it('labels each option; arrow keys move the choice; Start saves the server option and opens the guide', async () => {
    const { sent, user } = setup()
    await user.click(await screen.findByRole('button', { name: 'Get my options' }))
    const group = await screen.findByRole('radiogroup', { name: 'Project options' })
    const radios = within(group).getAllByRole('radio')
    expect(radios).toHaveLength(2)
    expect(within(radios[0]!).getByText('Lab method, tailored')).toBeInTheDocument()
    expect(within(radios[1]!).getByText('AI suggestion')).toBeInTheDocument()
    expect(within(radios[1]!).getByText('Ask the Lab if unsure')).toBeInTheDocument()
    expect(radios[0]).toHaveAttribute('aria-checked', 'true')

    radios[0]!.focus()
    await user.keyboard('{ArrowRight}')
    expect(radios[1]).toHaveAttribute('aria-checked', 'true')
    expect(radios[1]).toHaveFocus()
    expect(screen.getAllByText('Knee-patch pouch', { selector: 'strong' })).toHaveLength(2) // card + the Selected bar

    await user.click(screen.getByRole('button', { name: 'Start guided steps' }))
    await waitFor(() => expect(where()).toBe('/guide/22'))
    expect(sent[1]).toEqual({ garment_id: 'RF-0162', scan_id: 41, option_index: 1, route: 'diy' })
  })

  it('no match offers the Lab or a challenge for this garment', async () => {
    const { user } = setup({
      'POST /api/garments/RF-0162/guide-options': {
        body: options({
          source: 'none',
          options: [],
          no_match: { message: 'No guide for this one yet. Hand it to the Lab, post it as a challenge, or be the first to work it out and help grow our upcycling library.', offer_routes: ['lab', 'challenge'] },
        }),
      },
    })
    await user.click(await screen.findByRole('button', { name: 'Get my options' }))
    expect(await screen.findByRole('heading', { name: 'No guide for this one yet' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hand it to the Lab' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Post as a challenge' })).toHaveAttribute('href', '/challenge/new?garment=RF-0162')
    expect(screen.queryByRole('radiogroup')).toBeNull()
  })

  it('a failed request shows in the readout and as a toast with Retry', async () => {
    const { user } = setup({
      'POST /api/garments/RF-0162/guide-options': { status: 429, body: { detail: 'One moment: your guide is still being written' } },
    })
    await user.click(await screen.findByRole('button', { name: 'Get my options' }))
    expect(await screen.findByText(/One moment: your guide is still being written/)).toBeInTheDocument() // in the readout
    const toast = useToasts.getState().toasts.at(-1)
    expect(toast).toMatchObject({ kind: 'error', message: 'One moment: your guide is still being written' })
    expect(toast?.retry).toBeTypeOf('function')
  })
})

describe('Guided steps', () => {
  function setup(state: GuideStateOut = guide(), extra: Record<string, unknown> = {}) {
    const calls: string[] = []
    let current = state
    mockFetch({
      'GET /api/items/22/guide': () => ({ body: current }),
      'GET /api/garments/RF-0162': { body: GARMENT },
      'GET /api/me/items': { body: [entry()] },
      'POST /api/items/22/steps/1/done': () => {
        calls.push('done 1')
        current = { ...current, done: [1], current: 2 }
        return { body: current }
      },
      'DELETE /api/items/22/steps/1/done': () => {
        calls.push('undo 1')
        current = { ...current, done: [], current: 1 }
        return { body: current }
      },
      ...(extra as object),
    })
    signedInAs(NOORA)
    renderAt(<AppRoutes />, '/guide/22')
    return { calls, user: userEvent.setup() }
  }

  it('shows the picture, note, tools and safety; Mark done is locked until "Done when" is ticked', async () => {
    const { calls, user } = setup()
    expect(await screen.findByRole('heading', { level: 1, name: 'Jeans-leg tote, hand-sewn' })).toBeInTheDocument()
    expect(screen.getByText('Lab method, tailored · rulebook v1')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Scissors following a straight dashed line/ })).toBeInTheDocument()
    expect(screen.getByText('STEP 1 OF 3')).toBeInTheDocument()
    expect(await screen.findByText('For your jeans:')).toBeInTheDocument()
    expect(screen.getByText('Scissors')).toBeInTheDocument()
    expect(screen.getByText('Cut away from the hand holding the fabric.')).toBeInTheDocument()

    const mark = screen.getByRole('button', { name: 'Mark done' })
    expect(mark).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: /Done when: thing 1 is done/ }))
    expect(mark).toBeEnabled()
    await user.click(mark)
    await waitFor(() => expect(calls).toEqual(['done 1']))
    expect(await screen.findByText('STEP 2 OF 3')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /An iron gliding over a seam/ })).toBeInTheDocument()
    expect(screen.getByText('Iron')).toBeInTheDocument()
  })

  it('unticking a done step undoes it on the server', async () => {
    const { calls, user } = setup(guide({ done: [1], current: 2 }))
    await user.click(await screen.findByRole('button', { name: /Step title 1/ }))
    const box = screen.getByRole('checkbox', { name: /Done when: thing 1 is done/ })
    expect(box).toBeChecked()
    await user.click(box)
    await waitFor(() => expect(calls).toEqual(['undo 1']))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Mark done' })).toBeDisabled())
  })

  it('all steps done: add the result photo, then send it to the Lab to sell', async () => {
    const calls: string[] = []
    const { user } = setup(guide({ done: [1, 2, 3], current: 4, finished: true }), {
      'POST /api/items/22/result-photo': () => {
        calls.push('photo')
        return { body: guide({ done: [1, 2, 3], current: 4, finished: true, result_photo_url: 'blob:result' }) }
      },
      'POST /api/items/22/finish': (init: RequestInit) => {
        calls.push('finish ' + String(init.body))
        return { body: entry({ id: 22, title: 'Jeans-leg tote, hand-sewn', status: 'qc_waiting' }) }
      },
      'GET /api/me/earnings': { body: null },
    })
    expect(await screen.findByText('ALL 3 STEPS DONE')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Your jeans-leg tote is ready.' })).toBeInTheDocument()
    await user.upload(screen.getByLabelText('Photo of the result'), new File(['x'], 'tote.jpg', { type: 'image/jpeg' }))
    await waitFor(() => expect(calls).toContain('photo'))
    expect(await screen.findByRole('img', { name: 'Your finished piece' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Send to the Lab to sell' }))
    await waitFor(() => expect(where()).toBe('/profile'))
    expect(calls).toContain('finish {"choice":"sell"}')
  })

  it('Keep it finishes without the Lab', async () => {
    const calls: string[] = []
    const { user } = setup(guide({ done: [1, 2, 3], current: 4, finished: true }), {
      'POST /api/items/22/finish': (init: RequestInit) => {
        calls.push(String(init.body))
        return { body: entry({ id: 22, kept: true }) }
      },
      'GET /api/me/earnings': { body: null },
    })
    await user.click(await screen.findByRole('button', { name: 'Keep it' }))
    await waitFor(() => expect(calls).toEqual(['{"choice":"keep"}']))
    await waitFor(() => expect(where()).toBe('/profile'))
  })
})

describe('Step pictures', () => {
  // Every picture in tags.json (tag-variant, or tag for tags without variants).
  const RULEBOOK = {
    prepare: ['wash', 'flatten'],
    measure: [],
    mark: ['line', 'around_damage', 'pattern'],
    cut: ['straight', 'curve', 'circle', 'around_damage', 'strips'],
    unpick: [],
    pin: [],
    stitch_hand: ['running', 'back', 'whip', 'blanket'],
    stitch_machine: ['straight', 'zigzag'],
    hem: ['fold', 'double_fold'],
    join: ['sides', 'base', 'panels'],
    patch: ['outside', 'inside'],
    decorate: ['sashiko', 'embroidery', 'applique', 'fabric_paint'],
    knot: ['fringe', 'tie'],
    braid: ['yarn', 'plait'],
    attach: ['strap', 'button', 'elastic', 'zip'],
    fill: [],
    press: [],
    finish: ['trim', 'turn_out', 'photo'],
  }
  const keys = Object.entries(RULEBOOK).flatMap(([tag, vs]) => (vs.length ? vs.map((v) => `${tag}-${v}`) : [tag]))

  it('has a drawing for all 43 rulebook pictures', () => {
    expect(keys).toHaveLength(43)
    expect([...PICTURE_KEYS].sort()).toEqual([...keys].sort())
  })

  it('each renders an SVG labelled with its description', () => {
    for (const key of keys) {
      const { unmount } = render(<StepPicture picture={key} alt={`picture ${key}`} />)
      const img = screen.getByRole('img', { name: `picture ${key}` })
      expect(img.tagName.toLowerCase()).toBe('svg')
      expect(img.childElementCount).toBeGreaterThan(0)
      unmount()
    }
  })

  it('a bare tag or unknown variant falls back to the tag default', () => {
    expect(resolvePicture('cut')).toBe('cut-straight')
    expect(resolvePicture('decorate-glitter')).toBe('decorate-sashiko')
    expect(resolvePicture('press')).toBe('press')
  })
})
