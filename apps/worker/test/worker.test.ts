import { describe, expect, it, vi } from 'vitest';
import { RoomCore } from '@hexxen/room';
import {
  buildPushPayload,
  checkAdminKey,
  consumeRateToken,
  createRateBucket,
  derivePbkdf2Verifier,
  hydrateRoomFromStorage,
  mergeBadges,
  randomCode,
  sanitizeBadges,
  splitRoomForStorage,
} from '../src/helpers.ts';
import { generateVapidConfig, getVapidConfig, resetVapidCache, type KvStore } from '../src/push.ts';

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

  it('verifies salted PBKDF2 FEEDBACK_ADMIN_VERIFIER and fails closed on malformed values', async () => {
    const salt = new Uint8Array(new ArrayBuffer(16));
    salt.fill(0x5a);
    const verifier = await derivePbkdf2Verifier('super-secret', salt, 10000);
    const env = { FEEDBACK_ADMIN_VERIFIER: verifier };
    const okReq = new Request('https://hexxen.example/api/feedback', {
      headers: { 'X-Admin-Key': 'super-secret' },
    });
    const badReq = new Request('https://hexxen.example/api/feedback', {
      headers: { 'X-Admin-Key': 'wrong-key' },
    });
    const queryReq = new Request('https://hexxen.example/api/feedback?key=super-secret');
    expect(await checkAdminKey(okReq, env)).toBe(true);
    expect(await checkAdminKey(badReq, env)).toBe(false);
    expect(await checkAdminKey(queryReq, env)).toBe(false);
    expect(await checkAdminKey(okReq, { FEEDBACK_ADMIN_VERIFIER: 'invalid' })).toBe(false);
    expect(await checkAdminKey(okReq, { FEEDBACK_ADMIN_VERIFIER: verifier.replace('$10000$', '$5000$') })).toBe(false);
    expect(await checkAdminKey(okReq, { FEEDBACK_ADMIN_VERIFIER: verifier.replace('$10000$', '$150000$') })).toBe(false);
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

describe('consumeRateToken', () => {
  it('allows bursts up to capacity, rejects excess, and refills over time', () => {
    const bucket = createRateBucket(2, 1000);
    expect(consumeRateToken(bucket, 2, 1, 1000)).toBe(true);
    expect(consumeRateToken(bucket, 2, 1, 1000)).toBe(true);
    expect(consumeRateToken(bucket, 2, 1, 1000)).toBe(false);
    expect(consumeRateToken(bucket, 2, 1, 1500)).toBe(false);
    expect(consumeRateToken(bucket, 2, 1, 2000)).toBe(true);
    expect(consumeRateToken(bucket, 2, 1, 2000)).toBe(false);
  });
});

describe('buildPushPayload', () => {
  it('formats single drinks, multi-sip same player, and distinct multi-guest names', () => {
    expect(buildPushPayload('en', 'ABCD', null, [{ name: 'Anna', reason: 'witchDouble' }])).toEqual({
      title: 'Hexxen — Drink up!',
      body: 'Anna drinks (double rolled)!',
      tag: 'hexxen-ABCD-drink',
      url: '/?room=ABCD',
    });

    expect(
      buildPushPayload('nl', 'ABCD', null, [
        { name: 'Anna', reason: 'witchToast' },
        { name: 'Anna', reason: 'lowest' },
      ])?.body,
    ).toBe('Anna moet 2 slokken drinken!');

    expect(
      buildPushPayload('en', 'ABCD', null, [
        { name: 'Anna', reason: 'witchToast' },
        { name: 'Guest1', reason: 'witchToast' },
      ])?.body,
    ).toBe('Anna & Guest1 need to drink (2×)!');

    expect(
      buildPushPayload('nl', 'ABCD', 'Anna', [
        { name: 'Anna', reason: 'witchToast' },
        { name: 'Bas', reason: 'witchToast' },
        { name: 'Cas', reason: 'witchToast' },
      ]),
    ).toEqual({
      title: 'Hexxen — Jouw beurt, Anna!',
      body: 'Anna, Bas & Cas moeten drinken (3×)!',
      tag: 'hexxen-ABCD-turn',
      url: '/?room=ABCD',
    });
  });
});

describe('getVapidConfig caching', () => {
  it('caches env and KV VAPID configs until reset or key change', async () => {
    resetVapidCache();
    const generated = await generateVapidConfig('mailto:test@hexxen.local');
    const serialized = JSON.stringify(generated.privateJwk);

    const envA = await getVapidConfig(undefined, {
      publicKey: generated.publicKey,
      privateJwk: serialized,
      subject: generated.subject,
    });
    const envB = await getVapidConfig(undefined, {
      publicKey: generated.publicKey,
      privateJwk: serialized,
      subject: generated.subject,
    });
    expect(envA).toBe(envB);

    const envC = await getVapidConfig(undefined, {
      publicKey: generated.publicKey,
      privateJwk: serialized,
      subject: 'mailto:other@hexxen.local',
    });
    expect(envC).not.toBe(envA);

    const kv: KvStore = {
      get: vi.fn(async () => JSON.stringify(generated)),
      put: vi.fn(async () => undefined),
    };
    const kvA = await getVapidConfig(kv, {});
    const kvB = await getVapidConfig(kv, {});
    expect(kvA).toBe(kvB);
    expect(kv.get).toHaveBeenCalledTimes(1);
    resetVapidCache();
  });
});

describe('randomCode', () => {
  it('uses rejection sampling so values >= floor(256/alphabet.length)*alphabet.length are skipped', () => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const queue = [240, 241, 255, 0, 23, 24, 25];
    let i = 0;
    const code = randomCode(alphabet, 4, () => queue[i++]!);
    expect(code).toBe('AZAB');
    expect(i).toBe(7);
  });

  it('produces valid 4-character codes using Web Crypto by default', () => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const code = randomCode(alphabet, 4);
    expect(code).toHaveLength(4);
    for (const ch of code) expect(alphabet.includes(ch)).toBe(true);
  });
});

describe('player badges helpers', () => {
  it('sanitizes valid badge ids and non-negative integer timestamps', () => {
    expect(
      sanitizeBadges({
        'unlucky-11': 1700000000000.9,
        'lucky-32': 0,
        'centurion-100': -5,
        'bad-id': 123,
        'iron-witch': 'soon',
      }),
    ).toEqual({
      'unlucky-11': 1700000000000,
      'lucky-32': 0,
    });
  });

  it('merges badges keeping the earliest positive timestamp', () => {
    expect(
      mergeBadges(
        { 'unlucky-11': 2000, 'lucky-32': 0, 'centurion-100': 5000 },
        { 'unlucky-11': 1000, 'lucky-32': 1500, 'iron-witch': 3000 },
      ),
    ).toEqual({
      'unlucky-11': 1000,
      'lucky-32': 1500,
      'centurion-100': 5000,
      'iron-witch': 3000,
    });
  });
});
