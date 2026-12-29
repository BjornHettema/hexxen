---
name: hexxen-bar-ux
description: Guides Hexxen's dark-bar one-handed UI ergonomics, bottom sheets, audio/haptics/wake lock, touch-action discipline, 4th-wall EdgeGlows, and stats views.
---

# Hexxen Dark-Bar Ergonomics, Feedback & Stats UX

## Dark-Bar One-Handed Ergonomics (`apps/web/src/styles.css`)

- **Touch targets**: Enforce `--target: 48px` minimum (`min-block-size` / `min-inline-size`) on interactive controls; primary bottom-thumb actions use `.btn.big` (`56px`).
- **Warm dark palette**: High contrast for dim pub lighting on `--bg: #120d09`, `--panel: #241a10`, `--text: #f3e7d0`, `--gold: #d9a441`, `--gold-2: #f0c46a`, `--witch: #9b6ae0`, `--danger: #d4574a` (plus `--brass`, `--enamel-amber`, `--enamel-plum`, `--enamel-rust`, `--ink-cream`).
- **Bottom sheets**: Prefer `<Sheet />` and `<ConfirmSheet />` (`apps/web/src/components/Sheet.tsx`, `ConfirmSheet.tsx`) for dialogs and confirmations; keep Android Back navigation synced via `setBackGuard` / `getSheetDepth`.
- **`touch-action` discipline**:
  - `touch-action: manipulation` on `.btn` to suppress double-tap zoom delay.
  - `touch-action: pan-y` on `.table-editor` so vertical page scroll works around the SVG.
  - `touch-action: none` on `.chair`, `.resize-handle`, and `.game` so dragging chairs, resizing the table, and swipe-throwing never hijack browser gestures.

## Bar-Night Polish Services

- **Screen Wake Lock** (`apps/web/src/lib/wakeLock.ts`): `useScreenWakeLock` keeps screens awake on active `game`, `onlineGame`, `lobby`, and `tutorial` screens with automatic `visibilitychange` re-acquire and Settings toggle (`default: true`).
- **WebAudio Master Bus** (`apps/web/src/lib/sound.ts`): Per-context `185 Hz` high-pass filter + `DynamicsCompressorNode` (`-16 dB`, `4:1`) + `1.12` makeup gain so procedural cues cut through phone speakers in loud bars. Settings includes an 8-sound preview board.
- **Honest Vibration Test** (`apps/web/src/lib/haptics.ts`): `testHapticPulse()` reports `'sent' | 'blocked' | 'unsupported'`; keep in-game vibration scoped to hand-over, round end, and big popups.

## 4th-Wall Directional Cues

- `EdgeGlows` (`apps/web/src/game/Notifications.tsx`) uses `arrowAngle` (`apps/web/src/game/direction.ts`) and `rimPoint` to map seat positions around the real table:
  - Viewer's own phone (`id === ctx.viewerId`): `.edge-glow.self` illuminates all four screen edges in the drinker's color.
  - Other phones: `.edge-glow` applies a `conic-gradient` mask rotated by `--dir` (`${deg}deg`) toward the drinker's physical seat.

## Always-Ready 24h QR Lobby & Bar-Priority Settings

- **Always-Ready 24h QR Lobby**: Opening **Play** auto-provisions a fresh 24h room with a compact top QR + 4-letter code + Share bar (tap QR to enlarge, silent offline fallback, silent Back exit when no 2nd phone joined, non-destructive draft if an older room exists on Home) rather than gating multiplayer behind extra mode or invite buttons.
- **4-Section Bar-Priority Settings IA**: Order Settings by bar-night frequency (`1. Sound, Vibration & Screen`, `2. Gameplay & Scoreboard`, `3. Player Code & Push Alerts`, `4. Language & App`). Use compact Carved-Oak row cards with 1-line hints and collapsed `"Test sound & vibration"` / `"Link another phone"` rows. Keep in-game `Menu -> Settings` slimmed to sections 1 & 2.

## Stats, History & Badges UX

- **Numeric alignment**: Apply `font-variant-numeric: tabular-nums` to every score, sip, round, and stat column.
- **Sortable tables**: Use `aria-sort` (`ascending` / `descending` / `none`) on `<th>` headers and reserve non-shifting space for `.sort-arrow` (pattern in `apps/web/src/screens/History.tsx`).
- **Terminology**: Use `Games` / `Spellen` (not `Evenings` / `Avonden`) across History and exports.
- **Zero-bloat visuals**: Keep visuals to crisp tables and small inline SVGs (`BrassIcons.tsx`, `BadgeIcons.tsx`, `TopViewIcon`, `ThrowRing`, `QrCode`). Use CSS `mask-image` patina and honor `@media (prefers-reduced-motion: reduce)` for badge shimmers.
- **M4 Real-Dice Tracker**: Permanently dropped — Hexxen is strictly a digital-dice bar game; do not propose or build a real-dice tracker.
