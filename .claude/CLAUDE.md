# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# @tastic/split-screen

Standalone npm package. Two-player split-screen layout engine for React Native games:
device-orientation-aware zone splitting (face-to-face rotate-and-stack vs side-by-side row), which
physical side each player lands on, and the fade transition between them.

Published under the `tastic` npm org - game-specific layout, as opposed to `@rific`'s generic
React Native tooling. Sibling package: `@tastic/hud` (`../React-Native-Hud`), the popover/dropdown/
gauge/dialog kit whose components render correctly inside this package's 180°-rotated zone. This
package never imports hud; hud imports this one only for `useZoneBounds` (behind its
`useZoneClampedAlign`, an optional peer there). They compose at the consuming app's own screen.

## Commands

```bash
npm run lint       # ESLint + Prettier check (@infinitetoken/eslint-config/react-native preset)
npm run fix        # Auto-fix lint/format issues
npm run typecheck  # TypeScript type check (tsc --noEmit)
npm test           # Run all Jest tests
npm run test:watch # Jest --watchAll
npm run build      # tsup, config via tsup.config.cjs -> @infinitetoken/tsconfig/tsup/lib preset
npm run build:watch
npm run verify     # lint && test && typecheck && build - also runs via `preversion` (see Release)
```

Always run `npm run lint` before finishing any task.

## Release

```bash
npm run release:patch   # or release:minor / release:major
```

Each `release:*` script runs `npm version <bump>` (bumps `package.json`, commits, creates a `vX.Y.Z`
git tag) then `npm run release` (`git push --follow-tags`). `preversion` runs the full `verify` chain
first, so a broken lint/test/typecheck/build blocks the version bump.

Pushing the tag triggers the `publish` GitHub Action (`.github/workflows/publish.yml`, calling the
shared `infinitetoken/Workflows/.github/workflows/npm-publish.yml@v1`), which runs `npm publish`.
Both the caller and the reusable workflow grant only `contents: read` and `id-token: write` - no
`--provenance` flag is ever passed to `npm publish` explicitly, but the live registry confirms
provenance is attached anyway (`npm view @tastic/split-screen@0.2.1 dist` shows a
`dist.attestations.provenance` entry with `predicateType: https://slsa.dev/provenance/v1`) - npm CLI
auto-attaches provenance when it detects `id-token: write` in a supported CI environment (GitHub
Actions), no flag needed. Published at https://www.npmjs.com/package/@tastic/split-screen (currently
4 versions live: 0.1.0, 0.1.1, 0.2.0, 0.2.1, matching `package.json`'s current `0.2.1`). Only 3 git
tags exist (`v0.1.1`, `v0.2.0`, `v0.2.1`) - `0.1.0` was published without a corresponding tag, before
this release flow was in place.

## Local development (yalc)

Not installed from the registry by consuming apps during development - linked via yalc, same as
`@rific/updater` is in this author's other projects:

```bash
npm run build && yalc publish   # from this package
cd ../your-game && yalc add @tastic/split-screen && npm install
```

Re-run `npm run build && yalc push` after any change to propagate it to every linked consumer.

## Code Style

Enforced by ESLint + Prettier - run the linter before finishing any task.

**Prettier config:**
- Single quotes, JSX single quotes
- No semicolons
- No trailing commas
- Print width: 1000 (effectively disabled)

**ESLint rules (warnings):**
- `simple-import-sort` - imports and exports must be sorted
- `react-native/no-inline-styles` - no inline style objects
- `react-native/no-unused-styles` - no unused StyleSheet entries
- `no-console` - no console statements

## Architecture

### Source files (`src/`)

| File | Purpose |
|---|---|
| `actionZone.ts` | `needsSharedNeutralZone(orientationMode, humanPlayerCount)`: whether shared actions need a vertically centered spot (two humans face to face) or can sit in corners. |
| `useDualZoneLayout.ts` | The committed (not live) layout state plus a Reanimated opacity style - fades out, swaps content, fades in across a rotation, rather than snapping instantly. Returns `panelLayout` so a caller can also size other things (e.g. a press-away zone rect) against the same painted state. |
| `DualZoneLayout.tsx` | Renders `p1`/`p2`/`shared` in whichever arrangement `panelLayout` calls for - face-to-face (p2 rotated 180° and stacked) or side-by-side (plain left/right row) - driven by `useDualZoneLayout`'s state and fade style. |
| `FourZoneLayout.tsx` | Fixed party quarters for three or four players, with seats 1/3 near, 4/2 far, a shared band, and measured bounds per seat. |
| `useZoneBounds.ts` | Context carrying the current zone's shared-edge/rotation state, and a full `rect` for fixed party quarters, to consumers such as HUD popovers. `null` outside a player zone. |
| `index.ts` | Public exports. |

### Why `useDualZoneLayout` and `DualZoneLayout` are split

A consuming lobby screen typically needs the *same* committed layout state for more than just
rendering - e.g. sizing a press-away zone (see `@tastic/hud`'s README) to match whichever side is
currently on screen has to agree with the painted layout, mid-fade included, not the live device
orientation. Keeping the state hook separate from the render component is what lets both consume
the same `panelLayout` without the app re-deriving it twice.

## Public API

The complete `src/index.ts` export list:

```ts
export { needsSharedNeutralZone } from './actionZone'
export { DualZoneLayout, SIDE_BY_SIDE_GAP } from './DualZoneLayout'
export { FourZoneLayout } from './FourZoneLayout'
export { type DualZoneLayoutState, useDualZoneLayout } from './useDualZoneLayout'
export { useZoneBounds, type ZoneBounds, type ZoneRect } from './useZoneBounds'
```

The orientation reading and rotation math (`useOrientationState`, `OrientationProvider`,
`FakeLandscapeView`, `getViewRotation`, `rotateInsets` and the rest) moved to `@tastic/core` in 0.4.0
and 0.5.0, and this package re-exported them under their old names (`AccelerometerOrientationProvider`,
`useAccelerometerOrientation`, ...) through 0.5.5. The re-exports were dropped on 2026-11-17 (Jay: no
backward-compatibility paths); no app in `~/Developer` imported any of them from here. The only thing
left from core is the `OrientationMode` type, imported with `import type`.

`ZoneBoundsProvider` (also exported from `useZoneBounds.ts`) is deliberately NOT re-exported here -
it's an internal wiring detail `DualZoneLayout.tsx` imports directly; consumers only ever read bounds
via `useZoneBounds`, never provide them.

## Peer Dependencies

- `react` >=19.0.0, `react-native` >=0.76.0
- `react-native-reanimated` >=4.0.0 - the fade transition (`useAnimatedReaction`, `withTiming`, shared values)
- `react-native-worklets` >=0.5.0 - `scheduleOnRN`, the fade's reaction calling back to JS
- `@rific/core` >=0.5.0 - `useWorkletCallback`/`callWorkletCallback`, carrying the fade's layout swap back to JS
- `@tastic/core` >=0.5.0 - the `OrientationMode` type only

No `react-native-gesture-handler`, no `react-native-paper`.

## Testing

- **Framework:** Jest, configured through the shared `@infinitetoken/jest-config/react-native` preset
  (jsdom environment; ts-jest transform under the hood, resolved transitively through the preset -
  not a direct devDependency here) + `@testing-library/react`
- **Location:** `src/__tests__/*.test.ts` and `*.test.tsx`
- **Mocks:** `src/__mocks__/` - `react-native`, `react-native-reanimated`, `react-native-worklets`. `@tastic/core` needs no mock: only its type is imported
- **Current:** 4 suites / 34 tests, all passing
- Tests cover the state hooks (`useDualZoneLayout`, `useZoneBounds`), `needsSharedNeutralZone`, and `DualZoneLayout.tsx`'s rendering. Neither the mocked `View` nor the mocked `Animated.View` produces real host DOM elements, so these tests assert against props recorded on the `View` mock (`View.mock.calls`) and rendered text order/content rather than DOM structure. `src/__mocks__/react-native.ts`'s `View` stub also honors an incoming `ref` prop - React 19's ref-as-prop for a plain, non-`forwardRef` function component - handing back a fake `measureInWindow`, which is what lets `DualZoneLayout.test.tsx` exercise the post-measurement `ZoneBounds` branches instead of leaving them permanently unreachable
- When adding new hook or layout behavior, add a corresponding test case

## Face to face, each player at their own edge (2026-12-05, unreleased: 0.7.1)

Jay, on PuckTastic's 2 Player loadout: "in two player head to head, these should be in the same spot, so the player 2 would also get a 'footer' for theirs in their orientation" (one person's loadout keeps its seat buttons and Ready in a footer at the bottom edge). `DualZoneLayout`'s face-to-face branch fills its parent (`flex: 1`, `alignSelf: 'stretch'`); each zone (`faceZone`) is `flexGrow: 1` with `justifyContent: 'flex-end'`, so it's half the room left around `shared` but never shorter than its content (`flexGrow` alone keeps the content's height as the basis; `flex: 1` would squeeze a tall panel on a small phone), its content at the far end from `shared`: the bottom of the screen for p1, the top for p2's turned zone. The layout and both zones are `pointerEvents='box-none'`, as FourZoneLayout's are, so the empty halves pass presses to the caller's press-away catcher underneath. The caller pads each zone's content for its edge (the shell: max(inset, 16), p2's as bottom padding). Side by side is unchanged. The only caller is `@tastic/shell`'s LoadoutScreen (checked 2026-12-05). A patch so the packs' `^0.7.0` ranges take it with no second copy; the shell asks for `^0.7.1`. Test: `DualZoneLayout.test.tsx`' "fills its parent, each player's panel at their own edge".

## Gaps that give way, and the side-by-side gap (2026-12-11, unreleased: 0.7.2)

Three 2 Player layout gaps PuckTastic and CardTastic found on shell 0.31.1 (Jay said fix them in the same shell release as its one-page opponent menu). Two needed this package:

- **Face to face in a short window** (Box Hockey in a 592x485 iPad window, iPadOS 27's resizable windows): player 1's Ready ran 11pt off the bottom. The layout's 28pt between `shared` and each zone was a `gap`, which never shrinks. Now each is a spacer (`zoneGap`: `flexBasis` 28, `flexShrink` 1, `minHeight` 8, `pointerEvents='none'`), one on each side of `shared` face to face and one under it side by side, so in a short window they give way first. `stackedZone` (side by side) shrinks too. On the web at 592x485 the gaps came to 23pt each and player 1's Ready ended 16pt above the bottom; Box Hockey fits down to about 456pt tall.
- **Side by side**: the zones were a fixed 180pt apart, so in a narrow window player 1's buttons ran off the left edge. `sideBySideGap` (default `SIDE_BY_SIDE_GAP`, 180, now exported) lets the caller bring them closer; the shell works it out from its measured buttons (its `fitSideBySide`). The row (`playersRow`) is `alignItems: 'flex-end'`, so the zones are level at their feet: where player 1's half is taller than player 2's (its opponent button wrapped under its seat button), the two Readys still line up (they were 28pt apart at 592).

A patch, as 0.7.1 was, so the packs' `^0.7.1` ranges take it with no second copy; the shell asks for `^0.7.2` (its `SIDE_BY_SIDE_GAP` import is undefined on 0.7.1). Tests: `DualZoneLayout.test.tsx`' "spaces the shared row from each half by a gap that gives way in a short window" (both modes) and "keeps split-screen's gap between the halves, or the one it's given, with the halves level at their feet".

## Which open zone draws on top (2026-12-12, unreleased: 0.7.2)

@tastic/shell's setup page keeps each player's menu open while the others pick (Jay, 2026-12-12), so the band's menu and a player's can both be open. With the elevate props as booleans, the band and a raised zone both took zIndex 100 and the later sibling won; side by side the one row holding both halves was raised for either, so in Trap at 2 + 2 CPUs (about 483x806, side by side at a computer) the Players menu drew under player 1's chevron and Ready, under player 2's chip and under player 2's open menu.

- **`ZoneElevation`** (`zoneElevation.ts`, exported as a type): every `*Elevated` prop takes `boolean | number`. True is zIndex 100, as before; a number n is 100 + n, so a caller passes each zone the order its menu opened in and the last is on top; 0 is not raised. `elevationStyle` is internal.
- **Rows of zones** (`rowElevationStyle`): side by side `DualZoneLayout` wraps each half in a `box-none` View raised for its own, and `FourZoneLayout`'s two rows hold their quarters as before. On the web every React Native Web view is a stacking context (zIndex 0 from its base class), so those rows are given CSS's own `zIndex: 'auto'` (cast: React Native's types only name numbers) and start none: each half or quarter is then ordered against the band directly, and one with nothing open stays under the band's menu. Natively a view's children never draw past their parent's siblings, so a row is raised as its highest zone, as the side-by-side row was raised for either half (`FourZoneLayout`'s rows weren't raised at all before, so natively the band always drew over the far side's menus and the near side's over the band's). Not seen on a device.
- **Additive, in the patch** with the gaps above: the packs reach split-screen only through @tastic/shell, and a minor would leave their `^0.7.1` ranges on 0.7.1 beside the shell's copy.
- **Tests:** `zoneElevation.test.ts` (the zIndex for each raise, a row's natively and on the web), `DualZoneLayout.test.tsx`' "raises each half side by side on its own, the row only natively, and the higher number on top". The old boolean tests pass unchanged.
- **Checked** in DuelTastic's Trap on the web through @tastic/shell (2026-12-12), at 1180x820 side by side, by hit-testing: the Players menu opened first and player 2's after, player 2's over it and player 1's chevron and Ready under it; the Players menu opened again, it over player 2's menu and chip.

## A party's quarters at their edges (2026-12-12, unreleased: 0.7.2)

Jay, of @tastic/shell's setup page for three and four people face to face: "Yes, edges only", each player's column at their own edge as 2 Player face to face has been since 2026-12-05 (above), the band between, menus opening toward the middle. `FourZoneLayout`'s `MeasuredZone` takes `atEdge` (the layout's `rotateFarPlayers`): `justifyContent: 'flex-end'` with no bottom padding, the zone's own edge being its bottom in its own frame (the far side's turned), and the band's side keeps its 28pt (`paddingVertical`). Upright (`rotateFarPlayers={false}`, people at a computer) too, the same day, from Jay's screenshot of four people in a 483x806 browser window, every row about 130pt from its edge: "That would help here too". There the far side's edge is its zone's top (`edgeAtTop`: `flex-start`, no top padding), the near side's its bottom (`edgeAtBottom`, the turned far side's too). `atEdge` and `bandBelow` are gone: where a zone's panel sits follows from its side and whether it's turned. The caller pads each panel for its edge (the shell: max(inset, 16), as top padding on an upright far side). The bounds `useZoneBounds` reports don't change: a zone is the same box, only its content moves. In the patch with the rest of 0.7.2. Test: `DualZoneLayout.test.tsx`' "sets every panel at its own edge of the screen with a far side turned" and its upright case. Checked through the shell in DuelTastic's Trap and Snake on the web (820x1180 and 1180x820, a touch screen, with menus open in two quarters and the band; then 483x806 and 1180x820 at a computer). Upright, a near-side menu opens up toward the band and gets only the room between the band and its seat button (121pt for four people at 483x806, where by the band it had about 240), so a long one scrolled: a zone's bounds stopped at the band. Changed the same day (next section).

## A player's menu may cover their half of the band (2026-12-12, unreleased: 0.7.2)

Jay, of @tastic/shell's setup page, four people in a 483x806 browser window: "See the bottom ones still get less room. Maybe they should be able to cover at least the players settings, if not all of them", then "Yes, whole band". A near-side menu opening up toward the band had only the room between the band and its seat button (121pt), so player 1's, with Manage and Remove, scrolled. With the whole band, two players' menus in the same column met in it: player 2's opening down and player 3's opening up drew one over the other. Jay: "These are colliding in a way you explicitly planned on them not". So each side gets the band up to its middle.

- **`ZoneBounds.sharedMidY`** (optional): where zones sit above and below the shared row, the row's middle. `DualZoneLayout` face to face gives it to both players; `FourZoneLayout` gives it to all four quarters. A player's menu may cover the band up to it and never past it, so menus from opposite sides can't overlap. Side by side has none: the row is above both halves, so a menu still stops at it (`sharedEdgeY`).
- **Side by side, the halves split at the line between them:** once both halves are measured (`measureHalves`, on the row's and each half's layout), each half's bounds carry a `rect`, its side of the screen below the shared row, the left one to the middle of the gap between the halves and the right one from it. At 483x806 at a computer the two halves' menus overlapped by 5pt before (16 to 236 and 231 to 451); hud 0.45.0 slides each back inside its half (10 to 230 and 253 to 473, the line at 240.5). Until the halves are measured there's no `rect`, as before.
- **What reads it:** @tastic/hud 0.45.0's placement (`useZoneClampedAlign`): a zone's popover runs over the band to the middle and never past it, and keeps its left and right inside the quarter's or half's `rect` (hud's `shift`, which slides a box sideways where its side alignment would run out). Nothing else here changes: a zone is the same box, and which draws on top is still `ZoneElevation`.
- **Additive, in the patch** with the rest of 0.7.2.
- **Tests:** `DualZoneLayout.test.tsx`: both face-to-face bounds cases and the quarters' bounds carry the middle; side by side has none, and once its halves are measured each has its side of the line between them.
- **Checked** through the shell in DuelTastic on the web (sound off, 8 profiles on the roster, the browser made to report a mouse): Trap, four people at 483x806, all four seat menus open at once: the top ones 68 to 391, the bottom ones 415 to 684 (the band's middle at 403), the left ones 19 to 239 and the right ones 244 to 464, none overlapping, each scrolling to Remove and Remove on top. Trap, two people face to face at 483x806 (touch): 122 to 391 and 415 to 684. Trap, two side by side: 483x806 and 464x806, each pair apart at the line between the halves; 1180x820 unchanged. Below about 450 wide a half is narrower than a seat menu (220), so the two overlapped there (18pt at 422, 120 at 320) until hud 0.45.0 narrowed a seat menu to its room, down to 180, the same day: apart down to 360 wide, overlapping below it, which Jay accepted (see hud's note). The Players menu and the option dials' menus unchanged. Not on a device.

