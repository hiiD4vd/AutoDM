import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activateIfDue } from '../src/worker.js';
import { parseWib } from '../src/admin.js';
import { processWebhook } from '../src/handler.js';
import { createD1Store } from '../src/store.js';
import { normalizeAutomation } from '../src/config.js';
import { createFakeD1, commentPayload } from './helpers.js';

test('parseWib reads Jakarta time', () => {
  assert.equal(parseWib('2026-12-25T00:00'), Date.parse('2026-12-24T17:00:00Z'));
  assert.equal(parseWib('nonsense'), null);
  assert.equal(parseWib(''), null);
});

test('activateIfDue: nothing before the time, switches on and clears after it', async () => {
  const store = createD1Store(createFakeD1());
  const at = Date.parse('2026-12-24T17:00:00Z');
  await store.setSetting('live', '0');
  await store.setSetting('live_at', String(at));
  assert.equal(await activateIfDue(store, at - 1), null);
  assert.equal(await store.getSetting('live'), '0');
  assert.equal(await activateIfDue(store, at + 1), at);
  assert.equal(await store.getSetting('live'), '1');
  assert.equal(await store.getSetting('live_at'), '');
  assert.equal(await activateIfDue(store, at + 2), null);
});

test('activateIfDue: no schedule does nothing', async () => {
  const store = createD1Store(createFakeD1());
  await store.setSetting('live', '0');
  assert.equal(await activateIfDue(store), null);
  assert.equal(await store.getSetting('live'), '0');
});

test('test mode: comment is recorded as dry_run, not sent (stats, once-per-user stay clean)', async () => {
  const store = createD1Store(createFakeD1());
  const a = normalizeAutomation({ id: 'ebook', keywords: ['ebook'], replyLines: ['Cek DM'], dmText: 'Ini', link: 'https://promptedsite.com/e', activeSince: '2020-01-01T00:00:00Z', oncePerUser: true });
  const meta = { dryRun: true, async publicReply() {}, async privateReply() {} };
  await processWebhook(commentPayload({ text: 'ebook' }), { store, meta, config: { igUserId: 'me', hourlyLimit: 750, automations: [a] } });
  const [row] = await store.recentComments(5);
  assert.equal(row.status, 'dry_run');
  assert.equal(row.public_status, 'dry_run');
  assert.equal(row.sent_at, null);
  assert.equal(await store.hasSentTo('ebook', row.from_id), false);
  assert.equal(await store.countPrivateSince(0), 0);
});
