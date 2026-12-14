import { act, render } from '@testing-library/react'

import { Platform, View } from '../__mocks__/react-native'
import Animated from '../__mocks__/react-native-reanimated'
import { DualZoneLayout, SIDE_BY_SIDE_GAP } from '../DualZoneLayout'
import { FourZoneLayout } from '../FourZoneLayout'
import { DualZoneLayoutState } from '../useDualZoneLayout'
import { useZoneBounds, ZoneBounds } from '../useZoneBounds'

// Same shape the mocked View hands back through `ref.measureInWindow` - see
// src/__mocks__/react-native.ts's FAKE_MEASURED_RECT. y=120, height=48, so bottom = 168.
const MEASURED_TOP = 120
const MEASURED_BOTTOM = 168
const MEASURED_MID = 144

// Fires the sharedZone wrapper's onLayout - the one View.mock call that received an onLayout prop
// - which is what actually triggers measureShared in real usage (the shared row's own layout
// landing after mount). Wrapped in act() since it drives a setState (sharedBounds).
function measureSharedZone() {
  const sharedZoneCall = View.mock.calls.find(([props]) => typeof props?.onLayout === 'function')
  act(() => {
    sharedZoneCall?.[0]?.onLayout?.()
  })
}

function measureFourZoneLayout() {
  const layoutCalls = View.mock.calls.filter(([props]) => typeof props?.onLayout === 'function')
  act(() => {
    layoutCalls.forEach(([props]) => props?.onLayout?.())
  })
}

// There's no DOM way to read a React context from outside, so this renders as one of p1/p2/shared and reports whatever
// bounds it sees via a callback instead.
function BoundsProbe({ label, onValue }: { label: string; onValue: (value: ZoneBounds | null) => void }) {
  onValue(useZoneBounds())
  return label
}

// The text a zone's wrapper was handed, through the bounds provider round it.
function textOf(children: unknown): string {
  const inner = (children as { props?: { children?: unknown } } | undefined)?.props?.children
  return typeof inner === 'string' ? inner : ''
}

// Flattens a style prop's array of entries into one object, as React Native would.
function flatStyle(style: unknown): Record<string, unknown> {
  return Object.assign({}, ...[style].flat(Infinity).filter(Boolean))
}

// The spacers between the shared row and the halves: every View whose style starts at 28pt.
function zoneGaps() {
  return View.mock.calls.map(([props]) => props).filter((props) => flatStyle(props?.style).flexBasis === 28)
}

function panelLayout(overrides: Partial<DualZoneLayoutState> = {}): DualZoneLayoutState {
  return { orientationMode: 'faceToFace', p1OnRight: true, upsideDown: false, ...overrides }
}

// Style props render as an array (`[styles.x, panelFadeStyle, cond && styles.elevated]`), not a
// flattened object - this mock's own StyleSheet.create/flatten are both identity (see
// __mocks__/react-native.ts), matching real RN's own array-of-styles prop shape closely enough to
// assert against directly rather than needing a real flatten step.
function hasElevatedStyle(style: unknown): boolean {
  const styles = Array.isArray(style) ? style : [style]
  return styles.some((entry) => !!entry && typeof entry === 'object' && (entry as { zIndex?: number }).zIndex === 100)
}

describe('DualZoneLayout', () => {
  beforeEach(() => {
    View.mockClear()
    Animated.View.mockClear()
  })

  describe('faceToFace', () => {
    it('stacks p2 (rotated, top) above the shared row, with p1 (unrotated) below it', () => {
      const { container } = render(<DualZoneLayout panelLayout={panelLayout()} panelFadeStyle={{}} p1='p1-content' p2='p2-content' shared='shared-content' />)
      const text = container.textContent ?? ''

      expect(text.indexOf('p2-content')).toBeLessThan(text.indexOf('shared-content'))
      expect(text.indexOf('shared-content')).toBeLessThan(text.indexOf('p1-content'))
    })

    // Jay, 2026-12-05: each player's seat buttons at their own edge, as one person's footer.
    it("fills its parent, each player's panel at their own edge, letting presses through around them", () => {
      render(<DualZoneLayout panelLayout={panelLayout()} panelFadeStyle={{}} p1='p1-content' p2='p2-content' shared='shared-content' />)
      const flat = (style: unknown) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean))
      const layout = View.mock.calls.map(([props]) => props).find((props) => flat(props?.style).flex === 1)
      expect((layout as { pointerEvents?: string } | undefined)?.pointerEvents).toBe('box-none')
      expect(flat(layout?.style)).toMatchObject({ alignSelf: 'stretch', flex: 1 })
      const zones = Animated.View.mock.calls.map(([props]) => props)
      expect(zones).toHaveLength(2)
      for (const zone of zones) {
        expect((zone as { pointerEvents?: string } | undefined)?.pointerEvents).toBe('box-none')
        // flexGrow alone: a half is never shorter than its panel
        expect(flat(zone?.style)).toMatchObject({ alignSelf: 'stretch', flexGrow: 1, justifyContent: 'flex-end' })
        expect(flat(zone?.style).flex).toBeUndefined()
      }
      // p2's half is turned, so its far end is the top of the screen
      expect(flat(zones[0]?.style).transform).toEqual([{ rotate: '180deg' }])
      expect(flat(zones[1]?.style).transform).toBeUndefined()
    })

    // Jay, 2026-12-11: in a short iPad window (592x485) Box Hockey's halves ran player 1's Ready off the
    // bottom: the gaps beside the shared row give way first, down to 8pt each.
    it('spaces the shared row from each half by a gap that gives way in a short window', () => {
      render(<DualZoneLayout panelLayout={panelLayout()} panelFadeStyle={{}} p1='p1' p2='p2' shared='shared' />)
      const gaps = zoneGaps()
      expect(gaps).toHaveLength(2)
      for (const gap of gaps) {
        expect(gap?.pointerEvents).toBe('none')
        expect(flatStyle(gap?.style)).toEqual({ flexBasis: 28, flexShrink: 1, minHeight: 8 })
      }
    })

    it('leaves both zones without bounds until the shared row has actually measured itself', () => {
      let p1Bounds: ZoneBounds | null | undefined
      let p2Bounds: ZoneBounds | null | undefined

      render(<DualZoneLayout panelLayout={panelLayout()} panelFadeStyle={{}} p1={<BoundsProbe label='p1' onValue={(value) => (p1Bounds = value)} />} p2={<BoundsProbe label='p2' onValue={(value) => (p2Bounds = value)} />} />)

      expect(p1Bounds).toBeNull()
      expect(p2Bounds).toBeNull()
    })

    it("gives p2 the shared row's top edge and p1 its bottom edge once measured, right-side-up", () => {
      let p1Bounds: ZoneBounds | null | undefined
      let p2Bounds: ZoneBounds | null | undefined

      render(<DualZoneLayout panelLayout={panelLayout({ upsideDown: false })} panelFadeStyle={{}} p1={<BoundsProbe label='p1' onValue={(value) => (p1Bounds = value)} />} p2={<BoundsProbe label='p2' onValue={(value) => (p2Bounds = value)} />} />)
      measureSharedZone()

      // p2's own 180° cancels the (absent, upsideDown=false) outer flip back to true here - see
      // DualZoneLayout's own doc for why this is XOR'd rather than hardcoded per zone.
      // Each may cover the shared row up to its middle, never the other player's half (Jay, 2026-12-12)
      expect(p2Bounds).toEqual({ rotated: true, sharedEdgeY: MEASURED_TOP, sharedMidY: MEASURED_MID, zoneSide: 'aboveShared' })
      expect(p1Bounds).toEqual({ rotated: false, sharedEdgeY: MEASURED_BOTTOM, sharedMidY: MEASURED_MID, zoneSide: 'belowShared' })
    })

    it('flips which zone reads as rotated once the caller reports the device held upside down', () => {
      let p1Bounds: ZoneBounds | null | undefined
      let p2Bounds: ZoneBounds | null | undefined

      render(<DualZoneLayout panelLayout={panelLayout({ upsideDown: true })} panelFadeStyle={{}} p1={<BoundsProbe label='p1' onValue={(value) => (p1Bounds = value)} />} p2={<BoundsProbe label='p2' onValue={(value) => (p2Bounds = value)} />} />)
      measureSharedZone()

      // Same measured edges as the right-side-up case - only `rotated` swaps, for both zones.
      expect(p2Bounds).toEqual({ rotated: false, sharedEdgeY: MEASURED_TOP, sharedMidY: MEASURED_MID, zoneSide: 'aboveShared' })
      expect(p1Bounds).toEqual({ rotated: true, sharedEdgeY: MEASURED_BOTTOM, sharedMidY: MEASURED_MID, zoneSide: 'belowShared' })
    })
  })

  describe('sideBySide', () => {
    it('puts p2 on the left when p1OnRight says p1 belongs on the right', () => {
      const { container } = render(<DualZoneLayout panelLayout={panelLayout({ orientationMode: 'sideBySide', p1OnRight: true })} panelFadeStyle={{}} p1='p1-content' p2='p2-content' shared='shared-content' />)
      const text = container.textContent ?? ''

      expect(text.indexOf('shared-content')).toBeLessThan(text.indexOf('p2-content'))
      expect(text.indexOf('p2-content')).toBeLessThan(text.indexOf('p1-content'))
    })

    it('puts p1 on the left when p1OnRight says p1 belongs on the left instead', () => {
      const { container } = render(<DualZoneLayout panelLayout={panelLayout({ orientationMode: 'sideBySide', p1OnRight: false })} panelFadeStyle={{}} p1='p1-content' p2='p2-content' shared='shared-content' />)
      const text = container.textContent ?? ''

      expect(text.indexOf('shared-content')).toBeLessThan(text.indexOf('p1-content'))
      expect(text.indexOf('p1-content')).toBeLessThan(text.indexOf('p2-content'))
    })

    it("keeps split-screen's gap between the halves, or the one it's given, with the halves level at their feet", () => {
      expect(SIDE_BY_SIDE_GAP).toBe(180)
      render(<DualZoneLayout panelLayout={panelLayout({ orientationMode: 'sideBySide' })} panelFadeStyle={{}} p1='p1' p2='p2' shared='shared' />)
      expect(flatStyle(Animated.View.mock.calls[0]?.[0]?.style)).toMatchObject({ alignItems: 'flex-end', flexDirection: 'row', gap: SIDE_BY_SIDE_GAP })
      Animated.View.mockClear()

      render(<DualZoneLayout panelLayout={panelLayout({ orientationMode: 'sideBySide' })} panelFadeStyle={{}} p1='p1' p2='p2' shared='shared' sideBySideGap={40} />)
      expect(flatStyle(Animated.View.mock.calls[0]?.[0]?.style)).toMatchObject({ gap: 40 })
    })

    it('spaces the shared row from the halves by a gap that gives way in a short window', () => {
      render(<DualZoneLayout panelLayout={panelLayout({ orientationMode: 'sideBySide' })} panelFadeStyle={{}} p1='p1' p2='p2' shared='shared' />)
      const gaps = zoneGaps()
      expect(gaps).toHaveLength(1)
      expect(flatStyle(gaps[0]?.style)).toEqual({ flexBasis: 28, flexShrink: 1, minHeight: 8 })
    })

    it("gives both zones the same unrotated bounds along the shared row's bottom edge once measured", () => {
      let p1Bounds: ZoneBounds | null | undefined
      let p2Bounds: ZoneBounds | null | undefined

      render(<DualZoneLayout panelLayout={panelLayout({ orientationMode: 'sideBySide', p1OnRight: false })} panelFadeStyle={{}} p1={<BoundsProbe label='p1' onValue={(value) => (p1Bounds = value)} />} p2={<BoundsProbe label='p2' onValue={(value) => (p2Bounds = value)} />} />)
      expect(p1Bounds).toBeNull()
      expect(p2Bounds).toBeNull()

      measureSharedZone()

      // Unlike faceToFace, side-by-side never rotates either zone, so both share one identical
      // ZoneBounds rather than splitting the shared row's top/bottom edges between them.
      const rowBounds = { rotated: false, sharedEdgeY: MEASURED_BOTTOM, zoneSide: 'belowShared' }
      expect(p1Bounds).toEqual(rowBounds)
      expect(p2Bounds).toEqual(rowBounds)
      // A menu stops at the shared row: side by side it's above both zones, so neither may cover it
      expect(p1Bounds).not.toHaveProperty('sharedMidY')
      expect(p2Bounds).not.toHaveProperty('sharedMidY')
    })

    it('splits the screen below the shared row at the line between the halves once they are measured', () => {
      let p1Bounds: ZoneBounds | null | undefined
      let p2Bounds: ZoneBounds | null | undefined

      // Player 1 on the right this time: the left half is player 2's
      render(<DualZoneLayout panelLayout={panelLayout({ orientationMode: 'sideBySide', p1OnRight: true })} panelFadeStyle={{}} p1={<BoundsProbe label='p1' onValue={(value) => (p1Bounds = value)} />} p2={<BoundsProbe label='p2' onValue={(value) => (p2Bounds = value)} />} />)
      measureSharedZone()
      // The halves 16..210 and 271..464 (a 483pt window at a computer, 2026-12-12): the line between them at 240.5
      const halfViews = View.mock.calls.map(([props]) => props).filter((props) => props?.pointerEvents === 'box-none' && props?.ref)
      const at = (x: number, width: number) => ({ measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) => callback(x, 450, width, 120) })
      ;(halfViews[0].ref as { current: unknown }).current = at(16, 194)
      ;(halfViews[1].ref as { current: unknown }).current = at(271, 193)
      act(() => halfViews[0].onLayout?.())

      // Each half's menus stay on its own side of that line, below the shared row (the mocked window is 402x874)
      expect(p2Bounds).toEqual({ rect: { left: 0, top: MEASURED_BOTTOM, right: 240.5, bottom: 874 }, rotated: false, sharedEdgeY: MEASURED_BOTTOM, zoneSide: 'belowShared' })
      expect(p1Bounds).toEqual({ rect: { left: 240.5, top: MEASURED_BOTTOM, right: 402, bottom: 874 }, rotated: false, sharedEdgeY: MEASURED_BOTTOM, zoneSide: 'belowShared' })
    })
  })

  // Regression coverage for a real bug: a shared-row popover (e.g. an arena/settings dropdown)
  // rendering underneath a player zone's own controls instead of on top of them, because neither
  // zone wrapper had any way to know the other zone's popover was open - see p1Elevated/p2Elevated/
  // sharedElevated's own doc on DualZoneLayout's Props for the stacking-context mechanism behind it.
  describe('zone elevation (p1Elevated/p2Elevated/sharedElevated)', () => {
    it('leaves the shared zone unelevated by default, and elevated once sharedElevated is set', () => {
      const unelevated = render(<DualZoneLayout panelLayout={panelLayout({ orientationMode: 'sideBySide' })} panelFadeStyle={{}} p1='p1' p2='p2' shared='shared' />)
      const sharedCall = View.mock.calls.find(([props]) => typeof props?.onLayout === 'function')
      expect(hasElevatedStyle(sharedCall?.[0]?.style)).toBe(false)
      unelevated.unmount()
      View.mockClear()

      render(<DualZoneLayout panelLayout={panelLayout({ orientationMode: 'sideBySide' })} panelFadeStyle={{}} p1='p1' p2='p2' shared='shared' sharedElevated />)
      const elevatedSharedCall = View.mock.calls.find(([props]) => typeof props?.onLayout === 'function')
      expect(hasElevatedStyle(elevatedSharedCall?.[0]?.style)).toBe(true)
    })

    it('elevates the one shared players row in side-by-side mode when either seat is elevated', () => {
      render(<DualZoneLayout panelLayout={panelLayout({ orientationMode: 'sideBySide' })} panelFadeStyle={{}} p1='p1' p2='p2' shared='shared' p1Elevated />)
      // Side-by-side has exactly one Animated.View - the shared players row - so its one and only
      // call is what p1Elevated (or p2Elevated) needs to reach, regardless of which seat it's for.
      expect(Animated.View.mock.calls).toHaveLength(1)
      expect(hasElevatedStyle(Animated.View.mock.calls[0]?.[0]?.style)).toBe(true)
    })

    it('leaves the players row unelevated in side-by-side mode when neither seat is elevated', () => {
      render(<DualZoneLayout panelLayout={panelLayout({ orientationMode: 'sideBySide' })} panelFadeStyle={{}} p1='p1' p2='p2' shared='shared' />)
      expect(hasElevatedStyle(Animated.View.mock.calls[0]?.[0]?.style)).toBe(false)
    })

    it("elevates only p2's own zone in face-to-face mode when p2Elevated is set, leaving p1's alone", () => {
      render(<DualZoneLayout panelLayout={panelLayout()} panelFadeStyle={{}} p1='p1' p2='p2' shared='shared' p2Elevated />)
      // Face-to-face renders p2's zone first (top, rotated), then p1's (bottom) - see the component's
      // own JSX order, which a single synchronous render preserves in Animated.View.mock.calls.
      const [p2Call, p1Call] = Animated.View.mock.calls
      expect(hasElevatedStyle(p2Call?.[0]?.style)).toBe(true)
      expect(hasElevatedStyle(p1Call?.[0]?.style)).toBe(false)
    })

    // Jay, 2026-12-12: the Players menu drew under player 1's chevron and Ready, raised with the row for player 2's
    // open menu. Side by side each half is raised in a box of its own.
    it('raises each half side by side on its own, the row only natively, and the higher number on top', () => {
      const zOf = (style: unknown) => (Array.isArray(style) ? style : [style]).reduce<number | string | undefined>((z, entry) => (entry && typeof entry === 'object' && 'zIndex' in entry ? (entry as { zIndex: number | string }).zIndex : z), undefined)
      // The two halves: the measured views that let presses through (the shared row is measured too, but takes them)
      const halves = () => View.mock.calls.filter(([props]) => props?.pointerEvents === 'box-none' && props?.ref).map(([props]) => zOf(props.style))
      const sharedZ = () => zOf(View.mock.calls.find(([props]) => typeof props?.onLayout === 'function')?.[0]?.style)
      const rowZ = () => zOf(Animated.View.mock.calls[0]?.[0]?.style)

      // Player 1 on the left: their half first
      render(<DualZoneLayout panelLayout={panelLayout({ orientationMode: 'sideBySide', p1OnRight: false })} panelFadeStyle={{}} p1='p1' p2='p2' shared='shared' p2Elevated={2} sharedElevated={1} />)
      expect(halves()).toEqual([undefined, 102])
      expect(sharedZ()).toBe(101)
      // Natively the row goes up with its higher half
      expect(rowZ()).toBe(102)

      const platform = Platform as { OS: string }
      platform.OS = 'web'
      try {
        View.mockClear()
        Animated.View.mockClear()
        render(<DualZoneLayout panelLayout={panelLayout({ orientationMode: 'sideBySide', p1OnRight: false })} panelFadeStyle={{}} p1='p1' p2='p2' shared='shared' p2Elevated={1} sharedElevated={2} />)
        // On the web the row is no layer, so player 1's half stays under the shared row's menu
        expect(rowZ()).toBe('auto')
        expect(halves()).toEqual([undefined, 101])
        expect(sharedZ()).toBe(102)
      } finally {
        platform.OS = 'ios'
      }
    })

    it("elevates only p1's own zone in face-to-face mode when p1Elevated is set, leaving p2's alone", () => {
      render(<DualZoneLayout panelLayout={panelLayout()} panelFadeStyle={{}} p1='p1' p2='p2' shared='shared' p1Elevated />)
      const [p2Call, p1Call] = Animated.View.mock.calls
      expect(hasElevatedStyle(p2Call?.[0]?.style)).toBe(false)
      expect(hasElevatedStyle(p1Call?.[0]?.style)).toBe(true)
    })
  })

  it('always renders the shared content, regardless of which orientation branch is active', () => {
    const faceToFace = render(<DualZoneLayout panelLayout={panelLayout()} panelFadeStyle={{}} p1='p1' p2='p2' shared='shared-marker' />)
    expect(faceToFace.container.textContent).toContain('shared-marker')
    faceToFace.unmount()

    const sideBySide = render(<DualZoneLayout panelLayout={panelLayout({ orientationMode: 'sideBySide' })} panelFadeStyle={{}} p1='p1' p2='p2' shared='shared-marker' />)
    expect(sideBySide.container.textContent).toContain('shared-marker')
  })

  it('renders with no shared content at all, since the prop is optional', () => {
    const { container } = render(<DualZoneLayout panelLayout={panelLayout()} panelFadeStyle={{}} p1='p1-content' p2='p2-content' />)
    expect(container.textContent).toBe('p2-contentp1-content')
  })
})

describe('FourZoneLayout', () => {
  beforeEach(() => {
    View.mockClear()
  })

  it('gives three players the full far side and two near-side quarters', () => {
    const { container } = render(<FourZoneLayout playerCount={3} p1='p1' p2='p2' p3='p3' shared='shared' />)
    const text = container.textContent ?? ''

    expect(text.indexOf('p2')).toBeLessThan(text.indexOf('shared'))
    expect(text.indexOf('shared')).toBeLessThan(text.indexOf('p1'))
    expect(text.indexOf('p1')).toBeLessThan(text.indexOf('p3'))
    expect(text).not.toContain('p4')
  })

  it('reports measured quarter bounds and rotates only the far pair by default', () => {
    const bounds: Record<string, ZoneBounds | null> = {}
    const probe = (seat: string) => <BoundsProbe label={seat} onValue={(value) => (bounds[seat] = value)} />
    render(<FourZoneLayout playerCount={4} p1={probe('p1')} p2={probe('p2')} p3={probe('p3')} p4={probe('p4')} shared='shared' />)
    measureFourZoneLayout()

    // Each may cover the band up to its middle, never the other row's half, so opposite menus never meet (Jay, 2026-12-12)
    expect(bounds.p4).toEqual({ rect: { left: 0, top: 120, right: 300, bottom: 168 }, rotated: true, sharedEdgeY: 120, sharedMidY: 144, zoneSide: 'aboveShared' })
    expect(bounds.p2).toEqual({ rect: { left: 0, top: 120, right: 300, bottom: 168 }, rotated: true, sharedEdgeY: 120, sharedMidY: 144, zoneSide: 'aboveShared' })
    expect(bounds.p1).toEqual({ rect: { left: 0, top: 120, right: 300, bottom: 168 }, rotated: false, sharedEdgeY: 168, sharedMidY: 144, zoneSide: 'belowShared' })
    expect(bounds.p3).toEqual({ rect: { left: 0, top: 120, right: 300, bottom: 168 }, rotated: false, sharedEdgeY: 168, sharedMidY: 144, zoneSide: 'belowShared' })
  })

  it('lets presses through everywhere but its panels, since it covers its parent', () => {
    render(<FourZoneLayout playerCount={4} p1='p1' p2='p2' p3='p3' p4='p4' shared='shared' />)
    // The layout, its two rows, the band and the four zones.
    expect(View.mock.calls).toHaveLength(8)
    for (const [props] of View.mock.calls) expect(props?.pointerEvents).toBe('box-none')
  })

  // Jay, 2026-12-12: "Yes, edges only" with the far side turned to face its end, as 2 Player face to face, then "That
  // would help here too" for people at a computer, upright: every panel at its own edge of the screen either way.
  it.each([
    ['turned', true, 'flex-end', 'paddingBottom'],
    ['upright', false, 'flex-start', 'paddingTop']
  ])("sets every panel at its own edge of the screen with a far side %s, the band's side keeping its room", (_, rotateFarPlayers, far, farEdge) => {
    render(<FourZoneLayout playerCount={4} p1='p1' p2='p2' p3='p3' p4='p4' shared='shared' rotateFarPlayers={rotateFarPlayers} />)
    type Style = { justifyContent?: string; paddingTop?: number; paddingBottom?: number; paddingVertical?: number }
    const style = (seat: string) => {
      const zone = View.mock.calls.map(([props]) => props).find((props) => textOf(props?.children) === seat)
      return Object.assign({}, ...[zone?.style].flat().filter(Boolean)) as Style
    }
    // The near side at the bottom of the screen; the far side at the top, at the bottom of its own frame when turned
    expect(['p1', 'p3', 'p2', 'p4'].map((seat) => style(seat).justifyContent)).toEqual(['flex-end', 'flex-end', far, far])
    // The edge's own padding is the caller's (its safe area); the band's side keeps its room
    expect(style('p1')).toMatchObject({ paddingBottom: 0, paddingVertical: 28 })
    expect(style('p2')).toMatchObject({ [farEdge]: 0, paddingVertical: 28 })
  })

  it('keeps the far pair upright when requested for a computer layout', () => {
    const bounds: Record<string, ZoneBounds | null> = {}
    const probe = (seat: string) => <BoundsProbe label={seat} onValue={(value) => (bounds[seat] = value)} />
    render(<FourZoneLayout playerCount={4} p1={probe('p1')} p2={probe('p2')} p3={probe('p3')} p4={probe('p4')} rotateFarPlayers={false} />)
    measureFourZoneLayout()

    expect(bounds.p2?.rotated).toBe(false)
    expect(bounds.p4?.rotated).toBe(false)
  })
})
