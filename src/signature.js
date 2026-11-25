// Verifies Meta's X-Hub-Signature-256 header (HMAC-SHA256 of the raw body with the app secret).
// Uses Web Crypto so it runs unchanged in Cloudflare Workers and Node 20+.

const enc = new TextEncoder();

export async function hmacHex(secret, body) {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(body));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifySignature(appSecret, rawBody, header) {
  if (!appSecret || !header || !header.startsWith('sha256=')) return false;
  const expected = await hmacHex(appSecret, rawBody);
  return constantTimeEqual(expected, header.slice('sha256='.length).toLowerCase());
}
