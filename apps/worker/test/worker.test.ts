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

    const protoRoom = RoomCore.create('ABCE', 1000);
    protoRoom.players = [
      { id: 'constructor', ownerId: 'constructor', guest: false, left: false, name: 'Proto', color: '#d9a441', diceStyle: 'standard', pipStyle: 'pips' },
    ];
    const protoHydrated = hydrateRoomFromStorage(protoRoom, {});
    expect(protoHydrated.players[0]?.coasterPhoto).toBeUndefined();
  });

  it('preserves coasterPhoto for __proto__ and constructor player ids while leaving toString undefined', () => {
    const photo = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    const data = RoomCore.create('ABCF', 1000);
    data.players = [
      { id: '__proto__', ownerId: '__proto__', guest: false, left: false, name: 'Proto', color: '#d9a441', diceStyle: 'standard', pipStyle: 'pips', coasterPhoto: photo },
      { id: 'constructor', ownerId: 'constructor', guest: false, left: false, name: 'Ctor', color: '#c4473a', diceStyle: 'standard', pipStyle: 'pips', coasterPhoto: photo },
      { id: 'toString', ownerId: 'toString', guest: false, left: false, name: 'Str', color: '#4f8fd6', diceStyle: 'standard', pipStyle: 'pips' },
    ];
    const { room, coasters } = splitRoomForStorage(data);
    expect(Object.hasOwn(coasters, '__proto__')).toBe(true);
    expect(Object.getOwnPropertyDescriptor(coasters, '__proto__')?.value).toBe(photo);
    expect(Object.getOwnPropertyDescriptor(coasters, 'constructor')?.value).toBe(photo);
    expect(Object.hasOwn(coasters, 'toString')).toBe(false);

    const hydrated = hydrateRoomFromStorage(room, coasters);
    expect(hydrated.players[0]?.coasterPhoto).toBe(photo);
    expect(hydrated.players[1]?.coasterPhoto).toBe(photo);
    expect(hydrated.players[2]?.coasterPhoto).toBeUndefined();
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

describe('P1-05 hardening and 8-char recovery codes', () => {
  it('generates HEX-XXXX-XXXX codes and normalizes both 8-char and legacy 4-char formats', async () => {
    const { LEGACY_RECOVERY_PATTERN, NEW_RECOVERY_PATTERN, makeRecoveryCode, normalizeRecoveryCode } = await import('../src/helpers.ts');
    const code = makeRecoveryCode();
    expect(NEW_RECOVERY_PATTERN.test(code)).toBe(true);
    expect(LEGACY_RECOVERY_PATTERN.test('HEX-7K4M')).toBe(true);
    expect(normalizeRecoveryCode('7k4m')).toBe('HEX-7K4M');
    expect(normalizeRecoveryCode('hex-7k4m')).toBe('HEX-7K4M');
    expect(normalizeRecoveryCode('7k4m9p2x')).toBe('HEX-7K4M-9P2X');
    expect(normalizeRecoveryCode('hex 7k4m 9p2x')).toBe('HEX-7K4M-9P2X');
    expect(normalizeRecoveryCode('HEX-7K4M-9P2X')).toBe('HEX-7K4M-9P2X');
    expect(normalizeRecoveryCode('BAD')).toBeNull();
    expect(normalizeRecoveryCode('HEX-0000-1111')).toBeNull();
  });

  it('enforces bounded JSON body size cap (413) and allows empty body when requested', async () => {
    const { readBoundedJsonBody } = await import('../src/helpers.ts');
    const big = new Request('https://hexxen.example/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'x'.repeat(4200) }),
    });
    const bigRes = await readBoundedJsonBody(big, 4096);
    expect(bigRes).toEqual({ ok: false, status: 413, error: 'Payload too large' });

    const emptyAllowed = await readBoundedJsonBody(new Request('https://hexxen.example/api/rooms', { method: 'POST' }), 4096, true);
    expect(emptyAllowed).toEqual({ ok: true, body: {} });

    const badJson = await readBoundedJsonBody(new Request('https://hexxen.example/api/feedback', { method: 'POST', body: '{bad' }), 4096);
    expect(badJson).toEqual({ ok: false, status: 400, error: 'Invalid JSON' });
  });

  it('rate limits repeated per-IP claim requests (429) while isolating scopes and IPs', async () => {
    const { allowIpRequest, resetWorkerRateLimits } = await import('../src/helpers.ts');
    resetWorkerRateLimits();
    const reqA = new Request('https://hexxen.example/api/players/claim', { headers: { 'CF-Connecting-IP': '1.2.3.4' } });
    const reqB = new Request('https://hexxen.example/api/players/claim', { headers: { 'CF-Connecting-IP': '5.6.7.8' } });
    for (let i = 0; i < 10; i++) expect(allowIpRequest(reqA, 'claim', 1000)).toBe(true);
    expect(allowIpRequest(reqA, 'claim', 1000)).toBe(false);
    expect(allowIpRequest(reqB, 'claim', 1000)).toBe(true);
    expect(allowIpRequest(reqA, 'write', 1000)).toBe(true);
    expect(allowIpRequest(reqA, 'claim', 5000)).toBe(true);
    resetWorkerRateLimits();
  });

  it('auto-upgrades legacy HEX-XXXX player records while keeping the old code alias working', async () => {
    const { NEW_RECOVERY_PATTERN, upgradeLegacyRecordIfNeeded } = await import('../src/helpers.ts');
    const store = new Map<string, string>();
    const kv = {
      get: async (k: string) => store.get(k) ?? null,
      put: async (k: string, v: string) => { store.set(k, v); },
    };
    const legacyRecord = {
      playerId: 'p-legacy-1',
      displayName: 'Bjorn',
      recoveryCode: 'HEX-7K4M',
      badges: { 'unlucky-11': 1700000000000 },
      createdAt: 1000,
      updatedAt: 1000,
    };
    store.set('player:p-legacy-1', JSON.stringify(legacyRecord));
    store.set('code:HEX-7K4M', 'p-legacy-1');

    const upgraded = await upgradeLegacyRecordIfNeeded(legacyRecord, kv, 5000);
    expect(NEW_RECOVERY_PATTERN.test(upgraded.recoveryCode)).toBe(true);
    expect(upgraded.legacyRecoveryCode).toBe('HEX-7K4M');
    expect(store.get('code:HEX-7K4M')).toBe('p-legacy-1');
    expect(store.get(`code:${upgraded.recoveryCode}`)).toBe('p-legacy-1');
    expect(JSON.parse(store.get('player:p-legacy-1')!)).toMatchObject({
      playerId: 'p-legacy-1',
      recoveryCode: upgraded.recoveryCode,
      legacyRecoveryCode: 'HEX-7K4M',
      updatedAt: 5000,
    });

    const secondPass = await upgradeLegacyRecordIfNeeded(upgraded, kv, 9000);
    expect(secondPass.recoveryCode).toBe(upgraded.recoveryCode);
    expect(secondPass.updatedAt).toBe(5000);
  });

  it('logs zero-PII structured JSON events', async () => {
    const { logEvent } = await import('../src/helpers.ts');
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      logEvent('room_created', { code: 'ABCD', hasHost: true, players: 2 });
      expect(spy).toHaveBeenCalledTimes(1);
      expect(JSON.parse(String(spy.mock.calls[0]?.[0]))).toEqual({
        event: 'room_created',
        code: 'ABCD',
        hasHost: true,
        players: 2,
      });
    } finally {
      spy.mockRestore();
    }
  });
});

describe('checkUtf8ByteLimit', () => {
  it('enforces UTF-8 byte cap across ASCII, 3-byte euro, and 4-byte emoji boundaries', async () => {
    const { checkUtf8ByteLimit, utf8ByteLength } = await import('../src/helpers.ts');
    const max = 65_536;

    expect(checkUtf8ByteLimit('a'.repeat(max), max)).toEqual({ ok: true, bytes: 65_536 });
    expect(checkUtf8ByteLimit('a'.repeat(max + 1), max)).toEqual({ ok: false, bytes: 65_537 });

    const euroOk = '€'.repeat(21_845);
    expect(utf8ByteLength(euroOk)).toBe(65_535);
    expect(checkUtf8ByteLimit(euroOk, max)).toEqual({ ok: true, bytes: 65_535 });

    const euroOver = '€'.repeat(21_846);
    expect(euroOver.length).toBeLessThan(max);
    expect(checkUtf8ByteLimit(euroOver, max)).toEqual({ ok: false, bytes: 65_538 });

    const euroLarge = '€'.repeat(30_000);
    expect(euroLarge.length).toBeLessThan(max);
    expect(checkUtf8ByteLimit(euroLarge, max)).toEqual({ ok: false, bytes: 90_000 });

    const emojiOk = '😀'.repeat(16_384);
    expect(emojiOk.length).toBe(32_768);
    expect(utf8ByteLength(emojiOk)).toBe(65_536);
    expect(checkUtf8ByteLimit(emojiOk, max)).toEqual({ ok: true, bytes: 65_536 });

    const emojiOver = '😀'.repeat(16_385);
    expect(emojiOver.length).toBe(32_770);
    expect(checkUtf8ByteLimit(emojiOver, max)).toEqual({ ok: false, bytes: 65_540 });
  });
});
