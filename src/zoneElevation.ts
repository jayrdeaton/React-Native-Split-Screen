import { Platform, type ViewStyle } from 'react-native'

// A zone's raise, as the layouts' `*Elevated` props take it: false (or left off) with nothing open in it, true with
// something open, or a number for which of several zones with something open draws on top, the highest. A caller with
// menus open in more than one zone at once passes each zone the order its menu opened in, so the one opened last is
// over the others (@tastic/shell's setup page, where each player keeps their own menu open: Jay, 2026-12-12).
export type ZoneElevation = boolean | number

// The zIndex a raised zone takes (true), and the base a numbered one counts up from: the same 100 every consuming
// app's own popover-elevation styles use, so a zone raised here sits over anything raised inside its neighbors.
const ELEVATED_Z = 100

export function elevationStyle(elevation: ZoneElevation | undefined): ViewStyle | undefined {
  if (elevation === true) return { zIndex: ELEVATED_Z }
  if (typeof elevation === 'number' && elevation > 0) return { zIndex: ELEVATED_Z + elevation }
  return undefined
}

function zOf(elevation: ZoneElevation | undefined) {
  return elevationStyle(elevation)?.zIndex ?? 0
}

// A view that holds several zones (a row of two players' halves, a row of two quarters). On the web it's no layer of
// its own, so each zone in it is ordered against the zones outside it by its own raise: React Native Web makes every
// view a stacking context (zIndex 0), so a raised row raised everything in it, and a player with nothing open was
// drawn over another zone's menu (Jay, 2026-12-12: the Players menu under player 1's chevron and Ready, raised with
// the row for player 2's open menu). Natively a view's children never draw past its siblings, so there the row is
// raised as its highest zone, and a zone with nothing open goes up with its neighbor.
export function rowElevationStyle(elevations: readonly (ZoneElevation | undefined)[]): ViewStyle | undefined {
  if (Platform.OS === 'web') return NO_LAYER
  const top = Math.max(0, ...elevations.map(zOf))
  return top > 0 ? { zIndex: top } : undefined
}

// CSS's own 'auto', which React Native's types don't name: a positioned box with it starts no stacking context.
const NO_LAYER = { zIndex: 'auto' as unknown as number }
