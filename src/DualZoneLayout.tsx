import { ReactNode, useCallback, useRef, useState } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { DualZoneLayoutState } from './useDualZoneLayout'
import { ZoneBounds, ZoneBoundsProvider } from './useZoneBounds'
import { elevationStyle, rowElevationStyle, type ZoneElevation } from './zoneElevation'

interface Props {
  // From useDualZoneLayout - the committed layout (not the live orientation) and its fade style.
  panelLayout: DualZoneLayoutState
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  panelFadeStyle: any
  // P1 is assumed to be the device's owner - in face-to-face mode their zone renders unrotated,
  // facing them; p2's zone is rotated 180° to face them from the opposite side of the device. In
  // side-by-side mode neither is rotated, they're just ordered left/right by p1OnRight.
  p1: ReactNode
  p2: ReactNode
  // Rendered above both zones in face-to-face mode (between p2's rotated zone and p1's own), and
  // above the p1/p2 row in side-by-side mode - the one thing on screen that reads right-side-up
  // for both players regardless of which zone is rotated, so it's meant for whatever's shared
  // rather than owned by either player individually.
  shared?: ReactNode
  // True while a popover/dropdown *inside that zone* is open and may need to paint over an
  // adjacent zone it isn't nested inside - e.g. a tall popover that visually overlaps the
  // neighboring zone's own rectangle rather than actually escaping this component's DOM (see
  // PopoverBody in @tastic/hud: never portaled, so an open popover is sized by its own content and
  // can genuinely extend past its zone's edge into whichever zone sits next to it).
  //
  // Each zone here (`sharedZone` below, and each of p1/p2's own wrapper) is a `position: 'relative'`
  // View, and React Native Web gives every one of those an explicit `zIndex: 0` rather than `auto` -
  // which, per the CSS stacking spec, makes each one the root of its own fresh stacking context.
  // That's why a popover's own internal elevation (e.g. LobbyPlayerPanel's `panelOpen`,
  // LobbySharedControls' `containerOpen` - every consuming app's own "am I open, then raise my own
  // zIndex above my siblings" pattern) only ever wins against siblings *within* the same zone: it
  // has no way to reach across a zone boundary this component itself owns, since this component is
  // the first ancestor both zones actually share. Without these props, whichever zone happens to be
  // the later DOM sibling always paints on top regardless of which one actually has something open -
  // for the side-by-side layout below, that's the players row over the shared row, every time.
  //
  // Each flag is independent (not e.g. a single `elevatedZone` union) because p1 and p2 can each
  // have something open on their own independent host at the same time in two-player mode, and
  // whichever zone(s) report true get raised the same way a consumer already raises its own popover
  // above its own siblings. With more than one open, a number says which is on top (ZoneElevation:
  // the highest, the one opened last), and side by side each half is raised on its own, not the
  // row they share, on the web (rowElevationStyle).
  p1Elevated?: ZoneElevation
  p2Elevated?: ZoneElevation
  sharedElevated?: ZoneElevation
  // Side by side, the room between the two zones: SIDE_BY_SIDE_GAP unless the caller says less, for a window too
  // narrow for both zones that far apart (@tastic/shell's 2 Player loadout in a narrow browser window).
  sideBySideGap?: number
}

// Side by side, the room between the two zones: wide enough that each player's popovers stay clear of the other's
// reach even with both open at once.
export const SIDE_BY_SIDE_GAP = 180
// Between `shared` and each zone, in either layout: ZONE_GAP where there's room, giving way down to
// SQUEEZED_ZONE_GAP in a window too short for the zones and `shared` at that spacing (a short iPad window, a
// phone held sideways), so the zones' own controls stay on screen longest.
const ZONE_GAP = 28
const SQUEEZED_ZONE_GAP = 8

// Renders whichever of the two layouts fits the committed orientation - face-to-face (portrait:
// p2's zone rotated 180° and stacked above p1's, `shared` between them) or side-by-side (landscape:
// p1/p2 in a plain left/right row ordered by p1OnRight, `shared` above) - and fades across a
// rotation using panelFadeStyle from useDualZoneLayout. Only covers the two-player case; a solo
// screen (nothing to rotate for) doesn't need this component at all, just render your own content.
//
// Also measures the boundary between the two zones (the shared row's own on-screen position) and
// provides each zone's own bounds via useZoneBounds - see that hook's own doc for why a zone needs
// this instead of just reading the full window height.
export function DualZoneLayout({ panelLayout, panelFadeStyle, p1, p2, shared, p1Elevated, p2Elevated, sharedElevated, sideBySideGap = SIDE_BY_SIDE_GAP }: Props) {
  const isFaceToFace = panelLayout.orientationMode === 'faceToFace'
  const sharedRef = useRef<View>(null)
  // null until the first post-mount measurement lands - see measureShared below. Every zone's own
  // useZoneBounds() reads null until then too (see the ternaries below), same "not measured yet"
  // meaning as everywhere else this package/​@tastic/hud use it - in practice this resolves well
  // before a user could have tapped anything, since onLayout fires shortly after mount.
  const [sharedBounds, setSharedBounds] = useState<{ top: number; bottom: number } | null>(null)

  // measureInWindow (not onLayout's own pre-transform, parent-relative numbers) is what actually
  // gives an absolute screen position here - same reasoning as @tastic/hud's useAutoAlign measuring
  // its own trigger this way, just applied to the shared row instead. Re-runs via onLayout below
  // whenever the shared row's own layout changes (its content changing height, the window resizing,
  // etc.), so this never goes stale while mounted.
  const measureShared = useCallback(() => {
    sharedRef.current?.measureInWindow((_x, y, _width, height) => {
      setSharedBounds({ bottom: y + height, top: y })
    })
  }, [])

  // Side by side, the line between the two halves: the middle of the gap between them, measured as for the shared
  // row. Each half's menus stay on its own side of it (see the side by side bounds below).
  const { width: windowWidth, height: windowHeight } = useWindowDimensions()
  const leftHalfRef = useRef<View>(null)
  const rightHalfRef = useRef<View>(null)
  const [dividerX, setDividerX] = useState<number | null>(null)
  const measureHalves = useCallback(() => {
    leftHalfRef.current?.measureInWindow((leftX, _leftY, leftWidth) => {
      rightHalfRef.current?.measureInWindow((rightX) => setDividerX((leftX + leftWidth + rightX) / 2))
    })
  }, [])

  const sharedZone = (
    <View ref={sharedRef} onLayout={measureShared} style={elevationStyle(sharedElevated)}>
      {shared}
    </View>
  )

  if (isFaceToFace) {
    // p2 (top, rotated) sits above the shared row; p1 (bottom, unrotated) sits below it - that
    // much never changes. But `rotated` below is XOR'd with panelLayout.upsideDown, not hardcoded
    // per zone: the documented, intended use of upsideDown (see useDualZoneLayout's own doc) is a
    // caller wrapping this whole component in a FakeLandscapeView driven by that same committed
    // value, which adds a further 180° around EVERYTHING here in absolute terms once the device is
    // upside down. p2's own 180° then cancels that outer one back to 0° absolute, and p1's 0° picks
    // up the outer 180° it didn't have before - so without this, a popover relying on `rotated` for
    // its own local-vs-real-world positioning (see useZoneBounds' own doc) would get both zones
    // backwards the instant the caller's outer wrapper flips upside down.
    // Each may cover the shared row up to its middle, so the two players' menus never meet there (sharedMidY).
    const sharedMidY = sharedBounds ? (sharedBounds.top + sharedBounds.bottom) / 2 : 0
    const p2Bounds: ZoneBounds | null = sharedBounds && { rotated: !panelLayout.upsideDown, sharedEdgeY: sharedBounds.top, sharedMidY, zoneSide: 'aboveShared' }
    const p1Bounds: ZoneBounds | null = sharedBounds && { rotated: panelLayout.upsideDown, sharedEdgeY: sharedBounds.bottom, sharedMidY, zoneSide: 'belowShared' }

    // It fills its parent: each player's zone takes half the room around the shared row, their panel at
    // their own edge of the screen (the bottom of p2's turned zone is the top of the screen), the shared
    // row between (Jay, 2026-12-05: in 2 Player face to face each player's seat buttons sit where one
    // person's footer does, at their own edge). The zones cover the screen, so they let presses through
    // everywhere but their panels, to whatever sits under them (a press-away catcher), and so do the gaps.
    return (
      <View pointerEvents='box-none' style={styles.dualZone}>
        <Animated.View pointerEvents='box-none' style={[styles.faceZone, styles.rotated180, panelFadeStyle, elevationStyle(p2Elevated)]}>
          <ZoneBoundsProvider value={p2Bounds}>{p2}</ZoneBoundsProvider>
        </Animated.View>
        <View pointerEvents='none' style={styles.zoneGap} />
        {sharedZone}
        <View pointerEvents='none' style={styles.zoneGap} />
        <Animated.View pointerEvents='box-none' style={[styles.faceZone, panelFadeStyle, elevationStyle(p1Elevated)]}>
          <ZoneBoundsProvider value={p1Bounds}>{p1}</ZoneBoundsProvider>
        </Animated.View>
      </View>
    )
  }

  // Side-by-side: p1/p2 sit in a row below `shared` rather than stacked, so they share its bottom edge instead of
  // splitting it. Once the halves are measured, each is its side of the screen below the shared row (`rect`), split at
  // the line between them, so a menu opened in one stays on its side and never meets the other's (Jay, 2026-12-12: two
  // players' menus must never meet, as they don't across the shared row face to face).
  const halfBounds = (side: 'left' | 'right'): ZoneBounds | null => {
    if (!sharedBounds) return null
    const bounds: ZoneBounds = { rotated: false, sharedEdgeY: sharedBounds.bottom, zoneSide: 'belowShared' }
    if (dividerX === null) return bounds
    const rect = side === 'left' ? { left: 0, top: sharedBounds.bottom, right: dividerX, bottom: windowHeight } : { left: dividerX, top: sharedBounds.bottom, right: windowWidth, bottom: windowHeight }
    return { rect, ...bounds }
  }

  return (
    <View style={styles.stackedZone}>
      {sharedZone}
      <View pointerEvents='none' style={styles.zoneGap} />
      {/* Both halves in one row, each in a box of its own raised for what's open in it: on the web the row
      is no layer of its own, so a half with nothing open stays under the shared row's menu; natively the
      row goes up as its higher half (rowElevationStyle). */}
      <Animated.View onLayout={measureHalves} style={[styles.playersRow, { gap: sideBySideGap }, panelFadeStyle, rowElevationStyle([p1Elevated, p2Elevated])]}>
        <View ref={leftHalfRef} onLayout={measureHalves} pointerEvents='box-none' style={elevationStyle(panelLayout.p1OnRight ? p2Elevated : p1Elevated)}>
          <ZoneBoundsProvider value={halfBounds('left')}>{panelLayout.p1OnRight ? p2 : p1}</ZoneBoundsProvider>
        </View>
        <View ref={rightHalfRef} onLayout={measureHalves} pointerEvents='box-none' style={elevationStyle(panelLayout.p1OnRight ? p1Elevated : p2Elevated)}>
          <ZoneBoundsProvider value={halfBounds('right')}>{panelLayout.p1OnRight ? p1 : p2}</ZoneBoundsProvider>
        </View>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  // Face to face fills its parent (see the render above).
  dualZone: {
    alignItems: 'center',
    alignSelf: 'stretch',
    flex: 1
  },
  // A player's half, face to face: at least its panel's height (flexGrow alone keeps the content's own
  // height as its basis, so a panel taller than half a small screen is never squeezed), sharing what's
  // left evenly with the other half, the panel at the far end from the shared row.
  faceZone: {
    alignItems: 'center',
    alignSelf: 'stretch',
    flexGrow: 1,
    justifyContent: 'flex-end'
  },
  // Side by side (its gap, sideBySideGap): the zones level at their feet, where each player's Ready is, however
  // tall either is (a zone whose buttons wrap onto a second line).
  playersRow: {
    alignItems: 'flex-end',
    flexDirection: 'row'
  },
  rotated180: {
    transform: [{ rotate: '180deg' }]
  },
  // Side by side: no taller than its parent, so a gap gives way in a short window (zoneGap), centered in it.
  stackedZone: {
    alignItems: 'center',
    flexShrink: 1,
    justifyContent: 'center'
  },
  // Between `shared` and a zone: ZONE_GAP, shrinking first (and only down to SQUEEZED_ZONE_GAP) where the layout
  // is taller than its parent.
  zoneGap: {
    flexBasis: ZONE_GAP,
    flexShrink: 1,
    minHeight: SQUEEZED_ZONE_GAP
  }
})
