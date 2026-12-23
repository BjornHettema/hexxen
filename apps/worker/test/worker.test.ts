import { describe, expect, it } from 'vitest';
import { RoomCore } from '@hexxen/room';
import { checkAdminKey, hydrateRoomFromStorage, splitRoomForStorage } from '../src/helpers.ts';

describe('checkAdminKey', () => {
  it('fails closed when FEEDBACK_ADMIN_KEY is not set', async () => {
    const req = new Request('https://hexxen.example/api/feedback', {
      headers: { 'X-Admin-Key': 'anything' },
    });
    expect(await checkAdminKey(req, {})).toBe(false);
    expect(await checkAdminKey(req, { FEEDBACK_ADMIN_KEY: '' })).toBe(false);
  });

  it('rejects ?key= query parameter and missing header', async () => {
    const env = { FEEDBACK_ADMIN_KEY: 'super-secret' };
    const queryReq = new Request('https://hexxen.example/api/feedback?key=super-secret');
    expect(await checkAdminKey(queryReq, env)).toBe(false);
    const bareReq = new Request('https://hexxen.example/api/feedback');
    expect(await checkAdminKey(bareReq, env)).toBe(false);
  });

  it('accepts matching X-Admin-Key header and rejects mismatches', async () => {
    const env = { FEEDBACK_ADMIN_KEY: 'super-secret' };
    const okReq = new Request('https://hexxen.example/api/feedback', {
      headers: { 'X-Admin-Key': 'super-secret' },
    });
    const badReq = new Request('https://hexxen.example/api/feedback', {
      headers: { 'X-Admin-Key': 'wrong-key' },
    });
    const shortReq = new Request('https://hexxen.example/api/feedback', {
      headers: { 'X-Admin-Key': 'x' },
    });
    expect(await checkAdminKey(okReq, env)).toBe(true);
    expect(await checkAdminKey(badReq, env)).toBe(false);
    expect(await checkAdminKey(shortReq, env)).toBe(false);
  });
});

describe('room/coaster storage split', () => {
  it('strips coasterPhoto from room record and rehydrates active players only', () => {
    const photo = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    const data = RoomCore.create('ABCD', 1000);
    data.players = [
      { id: 'p1', ownerId: 'p1', guest: false, left: false, name: 'Anna', color: '#d9a441', diceStyle: 'standard', pipStyle: 'pips', coasterPhoto: photo },
      { id: 'p2', ownerId: 'p2', guest: false, left: true, name: 'Bas', color: '#c4473a', diceStyle: 'standard', pipStyle: 'pips', coasterPhoto: photo },
    ];
    const { room, coasters } = splitRoomForStorage(data);
    expect(room.players[0]?.coasterPhoto).toBeUndefined();
    expect(room.players[1]?.coasterPhoto).toBeUndefined();
    expect(coasters).toEqual({ p1: photo });

    const hydrated = hydrateRoomFromStorage(room, { p1: photo, p2: photo });
    expect(hydrated.players[0]?.coasterPhoto).toBe(photo);
    expect(hydrated.players[1]?.coasterPhoto).toBeUndefined();
  });
});
