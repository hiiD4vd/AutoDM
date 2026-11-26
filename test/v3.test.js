// v3: email step, next post, once per user, rewind, follower snapshot, dashboard pages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processWebhook, rewind, recordFollowersDaily, retryQueued } from '../src/handler.js';
import { createD1Store, createMemoryStore } from '../src/store.js';
import { normalizeAutomation } from '../src/config.js';
import { automationFromForm, csvCell } from '../src/admin.js';
import worker from '../src/worker.js';
import { createFakeD1, commentPayload } from './helpers.js';

const base = { id: 'a1', keywords: ['mau'], replyLines: ['Cek DM'], dmText: 'Ini hadiahnya', link: 'https://promptedsite.com/x', activeSince: 1000 };
const auto = (extra = {}) => normalizeAutomation({ ...base, ...extra });

function fakeMeta(extra = {}) {
  const calls = [];
  return {
    calls,
    dryRun: false,
    async publicReply(id, m) { calls.push(['public', id, m]); },
    async privateReply(id, m) { calls.push(['private', id, m]); },
    async sendMessage(id, m) { calls.push(['send', id, m]); },
    async getUser() { return { username: 'fan', is_user_follow_business: true }; },
    async getMedia(id) { return { id, timestamp: extra.mediaTime ?? '2026-12-09T00:00:00Z' }; },
    async listMedia() { return [{ id: 'm1' }]; },
    async listComments() { return extra.comments ?? []; },
    async getProfile() { return { username: 'promptedsite', followers_count: 1254 }; },
  };
}
const deps = (meta, automations, store = createMemoryStore(), now) => ({
  store, meta, config: { igUserId: 'me', hourlyLimit: 750, baseUrl: 'https://bot.test', automations }, now,
});
const dm = (text, sender = 'u1') => ({
  object: 'instagram',
  entry: [{ id: 'me', time: 1, messaging: [{ sender: { id: sender }, recipient: { id: 'me' }, message: { mid: 'x', text } }] }],
});

test('email step: comment -> ask email; reply with email -> saved + link; second bad reply stops asking', async () => {
  const meta = fakeMeta();
  const store = createMemoryStore();
  const a = auto({ step: { type: 'email' } });
  await processWebhook(commentPayload({ text: 'mau dong' }), deps(meta, [a], store));
  assert.match(meta.calls[1][2], /email/);
  assert.equal(store.contacts.get('u1').pending, 'a1');

  const r1 = await processWebhook(dm('ini: Fan@Gmail.com ya'), deps(meta, [a], store));
  assert.equal(r1[0].outcome, 'link');
  assert.equal(store.contacts.get('u1').email, 'fan@gmail.com');
  assert.equal(store.contacts.get('u1').pending, null);
  assert.ok(store.events.some((e) => e.kind === 'email'));

  await store.setPending('u2', 'a1', Date.now());
  assert.equal((await processWebhook(dm('halo', 'u2'), deps(meta, [a], store)))[0].outcome, 'email_retry');
  assert.equal((await processWebhook(dm('apa?', 'u2'), deps(meta, [a], store)))[0].outcome, 'email_gave_up');
  assert.equal(store.contacts.get('u2').pending, null);
});

test('email step via DM keyword asks for the email', async () => {
  const meta = fakeMeta();
  const r = await processWebhook(dm('mau'), deps(meta, [auto({ step: { type: 'email' }, dmTrigger: true })]));
  assert.equal(r[0].outcome, 'email_ask');
});

