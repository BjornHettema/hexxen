---
name: hexxen-bar-ux
description: Guides Hexxen's dark-bar one-handed UI ergonomics, touch-action discipline, 4th-wall EdgeGlows, M4 tracker mode, and M5 stats views.
---

# Hexxen Dark-Bar Ergonomics, Tracker & Stats UX

## Dark-Bar One-Handed Ergonomics (`apps/web/src/styles.css`)

- **Touch targets**: Enforce `--target: 44px` minimum (`min-block-size` / `min-inline-size`) on interactive controls; primary bottom-thumb actions use `.btn.big` (`56px`).
- **Warm dark palette**: High contrast for dim pub lighting on `--bg: #120d09`, `--panel: #241a10`, `--text: #f3e7d0`, `--gold: #d9a441`, `--gold-2: #f0c46a`, `--witch: #9b6ae0`, `--danger: #d4574a`.
- **`touch-action` discipline**:
  - `touch-action: manipulation` on `.btn` to suppress double-tap zoom delay.
  - `touch-action: pan-y` on `.table-editor` so vertical page scroll works around the SVG.
  - `touch-action: none` on `.chair`, `.resize-handle`, and `.game` so dragging chairs, resizing the table, and swipe-throwing never hijack browser gestures.

## 4th-Wall Directional Cues

- `EdgeGlows` (`apps/web/src/game/Notifications.tsx`) uses `arrowAngle` (`apps/web/src/game/direction.ts`) and `rimPoint` to map seat positions around the real table:
  - Viewer's own phone (`id === ctx.viewerId`): `.edge-glow.self` illuminates all four screen edges in the drinker's color.
  - Other phones: `.edge-glow` applies a `conic-gradient` mask rotated by `--dir` (`${deg}deg`) toward the drinker's physical seat.

## M4 Tracker Mode Checklist (Real Dice)

- **21-score input grid**: Render `SCORES_HIGH_TO_LOW` (`S4` rank order: `21, 66, 65 … 22, 11`), plus explicit `"Van tafel"` (`invalidThrow` / `offTable`) and `"Houden"` (`stop`) buttons, and an optional `"held 1 die"` toggle (stats only).
- **Always-accessible Undo**: Keep Undo reachable without hunting through submenus so mis-taps at the table are trivial to fix.
- **Reuse existing game flow**: Feed tapped scores directly into `@hexxen/engine` `throw` / `invalidThrow` / `stop` actions and reuse `GameScreen`, `Scoreboard`, `RoundScreen`, `eventFeed`, and `History` without engine changes.
- **Ask Bjorn before building**: Confirm open M4 decisions in `docs/roadmap.md` first — multi-phone tracker ownership (one scorekeeper vs everyone entering their own throws) and whether switchable quick vs extended input is still wanted.

## M5 Stats & History Checklist

- **Numeric alignment**: Apply `font-variant-numeric: tabular-nums` to every score, sip, round, and stat column.
- **Sortable tables**: Use `aria-sort` (`ascending` / `descending` / `none`) on `<th>` headers and reserve non-shifting space for `.sort-arrow` (pattern established in `apps/web/src/screens/History.tsx`).
- **Zero-bloat visuals**: Do not add heavy charting libraries. Keep visuals to crisp tables and small inline SVGs only where they add clear value (matching `TopViewIcon`, `ThrowRing`, `WitchArt`, and `QrCode`).
- **Ask Bjorn before building**: Confirm how online room players map to saved profiles across evenings (name matching vs linking on join).
