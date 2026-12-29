---
name: hexxen-badges-identity
description: Guides Hexxen's deterministic Profile Badge System (B1..B8), Profile-to-History identity bridge, HEX-XXXX KV sync, ProfileSpec.badges lobby broadcast, and Tarnished Brass SVG medallions.
---

# Hexxen Profile Badges & Identity Bridge

## Canonical 8 Badges (`packages/engine/src/badges.ts`)

All badge evaluation is pure, deterministic, and derived strictly from `@hexxen/engine` `GameEvent[]` with zero randomness (except `B8` which is awarded by completing the interactive tutorial):
- `B1` (`unlucky-11` — *Unlucky / Pechvogel*): `turnEnded` with `score === 11 && !coward` (excludes throw-1 coward stops).
- `B2` (`lucky-32` — *Lucky / Geluksvogel*): 3+ `thrown` events with `score === 32` inside a single turn.
- `B3` (`witch-cauldron` — *Witch's Cauldron / Heksenketel*): 3+ `drink` events in one game with `reason === 'witchDouble'`, `causedBy !== null`, and `playerIds.includes(causedBy)` (doubles `22–66` thrown by the Witch themselves).
- `B4` (`centurion-100` — *Centurion / 100 Slokken*): cumulative sips `>= 100` for a player in one game.
- `B5` (`iron-witch` — *Iron Witch / IJzeren Heks*): active Witch for 10 consecutive completed rounds (`roundEnded.round - appointedInRound + 1 >= 10`, preserving `appointedInRound` if the Witch rolls `11` again).
- `B6` (`high-roller` — *High Roller / High Roller*): end 3 consecutive completed rounds on `21` (reset on any non-`21` or absent/skipped round).
- `B7` (`need-glasses` — *Need Glasses? / Glazen nodig?*): 3+ `invalidThrow` events by the same player inside a single round (reset on `roundStarted`).
- `B8` (`apprentice` — *Apprentice / Leerling*): complete the 10-step interactive tutorial (awarded to the selected or newly created profile via `recordLiveBadges`).

**Anti-cheese:** A game only awards badges when at least `2` distinct players participate. Badges are one-time unlocks stamped with the earliest known `earnedAt` timestamp.

## Profile-to-History Identity Bridge (`apps/web/src/store/badges.ts`)

Local and online games save different `HistoryPlayer.profileId` values:
- Local games (`game/source.ts`): `HistoryPlayer.profileId = Profile.id`.
- Online games (`OnlineHome.tsx`, `InviteJoinSheet.tsx`): `HistoryPlayer.profileId = identity.playerId` (phone-wide Cloudflare KV UUID).

Whenever scanning or reconciling badges for a local `Profile`, bridge all of:
1. `profile:${Profile.id}`
2. Linked online identity (`onlineProfileId === Profile.id` -> `profile:${identity.playerId}`)
3. Saved `playerAliases` (following chains via `resolvePlayerKey`)
4. Unambiguous `name:${normalizeName(Profile.name)}` (only when no other local profile shares the same normalized name)

## Sync & Wire Protocol

- **Worker KV (`apps/worker/src/index.ts`, `helpers.ts`)**: `PlayerRecord.badges?: Record<string, number>` persists first-earned timestamps under `player:${playerId}`. New players receive `HEX-XXXX-XXXX` (`^HEX-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$`); existing `HEX-XXXX` players auto-upgrade on next identity/badge sync or claim while keeping `code:HEX-XXXX` in KV permanently as a backup alias. `POST /api/players/badges` accepts either the upgraded or legacy alias matching `playerId`, sanitizes via `isBadgeId`, and merges keeping earliest timestamps.
- **Invite auto-matching (`apps/web/src/components/InviteJoinSheet.tsx`)**: Resolve `idbGet('onlineProfileId')` and `GET /api/rooms/:code` together via `Promise.all` before auto-matching `claimableSeats` to avoid stale `null` profile closures.
- **Client identity (`apps/web/src/lib/playerIdentity.ts`)**: `registerRemote` and `claimPlayerIdentity` preserve `badges`; `syncPlayerBadges` merges locally and syncs to KV when online.
- **Online Lobby (`packages/room/src/protocol.ts`, `core.ts`)**: `ProfileSpec.badges?: BadgeId[]` carries unlocked badge IDs, sanitized and ordered by `BADGE_IDS` in `parseProfile`.

## Visual Craft & Surfaces

- **SVG Medallions (`apps/web/src/components/BadgeIcons.tsx`)**: Hand-crafted Tarnished Brass & Enamel SVG medallions with CSS `mask-image` patina weathering, locked dark-oak silhouettes, and optional `.shimmer` highlight (strictly disabled under `@media (prefers-reduced-motion: reduce)`).
- **Approved UI Surfaces:**
  1. Profile Trophy Case (`ProfileTrophySheet` opened from `Profiles.tsx`, showing `X / 8`, locked requirements, flavor text, and earned date).
  2. Online Lobby player rows (`BadgeStrip` in `Lobby.tsx`).
  3. Game History Detail (`entryBadges(entry)` oak section in `History.tsx`).
  4. Live non-blocking top banner (`.toast.badge` in `Notifications.tsx` + `badgeChime()` via `eventFeed.ts`) and Tutorial completion card (`TutorialScreen.tsx`).
- Do **not** render badges on the compact in-game Scoreboard or 3D coasters.
