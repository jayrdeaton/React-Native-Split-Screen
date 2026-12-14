# @tastic/split-screen

Two-to-four-player split-screen layout engine for React Native games: device-aware zones, player
seating, and transitions between two-player layouts.

Sibling to [`@tastic/hud`](https://github.com/jayrdeaton/react-native-hud), the popover/dropdown/
gauge/dialog kit whose components render correctly inside this package's 180°-rotated zone. This
package never imports hud; hud imports this one only for its `useZoneClampedAlign` (an optional peer
there, which reads `useZoneBounds` below). They compose at your own screen.

## What it does

A local two-player game on one shared device has two seating arrangements, depending on how the
device is held:

- **Face-to-face** (portrait): the two players sit across from each other, so player 2's zone (or
  content) is rotated 180° relative to player 1's.
- **Side-by-side** (landscape): the two players sit shoulder-to-shoulder, so both read the screen
  the same way up.

Which arrangement a device is in right now (the seat mode) is
[`@tastic/core`](https://github.com/jayrdeaton/react-native-game-core)'s `useOrientationState`: side by
side when the window is wider than tall, face to face otherwise, following the window live, with no
provider to mount (see core's "Seat mode and orientation"). This package provides two-player layouts
on top of that reading, plus fixed party quarters:

- **Zones that are free to reflow** (a lobby's player panels): `DualZoneLayout` renders face-to-face
  (rotate-and-stack) or side-by-side (plain left/right row) to match, fading across a change instead of
  snapping instantly (which reads as content teleporting/flickering, since native content can reflow a
  frame or two before a fade would otherwise cover it).
- **Inside a zone**, `useZoneBounds` tells a popover where its zone ends, and `needsSharedNeutralZone`
  says whether shared actions can sit in a corner.
- **Party quarters**: `FourZoneLayout` places seats 1 and 3 near-side, seats 4 and 2 far-side, with a
  shared band in the middle. It can span the far side for three players and rotate the far pair on a
  tablet; set `rotateFarPlayers={false}` for a computer where all zones stay upright. Either way each
  panel sits at its own edge of the screen (0.7.2+).

Everything else about orientation (`useOrientationState`, `FakeLandscapeView`, `rotateInsets` and the
rest) is `@tastic/core`'s, imported from there. This package re-exported it under older names up to 0.5.5
and no longer does: `useAccelerometerOrientation`, `getAccelerometerOrientationSnapshot` and
`AccelerometerOrientationState` are core's `useOrientationState`, `getOrientationSnapshot` and
`OrientationState`, and `FakeLandscapeView`, `rotateInsets`, `rotateDimensions` and the `ViewRotation`,
`EdgeInsets`, `OrientationMode` and `FakeLandscapeViewProps` types keep their names in core. The rest of
what it re-exported (`AccelerometerOrientationProvider`, which was core's `OrientationProvider`,
`useRotation`, `useRotatedWindowDimensions`, `getViewRotation`, `getFixedZoneRotation` and
`getOpposingZoneRotation`) is gone from core too, since 0.18: the OS turns the screen, so there's no
drawn turn left to read.

## Usage: two-player zones that actually reflow (`DualZoneLayout`)

```tsx
import { useOrientationState } from '@tastic/core'
import { DualZoneLayout, useDualZoneLayout } from '@tastic/split-screen'

function LobbyScreen() {
  // The seat mode from the window's shape. Passing true freezes this call site at its current value
  // (a round in progress, say).
  const { orientationMode, p1OnRight, upsideDown, resolved } = useOrientationState()

  // panelLayout is the *committed* layout - lags one fade behind the live values above. Use it
  // (not the live orientationMode/p1OnRight) for anything else that needs to match what's actually
  // painted right now, mid-fade included - e.g. sizing a press-away zone (see @tastic/hud's README).
  const { panelLayout, panelFadeStyle } = useDualZoneLayout(orientationMode, p1OnRight, resolved, upsideDown)

  return (
    <DualZoneLayout
      panelLayout={panelLayout}
      panelFadeStyle={panelFadeStyle}
      p1={<Player1Panel />}
      p2={<Player2Panel />}
      shared={<SharedSettingsRow />}
    />
  )
}
```

`DualZoneLayout` only covers the two-player case where the zones themselves are free to reflow
(face-to-face rotate-and-stack vs. side-by-side row). A solo screen (nothing to rotate for) doesn't
need it at all - just render your own content.

`useDualZoneLayout(orientationMode, p1OnRight, p1OnRightResolved, upsideDown = false, fadeDurationMs = 200)`
returns `{ panelLayout, panelFadeStyle }`. `panelLayout` (`DualZoneLayoutState`: `{ orientationMode,
p1OnRight, upsideDown }`) is the committed layout: a change fades the old layout out over
`fadeDurationMs`, swaps it, then fades the new one in. While `p1OnRightResolved` is false nothing fades,
so a fresh mount's first correction snaps straight to the right layout.

`DualZoneLayout`'s props:

- `panelLayout`, `panelFadeStyle`: from `useDualZoneLayout`.
- `p1`, `p2`: each player's zone. Face to face, p2's zone is turned 180° and stacked above p1's; side
  by side, the two sit in a plain row ordered by `p1OnRight`. Face to face (0.7.1+) the layout fills its
  parent: each zone takes half the room around `shared` (never less than its content's height), its
  content at the player's own edge of the screen, and the empty room in a zone lets presses through to
  whatever is under it (a press-away catcher). Pad each zone's content for its edge's safe area yourself:
  p2's is turned, so its bottom padding clears the top of the screen.
- `shared` (optional): the row both players read right-side up, between the two zones face to face and
  above the row side by side. It's 28pt from each zone, and in a window too short for everything those
  gaps give way first, down to 8pt each (0.7.2+).
- `sideBySideGap` (optional, `SIDE_BY_SIDE_GAP`, 180): side by side, how far apart the two zones sit
  (0.7.2+). The zones are level at their feet, so each player's last control (a Ready) lines up with the
  other's whatever is above it. A caller whose zones can't both fit a narrow window 180pt apart hands in a
  smaller gap; `SIDE_BY_SIDE_GAP` is exported for working it out.
- `p1Elevated`, `p2Elevated`, `sharedElevated` (optional, `ZoneElevation`): raise that zone above the
  others while a popover inside it is open, so it can paint over a neighboring zone. Each zone is its own
  stacking context on the web, so a popover's own `zIndex` can't reach across a zone boundary. They're
  independent because both players can have something open at once. `true` raises a zone; a number (0.7.2+)
  says which of several raised zones is on top, the highest, so a caller with menus open in more than one
  zone passes each the order its menu opened in and the one opened last draws over the others (0 is not
  raised). Side by side each half is raised in its own box: on the web the row holding them is no layer of
  its own, so a half with nothing open stays under another zone's popover; natively the row goes up as its
  higher half, since a view's children never draw past its siblings.

## Usage: fixed party quarters (`FourZoneLayout`)

```tsx
import { FourZoneLayout } from '@tastic/split-screen'

function PartyLoadout({ atComputer }: { atComputer: boolean }) {
  return (
    <FourZoneLayout
      playerCount={4}
      p1={<PlayerPanel seat={1} />}
      p2={<PlayerPanel seat={2} />}
      p3={<PlayerPanel seat={3} />}
      p4={<PlayerPanel seat={4} />}
      shared={<SharedSettingsRow />}
      rotateFarPlayers={!atComputer}
    />
  )
}
```

Seat 1 is near left and seat 3 near right, seat 4 far left and seat 2 far right, so seats 1 and 2 stay
across from each other, as in 2 Player. Its props:

- `playerCount`: `3` or `4`. With 3, leave out `p4`, and seat 2 takes the whole far row.
- `p1`, `p2`, `p3`, `p4`: each player's zone. Its content sits at its own edge of the screen (0.7.2+), as
  `DualZoneLayout`'s do face to face, and the rest of the zone, toward the band, is room for its menus; pad
  the content for its edge's safe area yourself: the near side's as bottom padding, the far side's as bottom
  padding when turned (the top of the screen once turned) and as top padding when upright.
- `shared` (optional): the band across the middle, between the near side and the far.
- `rotateFarPlayers` (optional, true): turns the far side's zones 180° to face its own end, for a tablet
  on a table. False keeps every zone upright, for people at a computer.
- `p1Elevated`, `p2Elevated`, `p3Elevated`, `p4Elevated`, `sharedElevated` (optional): as
  `DualZoneLayout`'s, for whichever zone has a popover open, a number for which is on top. On the web
  each quarter is raised on its own; natively its row (the far side, the near side) goes up with it.

It covers its parent and lets presses through between the panels, so a press-away layer can sit under
it. Each zone gets a measured `ZoneBounds.rect` as well as the shared band's edges, so a host can keep a
popover in that player's quarter, letting it cover the band but not the other row (0.7.2+).

## Zone bounds (`useZoneBounds`)

Inside a player zone, `useZoneBounds()` returns that zone's `ZoneBounds`, so a popover, dropdown or
dialog anchored there can stay out of neighboring zones. `DualZoneLayout` provides the shared-edge
fields; `FourZoneLayout` also provides `rect` with the measured window-space bounds of the quarter. It
returns `null` outside a zone (in `shared`, on a solo screen, or before the shared row's first
measurement lands), so a caller just skips its extra clamp until it resolves. `@tastic/hud`'s
`useZoneClampedAlign` is built on it.

- `sharedEdgeY`: the window Y of the edge between this zone and the shared row (the same space as
  `measureInWindow`, post-transform, so it's right from inside p2's turned zone too). Content anchored
  in the zone must not cross it.
- `sharedMidY` (optional, 0.7.2+): where the zones sit above and below the shared row (face to face,
  and `FourZoneLayout`'s quarters), the window Y of the row's middle. A player's own menu may cover the
  shared row up to it, never past it, so the menus of players on opposite sides never meet there. Absent
  side by side, where the shared row is above both zones and content stops at `sharedEdgeY`.
- `zoneSide`: `'belowShared'` (p1 face to face, or either zone side by side) or `'aboveShared'` (p2 face
  to face): which way from `sharedEdgeY` the zone lies. Only that direction is bounded by
  `sharedEdgeY` (or `sharedMidY`, where there is one); the other runs to the screen's own edge.
- `rect` (`ZoneRect`: `{ left, top, right, bottom }`, optional): the zone's room in window space, whose
  content stays inside its left and right edges and its outer one. In a `FourZoneLayout` zone it's the
  quarter, which toward the band may run to `sharedMidY`. Side by side (0.7.2+, once both halves are
  measured) it's that half's side of the screen below the shared row, split at the line between the two
  halves, so a menu opened in one stays out of the other's wherever it fits in its half.
- `rotated`: whether the zone is turned 180° in real-world terms, counting an enclosing
  `FakeLandscapeView`'s upside-down turn as well as p2's own. Content placed with plain relative styles
  (`top: '100%'`) inside a turned zone appears flipped, so a caller choosing a real-world direction
  itself flips it for such a component.

## Corners or a shared neutral zone (`needsSharedNeutralZone`)

`needsSharedNeutralZone(orientationMode, humanPlayerCount)` is true when more than one human shares the
device face to face: the one layout where a fixed corner can't be reached right-side up by both
players, so shared actions belong in a vertically centered spot. Side by side, or with one human (vs
CPU), plain corners work. It takes the already-resolved `orientationMode` and has no platform check of
its own, so a narrow mobile-web window reads face to face like a phone.

## Content that must not reflow

A game board (and its touch zones) that keeps the same geometry however the device is held doesn't need
`DualZoneLayout`. Player 2's face-to-face decoration (a dialog, a countdown, a HUD chip) is turned 180°
in place (`@tastic/core`'s `FakeLandscapeView` or `toRotationStyle` with `180`), and
`needsSharedNeutralZone` above says where shared actions go.

## Install

Published to the public npm registry as `@tastic/split-screen`.

```bash
npm install @tastic/split-screen
```

### Local dev via yalc (for unpublished changes)

```bash
cd react-native-split-screen
npm run build
yalc publish

cd ../your-game
yalc add @tastic/split-screen
npm install
```

Re-run `npm run build && yalc push` from this package after any change to propagate it to every
linked consumer at once.

## Peer dependencies

`react` (>=19.0.0), `react-native` (>=0.76.0), `react-native-reanimated` (>=4.0.0 - the fade
transition), `react-native-worklets` (>=0.5.0 - `scheduleOnRN`, which the fade's reaction calls back to
JS with), [`@tastic/core`](https://github.com/jayrdeaton/react-native-game-core) (>=0.5.0 - only the
`OrientationMode` type that `useDualZoneLayout` and `needsSharedNeutralZone` take; an app reads the seat
mode itself with core's `useOrientationState`), and
[`@rific/core`](https://github.com/jayrdeaton/React-Native-Core) (>=0.5.0 - `useWorkletCallback` and
`callWorkletCallback`, which carry the fade's layout swap back to JS). None of them is optional, and
none is bundled, so use whatever versions your app already has.

---

Made by [Infinite Token](https://www.infinitetoken.com), the team behind [Lumber](https://lumber.infinitetoken.com): end-to-end encrypted logging.
