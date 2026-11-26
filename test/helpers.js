// Test helpers: a D1-compatible wrapper over node:sqlite (so the real SQL in store.js is exercised),
// and a builder for signed Meta webhook requests.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { hmacHex } from '../src/signature.js';

export function createFakeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  return {
    raw: db,
    prepare(sql) {
      const stmt = db.prepare(sql);
      return {
        bind(...args) {
          return {
            async run() {
              const r = stmt.run(...args);
              return { meta: { changes: Number(r.changes) } };
            },
            async first() {
              return stmt.get(...args) ?? null;
            },
            async all() {
              return { results: stmt.all(...args) };
            },
          };
        },
      };
    },
  };
}

export function commentPayload({ id = 'c1', text = 'GUIDE please', fromId = 'u1', username = 'fan', mediaId = 'm1', timeSec } = {}) {
  return {
    object: 'instagram',
    entry: [
      {
        id: 'ig-me',
        time: timeSec ?? Math.floor(Date.now() / 1000),
        changes: [{ field: 'comments', value: { id, text, from: { id: fromId, username }, media: { id: mediaId } } }],
      },
    ],
  };
}

export async function signedRequest(url, payload, secret) {
  const body = JSON.stringify(payload);
  const sig = await hmacHex(secret, body);
  return new Request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': `sha256=${sig}` },
    body,
  });
}
