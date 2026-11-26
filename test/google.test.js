// Google sign-in: ID token verification and the /admin/google route.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyGoogleIdToken, parseAllowlist } from '../src/google.js';
import { handleAdmin } from '../src/admin.js';
import { createD1Store } from '../src/store.js';
import { createFakeD1 } from './helpers.js';

const CLIENT = 'abc.apps.googleusercontent.com';
const b64url = (buf) => Buffer.from(buf).toString('base64url');

const { privateKey, publicKey } = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
  true,
  ['sign', 'verify'],
);
const jwk = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
const certsFetch = async () => new Response(JSON.stringify({ keys: [jwk] }));

async function idToken(claims = {}, key = privateKey) {
  const header = b64url(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' }));
  const body = b64url(JSON.stringify({
    iss: 'https://accounts.google.com', aud: CLIENT, email: 'Owner@Gmail.com', email_verified: true,
    exp: Math.floor(Date.now() / 1000) + 600, ...claims,
  }));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${body}`));
  return `${header}.${body}.${b64url(sig)}`;
}
const opts = { clientId: CLIENT, allowed: parseAllowlist('owner@gmail.com, other@x.com'), fetchImpl: certsFetch };

test('valid token for an allowed email passes (case-insensitive)', async () => {
  assert.equal(await verifyGoogleIdToken(await idToken(), opts), 'owner@gmail.com');
});

test('rejects wrong audience, expired, unverified, not allowed, bad signature', async () => {
  await assert.rejects(verifyGoogleIdToken(await idToken({ aud: 'other' }), opts), /bukan untuk aplikasi/);
  await assert.rejects(verifyGoogleIdToken(await idToken({ exp: 1 }), opts), /kedaluwarsa/);
  await assert.rejects(verifyGoogleIdToken(await idToken({ email_verified: false }), opts), /terverifikasi/);
  await assert.rejects(verifyGoogleIdToken(await idToken({ email: 'stranger@gmail.com' }), opts), /tidak diizinkan/);
  const other = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  await assert.rejects(verifyGoogleIdToken(await idToken({}, other.privateKey), opts), /Tanda tangan/);
});

const ORIGIN = 'https://bot.test';
const env = { GOOGLE_CLIENT_ID: CLIENT, ADMIN_EMAILS: 'owner@gmail.com', IG_APP_SECRET: 's' };
const deps = () => ({ store: createD1Store(createFakeD1()), meta: { listMedia: async () => [] }, live: false, fetchImpl: certsFetch });
const post = (credential) =>
  new Request(`${ORIGIN}/admin/google`, {
    method: 'POST',
    headers: { Origin: ORIGIN, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ credential }).toString(),
  });

test('login page shows the Google button and no password form when only Google is set', async () => {
  const html = await (await handleAdmin(new Request(`${ORIGIN}/admin/login`), env, deps())).text();
  assert.match(html, /g_id_signin/);
  assert.doesNotMatch(html, /type="password"/);
});

test('/admin/google: allowed account gets a working session, others get 401', async () => {
  const d = deps();
  const ok = await handleAdmin(post(await idToken()), env, d);
  assert.equal(ok.status, 303);
  const cookie = ok.headers.get('set-cookie').split(';')[0];
  const home = await handleAdmin(new Request(`${ORIGIN}/admin`, { headers: { Cookie: cookie } }), env, d);
  assert.equal(home.status, 200);
  const bad = await handleAdmin(post(await idToken({ email: 'stranger@gmail.com' })), env, d);
  assert.equal(bad.status, 401);
  assert.match(await bad.text(), /tidak diizinkan/);
});
