import { ReactNode, useCallback, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { ZoneBounds, ZoneBoundsProvider, ZoneRect } from './useZoneBounds'

interface SharedProps {
  // Shared controls sit in the band between the near and far sides.
  shared?: ReactNode
  // Far-side players face the near side on a tablet. At a computer, all four zones stay upright.
  rotateFarPlayers?: boolean
  p1Elevated?: boolean
  p2Elevated?: boolean
  p3Elevated?: boolean
  p4Elevated?: boolean
  sharedElevated?: boolean
}

type Props = SharedProps & ({ playerCount: 3; p1: ReactNode; p2: ReactNode; p3: ReactNode; p4?: never } | { playerCount: 4; p1: ReactNode; p2: ReactNode; p3: ReactNode; p4: ReactNode })

interface MeasuredZoneProps {
  children: ReactNode
  sharedEdgeY: number | null
  zoneSide: ZoneBounds['zoneSide']
  rotated: boolean
  elevated?: boolean
}

function MeasuredZone({ children, sharedEdgeY, zoneSide, rotated, elevated }: MeasuredZoneProps) {
  const ref = useRef<View>(null)
  const [rect, setRect] = useState<ZoneRect | null>(null)
  const measure = useCallback(() => {
    ref.current?.measureInWindow((x, y, width, height) => setRect({ left: x, top: y, right: x + width, bottom: y + height }))
  }, [])
  const bounds: ZoneBounds | null = rect && sharedEdgeY !== null ? { rect, rotated, sharedEdgeY, zoneSide } : null

  return (
    <View ref={ref} onLayout={measure} pointerEvents='box-none' style={[styles.zone, zoneSide === 'aboveShared' && !rotated && styles.bandBelow, rotated && styles.rotated180, elevated && styles.elevated]}>
      <ZoneBoundsProvider value={bounds}>{children}</ZoneBoundsProvider>
    </View>
  )
}

// Four fixed screen quarters with a shared control band. Seat 1 is near-left, seat 3 near-right,
// seat 4 far-left and seat 2 far-right. With three players, seat 2 takes the entire far side. It covers its
// parent, so every wrapper lets presses through between the panels (a press-away layer under it, say).
export function FourZoneLayout({ playerCount, p1, p2, p3, p4, shared, rotateFarPlayers = true, p1Elevated, p2Elevated, p3Elevated, p4Elevated, sharedElevated }: Props) {
  const sharedRef = useRef<View>(null)
  const [sharedEdges, setSharedEdges] = useState<{ top: number; bottom: number } | null>(null)
  const measureShared = useCallback(() => {
    sharedRef.current?.measureInWindow((_x, y, _width, height) => setSharedEdges({ top: y, bottom: y + height }))
  }, [])

  return (
    <View pointerEvents='box-none' style={styles.layout}>
      <View pointerEvents='box-none' style={styles.row}>
        {playerCount === 4 && (
          <MeasuredZone sharedEdgeY={sharedEdges?.top ?? null} zoneSide='aboveShared' rotated={rotateFarPlayers} elevated={p4Elevated}>
            {p4}
          </MeasuredZone>
        )}
        <MeasuredZone sharedEdgeY={sharedEdges?.top ?? null} zoneSide='aboveShared' rotated={rotateFarPlayers} elevated={p2Elevated}>
          {p2}
        </MeasuredZone>
      </View>
      <View ref={sharedRef} onLayout={measureShared} pointerEvents='box-none' style={[styles.shared, sharedElevated && styles.elevated]}>
        {shared}
      </View>
      <View pointerEvents='box-none' style={styles.row}>
        <MeasuredZone sharedEdgeY={sharedEdges?.bottom ?? null} zoneSide='belowShared' rotated={false} elevated={p1Elevated}>
          {p1}
        </MeasuredZone>
        <MeasuredZone sharedEdgeY={sharedEdges?.bottom ?? null} zoneSide='belowShared' rotated={false} elevated={p3Elevated}>
          {p3}
        </MeasuredZone>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  bandBelow: {
    justifyContent: 'flex-end'
  },
  elevated: {
    zIndex: 100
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
  // Each panel sits by the shared band, as DualZoneLayout's do, which leaves the rest of its zone for the
  // menus it opens: at the zone's own top on the near side and on a far side turned to face its end (whose
  // top is the band), and at its bottom on a far side that stays upright (bandBelow).
  zone: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'flex-start',
    paddingVertical: 28
  }
})
