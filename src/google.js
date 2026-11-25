// "Sign in with Google" for /admin: verifies a Google ID token (JWT, RS256) with Web Crypto.
// Only emails listed in ADMIN_EMAILS get in. No client secret needed (ID-token flow).

const CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);

function b64urlToBytes(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}
const decodeJson = (s) => JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));

export function parseAllowlist(value) {
  return new Set(
    String(value ?? '')
      .split(/[,\s]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

// Returns the verified email, or throws with a short reason.
export async function verifyGoogleIdToken(token, { clientId, allowed, now = Date.now(), fetchImpl = fetch }) {
  const parts = String(token ?? '').split('.');
  if (parts.length !== 3) throw new Error('Token Google tidak valid');
  const header = decodeJson(parts[0]);
  const claims = decodeJson(parts[1]);
  if (header.alg !== 'RS256') throw new Error('Algoritma token tidak didukung');

  const res = await fetchImpl(CERTS_URL);
  if (!res.ok) throw new Error('Tidak bisa mengambil kunci Google');
  const jwk = (await res.json()).keys?.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('Kunci token tidak dikenal');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    key,
    b64urlToBytes(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
  );
  if (!ok) throw new Error('Tanda tangan token salah');
  if (!ISSUERS.has(claims.iss)) throw new Error('Penerbit token salah');
  if (claims.aud !== clientId) throw new Error('Token bukan untuk aplikasi ini');
  if (!claims.exp || claims.exp * 1000 < now) throw new Error('Token sudah kedaluwarsa');
  if (claims.email_verified !== true) throw new Error('Email Google belum terverifikasi');
  const email = String(claims.email ?? '').toLowerCase();
  if (!allowed.has(email)) throw new Error(`Akun ${email} tidak diizinkan masuk`);
  return email;
}
