// End-to-end through the real Worker fetch handler, with a SQLite-backed fake D1 and dry-run mode.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { createFakeD1, commentPayload, signedRequest } from './helpers.js';

const URL_BASE = 'https://bot.example.workers.dev';

function env(extra = {}) {
  return {
    DB: createFakeD1(),
    DMS_DRY_RUN: '1',
    IG_USER_ID: 'me',
    IG_APP_SECRET: 'app-secret',
    WEBHOOK_VERIFY_TOKEN: 'verify-me',
    IG_ACCESS_TOKEN: 'unused-in-dry-run',
    AUTOMATIONS: JSON.stringify([
      { id: 'guide', keywords: ['guide'], dmText: 'Here', link: 'https://example.com/g', activeSince: '2020-01-01T00:00:00Z' },
    ]),
    ...extra,
  };
}

function ctx() {
  const pending = [];
  return { pending, waitUntil: (p) => pending.push(p) };
}

test('webhook handshake returns the challenge only with the right token', async () => {
  const e = env();
  const ok = await worker.fetch(
    new Request(`${URL_BASE}/api/dms/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=42`),
    e,
    ctx(),
  );
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), '42');
  const bad = await worker.fetch(
    new Request(`${URL_BASE}/api/dms/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=42`),
    e,
    ctx(),
  );
  assert.equal(bad.status, 403);
});

test('unsigned or wrongly signed webhooks are rejected and nothing is processed', async () => {
  const e = env();
  const c = ctx();
  const unsigned = await worker.fetch(
    new Request(`${URL_BASE}/api/dms/webhook`, { method: 'POST', body: JSON.stringify(commentPayload()) }),
    e,
    c,
  );
  assert.equal(unsigned.status, 401);
  const wrong = await worker.fetch(await signedRequest(`${URL_BASE}/api/dms/webhook`, commentPayload(), 'not-the-secret'), e, c);
  assert.equal(wrong.status, 401);
  assert.equal(c.pending.length, 0);
});

test('signed comment webhook: 200 immediately, then one dry-run DM recorded in D1', async () => {
  const e = env();
  const c = ctx();
  const res = await worker.fetch(await signedRequest(`${URL_BASE}/api/dms/webhook`, commentPayload(), 'app-secret'), e, c);
  assert.equal(res.status, 200);
  await Promise.all(c.pending);
  const row = e.DB.raw.prepare('SELECT status, public_status FROM comments WHERE comment_id = ?').get('c1');
  assert.deepEqual({ ...row }, { status: 'dry_run', public_status: 'dry_run' });
});

test('privacy and data-deletion pages are served (Meta requires them to go Live)', async () => {
  for (const p of ['/privacy', '/data-deletion']) {
    const r = await worker.fetch(new Request(`${URL_BASE}${p}`), env(), ctx());
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /text\/html/);
  }
});

test('unknown routes 404 (no public cron route)', async () => {
  for (const p of ['/', '/api/cron/dms', '/go/unknown']) {
    const r = await worker.fetch(new Request(`${URL_BASE}${p}`), env(), ctx());
    assert.equal(r.status, 404);
  }
});
