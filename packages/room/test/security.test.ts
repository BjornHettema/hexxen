import { describe, expect, it } from 'vitest';
import {
  INVITE_KEY_PATTERN,
  ROOM_PROTOCOL_VERSION,
  RoomCore,
  coasterTagOf,
  sameSecret,
  type ProfileSpec,
} from '../src/index.ts';

const HOST = 'host-client-1';
const BAS = 'bas-client-22';
const CAS = 'cas-client-333';
const PHOTO = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ';

const profile = (name: string, color: string, extra: Partial<ProfileSpec> = {}): ProfileSpec => ({
  name,
  color,
  diceStyle: 'standard',
  pipStyle: 'pips',
  ...extra,
});

const table = {
  shape: 'round' as const,
  diameter: 100,
  length: 160,
  width: 90,
  direction: 'cw' as const,
  seats: { 'prof-anna': 0, 'prof-bram': 0.5 },
};

function draftRoom() {
  let tok = 0;
  const deps = { now: () => 1, random: () => 0, newId: () => 'g1', newToken: () => `tok-${++tok}` };
  return new RoomCore(RoomCore.create('HXSC', 0, HOST, deps), deps);
}

function syncHost(core: RoomCore) {
  return core.handle(null, {
    t: 'syncHostRoster',
    clientId: HOST,
    token: core.hostToken,
    host: { id: 'prof-anna', profile: profile('Anna', '#d9a441') },
    guests: [{ id: 'prof-bram', profile: profile('Bram', '#c4473a', { coasterPhoto: PHOTO, coasterId: 'witch-brew' }) }],
  });
}

function claimedRoom(phase: 'lobby' | 'playing') {
  const core = draftRoom();
  syncHost(core);
  core.handle(HOST, { t: 'setTable', table });
  if (phase === 'playing') core.handle(HOST, { t: 'start', starterId: 'prof-bram' });
  const claim = core.handle(null, {
    t: 'hello',
    clientId: BAS,
    profile: profile('Bas', '#4f8fd6'),
    claimSeatId: 'prof-bram',
    inviteKey: core.data.inviteKey,
  });
  expect(claim.welcome).toBe(true);
  return { core, claim };
}

describe('S-2 host token theft', () => {
  it('bumps the room protocol to 4', () => {
    expect(ROOM_PROTOCOL_VERSION).toBe(4);
  });

  it('mints the host token at room creation', () => {
    const core = draftRoom();
    expect(core.hostToken).toBe('tok-1');
  });

  it('rejects a draft-lobby hello that claims the host id and never leaks the token', () => {
    const core = draftRoom();
    for (const token of [undefined, 'wrong', '', 7]) {
      const res = core.handle(null, { t: 'hello', clientId: HOST, token, profile: profile('Mallory', '#4f8fd6') });
      expect(res.error?.code).toBe('AUTH_FAILED');
      expect(res.token).toBeUndefined();
      expect(JSON.stringify(res)).not.toContain('tok-1');
    }
    expect(core.data.players).toHaveLength(0);
    expect(core.data.phase).toBe('lobby');
  });

  it('rejects an unauthenticated host hello or roster sync even when no token is stored', () => {
    const core = draftRoom();
    core.data.tokens = {};
    expect(core.handle(null, { t: 'hello', clientId: HOST, profile: profile('Mallory', '#4f8fd6') }).error?.code).toBe('AUTH_FAILED');
    expect(core.handle(null, { t: 'syncHostRoster', clientId: HOST, host: null, guests: [] }).error?.code).toBe('AUTH_FAILED');
  });

  it('rejects a hello that reuses the public player id of someone else', () => {
    const { core } = claimedRoom('lobby');
    for (const publicId of ['prof-anna', 'prof-bram']) {
      const res = core.handle(null, { t: 'hello', clientId: publicId, profile: profile('Mallory', '#9c6bc2') });
      expect(res.error?.code).toBe('AUTH_FAILED');
      expect(core.handle(publicId, { t: 'quit' }).error?.code).toBe('NOT_JOINED');
    }
    expect(core.data.players.map((p) => p.name)).toEqual(['Anna', 'Bas']);
  });

  it('lets the real host sync with the minted token', () => {
    const core = draftRoom();
    const res = syncHost(core);
    expect(res.welcome).toBe(true);
    expect(res.token).toBe('tok-1');
  });
});

describe('S-1 seat claiming', () => {
  it('generates a valid invite key and exposes it in the member snapshot', () => {
    const core = draftRoom();
    expect(core.data.inviteKey).toMatch(INVITE_KEY_PATTERN);
    expect(core.snapshot([]).inviteKey).toBe(core.data.inviteKey);
  });

  it('rejects a seat claim without the exact invite key', () => {
    const core = draftRoom();
    syncHost(core);
    for (const inviteKey of [undefined, '', 'AAAAAAAA', `${core.data.inviteKey}A`, 5]) {
      const res = core.handle(null, {
        t: 'hello',
        clientId: BAS,
        profile: profile('Bas', '#4f8fd6'),
        claimSeatId: 'prof-bram',
        inviteKey,
      });
      expect(res.error?.code).toBe('SEAT_TAKEN');
    }
    expect(core.data.players.find((p) => p.id === 'prof-bram')?.ownerId).toBe(HOST);
  });

  it('announces a valid claim and remembers which members hold the invite key', () => {
    const { core, claim } = claimedRoom('lobby');
    expect(claim.seatClaimed).toEqual({ seatId: 'prof-bram', name: 'Bas', previousName: 'Bram' });
    expect(core.pendingSeatNotices()).toHaveLength(1);
    core.markSeatNotified('prof-bram');
    expect(core.pendingSeatNotices()).toHaveLength(0);
    core.handle(null, { t: 'hello', clientId: CAS, profile: profile('Cas', '#5bb37a') });
    expect(core.knowsInvite(HOST)).toBe(true);
    expect(core.knowsInvite(BAS)).toBe(true);
    expect(core.knowsInvite(CAS)).toBe(false);
    expect(core.knowsInvite(null)).toBe(false);
  });

  it('remembers a member who later opens the full invite link', () => {
    const core = draftRoom();
    syncHost(core);
    const hello = { t: 'hello', clientId: CAS, profile: profile('Cas', '#5bb37a') };
    const token = core.handle(null, hello).token;
    expect(core.handle(null, { ...hello, token }).changed).toBe(false);
    expect(core.handle(null, { ...hello, token, inviteKey: core.data.inviteKey }).changed).toBe(true);
    expect(core.knowsInvite(CAS)).toBe(true);
    expect(core.handle(null, { ...hello, token, inviteKey: core.data.inviteKey }).changed).toBe(false);
  });

  it('unclaimSeat drops the claimant, lets them back in, and restores the guest seat in the lobby', () => {
    const { core } = claimedRoom('lobby');
    const res = core.handle(HOST, { t: 'unclaimSeat', playerId: 'prof-bram' });
    expect(res.kick).toEqual([BAS]);
    expect(core.data.kicked).toEqual([]);
    expect(core.handle(BAS, { t: 'quit' }).error?.code).toBe('NOT_JOINED');
    expect(core.data.players.find((p) => p.id === 'prof-bram')).toEqual({
      ...profile('Bram', '#c4473a', { coasterPhoto: PHOTO, coasterId: 'witch-brew' }),
      id: 'prof-bram',
      ownerId: HOST,
      guest: true,
      left: false,
    });
    const back = core.handle(null, {
      t: 'hello',
      clientId: BAS,
      profile: profile('Bas', '#4f8fd6'),
    });
    expect(back.welcome).toBe(true);
    expect(core.data.players.map((p) => p.name)).toEqual(['Anna', 'Bram', 'Bas']);
  });

  it('unclaimSeat keeps the player in a running round and hands the turn back to the host phone', () => {
    const { core } = claimedRoom('playing');
    core.handle(BAS, { t: 'action', action: { type: 'throw', dice: [5, 3] } });
    const before = core.data.actions.length;
    const res = core.handle(HOST, { t: 'unclaimSeat', playerId: 'prof-bram' });
    expect(res.changed).toBe(true);
    expect(core.data.actions).toHaveLength(before);
    expect(core.game.round?.turn.playerId).toBe('prof-bram');
    expect(core.handle(HOST, { t: 'action', action: { type: 'throw', dice: [6, 2] } }).changed).toBe(true);
  });

  it('unclaimSeat also removes extra guests the claimant added', () => {
    const { core } = claimedRoom('playing');
    core.handle(BAS, { t: 'addGuest', profile: profile('Extra', '#5bb37a') });
    core.handle(HOST, { t: 'unclaimSeat', playerId: 'prof-bram' });
    expect(core.data.players.filter((p) => !p.left).map((p) => p.name)).toEqual(['Anna', 'Bram']);
  });

  it('unclaimSeat is host only and only for claimed seats', () => {
    const { core } = claimedRoom('lobby');
    core.handle(null, { t: 'hello', clientId: CAS, profile: profile('Cas', '#5bb37a') });
    expect(core.handle(BAS, { t: 'unclaimSeat', playerId: 'prof-bram' }).error?.code).toBe('NOT_HOST');
    for (const playerId of [CAS, 'prof-anna', 'nobody', undefined, '__proto__']) {
      expect(core.handle(HOST, { t: 'unclaimSeat', playerId }).error?.code).toBe('BAD_MESSAGE');
    }
  });
});

describe('S-6 coaster photos', () => {
  it('keeps raw photos out of snapshots and returns them separately', () => {
    const core = draftRoom();
    syncHost(core);
    const snap = core.snapshot([HOST]);
    expect(JSON.stringify(snap)).not.toContain('data:image');
    const bram = snap.players.find((p) => p.id === 'prof-bram');
    expect(bram?.coasterPhoto).toBeUndefined();
    expect(bram?.coasterTag).toMatch(/^[a-z0-9]+-[a-z0-9]+$/);
    expect(snap.players.find((p) => p.id === 'prof-anna')?.coasterTag).toBeUndefined();
    expect(core.coasterPhotos()).toEqual({ 'prof-bram': PHOTO });
  });

  it('strips private fields from snapshots after a claim', () => {
    const { core } = claimedRoom('lobby');
    const snap = core.snapshot([HOST]);
    for (const key of ['tokens', 'seatClaims', 'invited', 'recentActionIds', 'updatedAt']) {
      expect(key in snap).toBe(false);
    }
    expect(JSON.stringify(snap)).not.toContain('tok-');
    expect(JSON.stringify(snap)).not.toContain('data:image');
  });
});

describe('coaster photo uploads', () => {
  const big = (c: string) => `data:image/webp;base64,${c.repeat(37_000)}`;

  it('accepts a photo only for a player on the same phone', () => {
    const { core } = claimedRoom('lobby');
    expect(core.handle(HOST, { t: 'setCoasterPhoto', playerId: 'prof-anna', photo: big('A') }).changed).toBe(true);
    expect(core.handle(HOST, { t: 'setCoasterPhoto', playerId: 'prof-anna', photo: big('A') }).changed).toBe(false);
    expect(core.handle(BAS, { t: 'setCoasterPhoto', playerId: 'prof-anna', photo: big('B') }).error?.code).toBe('BAD_MESSAGE');
    for (const photo of ['javascript:1', `${big('A')}${'A'.repeat(2_000)}`, undefined]) {
      expect(core.handle(HOST, { t: 'setCoasterPhoto', playerId: 'prof-anna', photo }).error?.code).toBe('BAD_MESSAGE');
    }
    expect(core.coasterPhotos()['prof-anna']).toBe(big('A'));
  });

  it('keeps an uploaded photo on a light roster sync and drops it when the tag changes or disappears', () => {
    const core = draftRoom();
    syncHost(core);
    const roster = (coasterTag?: string) =>
      core.handle(HOST, {
        t: 'syncHostRoster',
        clientId: HOST,
        token: core.hostToken,
        host: { id: 'prof-anna', profile: profile('Anna', '#d9a441') },
        guests: [{ id: 'prof-bram', profile: { ...profile('Bram', '#c4473a'), coasterTag } }],
      });
    roster(coasterTagOf(PHOTO));
    expect(core.coasterPhotos()).toEqual({ 'prof-bram': PHOTO });
    roster('other-tag');
    expect(core.coasterPhotos()).toEqual({});
  });
});

describe('G-1 host transfer', () => {
  it('moves friends on the old host phone to the new host phone', () => {
    const { core } = claimedRoom('playing');
    core.handle(HOST, { t: 'addGuest', profile: profile('Cas', '#5bb37a') });
    const cas = core.data.players.find((p) => p.name === 'Cas')!;
    core.transferHost(BAS);
    expect(cas).toMatchObject({ ownerId: BAS, guest: true });
    expect(core.data.players.find((p) => p.id === 'prof-anna')).toMatchObject({ ownerId: HOST, guest: false });
  });

  it('moves host powers to an active member and keeps the old host as a player', () => {
    const { core } = claimedRoom('playing');
    expect(core.transferHost(BAS).changed).toBe(true);
    expect(core.data.hostId).toBe(BAS);
    expect(core.handle(HOST, { t: 'end' }).error?.code).toBe('NOT_HOST');
    expect(core.handle(BAS, { t: 'skip' }).changed).toBe(true);
    const back = core.handle(null, { t: 'hello', clientId: HOST, token: 'tok-1', profile: profile('Anna', '#d9a441') });
    expect(back.welcome).toBe(true);
    expect(core.data.hostId).toBe(BAS);
  });

  it('refuses guests, strangers and ended rooms', () => {
    const { core } = claimedRoom('lobby');
    expect(core.transferHost('prof-anna').error?.code).toBe('NOT_JOINED');
    expect(core.transferHost('stranger-1234').error?.code).toBe('NOT_JOINED');
    core.handle(HOST, { t: 'end' });
    expect(core.transferHost(BAS).error?.code).toBe('ROOM_ENDED');
  });

  it('drops pending claim notices for the seat owned by the new host', () => {
    const { core } = claimedRoom('playing');
    expect(core.pendingSeatNotices()).toEqual([{ seatId: 'prof-bram', name: 'Bas', previousName: 'Bram' }]);
    core.transferHost(BAS);
    expect(core.pendingSeatNotices()).toEqual([]);
    expect(core.data.seatClaims?.['prof-bram']).toBeUndefined();
  });
});

describe('sameSecret', () => {
  it('only accepts equal non-empty strings', () => {
    expect(sameSecret('ABCD', 'ABCD')).toBe(true);
    expect(sameSecret('ABCD', 'ABCE')).toBe(false);
    expect(sameSecret('ABC', 'ABCD')).toBe(false);
    expect(sameSecret('ABCDE', 'ABCD')).toBe(false);
    expect(sameSecret('', '')).toBe(false);
    expect(sameSecret(undefined, undefined)).toBe(false);
  });
});
