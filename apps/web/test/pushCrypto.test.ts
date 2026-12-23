import { describe, expect, it } from 'vitest';
import {
  base64UrlDecode,
  base64UrlEncode,
  buildVapidJwt,
  encryptWebPushPayload,
  generateVapidConfig,
  isAllowedPushEndpoint,
  isValidPushSub,
} from '../../worker/src/push.ts';

function toBuf(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', toBuf(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, toBuf(data)));
}

describe('web push crypto', () => {
  it('generates a valid ES256 VAPID JWT with expected audience', async () => {
    const vapid = await generateVapidConfig('mailto:test@hexxen.local');
    const jwt = await buildVapidJwt('https://fcm.googleapis.com/fcm/send/abc', vapid, 1700000000);
    const parts = jwt.split('.');
    expect(parts).toHaveLength(3);
    const claims = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[1]!))) as { aud: string; exp: number; sub: string };
    expect(claims.aud).toBe('https://fcm.googleapis.com');
    expect(claims.exp).toBe(1700000000 + 12 * 3600);
    expect(claims.sub).toBe('mailto:test@hexxen.local');
  });

  it('encrypts an aes128gcm payload that decrypts cleanly with the subscriber keys', async () => {
    const uaKp = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
    const uaPub = new Uint8Array((await crypto.subtle.exportKey('raw', uaKp.publicKey)) as ArrayBuffer);
    const auth = crypto.getRandomValues(new Uint8Array(16));
    const plaintext = JSON.stringify({ title: 'Hexxen', body: 'Your turn!' });

    const body = await encryptWebPushPayload(plaintext, {
      p256dh: base64UrlEncode(uaPub),
      auth: base64UrlEncode(auth),
    });

    const salt = body.slice(0, 16);
    const idLen = body[20]!;
    const asPubBytes = body.slice(21, 21 + idLen);
    const ciphertext = body.slice(21 + idLen);
    const asPubKey = await crypto.subtle.importKey('raw', toBuf(asPubBytes), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asPubKey }, uaKp.privateKey, 256));

    const enc = new TextEncoder();
    const prkKey = await hmac(auth, shared);
    const info = new Uint8Array(14 + uaPub.length + asPubBytes.length);
    info.set(enc.encode('WebPush: info\0'), 0);
    info.set(uaPub, 14);
    info.set(asPubBytes, 14 + uaPub.length);
    const ikm = (await hmac(prkKey, new Uint8Array([...info, 1]))).slice(0, 32);
    const prk = await hmac(salt, ikm);
    const cek = (await hmac(prk, new Uint8Array([...enc.encode('Content-Encoding: aes128gcm\0'), 1]))).slice(0, 16);
    const nonce = (await hmac(prk, new Uint8Array([...enc.encode('Content-Encoding: nonce\0'), 1]))).slice(0, 12);

    const aesKey = await crypto.subtle.importKey('raw', toBuf(cek), { name: 'AES-GCM' }, false, ['decrypt']);
    const padded = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: toBuf(nonce), tagLength: 128 }, aesKey, toBuf(ciphertext)));
    expect(padded[padded.length - 1]).toBe(2);
    expect(new TextDecoder().decode(padded.slice(0, -1))).toBe(plaintext);
  });

  it('validates push subscription payloads strictly', () => {
    const validKeys = { p256dh: 'A'.repeat(40), auth: 'B'.repeat(16) };
    expect(isValidPushSub({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: validKeys })).toBe(true);
    expect(isValidPushSub({ endpoint: 'https://web.push.apple.com/abc', keys: validKeys })).toBe(true);
    expect(isValidPushSub({ endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/abc', keys: validKeys })).toBe(true);
    expect(isValidPushSub({ endpoint: 'https://wns2-db3p.notify.windows.com/abc', keys: validKeys })).toBe(true);
    expect(isValidPushSub({ endpoint: 'https://push.example/abc', keys: validKeys })).toBe(false);
    expect(isValidPushSub({ endpoint: 'http://fcm.googleapis.com/fcm/send/abc', keys: validKeys })).toBe(false);
    expect(isValidPushSub({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'short', auth: 'short' } })).toBe(false);

    expect(isAllowedPushEndpoint('https://sub.push.apple.com/abc')).toBe(true);
    expect(isAllowedPushEndpoint('https://evilpush.apple.com/abc')).toBe(false);
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com:8443/abc')).toBe(false);
    expect(isAllowedPushEndpoint('https://user:pass@fcm.googleapis.com/abc')).toBe(false);
    expect(isAllowedPushEndpoint('https://127.0.0.1/hook')).toBe(false);
    expect(isAllowedPushEndpoint('https://[::1]/hook')).toBe(false);
    expect(isAllowedPushEndpoint('https://localhost/hook')).toBe(false);
  });
});
