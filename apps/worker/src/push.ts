import type { PushSubData } from '@hexxen/room';

export interface VapidConfig {
  publicKey: string;
  privateJwk: JsonWebKey;
  subject: string;
}

export interface PushPayload {
  title: string;
  body: string;
  tag: string;
  url: string;
}

export interface PushSendResult {
  ok: boolean;
  gone?: boolean;
  status?: number;
}

const enc = new TextEncoder();

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlDecode(text: string): Uint8Array {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(text.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function hmacSha256(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey('raw', toArrayBuffer(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, toArrayBuffer(data));
  return new Uint8Array(sig);
}

async function hkdfExpandSingle(prk: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const input = concatBytes(info, new Uint8Array([1]));
  const full = await hmacSha256(prk, input);
  return full.slice(0, length);
}

export async function generateVapidConfig(subject = 'mailto:admin@hexxen.local'): Promise<VapidConfig> {
  const kp = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const rawPublic = new Uint8Array((await crypto.subtle.exportKey('raw', kp.publicKey)) as ArrayBuffer);
  const privateJwk = (await crypto.subtle.exportKey('jwk', kp.privateKey)) as JsonWebKey;
  return { publicKey: base64UrlEncode(rawPublic), privateJwk, subject };
}

export interface KvStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

let cachedEnvKey: string | null = null;
let cachedEnvVapid: VapidConfig | null = null;
let cachedKvVapid = new WeakMap<KvStore, VapidConfig>();

export function resetVapidCache(): void {
  cachedEnvKey = null;
  cachedEnvVapid = null;
  cachedKvVapid = new WeakMap<KvStore, VapidConfig>();
}

export async function getVapidConfig(
  kv: KvStore | undefined,
  envKeys: { publicKey?: string | undefined; privateJwk?: string | undefined; subject?: string | undefined },
): Promise<VapidConfig | null> {
  if (envKeys.publicKey && envKeys.privateJwk) {
    const key = `${envKeys.publicKey}|${envKeys.privateJwk}|${envKeys.subject ?? ''}`;
    if (cachedEnvKey === key && cachedEnvVapid) return cachedEnvVapid;
    try {
      const parsed: VapidConfig = {
        publicKey: envKeys.publicKey,
        privateJwk: JSON.parse(envKeys.privateJwk) as JsonWebKey,
        subject: envKeys.subject ?? 'mailto:admin@hexxen.local',
      };
      cachedEnvKey = key;
      cachedEnvVapid = parsed;
      return parsed;
    } catch {
      return null;
    }
  }
  if (!kv) return null;
  const cached = cachedKvVapid.get(kv);
  if (cached) return cached;
  const existing = await kv.get('config:vapid');
  if (existing) {
    try {
      const parsed = JSON.parse(existing) as VapidConfig;
      cachedKvVapid.set(kv, parsed);
      return parsed;
    } catch {
      return null;
    }
  }
  const generated = await generateVapidConfig(envKeys.subject);
  await kv.put('config:vapid', JSON.stringify(generated));
  cachedKvVapid.set(kv, generated);
  return generated;
}

export async function buildVapidJwt(endpoint: string, vapid: VapidConfig, nowSec = Math.floor(Date.now() / 1000)): Promise<string> {
  const origin = new URL(endpoint).origin;
  const header = base64UrlEncode(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = base64UrlEncode(enc.encode(JSON.stringify({ aud: origin, exp: nowSec + 12 * 3600, sub: vapid.subject })));
  const signingInput = `${header}.${claims}`;
  const key = await crypto.subtle.importKey('jwk', vapid.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, toArrayBuffer(enc.encode(signingInput))));
  return `${signingInput}.${base64UrlEncode(sig)}`;
}

export async function encryptWebPushPayload(
  plaintext: string,
  subKeys: { p256dh: string; auth: string },
  saltInput?: Uint8Array,
  senderKeyPair?: CryptoKeyPair,
): Promise<Uint8Array> {
  const uaPublicBytes = base64UrlDecode(subKeys.p256dh);
  const authSecret = base64UrlDecode(subKeys.auth);
  const uaPublicKey = await crypto.subtle.importKey('raw', toArrayBuffer(uaPublicBytes), { name: 'ECDH', namedCurve: 'P-256' }, false, []);

  const ephemeral =
    senderKeyPair ?? ((await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair);
  const asPublicBytes = new Uint8Array((await crypto.subtle.exportKey('raw', ephemeral.publicKey)) as ArrayBuffer);
  const deriveParams = { name: 'ECDH', public: uaPublicKey } as unknown as Parameters<SubtleCrypto['deriveBits']>[0];
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(deriveParams, ephemeral.privateKey, 256),
  );

  const keyInfo = concatBytes(enc.encode('WebPush: info\0'), uaPublicBytes, asPublicBytes);
  const prkKey = await hmacSha256(authSecret, ecdhSecret);
  const ikm = await hkdfExpandSingle(prkKey, keyInfo, 32);

  const salt = saltInput ?? crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmacSha256(salt, ikm);
  const cek = await hkdfExpandSingle(prk, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdfExpandSingle(prk, enc.encode('Content-Encoding: nonce\0'), 12);

  const padded = concatBytes(enc.encode(plaintext), new Uint8Array([2]));
  const aesKey = await crypto.subtle.importKey('raw', toArrayBuffer(cek), { name: 'AES-GCM' }, false, ['encrypt']);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: toArrayBuffer(nonce), tagLength: 128 }, aesKey, toArrayBuffer(padded)),
  );

  const recordSize = new Uint8Array(4);
  new DataView(recordSize.buffer).setUint32(0, 4096, false);
  const header = concatBytes(salt, recordSize, new Uint8Array([asPublicBytes.length]), asPublicBytes);
  return concatBytes(header, ciphertext);
}

export async function sendWebPush(
  sub: PushSubData,
  payload: PushPayload,
  vapid: VapidConfig,
  ttlSeconds = 300,
): Promise<PushSendResult> {
  let host = 'unknown';
  try {
    host = new URL(sub.endpoint).hostname;
  } catch {
    host = 'unknown';
  }
  try {
    const body = await encryptWebPushPayload(JSON.stringify(payload), sub.keys);
    const jwt = await buildVapidJwt(sub.endpoint, vapid);
    const res = await fetch(sub.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `vapid t=${jwt}, k=${vapid.publicKey}`,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(ttlSeconds),
        Urgency: 'high',
      },
      body: toArrayBuffer(body),
      signal: AbortSignal.timeout(5000),
    });
    if (res.status === 404 || res.status === 410) return { ok: false, gone: true, status: res.status };
    if (!res.ok) console.warn('[hexxen] push failed', res.status, host);
    return { ok: res.ok, status: res.status };
  } catch {
    console.warn('[hexxen] push error', host);
    return { ok: false };
  }
}

const ALLOWED_PUSH_HOSTS = new Set([
  'fcm.googleapis.com',
  'android.googleapis.com',
  'jmt17.google.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
]);

const ALLOWED_PUSH_SUFFIXES = [
  '.push.apple.com',
  '.notify.windows.com',
  '.push.services.mozilla.com',
  '.push.samsungosp.com',
];

export function isAllowedPushEndpoint(endpoint: string): boolean {
  if (endpoint.length === 0 || endpoint.length > 2048) return false;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port !== '' || url.username !== '' || url.password !== '') {
    return false;
  }
  const host = url.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.includes(':') || /^\d+(\.\d+){3}$/.test(host)) {
    return false;
  }
  if (ALLOWED_PUSH_HOSTS.has(host)) return true;
  return ALLOWED_PUSH_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length);
}

export function isValidPushSub(raw: unknown): raw is PushSubData {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const s = raw as Record<string, unknown>;
  if (typeof s.endpoint !== 'string' || !isAllowedPushEndpoint(s.endpoint)) return false;
  if (!s.keys || typeof s.keys !== 'object' || Array.isArray(s.keys)) return false;
  const k = s.keys as Record<string, unknown>;
  return (
    typeof k.p256dh === 'string' &&
    k.p256dh.length >= 20 &&
    k.p256dh.length <= 200 &&
    typeof k.auth === 'string' &&
    k.auth.length >= 8 &&
    k.auth.length <= 100
  );
}
