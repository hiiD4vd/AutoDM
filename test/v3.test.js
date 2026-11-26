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

test('next post: binds to the first post published after activeSince, then ignores others', async () => {
  const store = createMemoryStore();
  const a = auto({ postMode: 'next', activeSince: Date.parse('2026-12-08T00:00:00Z') });
  const old = fakeMeta({ mediaTime: '2026-12-01T00:00:00Z' });
  const r0 = await processWebhook(commentPayload({ id: 'c0', text: 'mau', mediaId: 'old' }), deps(old, [a], store));
  assert.equal(r0[0].reason, 'No matching automation');
  const r1 = await processWebhook(commentPayload({ id: 'c1', text: 'mau', mediaId: 'new' }), deps(fakeMeta(), [a], store));
  assert.equal(r1[0].outcome, 'sent');
  assert.deepEqual(store.automations.get('a1').mediaIds, ['new']);
  const r2 = await processWebhook(commentPayload({ id: 'c2', text: 'mau', mediaId: 'newer' }), deps(fakeMeta(), [a], store));
  assert.equal(r2[0].reason, 'No matching automation');
});

test('keywordMode any matches every comment', async () => {
  const r = await processWebhook(commentPayload({ text: 'wow' }), deps(fakeMeta(), [auto({ keywordMode: 'any' })]));
  assert.equal(r[0].outcome, 'sent');
});

test('once per user: second comment from the same person gets nothing', async () => {
  const meta = fakeMeta();
  const store = createMemoryStore();
  const a = auto({ oncePerUser: true });
  await processWebhook(commentPayload({ id: 'c1', text: 'mau' }), deps(meta, [a], store));
  const r = await processWebhook(commentPayload({ id: 'c2', text: 'mau lagi' }), deps(meta, [a], store));
  assert.equal(r[0].reason, 'Once per user');
  assert.equal(meta.calls.filter((c) => c[0] === 'private').length, 1);
});

test('paused and draft automations are not processed', async () => {
  for (const status of ['paused', 'draft']) {
    const r = await processWebhook(commentPayload({ text: 'mau' }), deps(fakeMeta(), [auto({ status })]));
    assert.equal(r[0].reason, 'No matching automation');
  }
});

test('drafts may be incomplete; live automations may not', () => {
  assert.doesNotThrow(() => normalizeAutomation({ id: 'd', status: 'draft', activeSince: 1 }));
  assert.throws(() => normalizeAutomation({ id: 'd', status: 'live', activeSince: 1 }), /kata kunci|pesan DM/);
  assert.throws(() => auto({ postMode: 'specific', mediaIds: [] }), /postingan/);
  assert.throws(() => auto({ keywords: Array.from({ length: 21 }, (_, i) => `k${i}`) }), /maksimal 20/);
});

test('rewind queues matching recent comments (no sending), skips old/own/non-matching, cron sends them', async () => {
  const now = Date.parse('2026-12-10T00:00:00Z');
  const store = createD1Store(createFakeD1());
  const comments = [
    { id: 'r1', text: 'mau', timestamp: '2026-12-09T00:00:00Z', from: { id: 'u1', username: 'a' } },
    { id: 'r2', text: 'halo', timestamp: '2026-12-09T00:00:00Z', from: { id: 'u2' } },
    { id: 'r3', text: 'mau', timestamp: '2026-11-01T00:00:00Z', from: { id: 'u3' } },
    { id: 'r4', text: 'mau', timestamp: '2026-12-09T00:00:00Z', from: { id: 'me' } },
  ];
  const meta = fakeMeta({ comments });
  const a = auto();
  const r = await rewind(deps(meta, [a], store, () => now), a);
  assert.deepEqual(r, { posts: 1, checked: 4, queued: 1, skipped: 3 });
  assert.equal(meta.calls.length, 0);
  const sent = await retryQueued(deps(meta, [a], store, () => now));
  assert.deepEqual(sent, [{ commentId: 'r1', outcome: 'sent' }]);
});

test('follower snapshot is written once per day', async () => {
  const store = createD1Store(createFakeD1());
  const d = { store, meta: fakeMeta(), now: () => Date.parse('2026-12-10T05:00:00Z') };
  assert.equal(await recordFollowersDaily(d), 1254);
  assert.equal(await recordFollowersDaily(d), null);
  assert.equal(await store.followersOnOrBefore('2026-12-17'), 1254);
});

