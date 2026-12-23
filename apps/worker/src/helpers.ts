import type { RoomData } from '@hexxen/room';

const enc = new TextEncoder();

export async function checkAdminKey(
  request: Request,
  env: { FEEDBACK_ADMIN_KEY?: string | undefined },
): Promise<boolean> {
  if (!env.FEEDBACK_ADMIN_KEY) return false;
  const headerKey = request.headers.get('X-Admin-Key');
  if (!headerKey) return false;
  const [bufA, bufB] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(headerKey)),
    crypto.subtle.digest('SHA-256', enc.encode(env.FEEDBACK_ADMIN_KEY)),
  ]);
  const a = new Uint8Array(bufA);
  const b = new Uint8Array(bufB);
  const subtle = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (x: Uint8Array, y: Uint8Array) => boolean;
  };
  if (typeof subtle.timingSafeEqual === 'function') {
    return subtle.timingSafeEqual(a, b);
  }
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

export function splitRoomForStorage(data: RoomData): { room: RoomData; coasters: Record<string, string> } {
  const coasters: Record<string, string> = {};
  const players = data.players.map((p) => {
    if (!p.coasterPhoto) return p;
    if (!p.left) coasters[p.id] = p.coasterPhoto;
    const { coasterPhoto: _photo, ...rest } = p;
    return rest;
  });
  return { room: { ...data, players }, coasters };
}

export function hydrateRoomFromStorage(
  room: RoomData,
  coasters: Record<string, string> | undefined,
): RoomData {
  if (!coasters) return room;
  const players = room.players.map((p) => {
    const photo = !p.left ? coasters[p.id] : undefined;
    if (!photo) return p;
    return { ...p, coasterPhoto: photo };
  });
  return { ...room, players };
}
