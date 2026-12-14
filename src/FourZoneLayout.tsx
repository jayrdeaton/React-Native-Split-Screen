import { ReactNode, useCallback, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { ZoneBounds, ZoneBoundsProvider, ZoneRect } from './useZoneBounds'
import { elevationStyle, rowElevationStyle, type ZoneElevation } from './zoneElevation'

interface SharedProps {
  // Shared controls sit in the band between the near and far sides.
  shared?: ReactNode
  // Far-side players face the near side on a tablet. At a computer, all four zones stay upright. Either way every
  // player's panel sits at their own edge of the screen (0.7.2+).
  rotateFarPlayers?: boolean
  // Raised for something open in the zone, the one opened last highest (see DualZoneLayout's and ZoneElevation).
  // On the web each quarter is raised on its own; natively its row (the far side, the near side) goes up with it.
  p1Elevated?: ZoneElevation
  p2Elevated?: ZoneElevation
  p3Elevated?: ZoneElevation
  p4Elevated?: ZoneElevation
  sharedElevated?: ZoneElevation
}

type Props = SharedProps & ({ playerCount: 3; p1: ReactNode; p2: ReactNode; p3: ReactNode; p4?: never } | { playerCount: 4; p1: ReactNode; p2: ReactNode; p3: ReactNode; p4: ReactNode })

interface MeasuredZoneProps {
  children: ReactNode
  sharedEdgeY: number | null
  // The band's middle: a menu may cover the band up to here, never past it, so it never meets the opposite row's
  // (ZoneBounds').
  sharedMidY: number | null
  zoneSide: ZoneBounds['zoneSide']
  rotated: boolean
  elevated?: ZoneElevation
}

function MeasuredZone({ children, sharedEdgeY, sharedMidY, zoneSide, rotated, elevated }: MeasuredZoneProps) {
  const ref = useRef<View>(null)
  const [rect, setRect] = useState<ZoneRect | null>(null)
  const measure = useCallback(() => {
    ref.current?.measureInWindow((x, y, width, height) => setRect({ left: x, top: y, right: x + width, bottom: y + height }))
  }, [])
  const bounds: ZoneBounds | null = rect && sharedEdgeY !== null ? { rect, rotated, sharedEdgeY, zoneSide, ...(sharedMidY !== null && { sharedMidY }) } : null
  // The zone's own edge of the screen is its top only on an upright far side; on the near side, and on a far side
  // turned to face its end, it's the bottom of the zone's own frame.
  const edgeAtTop = zoneSide === 'aboveShared' && !rotated

  return (
    <View ref={ref} onLayout={measure} pointerEvents='box-none' style={[styles.zone, edgeAtTop ? styles.edgeAtTop : styles.edgeAtBottom, rotated && styles.rotated180, elevationStyle(elevated)]}>
      <ZoneBoundsProvider value={bounds}>{children}</ZoneBoundsProvider>
    </View>
  )
}

// Four fixed screen quarters with a shared control band. Seat 1 is near-left, seat 3 near-right,
// seat 4 far-left and seat 2 far-right. With three players, seat 2 takes the entire far side. It covers its
// parent, so every wrapper lets presses through between the panels (a press-away layer under it, say).
// Each panel sits at its own edge of the screen, the band between them, and the rest of its zone is room for its
// menus to open toward the middle (Jay, 2026-12-12: "Yes, edges only" for the far side turned, as 2 Player face to
// face has been since 2026-12-05, then "That would help here too" for people at a computer, upright). Pad each
// panel for its edge's safe area yourself.
export function FourZoneLayout({ playerCount, p1, p2, p3, p4, shared, rotateFarPlayers = true, p1Elevated, p2Elevated, p3Elevated, p4Elevated, sharedElevated }: Props) {
  const sharedRef = useRef<View>(null)
  const [sharedEdges, setSharedEdges] = useState<{ top: number; bottom: number } | null>(null)
  const measureShared = useCallback(() => {
    sharedRef.current?.measureInWindow((_x, y, _width, height) => setSharedEdges({ top: y, bottom: y + height }))
  }, [])
  const sharedMidY = sharedEdges && (sharedEdges.top + sharedEdges.bottom) / 2

  return (
    <View pointerEvents='box-none' style={styles.layout}>
      <View pointerEvents='box-none' style={[styles.row, rowElevationStyle([p2Elevated, p4Elevated])]}>
        {playerCount === 4 && (
          <MeasuredZone sharedEdgeY={sharedEdges?.top ?? null} sharedMidY={sharedMidY} zoneSide='aboveShared' rotated={rotateFarPlayers} elevated={p4Elevated}>
            {p4}
          </MeasuredZone>
        )}
        <MeasuredZone sharedEdgeY={sharedEdges?.top ?? null} sharedMidY={sharedMidY} zoneSide='aboveShared' rotated={rotateFarPlayers} elevated={p2Elevated}>
          {p2}
        </MeasuredZone>
      </View>
      <View ref={sharedRef} onLayout={measureShared} pointerEvents='box-none' style={[styles.shared, elevationStyle(sharedElevated)]}>
        {shared}
      </View>
      <View pointerEvents='box-none' style={[styles.row, rowElevationStyle([p1Elevated, p3Elevated])]}>
        <MeasuredZone sharedEdgeY={sharedEdges?.bottom ?? null} sharedMidY={sharedMidY} zoneSide='belowShared' rotated={false} elevated={p1Elevated}>
          {p1}
        </MeasuredZone>
        <MeasuredZone sharedEdgeY={sharedEdges?.bottom ?? null} sharedMidY={sharedMidY} zoneSide='belowShared' rotated={false} elevated={p3Elevated}>
          {p3}
        </MeasuredZone>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  // At its own edge of the screen, the band's room kept on the band's side: the bottom of the zone's own frame on the
  // near side and on a far side turned to face its end, the top on an upright far side.
  edgeAtBottom: {
    justifyContent: 'flex-end',
    paddingBottom: 0
  },
  edgeAtTop: {
    justifyContent: 'flex-start',
    paddingTop: 0
  },
  layout: {
    flex: 1,
    width: '100%'
  },
  rotated180: {
    transform: [{ rotate: '180deg' }]
  },
  row: {
    flex: 1,
    flexDirection: 'row'
  },
  shared: {
    alignItems: 'center'
  },
  // The band's side keeps 28pt; the edge's side is the caller's (its safe area).
  zone: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'flex-start',
    paddingVertical: 28
  }
})
