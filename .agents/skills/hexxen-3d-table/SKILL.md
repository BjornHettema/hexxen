---
name: hexxen-3d-table
description: Guides changes to Hexxen's 3D dice physics state machine, settle/clip recovery, throw assist, 19.2 Hz Hermite trajectory streaming, procedural textures, and quality tiers.
---

# Hexxen 3D Table, Dice Physics & Performance

## Dice Physics State Machine (`apps/web/src/three/DiceRig.tsx`)

`DiceRig` drives two `RigidBody` dice across `Mode = 'hand' | 'flying' | 'rest' | 'fixed'`:
- `'hand'` (`RigidBodyType.KinematicPositionBased`): spring-damped tracking (`SPRING_K`, `SPRING_C`) toward `anchor` (camera-relative or active `finger` raycast), tumbling with spin clamping (`HELD_MIN_SPIN`, `HELD_MAX_SPIN`, `HELD_SPIN_DECAY`).
- `'fixed'` (`RigidBodyType.Fixed`): keeps a held die locked on the table when only one die is re-thrown (`!P.inHand[i]`).
- `'flying'` (`RigidBodyType.Dynamic`): active physics roll triggered by `launch(ThrowCommand)`.
- `'rest'` (`RigidBodyType.Dynamic`): set when a roll settles so `readTop(b.rotation())` and `DieGlow` / tap selection operate on resting dice.

## Settle & Clip Recovery

During `roll.current`, `useFrame` checks thresholds every frame (`dt` clamped to `1 / 30`):
- Clean settle: `STILL_LIN = 0.2`, `STILL_ANG = 0.5` sustained for `0.3s` (after `0.4s`).
- Loose settle: `LOOSE_LIN = 1.2`, `LOOSE_ANG = 4` sustained for `0.35s` after `LOOSE_AFTER = 1.8`.
- Hard timeout: `MAX_ROLL = 3.5` seconds.
- **Clip recovery**: if `pos.y > -0.5 && pos.y < HALF * 0.55 && overTable(table, pos.x, pos.z)` persists for `0.4s` (after `0.6s`), the roll resolves and lifts clipped dice to `y = HALF`.
- **Outcome classification**: `offTable` if `b.translation().y < -0.6`; else `cocked` if `top.flatness < 0.86`.

## Light Throw Assist (`launch`)

- Swipe velocity (`swipe.vx`, `swipe.vy`) maps through camera FOV (`CAMERA_FOV = 50`, `HAND_DISTANCE = 2.5`) into world horizontal direction and `wildness`.
- `clampToTable(table, rawX, rawZ)` (`0.85` round / `0.86` rect) computes an on-table landing target, while `wildFrom` scales with `seatDistance` and flight duration `T` scales with horizontal travel distance `horizDist` so small tables flick low and forward.
- Horizontal velocity applies `carry` (`0.84` / `0.92`), preserving natural bounce without an extra Settings physics toggle.

## Performance & Offline PWA Rules

- **Single Rapier velocity read**: Read `b.linvel()` and `b.angvel()` at most once per die per frame inside `roll.current` to avoid extra WASM boundary crossings.
- **Procedural textures only**: Generate all textures via HTML5 Canvas (`DataTexture` / canvas textures in `apps/web/src/three/diceAssets.ts`; `woodTexture`, `labelTexture` in `apps/web/src/three/TableMesh.tsx`). Never fetch external images or skyboxes so offline PWA play works reliably.
- **Quality tiers (`Quality = 'high' | 'low' | 'off'`)**: Preserve behavior across `Scene.tsx`, `DiceRig.tsx`, `TableMesh.tsx`, and `GameScreen.tsx` (`high` enables shadows, `dpr={[1, 2]}`, antialias, translucent clearcoat `casino` dice without `transmission`, and 4-segment rounded dice; `low` drops shadows, uses `dpr={1}`, standard casino material, 2-segment boxes; `off` skips mounting `<Scene />`).
- **`frameloop="demand"` wake discipline**: Every async texture load, imperative live-relay ref update (`wakeRef`), static pose change (`watch.values === null`), and bounded VFX burst (`HearthEmbers` 4s cap, `FoamSplashBurst`) must explicitly call `invalidate()` while active and stop calling `invalidate()` at rest to guarantee 0-FPS idle battery savings.
- **Single-WASM Rapier bundle guard**: Never import `@dimforge/rapier3d-compat` from a mismatched root dependency version, and match `/@dimforge\//` before `/@react-three\//` in `apps/web/vite.config.ts` `codeSplitting` so nested Rapier WASM is never duplicated inside `vendor-three`.
- **Icons**: Use `apps/web/src/components/BrassIcons.tsx` (and `BadgeIcons.tsx` for medallions).

## Live Throw Trajectory Streaming (`apps/web/src/three/throwStream.ts`)

- **Thrower**: Sample compact quantized poses (position + quaternion per die) at **`52 ms` (~19.2 Hz)** during `rolling` and relay them as ephemeral `RoomCore` messages (`result.relay`, rate-limited, never stored in DO SQLite).
- **Watchers**: `StreamPlayer` replays incoming trajectory frames with **`PLAYOUT_DELAY_MS = 65`**, **`CATCHUP_BUFFER_MS = 160`**, and time-scaled cubic Hermite position interpolation clamped against tabletop dip-below-bounce artifacts.
- **Authoritative outcome**: `@hexxen/engine` `throw` / `invalidThrow` / `cockedThrow` action results remain the single source of truth; the streamed path is purely cosmetic.
