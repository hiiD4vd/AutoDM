// Password login for /admin. The session cookie is "<expiry ms>.<hmac>", signed with ADMIN_PASSWORD,
// so changing the password logs everyone out. No server-side session table needed.
import { hmacHex } from './signature.js';

const COOKIE = 'igbot_admin';
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function passwordMatches(expected, given) {
  if (!expected || typeof given !== 'string') return false;
  // Compare HMACs so the comparison time doesn't depend on the password length.
  const [a, b] = await Promise.all([hmacHex('pw', expected), hmacHex('pw', given)]);
  return safeEqual(a, b);
}

export async function makeSessionCookie(key, now = Date.now()) {
  const exp = String(now + SESSION_MS);
  const sig = await hmacHex(key, `admin:${exp}`);
  return `${COOKIE}=${exp}.${sig}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_MS / 1000}`;
}

export function clearSessionCookie() {
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

export async function isLoggedIn(request, key, now = Date.now()) {
  if (!key) return false;
  const raw = (request.headers.get('cookie') ?? '')
    .split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(`${COOKIE}=`));
  if (!raw) return false;
  const [exp, sig] = raw.slice(COOKIE.length + 1).split('.');
  if (!exp || !sig || Number(exp) < now) return false;
  return safeEqual(sig, await hmacHex(key, `admin:${exp}`));
}

// Blocks cross-site form posts (in addition to SameSite=Strict).
export function sameOrigin(request) {
  const origin = request.headers.get('origin');
  return origin === null || origin === new URL(request.url).origin;
}
