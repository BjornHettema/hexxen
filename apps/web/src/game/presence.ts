import type { RoomSnapshot } from '@hexxen/room';
import type { OnlineStatus } from '../store/online.ts';

export type PresenceState = 'online' | 'reconnecting' | 'offline';

export function playerPresence(
  snapshot: RoomSnapshot | null,
  status: OnlineStatus,
  clientId: string | null,
): Record<string, Exclude<PresenceState, 'online'>> {
  if (!snapshot) return {};
  const out: Record<string, Exclude<PresenceState, 'online'>> = {};
  const localReconnecting = status === 'reconnecting' || status === 'connecting';
  for (const p of snapshot.players) {
    if (p.left) continue;
    if (localReconnecting && clientId !== null && p.ownerId === clientId) {
      out[p.id] = 'reconnecting';
    } else if (!snapshot.connected.includes(p.ownerId)) {
      out[p.id] = 'offline';
    }
  }
  return out;
}
